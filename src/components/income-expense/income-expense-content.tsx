"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  getAnnualIncomeExpense,
  getIncomeExpenseTrend,
  getMonthlyIncomeExpenseView,
} from "@/actions/income-expense";
import { ChartBreakdownRow } from "@/components/charts/chart-breakdown-row";
import { ChartLegendContent } from "@/components/charts/chart-legend-content";
import {
  ChartTooltipCard,
  type ChartTooltipRow,
} from "@/components/charts/chart-tooltip-card";
import {
  FinancialMetric,
  FinancialMetricGroup,
} from "@/components/financial-metric";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { MonthNavigator } from "@/components/ui/month-navigator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CategoryLevel } from "@/lib/cashflow-sankey";
import { CHART_COLORS } from "@/lib/chart-colors";
import { formatYAxisCurrency } from "@/lib/chart-format";
import { CHART_MOTION } from "@/lib/chart-motion";
import {
  formatCurrency,
  formatJSTDate,
  INCOME_EXPENSE_AGGREGATION_START_DATE,
  nowJST,
} from "@/lib/utils";

type TrendData = Awaited<ReturnType<typeof getMonthlyIncomeExpenseView>>;
type CategoryPiePoint =
  TrendData["views"][CategoryLevel]["incomePieData"][number];

/**
 * 内訳の項目名を返す．未分類の取引は / のない「未分類」にまとまり subCategory が null になるため，
 * 「未分類 / 未分類」と重ねて表示しない
 */
function categoryLabel(point: CategoryPiePoint): string {
  return point.subCategory
    ? `${point.mainCategory} / ${point.subCategory}`
    : point.mainCategory;
}

const TREND_SERIES_LABELS: Readonly<Record<string, string>> = {
  income: "収入",
  expense: "支出",
  balance: "収支",
};

/** 月別・年間の収支推移の tooltip に，系列ごとの金額の行を並べる． */
function trendTooltipRows(
  payload: ReadonlyArray<{
    dataKey?: unknown;
    value?: unknown;
    color?: string;
  }>,
): ChartTooltipRow[] {
  return payload.map(item => {
    const key = String(item.dataKey);
    const value = Number(item.value ?? 0);
    return {
      key,
      label: TREND_SERIES_LABELS[key] ?? key,
      color: item.color,
      // 支出は棒を下向きに描くため負の値で持っているが，金額は正で見せる
      value: formatCurrency(key === "expense" ? Math.abs(value) : value),
    };
  });
}

const CATEGORY_LEVEL_OPTIONS: ReadonlyArray<{
  value: CategoryLevel;
  label: string;
}> = [
  { value: "main", label: "大カテゴリー" },
  { value: "sub", label: "小カテゴリー" },
];

interface IncomeExpenseContentProps {
  initialYear: number;
  initialMonth: number;
  initialMonthly: TrendData | null;
  initialTrend: TrendRow[] | null;
  initialAnnual: Awaited<ReturnType<typeof getAnnualIncomeExpense>> | null;
}

type TrendRow = {
  period: string;
  income: number;
  expense: number;
  balance: number;
  cumulativeIncome: number;
  cumulativeExpense: number;
  cumulativeBalance: number;
};

const CashflowSankey = dynamic(
  () =>
    import("@/components/income-expense/cashflow-sankey").then(
      module => module.CashflowSankey,
    ),
  { ssr: false },
);

/** Sankey は表示領域に近づいた時点で読み込む． */
function DeferredCashflow({
  sankey,
  totalIncome,
  totalExpense,
}: React.ComponentProps<typeof CashflowSankey>): React.JSX.Element {
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!container.current || visible) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setVisible(true);
      },
      { rootMargin: "240px" },
    );
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div ref={container}>
      {visible ? (
        <CashflowSankey
          sankey={sankey}
          totalIncome={totalIncome}
          totalExpense={totalExpense}
        />
      ) : (
        <div style={{ height: sankey.height }} />
      )}
    </div>
  );
}

