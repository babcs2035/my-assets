"use client";

import type { AssetType } from "@prisma/client";
import { ListPlus, Wallet } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  type AccountBalanceSeries,
  getAccountBalanceData,
} from "@/actions/account-charts";
import { UnifiedTimeRangeTabs } from "@/components/charts/unified-time-range-tabs";
import { useServerChartData } from "@/components/charts/use-server-chart-data";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CHART_COLORS } from "@/lib/chart-colors";
import { formatYAxisCurrency, getNiceChartDomain } from "@/lib/chart-format";
import { CHART_MOTION } from "@/lib/chart-motion";
import type { UnifiedTimeRange } from "@/lib/chart-time-range";
import { assetTypeColor, formatCurrency } from "@/lib/utils";

/** 選択した子口座または合計の残高を表示する． */
export function AccountBalanceChart({
  accountId,
  series,
  initialData,
  defaultAssetType = "CASH",
}: {
  accountId: string;
  series: AccountBalanceSeries[];
  initialData: Awaited<ReturnType<typeof getAccountBalanceData>>;
  defaultAssetType?: AssetType;
}): React.JSX.Element {
  const [selectedId, setSelectedId] = useState<string>("total");
  const [timeRange, setTimeRange] = useState<UnifiedTimeRange>("1M");

  const selectedSeries = series.find(s => s.id === selectedId) || series[0];
  const selectedSeriesId = selectedSeries?.id ?? "total";
  // 非表示になった子口座を再表示しても，選択が勝手に戻らないようにする．
  useEffect(() => {
    if (selectedId !== selectedSeriesId) setSelectedId(selectedSeriesId);
  }, [selectedId, selectedSeriesId]);
  const load = useCallback(
    () => getAccountBalanceData(accountId, selectedSeriesId, timeRange),
    [accountId, selectedSeriesId, timeRange],
  );
  const { data, pending, failed, retry } = useServerChartData(
    `${selectedSeriesId}:${timeRange}`,
    "total:1M",
    initialData,
    load,
  );

  // 選択中のシリーズの assetType を取得（なければデフォルト）
  const currentAssetType = selectedSeries?.assetType ?? defaultAssetType;
  const chartColor = assetTypeColor(currentAssetType);

  if (
    !selectedSeries ||
    (selectedSeriesId === "total" && !initialData.latest)
  ) {
    return (
      <Card className="h-full">
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <CardTitle>残高推移（日次）</CardTitle>
              <CardDescription className="text-sm">
                推移データがまだありません
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex items-center justify-center h-[250px] text-muted-foreground">
          —
        </CardContent>
      </Card>
    );
  }

  const chartData = data?.points ?? [];
  const latestDate = data?.latest?.date;
  const isTotalSeries = selectedSeries.id === "total";
  const hasSplitTotal =
    isTotalSeries &&
    Boolean(selectedSeries.hasLiabilitySeries) &&
    chartData.some(
      d => d.assetTotal !== undefined || d.liabilityTotal !== undefined,
    );

  // Y軸の最小・最大を算出（負債のマイナス値にも対応）
  const balances = chartData.map(d => d.balance);
  const minBalance = Math.min(...balances);
  const isLiability = currentAssetType === "LIABILITY";

  let domainMin: number;
  let domainMax: number;
  if (hasSplitTotal) {
    const assetMax = Math.max(...chartData.map(d => d.assetTotal ?? 0), 0);
    const liabilityMin = Math.min(
      ...chartData.map(d => d.liabilityTotal ?? 0),
      0,
    );
    domainMin = liabilityMin < 0 ? Math.floor(liabilityMin * 1.2) : 0;
    domainMax = assetMax > 0 ? Math.ceil(assetMax * 1.1) : 0;
  } else if (isLiability) {
    // 負債の場合: 下限は最小値にマージン、上限は0．
    // ただしカードの過払いや返金で残高が一時的に正になることがあり，上限を 0 に固定すると
    // その部分が見切れ，すべて正なら下限と上限が逆転するため，正の値があるときだけ上限を広げる (ACC-8)
    const maxBalance = Math.max(...balances);
    domainMin = minBalance < 0 ? Math.floor(minBalance * 1.1) : 0;
    domainMax = maxBalance > 0 ? Math.ceil(maxBalance * 1.1) : 0;
  } else if (minBalance < 0) {
    // 資産だがマイナスが含まれる場合
    domainMin = Math.floor(minBalance * 1.1);
    const [, maxVal] = getNiceChartDomain(balances);
    domainMax = maxVal;
  } else {
    const [, maxVal] = getNiceChartDomain(balances);
    domainMin = 0;
    domainMax = maxVal;
  }

  // 選択された時間範囲における最新の残高（通常は全期間の最新と同じだが安全に取る）
  const currentBalance =
    chartData.at(-1)?.balance ?? selectedSeries.currentBalance;

  return (
    <Card className="h-full">
      <CardHeader>
        <div className="grid gap-4 @lg/card-header:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 wrap-anywhere">
            <CardTitle className="mb-1">残高推移（日次）</CardTitle>
            <div className="type-metric text-foreground mt-2 mb-1">
              {formatCurrency(currentBalance)}
            </div>
            <CardDescription className="text-sm">
              {selectedSeries.name} の残高推移
            </CardDescription>
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <Select value={selectedSeriesId} onValueChange={setSelectedId}>
              <SelectTrigger className="w-full" aria-label="表示する子口座">
                <SelectValue>{selectedSeries.name}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {series.map(s => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.id === "total" ? (
                      <ListPlus className="h-3.5 w-3.5 text-muted-foreground" />
                    ) : (
                      <Wallet
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: assetTypeColor(s.assetType ?? "CASH") }}
                      />
                    )}
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <UnifiedTimeRangeTabs value={timeRange} onChange={setTimeRange} />
          </div>
        </div>
      </CardHeader>
      {pending || failed ? (
        <CardContent className="flex h-[250px] flex-col items-center justify-center gap-3 text-center text-sm text-muted-foreground">
          {pending ? (
            <LoadingIndicator />
          ) : (
            <p role="status">推移データの読み込みに失敗しました．</p>
          )}
          {failed && (
            <Button type="button" variant="outline" size="sm" onClick={retry}>
              再試行
            </Button>
          )}
        </CardContent>
      ) : chartData.length === 0 ? (
        <CardContent className="flex items-center justify-center h-[250px] text-sm text-muted-foreground">
          選択した期間のデータがありません
          {latestDate && `（最新: ${latestDate}）`}
        </CardContent>
      ) : (
        <CardContent className="h-[250px] w-full p-0 pb-4 pr-4">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              aria-label={`${selectedSeries.name} の残高推移（日次）の面グラフ`}
              data={chartData}
              margin={{ top: 10, right: 10, left: 30, bottom: 0 }}
            >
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
                tickFormatter={value => {
                  const [year, month, day] = String(value).split("-");
                  if (!year || !month || !day) return String(value);
                  return `${month}/${day}`;
                }}
                minTickGap={20}
              />
              <YAxis
                stroke="var(--color-chart-axis)"
                tickLine={false}
                axisLine={false}
                tickFormatter={value => formatYAxisCurrency(Number(value))}
                domain={[domainMin, domainMax]}
                tickCount={6}
                width={56}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload?.length) {
                    if (hasSplitTotal) {
                      const p = payload[0].payload as {
                        date: string;
                        balance: number;
                        assetTotal?: number;
                        liabilityTotal?: number;
                      };
                      return (
                        <div className="chart-tooltip">
                          <div className="mb-1.5 text-sm text-muted-foreground">
                            {String(p.date).replaceAll("-", "/")}
                          </div>
                          <div className="space-y-1.5 text-sm">
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-secondary-foreground">
                                資産
                              </span>
                              <span className="tabular-nums font-bold text-foreground">
                                {formatCurrency(p.assetTotal ?? 0)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-secondary-foreground">
                                負債
                              </span>
                              <span className="tabular-nums font-bold text-foreground">
                                {formatCurrency(p.liabilityTotal ?? 0)}
                              </span>
                            </div>
                            <div className="mt-1 border-t border-border pt-1 flex items-center justify-between gap-4">
                              <span className="text-secondary-foreground">
                                合計
                              </span>
                              <span className="tabular-nums font-bold text-foreground">
                                {formatCurrency(p.balance)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div className="chart-tooltip">
                        <div className="mb-1.5 text-sm text-muted-foreground">
                          {String(payload[0].payload.date).replaceAll("-", "/")}
                        </div>
                        <div className="tabular-nums text-sm font-bold text-foreground">
                          {formatCurrency(payload[0].value as number)}
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              {hasSplitTotal ? (
                <>
                  <Area
                    {...CHART_MOTION}
                    type="linear"
                    dataKey="assetTotal"
                    stroke={CHART_COLORS.balance}
                    strokeWidth={2}
                    fillOpacity={0.16}
                    fill={CHART_COLORS.balance}
                  />
                  <Area
                    {...CHART_MOTION}
                    type="linear"
                    dataKey="liabilityTotal"
                    stroke={CHART_COLORS.negative}
                    strokeWidth={2}
                    fillOpacity={0.16}
                    fill={CHART_COLORS.negative}
                  />
                </>
              ) : (
                <Area
                  {...CHART_MOTION}
                  key={selectedSeriesId}
                  type="linear"
                  dataKey="balance"
                  stroke={chartColor}
                  strokeWidth={2}
                  fillOpacity={0.16}
                  fill={chartColor}
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      )}
    </Card>
  );
}
