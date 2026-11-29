"use client";

import { ResponsiveSankey } from "@nivo/sankey";
import { useSyncExternalStore } from "react";
import {
  CASHFLOW_SUMMARY_COLORS,
  CHART_COLORS,
  EXPENSE_CATEGORY_COLORS,
  INCOME_CATEGORY_COLORS,
} from "@/lib/chart-colors";
import { formatCurrency } from "@/lib/utils";

type SankeyData = Awaited<
  ReturnType<
    typeof import("@/actions/income-expense").getMonthlyIncomeExpenseView
  >
>;

interface CashflowSankeyProps {
  data: SankeyData;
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
 * Sankey ノード ID からカテゴリ名を取得するヘルパーである．
 * income-/expense- プレフィックスを除去し，subOnly が true の場合は
 * メインカテゴリーも除去してサブカテゴリー名のみを返す（チャート上の
 * ラベルは幅制限があるため）．
 */
function categoryName(id: string, subOnly: boolean): string {
  let name = id;
  if (name.startsWith("income-")) {
    name = name.slice(7);
  } else if (name.startsWith("expense-")) {
    name = name.slice(8);
  }
  if (subOnly) {
    const slashIdx = name.indexOf("/");
    if (slashIdx !== -1) {
      name = name.slice(slashIdx + 1);
    }
  }
  return name;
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
  data,
}: CashflowSankeyProps): React.JSX.Element | null {
  const animate = useSyncExternalStore(
    subscribeToMotionPreference,
    getMotionPreference,
    () => false,
  );
  if (!data.sankey) return null;
  const { nodes, links, height: chartHeight } = data.sankey;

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

  return (
    // 左右 120px のラベルマージンは固定のため，モバイル（375px）では描画域が
    // 不足する。最小幅を確保した内側コンテナを横スクロール可能にして対処する
    <div className="@container">
      <p className="mb-2 text-xs text-muted-foreground @min-[560px]:hidden">
        左右にスクロールして全体を表示
      </p>
      <section
        aria-label="キャッシュフロー図"
        className="w-full overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
      >
        <div
          className="w-full min-w-[560px]"
          style={{ height: `${chartHeight}px` }}
        >
          <ResponsiveSankey
            data={{ nodes, links }}
            animate={animate}
            margin={{ top: 10, right: 120, bottom: 10, left: 120 }}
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
            labelPadding={12}
            theme={{ text: { fontSize: "var(--font-size-chart)" } }}
            labelTextColor="var(--color-foreground)"
            label={node => {
              const aggregate = aggregateLabel(
                node.id,
                data.totalIncome,
                data.totalExpense,
              );
              if (aggregate) return aggregate;

              // チャート上のラベルはサブカテゴリーのみ表示（幅制限のため）
              const displayId = categoryName(node.id, true);

              const value = node.value || 0;
              // 支出ノードは支出合計，収入ノードは収入合計を基準にする
              // （すべてを収入合計で割ると赤字月で「120%」のような表示になる）
              const base = node.id.startsWith("expense-")
                ? data.totalExpense
                : data.totalIncome;
              const pct = base === 0 ? "0" : ((value / base) * 100).toFixed(0);

              return `${displayId} ${pct}%`;
            }}
            nodeTooltip={({ node }) => {
              // ツールチップには幅の余裕があるため，main/sub 全体を表示する
              let displayName = categoryName(node.id, false);

              // 集約ノードの displayName を日本語化
              const aggregate = aggregateLabel(
                node.id,
                data.totalIncome,
                data.totalExpense,
              );
              if (aggregate) displayName = aggregate;

              const dotColor = nodeColor(node.id);

              return (
                <div className="chart-tooltip relative z-50 max-w-[280px]">
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <span className="flex items-center gap-1.5 text-secondary-foreground min-w-0">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: dotColor }}
                      />
                      <span className="text-sm truncate whitespace-nowrap flex-1">
                        {displayName}
                      </span>
                    </span>
                    <span className="tabular-nums font-bold text-foreground shrink-0">
                      {formatCurrency(node.value || 0)}
                    </span>
                  </div>
                </div>
              );
            }}
            linkTooltip={({ link }) => {
              let srcId = categoryName(link.source.id, false);
              let tgtId = categoryName(link.target.id, false);

              // 集約ノードの日本語化
              const srcAggregate = aggregateLabel(
                link.source.id,
                data.totalIncome,
                data.totalExpense,
              );
              if (srcAggregate) srcId = srcAggregate;
              const tgtAggregate = aggregateLabel(
                link.target.id,
                data.totalIncome,
                data.totalExpense,
              );
              if (tgtAggregate) tgtId = tgtAggregate;

              return (
                <div className="chart-tooltip relative z-50 max-w-[280px]">
                  <div className="mb-1.5 text-sm text-muted-foreground truncate whitespace-nowrap">
                    {srcId} → {tgtId}
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-4 text-sm">
                      <span className="flex items-center gap-1.5 text-secondary-foreground min-w-0">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: CHART_COLORS.neutral }}
                        />
                        <span className="truncate whitespace-nowrap flex-1">
                          流量
                        </span>
                      </span>
                      <span className="tabular-nums font-bold text-foreground shrink-0">
                        {formatCurrency(link.value)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            }}
          />
        </div>
      </section>
    </div>
  );
}
