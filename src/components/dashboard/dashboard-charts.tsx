"use client";

import dayjs from "dayjs";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { getDashboardChartData } from "@/actions/dashboard";
import { UnifiedTimeRangeTabs } from "@/components/charts/unified-time-range-tabs";
import { useServerChartData } from "@/components/charts/use-server-chart-data";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
} from "@/components/ui/chart";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import {
  formatYAxisCurrency,
  getNiceAxisTicks,
  getNiceChartDomain,
} from "@/lib/chart-format";
import { CHART_MOTION } from "@/lib/chart-motion";
import {
  filterByUnifiedTimeRange,
  type UnifiedTimeRange,
} from "@/lib/chart-time-range";
import { assetTypeColor, formatCurrency } from "@/lib/utils";

/**
 * 資産推移の系列である．色は口座・資産ページと揃えるため assetTypeColor から取る
 */
const areaSeries = [
  { key: "CASH", label: "預金・現金", color: assetTypeColor("CASH") },
  {
    key: "INVESTMENT",
    label: "投資信託・証券",
    color: assetTypeColor("INVESTMENT"),
  },
  { key: "CRYPTO", label: "暗号資産", color: assetTypeColor("CRYPTO") },
  { key: "POINT", label: "ポイント", color: assetTypeColor("POINT") },
  { key: "LIABILITY", label: "負債", color: assetTypeColor("LIABILITY") },
] as const;

/**
 * チャートのカラー配色とラベルを定義する設定オブジェクトである．
 */
const chartConfig = {
  cash: { label: "預金・現金", color: areaSeries[0].color },
  investment: { label: "投資信託・証券", color: areaSeries[1].color },
  crypto: { label: "暗号資産", color: areaSeries[2].color },
  point: { label: "ポイント", color: areaSeries[3].color },
  liability: { label: "負債", color: areaSeries[4].color },
} satisfies ChartConfig;

const tooltipCardClassName = "chart-tooltip relative z-50";

interface DashboardAreaChartProps {
  data: Array<{
    date: string;
    total: number;
    CASH: number;
    INVESTMENT: number;
    CRYPTO: number;
    POINT: number;
    LIABILITY: number;
  }>;
}

/**
 * ダッシュボードに表示する資産推移 (積み上げエリアチャート) コンポーネントである．
 * ガイドブック:
 *   - グリッド線は最小限（水平のみ）
 *   - 不要な装飾を排除
 *   - 凡例をグラフと隣接
 *   - Y軸原点を0に設定
 */
