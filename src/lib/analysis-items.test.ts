// 生成結果の検証と，分析履歴に保存する形式の読み戻しを確認する．
import { describe, expect, it } from "vitest";
import {
  ANALYSIS_ITEM_MAX_LENGTH,
  ANALYSIS_TOPICS,
  readAnalysisItems,
  serializeAnalysisItems,
} from "./analysis-items";

const sample = Object.fromEntries(
  ANALYSIS_TOPICS.map(({ key, title }) => [key, `${title}を確認した．`]),
);

describe("serializeAnalysisItems", () => {
  it("すべての項目を決められた順序で保存して読み戻す", () => {
    const stored = serializeAnalysisItems(JSON.stringify(sample));
    expect(stored).not.toBeNull();
    expect(readAnalysisItems(stored ?? "")).toEqual(
      ANALYSIS_TOPICS.map(({ key, title }) => ({ title, text: sample[key] })),
    );
  });

  it("指定項目が欠けていれば受け付けない", () => {
    const { nextCheck: _nextCheck, ...partial } = sample;
    expect(serializeAnalysisItems(JSON.stringify(partial))).toBeNull();
  });

  it("文字数の上限を超える項目を受け付けない", () => {
    const tooLong = "あ".repeat(ANALYSIS_ITEM_MAX_LENGTH + 1);
    expect(
      serializeAnalysisItems(JSON.stringify({ ...sample, nextCheck: tooLong })),
    ).toBeNull();
  });
});

it("既存の自由形式 Markdown は項目形式と見なさない", () => {
  expect(readAnalysisItems("## これまでの分析\n\n本文．")).toBeNull();
});
