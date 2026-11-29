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

/** 同名の子口座も区別して，支払月の昇順で請求額を返す． */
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
  return {
    cards: [...cards].map(([id, name]) => ({ id, name })),
    points: [...months]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, totals]) => ({
        month,
        amounts: Object.fromEntries(
          [...totals].map(([id, amount]) => [id, Math.abs(amount)]),
        ),
      })),
  };
}
