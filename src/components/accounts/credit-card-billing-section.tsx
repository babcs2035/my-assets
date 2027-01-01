"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartLegendContent } from "@/components/charts/chart-legend-content";
import { ChartTooltipCard } from "@/components/charts/chart-tooltip-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BILLING_COLORS } from "@/lib/chart-colors";
import { formatYAxisCurrency } from "@/lib/chart-format";
import { CHART_MOTION } from "@/lib/chart-motion";
import type { MonthlyBillingChart } from "@/lib/credit-card-billings";
import { formatCurrency } from "@/lib/utils";

/** 過去分を含む月別の請求額を，子口座ごとの積み上げ棒で示す． */
export function CreditCardBillingSection({
  chart,
}: {
  chart: MonthlyBillingChart;
}): React.JSX.Element | null {
  const { points, cards } = chart;
  if (points.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle>クレジットカードの月別請求額</CardTitle>
      </CardHeader>
      <CardContent className="h-[360px] w-full p-0 pb-4 pr-4">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            aria-label="クレジットカード請求額の棒グラフ"
            data={points}
            margin={{ top: 10, right: 10, left: 30, bottom: 0 }}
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
              tickFormatter={value => {
                const [y, m] = value.split("-");
                return `${y}/${m}`;
              }}
              minTickGap={30}
            />
            <YAxis
              stroke="var(--color-chart-axis)"
              tickLine={false}
              axisLine={false}
              tickFormatter={value => formatYAxisCurrency(Number(value))}
              width={56}
            />
            <Tooltip
              cursor={{ fill: "var(--color-muted)" }}
              wrapperStyle={{ zIndex: 100 }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const [y, m] = String(label).split("-");
                return (
                  <ChartTooltipCard
                    title={
                      <>
                        <span className="type-numeric">
                          {y}/{m}
                        </span>{" "}
                        お支払い分
                      </>
                    }
                    rows={payload.map(item => ({
                      key: String(item.dataKey),
                      label: String(item.name ?? ""),
                      color: item.color,
                      value: formatCurrency(Number(item.value ?? 0)),
                    }))}
                  />
                );
              }}
            />
            <Legend
              content={ChartLegendContent}
              formatter={value => value}
              wrapperStyle={{
                fontSize: "var(--font-size-chart)",
                color: "var(--color-muted-foreground)",
                paddingTop: "12px",
              }}
            />
            {cards.map((card, index) => (
              <Bar
                {...CHART_MOTION}
                key={card.id}
                name={card.name}
                dataKey={`amounts[${JSON.stringify(card.id)}]`}
                stackId="amount"
                fill={BILLING_COLORS[index % BILLING_COLORS.length]}
                strokeWidth={2}
                radius={[
                  index === cards.length - 1 ? 4 : 0,
                  index === cards.length - 1 ? 4 : 0,
                  0,
                  0,
                ]}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
