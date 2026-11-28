// 資産区分と収支カテゴリーのグラフに使う系列色を管理する．

export const ASSET_COLORS: Readonly<Record<string, string>> = {
  CASH: "#426f98",
  INVESTMENT: "#73618e",
  CRYPTO: "#947024",
  POINT: "#3d785a",
  LIABILITY: "#aa5055",
};

export const CHART_COLORS = {
  positive: "#337458",
  negative: "#aa5055",
  balance: "#426f98",
  neutral: "#69756c",
} as const;

export const INCOME_CATEGORY_COLORS = [
  CHART_COLORS.positive,
  "#407777",
  CHART_COLORS.balance,
  "#73618e",
  "#947024",
  "#a45c78",
] as const;

export const EXPENSE_CATEGORY_COLORS = [
  CHART_COLORS.negative,
  "#a3653c",
  "#947024",
  "#757b3e",
  "#4d784e",
  "#287780",
  CHART_COLORS.balance,
  "#73618e",
  "#a45c78",
  "#756452",
  "#5e788e",
  CHART_COLORS.neutral,
] as const;

export const BILLING_COLORS = [
  CHART_COLORS.negative,
  CHART_COLORS.balance,
  ASSET_COLORS.CRYPTO,
  ASSET_COLORS.INVESTMENT,
  CHART_COLORS.positive,
  "#a45c78",
] as const;

// 集計ノードはカテゴリーのノードと区別できるよう，淡い系列色を使う．
export const CASHFLOW_SUMMARY_COLORS = {
  ratio: "#89938a",
  deficit: "#d09997",
  surplus: "#8eb49a",
} as const;
