"use server";

import { Prisma } from "@prisma/client";
import {
  buildCashflowSankey,
  type CategoryLevel,
  groupByMainCategory,
} from "@/lib/cashflow-sankey";
import {
  EXPENSE_CATEGORY_COLORS,
  INCOME_CATEGORY_COLORS,
} from "@/lib/chart-colors";
import logger from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import {
  getTransactionTotals,
  visibleTransactionScope,
} from "@/lib/transaction-totals";
import {
  INCOME_EXPENSE_AGGREGATION_START_DATE,
  toUtcDateOnly,
} from "@/lib/utils";

/**
 * 指定された年月の収入・支出・収支をカテゴリ別を取得する。
 */
export async function getMonthlyIncomeExpense(
  year: number,
  month: number,
  mainAccountId?: string,
  subAccountId?: string,
) {
  logger.info(`Fetching monthly income/expense for ${year}-${month}...`);
  const start = toUtcDateOnly(year, month, 1);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const end = toUtcDateOnly(nextYear, nextMonth, 1);

  const transactions = await prisma.$queryRaw<
    Array<{
      mainCategory: string | null;
      subCategory: string | null;
      isIncome: boolean;
      amount: bigint;
    }>
  >(Prisma.sql`
    SELECT mc.name AS "mainCategory", sc.name AS "subCategory",
      t.amount > 0 AS "isIncome", SUM(t.amount) AS amount
    FROM "Transaction" t
    JOIN "SubAccount" sa ON sa.id = t."subAccountId"
    LEFT JOIN "SubCategoryItem" sc ON sc.id = t."subCategoryId"
    LEFT JOIN "MainCategory" mc ON mc.id = sc."mainCategoryId"
    ${visibleTransactionScope({ start, end, mainAccountId, subAccountId })}
    GROUP BY mc.name, sc.name, t.amount > 0
    ORDER BY MIN(t.id)
  `);

  let totalIncome = 0;
  let totalExpense = 0;
  const incomeByCategory: Record<string, { name: string; amount: number }> = {};
  const expenseByCategory: Record<string, { name: string; amount: number }> =
    {};

  for (const tx of transactions) {
    const amount = Number(tx.amount);
    const key =
      tx.subCategory === null
        ? "未分類"
        : `${tx.mainCategory}/${tx.subCategory}`;
    if (tx.isIncome) {
      totalIncome += amount;
      if (!incomeByCategory[key]) {
        incomeByCategory[key] = {
          name: key,
          amount: 0,
        };
      }
      incomeByCategory[key].amount += amount;
    } else {
      totalExpense += Math.abs(amount);
      if (!expenseByCategory[key]) {
        expenseByCategory[key] = {
          name: key,
          amount: 0,
        };
      }
      expenseByCategory[key].amount += Math.abs(amount);
    }
  }

  return {
    totalIncome,
    totalExpense,
    balance: totalIncome - totalExpense,
    incomeByCategory: Object.values(incomeByCategory).sort(
      (a, b) => b.amount - a.amount,
    ),
    expenseByCategory: Object.values(expenseByCategory).sort(
      (a, b) => b.amount - a.amount,
    ),
  };
}

/**
 * 累計収入・支出・収支を年月ごとに取得する。
 */
export async function getIncomeExpenseTrend(
  year?: number,
  mainAccountId?: string,
  subAccountId?: string,
) {
  logger.info("Fetching income/expense trend...");
  const monthlyTotals = await getTransactionTotals("month", {
    start: year
      ? toUtcDateOnly(year, 1, 1)
      : new Date(INCOME_EXPENSE_AGGREGATION_START_DATE),
    end: year ? toUtcDateOnly(year + 1, 1, 1) : undefined,
    mainAccountId,
    subAccountId,
  });

  // 月ごとに集計した収入・支出を時系列順に走査し，累計（累積収支）を算出する．
  // 元の実装はループ外の変数に最終合計を保持したまま .map() を実行していたため，
  // 全月に最終合計が代入され，累計線が水平線になっていた．
  const trend: Array<{
    period: string;
    income: number;
    expense: number;
    balance: number;
    cumulativeIncome: number;
    cumulativeExpense: number;
    cumulativeBalance: number;
  }> = [];
  let cumulativeIncome = 0;
  let cumulativeExpense = 0;
  for (const { period, income, expense } of monthlyTotals) {
    cumulativeIncome += income;
    cumulativeExpense += expense;
    trend.push({
      period,
      income,
      expense,
      balance: income - expense,
      cumulativeIncome,
      cumulativeExpense,
      cumulativeBalance: cumulativeIncome - cumulativeExpense,
    });
  }

  return trend;
}

/**
 * 年ごとの累計収入・支出・収支を取得する。
 */
export async function getAnnualIncomeExpense(
  mainAccountId?: string,
  subAccountId?: string,
) {
  logger.info("Fetching annual income/expense...");
  const totals = await getTransactionTotals("year", {
    start: new Date(INCOME_EXPENSE_AGGREGATION_START_DATE),
    mainAccountId,
    subAccountId,
  });

  return totals.map(({ period, income, expense }) => ({
    year: Number(period),
    income,
    expense,
    balance: income - expense,
  }));
}

/**
 * 月次の内訳に，円グラフと Sankey 図の表示用データを添える．
 * 大カテゴリーと小カテゴリーの切り替えで取り直さないよう，両方の単位の表示用データを返す
 */
export async function getMonthlyIncomeExpenseView(
  year: number,
  month: number,
): Promise<
  Awaited<ReturnType<typeof getMonthlyIncomeExpense>> & {
    views: Record<CategoryLevel, CategoryChartView>;
  }
> {
  const totals = await getMonthlyIncomeExpense(year, month);
  const mainTotals = {
    ...totals,
    incomeByCategory: groupByMainCategory(totals.incomeByCategory),
    expenseByCategory: groupByMainCategory(totals.expenseByCategory),
  };

  /** カテゴリー名と金額を，既存の色順で円グラフ用に整形する． */
  function pieData(
    categories: Array<{ name: string; amount: number }>,
    colors: readonly string[],
  ): CategoryPiePoint[] {
    return categories.map(({ name, amount }, index) => {
      const slash = name.indexOf("/");
      return {
        name,
        mainCategory: slash < 0 ? name : name.slice(0, slash),
        subCategory: slash < 0 ? null : name.slice(slash + 1),
        value: amount,
        fill: colors[index % colors.length],
      };
    });
  }

  /** 同じ単位の内訳から，円グラフと Sankey 図のデータを作る． */
  function chartView(cashflow: typeof totals): CategoryChartView {
    return {
      incomePieData: pieData(cashflow.incomeByCategory, INCOME_CATEGORY_COLORS),
      expensePieData: pieData(
        cashflow.expenseByCategory,
        EXPENSE_CATEGORY_COLORS,
      ),
      sankey: buildCashflowSankey(cashflow),
    };
  }

  return {
    ...totals,
    views: { main: chartView(mainTotals), sub: chartView(totals) },
  };
}

type CategoryChartView = {
  incomePieData: CategoryPiePoint[];
  expensePieData: CategoryPiePoint[];
  sankey: ReturnType<typeof buildCashflowSankey>;
};

type CategoryPiePoint = {
  name: string;
  mainCategory: string;
  subCategory: string | null;
  value: number;
  fill: string;
};
