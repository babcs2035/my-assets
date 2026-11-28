"use server";

import { type AssetAnalysis, Prisma } from "@prisma/client";
import { getMonthlyIncomeExpense } from "@/actions/income-expense";
import {
  describeLlamaRequestError,
  LlamaResponseFormatError,
  readChatCompletionStream,
  type StreamedChatCompletion,
} from "@/lib/llama-server";
import logger from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { getTransactionTotals } from "@/lib/transaction-totals";
import {
  assetTypeLabel,
  formatCurrency,
  formatJSTDate,
  nowJST,
  yesterdayJST,
} from "@/lib/utils";

/**
 * 分析結果をデータベースに保存する際の分析日時を取得する．
 * 環境変数 ANALYSIS_DATE が設定されていればそちらを優先し，なければ現在時刻 (JST) を返す．
 */
function getAnalysisDate(): Date {
  if (process.env.ANALYSIS_DATE) {
    return new Date(process.env.ANALYSIS_DATE);
  }
  return nowJST();
}

/**
 * 分析結果の型定義である．
 */
export type AnalysisResult = Omit<
  AssetAnalysis,
  "createdAt" | "updatedAt" | "prompt" | "analysisDate"
> & {
  createdAt: Date;
  updatedAt: Date;
  prompt?: string | null;
  analysisDate: Date;
};

// llama-server への問い合わせ全体の上限．モデルの読み込みと思考過程を含めた生成に十分な長さにする
const ANALYSIS_REQUEST_TIMEOUT_MINUTES = 20;
const MS_PER_MINUTE = 60_000;

/**
 * LLM による資産分析を実行するサーバーアクションである．
 * データベースから資産データを取得し，llama-server に送信して分析結果を生成・保存する．
 */
