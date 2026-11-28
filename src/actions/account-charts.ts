"use server";

// 口座詳細のグラフへ，選択した系列と期間の表示用データを返す．
import {
  type AssetType,
  type CryptoAsset,
  type Holding,
  type PointDetail,
  Prisma,
} from "@prisma/client";
import {
  getUnifiedTimeRangeStart,
  type UnifiedTimeRange,
} from "@/lib/chart-time-range";
import {
  addDaysToDateKey,
  forwardFillByDate,
  listDateKeysBetween,
} from "@/lib/daily-series";
import { prisma } from "@/lib/prisma";
import { formatJSTDate } from "@/lib/utils";

type BalancePoint = {
  date: string;
  balance: number;
  assetTotal?: number;
  liabilityTotal?: number;
};

type HoldingPoint = {
  date: string;
  valuation: number;
  unitPrice: number | null;
  gainLoss: number;
  gainLossRate: number;
  acquisitionCost: number;
};

type ChartData<T> = { points: T[]; latest: T | null };

export type AccountBalanceSeries = {
  id: string;
  name: string;
  currentBalance: number;
  assetType?: AssetType;
  hasLiabilitySeries: boolean;
};

type AccountOverview = {
  id: string;
  label: string;
  provider: { name: string };
  subAccounts: Array<{
    id: string;
    currentName: string;
    assetType: AssetType;
    balance: number;
    isHidden: boolean;
  }>;
  defaultAssetType: AssetType;
  series: AccountBalanceSeries[];
  holdings: Array<Holding & { account: string; acquisitionCost: number }>;
  holdingChoices: Array<{ id: string; name: string }>;
  cryptos: CryptoAsset[];
  points: Array<{ id: string; currentName: string; pointDetail: PointDetail }>;
};

