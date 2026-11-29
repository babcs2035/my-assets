// 読み込み中の状態をアイコンとラベルで伝える．
import { Loader2 } from "lucide-react";

/** グラフやデータの読み込みが続いていることを示す． */
export function LoadingIndicator(): React.JSX.Element {
  return (
    <span
      role="status"
      className="inline-flex items-center gap-2 text-sm text-muted-foreground"
    >
      <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
      読み込み中
    </span>
  );
}
