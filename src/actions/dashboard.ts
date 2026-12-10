"use server";

import { type AssetType, Prisma } from "@prisma/client";
import {
  getUnifiedTimeRangeStart,
  type UnifiedTimeRange,
} from "@/lib/chart-time-range";
import { listDateKeysBetween } from "@/lib/daily-series";
import logger from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import {
  formatJSTDate,
  nowJST,
  shiftUtcDateOnlyByMonths,
  todayJST,
  toUtcDateOnly,
} from "@/lib/utils";

/**
 * ダッシュボードに表示する主要な指標 (KPI) を取得する関数である．
 * 総資産，純資産，前日比，資産タイプ別の内訳を計算する．
 */
export async function getDashboardKPI() {
  logger.info("Calculating dashboard KPIs...");
  const subAccounts = await prisma.subAccount.findMany({
    where: { isHidden: false },
    select: {
      id: true,
      balance: true,
      assetType: true,
    },
  });

  // 負債以外の残高をすべて合計する（マイナス残高を含む）．
  // 資産ページ (getAssetBreakdown) と純資産の定義を一致させるため．
  const totalAssets = subAccounts
    .filter(sa => sa.assetType !== "LIABILITY")
    .reduce((sum, sa) => sum + sa.balance, 0);

  const totalLiabilities = subAccounts
    .filter(sa => sa.assetType === "LIABILITY")
    .reduce((sum, sa) => sum + sa.balance, 0);

  const netWorth = totalAssets + totalLiabilities;

  const byAssetType: Record<string, number> = {};
  for (const sa of subAccounts) {
    byAssetType[sa.assetType] = (byAssetType[sa.assetType] ?? 0) + sa.balance;
  }

  const today = todayJST();

  // 前日比の基準は，口座ごとに「今日より前で最新の記録」とする (DASH-4)．
  // 昨日の 1 日分だけを見ると，1 口座でも同期に失敗した日に前日比全体が「—」になるため．
  // 推移グラフ（forwardFillByDate）が欠けた日を直前の残高で埋めるのと同じ考え方にそろえる．
  // 何週間も前の残高との差は前日比と呼べないので，遡るのは 7 日までにする
  const baselineLookbackDays = 7;
  const baselineSince = new Date(today);
  baselineSince.setUTCDate(baselineSince.getUTCDate() - baselineLookbackDays);

  const recentHistories = await prisma.balanceHistory.findMany({
    where: {
      subAccount: { isHidden: false },
      date: {
        gte: baselineSince,
        lt: today,
      },
    },
    select: {
      balance: true,
      date: true,
      subAccountId: true,
      subAccount: {
        select: {
          assetType: true,
        },
      },
    },
    orderBy: { date: "asc" },
  });

  // 日付の昇順に上書きして，口座ごとに最新の記録だけを残す
  const latestHistoryBySubAccount = new Map<
    string,
    (typeof recentHistories)[number]
  >();
  for (const h of recentHistories) {
    latestHistoryBySubAccount.set(h.subAccountId, h);
  }
  const yesterdayHistories = [...latestHistoryBySubAccount.values()];

  // 全表示口座に基準の記録が存在する場合のみ前日比を計算する．
  // 記録のない口座（追加直後など）を 0 と比較すると「前日比 +¥8,000,000」のような
  // 誤った値が表示されるため，不完全時は null を返す（UI は「—」表示）．
  const visibleIds = new Set(subAccounts.map(sa => sa.id));
  const yesterdayIds = new Set(yesterdayHistories.map(h => h.subAccountId));
  const hasCompleteYesterdayHistory =
    visibleIds.size > 0 && [...visibleIds].every(id => yesterdayIds.has(id));

  const yesterdayTotal = yesterdayHistories.reduce(
    (sum, h) => sum + h.balance,
    0,
  );
  const dailyChange = hasCompleteYesterdayHistory
    ? netWorth - yesterdayTotal
    : null;

  // 基準が昨日でないと数日分の変化を「前日比」と読み違えるため，UI で基準日を示せるよう返す．
  // 口座ごとに基準日が異なりうるので，最も古い日を採る（その日以降の変化をすべて含むため）．
  // 画面は昨日の日付キー (YYYY-MM-DD) と比べるので，Date ではなく同じ形の文字列で返す
  const baselineDateKey = hasCompleteYesterdayHistory
    ? formatJSTDate(
        new Date(
          yesterdayHistories.reduce(
            (oldest, { date }) => Math.min(oldest, date.getTime()),
            Number.POSITIVE_INFINITY,
          ),
        ),
      )
    : null;

  const yesterdayByType: Record<string, number> = {};
  for (const h of yesterdayHistories) {
    yesterdayByType[h.subAccount.assetType] =
      (yesterdayByType[h.subAccount.assetType] ?? 0) + h.balance;
  }

  return {
    totalAssets,
    totalLiabilities,
    netWorth,
    dailyChange,
    baselineDateKey,
    byAssetType: byAssetType as Record<AssetType, number>,
    yesterdayByType: hasCompleteYesterdayHistory
      ? (yesterdayByType as Record<AssetType, number>)
      : null,
  };
}

