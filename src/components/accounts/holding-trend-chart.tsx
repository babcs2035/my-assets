"use client";

import { ListPlus, TrendingUp } from "lucide-react";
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
import { getHoldingChartData } from "@/actions/account-charts";
import { UnifiedTimeRangeTabs } from "@/components/charts/unified-time-range-tabs";
import { useServerChartData } from "@/components/charts/use-server-chart-data";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ASSET_COLORS, CHART_COLORS } from "@/lib/chart-colors";
import { formatYAxisCurrency, getNiceChartDomain } from "@/lib/chart-format";
import { CHART_MOTION } from "@/lib/chart-motion";
import type { UnifiedTimeRange } from "@/lib/chart-time-range";
import { formatCurrency } from "@/lib/utils";

type Props = {
  accountId: string;
  holdings: Array<{ id: string; name: string }>;
  initialData: Awaited<ReturnType<typeof getHoldingChartData>>;
};

/** 選択した銘柄または合計の評価額と損益を表示する． */
export function HoldingTrendChart({
  accountId,
  holdings,
  initialData,
}: Props): React.JSX.Element | null {
  const [chosenId, setSelectedHoldingId] = useState("");
  const defaultId = holdings[0]?.id ?? "";
  const availableChoice = holdings.find(h => h.id === chosenId);
  const isTotal = chosenId === "total";
  const selectedHolding = isTotal
    ? undefined
    : (availableChoice ?? holdings[0]);
  const selectedHoldingId = isTotal ? "total" : (selectedHolding?.id ?? "");
  useEffect(() => {
    if (!isTotal && chosenId && !availableChoice) setSelectedHoldingId("");
  }, [isTotal, chosenId, availableChoice]);
  const [timeRange, setTimeRange] = useState<UnifiedTimeRange>("1M");
  const load = useCallback(
    () => getHoldingChartData(accountId, selectedHoldingId, timeRange),
    [accountId, selectedHoldingId, timeRange],
  );
  const { data, pending, failed, retry } = useServerChartData(
    `${selectedHoldingId}:${timeRange}`,
    `${defaultId}:1M`,
    initialData,
    load,
  );

  if (holdings.length === 0) return null;

  const chartDataToShow = data?.points ?? [];
  const latestPoint = data?.latest;
  const latestDate = latestPoint?.date;
  const currentValuation = latestPoint?.valuation ?? 0;
  const allValues = chartDataToShow.flatMap(d => [
    d.valuation,
    d.acquisitionCost,
  ]);
  const [domainMin, domainMax] = getNiceChartDomain(allValues);
  const totalGainLoss = latestPoint?.gainLoss ?? 0;
  const totalGainLossRate = latestPoint?.gainLossRate ?? 0;
  const isPositive = totalGainLoss >= 0;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-information" />
          銘柄推移
        </CardTitle>
        <div className="mt-2 grid gap-4 @lg/card-header:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0">
            <div className="type-metric text-foreground">
              {latestPoint ? formatCurrency(currentValuation) : "—"}
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm">
              <span className="text-muted-foreground wrap-anywhere">
                {isTotal ? "合計" : (selectedHolding?.name ?? "")}
              </span>
              {latestPoint && (
                <span
                  className={`font-medium tabular-nums ${isPositive ? "text-success" : "text-danger"}`}
                >
                  {totalGainLossRate >= 0 ? "+" : ""}
                  {totalGainLossRate.toFixed(2)}%
                </span>
              )}
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <Select
              value={selectedHoldingId}
              onValueChange={setSelectedHoldingId}
            >
              <SelectTrigger className="w-full" aria-label="表示する銘柄">
                <SelectValue placeholder="銘柄を選択" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="total">
                  <span className="inline-flex items-center gap-1.5">
                    <ListPlus className="h-3.5 w-3.5 text-muted-foreground" />
                    合計
                  </span>
                </SelectItem>
                {holdings.map(h => (
                  <SelectItem key={h.id} value={h.id}>
                    {h.name}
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
      ) : chartDataToShow.length === 0 ? (
        <CardContent className="flex items-center justify-center h-[250px] text-sm text-muted-foreground">
          選択した期間のデータがありません
          {latestDate && `（最新: ${latestDate}）`}
        </CardContent>
      ) : (
        <CardContent className="h-[250px] w-full p-0 pb-4 pr-4">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              aria-label="銘柄推移の面グラフ"
              data={chartDataToShow}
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
                    const p = payload[0]
                      .payload as (typeof chartDataToShow)[number];
                    return (
                      <div className="chart-tooltip">
                        <div className="mb-1.5 text-sm text-muted-foreground">
                          {String(p.date).replaceAll("-", "/")}
                        </div>
                        <div className="space-y-1.5 text-sm">
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-secondary-foreground">
                              取得価額
                            </span>
                            <span className="tabular-nums font-bold text-primary">
                              {formatCurrency(p.acquisitionCost)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-secondary-foreground">
                              評価額
                            </span>
                            <span className="tabular-nums font-bold text-foreground">
                              {formatCurrency(p.valuation)}
                            </span>
                          </div>
                          {p.unitPrice != null && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-secondary-foreground">
                                基準価額
                              </span>
                              <span className="tabular-nums font-bold text-foreground">
                                {formatCurrency(p.unitPrice)}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-secondary-foreground">
                              評価損益
                            </span>
                            <span
                              className={`tabular-nums font-bold ${p.gainLoss >= 0 ? "text-success" : "text-destructive"}`}
                            >
                              {formatCurrency(p.gainLoss)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-secondary-foreground">
                              損益率
                            </span>
                            <span
                              className={`tabular-nums font-bold ${p.gainLossRate >= 0 ? "text-success" : "text-destructive"}`}
                            >
                              {`${p.gainLossRate >= 0 ? "+" : ""}${p.gainLossRate.toFixed(2)}%`}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Area
                {...CHART_MOTION}
                type="linear"
                dataKey="acquisitionCost"
                stroke={CHART_COLORS.balance}
                strokeWidth={1.5}
                strokeDasharray="4 4"
                fillOpacity={0.16}
                fill={CHART_COLORS.balance}
              />
              <Area
                {...CHART_MOTION}
                type="linear"
                dataKey="valuation"
                stroke={ASSET_COLORS.INVESTMENT}
                strokeWidth={2}
                fillOpacity={0.16}
                fill={ASSET_COLORS.INVESTMENT}
              />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      )}
    </Card>
  );
}
