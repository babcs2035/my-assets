// Next.js デフォルトの英語 404 画面の代わりに，日本語の一貫した 404 画面を提供する．

import { FileQuestion } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/**
 * 404（ページが存在しない）画面である．
 * 共通の配色と文字組みを用いた表示とトップページへの導線を提供する．
 */
export default function NotFound() {
  return (
    // data-myassets-not-found は sync-status.tsx が 404 画面での
    // サーバーアクション呼び出し（POST が 404 になる）をスキップするための
    // 検知用マーカーである．
    <div
      data-myassets-not-found
      className="flex flex-col items-center justify-center gap-4 py-24"
    >
      <FileQuestion
        className="size-6 text-muted-foreground"
        aria-hidden="true"
      />
      <div className="text-center space-y-1">
        <h1 className="page-heading">お探しのページが見つかりません</h1>
        <p className="text-sm text-muted-foreground">
          URL が変更されたか，存在しないページです．
        </p>
      </div>
      <Button asChild>
        <Link href="/">トップページへ戻る</Link>
      </Button>
    </div>
  );
}
