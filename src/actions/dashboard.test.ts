// ダッシュボードの前日比の基準日と，期限切れ間近のポイントを集計する期間を検証する．
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  findSubAccounts: vi.fn(),
  findBalanceHistories: vi.fn(),
}));

// 本物の logger は pino-pretty の worker を起動するので，テストでは使わない
vi.mock("@/lib/logger", () => ({
  default: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    pointDetail: { findMany: mocks.findMany },
    subAccount: { findMany: mocks.findSubAccounts },
    balanceHistory: { findMany: mocks.findBalanceHistories },
  },
}));

import { getDashboardKPI, getExpiringPoints } from "@/actions/dashboard";

/** findMany に渡された期限日の範囲を ISO 文字列で返す */
function expirationRangeOfQuery() {
  const { gte, lte } = mocks.findMany.mock.calls[0][0].where.expirationDate;
  return { gte: gte.toISOString(), lte: lte.toISOString() };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  mocks.findMany.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("getDashboardKPI", () => {
  it("各口座の最新の記録から最も古い JST の日を基準日とする", async () => {
    vi.setSystemTime(new Date("2026-10-04T02:00:00Z"));
    mocks.findSubAccounts.mockResolvedValue([
      { id: "account-a", balance: 200, assetType: "CASH" },
      { id: "account-b", balance: 300, assetType: "CASH" },
    ]);
    mocks.findBalanceHistories.mockResolvedValue([
      {
        subAccountId: "account-a",
        date: new Date("2026-09-30T23:00:00Z"),
        balance: 140,
        subAccount: { assetType: "CASH" },
      },
      {
        subAccountId: "account-b",
        date: new Date("2026-10-01T23:00:00Z"),
        balance: 220,
        subAccount: { assetType: "CASH" },
      },
      {
        subAccountId: "account-a",
        date: new Date("2026-10-02T23:00:00Z"),
        balance: 180,
        subAccount: { assetType: "CASH" },
      },
    ]);

    await expect(getDashboardKPI()).resolves.toMatchObject({
      baselineDateKey: "2026-10-02",
      dailyChange: 100,
    });
  });
});

describe("getExpiringPoints", () => {
  it("JST 09:00 を過ぎても，今日が期限のポイントを含める", async () => {
    // JST 2026-10-03 10:00．期限日 2026-10-03 は 2026-10-03T00:00Z で保存されている
    vi.setSystemTime(new Date("2026-10-03T01:00:00Z"));
    await getExpiringPoints();

    expect(expirationRangeOfQuery()).toEqual({
      gte: "2026-10-03T00:00:00.000Z",
      lte: "2026-11-03T00:00:00.000Z",
    });
  });

  it("UTC では前日の JST 00:30 でも，JST の今日を基準にする", async () => {
    // JST 2026-10-03 00:30
    vi.setSystemTime(new Date("2026-10-02T15:30:00Z"));
    await getExpiringPoints();

    expect(expirationRangeOfQuery().gte).toBe("2026-10-03T00:00:00.000Z");
  });

  it("月末でも 1 か月分を抽出し，翌月に同じ日がなければ末日までにする", async () => {
    // JST 2026-10-31 12:00
    vi.setSystemTime(new Date("2026-10-31T03:00:00Z"));
    await getExpiringPoints();

    expect(expirationRangeOfQuery()).toEqual({
      gte: "2026-10-31T00:00:00.000Z",
      lte: "2026-11-30T00:00:00.000Z",
    });
  });
});
