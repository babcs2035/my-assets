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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BILLING_COLORS } from "@/lib/chart-colors";
import { formatYAxisCurrency } from "@/lib/chart-format";
import { formatCurrency, formatJSTDate } from "@/lib/utils";

/**
 * クレジットカード請求履歴のデータ型である．
 */
type BillingRecord = {
  id: string;
  billingDate: Date;
  amount: number;
  content: string | null;
  subAccount: {
    id: string;
    currentName: string;
  };
};

// 積み上げ棒のカラーパレット（2 色交互だと 3 枚以上のカードで色が重複するため）．
// 赤〜黄の同系色だと隣り合うカードの境目が見分けられなかったので，色相を離す (ACC-16)

/**
 * クレジットカード請求履歴セクションコンポーネントである．
 * 年月ごとの請求額をカード別の積み上げ棒グラフで可視化する．
 */
export function CreditCardBillingSection({
  billings,
}: {
  billings: BillingRecord[];
}) {
  if (billings.length === 0) return null;

  // 年月ごとにカード別を集計
  const monthlyMap = new Map<string, Record<string, number>>();
  const cardNames: string[] = [];

  for (const b of billings) {
    // billingDate は JST 日付の UTC 0 時で保存されるため，
    // formatJSTDate で TZ 非依存に "YYYY-MM" を得る（ローカル TZ の
    // getMonth() では UTC より東の環境で前月になることがある）
    const monthKey = formatJSTDate(b.billingDate).slice(0, 7);
    const name = b.subAccount.currentName;

    if (!monthlyMap.has(monthKey)) {
      monthlyMap.set(monthKey, {});
    }
    const monthData = monthlyMap.get(monthKey) ?? {};
    monthData[name] = (monthData[name] ?? 0) + b.amount;

    if (!cardNames.includes(name)) {
      cardNames.push(name);
    }
  }

  // 年月でソート
  const sortedMonths = Array.from(monthlyMap.keys()).sort();

  // 値を正に変換してチャート用データを作成
  const chartData = sortedMonths.map(month => {
    const monthData = monthlyMap.get(month) ?? {};
    const entry: Record<string, string | number> = { month };
    for (const card of cardNames) {
      // 請求額は負の値なので、グラフ上で正として表示するために符号を反転
      entry[card] = Math.abs(monthData[card] ?? 0);
    }
    return entry as Record<string, string | number>;
  });

  if (chartData.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-2">
        {/* getCreditCardBillings は請求日が今日以降のものしか返さないので「履歴」ではなく「予定」と示す (ACC-15) */}
        <CardTitle>クレジットカード請求予定</CardTitle>
      </CardHeader>
      <CardContent className="h-[360px] w-full p-0 pb-4 pr-4">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            aria-label="クレジットカード請求額の棒グラフ"
            data={chartData}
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
              formatter={value =>
                formatCurrency(typeof value === "number" ? value : 0)
              }
              labelFormatter={label => {
                const [y, m] = (label as string).split("-");
                return `${y}/${m} お支払い分`;
              }}
              contentStyle={{
                backgroundColor: "var(--color-popover)",
                border: "1px solid var(--color-border)",
                borderRadius: "8px",
                color: "var(--color-foreground)",
                fontSize: "var(--font-size-chart)",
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
            {cardNames.map((card, index) => (
              <Bar
                isAnimationActive={false}
                key={card}
                dataKey={card}
                stackId="amount"
                fill={BILLING_COLORS[index % BILLING_COLORS.length]}
                strokeWidth={2}
                radius={[
                  index === cardNames.length - 1 ? 4 : 0,
                  index === cardNames.length - 1 ? 4 : 0,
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
