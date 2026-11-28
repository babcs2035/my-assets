"use server";

// 設定画面に必要な読み取りをサーバー内でまとめ，変更した項目だけを再取得する．
import { getAccounts } from "@/actions/accounts";
import { getCategories, getCategoryRules } from "@/actions/categories";
import { getProviders } from "@/actions/providers";
import { getTransferRules } from "@/actions/transactions";

export type SettingsData = {
  providers: Awaited<ReturnType<typeof getProviders>>;
  accounts: Awaited<ReturnType<typeof getAccounts>>;
  categories: Awaited<ReturnType<typeof getCategories>>;
  rules: Awaited<ReturnType<typeof getCategoryRules>>;
  transferRules: Awaited<ReturnType<typeof getTransferRules>>;
};

/** 指定された設定データだけを並列で取得する． */
export async function getSettingsData(
  sections?: ReadonlyArray<keyof SettingsData>,
): Promise<Partial<SettingsData>> {
  const readers = {
    providers: getProviders,
    accounts: getAccounts,
    categories: getCategories,
    rules: getCategoryRules,
    transferRules: getTransferRules,
  } satisfies Record<keyof SettingsData, () => Promise<unknown>>;
  const entries = await Promise.all(
    (Object.keys(readers) as Array<keyof SettingsData>)
      .filter(section => !sections || sections.includes(section))
      .map(async section => [section, await readers[section]()] as const),
  );
  return Object.fromEntries(entries);
}
