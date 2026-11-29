import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { refreshAccountOverview } from "@/actions/account-charts";
import { getCreditCardBillings } from "@/actions/accounts";
import { AccountDetailPageContent } from "@/components/accounts/account-detail-page-content";
import { buildMonthlyBillingChart } from "@/lib/credit-card-billings";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// ページのメタデータには履歴や銘柄のデータが不要である．
const retrieveAccountMetadata = cache((id: string) =>
  prisma.mainAccount.findUnique({
    where: { id },
    select: { label: true, provider: { select: { name: true } } },
  }),
);

/**
 * 口座詳細ページメタデータを生成する．
 * 口座名が動的にタイトルに反映される．
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const account = await retrieveAccountMetadata(id);
  if (!account) {
    return { title: "口座詳細 | My Assets" };
  }
  return {
    title: `${account.label} | My Assets`,
    description: `${account.provider.name} - ${account.label} の詳細`,
  };
}

/**
 * 口座詳細ページコンポーネントである．
 * ガイドブック: タイトルにページの内容を正確に表記する．
 */
export default async function AccountDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [details, billings] = await Promise.all([
    refreshAccountOverview(id),
    getCreditCardBillings(id),
  ]);
  // クライアントで「見つかりません」と出すだけでは HTTP 200 の soft 404 になるため，
  // サーバーで 404 を返して not-found.tsx を表示する (UI-5)
  if (!details) {
    notFound();
  }

  return (
    <div className="space-y-6">
      {/* key を口座 ID にすると，/accounts/A → /accounts/B の切替で
          銘柄の選択状態などの子コンポーネントの状態が確実にリセットされる */}
      <AccountDetailPageContent
        key={details.account.id}
        initialDetails={details}
        billingChart={buildMonthlyBillingChart(billings)}
      />
    </div>
  );
}
