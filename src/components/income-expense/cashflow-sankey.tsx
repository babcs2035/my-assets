"use client";

import { ResponsiveSankey } from "@nivo/sankey";
import { useSyncExternalStore } from "react";
import { ChartTooltipCard } from "@/components/charts/chart-tooltip-card";
import {
  type buildCashflowSankey,
  estimateLabelWidth,
} from "@/lib/cashflow-sankey";
import {
  CASHFLOW_SUMMARY_COLORS,
  CHART_COLORS,
  EXPENSE_CATEGORY_COLORS,
  INCOME_CATEGORY_COLORS,
} from "@/lib/chart-colors";
import { formatCurrency } from "@/lib/utils";

interface CashflowSankeyProps {
  sankey: NonNullable<ReturnType<typeof buildCashflowSankey>>;
  totalIncome: number;
  totalExpense: number;
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** 表示中に動作の軽減設定が変わった場合も反映する． */
function subscribeToMotionPreference(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** ブラウザーでアニメーションを再生できるかを返す． */
function getMotionPreference(): boolean {
  return !window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/**
 * 集約ノード (ratio/deficit/surplus) の表示ラベルを取得するヘルパーである．
 * ratio ノードの値は max(収入, 支出) であるため，赤字月には「支出合計」と表示する．
 */
function aggregateLabel(id: string, totalIncome: number, totalExpense: number) {
  if (id === "ratio") {
    return totalIncome - totalExpense >= 0 ? "収入合計" : "支出合計";
  }
  if (id === "deficit") return "赤字合計";
  if (id === "surplus") return "黒字合計";
  return null;
}

/**
 * ノード ID から「大カテゴリー / 小カテゴリー」の表示名を返す．
 * withMainCategory が false のときは小カテゴリー名だけを返す（収入のラベルは大カテゴリーが
 * 「収入」のような同じ名前になりやすく，幅だけを取るため）
 */
function categoryName(id: string, withMainCategory: boolean): string {
  const name = id.replace(/^(income|expense)-/, "");
  const slash = name.indexOf("/");
  if (slash < 0) return name;
  return withMainCategory
    ? `${name.slice(0, slash)} / ${name.slice(slash + 1)}`
    : name.slice(slash + 1);
}

// ラベルの文字サイズは --font-size-chart（13 px）に合わせる
const LABEL_FONT_SIZE = 13;
const LABEL_PADDING = 12;
// 見積もりの誤差とフォントの読み込み前後の差を吸収する余白である
const LABEL_SAFETY_MARGIN = 8;
const VERTICAL_MARGIN = 10;
// 3 列のノードとリンクを読み取れる最小の幅である．狭い画面ではこれとラベルの幅の合計を最小幅にし，横にスクロールさせる
const MIN_FLOW_WIDTH = 240;

/**
 * Sankey ダイアグラムによるキャッシュフロー可視化
 *
 * 3 つの明確な縦列（カラム）で構成：
 * - 左カラム（収入・赤字）: 収入カテゴリ（+赤字分）
 * - 中央カラム（収入支出）: 収入合計（+赤字合計）
 * - 右カラム（支出・収支）: 支出カテゴリ（+収支分）
 *
 * フロー: 収入カテゴリ → ratioノード → 支出カテゴリ + 収支(貯蓄)
 * ratioノードの値 = max(収入合計, 支出合計)
 * 色は income-expense-content.tsx と同じパレットをインデックスベースで使用
 */
export function CashflowSankey({
  sankey,
  totalIncome,
  totalExpense,
}: CashflowSankeyProps): React.JSX.Element {
  const animate = useSyncExternalStore(
    subscribeToMotionPreference,
    getMotionPreference,
    () => false,
  );
  const { nodes, links, height: chartHeight } = sankey;

  // チャート本体とツールチップの点で同じ色を出す必要があるため，ノードの色は 1 か所で決める．
  // カテゴリーの色は income-expense-content.tsx の円グラフと揃えるため，種類ごとの並び順で引く
  const nodeColor = (id: string): string => {
    if (id === "ratio" || id === "deficit" || id === "surplus") {
      return CASHFLOW_SUMMARY_COLORS[id];
    }
    if (id.startsWith("income-")) {
      const incomeNodes = nodes.filter(n => n.id.startsWith("income-"));
      const idx = incomeNodes.findIndex(n => n.id === id);
      return INCOME_CATEGORY_COLORS[idx % INCOME_CATEGORY_COLORS.length];
    }
    if (id.startsWith("expense-")) {
      const expenseNodes = nodes.filter(n => n.id.startsWith("expense-"));
      const idx = expenseNodes.findIndex(n => n.id === id);
      return EXPENSE_CATEGORY_COLORS[idx % EXPENSE_CATEGORY_COLORS.length];
    }
    return CHART_COLORS.neutral;
  };

  /** ツールチップには幅の余裕があるため，収入も支出も「大カテゴリー / 小カテゴリー」で示す． */
  const nodeName = (id: string): string =>
    aggregateLabel(id, totalIncome, totalExpense) ?? categoryName(id, true);

  /** 図の上のラベルである．支出は小カテゴリー名だけだと分類が分からないため，大カテゴリー名も付ける． */
  const nodeLabel = (id: string, value: number): string => {
    const aggregate = aggregateLabel(id, totalIncome, totalExpense);
    if (aggregate) return aggregate;
    const isExpense = id.startsWith("expense-");
    // 支出ノードは支出合計，収入ノードは収入合計を基準にする
    // （すべてを収入合計で割ると赤字月で「120%」のような表示になる）
    const base = isExpense ? totalExpense : totalIncome;
    const pct = base === 0 ? "0" : ((value / base) * 100).toFixed(0);
    return `${categoryName(id, isExpense)} ${pct}%`;
  };

  // 左右のラベルは図の外側に描くため，最も長いラベルが収まる幅を余白として取る．
  // 固定の余白だと，大カテゴリー名を付けた長いラベルが図の端で切れる
  const labelMargin = (ids: (id: string) => boolean): number =>
    LABEL_PADDING +
    LABEL_SAFETY_MARGIN +
    Math.max(
      0,
      ...nodes
        .filter(node => ids(node.id))
        .map(node =>
          estimateLabelWidth(nodeLabel(node.id, node.value), LABEL_FONT_SIZE),
        ),
    );
  const margin = {
    top: VERTICAL_MARGIN,
    bottom: VERTICAL_MARGIN,
    left: labelMargin(id => id.startsWith("income-") || id === "deficit"),
    right: labelMargin(id => id.startsWith("expense-") || id === "surplus"),
  };
  const minWidth = margin.left + margin.right + MIN_FLOW_WIDTH;

  return (
    // 狭い画面では，ラベルとノードが重ならない最小幅を確保した内側の要素を横にスクロールさせる
    <section
      aria-label="キャッシュフロー図"
      className="w-full overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
    >
      <div
        className="w-full"
        style={{ height: `${chartHeight}px`, minWidth: `${minWidth}px` }}
      >
        <ResponsiveSankey
          data={{ nodes, links }}
          animate={animate}
          margin={margin}
          align="justify"
          colors={node => nodeColor(node.id)}
          nodeOpacity={1}
          nodeHoverOpacity={1}
          nodeThickness={20}
          nodeSpacing={20}
          nodeBorderWidth={0}
          nodeBorderRadius={3}
          linkBlendMode="normal"
          linkOpacity={0.38}
          linkHoverOpacity={0.7}
          linkContract={3}
          labelPosition="outside"
          labelOrientation="horizontal"
          labelPadding={LABEL_PADDING}
          theme={{ text: { fontSize: "var(--font-size-chart)" } }}
          labelTextColor="var(--color-foreground)"
          label={node => nodeLabel(node.id, node.value || 0)}
          nodeTooltip={({ node }) => (
            <ChartTooltipCard
              rows={[
                {
                  key: node.id,
                  label: nodeName(node.id),
                  color: nodeColor(node.id),
                  value: formatCurrency(node.value || 0),
                },
              ]}
            />
          )}
          linkTooltip={({ link }) => (
            <ChartTooltipCard
              title={`${nodeName(link.source.id)} → ${nodeName(link.target.id)}`}
              rows={[
                {
                  key: "value",
                  label: "流量",
                  // nivo はリンクを流出元のノードの色で塗るため，円も流出元の色にする
                  color: nodeColor(link.source.id),
                  value: formatCurrency(link.value),
                },
              ]}
            />
          )}
        />
      </div>
    </section>
  );
}