/**
 * 指定された日数分の資産推移データを取得する関数である．
 * balanceHistory テーブルから直接残高履歴を取得する（MoneyForward の履歴ページから取得済み）．
 */
export async function getAssetHistory(days?: number, startDateKey?: string) {
  logger.info("Fetching asset history from balanceHistory...");

  // 残高履歴は JST 08:00（前日 23:00Z）で保存される．期間の起点は todayJST()（JST 00:00）から
  // UTC getter/setter で日単位にずらし，日ごとの集計は formatJSTDate で JST の日付に寄せる（TZ 非依存）
  const today = todayJST();
  let since = new Date(today);
  if (startDateKey) {
    since = new Date(`${startDateKey}T00:00:00+09:00`);
  } else if (days) {
    since.setUTCDate(since.getUTCDate() - days);
  } else {
    const oldestHistory = await prisma.balanceHistory.findFirst({
      select: { date: true },
      orderBy: { date: "asc" },
    });

    if (oldestHistory?.date) {
      since = new Date(oldestHistory.date);
      since.setUTCHours(0, 0, 0, 0);
    } else {
      since.setUTCFullYear(since.getUTCFullYear() - 1);
    }
  }

  const [subAccounts, histories, previous] = await Promise.all([
    prisma.subAccount.findMany({
      where: { isHidden: false },
      select: { id: true, assetType: true, balance: true },
    }),
    prisma.balanceHistory.findMany({
      where: { subAccount: { isHidden: false }, date: { gte: since } },
      select: { subAccountId: true, date: true, balance: true },
      orderBy: { date: "asc" },
    }),
    startDateKey
      ? prisma.$queryRaw<
          Array<{ subAccountId: string; date: Date; balance: number }>
        >(Prisma.sql`
      SELECT sa.id AS "subAccountId", prior.date, prior.balance
      FROM "SubAccount" sa
      CROSS JOIN LATERAL (
        SELECT date, balance FROM "BalanceHistory"
        WHERE "subAccountId" = sa.id AND date < ${since.toISOString()}::timestamp
        ORDER BY date DESC LIMIT 1
      ) prior
      WHERE NOT sa."isHidden"
    `)
      : [],
  ]);
  const assetTypeMap = new Map(subAccounts.map(sa => [sa.id, sa.assetType]));

  const createEmptyTotals = (): Record<AssetType, number> => ({
    CASH: 0,
    INVESTMENT: 0,
    CRYPTO: 0,
    POINT: 0,
    LIABILITY: 0,
  });

  // 日ごとに残高の差分を合計へ反映し，記録のない口座は前回値を引き継ぐ．
  const todayKey = formatJSTDate(today);
  const startKey =
    startDateKey && previous.length
      ? startDateKey
      : histories.length
        ? formatJSTDate(histories[0].date)
        : todayKey;
  const points = histories.map(history => ({
    ...history,
    dateKey: formatJSTDate(history.date),
  }));
  const totals = createEmptyTotals();
  const latestByAccount = new Map<string, number>();
  for (const row of previous) {
    latestByAccount.set(row.subAccountId, row.balance);
    totals[assetTypeMap.get(row.subAccountId) ?? "CASH"] += row.balance;
  }

  const grouped: Record<string, Record<AssetType, number>> = {};
  let pointIndex = 0;
  for (const dateKey of listDateKeysBetween(startKey, todayKey)) {
    while (
      pointIndex < points.length &&
      points[pointIndex].dateKey <= dateKey
    ) {
      const { subAccountId, balance } = points[pointIndex++];
      const assetType = assetTypeMap.get(subAccountId) ?? "CASH";
      totals[assetType] += balance - (latestByAccount.get(subAccountId) ?? 0);
      latestByAccount.set(subAccountId, balance);
    }
    grouped[dateKey] = { ...totals };
  }

  // 今日はその日の同期の前でも最新の値を出すため，口座の現在の残高で上書きする
  const todayTotals = createEmptyTotals();
  for (const sa of subAccounts) {
    todayTotals[sa.assetType] += sa.balance;
  }
  grouped[todayKey] = todayTotals;

  return Object.entries(grouped)
    .map(([date, values]) => ({
      date,
      ...values,
      total:
        (values.CASH ?? 0) +
        (values.INVESTMENT ?? 0) +
        (values.CRYPTO ?? 0) +
        (values.POINT ?? 0) +
        (values.LIABILITY ?? 0),
    }))
    .sort((a, b) => a.date.localeCompare(b.date)) as Array<{
    date: string;
    total: number;
    CASH: number;
    INVESTMENT: number;
    CRYPTO: number;
    POINT: number;
    LIABILITY: number;
  }>;
}

