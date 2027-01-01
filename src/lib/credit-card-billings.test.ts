// 負債の請求額を支払月と子口座ごとに集計する規則を検証する．
import { expect, it } from "vitest";
import { buildMonthlyBillingChart } from "./credit-card-billings";

it("過去の支払月も昇順で並べ，同名のカードを別々に集計し，請求のないカードは 0 にする", () => {
  const subAccount = { id: "first", currentName: "カード" };
  const other = { id: "second", currentName: "カード" };
  const result = buildMonthlyBillingChart([
    { billingDate: new Date("2026-11-01"), amount: -300, subAccount },
    { billingDate: new Date("2026-10-27"), amount: -12_000, subAccount },
    { billingDate: new Date("2026-10-29"), amount: 2_000, subAccount },
    { billingDate: new Date("2026-10-27"), amount: -7_000, subAccount: other },
  ]);
  expect(result).toEqual({
    cards: [
      { id: "first", name: "カード" },
      { id: "second", name: "カード" },
    ],
    points: [
      { month: "2026-10", amounts: { first: 10_000, second: 7_000 } },
      { month: "2026-11", amounts: { first: 300, second: 0 } },
    ],
  });
});

it("最初と最後の支払月の間で請求がなかった月を 0 円で補う", () => {
  const subAccount = { id: "card", currentName: "カード" };
  const result = buildMonthlyBillingChart([
    { billingDate: new Date("2027-02-27"), amount: -500, subAccount },
    { billingDate: new Date("2026-11-27"), amount: -1_000, subAccount },
  ]);
  expect(result.points).toEqual([
    { month: "2026-11", amounts: { card: 1_000 } },
    { month: "2026-12", amounts: { card: 0 } },
    { month: "2027-01", amounts: { card: 0 } },
    { month: "2027-02", amounts: { card: 500 } },
  ]);
});

it("請求がなければ月もカードも返さない", () => {
  expect(buildMonthlyBillingChart([])).toEqual({ cards: [], points: [] });
});
