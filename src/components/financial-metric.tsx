// 金額と比較情報を共通の文字組みで表示する．
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const valueColors = {
  neutral: "text-foreground",
  positive: "text-success",
  negative: "text-danger",
} as const;

/** 資産や収支の集計値を表示する． */
export function FinancialMetric({
  label,
  value,
  tone = "neutral",
  featured = false,
  children,
}: {
  label: string;
  value: string;
  tone?: keyof typeof valueColors;
  featured?: boolean;
  children?: ReactNode;
}): React.JSX.Element {
  return (
    <div
      className={cn(
        "min-w-0 px-4 py-3 sm:px-5 sm:py-4",
        featured
          ? "rounded-lg border border-t-2 border-t-primary bg-card"
          : "grid grid-cols-[minmax(max-content,1fr)_minmax(0,auto)] items-baseline gap-x-2 sm:block",
      )}
    >
      <p className="text-sm font-medium text-muted-foreground sm:mb-1">
        {label}
      </p>
      <p
        className={cn(
          featured
            ? "type-metric-featured"
            : "type-metric text-right sm:text-left",
          valueColors[tone],
        )}
      >
        {value}
      </p>
      {children && (
        <div
          className={cn(
            "col-span-full mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground tabular-nums sm:mt-2",
            !featured && "justify-end sm:justify-start",
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** 同じ期間・概要に属する金額を，罫線で区切って見せる． */
export function FinancialMetricGroup({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <Card
      className={cn(
        "grid gap-0 divide-y py-0 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:py-0",
        className,
      )}
    >
      {children}
    </Card>
  );
}
