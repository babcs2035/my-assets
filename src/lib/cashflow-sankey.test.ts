// 収支の内訳を大カテゴリーへ集約する規則と，Sankey 図のラベル幅の見積もりを検証する．
import { describe, expect, it } from "vitest";
import { estimateLabelWidth, groupByMainCategory } from "@/lib/cashflow-sankey";

describe("groupByMainCategory", () => {
  it("同じ大カテゴリーの小カテゴリーを合計し，金額の降順に並べる", () => {
    expect(
      groupByMainCategory([
        { name: "住宅/家賃", amount: 80_000 },
        { name: "食費/外食", amount: 30_000 },
        { name: "食費/食料品", amount: 60_000 },
      ]),
    ).toEqual([
      { name: "食費", amount: 90_000 },
      { name: "住宅", amount: 80_000 },
    ]);
  });

  it("/ のない名前は，その名前の大カテゴリーとして扱う", () => {
    expect(
      groupByMainCategory([
        { name: "未分類", amount: 1_000 },
        { name: "食費/外食", amount: 500 },
      ]),
    ).toEqual([
      { name: "未分類", amount: 1_000 },
      { name: "食費", amount: 500 },
    ]);
  });

  it("小カテゴリーの名前に / が含まれても，最初の / の前を大カテゴリーにする", () => {
    expect(groupByMainCategory([{ name: "趣味/本/雑誌", amount: 1 }])).toEqual([
      { name: "趣味", amount: 1 },
    ]);
  });

  it("内訳がなければ空の配列を返す", () => {
    expect(groupByMainCategory([])).toEqual([]);
  });
});

describe("estimateLabelWidth", () => {
  it("全角の文字を 1 em，半角の文字を 0.6 em として見積もる", () => {
    // 「食費」2 em ＋「 12%」2.4 em = 4.4 em
    expect(estimateLabelWidth("食費 12%", 10)).toBe(44);
  });

  it("端数は切り上げる", () => {
    expect(estimateLabelWidth("a", 13)).toBe(8);
  });

  it("空の文字列は 0 を返す", () => {
    expect(estimateLabelWidth("", 13)).toBe(0);
  });
});
