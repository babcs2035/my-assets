// 分析本文をサーバーで描画し，幅の広い表を横スクロールできるようにする．
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { readAnalysisItems } from "@/lib/analysis-items";

const components: Components = {
  table: ({ node: _node, ...props }) => (
    <div className="overflow-x-auto">
      <table {...props} />
    </div>
  ),
};

/** 最新の分析と履歴の本文を同じスタイルで表示する． */
export function AnalysisMarkdown({
  content,
}: {
  content: string;
}): React.JSX.Element {
  const items = readAnalysisItems(content);
  if (items) {
    return (
      <ul aria-label="分析結果の項目" className="divide-y">
        {items.map(({ title, text }) => (
          <li key={title} className="space-y-1 py-3 first:pt-0 last:pb-0">
            <h3 className="type-subheading">{title}</h3>
            <p className="text-sm leading-relaxed text-secondary-foreground wrap-anywhere">
              {text}
            </p>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="prose prose-sm prose-invert max-w-none break-words prose-headings:text-foreground prose-h2:type-section prose-h3:type-subheading prose-strong:text-foreground prose-code:text-secondary-foreground prose-code:bg-muted prose-code:rounded prose-code:px-1 prose-pre:bg-muted prose-pre:text-foreground prose-td:tabular-nums prose-a:text-primary">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
