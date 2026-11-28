"use client";

import { useEffect, useState } from "react";
import { getAccountList } from "@/actions/accounts";
import { AccountList } from "@/components/accounts/account-list";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * 口座一覧ページのコンテンツコンポーネントである．
 * 取得に失敗した場合に再試行できるようにする．
 */
export function AccountsPageContent({
  initialAccounts,
}: {
  initialAccounts: Awaited<ReturnType<typeof getAccountList>> | null;
}): React.JSX.Element {
  const [accounts, setAccounts] = useState(initialAccounts);
  const [error, setError] = useState(initialAccounts === null);

  useEffect(() => {
    setAccounts(initialAccounts);
    setError(initialAccounts === null);
  }, [initialAccounts]);

  async function retry(): Promise<void> {
    setError(false);
    try {
      setAccounts(await getAccountList());
    } catch (error) {
      console.error("Failed to load the account list.", error);
      setError(true);
    }
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-16">
        <p className="text-sm text-danger">{error}</p>
        <Button variant="outline" size="sm" onClick={retry}>
          再試行する
        </Button>
      </div>
    );
  }

  if (!accounts) {
    return <AccountsPageSkeleton />;
  }

  if (accounts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <p className="text-sm text-muted-foreground">
          まだ口座が登録されていません
        </p>
        <p className="text-xs text-muted-foreground mt-2">
          設定ページから口座を追加してください
        </p>
      </div>
    );
  }

  return <AccountList accounts={accounts} />;
}

/**
 * 口座一覧ページのスケルトンローディングである．
 */
function AccountsPageSkeleton() {
  return (
    <div
      role="status"
      className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"
    >
      <span className="sr-only">読み込み中</span>
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-48 w-full" />
      ))}
    </div>
  );
}
