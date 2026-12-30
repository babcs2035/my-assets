// ルート全体でクライアントエラーを捕捉し，Next.js デフォルトの英語エラー画面の代わりに
// 日本語の一貫したエラー表示と再試行手段を提供するエラーバウンダリである．
"use client";

import { AlertTriangle } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/**
 * クライアントサイドのエラーを表示するエラーバウンダリコンポーネントである．
 * error 詳細はログにのみ残し，画面上には再試行手段だけを表示する
 * （内部状態をユーザーに推測させないための共通表現）。
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // @/lib/logger は pino-pretty の worker を使うサーバー用なので import しない．
  // Next.js 16.5 では，prerender の際にその transport を解決できず build が失敗する．
  // ブラウザの pino も console.error に出すだけなので，ブラウザでの出力は同じである
  useEffect(() => {
    console.error(
      { err: error },
      "🚨 Client-side error captured by error boundary",
    );
  }, [error]);

  return (
    <div className="flex flex-col items-center justify-center gap-4 py-24">
      <AlertTriangle className="size-6 text-danger" aria-hidden="true" />
      <div className="text-center space-y-1">
        <h1 className="page-heading">表示中に問題が発生しました</h1>
        <p className="text-sm text-muted-foreground">
          ページを再読み込みしても解決しない場合は，時間を空けてから再度お試しください．
        </p>
      </div>
      <Button type="button" onClick={() => reset()}>
        再試行する
      </Button>
    </div>
  );
}