export function DashboardAreaChart({
  data,
}: DashboardAreaChartProps): React.JSX.Element {
  const [mounted, setMounted] = useState(false);
  const [timeRange, setTimeRange] = useState<UnifiedTimeRange>("1M");
  const requestedRange = timeRange === "1W" ? "1M" : timeRange;
  const load = useCallback(
    () => getDashboardChartData(requestedRange),
    [requestedRange],
  );
  const {
    data: history,
    pending,
    failed,
  } = useServerChartData(requestedRange, "1M", data, load);
  const [visibleSeries, setVisibleSeries] = useState<
    Record<(typeof areaSeries)[number]["key"], boolean>
  >({
    CASH: true,
    INVESTMENT: true,
    CRYPTO: true,
    POINT: true,
    LIABILITY: true,
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  // useMemo を early return より前に配置．
  // 期間内が空でも全期間に差し替えない（同期が止まったときに「1週間」のまま全期間が出て気付けないため）
  const chartData = useMemo(
    () => filterByUnifiedTimeRange(history ?? [], timeRange, d => d.date),
    [history, timeRange],
  );

  // 期間内がすべて 0 の系列は描画しても線が 0 に張り付くだけなので，凡例ごと無効にする．
  // 以前は凡例がオンのまま空表示になり「表示する項目を選択してください」と出て，押しても何も変わらなかった (DASH-10)
  const seriesKeysWithData = useMemo(
    () =>
      new Set(
        areaSeries
          .filter(item => chartData.some(d => Number(d[item.key] ?? 0) !== 0))
          .map(item => item.key),
      ),
    [chartData],
  );
  const activeSeries = areaSeries.filter(
    item => visibleSeries[item.key] && seriesKeysWithData.has(item.key),
  );
  const hasVisibleSeries = activeSeries.length > 0;

  if (!mounted) {
    return (
      <div className="relative flex min-h-[200px] w-full h-[350px] items-center justify-center rounded-md bg-background/80">
        <LoadingIndicator />
      </div>
    );
  }

  // 1 点だけだと AreaChart は線を描画できず空白になるため，
  // 2 点未満は空状態としてメッセージを表示する
  if (chartData.length < 2 || !hasVisibleSeries) {
    return (
      <div className="flex flex-col gap-3">
        <UnifiedTimeRangeTabs value={timeRange} onChange={setTimeRange} />
        <div className="flex h-60 w-full items-center justify-center text-sm text-muted-foreground border border-dashed border-border rounded-md">
          {pending ? (
            <LoadingIndicator />
          ) : failed ? (
            "推移データの読み込みに失敗しました．"
          ) : (history?.length ?? 0) === 0 ? (
            "表示するデータがありません"
          ) : chartData.length === 0 ? (
            `選択した期間のデータがありません（最新: ${history?.at(-1)?.date}）`
          ) : chartData.length === 1 ? (
            "データが 1 件のみのため，グラフを描画できません"
          ) : seriesKeysWithData.size === 0 ? (
            "選択した期間の残高はすべて 0 円です"
          ) : (
            "表示する項目を選択してください"
          )}
        </div>
        <SeriesLegend
          visibleSeries={visibleSeries}
          seriesKeysWithData={seriesKeysWithData}
          onToggle={key =>
            setVisibleSeries(prev => ({ ...prev, [key]: !prev[key] }))
          }
        />
      </div>
    );
  }

  // 資産系列（LIABILITY以外）の積み上げ合計を計算
  const assetSeries = activeSeries.filter(item => item.key !== "LIABILITY");
  const liabilitySeries = activeSeries.filter(item => item.key === "LIABILITY");

  const totals = chartData.map(d =>
    assetSeries.reduce((sum, item) => sum + Number(d[item.key] ?? 0), 0),
  );
  const [, maxVal] = getNiceChartDomain(totals);

  // 負債がある場合はY軸の下限を負の値に対応させる
  let minVal = 0;
  if (liabilitySeries.length > 0) {
    const liabilityValues = chartData.map(d => Number(d.LIABILITY ?? 0));
    const minLiability = Math.min(...liabilityValues);
    if (minLiability < 0) {
      // 負債の最小値に20%のマージンを追加
      minVal = Math.floor(minLiability * 1.2);
    }
  }
  const yTicks = getNiceAxisTicks(minVal, maxVal);

  return (
    <div className="flex flex-col gap-3">
      <UnifiedTimeRangeTabs
        value={timeRange}
        onChange={setTimeRange}
        className="w-full lg:w-auto"
      />
      <div className="h-[280px] w-full">
        <ChartContainer config={chartConfig} className="h-full w-full">
          <AreaChart
            aria-label="資産推移（積み上げ・日次）の面グラフ"
            data={chartData}
            margin={{ top: 10, right: 10, left: 10, bottom: 0 }}
          >
            {/* ガイドブック: グリッド線は水平のみ、薄色 */}
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="var(--color-chart-grid)"
            />
            <XAxis
              dataKey="date"
              stroke="var(--color-chart-axis)"
              tickLine={false}
              axisLine={false}
              tickFormatter={value => dayjs(value).format("MM/DD")}
              minTickGap={30}
            />
            {/* ガイドブック: Y軸原点を0に */}
            <YAxis
              stroke="var(--color-chart-axis)"
              tickLine={false}
              axisLine={false}
              tickFormatter={value => formatYAxisCurrency(Number(value))}
              domain={[yTicks[0], yTicks[yTicks.length - 1]]}
              ticks={yTicks}
              width={56}
            />
            <ChartTooltip
              wrapperStyle={{ zIndex: 100 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const date = payload[0]?.payload?.date;

                return (
                  <div className={tooltipCardClassName}>
                    <div className="mb-1.5 text-sm text-muted-foreground">
                      {dayjs(date).format("YYYY/MM/DD")}
                    </div>
                    <div className="space-y-1.5">
                      {activeSeries
                        .map(series =>
                          payload.find(
                            item => String(item.name) === series.key,
                          ),
                        )
                        .filter(item => item !== undefined)
                        .map(item => {
                          const label =
                            item.name === "CASH"
                              ? "預金・現金"
                              : item.name === "INVESTMENT"
                                ? "投資信託・証券"
                                : item.name === "CRYPTO"
                                  ? "暗号資産"
                                  : item.name === "POINT"
                                    ? "ポイント"
                                    : item.name === "LIABILITY"
                                      ? "負債"
                                      : String(item.name ?? "");

                          return (
                            <div
                              key={String(item.dataKey)}
                              className="flex items-center justify-between gap-4 text-sm"
                            >
                              <span className="flex items-center gap-1.5 text-secondary-foreground">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: item.color }}
                                />
                                {label}
                              </span>
                              <span className="tabular-nums font-bold text-foreground">
                                {formatCurrency(Number(item.value ?? 0))}
                              </span>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                );
              }}
            />
            {/* 資産系列（積み上げ） */}
            {assetSeries.map(item => (
              <Area
                {...CHART_MOTION}
                key={item.key}
                dataKey={item.key}
                type="linear"
                fill={item.color}
                stroke={item.color}
                strokeWidth={2}
                fillOpacity={0.22}
                stackId="a"
              />
            ))}
            {/* 負債系列（独立・マイナス域） */}
            {liabilitySeries.map(item => (
              <Area
                {...CHART_MOTION}
                key={item.key}
                dataKey={item.key}
                type="linear"
                fill={item.color}
                stroke={item.color}
                strokeWidth={2}
                fillOpacity={0.22}
              />
            ))}
          </AreaChart>
        </ChartContainer>
      </div>
      {/* ガイドブック: 凡例をグラフ直下に隣接 */}
      <SeriesLegend
        visibleSeries={visibleSeries}
        seriesKeysWithData={seriesKeysWithData}
        onToggle={key =>
          setVisibleSeries(prev => ({ ...prev, [key]: !prev[key] }))
        }
      />
    </div>
  );
}

/**
 * 凡例コンポーネント（エリアチャート用）
 */
function SeriesLegend({
  visibleSeries,
  seriesKeysWithData,
  onToggle,
}: {
  visibleSeries: Record<(typeof areaSeries)[number]["key"], boolean>;
  seriesKeysWithData: ReadonlySet<(typeof areaSeries)[number]["key"]>;
  onToggle: (key: (typeof areaSeries)[number]["key"]) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-secondary-foreground">
      {areaSeries.map(item => {
        const hasData = seriesKeysWithData.has(item.key);
        const isOn = visibleSeries[item.key] && hasData;
        return (
          <button
            type="button"
            key={item.key}
            onClick={() => onToggle(item.key)}
            disabled={!hasData}
            aria-pressed={isOn}
            title={hasData ? undefined : "この期間のデータはありません"}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 transition-colors pointer-coarse:min-h-11 disabled:cursor-not-allowed disabled:line-through ${
              isOn
                ? "border-border bg-muted/60 text-foreground"
                : "border-border bg-muted text-muted-foreground"
            }`}
          >
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{
                backgroundColor: item.color,
                opacity: isOn ? 1 : 0.35,
              }}
            />
            <span className="whitespace-nowrap">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
