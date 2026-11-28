"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { getSettingsData, type SettingsData } from "@/actions/settings";
import { AccountSection } from "@/components/settings/account-section";
import { CategoryRuleSection } from "@/components/settings/category-rule-section";
import { CategorySection } from "@/components/settings/category-section";
import { ProviderSection } from "@/components/settings/provider-section";
import { TransferRuleSection } from "@/components/settings/transfer-rule-section";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

/** 設定を表示し，編集の影響を受けたデータを更新する． */
export function SettingsContent({
  initialData,
}: {
  initialData: Partial<SettingsData> | null;
}): React.JSX.Element {
  const [data, setData] = useState(initialData);
  const [loadFailed, setLoadFailed] = useState(initialData === null);
  const [isLoading, startTransition] = useTransition();
  const requestIds = useRef(new Map<keyof SettingsData, number>());
  const nextRequestId = useRef(0);

  useEffect(() => {
    setData(initialData);
    setLoadFailed(initialData === null);
  }, [initialData]);
  const fields = [
    "providers",
    "accounts",
    "categories",
    "rules",
    "transferRules",
  ] as const;

  /** セクションごとに最新の応答だけを反映する． */
  function fetchData(
    sections: ReadonlyArray<keyof SettingsData> = fields,
  ): void {
    const requestId = ++nextRequestId.current;
    for (const section of sections) requestIds.current.set(section, requestId);
    startTransition(async () => {
      try {
        const fresh = await getSettingsData(sections);
        const accepted = Object.fromEntries(
          sections
            .filter(section => requestIds.current.get(section) === requestId)
            .map(section => [section, fresh[section]]),
        );
        setData(previous => ({ ...previous, ...accepted }));
        setLoadFailed(false);
      } catch (error) {
        console.error("Failed to load settings.", error);
        setLoadFailed(true);
        toast.error("設定データのフェッチに失敗しました．");
      }
    });
  }

  if (!data) {
    if (loadFailed && !isLoading) {
      return (
        <div className="flex flex-col items-center justify-center gap-3 py-16">
          <p className="text-sm text-danger">
            設定データを取得できませんでした．
          </p>
          <Button variant="outline" size="sm" onClick={() => fetchData()}>
            再試行する
          </Button>
        </div>
      );
    }
    return <SettingsSkeleton />;
  }

  return (
    <div className="space-y-8">
      <div className="grid gap-8">
        <ProviderSection
          providers={data.providers ?? []}
          isLoading={isLoading}
          onChanged={() =>
            fetchData(["providers", "accounts", "transferRules"])
          }
        />

        <AccountSection
          accounts={data.accounts ?? []}
          providers={data.providers ?? []}
          onChanged={() =>
            fetchData(["providers", "accounts", "transferRules"])
          }
        />

        <CategorySection
          categories={data.categories ?? []}
          onChanged={() => fetchData(["categories", "rules"])}
        />

        <CategoryRuleSection
          categories={data.categories ?? []}
          rules={data.rules ?? []}
          onChanged={() => fetchData(["rules"])}
        />

        <TransferRuleSection
          accounts={data.accounts ?? []}
          transferRules={data.transferRules ?? []}
          onChanged={() => fetchData(["transferRules"])}
        />
      </div>
    </div>
  );
}

/**
 * 設定ページのスケルトンローディングである．
 * 初回の取得が終わるまで，5 つのセクションの代わりに表示する．
 */
function SettingsSkeleton() {
  return (
    <div role="status" className="grid gap-8">
      <span className="sr-only">読み込み中</span>
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton key={i} className="h-[300px] w-full" />
      ))}
    </div>
  );
}
