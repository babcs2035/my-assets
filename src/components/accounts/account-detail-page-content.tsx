"use client";

import { ArrowLeft, Coins, CreditCard, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { refreshAccountOverview } from "@/actions/account-charts";
import type { getCreditCardBillings } from "@/actions/accounts";
import { AccountSubAccountManager } from "@/components/account-sub-account-manager";
import { AccountBalanceChart } from "@/components/accounts/account-balance-chart";
import { CreditCardBillingSection } from "@/components/accounts/credit-card-billing-section";
import { HoldingTable } from "@/components/accounts/holding-table";
import { HoldingTrendChart } from "@/components/accounts/holding-trend-chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatJSTDate } from "@/lib/utils";

/**
 * 口座詳細ページのコンテンツコンポーネントである．
 * サーバーで取得した口座データを受け取り，チャートやサブアカウントマネージャーに渡す．
 */
export function AccountDetailPageContent({
  initialDetails,
  billings,
}: {
  initialDetails: NonNullable<
    Awaited<ReturnType<typeof refreshAccountOverview>>
  >;
  billings: Awaited<ReturnType<typeof getCreditCardBillings>>;
}): React.JSX.Element {
  const [details, setDetails] = useState(initialDetails);
  const { account, initialBalance, initialHolding } = details;
  const requestId = useRef(0);

  useEffect(() => setDetails(initialDetails), [initialDetails]);

  const refreshAccount = useCallback(async () => {
    const request = ++requestId.current;
    try {
      const latest = await refreshAccountOverview(initialDetails.account.id);
      if (latest && requestId.current === request) setDetails(latest);
    } catch (error) {
      console.error("Failed to refresh the account.", error);
      toast.error(
        "最新の口座データを取得できませんでした．再読み込みしてください．",
      );
    }
  }, [initialDetails.account.id]);

  const allHoldings = account.holdings;
  const allCryptos = account.cryptos;
  const points = account.points;

  return (
    <div className="space-y-6">
      {/* ヘッダー */}
      <div className="flex items-center gap-3 border-b pb-4 sm:pb-5">
        {/* Link の中に button を入れると，フォーカスが 2 回止まり，リンクとボタンが入れ子になる (ACC-10) */}
        <Button asChild variant="ghost" size="icon" className="h-9 w-9">
          <Link href="/accounts" aria-label="口座一覧に戻る">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="page-heading">{account.label}</h1>
        </div>
      </div>

      {/* チャートパネル */}
      <div className="w-full">
        <AccountBalanceChart
          accountId={account.id}
          series={account.series}
          initialData={initialBalance}
          defaultAssetType={account.defaultAssetType}
        />
      </div>

      {/* クレジットカード請求予定 */}
      {billings.length > 0 && <CreditCardBillingSection billings={billings} />}

      {/* 子口座一覧 */}
      <div className="space-y-4">
        <h2 className="type-section">子口座一覧</h2>
        <AccountSubAccountManager
          subAccounts={account.subAccounts}
          onSubAccountsChanged={refreshAccount}
        />
      </div>

      {/* 投資信託銘柄推移 */}
      {initialHolding && (
        <HoldingTrendChart
          accountId={account.id}
          holdings={account.holdingChoices}
          initialData={initialHolding}
        />
      )}

      {/* 投資信託テーブル */}
      {allHoldings.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-information" />
              投資信託・証券（合算）
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <HoldingTable holdings={allHoldings} showDetails />
            </div>
          </CardContent>
        </Card>
      )}

      {/* 暗号資産 */}
      {allCryptos.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2">
              <Coins className="h-4 w-4 text-warning" />
              暗号資産（合算）
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {allCryptos.map(c => (
                <div
                  key={c.id}
                  className="rounded-lg border border-border bg-muted/30 p-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="min-w-0 pr-2">
                      <p className="type-subheading truncate">{c.symbol}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {c.name}
                      </p>
                    </div>
                    {/* dayBeforeRatio が 0 のときも正しく表示するため null 判定を使う
                        （falsy 判定だと 0% が「N/A」+ 赤字バッジになる） */}
                    <Badge
                      variant={
                        c.dayBeforeRatio == null
                          ? "secondary"
                          : c.dayBeforeRatio >= 0
                            ? "outline"
                            : "destructive"
                      }
                      className={`shrink-0 ${
                        c.dayBeforeRatio != null && c.dayBeforeRatio >= 0
                          ? "border-success/50 text-success"
                          : ""
                      }`}
                    >
                      {c.dayBeforeRatio != null
                        ? `${c.dayBeforeRatio >= 0 ? "+" : ""}${c.dayBeforeRatio.toLocaleString("ja-JP")}%`
                        : "N/A"}
                    </Badge>
                  </div>
                  <div className="mt-2.5 space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">数量</span>
                      <span className="tabular-nums text-secondary-foreground">
                        {/* 暗号資産の数量は小数点多目が必要なため桁数を拡大する */}
                        {c.quantity.toLocaleString("ja-JP", {
                          maximumFractionDigits: 8,
                        })}{" "}
                        {c.symbol}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">レート</span>
                      <span className="tabular-nums text-secondary-foreground">
                        {formatCurrency(c.price)}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm font-medium">
                      <span className="text-muted-foreground">評価額</span>
                      <span className="tabular-nums text-foreground">
                        {formatCurrency(c.valuation)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* ポイント詳細 */}
      {points.length > 0 && (
        <div className="space-y-3">
          <h2 className="type-section flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-success" />
            ポイント詳細
          </h2>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {points.map(sa => (
              <Card key={sa.id}>
                <CardHeader className="pb-2">
                  {/* 「ポイント詳細」（h2）の下に並ぶカードなので h3 にする */}
                  <CardTitle
                    asChild
                    className="text-sm tracking-tight text-foreground"
                  >
                    <h3>{sa.currentName}</h3>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">ポイント数</span>
                      <span className="tabular-nums text-foreground font-medium">
                        {sa.pointDetail?.points.toLocaleString("ja-JP")}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">換算レート</span>
                      <span className="tabular-nums text-muted-foreground">
                        ×{sa.pointDetail?.rate}
                      </span>
                    </div>
                    {sa.pointDetail?.expirationDate && (
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">有効期限</span>
                        <span className="text-secondary-foreground">
                          {formatJSTDate(sa.pointDetail?.expirationDate)}
                        </span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
