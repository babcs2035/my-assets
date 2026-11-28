import type { Metadata } from "next";
import { Suspense } from "react";
import { getSettingsData } from "@/actions/settings";
import { PageHeader } from "@/components/page-header";
import { SettingsContent } from "@/components/settings/settings-content";
import { Skeleton } from "@/components/ui/skeleton";
import logger from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * 設定ページメタデータである．
 */
export const metadata: Metadata = {
  title: "設定 | My Assets",
  description: "カテゴリーと自動分類ルールを管理する",
};

/**
 * 設定ページコンポーネントである．
 * ガイドブック: タイトルにページの内容を正確に表記する．
 */
export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="設定" />

      <Suspense
        fallback={
          <div role="status" className="space-y-4">
            <span className="sr-only">読み込み中</span>
            <Skeleton className="h-[300px] w-full" />
            <Skeleton className="h-[300px] w-full" />
          </div>
        }
      >
        <SettingsData />
      </Suspense>
    </div>
  );
}

/** 設定の初回データをページの応答に含める． */
async function SettingsData(): Promise<React.JSX.Element> {
  const data = await getSettingsData().catch((error: unknown) => {
    logger.error({ err: error }, "Failed to load settings.");
    return null;
  });
  return <SettingsContent initialData={data} />;
}
