// グラフのツールチップの見出し，色付きの円，項目名，値の配置を全グラフで揃える．
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ChartTooltipRow = {
  key: string;
  label: ReactNode;
  value: ReactNode;
  /** 系列の色である．系列に対応しない行（損益率など）は省略し，円の位置だけ空ける */
  color?: string;
  /** 値の文字色である．省略すると本文の色になる */
  valueClassName?: string;
  /** 合計の行のように，上の行と罫線で区切る */
  separated?: boolean;
};

/**
 * recharts と nivo の tooltip から共通で使う，見出しと行の一覧である．
 * tooltip は絶対配置で，幅が 160 px ほどの円グラフの中に置かれることもある．幅を内容に合わせないと
 * 親の幅で折り返すため，w-max で内容の幅を取り，上限を超えるときだけ項目名を折り返す
 */
export function ChartTooltipCard({
  title,
  rows,
}: {
  title?: ReactNode;
  rows: ReadonlyArray<ChartTooltipRow>;
}): React.JSX.Element {
  return (
    <div className="chart-tooltip relative z-50 w-max max-w-[min(20rem,calc(100vw-2rem))] text-sm">
      {title !== undefined && (
        <div className="mb-1.5 text-muted-foreground">{title}</div>
      )}
      <div className="space-y-1.5">
        {rows.map(row => (
          <div
            key={row.key}
            className={cn(
              "flex items-center justify-between gap-4",
              row.separated && "mt-1 border-t border-border pt-1.5",
            )}
          >
            <span className="flex min-w-0 items-center gap-1.5 text-secondary-foreground">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: row.color ?? "transparent" }}
              />
              <span className="min-w-0">{row.label}</span>
            </span>
            {/* 金額は途中で折り返すと桁を読み違えるため，1 行に保つ */}
            <span
              className={cn(
                "shrink-0 whitespace-nowrap type-numeric font-semibold",
                row.valueClassName ?? "text-foreground",
              )}
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
