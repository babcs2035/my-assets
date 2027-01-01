"use client";

import { Fragment } from "react";
import { cn, formatJSTDate, formatSignedCurrency } from "@/lib/utils";

/**
 * 支出額に基づいてヒートマップの色を計算する。
 * 0〜maxExpenseの範囲で濃さを決定。
 */
function getHeatmapColor(expense: number, maxExpense: number): string {
  if (maxExpense === 0) return "bg-background";
  const ratio = Math.min(expense / maxExpense, 1);
  if (ratio < 0.2) return "bg-danger/6";
  if (ratio < 0.4) return "bg-danger/10";
  if (ratio < 0.6) return "bg-danger/14";
  if (ratio < 0.8) return "bg-danger/18";
  return "bg-danger/22";
}

type CalendarData = {
  income: number;
  expense: number;
};

interface CalendarGridProps {
  year: number;
  month: number;
  selectedDay: number | null;
  calendarData: Record<string, CalendarData>;
  onDayClick: (day: number) => void;
}

/**
 * 当月の最大支出額を計算する。
 */
function getMaxExpense(calendarData: Record<string, CalendarData>): number {
  let max = 0;
  for (const data of Object.values(calendarData)) {
    if (data.expense > max) max = data.expense;
  }
  return max;
}

/** 長い金額は，3 桁のまとまりを保って折り返す． */
function CalendarAmount({ amount }: { amount: number }): React.JSX.Element {
  if (amount === 0) {
    return (
      <span aria-hidden="true" className="text-muted-foreground @2xl:hidden">
        —
      </span>
    );
  }

  const formatted = formatSignedCurrency(amount);
  const groups = formatted.split(",");
  return (
    <span
      className={cn(
        "min-w-0 wrap-anywhere font-semibold",
        amount < 0 ? "text-danger" : "text-success",
      )}
      title={formatted}
    >
      {groups.map((group, index) => (
        <Fragment key={index}>
          {index > 0 && <wbr />}
          {group}
          {index < groups.length - 1 && ","}
        </Fragment>
      ))}
    </span>
  );
}

/**
 * 日付で明細を絞り込む月間カレンダーを表示する．
 * 表示幅に応じて日ごとの行と月間グリッドを切り替える．
 */
