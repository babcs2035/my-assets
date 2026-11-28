// 収支とカレンダーで共有する明細の抽出条件と期間別の集計を提供する．

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type TransactionScope = {
  start: Date;
  end?: Date;
  mainAccountId?: string;
  subAccountId?: string;
};

/** 明細を表示対象の子口座と期間に絞り，振替を除外する． */
export function visibleTransactionScope({
  start,
  end,
  mainAccountId,
  subAccountId,
}: TransactionScope): Prisma.Sql {
  return Prisma.sql`
    WHERE t.date >= ${start.toISOString().slice(0, 10)}::date AND NOT t."isTransfer" AND NOT sa."isHidden"
    ${end ? Prisma.sql`AND t.date < ${end.toISOString().slice(0, 10)}::date` : Prisma.empty}
    ${mainAccountId ? Prisma.sql`AND sa."mainAccountId" = ${mainAccountId}` : Prisma.empty}
    ${subAccountId ? Prisma.sql`AND sa.id = ${subAccountId}` : Prisma.empty}
  `;
}

/** 取引日の DATE 値でグループ化し，収入と支出を期間順に返す． */
export async function getTransactionTotals(
  unit: "day" | "month" | "year",
  scope: TransactionScope,
): Promise<Array<{ period: string; income: number; expense: number }>> {
  const format = { day: "YYYY-MM-DD", month: "YYYY-MM", year: "YYYY" }[unit];
  const totals = await prisma.$queryRaw<
    Array<{
      period: string;
      income: bigint;
      expense: bigint;
    }>
  >(Prisma.sql`
    SELECT to_char(t.date::timestamp, ${format}) AS period,
      COALESCE(SUM(t.amount) FILTER (WHERE t.amount > 0), 0) AS income,
      -COALESCE(SUM(t.amount) FILTER (WHERE t.amount < 0), 0) AS expense
    FROM "Transaction" t
    JOIN "SubAccount" sa ON sa.id = t."subAccountId"
    ${visibleTransactionScope(scope)}
    GROUP BY 1
    ORDER BY 1
  `);

  return totals.map(({ period, income, expense }) => ({
    period,
    income: Number(income),
    expense: Number(expense),
  }));
}
