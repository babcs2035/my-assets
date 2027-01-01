"use client";

// 保有銘柄の評価額と損益を表で表示し，列の見出しで並べ替えられるようにする．
import { ChevronDown, ChevronsUpDown, ChevronUp } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency, formatSignedCurrency } from "@/lib/utils";

type Holding = {
  id: string;
  name: string;
  account: string;
  quantity: number;
  acquisitionCost: number;
  unitPrice: number;
  valuation: number;
  dayBeforeRatio: number | null;
  gainLoss: number;
  gainLossRate: number;
};

type HoldingTableProps = {
  holdings: Holding[];
  showDetails?: boolean;
};

type SortKey =
  | "acquisitionCost"
  | "unitPrice"
  | "valuation"
  | "dayBeforeRatio"
  | "gainLoss"
  | "gainLossRate";

/**
 * 並べ替えに使う値を返す．表で「—」と表示する値（前日の履歴がない前日比，取得価額が 0 の損益率）は
 * null にし，昇順でも降順でも末尾に置く
 */
function holdingSortValue(holding: Holding, key: SortKey): number | null {
  if (key === "dayBeforeRatio") return holding.dayBeforeRatio;
  if (key === "gainLossRate" && holding.acquisitionCost === 0) return null;
  return holding[key];
}

type SortConfig = {
  key: SortKey | null;
  direction: "asc" | "desc";
};

const SORT_LABELS: Readonly<Record<SortKey, string>> = {
  acquisitionCost: "取得価額",
  unitPrice: "基準価額",
  valuation: "評価額",
  dayBeforeRatio: "前日比",
  gainLoss: "評価損益",
  gainLossRate: "損益率",
};

// 表と一覧で同じ表記と色にするため，値の書式は 1 か所で決める

/** 暗号資産の数量は小数点以下の桁が多いため，8 桁まで表示する． */
function formatQuantity(quantity: number): string {
  return quantity.toLocaleString("ja-JP", { maximumFractionDigits: 8 });
}

/** 前回の履歴がない銘柄は null になるため，0 と区別して「—」を返す． */
function dayBeforeRatioView(ratio: number | null): {
  text: string;
  className: string;
} {
  if (ratio == null) return { text: "—", className: "text-muted-foreground" };
  return {
    text: `${ratio > 0 ? "+" : ""}${ratio.toFixed(2)}%`,
    className:
      ratio === 0
        ? "text-muted-foreground"
        : ratio > 0
          ? "text-success"
          : "text-danger",
  };
}

/**
 * 取得価額が 0 の銘柄 (ポイント運用や株式分割の端数など) は損益率を計算できず，
 * MoneyForward は 0 を返す．緑の「+0.00%」だと損益ゼロに見えるので「—」を返す (ACC-14)
 */
function gainLossRateView(holding: Holding): {
  text: string;
  className: string;
} {
  if (holding.acquisitionCost === 0) {
    return { text: "—", className: "text-muted-foreground" };
  }
  return {
    text: `${holding.gainLossRate >= 0 ? "+" : ""}${holding.gainLossRate.toFixed(2)}%`,
    className: holding.gainLossRate >= 0 ? "text-success" : "text-danger",
  };
}

function gainLossClassName(gainLoss: number): string {
  return gainLoss >= 0 ? "text-success" : "text-danger";
}

/** 並べ替えの向きを示すアイコンである．並べ替えていない列にも出さないと，押せると気付けない (ACC-18) */
function SortIcon({
  active,
  direction,
}: {
  active: boolean;
  direction: SortConfig["direction"];
}) {
  if (!active) {
    return (
      <ChevronsUpDown className="h-3 w-3 text-muted-foreground" aria-hidden />
    );
  }
  return direction === "desc" ? (
    <ChevronDown className="h-3 w-3" aria-hidden />
  ) : (
    <ChevronUp className="h-3 w-3" aria-hidden />
  );
}

/** 並べ替えできる列の見出しである． */
function SortableHead({
  sortKey,
  sortConfig,
  onSort,
}: {
  sortKey: SortKey;
  sortConfig: SortConfig;
  onSort: (key: SortKey) => void;
}) {
  const isActive = sortConfig.key === sortKey;
  return (
    <TableHead
      className="whitespace-nowrap text-right"
      aria-sort={
        isActive
          ? sortConfig.direction === "asc"
            ? "ascending"
            : "descending"
          : undefined
      }
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="ml-auto flex cursor-pointer select-none items-center justify-end gap-0.5 hover:text-foreground transition-colors pointer-coarse:min-h-11"
      >
        {SORT_LABELS[sortKey]}
        <SortIcon active={isActive} direction={sortConfig.direction} />
      </button>
    </TableHead>
  );
}

