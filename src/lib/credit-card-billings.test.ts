// 負債の請求額を支払月と子口座ごとに集計する規則を検証する．
import { expect, it } from "vitest";
import { buildMonthlyBillingChart } from "./credit-card-billings";

it("過去の支払月も昇順で並べ，同名のカードを別々に集計する", () => {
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
      { month: "2026-11", amounts: { first: 300 } },
    ],
  });
});
