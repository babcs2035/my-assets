// 収支のカテゴリー別の内訳を，大カテゴリーへの集約や Sankey 図のノードとリンクに変換する．

type CategoryAmount = { name: string; amount: number };

type Cashflow = {
  totalIncome: number;
  totalExpense: number;
  incomeByCategory: CategoryAmount[];
  expenseByCategory: CategoryAmount[];
};

/** 内訳をまとめる単位である．main は大カテゴリー，sub は「大カテゴリー/小カテゴリー」である */
export type CategoryLevel = "main" | "sub";

/**
 * 「大カテゴリー/小カテゴリー」の名前の内訳を大カテゴリーごとに合計し，金額の降順で返す．
 * 「未分類」のように / のない名前は，その名前を大カテゴリーとして扱う
 */
export function groupByMainCategory(
  categories: ReadonlyArray<CategoryAmount>,
): CategoryAmount[] {
  const totals = new Map<string, number>();
  for (const { name, amount } of categories) {
    const slash = name.indexOf("/");
    const mainCategory = slash < 0 ? name : name.slice(0, slash);
    totals.set(mainCategory, (totals.get(mainCategory) ?? 0) + amount);
  }
  return [...totals]
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount);
}

// 全角の文字は 1 em，半角の文字は Roboto Mono の数字と同じ 0.6 em として幅を見積もる．
// 実際の字形より広めに見積もり，ラベルが図の外で切れないようにする
const FULL_WIDTH_EM = 1;
const HALF_WIDTH_EM = 0.6;
const LAST_HALF_WIDTH_CODE_POINT = 0xff;

/** ラベルの文字列を描いたときの幅（px）を，文字の種類から見積もる． */
export function estimateLabelWidth(text: string, fontSize: number): number {
  let em = 0;
  for (const char of text) {
    const codePoint = char.codePointAt(0) ?? 0;
    em +=
      codePoint > LAST_HALF_WIDTH_CODE_POINT ? FULL_WIDTH_EM : HALF_WIDTH_EM;
  }
  return Math.ceil(em * fontSize);
}

/** 収支の内訳と差額を 3 列のグラフに変換する． */
export function buildCashflowSankey(data: Cashflow): {
  nodes: Array<{ id: string; value: number }>;
  links: Array<{ source: string; target: string; value: number }>;
  height: number;
} | null {
  const { totalIncome, totalExpense, incomeByCategory, expenseByCategory } =
    data;

  if (incomeByCategory.length === 0 || expenseByCategory.length === 0) {
    return null;
  }

  const balance = totalIncome - totalExpense;
  const hasDeficit = balance < 0;
  const deficitAmount = hasDeficit ? Math.abs(balance) : 0;
  const surplusAmount = hasDeficit ? 0 : balance;

  // 3 つの明確な縦列（カラム）を確保：
  // カラム0: 収入カテゴリ（+赤字分）
  // カラム1: ratioノード（収入合計 + 赤字分）
  // カラム2: 支出カテゴリ（+収支分）
  const nodes: Array<{ id: string; value: number }> = [
    // カラム0: 収入カテゴリ
    ...incomeByCategory.map(i => ({
      id: `income-${i.name}`,
      value: i.amount,
    })),
    // カラム0: 赤字分（赤字の場合のみ）
    ...(hasDeficit
      ? [
          {
            id: "deficit",
            value: deficitAmount,
          },
        ]
      : []),
    // カラム1: ratioノード（収入合計 + 赤字分 = max(収入,支出)）
    {
      id: "ratio",
      value: Math.max(totalIncome, totalExpense),
    },
    // カラム2: 支出カテゴリ
    ...expenseByCategory.map(e => ({
      id: `expense-${e.name}`,
      value: e.amount,
    })),
    // カラム2: 収支分（黒字の場合のみ）
    ...(surplusAmount > 0
      ? [
          {
            id: "surplus",
            value: surplusAmount,
          },
        ]
      : []),
  ];

  // フロー構造:
  // 収入カテゴリ → ratioノード
  // 赤字分 → ratioノード（赤字の場合）
  // ratioノード → 支出カテゴリ
  // ratioノード → 収支分（黒字の場合）
  const links: Array<{ source: string; target: string; value: number }> = [];

  // 収入カテゴリ → ratioノード
  incomeByCategory.forEach(income => {
    links.push({
      source: `income-${income.name}`,
      target: "ratio",
      value: income.amount,
    });
  });

  // 赤字分 → ratioノード（赤字の場合）
  if (hasDeficit) {
    links.push({
      source: "deficit",
      target: "ratio",
      value: deficitAmount,
    });
  }

  // ratioノード → 支出カテゴリ
  expenseByCategory.forEach(expense => {
    links.push({
      source: "ratio",
      target: `expense-${expense.name}`,
      value: expense.amount,
    });
  });

  // ratioノード → 収支分（黒字の場合）
  if (surplusAmount > 0) {
    links.push({
      source: "ratio",
      target: "surplus",
      value: surplusAmount,
    });
  }

  const NODE_PITCH = 40;
  const MIN_HEIGHT = 300;
  const incomeRows = incomeByCategory.length + Number(hasDeficit);
  const expenseRows = expenseByCategory.length + Number(surplusAmount > 0);
  const height = Math.max(
    MIN_HEIGHT,
    (Math.max(incomeRows, expenseRows) + 1) * NODE_PITCH,
  );
  return { nodes, links, height };
}
