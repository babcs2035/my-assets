// 資産区分と収支カテゴリーのグラフに使う系列色を管理する．

export const ASSET_COLORS: Readonly<Record<string, string>> = {
  CASH: "#7ea8cb",
  INVESTMENT: "#ac99c9",
  CRYPTO: "#d1aa65",
  POINT: "#84bca0",
  LIABILITY: "#d5868c",
};

export const CHART_COLORS = {
  positive: "#82bb9b",
  negative: "#d5868c",
  balance: "#7ea8cb",
  neutral: "#a1aaa5",
} as const;

export const INCOME_CATEGORY_COLORS = [
  CHART_COLORS.positive,
  "#78b3af",
  CHART_COLORS.balance,
  "#ac99c9",
  "#d1aa65",
  "#cd93ad",
] as const;

export const EXPENSE_CATEGORY_COLORS = [
  CHART_COLORS.negative,
  "#d89b74",
  "#d1aa65",
  "#b7bd7c",
  "#94bf83",
  "#77bdc8",
  CHART_COLORS.balance,
  "#ac99c9",
  "#cd93ad",
  "#b6a18e",
  "#a3b7cb",
  CHART_COLORS.neutral,
] as const;

export const BILLING_COLORS = [
  CHART_COLORS.negative,
  CHART_COLORS.balance,
  ASSET_COLORS.CRYPTO,
  ASSET_COLORS.INVESTMENT,
  CHART_COLORS.positive,
  "#cd93ad",
] as const;

// 集計ノードはカテゴリーのノードと区別できるよう，淡い系列色を使う．
export const CASHFLOW_SUMMARY_COLORS = {
  ratio: "#8b9c91",
  deficit: "#b7777c",
  surplus: "#81a994",
} as const;