export async function runAssetAnalysis() {
  const now = nowJST();
  logger.info("[Analysis] Starting asset analysis.");

  try {
    // ── 1. 資産データの取得 ──────────────────────────────

    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setUTCDate(thirtyDaysAgo.getUTCDate() - 30);
    const jstNow = formatJSTDate(now);
    const curYear = Number(jstNow.slice(0, 4));
    const curMonth = Number(jstNow.slice(5, 7));
    const currentMonth = new Date(Date.UTC(curYear, curMonth - 1, 1));
    const prevMonthStart = new Date(Date.UTC(curYear, curMonth - 2, 1));

    const [
      subAccounts,
      balanceHistories,
      holdings,
      currentMonthTotals,
      [prevMonthTotals],
      past30DaysTransactions,
    ] = await Promise.all([
      prisma.subAccount.findMany({
        where: { isHidden: false },
        include: { mainAccount: { select: { label: true } } },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.balanceHistory.findMany({
        where: {
          subAccount: { isHidden: false },
          date: { gte: thirtyDaysAgo, lte: now },
        },
        select: { date: true, balance: true },
        orderBy: { date: "asc" },
      }),
      prisma.holding.findMany({
        where: { subAccount: { isHidden: false } },
        include: {
          subAccount: { include: { mainAccount: { select: { label: true } } } },
        },
      }),
      getMonthlyIncomeExpense(curYear, curMonth),
      getTransactionTotals("month", {
        start: prevMonthStart,
        end: currentMonth,
      }),
      prisma.transaction.findMany({
        where: {
          date: { gte: thirtyDaysAgo, lte: now },
          subAccount: { isHidden: false },
          isTransfer: false,
        },
        select: {
          date: true,
          amount: true,
          desc: true,
          subCategory: {
            select: { name: true, mainCategory: { select: { name: true } } },
          },
          subAccount: {
            select: {
              currentName: true,
              mainAccount: { select: { label: true } },
            },
          },
        },
        orderBy: [{ date: "desc" }, { id: "asc" }],
        take: 30,
      }),
    ]);

    // 直近 30 日の資産合計の推移を計算
    const dailyTotals: Record<string, number> = {};
    for (const h of balanceHistories) {
      // 残高履歴は JST 08:00（前日 23:00Z）で保存されるため，UTC の日付をキーにすると
      // 1 日前にずれ，yesterdayKey（JST）と比べた前日比が 0 になる
      const dateKey = formatJSTDate(h.date);
      dailyTotals[dateKey] = (dailyTotals[dateKey] ?? 0) + h.balance;
    }

    // ── 2. データの集計とフォーマット ──────────────────────

    // 資産合計（負債除外）．ダッシュボードと資産ページに合わせ，マイナス残高の口座も含める
    const totalAssets = subAccounts
      .filter(sa => sa.assetType !== "LIABILITY")
      .reduce((sum, sa) => sum + sa.balance, 0);

    // 資産タイプ別内訳
    const byType: Record<string, number> = {};
    for (const sa of subAccounts) {
      if (sa.assetType !== "LIABILITY") {
        byType[sa.assetType] = (byType[sa.assetType] ?? 0) + sa.balance;
      }
    }

    // 負債合計
    const totalLiabilities = subAccounts
      .filter(sa => sa.assetType === "LIABILITY")
      .reduce((sum, sa) => sum + sa.balance, 0);

    // 純資産
    const netWorth = totalAssets + totalLiabilities;

    // 口座一覧（メインアカウント・サブアカウント単位）
    const accountList = subAccounts
      .map(sa => ({
        mainAccount: sa.mainAccount.label,
        name: sa.currentName,
        type: sa.assetType,
        balance: sa.balance,
      }))
      .sort((a, b) => {
        if (a.type === "LIABILITY" && b.type !== "LIABILITY") return 1;
        if (a.type !== "LIABILITY" && b.type === "LIABILITY") return -1;
        return b.balance - a.balance;
      });

    // 投資銘柄の詳細（平均取得価額含む）
    const holdingsDetail =
      holdings.length > 0
        ? holdings
            .map(
              h =>
                `【${h.name}】（${h.subAccount.mainAccount.label} / ${h.subAccount.currentName}）\n  保有数: ${h.quantity}, 単価: ${formatCurrency(h.unitPrice)}, 評価額: ${formatCurrency(h.valuation)}, 平均取得単価: ${formatCurrency(h.avgCostBasis)}, 利益: ${formatCurrency(h.gainLoss)} (${h.gainLossRate >= 0 ? "+" : ""}${h.gainLossRate}%), 前日比: ${h.dayBeforeRatio == null ? "不明" : `${h.dayBeforeRatio >= 0 ? "+" : ""}${h.dayBeforeRatio}%`}`,
            )
            .join("\n\n")
        : "・未投資";

    const { totalIncome, totalExpense } = currentMonthTotals;
    const incomeByCategory = Object.fromEntries(
      currentMonthTotals.incomeByCategory.map(({ name, amount }) => [
        name,
        amount,
      ]),
    );
    const expenseByCategory = Object.fromEntries(
      currentMonthTotals.expenseByCategory
        .filter(({ amount }) => amount !== 0)
        .map(({ name, amount }) => [name, amount]),
    );
    const prevMonthIncome = prevMonthTotals?.income ?? 0;
    const prevMonthExpense = prevMonthTotals?.expense ?? 0;

    // 過去 30 日間の入出金明細（カテゴリ付き）
    const recentTransactions = past30DaysTransactions
      .map(
        t =>
          `・${t.date.toISOString().slice(0, 10)} | ${t.subAccount.mainAccount.label} / ${t.subAccount.currentName} | ${formatCurrency(t.amount)} | ${t.subCategory ? `${t.subCategory.mainCategory.name}/${t.subCategory.name}` : "未分類"} | ${t.desc}`,
      )
      .join("\n");

    // 資産推移
    const sortedDates = Object.keys(dailyTotals).sort();
    const firstTotal = dailyTotals[sortedDates[0] ?? ""] ?? 0;
    const lastTotal = dailyTotals[sortedDates.at(-1) ?? ""] ?? 0;
    const monthChange = lastTotal - firstTotal;

    const recentDates = sortedDates.slice(-7);
    const recentChange =
      recentDates.length >= 2
        ? (dailyTotals[recentDates[recentDates.length - 1]] ?? 0) -
          (dailyTotals[recentDates[0]] ?? 0)
        : 0;

    // 前日比（昨日の資産合計）
    // 昨日の JST 日付キーを取得する（TZ 非依存）
    const yesterdayKey = formatJSTDate(yesterdayJST());
    const yesterdayTotal = dailyTotals[yesterdayKey] ?? 0;
    const dailyChange = lastTotal - yesterdayTotal;

    // ── 3. プロンプトの構築 ──────────────────────────────

    const prompt = `あなたは個人資産管理の専門家です。以下のデータに基づき，正確で実用的な資産状況分析を提供してください。

## 純資産
${formatCurrency(netWorth)}（前日比: ${formatCurrency(dailyChange)}）

## 口座一覧
${accountList
  .map(
    a =>
      `・${a.mainAccount} / ${a.name}（${assetTypeLabel(a.type)}）: ${formatCurrency(a.balance)}`,
  )
  .join("\n")}

## 資産タイプ別内訳（合計: ${formatCurrency(totalAssets)}）
${Object.entries(byType)
  .sort(([, a], [, b]) => b - a)
  .map(
    ([type, amount]) =>
      `${assetTypeLabel(type)}: ${formatCurrency(amount)}（${totalAssets > 0 ? Math.round((amount / totalAssets) * 100) : 0}%）`,
  )
  .join("\n")}

## 負債合計
${assetTypeLabel("LIABILITY")}: ${formatCurrency(totalLiabilities)}

## 投資銘柄（${holdings.length}銘柄）
${holdingsDetail}

## 今月の収支
収入: ${formatCurrency(totalIncome)}（前月: ${formatCurrency(prevMonthIncome)} 前月比 ${prevMonthIncome > 0 ? ((totalIncome / prevMonthIncome) * 100 - 100).toFixed(1) : "—"}%）
支出: ${formatCurrency(totalExpense)}（前月: ${formatCurrency(prevMonthExpense)} 前月比 ${prevMonthExpense > 0 ? ((totalExpense / prevMonthExpense) * 100 - 100).toFixed(1) : "—"}%）
黒字: ${formatCurrency(totalIncome - totalExpense)}

### 今月の収入カテゴリ別内訳
${
  Object.entries(incomeByCategory)
    .sort(([, a], [, b]) => b - a)
    .map(([cat, amt]) => `・${cat}: ${formatCurrency(amt)}`)
    .join("\n") || "・収入なし"
}

### 今月の支出カテゴリ別内訳
${
  Object.entries(expenseByCategory)
    .sort(([, a], [, b]) => b - a)
    .map(([cat, amt]) => `・${cat}: ${formatCurrency(amt)}`)
    .join("\n") || "・支出なし"
}

## 過去 30 日間の入出金明細（最新30件）
${recentTransactions || "・なし"}

## 資産推移
### 直近 30 日
総資産: ${formatCurrency(firstTotal)} → ${formatCurrency(lastTotal)}（増減: ${formatCurrency(monthChange)}）

### 直近 7 日
増減: ${formatCurrency(recentChange)}

## 分析の観点
1. 資産構成のバランスと分散度の評価（資産タイプ別，口座別）
2. 貯蓄健全性（黒字額，貯蓄率，純資産の推移）
3. 収支バランスの評価（収入と支出の構造，前月比の変化，カテゴリ別支出の傾向）
4. 支出パターン（過去30日間の入出金から見える消費傾向，季節性，不規則な支出）
5. 投資パフォーマンス（個別銘柄の利益/損失率，ポートフォリオ全体の収益性，資産配分バランス）
6. 前日比・前週比・前月比の増減と，その主な要因
7. 改善すべきポイントや具体的なアクション
8. 全体的なコメントと今後の展望

出力はマークダウン形式で，読みやすく実用的な分析にしてください。
出力の句読点には全角の「，．」を用い，全角文字と半角文字の間には半角スペースを入れてください。
各項目について具体的な数値を踏まえた分析を行ってください。
長さは 1000-2000 文字程度まで可です。簡略化せず，詳細に分析してください。`;

    // ── 4. LLM へのリクエスト ────────────────────────────

    const llamaUrl = process.env.LLAMA_SERVER_URL;
    if (!llamaUrl) {
      const error =
        "分析サーバーの URL (LLAMA_SERVER_URL) が設定されていません．";
      logger.error(`[Analysis] ${error}`);
      await prisma.assetAnalysis.create({
        data: {
          content: "",
          prompt,
          status: "FAILED",
          error,
          providers: null,
          analysisDate: getAnalysisDate(),
        },
      });
      return { success: false, error };
    }

    logger.info(
      { model: process.env.LLAMA_MODEL_NAME },
      "[Analysis] Sending request to llama-server.",
    );

    // 非ストリーミングでは生成が終わるまで応答ヘッダーが返らず，undici の headersTimeout（300 秒）で
    // fetch が失敗するため，ストリーミングで受け取る．全体の上限は AbortSignal で別に設ける
    let response: Response;
    let streamed: StreamedChatCompletion | null = null;
    try {
      response = await fetch(llamaUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: process.env.LLAMA_MODEL_NAME ?? "llama",
          messages: [
            {
              role: "system",
              content:
                "あなたは個人資産管理の専門家です。日本語で回答してください。詳細で実用的な分析を提供してください。",
            },
            { role: "user", content: prompt },
          ],
          temperature: 0.7,
          max_tokens: 16384,
          stream: true,
        }),
        signal: AbortSignal.timeout(
          ANALYSIS_REQUEST_TIMEOUT_MINUTES * MS_PER_MINUTE,
        ),
      });
      if (response.ok) {
        if (!response.body) {
          throw new LlamaResponseFormatError("Response has no body.");
        }
        streamed = await readChatCompletionStream(response.body);
      }
    } catch (error) {
      const userMessage = describeLlamaRequestError(
        error,
        ANALYSIS_REQUEST_TIMEOUT_MINUTES,
      );
      logger.error(
        { err: error },
        "[Analysis] Request to llama-server failed.",
      );
      await prisma.assetAnalysis.create({
        data: {
          content: "",
          prompt,
          status: "FAILED",
          error: userMessage,
          providers: null,
          analysisDate: getAnalysisDate(),
        },
      });
      return { success: false, error: userMessage };
    }

    if (!response.ok) {
      const errorText = await response.text();
      // 応答本文は DB に残すと画面とトーストにそのまま出るため，ログにだけ残す (ANA-4)
      const error = `分析サーバーがエラーを返しました (HTTP ${response.status})．しばらくしてから再実行してください．`;
      logger.error(
        { status: response.status, body: errorText },
        "[Analysis] llama-server returned error.",
      );
      await prisma.assetAnalysis.create({
        data: {
          content: "",
          prompt,
          status: "FAILED",
          error,
          providers: null,
          analysisDate: getAnalysisDate(),
        },
      });
      return { success: false, error };
    }

    // 思考過程しか返さないモデルがあるため，本文が空のときだけ reasoning_content を使う
    const analysisContent =
      streamed?.content || streamed?.reasoningContent || "";
    logger.info(
      {
        contentLength: streamed?.content.length ?? 0,
        reasoningContentLength: streamed?.reasoningContent.length ?? 0,
      },
      "[Analysis] Received response from llama-server.",
    );

    if (!analysisContent) {
      logger.warn("[Analysis] Empty content in response.");
      const error =
        "分析サーバーから本文が返されませんでした．詳細はサーバーログを確認してください．";
      await prisma.assetAnalysis.create({
        data: {
          content: "",
          prompt,
          status: "FAILED",
          error,
          providers: null,
          analysisDate: getAnalysisDate(),
        },
      });
      return { success: false, error };
    }

    // ── 5. 結果の保存 ────────────────────────────────────

    await prisma.assetAnalysis.create({
      data: {
        content: analysisContent,
        prompt,
        status: "COMPLETED",
        providers: null,
        analysisDate: getAnalysisDate(),
      },
    });

    logger.info("[Analysis] Analysis completed and saved.");
    return { success: true, content: analysisContent };
  } catch (error) {
    logger.error(
      { err: error },
      "[Analysis] Unexpected error during analysis.",
    );
    // 例外のメッセージには Prisma のクエリや接続先が含まれうるため，画面には出さずログで追う (ANA-4)
    const userMessage =
      "分析中に予期しないエラーが発生しました．詳細はサーバーログを確認してください．";

    await prisma.assetAnalysis.create({
      data: {
        content: "",
        prompt: null,
        status: "FAILED",
        error: userMessage,
        providers: null,
        analysisDate: getAnalysisDate(),
      },
    });

    return { success: false, error: userMessage };
  }
}