export function HoldingTable({
  holdings,
  showDetails = false,
}: HoldingTableProps) {
  const [sortConfig, setSortConfig] = useState<SortConfig>({
    key: null,
    direction: "desc",
  });

  const sortedHoldings = useMemo(() => {
    const { key, direction } = sortConfig;
    if (!key) return holdings;
    const mul = direction === "asc" ? 1 : -1;
    return [...holdings].sort((a, b) => {
      const aVal = holdingSortValue(a, key);
      const bVal = holdingSortValue(b, key);
      if (aVal === null || bVal === null) {
        return Number(aVal === null) - Number(bVal === null);
      }
      return (aVal - bVal) * mul;
    });
  }, [holdings, sortConfig]);

  const handleSort = (key: SortKey) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === "desc" ? "asc" : "desc",
    }));
  };

  return (
    // 狭い画面でも表のまま表示し，表の範囲内で横にスクロールする．並べ替えは見出しのボタンで行う
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="whitespace-nowrap">銘柄名</TableHead>
            <TableHead className="whitespace-nowrap w-[100px]">口座</TableHead>
            <TableHead className="whitespace-nowrap text-right">
              保有数
            </TableHead>
            {showDetails && (
              <>
                <SortableHead
                  sortKey="acquisitionCost"
                  sortConfig={sortConfig}
                  onSort={handleSort}
                />
                <SortableHead
                  sortKey="unitPrice"
                  sortConfig={sortConfig}
                  onSort={handleSort}
                />
              </>
            )}
            <SortableHead
              sortKey="valuation"
              sortConfig={sortConfig}
              onSort={handleSort}
            />
            {showDetails && (
              <SortableHead
                sortKey="dayBeforeRatio"
                sortConfig={sortConfig}
                onSort={handleSort}
              />
            )}
            <SortableHead
              sortKey="gainLoss"
              sortConfig={sortConfig}
              onSort={handleSort}
            />
            <SortableHead
              sortKey="gainLossRate"
              sortConfig={sortConfig}
              onSort={handleSort}
            />
          </TableRow>
        </TableHeader>
        <TableBody>
          {sortedHoldings.map(h => {
            const dayBefore = dayBeforeRatioView(h.dayBeforeRatio);
            const rate = gainLossRateView(h);
            return (
              <TableRow key={h.id}>
                {/* 銘柄名は長いものが多く，列に min-width を付けると表が大きく横にはみ出すため，幅を絞って折り返す (ACC-17)．
                      タッチ端末では title を開けず，省略すると全文を読めない．最小幅がないと，狭い画面で表が画面幅に収まろうとして
                      銘柄名の列だけが数文字幅まで縮む */}
                <TableCell className="font-medium text-foreground">
                  <span className="block min-w-40 max-w-[220px] whitespace-normal wrap-anywhere">
                    {h.name}
                  </span>
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground text-sm">
                  {h.account}
                </TableCell>
                <TableCell className="whitespace-nowrap text-right type-numeric text-secondary-foreground">
                  {formatQuantity(h.quantity)}
                </TableCell>
                {showDetails && (
                  <>
                    <TableCell className="whitespace-nowrap text-right type-numeric font-medium text-foreground">
                      {formatCurrency(h.acquisitionCost)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right type-numeric text-secondary-foreground">
                      {formatCurrency(h.unitPrice)}
                    </TableCell>
                  </>
                )}
                <TableCell className="whitespace-nowrap text-right type-numeric font-medium text-foreground">
                  {formatCurrency(h.valuation)}
                </TableCell>
                {showDetails && (
                  <TableCell
                    className={`whitespace-nowrap text-right type-numeric ${dayBefore.className}`}
                  >
                    {dayBefore.text}
                  </TableCell>
                )}
                <TableCell
                  className={`whitespace-nowrap text-right type-numeric ${gainLossClassName(h.gainLoss)}`}
                >
                  {formatSignedCurrency(h.gainLoss)}
                </TableCell>
                <TableCell
                  className={`whitespace-nowrap text-right type-numeric ${rate.className}`}
                >
                  {rate.text}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
