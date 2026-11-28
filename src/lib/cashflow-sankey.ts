// 収支を Sankey 図のノードとリンクに変換する．

type Cashflow = {
  totalIncome: number;
  totalExpense: number;
  incomeByCategory: Array<{ name: string; amount: number }>;
  expenseByCategory: Array<{ name: string; amount: number }>;
};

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
