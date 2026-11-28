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
