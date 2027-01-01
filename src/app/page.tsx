import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Minus,
} from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { getCurrentMonthIncomeExpense } from "@/actions/assets";
import {
  getDashboardChartData,
  getDashboardComparisons,
  getDashboardKPI,
  getExpiringPoints,
} from "@/actions/dashboard";
import { DashboardAreaChart } from "@/components/dashboard/dashboard-charts";
import {
  FinancialMetric,
  FinancialMetricGroup,
} from "@/components/financial-metric";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { addDaysToDateKey } from "@/lib/daily-series";
import logger from "@/lib/logger";
import {
  assetTypeColor,
  formatChangeRate,
  formatCurrency,
  formatJSTDate,
  formatSignedCurrency,
  shiftUtcDateOnlyByMonths,
} from "@/lib/utils";

/**
 * 常に最新のデータを表示させるため，動的レンダリングを強制する設定である．
 */
export const dynamic = "force-dynamic";

/**
 * ダッシュボードのメインページコンポーネントである．
 * ガイドブック原則:
 *   - 全体→部分の階層: KPI 指標 → 推移グラフ → 構成比 → 詳細通知
 *   - 左上に最も重要な情報を配置
 *   - 比較対象を提供（前日比・前月比）
 */
export const metadata: Metadata = {
  title: "ダッシュボード | My Assets",
  description: "資産全体の概況と推移を表示するダッシュボード",
};

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="ダッシュボード" />

      {/* layout で children 全体を Suspense に包むと，その内側で呼ぶ notFound() が
          HTTP 200 になる（口座詳細の soft 404）．データを待つ部分だけをページ内の Suspense に入れる */}
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardContent />
      </Suspense>
    </div>
  );
}

/**
 * ダッシュボードの KPI，推移グラフ，資産構成，ポイント期限を取得して描画する．
 */
