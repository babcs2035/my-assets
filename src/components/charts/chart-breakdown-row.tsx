// グラフの内訳に表示する名称，金額，比率の配置を揃える．
import type { ReactNode } from "react";
import { formatCurrency } from "@/lib/utils";

/** 狭い場所でも項目名と金額が読めるように内訳の 1 行を表示する． */
export function ChartBreakdownRow({
  label,
  color,
  amount,
  percentage,
}: {
  label: ReactNode;
  color: string;
  amount: number;
  percentage: string;
}): React.JSX.Element {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-center gap-3 py-2">
      <div className="flex min-w-0 items-baseline gap-2">
        {/* 円グラフの凡例を兼ねるので，ほかの凡例と同じ円にする */}
        <span
          aria-hidden="true"
          className="size-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: color }}
        />
        <span className="min-w-0 text-sm wrap-anywhere">{label}</span>
      </div>
      <div className="flex min-w-0 flex-col items-end gap-x-2 text-right type-numeric @sm:flex-row @sm:items-baseline">
        <span className="text-sm font-medium wrap-anywhere">
          {formatCurrency(amount)}
        </span>
        <span className="text-xs text-muted-foreground">{percentage}%</span>
      </div>
    </div>
  );
}