/** 選択した表示期間だけを読み込む． */
export async function getDashboardChartData(
  range: UnifiedTimeRange,
): Promise<Awaited<ReturnType<typeof getAssetHistory>>> {
  return getAssetHistory(
    undefined,
    getUnifiedTimeRangeStart(range) ?? undefined,
  );
}

/** 資産構成表で比較する日について，その日までに記録した残高を取得する． */
export async function getDashboardComparisons(
  dates: string[],
): Promise<Array<{ date: string; assetType: AssetType; balance: number }>> {
  if (!dates.length) return [];
  const keys = Prisma.join(dates.map(date => Prisma.sql`(${date}::date)`));
  const rows = await prisma.$queryRaw<
    Array<{ date: string; assetType: AssetType; balance: bigint }>
  >(Prisma.sql`
    SELECT comparisons.day::text AS date, sa."assetType", SUM(prior.balance) AS balance
    FROM (VALUES ${keys}) comparisons(day)
    CROSS JOIN "SubAccount" sa
    CROSS JOIN LATERAL (
      SELECT balance FROM "BalanceHistory"
      WHERE "subAccountId" = sa.id
        AND date < (comparisons.day + 1)::timestamp - interval '9 hours'
      ORDER BY date DESC LIMIT 1
    ) prior
    WHERE NOT sa."isHidden"
    GROUP BY comparisons.day, sa."assetType"
  `);
  return rows.map(row => ({ ...row, balance: Number(row.balance) }));
}

/**
 * 有効期限が 1 ヶ月以内に迫っているポイント情報を取得する関数である．
 * expirationDate は ISO 8601 形式の文字列で返す（Date ではない）．
 */
export async function getExpiringPoints() {
  logger.info("Checking for expiring points...");
  // 期限日は JST 日付の UTC 00:00（JST 09:00）で保存している．現在の瞬間と比べると，
  // 今日が期限のポイントが JST 09:00 以降に消えるため，JST の今日の日付で比べる (DASH-12)．
  // 上限は 1 か月後の同じ日にする．翌月 1 日までにすると，月末は 1〜2 日分しか出なかった
  const [year, month, day] = formatJSTDate(nowJST()).split("-").map(Number);
  const today = toUtcDateOnly(year, month, day);
  const oneMonthLater = shiftUtcDateOnlyByMonths(year, month, day, 1);

  const points = await prisma.pointDetail.findMany({
    where: {
      subAccount: { isHidden: false },
      expirationDate: {
        gte: today,
        lte: oneMonthLater,
      },
    },
    select: {
      id: true,
      points: true,
      expirationDate: true,
      subAccount: {
        select: {
          currentName: true,
          mainAccount: { select: { label: true } },
        },
      },
    },
    orderBy: {
      expirationDate: "asc",
    },
  });

  // 画面 (src/app/page.tsx) は ISO 文字列を受け取って JST の日付に直す前提なので，文字列で返す
  return points.map(p => ({
    ...p,
    expirationDate: p.expirationDate?.toISOString() ?? null,
  }));
}
