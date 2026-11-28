import type { Metadata } from "next";
import { Suspense } from "react";
import { getAccountList } from "@/actions/accounts";
import { AccountsPageContent } from "@/components/accounts/accounts-page-content";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import logger from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * 口座管理ページメタデータである．
 */
export const metadata: Metadata = {
  title: "口座管理 | My Assets",
  description: "金融機関と口座の一覧を管理するページ",
};

/**
 * 口座管理ページコンポーネントである．
 * ガイドブック: タイトルにページの内容を正確に表記する．
 */
export default function AccountsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="口座管理" />

      <Suspense fallback={<AccountsPageSkeleton />}>
        <AccountsData />
      </Suspense>
    </div>
  );
}

/**
 * 口座管理ページのスケルトンローディングである．
 */
function AccountsPageSkeleton() {
  return (
    <div
      role="status"
      className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"
    >
      <span className="sr-only">読み込み中</span>
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-48 w-full" />
      ))}
    </div>
  );
}

/** 初回の口座一覧をページ応答に含める． */
async function AccountsData(): Promise<React.JSX.Element> {
  const accounts = await getAccountList().catch((error: unknown) => {
    logger.error({ err: error }, "Failed to load the account list.");
    return null;
  });
  return <AccountsPageContent initialAccounts={accounts} />;
}
