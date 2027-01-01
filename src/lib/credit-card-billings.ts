// 負債口座の請求を支払月と子口座ごとに集計する．
import { formatJSTDate } from "@/lib/utils";

export type MonthlyBillingPoint = {
  month: string;
  amounts: Record<string, number>;
};

export type MonthlyBillingChart = {
  points: MonthlyBillingPoint[];
  cards: Array<{ id: string; name: string }>;
};

/** "YYYY-MM" の翌月を "YYYY-MM" で返す． */
function nextMonthKey(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return monthNumber === 12
    ? `${year + 1}-01`
    : `${year}-${String(monthNumber + 1).padStart(2, "0")}`;
}

/**
 * 同名の子口座も区別して，支払月の昇順で請求額を返す．
 * 最初と最後の支払月の間で請求がなかった月やカードも 0 円として含め，月の間隔と tooltip の項目を揃える
 */
export function buildMonthlyBillingChart(
  billings: ReadonlyArray<{
    billingDate: Date;
    amount: number;
    subAccount: { id: string; currentName: string };
  }>,
): MonthlyBillingChart {
  const cards = new Map<string, string>();
  const months = new Map<string, Map<string, number>>();
  for (const { billingDate, amount, subAccount } of billings) {
    const month = formatJSTDate(billingDate).slice(0, 7);
    const totals = months.get(month) ?? new Map<string, number>();
    totals.set(subAccount.id, (totals.get(subAccount.id) ?? 0) + amount);
    months.set(month, totals);
    cards.set(subAccount.id, subAccount.currentName);
  }
  const sortedMonths = [...months.keys()].sort();
  const points: MonthlyBillingPoint[] = [];
  const lastMonth = sortedMonths.at(-1);
  for (
    let month = sortedMonths[0];
    month !== undefined && lastMonth !== undefined && month <= lastMonth;
    month = nextMonthKey(month)
  ) {
    const totals = months.get(month);
    points.push({
      month,
      amounts: Object.fromEntries(
        [...cards.keys()].map(id => [id, Math.abs(totals?.get(id) ?? 0)]),
      ),
    });
  }
  return {
    cards: [...cards].map(([id, name]) => ({ id, name })),
    points,
  };
}