/** 選択期間の収支を表示し，期間が変わったデータを取得する． */
export function IncomeExpenseContent({
  initialYear,
  initialMonth,
  initialMonthly,
  initialTrend,
  initialAnnual,
}: IncomeExpenseContentProps): React.JSX.Element {
  const [year, setYear] = useState(initialYear);
  const [month, setMonth] = useState(initialMonth);
  const [monthlyData, setMonthlyData] = useState(initialMonthly);
  const [annualData, setAnnualData] = useState(initialAnnual ?? []);
  const [trendData, setTrendData] = useState(initialTrend ?? []);
  const [isLoading, setIsLoading] = useState(false);
  // キャッシュフローと内訳の円グラフで同じ単位を使い，図と表の項目を対応させる
  const [categoryLevel, setCategoryLevel] = useState<CategoryLevel>("sub");
  const [error, setError] = useState(
    initialMonthly ? null : "収支データの取得に失敗しました．",
  );
  const [annualError, setAnnualError] = useState(
    initialAnnual ? null : "年間収支の取得に失敗しました．",
  );
  const [trendError, setTrendError] = useState(
    initialTrend ? null : "月別収支推移の取得に失敗しました．",
  );
  const requestedMonth = useRef(`${initialYear}-${initialMonth}`);
  const requestedTrendYear = useRef(initialYear);
  // 月を素早く切り替えた際に古い応答が新しい応答を上書きしないよう，
  // リクエストの順序を管理する
  const requestIdRef = useRef(0);
  const trendRequestIdRef = useRef(0);

  useEffect(() => {
    if (requestedMonth.current === `${initialYear}-${initialMonth}`) {
      setMonthlyData(initialMonthly);
      setError(initialMonthly ? null : "収支データの取得に失敗しました．");
    }
    if (requestedTrendYear.current === initialYear) {
      setTrendData(initialTrend ?? []);
      setTrendError(initialTrend ? null : "月別収支推移の取得に失敗しました．");
    }
    setAnnualData(initialAnnual ?? []);
    setAnnualError(initialAnnual ? null : "年間収支の取得に失敗しました．");
  }, [initialMonthly, initialTrend, initialAnnual, initialYear, initialMonth]);

  // 年別データは月に依存しないため，マウント時と再試行時のみ取得する
  const fetchAnnual = useCallback(async () => {
    setAnnualError(null);
    try {
      const annual = await getAnnualIncomeExpense();
      setAnnualData(annual);
    } catch {
      // 月次の取得が成功していると月次のエラー表示は出ないため，年別は別に表示する
      setAnnualError("年間収支の取得に失敗しました．");
    }
  }, []);

  const fetchMonthly = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const data = await getMonthlyIncomeExpenseView(year, month);
      if (requestId !== requestIdRef.current) return;
      setMonthlyData(data);
    } catch {
      if (requestId !== requestIdRef.current) return;
      setMonthlyData(null);
      setError("収支データの取得に失敗しました．");
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  }, [year, month]);

  // 月別推移は年単位のデータなので，同じ年の中で月を切り替えても取り直さない
  const fetchTrend = useCallback(async () => {
    const requestId = ++trendRequestIdRef.current;
    setTrendError(null);
    try {
      const trend = await getIncomeExpenseTrend(year);
      if (requestId !== trendRequestIdRef.current) return;
      setTrendData(trend);
    } catch {
      if (requestId !== trendRequestIdRef.current) return;
      setTrendData([]);
      setTrendError("月別収支推移の取得に失敗しました．");
    }
  }, [year]);

  useEffect(() => {
    const period = `${year}-${month}`;
    if (period === requestedMonth.current) return;
    requestedMonth.current = period;
    void fetchMonthly();
  }, [year, month, fetchMonthly]);

  useEffect(() => {
    if (year === requestedTrendYear.current) return;
    requestedTrendYear.current = year;
    void fetchTrend();
  }, [year, fetchTrend]);

  // 月別推移データ（表示用）
  const monthlyTrend = useMemo(() => {
    return trendData
      .filter(d => d.period.startsWith(String(year)))
      .map(d => ({
        month: d.period.split("-")[1],
        income: d.income,
        expense: -d.expense,
        balance: d.balance,
      }));
  }, [year, trendData]);

  // 進行中の月・年は締まった期間と同じ見た目だと少なく見えて誤解されるため，「（途中）」と添える (IE-2)．
  // ブラウザの TZ に依存せず JST の年月で判定する
  const currentPeriodKey = formatJSTDate(nowJST()).slice(0, 7);
  const isInProgressMonth = (monthKey: string) =>
    `${year}-${monthKey}` === currentPeriodKey;
  const isInProgressYear = (yearValue: unknown) =>
    String(yearValue) === currentPeriodKey.slice(0, 4);

  const totalMonthlyIncome = monthlyData?.totalIncome ?? 0;
  const totalMonthlyExpense = monthlyData?.totalExpense ?? 0;
  const monthlyBalance = monthlyData?.balance ?? 0;

  const categoryView = monthlyData?.views[categoryLevel];
  const incomePieData = categoryView?.incomePieData ?? [];
  const expensePieData = categoryView?.expensePieData ?? [];
  const totalIncomeValue = totalMonthlyIncome;
  const totalExpenseValue = totalMonthlyExpense;

  // 年間推移データ
  const annualTrendData = useMemo(() => {
    return annualData.map(d => ({
      year: d.year,
      income: d.income,
      expense: -d.expense,
      balance: d.balance,
    }));
  }, [annualData]);

  // 選んだ年月を URL に残し，再読み込みしても今月に戻らないようにする (TX-7)．
  // router.replace だと force-dynamic のページをサーバーで描き直し，クライアントで取得済みの
  // データまで取り直すので，履歴の項目を置き換えるだけにする
  const changeMonth = (newYear: number, newMonth: number) => {
    setYear(newYear);
    setMonth(newMonth);
    const params = new URLSearchParams(window.location.search);
    params.set("month", `${newYear}-${String(newMonth).padStart(2, "0")}`);
    window.history.replaceState(null, "", `?${params.toString()}`);
  };

  return (
    <div className="space-y-6">
      {/* 年月セレクターと累計表示 */}
      <div className="space-y-4">
        <MonthNavigator
          year={year}
          month={month}
          // 年間推移・月別推移は集計開始日以降しか数えないため，それより前の月を選べると
          // KPI だけ出て推移に年がない食い違いになる (IE-8)
          minDate={INCOME_EXPENSE_AGGREGATION_START_DATE}
          onMonthChange={changeMonth}
          onThisMonth={() => {
            // ブラウザの TZ に依存せず JST の年月を判定する
            const nowKey = formatJSTDate(nowJST());
            changeMonth(Number(nowKey.slice(0, 4)), Number(nowKey.slice(5, 7)));
          }}
        />

        {/* 推移・年間の失敗はそれぞれの場所に出し，取得できた KPI を隠さない */}
        {error ? (
          <div className="flex flex-col items-center gap-3 py-8 border border-danger/40 bg-danger/10 rounded-lg">
            <p className="text-sm text-danger">{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void fetchMonthly();
              }}
            >
              再試行
            </Button>
          </div>
        ) : isLoading && !monthlyData ? (
          // スピナーは初回だけにする．月の切り替えのたびに KPI がスピナーへ替わると高さが変わって
          // 下のチャートが跳ねるため，2 回目以降は前の値を減光して残す (IE-5)
          <div className="flex items-center justify-center py-8">
            <LoadingIndicator />
          </div>
        ) : totalMonthlyIncome === 0 && totalMonthlyExpense === 0 ? (
          <div
            className={`flex items-center justify-center py-8 text-sm text-muted-foreground border border-dashed border-border rounded-md transition-opacity ${isLoading ? "opacity-50" : ""}`}
          >
            この月には取引データがありません
          </div>
        ) : (
          <div aria-busy={isLoading}>
            <FinancialMetricGroup
              className={
                isLoading
                  ? "opacity-50 transition-opacity"
                  : "transition-opacity"
              }
            >
              <FinancialMetric
                label={`${Number(month)}月の収入`}
                value={formatCurrency(totalMonthlyIncome)}
                tone="positive"
              />
              <FinancialMetric
                label={`${Number(month)}月の支出`}
                value={formatCurrency(totalMonthlyExpense)}
                tone="negative"
              />
              <FinancialMetric
                label={`${Number(month)}月の収支`}
                value={formatCurrency(monthlyBalance)}
                tone={monthlyBalance >= 0 ? "positive" : "negative"}
              />
            </FinancialMetricGroup>
          </div>
        )}
      </div>

      {/* 読み込み中はチャート領域を減光する
          （月の切り替え中に前月のデータが当月のデータのように見えるのを防ぐため） */}
      <div
        className={
          isLoading && monthlyData
            ? "@container space-y-4 pointer-events-none opacity-50 transition-opacity"
            : "@container space-y-4 transition-opacity"
        }
      >
        {/* キャッシュフロー可視化（Sankey ダイアグラム・3 カラム構成）
            Sankey 図のデータは収入と支出の両方がないと null になるため，そのときは空のカードを出さない */}
        {(incomePieData.length > 0 || expensePieData.length > 0) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-sm text-muted-foreground">分類の単位</span>
            <Tabs
              value={categoryLevel}
              onValueChange={next => setCategoryLevel(next as CategoryLevel)}
            >
              <TabsList className="h-9 p-0.5 pointer-coarse:group-data-[orientation=horizontal]/tabs:h-12">
                {CATEGORY_LEVEL_OPTIONS.map(option => (
                  <TabsTrigger
                    key={option.value}
                    value={option.value}
                    className="h-8 px-3 py-0 text-sm leading-none pointer-coarse:h-11"
                  >
                    {option.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
        )}

        {monthlyData && categoryView?.sankey && (
          <Card>
            <CardHeader>
              <CardTitle>キャッシュフロー</CardTitle>
            </CardHeader>
            <CardContent>
              <DeferredCashflow
                sankey={categoryView.sankey}
                totalIncome={monthlyData.totalIncome}
                totalExpense={monthlyData.totalExpense}
              />
            </CardContent>
          </Card>
        )}

        {/* カテゴリ別内訳（円グラフ） */}
        {(incomePieData.length > 0 || expensePieData.length > 0) && (
          <div className="grid gap-4 @min-[46rem]:grid-cols-2">
            {incomePieData.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-success">収入内訳</CardTitle>
                </CardHeader>
                <CardContent>
                  <div
                    className="flex items-center gap-6"
                    style={{ flexDirection: "column" }}
                  >
                    {/* 円は中央に描き，描画域はカードの幅まで広げる．tooltip は描画域の中に収まるよう配置されるため，
                        描画域が円の大きさだと長い項目名の tooltip がカードの外まではみ出す */}
                    <div className="h-48 w-full">
                      <ChartContainer
                        config={Object.fromEntries(
                          incomePieData.map((d, i) => [
                            `income-${i}`,
                            { label: d.name, color: d.fill },
                          ]),
                        )}
                        className="h-full w-full"
                      >
                        <PieChart aria-label="収入内訳の円グラフ">
                          <Pie
                            {...CHART_MOTION}
                            data={incomePieData}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={40}
                            outerRadius={70}
                            strokeWidth={2}
                            stroke="var(--color-card)"
                          >
                            {incomePieData.map(entry => (
                              <Cell key={entry.name} fill={entry.fill} />
                            ))}
                          </Pie>
                          <ChartTooltip
                            wrapperStyle={{ zIndex: 100 }}
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null;
                              const point = payload[0]
                                .payload as CategoryPiePoint;
                              return (
                                <ChartTooltipCard
                                  rows={[
                                    {
                                      key: point.name,
                                      label: categoryLabel(point),
                                      color: point.fill,
                                      value: formatCurrency(point.value),
                                    },
                                  ]}
                                />
                              );
                            }}
                          />
                        </PieChart>
                      </ChartContainer>
                    </div>
                    <div className="@container w-full divide-y">
                      {/* incomeByCategory はサーバー側で金額降順にソート済み */}
                      {incomePieData.map(item => {
                        const pct =
                          totalIncomeValue > 0
                            ? ((item.value / totalIncomeValue) * 100).toFixed(1)
                            : "0";
                        return (
                          <ChartBreakdownRow
                            key={item.name}
                            label={categoryLabel(item)}
                            color={item.fill}
                            amount={item.value}
                            percentage={pct}
                          />
                        );
                      })}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {expensePieData.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-danger">支出内訳</CardTitle>
                </CardHeader>
                <CardContent>
                  <div
                    className="flex items-center gap-6"
                    style={{ flexDirection: "column" }}
                  >
                    {/* 円は中央に描き，描画域はカードの幅まで広げる．tooltip は描画域の中に収まるよう配置されるため，
                        描画域が円の大きさだと長い項目名の tooltip がカードの外まではみ出す */}
                    <div className="h-48 w-full">
                      <ChartContainer
                        config={Object.fromEntries(
                          expensePieData.map((d, i) => [
                            `expense-${i}`,
                            { label: d.name, color: d.fill },
                          ]),
                        )}
                        className="h-full w-full"
                      >
                        <PieChart aria-label="支出内訳の円グラフ">
                          <Pie
                            {...CHART_MOTION}
                            data={expensePieData}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={40}
                            outerRadius={70}
                            strokeWidth={2}
                            stroke="var(--color-card)"
                          >
                            {expensePieData.map(entry => (
                              <Cell key={entry.name} fill={entry.fill} />
                            ))}
                          </Pie>
                          <ChartTooltip
                            wrapperStyle={{ zIndex: 100 }}
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null;
                              const point = payload[0]
                                .payload as CategoryPiePoint;
                              return (
                                <ChartTooltipCard
                                  rows={[
                                    {
                                      key: point.name,
                                      label: categoryLabel(point),
                                      color: point.fill,
                                      value: formatCurrency(point.value),
                                    },
                                  ]}
                                />
                              );
                            }}
                          />
                        </PieChart>
                      </ChartContainer>
                    </div>
                    <div className="@container w-full divide-y">
                      {/* expenseByCategory はサーバー側で金額降順にソート済み */}
                      {expensePieData.map(item => {
                        const pct =
                          totalExpenseValue > 0
                            ? ((item.value / totalExpenseValue) * 100).toFixed(
                                1,
                              )
                            : "0";
                        return (
                          <ChartBreakdownRow
                            key={item.name}
                            label={categoryLabel(item)}
                            color={item.fill}
                            amount={item.value}
                            percentage={pct}
                          />
                        );
                      })}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* 月別収支推移（棒グラフ＋折れ線グラフ） */}
        {trendError && (
          <div className="flex flex-col items-center gap-3 py-8 border border-danger/40 bg-danger/10 rounded-lg">
            <p className="text-sm text-danger">{trendError}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void fetchTrend();
              }}
            >
              再試行
            </Button>
          </div>
        )}
        {!trendError && monthlyTrend.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>{year}年 月別収支推移</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-[300px] w-full">
                <ChartContainer
                  config={{
                    income: {
                      label: "収入",
                      color: CHART_COLORS.positive,
                    },
                    expense: {
                      label: "支出",
                      color: CHART_COLORS.negative,
                    },
                    balance: {
                      label: "収支",
                      color: CHART_COLORS.balance,
                    },
                  }}
                  className="h-full w-full"
                >
                  <ComposedChart
                    aria-label="月別収支推移の棒グラフと折れ線グラフ"
                    data={monthlyTrend}
                    margin={{ top: 10, right: 10, left: 10, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="var(--color-chart-grid)"
                    />
                    <XAxis
                      dataKey="month"
                      stroke="var(--color-chart-axis)"
                      tickLine={false}
                      axisLine={false}
                      // period は "YYYY-MM" なので月はゼロ埋め文字列（"01" 等）
                      tickFormatter={v => `${Number(v)}月`}
                      // recharts は tickFormatter の文字列の幅で目盛りを間引くため，「（途中）」を同じ行に
                      // 足すとモバイル幅で隣の月が消える．2 行目に描いて間隔の計算に含めない
                      height={40}
                      tick={({ x, y, payload, fill }) => (
                        <g transform={`translate(${x},${y})`}>
                          <text
                            className="recharts-cartesian-axis-tick-value"
                            textAnchor="middle"
                            fill={fill}
                          >
                            <tspan x={0} dy="0.71em">
                              {Number(payload.value)}月
                            </tspan>
                            {isInProgressMonth(String(payload.value)) && (
                              <tspan x={0} dy="1.2em">
                                （途中）
                              </tspan>
                            )}
                          </text>
                        </g>
                      )}
                    />
                    <YAxis
                      stroke="var(--color-chart-axis)"
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={value =>
                        formatYAxisCurrency(Number(value))
                      }
                      width={56}
                    />
                    <ChartTooltip
                      wrapperStyle={{ zIndex: 100 }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const month = payload[0]?.payload?.month;
                        return (
                          <ChartTooltipCard
                            title={
                              <span className="type-numeric">
                                {year}年{Number(month)}月
                              </span>
                            }
                            rows={trendTooltipRows(payload)}
                          />
                        );
                      }}
                    />
                    <Legend
                      content={ChartLegendContent}
                      formatter={value => {
                        const labels: Record<string, string> = {
                          income: "収入",
                          expense: "支出",
                          balance: "収支",
                        };
                        return labels[value] ?? value;
                      }}
                      wrapperStyle={{ fontSize: "12px" }}
                    />
                    <Bar
                      {...CHART_MOTION}
                      dataKey="income"
                      fill="var(--color-income)"
                      radius={[4, 4, 0, 0]}
                      stackId="positive"
                    />
                    <Bar
                      {...CHART_MOTION}
                      dataKey="expense"
                      fill="var(--color-expense)"
                      radius={[4, 4, 0, 0]}
                      stackId="negative"
                    />
                    <Line
                      {...CHART_MOTION}
                      type="linear"
                      dataKey="balance"
                      stroke="var(--color-balance)"
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4 }}
                    />
                  </ComposedChart>
                </ChartContainer>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* 年間収支推移（折れ線グラフ） */}
      {annualError && (
        <div className="flex flex-col items-center gap-3 py-8 border border-danger/40 bg-danger/10 rounded-lg">
          <p className="text-sm text-danger">{annualError}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void fetchAnnual();
            }}
          >
            再試行
          </Button>
        </div>
      )}
      {!annualError && annualTrendData.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle>年間収支推移</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[250px] w-full">
              <ChartContainer
                config={{
                  income: {
                    label: "収入",
                    color: CHART_COLORS.positive,
                  },
                  expense: {
                    label: "支出",
                    color: CHART_COLORS.negative,
                  },
                  balance: {
                    label: "収支",
                    color: CHART_COLORS.balance,
                  },
                }}
                className="h-full w-full"
              >
                <ComposedChart
                  aria-label="年間収支推移の棒グラフと折れ線グラフ"
                  data={annualTrendData}
                  margin={{ top: 10, right: 10, left: 10, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="var(--color-chart-grid)"
                  />
                  <XAxis
                    dataKey="year"
                    stroke="var(--color-chart-axis)"
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={v =>
                      `${v}${isInProgressYear(v) ? "（途中）" : ""}`
                    }
                  />
                  <YAxis
                    stroke="var(--color-chart-axis)"
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={value => formatYAxisCurrency(Number(value))}
                    width={56}
                  />
                  <ChartTooltip
                    wrapperStyle={{ zIndex: 100 }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const year = payload[0]?.payload?.year;
                      return (
                        <ChartTooltipCard
                          title={<span className="type-numeric">{year}年</span>}
                          rows={trendTooltipRows(payload)}
                        />
                      );
                    }}
                  />
                  <Legend
                    content={ChartLegendContent}
                    formatter={value => {
                      const labels: Record<string, string> = {
                        income: "収入",
                        expense: "支出",
                        balance: "収支",
                      };
                      return labels[value] ?? value;
                    }}
                    wrapperStyle={{ fontSize: "12px" }}
                  />
                  <Bar
                    {...CHART_MOTION}
                    dataKey="income"
                    fill="var(--color-income)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    {...CHART_MOTION}
                    dataKey="expense"
                    fill="var(--color-expense)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Line
                    {...CHART_MOTION}
                    type="linear"
                    dataKey="balance"
                    stroke="var(--color-balance)"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                </ComposedChart>
              </ChartContainer>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
