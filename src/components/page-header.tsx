import type { ReactNode } from "react";

/**
 * ページタイトルと，必要に応じて補足情報やページ全体の操作を表示する．
 */
export function PageHeader({
  title,
  description,
  meta,
  actions,
}: {
  title: string;
  description?: string;
  meta?: string;
  actions?: ReactNode;
}): React.JSX.Element {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4 sm:pb-5">
      <div className="min-w-0">
        <h1 className="page-heading">{title}</h1>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        )}
        {meta && <p className="mt-0.5 text-xs text-muted-foreground">{meta}</p>}
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </header>
  );
}
