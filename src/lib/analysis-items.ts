// 分析の項目，LLM の応答形式，履歴に保存する Markdown の形式を揃える．

export const ANALYSIS_TOPICS = [
  { key: "netWorth", title: "純資産", focus: "現在額と分かる範囲での変化" },
  { key: "allocation", title: "資産配分", focus: "主な資産と集中の度合い" },
  { key: "liabilities", title: "負債", focus: "残高と純資産に占める負担" },
  { key: "cashFlow", title: "今月の収支", focus: "収入・支出・差額の要点" },
  {
    key: "spending",
    title: "支出の傾向",
    focus: "支出の大きいカテゴリーや明細",
  },
  {
    key: "investments",
    title: "投資の損益",
    focus: "保有銘柄から読み取れる損益",
  },
  { key: "trend", title: "残高の推移", focus: "直近 7 日・30 日の主な変化" },
  {
    key: "nextCheck",
    title: "次に確認すること",
    focus: "入力を根拠にした具体的な確認事項を一つ",
  },
] as const;

export const ANALYSIS_ITEM_MAX_LENGTH = 120;

export const ANALYSIS_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ANALYSIS_TOPICS.map(({ key }) => key),
  properties: Object.fromEntries(
    ANALYSIS_TOPICS.map(({ key }) => [
      key,
      { type: "string", minLength: 1, maxLength: ANALYSIS_ITEM_MAX_LENGTH },
    ]),
  ),
};

type AnalysisItem = { title: string; text: string };

/** LLM 応答に全項目がそろっている場合だけ，見出しごとの Markdown を作る． */
export function serializeAnalysisItems(response: string): string | null {
  let decoded: unknown;
  try {
    decoded = JSON.parse(response);
  } catch {
    return null;
  }
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) {
    return null;
  }
  if (Object.keys(decoded).length !== ANALYSIS_TOPICS.length) return null;

  const items: string[] = [];
  for (const { key, title } of ANALYSIS_TOPICS) {
    const value: unknown = Reflect.get(decoded, key);
    if (typeof value !== "string") return null;
    const text = value.trim().replace(/\s+/g, " ");
    if (!text || Array.from(text).length > ANALYSIS_ITEM_MAX_LENGTH)
      return null;
    items.push(`### ${title}\n\n${text}`);
  }
  return items.join("\n\n");
}

/** 現在の項目形式を読み取り，既存の自由形式 Markdown は従来の表示へ渡す． */
export function readAnalysisItems(content: string): AnalysisItem[] | null {
  const blocks = content.trim().split("\n\n");
  if (blocks.length !== ANALYSIS_TOPICS.length * 2) return null;

  const items: AnalysisItem[] = [];
  for (const [index, { title }] of ANALYSIS_TOPICS.entries()) {
    const heading = blocks[index * 2];
    const text = blocks[index * 2 + 1];
    if (
      heading !== `### ${title}` ||
      !text ||
      text.includes("\n") ||
      Array.from(text).length > ANALYSIS_ITEM_MAX_LENGTH
    ) {
      return null;
    }
    items.push({ title, text });
  }
  return items;
}