/** 初期表示に必要な口座属性・保有情報・銘柄選択肢を取得する． */
export async function getAccountOverview(
  id: string,
): Promise<AccountOverview | null> {
  const account = await prisma.mainAccount.findUnique({
    where: { id },
    select: {
      id: true,
      label: true,
      provider: { select: { name: true } },
      subAccounts: {
        select: {
          id: true,
          currentName: true,
          assetType: true,
          balance: true,
          isHidden: true,
        },
        orderBy: { sortOrder: "asc" },
      },
    },
  });
  if (!account) return null;

  const visible = account.subAccounts.filter(sa => !sa.isHidden);
  const [details, historicalHoldings] = await Promise.all([
    prisma.subAccount.findMany({
      where: { mainAccountId: id, isHidden: false },
      select: {
        id: true,
        holdings: { orderBy: { valuation: "desc" } },
        cryptos: { orderBy: { valuation: "desc" } },
        pointDetail: true,
      },
    }),
    prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT h.id FROM "Holding" h
      JOIN "SubAccount" sa ON sa.id = h."subAccountId"
      WHERE sa."mainAccountId" = ${id} AND NOT sa."isHidden"
        AND EXISTS (
          SELECT 1 FROM "HoldingHistory" hh
          WHERE hh."subAccountId" = h."subAccountId" AND hh.name = h.name
        )
    `),
  ]);
  const byAccount = new Map(details.map(detail => [detail.id, detail]));
  const holdings = visible.flatMap(sa =>
    (byAccount.get(sa.id)?.holdings ?? []).map(h => ({
      ...h,
      account: account.label,
      acquisitionCost: h.valuation - h.gainLoss,
    })),
  );
  const hasHistory = new Set(historicalHoldings.map(h => h.id));
  const totalBalance = visible.reduce((sum, sa) => sum + sa.balance, 0);
  const defaultAssetType = visible[0]?.assetType ?? "CASH";

  return {
    ...account,
    defaultAssetType,
    series: [
      {
        id: "total",
        name: "合計",
        currentBalance: totalBalance,
        assetType: visible.every(sa => sa.assetType === visible[0]?.assetType)
          ? visible[0]?.assetType
          : undefined,
        hasLiabilitySeries: visible.some(sa => sa.assetType === "LIABILITY"),
      },
      ...visible.map(sa => ({
        id: sa.id,
        name: sa.currentName,
        currentBalance: sa.balance,
        assetType: sa.assetType,
        hasLiabilitySeries: false,
      })),
    ],
    holdings,
    holdingChoices: holdings
      .filter(h => hasHistory.has(h.id))
      .map(({ id, name }) => ({ id, name })),
    cryptos: visible.flatMap(sa => byAccount.get(sa.id)?.cryptos ?? []),
    points: visible.flatMap(({ id, currentName }) => {
      const pointDetail = byAccount.get(id)?.pointDetail;
      return pointDetail ? [{ id, currentName, pointDetail }] : [];
    }),
  };
}

/** 選択した残高系列を取得し，期間の開始前に記録した残高も合計に引き継ぐ． */
export async function getAccountBalanceData(
  accountId: string,
  seriesId: string,
  range: UnifiedTimeRange,
): Promise<ChartData<BalancePoint>> {
  const startKey = getUnifiedTimeRangeStart(range);
  const since = startKey
    ? new Date(`${startKey}T00:00:00+09:00`).toISOString()
    : null;
  const scope = Prisma.sql`sa."mainAccountId" = ${accountId} AND NOT sa."isHidden"
    ${seriesId === "total" ? Prisma.empty : Prisma.sql`AND sa.id = ${seriesId}`}`;
  const [accounts, rows] = await Promise.all([
    prisma.subAccount.findMany({
      where: {
        mainAccountId: accountId,
        isHidden: false,
        ...(seriesId === "total" ? {} : { id: seriesId }),
      },
      select: { id: true, balance: true, assetType: true },
    }),
    prisma.$queryRaw<
      Array<{ subAccountId: string; date: Date; balance: number }>
    >(Prisma.sql`
      SELECT b."subAccountId", b.date, b.balance
      FROM "BalanceHistory" b JOIN "SubAccount" sa ON sa.id = b."subAccountId"
      WHERE ${scope} ${since ? Prisma.sql`AND b.date >= ${since}::timestamp` : Prisma.empty}
      ${
        since
          ? Prisma.sql`
        UNION ALL
        SELECT sa.id, prior.date, prior.balance FROM "SubAccount" sa
        CROSS JOIN LATERAL (
          SELECT b.date, b.balance FROM "BalanceHistory" b
          WHERE b."subAccountId" = sa.id AND b.date < ${since}::timestamp
          ORDER BY b.date DESC LIMIT 1
        ) latest
        CROSS JOIN LATERAL (
          SELECT b.date, b.balance FROM "BalanceHistory" b
          WHERE b."subAccountId" = sa.id
            AND b.date >= date_trunc('day', latest.date + interval '9 hours') - interval '9 hours'
            AND b.date <= latest.date
          ORDER BY b.date ASC LIMIT 1
        ) prior
        WHERE ${scope}
      `
          : Prisma.empty
      }
      ORDER BY date DESC
    `),
  ]);

  const byAccount = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const balances =
      byAccount.get(row.subAccountId) ?? new Map<string, number>();
    // 同じ JST 日付に複数の記録があれば，従来どおり早い時刻の残高を採用する．
    balances.set(formatJSTDate(row.date), row.balance);
    byAccount.set(row.subAccountId, balances);
  }
  const types = new Map<string, AssetType>(
    accounts.map(sa => [sa.id, sa.assetType]),
  );
  const history = accounts.flatMap(sa => {
    const balances =
      byAccount.get(sa.id) ??
      new Map([[formatJSTDate(new Date()), sa.balance]]);
    return [...balances].map(([dateKey, value]) => ({
      seriesKey: sa.id,
      dateKey,
      value,
    }));
  });
  let points: BalancePoint[];
  if (seriesId === "total") {
    const dateKeys = [...new Set(history.map(point => point.dateKey))].sort();
    points = forwardFillByDate(history, dateKeys).map(({ dateKey, values }) => {
      let assetTotal = 0;
      let liabilityTotal = 0;
      for (const [id, balance] of values) {
        if (types.get(id) === "LIABILITY") liabilityTotal += balance;
        else assetTotal += balance;
      }
      return {
        date: dateKey,
        balance: assetTotal + liabilityTotal,
        assetTotal,
        liabilityTotal,
      };
    });
  } else {
    points = history.map(({ dateKey, value }) => ({
      date: dateKey,
      balance: value,
    }));
    points.sort((a, b) => a.date.localeCompare(b.date));
  }
  return {
    points: startKey ? points.filter(point => point.date >= startKey) : points,
    latest: points.at(-1) ?? null,
  };
}

/** 子口座の表示を変更したあと，同じ初期期間のデータを取得する． */
export async function refreshAccountOverview(id: string): Promise<{
  account: AccountOverview;
  initialBalance: ChartData<BalancePoint>;
  initialHolding: ChartData<HoldingPoint> | null;
} | null> {
  const account = await getAccountOverview(id);
  if (!account) return null;
  const [initialBalance, initialHolding] = await Promise.all([
    getAccountBalanceData(id, "total", "1M"),
    account.holdingChoices[0]
      ? getHoldingChartData(id, account.holdingChoices[0].id, "1M")
      : null,
  ]);
  return { account, initialBalance, initialHolding };
}

/** 指定銘柄または全銘柄の推移を生成し，売却済み銘柄は最終記録の翌日から除外する． */
export async function getHoldingChartData(
  accountId: string,
  holdingId: string,
  range: UnifiedTimeRange,
): Promise<ChartData<HoldingPoint>> {
  const startKey = getUnifiedTimeRangeStart(range);
  const since = startKey ? `${startKey}T00:00:00` : null;
  const filters = Prisma.sql`sa."mainAccountId" = ${accountId} AND NOT sa."isHidden"
    ${holdingId === "total" ? Prisma.empty : Prisma.sql`AND h.id = ${holdingId}`}`;
  const columns = Prisma.sql`hh."subAccountId", hh.name, hh.date, hh.valuation, hh."unitPrice",
    hh."gainLoss", hh."gainLossRate", h.id IS NULL AS "sold"`;
  const source = Prisma.sql`FROM "HoldingHistory" hh
    JOIN "SubAccount" sa ON sa.id = hh."subAccountId"
    LEFT JOIN "Holding" h ON h."subAccountId" = hh."subAccountId" AND h.name = hh.name
    WHERE ${filters}`;
  const rows = await prisma.$queryRaw<
    Array<{
      subAccountId: string;
      name: string;
      date: Date;
      valuation: number;
      unitPrice: number | null;
      gainLoss: number;
      gainLossRate: number;
      sold: boolean;
    }>
  >(Prisma.sql`
    SELECT ${columns} ${source} ${since ? Prisma.sql`AND hh.date >= ${since}::timestamp` : Prisma.empty}
    ${
      since
        ? Prisma.sql`
      UNION ALL
      (SELECT DISTINCT ON (hh."subAccountId", hh.name) ${columns} ${source}
        AND hh.date < ${since}::timestamp
        ORDER BY hh."subAccountId", hh.name, hh.date DESC)
    `
        : Prisma.empty
    }
    ORDER BY date ASC
  `);
  const history = rows.map(row => ({
    seriesKey: JSON.stringify([row.subAccountId, row.name]),
    sold: row.sold,
    value: {
      date: row.date.toISOString().slice(0, 10),
      valuation: row.valuation,
      unitPrice: row.unitPrice,
      gainLoss: row.gainLoss,
      gainLossRate: row.gainLossRate,
      acquisitionCost: row.valuation - row.gainLoss,
    },
  }));
  if (!history.length) return { points: [], latest: null };
  if (holdingId !== "total") {
    const points = history.map(row => row.value);
    return {
      points: startKey
        ? points.filter(point => point.date >= startKey)
        : points,
      latest: points.at(-1) ?? null,
    };
  }

  const soldLastDate = new Map<string, string>();
  const historyPoints = history.map(({ seriesKey, sold, value }) => {
    if (sold) soldLastDate.set(seriesKey, value.date);
    return { seriesKey, dateKey: value.date, value };
  });
  for (const [seriesKey, date] of soldLastDate) {
    const dateKey = addDaysToDateKey(date, 1);
    historyPoints.push({
      seriesKey,
      dateKey,
      value: {
        date: dateKey,
        valuation: 0,
        unitPrice: null,
        gainLoss: 0,
        gainLossRate: 0,
        acquisitionCost: 0,
      },
    });
  }
  const latestDate = history[history.length - 1].value.date;
  const firstDate = history[0].value.date;
  const begin = startKey && startKey > firstDate ? startKey : firstDate;
  const dateKeys =
    begin > latestDate ? [latestDate] : listDateKeysBetween(begin, latestDate);
  const points = forwardFillByDate(historyPoints, dateKeys).map(
    ({ dateKey, values }) => {
      let valuation = 0;
      let acquisitionCost = 0;
      let gainLoss = 0;
      for (const point of values.values()) {
        valuation += point.valuation;
        acquisitionCost += point.acquisitionCost;
        gainLoss += point.gainLoss;
      }
      return {
        date: dateKey,
        valuation,
        unitPrice: null,
        gainLoss,
        acquisitionCost,
        gainLossRate:
          acquisitionCost > 0 ? (gainLoss / acquisitionCost) * 100 : 0,
      };
    },
  );
  return {
    points: startKey ? points.filter(point => point.date >= startKey) : points,
    latest: points.at(-1) ?? null,
  };
}