export function CalendarGrid({
  year,
  month,
  selectedDay,
  calendarData,
  onDayClick,
}: CalendarGridProps): React.JSX.Element {
  const maxExpense = getMaxExpense(calendarData);
  // JST の今日の日付文字列（サーバーの TZ が JST でない環境でも正しく判定する）
  const todayKey = formatJSTDate(new Date());
  // 月の1日
  const firstDay = new Date(year, month - 1, 1);
  // 月の最後の日
  const lastDay = new Date(year, month, 0);
  // 月の日数
  const daysInMonth = lastDay.getDate();
  // 月の第1日が何曜日か (0=日, 1=月, ..., 6=土)
  const startDayOfWeek = firstDay.getDay();
  // 前月の日数
  const prevMonthDays = new Date(year, month - 1, 0).getDate();
  const weekDays = ["日", "月", "火", "水", "木", "金", "土"];

  // カレンダーセルのデータを生成
  const calendarCells: Array<{
    day: number;
    isCurrentMonth: boolean;
  }> = [];

  // 前月の日付を追加
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    calendarCells.push({
      day: prevMonthDays - i,
      isCurrentMonth: false,
    });
  }

  // 今月の日付を追加
  for (let d = 1; d <= daysInMonth; d++) {
    calendarCells.push({
      day: d,
      isCurrentMonth: true,
    });
  }

  // 月末を含む週の終わりまで次月の日付を追加する．6 行に揃えると，月末が第 5 週までで終わる月に
  // 次月の日付だけの行が表示されるため，月末を含む週までで止める
  const remainingCells =
    (weekDays.length - (calendarCells.length % weekDays.length)) %
    weekDays.length;
  for (let d = 1; d <= remainingCells; d++) {
    calendarCells.push({
      day: d,
      isCurrentMonth: false,
    });
  }

  return (
    <div className="@container">
      <div className="overflow-hidden rounded-md border bg-background [--day-columns:3.5rem_repeat(2,minmax(0,1fr))]">
        <div
          aria-hidden="true"
          className="grid grid-cols-(--day-columns) gap-2 border-b bg-muted px-2 py-2 text-xs font-medium text-muted-foreground @2xl:hidden"
        >
          <span>日付</span>
          <span className="text-right">支出</span>
          <span className="text-right">収入</span>
        </div>
        <div className="hidden grid-cols-7 border-b bg-muted @2xl:grid">
          {weekDays.map(day => (
            <div
              key={day}
              className="flex items-center justify-center py-2 text-xs font-medium text-muted-foreground"
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid @2xl:grid-cols-7">
          {calendarCells.map((cell, idx) => {
            // JST 日付文字列を年月日から直接構築する（サーバーの calendarData
            // のキーも JST 日付）。ローカル TZ の Date コンストラクタ +
            // formatJSTDate では JST より東の TZ でキーが 1 日ずれる。
            // 当月以外のセルは data/isToday とも参照されないためキーは不要。
            const dateKey = cell.isCurrentMonth
              ? `${year}-${String(month).padStart(2, "0")}-${String(
                  cell.day,
                ).padStart(2, "0")}`
              : "";
            const data = cell.isCurrentMonth
              ? calendarData[dateKey]
              : undefined;
            const isSelected = cell.isCurrentMonth && selectedDay === cell.day;
            const isToday = cell.isCurrentMonth && dateKey === todayKey;
            const dayOfWeek = idx % weekDays.length;

            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  if (cell.isCurrentMonth) {
                    onDayClick(cell.day);
                  }
                }}
                disabled={!cell.isCurrentMonth}
                aria-pressed={isSelected}
                aria-label={
                  cell.isCurrentMonth
                    ? `${year}年${month}月${cell.day}日${
                        data
                          ? ` 支出 ${data.expense.toLocaleString("ja-JP")} 円 収入 ${data.income.toLocaleString("ja-JP")} 円`
                          : ""
                      }`
                    : undefined
                }
                className={cn(
                  "grid min-h-11 min-w-0 grid-cols-(--day-columns) items-center gap-2 border-b px-2 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring @2xl:flex @2xl:min-h-20 @2xl:flex-col @2xl:items-start @2xl:justify-between @2xl:border-r",
                  dayOfWeek === weekDays.length - 1 && "@2xl:border-r-0",
                  cell.isCurrentMonth &&
                    cell.day === daysInMonth &&
                    "border-b-0 @2xl:border-b",
                  idx >= calendarCells.length - weekDays.length &&
                    "@2xl:border-b-0",
                  // 当月の日付
                  cell.isCurrentMonth && [
                    "cursor-pointer",
                    isSelected && "!bg-accent ring-1 ring-ring ring-inset",
                    isToday && !isSelected && "!bg-muted",
                  ],
                  // 当月以外の日付
                  !cell.isCurrentMonth &&
                    "hidden cursor-default bg-background/50 text-muted-foreground",
                  // ヒートマップ背景
                  cell.isCurrentMonth &&
                    data &&
                    data.expense > 0 &&
                    getHeatmapColor(data.expense, maxExpense),
                )}
              >
                <span
                  className={cn(
                    "flex items-baseline gap-1 text-sm font-semibold type-numeric",
                    cell.isCurrentMonth
                      ? "text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {cell.day}
                  <span className="text-xs font-medium text-muted-foreground @2xl:hidden">
                    {weekDays[dayOfWeek]}
                  </span>
                </span>

                {cell.isCurrentMonth && (
                  <span className="contents text-right text-xs leading-tight type-numeric @2xl:flex @2xl:w-full @2xl:flex-col @2xl:gap-1">
                    <CalendarAmount amount={-(data?.expense ?? 0)} />
                    <CalendarAmount amount={data?.income ?? 0} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
