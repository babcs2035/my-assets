// カレンダーに渡した日次集計が円単位で表示されることを検証する．
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CalendarGrid } from "./calendar-grid";

it("同じ日の収入・支出を丸めずに符号付きの円表記で表示する", () => {
  const markup = renderToStaticMarkup(
    createElement(CalendarGrid, {
      year: 2026,
      month: 11,
      selectedDay: null,
      calendarData: { "2026-11-05": { income: 320_001, expense: 12_345 } },
      onDayClick: vi.fn(),
    }),
  ).replaceAll(/<wbr\s*\/?>/g, "");

  expect(markup).toContain(">-¥12,345</span>");
  expect(markup).toContain(">+¥320,001</span>");
});

it.each([
  // 2026 年 12 月は火曜に始まり 31 日まであるため，5 週で終わる
  { year: 2026, month: 12, cells: 35 },
  // 2026 年 2 月は日曜に始まり 28 日まであるため，4 週で終わる
  { year: 2026, month: 2, cells: 28 },
  // 2026 年 8 月は土曜に始まり 31 日まであるため，6 週になる
  { year: 2026, month: 8, cells: 42 },
])(
  "$year 年 $month 月は月末を含む週までの $cells 日分だけを並べる",
  ({ year, month, cells }) => {
    const markup = renderToStaticMarkup(
      createElement(CalendarGrid, {
        year,
        month,
        selectedDay: null,
        calendarData: {},
        onDayClick: vi.fn(),
      }),
    );

    expect(markup.match(/<button/g)).toHaveLength(cells);
  },
);
