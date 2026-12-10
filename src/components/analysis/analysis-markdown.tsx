// 分析の項目をパネルにまとめ，既存の自由形式 Markdown もサーバーで描画する．
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Card, CardContent } from "@/components/ui/card";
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
      <div className="grid gap-3 @lg:grid-cols-2 @5xl:grid-cols-4">
        {items.map(({ title, text }) => (
          <section
            key={title}
            className="min-w-0 space-y-2 rounded-lg border bg-card p-4"
          >
            <h3 className="type-subheading text-foreground">{title}</h3>
            <p className="wrap-anywhere text-sm leading-relaxed text-secondary-foreground">
              {text}
            </p>
          </section>
        ))}
      </div>
    );
  }

  return (
    <Card>
      <CardContent className="prose prose-sm prose-invert max-w-none wrap-anywhere prose-headings:text-foreground prose-h2:type-section prose-h3:type-subheading prose-strong:text-foreground prose-code:text-secondary-foreground prose-code:bg-muted prose-code:rounded prose-code:px-1 prose-pre:bg-muted prose-pre:text-foreground prose-td:tabular-nums prose-a:text-primary">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
          {content}
        </ReactMarkdown>
      </CardContent>
    </Card>
  );
}