/**
 * 分析結果の一覧を取得するサーバーアクションである．
 * 最新順にソートされて返される．
 */
export async function getAnalysisResults(limit?: number) {
  const where = {
    status: { not: "PENDING" } as const,
  };

  return prisma.assetAnalysis.findMany({
    where,
    orderBy: { createdAt: "desc" },
    ...(limit ? { take: limit } : {}),
  });
}

/**
 * 分析結果を削除するサーバーアクションである．
 * 指定された ID の分析記録を永久的に削除する．
 */
export async function deleteAnalysisResult(id: string) {
  try {
    await prisma.assetAnalysis.delete({
      where: { id },
    });
    return { success: true };
  } catch (error) {
    logger.error(
      { err: error, id },
      "[Analysis] Failed to delete analysis result.",
    );
    return {
      success: false,
      error: "すでに削除されたか，データベースに接続できません．",
    };
  }
}

export type AnalysisSummary = Pick<
  AssetAnalysis,
  "id" | "status" | "analysisDate"
> & {
  contentLength: number;
  hasContent: boolean;
  hasError: boolean;
  hasPrompt: boolean;
};

/** 履歴の表示に必要な列だけを取得する．文字数は JavaScript の UTF-16 と一致させる． */
export async function getAnalysisSummaries(): Promise<AnalysisSummary[]> {
  return prisma.$queryRaw<AnalysisSummary[]>(Prisma.sql`
    SELECT id, status::text AS status, "analysisDate",
      char_length(content) + regexp_count(content, '[' || chr(65536) || '-' || chr(1114111) || ']') AS "contentLength",
      content <> '' AS "hasContent",
      COALESCE(error <> '', false) AS "hasError",
      COALESCE(prompt <> '', false) AS "hasPrompt"
    FROM "AssetAnalysis"
    WHERE status <> 'PENDING'
    ORDER BY "createdAt" DESC, id ASC
    LIMIT 20
  `);
}
