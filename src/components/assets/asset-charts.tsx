"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
// 資産ページでツールチップを持つチャートを描画する．
import { CHART_COLORS } from "@/lib/chart-colors";
import { formatYAxisCurrency } from "@/lib/chart-format";
import { CHART_MOTION } from "@/lib/chart-motion";
import { formatCurrency } from "@/lib/utils";

/** 資産・負債の円グラフを表示する． */
export function AssetPieChart({
  data,
  label,
}: {
  data: Array<{ id?: string; name: string; value: number; fill: string }>;
  label: string;
}): React.JSX.Element {
  return (
    <ChartContainer
      config={Object.fromEntries(
        data.map(d => [d.name, { label: d.name, color: d.fill }]),
      )}
      className="h-full w-full"
    >
      <PieChart aria-label={label}>
        <Pie
          {...CHART_MOTION}
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius={30}
          outerRadius={65}
          strokeWidth={2}
          stroke="var(--color-card)"
        >
          {data.map(entry => (
            <Cell key={entry.id ?? entry.name} fill={entry.fill} />
          ))}
        </Pie>
        <ChartTooltip
          wrapperStyle={{ zIndex: 100 }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const item = payload[0];
            return (
              <div className="chart-tooltip relative z-50">
                <div className="mb-1.5 text-sm text-muted-foreground">
                  {String(item.name ?? "")}
                </div>
                <div className="tabular-nums text-sm font-semibold text-foreground">
                  {formatCurrency(Number(item.value ?? 0))}
                </div>
              </div>
            );
          }}
        />
      </PieChart>
    </ChartContainer>
  );
}

/** 資産と負債・純資産を並べて表示する． */
export function BalanceSheetChart({
  totalAssets,
  totalLiabilities,
  netWorth,
}: {
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
}): React.JSX.Element {
  return (
    <ChartContainer
      config={{
        totalAssets: { label: "総資産", color: CHART_COLORS.balance },
        netWorth: { label: "純資産", color: CHART_COLORS.positive },
        totalLiability: { label: "総負債", color: CHART_COLORS.negative },
      }}
      className="h-full w-full"
    >
      <BarChart
        aria-label="バランスシートの棒グラフ"
        data={[
          {
            name: "総資産",
            totalAssets: totalAssets > 0 ? totalAssets : undefined,
          },
          {
            name: "純資産・負債",
            totalLiability:
              totalLiabilities < 0 ? Math.abs(totalLiabilities) : undefined,
            netWorth: netWorth !== 0 ? netWorth : undefined,
          },
        ]}
        margin={{ top: 10, right: 10, left: 10, bottom: 0 }}
        // 債務超過で純資産が負のとき，負債の上に積まず 0 より下に描くため符号ごとに積み上げる (AST-4)
        stackOffset="sign"
      >
        <CartesianGrid
          strokeDasharray="3 3"
          vertical={false}
          stroke="var(--color-chart-grid)"
        />
        {/* 棒にラベルを付けないとどちらの棒が何を表すか分からない */}
        <XAxis
          dataKey="name"
          stroke="var(--color-chart-axis)"
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          stroke="var(--color-chart-axis)"
          tickLine={false}
          axisLine={false}
          tickFormatter={value => formatYAxisCurrency(Number(value))}
          width={70}
          // 上限を totalAssets に固定すると棒が枠に接するうえ，
          // 純資産が負のとき負債棒がクリップされるため auto を使う．
          // 下限は通常 0 で，負の純資産があるときだけそこまで広げる
          domain={[(dataMin: number) => Math.min(0, dataMin), "auto"]}
        />
        <ChartTooltip
          wrapperStyle={{ zIndex: 100 }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            return (
              <div className="chart-tooltip relative z-50">
                <div className="space-y-1.5">
                  {payload.map(item => (
                    <div
                      key={String(item.dataKey)}
                      className="flex items-center justify-between gap-4 text-sm"
                    >
                      <span className="flex items-center gap-1.5 text-secondary-foreground">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.dataKey === "totalAssets"
                          ? "総資産"
                          : item.dataKey === "netWorth"
                            ? "純資産"
                            : item.dataKey === "totalLiability"
                              ? "総負債"
                              : String(item.dataKey)}
                      </span>
                      <span className="tabular-nums font-bold text-foreground">
                        {formatCurrency(Number(item.value ?? 0))}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          }}
        />
        {/* 左 bar: 総資産 */}
        <Bar
          {...CHART_MOTION}
          dataKey="totalAssets"
          fill="var(--color-totalAssets)"
          radius={[4, 4, 0, 0]}
        />
        {/* 右 bar: 純資産（下段） + 総負債（その上）．角丸は積み上げの頂上にだけ付ける */}
        {netWorth !== 0 && (
          <Bar
            {...CHART_MOTION}
            dataKey="netWorth"
            stackId="assets"
            fill="var(--color-netWorth)"
            radius={
              netWorth < 0
                ? [0, 0, 4, 4]
                : totalLiabilities < 0
                  ? [0, 0, 0, 0]
                  : [4, 4, 0, 0]
            }
          />
        )}
        {totalLiabilities < 0 && (
          <Bar
            {...CHART_MOTION}
            dataKey="totalLiability"
            stackId="assets"
            fill="var(--color-totalLiability)"
            radius={[4, 4, 0, 0]}
          />
        )}
      </BarChart>
    </ChartContainer>
  );
}
