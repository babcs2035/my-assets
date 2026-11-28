import type { Metadata } from "next";
import { Suspense } from "react";
import {
  getAnnualIncomeExpense,
  getIncomeExpenseTrend,
  getMonthlyIncomeExpenseView,
} from "@/actions/income-expense";
import { IncomeExpenseContent } from "@/components/income-expense/income-expense-content";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import logger from "@/lib/logger";
import {
  formatJSTDate,
  INCOME_EXPENSE_AGGREGATION_START_DATE,
  nowJST,
  parseYearMonthParam,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * 収支ページメタデータである．
 */
export const metadata: Metadata = {
  title: "収支 | My Assets",
  description: "月ごとの収入・支出・収支の推移とカテゴリー別内訳を表示する",
};

/**
 * 収支ページコンポーネントである．
 * 月ごとの収入・支出・収支の推移と，カテゴリ別内訳，キャッシュフロー可視化を表示する．
 * 選択した月と推移の初回データをサーバーで取得する．
 */
export default async function IncomeExpensePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // URL に残した年月があれば開き直す (TX-7)．なければ今月を開く
  const fromUrl = parseYearMonthParam(
    (await searchParams).month,
    INCOME_EXPENSE_AGGREGATION_START_DATE,
  );
  // JST 基準で年月を導出する（ローカル TZ の getFullYear/getMonth では
  // JST 日付境界で前後 1 日ずれる）
  const nowKey = formatJSTDate(nowJST());

  return (
    <div className="space-y-6">
      <PageHeader title="収支" />

      <Suspense fallback={<Skeleton className="h-40" />}>
        <IncomeExpenseData
          year={fromUrl?.year ?? Number(nowKey.slice(0, 4))}
          month={fromUrl?.month ?? Number(nowKey.slice(5, 7))}
        />
      </Suspense>
    </div>
  );
}

/** サーバーで独立した月次・年次データを並列に読み込む． */
async function IncomeExpenseData({
  year,
  month,
}: {
  year: number;
  month: number;
}): Promise<React.JSX.Element> {
  const [monthly, trend, annual] = await Promise.allSettled([
    getMonthlyIncomeExpenseView(year, month),
    getIncomeExpenseTrend(year),
    getAnnualIncomeExpense(),
  ]);
  for (const result of [monthly, trend, annual]) {
    if (result.status === "rejected")
      logger.error(
        { err: result.reason },
        "Failed to load income or expense data.",
      );
  }
  return (
    <IncomeExpenseContent
      initialYear={year}
      initialMonth={month}
      initialMonthly={monthly.status === "fulfilled" ? monthly.value : null}
      initialTrend={trend.status === "fulfilled" ? trend.value : null}
      initialAnnual={annual.status === "fulfilled" ? annual.value : null}
    />
  );
}
