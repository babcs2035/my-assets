// 面・棒・線・円グラフの補間時間を揃える．
export const CHART_MOTION = {
  // Recharts の auto は SSR と「視差効果を減らす」設定で動きを抑える．
  isAnimationActive: "auto",
  animationBegin: 0,
  animationDuration: 450,
} as const;