async function DashboardContent() {
  logger.info("🏠 Rendering DashboardPage...");

  const [kpi, expiringPoints, monthlyIncomeExpense] = await Promise.all([
    getDashboardKPI(),
    getExpiringPoints(),
    getCurrentMonthIncomeExpense(),
  ]);

  // 前日比の基準が昨日でない（同期が止まっていた）ときは，数日分の変化を 1 日分と
  // 読み違えないよう「前日」ではなく基準日（MM/DD）を見出しにする (DASH-4)
  const yesterdayKey = addDaysToDateKey(formatJSTDate(new Date()), -1);
  const baselineLabel =
    kpi.baselineDateKey && kpi.baselineDateKey !== yesterdayKey
      ? kpi.baselineDateKey.slice(5).replace("-", "/")
      : "前日";

  // 前月比の表示（差が 0 の場合は中性の Minus アイコンを表示し，
  // 緑の「上昇」矢印を出さない）
  const renderMonthDiff = (diff: number, upIsGood: boolean) => {
    const upClass = upIsGood ? "text-success" : "text-danger";
    const downClass = upIsGood ? "text-danger" : "text-success";
    return (
      <>
        {diff > 0 ? (
          <ArrowUpRight className={`h-4 w-4 ${upClass} shrink-0`} />
        ) : diff < 0 ? (
          <ArrowDownRight className={`h-4 w-4 ${downClass} shrink-0`} />
        ) : (
          <Minus className="h-4 w-4 text-muted-foreground shrink-0" />
        )}
        <span
          className={
            diff > 0
              ? `${upClass} font-medium`
              : diff < 0
                ? `${downClass} font-medium`
                : "text-muted-foreground"
          }
        >
          {formatSignedCurrency(diff)}
        </span>
        <span className="text-muted-foreground">前月同期比</span>
      </>
    );
  };

  return (
    <>
      {/* 純資産は等幅の数字で 36 px と幅を取るので，1 列目を金額の幅より狭くしない（狭いと桁の途中で折り返す） */}
      <div className="grid gap-3 xl:grid-cols-[minmax(max-content,1fr)_3fr]">
        <FinancialMetric
          label="純資産"
          value={formatCurrency(kpi.netWorth)}
          featured
        >
          {kpi.dailyChange === null ? (
            <>
              <span className="text-muted-foreground">—</span>
              <span className="text-muted-foreground">前日比</span>
            </>
          ) : (
            <>
              {kpi.dailyChange > 0 ? (
                <ArrowUpRight className="h-4 w-4 text-success shrink-0" />
              ) : kpi.dailyChange < 0 ? (
                <ArrowDownRight className="h-4 w-4 text-danger shrink-0" />
              ) : (
                <Minus className="h-4 w-4 text-muted-foreground shrink-0" />
              )}
              <span
                className={
                  kpi.dailyChange > 0
                    ? "text-success font-medium"
                    : kpi.dailyChange < 0
                      ? "text-danger font-medium"
                      : "text-muted-foreground"
                }
              >
                {formatSignedCurrency(kpi.dailyChange)}
              </span>
              <span className="text-muted-foreground">{baselineLabel}比</span>
            </>
          )}
        </FinancialMetric>

        <FinancialMetricGroup>
          <FinancialMetric
            label="今月の収入"
            value={formatCurrency(monthlyIncomeExpense.current.income)}
            tone="positive"
          >
            {renderMonthDiff(
              monthlyIncomeExpense.current.income -
                monthlyIncomeExpense.previous.income,
              true,
            )}
          </FinancialMetric>
          <FinancialMetric
            label="今月の支出"
            value={formatCurrency(monthlyIncomeExpense.current.expense)}
            tone="negative"
          >
            {renderMonthDiff(
              monthlyIncomeExpense.current.expense -
                monthlyIncomeExpense.previous.expense,
              false,
            )}
          </FinancialMetric>
          <FinancialMetric
            label="今月の収支"
            value={formatCurrency(monthlyIncomeExpense.current.balance)}
            tone={
              monthlyIncomeExpense.current.balance >= 0
                ? "positive"
                : "negative"
            }
          >
            {renderMonthDiff(
              monthlyIncomeExpense.current.balance -
                monthlyIncomeExpense.previous.balance,
              true,
            )}
          </FinancialMetric>
        </FinancialMetricGroup>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>資産推移</CardTitle>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-[350px]" />}>
            <DashboardChart />
          </Suspense>
        </CardContent>
      </Card>

      <Suspense fallback={<Skeleton className="h-40" />}>
        <DashboardAssetComposition kpi={kpi} baselineLabel={baselineLabel} />
      </Suspense>

      {/* ── ポイント期限通知 ───────────────────── */}
      {expiringPoints.length > 0 && (
        <Card className="border-warning/50 bg-warning/10 overflow-hidden">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-warning">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              期限切れ間近のポイント
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {expiringPoints.map(p => (
                <div
                  key={p.id}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-warning/30 pb-3 last:border-0 last:pb-0 gap-2"
                >
                  <div className="flex flex-col min-w-0">
                    <span className="font-medium text-foreground wrap-anywhere text-sm">
                      {p.subAccount.mainAccount.label}
                    </span>
                    <span className="text-xs text-muted-foreground wrap-anywhere">
                      {p.subAccount.currentName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between sm:block sm:text-right w-full sm:w-auto">
                    <div className="text-warning type-numeric text-sm font-semibold">
                      {p.points.toLocaleString("ja-JP")} pt
                    </div>
                    <div className="text-xs text-warning">
                      {(() => {
                        if (!p.expirationDate) return "—";
                        // JST カレンダー日数の差で計算する（expirationDate は JST 日付の
                        // UTC 真夜中で保存されるため，時刻差の ceil では JST 00:00-09:00
                        // の窓で +1 日ずれる）．getExpiringPoints は expirationDate を
                        // ISO 文字列で返すため，new Date で Date に戻してから整形する
                        const daysLeft = Math.round(
                          (Date.parse(
                            formatJSTDate(new Date(p.expirationDate)),
                          ) -
                            Date.parse(formatJSTDate(new Date()))) /
                            86400000,
                        );
                        return daysLeft <= 0
                          ? "本日中に期限"
                          : `あと ${daysLeft} 日`;
                      })()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}

/** 初期の 1 カ月間の推移を描画する． */
async function DashboardChart(): Promise<React.JSX.Element> {
  return <DashboardAreaChart data={await getDashboardChartData("1M")} />;
}

/** 表に表示する 3 日分の残高を取得する． */
async function DashboardAssetComposition({
  kpi,
  baselineLabel,
}: {
  kpi: Awaited<ReturnType<typeof getDashboardKPI>>;
  baselineLabel: string;
}): Promise<React.JSX.Element> {
  const nowKey = formatJSTDate(new Date());
  const [year, month, day] = nowKey.split("-").map(Number);
  const oneWeekAgo = addDaysToDateKey(nowKey, -7);
  const oneMonthAgo = formatJSTDate(
    shiftUtcDateOnlyByMonths(year, month, day, -1),
  );
  const oneYearAgo = formatJSTDate(
    shiftUtcDateOnlyByMonths(year, month, day, -12),
  );
  const dates = [oneWeekAgo, oneMonthAgo, oneYearAgo];
  const rows = await getDashboardComparisons(dates);
  const availableDates = new Set(rows.map(row => row.date));
  const balances = new Map(
    rows.map(row => [`${row.date}:${row.assetType}`, row.balance]),
  );

  /** 履歴がない日と，記録はあるが区分合計が 0 円の日を区別する． */
  function findValue(date: string, key: string): number | null {
    return availableDates.has(date)
      ? (balances.get(`${date}:${key}`) ?? 0)
      : null;
  }

  const assetOnlySeries = [
    { key: "CASH", label: "預金・現金" },
    { key: "INVESTMENT", label: "投資信託・証券" },
    { key: "CRYPTO", label: "暗号資産" },
    { key: "POINT", label: "ポイント" },
  ] as const;

  // 演算子の優先度で `+` は `??` より高いため，各項を括弧で囲む必要がある
  // （囲まないと CASH が存在する限り totalAssets は CASH のみになる）
  const totalAssets =
    (kpi.byAssetType.CASH ?? 0) +
    (kpi.byAssetType.INVESTMENT ?? 0) +
    (kpi.byAssetType.CRYPTO ?? 0) +
    (kpi.byAssetType.POINT ?? 0);

  // 比較対象のデータが無い（null）場合は「—」を表示する．
  // 0 と比較すると「+X (0.00%)」という誤解を招く表示になるため．
  // 差が 0 なら増えた扱いの緑にせず，基準が 0 なら率を出さない (DASH-5)
  const renderChange = (current: number, ago: number | null) => {
    if (ago === null) {
      return <span className="text-muted-foreground">—</span>;
    }
    const change = current - ago;
    const rate = formatChangeRate(current, ago);
    return (
      <>
        <span
          className={
            change > 0
              ? "text-success"
              : change < 0
                ? "text-danger"
                : "text-muted-foreground"
          }
        >
          {change === 0 ? formatCurrency(0) : formatSignedCurrency(change)}
        </span>
        {rate !== null && (
          <span className="whitespace-nowrap text-muted-foreground ml-0.5">
            ({rate})
          </span>
        )}
      </>
    );
  };

  const rowsByType = assetOnlySeries.map(s => {
    const current = kpi.byAssetType[s.key] ?? 0;
    return {
      ...s,
      current,
      pct: totalAssets > 0 ? ((current / totalAssets) * 100).toFixed(1) : "0",
      comparisons: [
        {
          label: baselineLabel,
          ago: kpi.yesterdayByType
            ? (kpi.yesterdayByType[s.key] ?? null)
            : null,
        },
        { label: "1週間", ago: findValue(oneWeekAgo, s.key) },
        { label: "1カ月", ago: findValue(oneMonthAgo, s.key) },
        { label: "1年", ago: findValue(oneYearAgo, s.key) },
      ],
    };
  });

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle>資産構成詳細</CardTitle>
      </CardHeader>
      {/* 7 列の表は 900 px ほど必要で，狭い画面では金額と比較が横スクロールの先に隠れる．
          表が収まらない幅では，区分ごとに金額と比較を縦に並べる */}
      <CardContent className="@container">
        <div className="divide-y @min-[56rem]:hidden">
          {rowsByType.map(row => (
            <div key={row.key} className="space-y-2 py-3 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="flex min-w-0 items-center gap-1.5 text-sm text-foreground">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: assetTypeColor(row.key) }}
                  />
                  {row.label}
                </span>
                <span className="text-right type-numeric">
                  <span className="text-sm font-medium text-foreground">
                    {formatCurrency(row.current)}
                  </span>
                  <span className="ml-2 text-xs text-secondary-foreground">
                    {row.pct}%
                  </span>
                </span>
              </div>
              {/* 「ラベル 値」を横に並べると，隣の列の値とラベルが続いて見え，どの期間の値か読み違える．
                  ラベルの下に値を置くタイルにし，狭い幅では 2 列，広い幅では 4 列に並べる */}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs @md:grid-cols-4">
                {row.comparisons.map(comparison => (
                  <div key={comparison.label} className="min-w-0">
                    <dt className="text-muted-foreground">
                      {comparison.label}
                    </dt>
                    <dd className="flex flex-wrap gap-x-1 type-numeric">
                      {renderChange(row.current, comparison.ago)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
        <div className="hidden overflow-x-auto @min-[56rem]:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="whitespace-nowrap">カテゴリー</TableHead>
                <TableHead className="whitespace-nowrap text-right">
                  金額
                </TableHead>
                <TableHead className="whitespace-nowrap text-right">
                  比率
                </TableHead>
                {rowsByType[0].comparisons.map(comparison => (
                  <TableHead
                    key={comparison.label}
                    className="whitespace-nowrap text-right"
                  >
                    {comparison.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rowsByType.map(row => (
                <TableRow key={row.key}>
                  <TableCell className="whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: assetTypeColor(row.key) }}
                      />
                      <span className="whitespace-nowrap text-sm text-foreground">
                        {row.label}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right type-numeric text-sm font-medium text-foreground">
                    {formatCurrency(row.current)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right type-numeric text-sm text-secondary-foreground">
                    {row.pct}%
                  </TableCell>
                  {row.comparisons.map(comparison => (
                    <TableCell
                      key={comparison.label}
                      className="whitespace-nowrap text-right type-numeric text-sm"
                    >
                      {renderChange(row.current, comparison.ago)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * ダッシュボードのスケルトンローディングである．
 * 純資産，今月の収支，推移グラフ，資産構成の並びに合わせ，表示時のずれを抑える．
 */
function DashboardSkeleton() {
  // 包む div で親の space-y-6 が子に届かなくなるので，同じ間隔をここで付け直す．
  // スケルトンは見た目だけなので，読み込み中であることを status で伝える (UI-7)
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">読み込み中</span>
      <div className="grid gap-3 xl:grid-cols-[1fr_3fr]">
        <Skeleton className="h-[110px] w-full" />
        <Skeleton className="h-[200px] w-full sm:h-[110px]" />
      </div>
      <Skeleton className="h-[400px] w-full" />
      <Skeleton className="h-[280px] w-full" />
    </div>
  );
}
