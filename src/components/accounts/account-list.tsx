"use client";

import { ChevronRight, GripVertical, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { reorderMainAccounts } from "@/actions/accounts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { assetTypeColor, formatCurrency, formatJSTDate } from "@/lib/utils";

type BillingSummary = {
  totalBilling: number;
  recentBillings: Array<{
    subAccountName: string;
    amount: number;
    billingDate: Date;
  }>;
};

type AccountListItem = {
  id: string;
  label: string;
  sortOrder: number;
  provider: { name: string };
  subAccounts: Array<{
    id: string;
    currentName: string;
    balance: number;
    assetType: "CASH" | "INVESTMENT" | "CRYPTO" | "POINT" | "LIABILITY";
    mainAccountId: string;
    sortOrder: number;
  }>;
  billingSummary: BillingSummary | null;
};

/**
 * 口座一覧コンポーネントである．
 * ガイドブック:
 *   - 不要な装飾を排除（グラデーションアイコン等）
 *   - 金額を最も目立つ位置に
 *   - 意味のある順列（ドラッグ並び替え維持）
 */
export function AccountList({ accounts }: { accounts: AccountListItem[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [items, setItems] = useState(accounts);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  // props が更新されたら（router.refresh() 後の残高・並び順変更など）
  // ローカルのドラッグ状態を同期する（useState(props) は初回のみ参照される）
  useEffect(() => {
    setItems(accounts);
  }, [accounts]);

  const handleDragStart = (e: React.DragEvent, index: number) => {
    e.dataTransfer.effectAllowed = "move";
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;

    const newItems = [...items];
    const [draggedItem] = newItems.splice(draggedIndex, 1);
    newItems.splice(index, 0, draggedItem);
    setItems(newItems);
    setDraggedIndex(index);
  };

  const saveAccountOrder = (orderedItems: AccountListItem[]) => {
    setItems(orderedItems);
    const orderedIds = orderedItems.map(item => item.id);
    startTransition(async () => {
      try {
        await reorderMainAccounts(orderedIds);
        toast.success("並び順を更新しました．");
        router.refresh();
      } catch {
        toast.error("並び順の更新に失敗しました．");
        setItems(accounts);
      }
    });
  };

  const handleDragEnd = () => {
    if (draggedIndex === null) return;
    setDraggedIndex(null);
    saveAccountOrder(items);
  };

  return (
    <div className="relative grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {isPending && (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-md bg-background/80 pointer-events-none">
          <div role="status" className="flex flex-col items-center gap-2">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <span className="text-sm text-muted-foreground">読み込み中...</span>
          </div>
        </div>
      )}
      {items.map((account, idx) => {
        const totalBalance = account.subAccounts.reduce(
          (sum, sa) => sum + sa.balance,
          0,
        );

        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: Drag and drop requires these handlers
          <div
            key={account.id}
            draggable
            onDragStart={e => handleDragStart(e, idx)}
            onDragOver={e => handleDragOver(e, idx)}
            onDragEnd={handleDragEnd}
            className={`group transition-opacity ${
              isPending ? "opacity-50" : ""
            } ${draggedIndex === idx ? "opacity-50 scale-[0.98]" : ""}`}
          >
            <Card className="cursor-grab active:cursor-grabbing gap-0">
              <CardHeader className="gap-0 py-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {/* ドラッグハンドル（HTML5 DnD はタッチ非対応のためモバイルでは非表示） */}
                    <GripVertical className="hidden h-4 w-4 text-muted-foreground shrink-0 md:block" />
                    <div className="min-w-0">
                      <CardTitle className="wrap-anywhere">
                        {account.label}
                      </CardTitle>
                    </div>
                  </div>
                  <Link
                    href={`/accounts/${account.id}`}
                    // タッチ端末では余白を広げて 44px にし，同じだけ負のマージンで打ち消してレイアウトを保つ
                    className="shrink-0 p-2 -m-1 pointer-coarse:p-3.5 pointer-coarse:-m-2.5"
                    aria-label={`${account.label} の詳細を見る`}
                  >
                    <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform hover:translate-x-0.5 hover:text-muted-foreground" />
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <Link href={`/accounts/${account.id}`}>
                  {/* ガイドブック: 数値を最も目立たせる */}
                  <p className="type-metric text-foreground">
                    {formatCurrency(totalBalance)}
                  </p>

                  {/* 子口座別の残高 */}
                  <div className="mt-3 space-y-1">
                    {account.subAccounts.map(sa => (
                      <div
                        key={sa.id}
                        className="flex items-baseline justify-between gap-2 text-sm"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="inline-block h-2 w-2 shrink-0 rounded-full"
                            style={{ background: assetTypeColor(sa.assetType) }}
                          />
                          <span className="text-muted-foreground wrap-anywhere">
                            {sa.currentName}
                          </span>
                        </span>
                        <span className="shrink-0 type-numeric text-secondary-foreground">
                          {formatCurrency(sa.balance)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* クレジットカード請求情報（請求日が今日以降のもののみ表示） */}
                  {account.billingSummary &&
                    account.billingSummary.recentBillings.length > 0 &&
                    (() => {
                      // JST 日付文字列で比較する（サーバーの TZ に依存しない）
                      const todayKey = formatJSTDate(new Date());
                      const futureBillings =
                        account.billingSummary.recentBillings.filter(b => {
                          const key = formatJSTDate(b.billingDate);
                          return key >= todayKey;
                        });
                      const thisMonthKey = todayKey.slice(0, 7);
                      const thisMonthBillings = futureBillings.filter(b => {
                        const key = formatJSTDate(b.billingDate);
                        return key.slice(0, 7) === thisMonthKey;
                      });
                      const thisMonthTotal = thisMonthBillings.reduce(
                        (sum, b) => sum + b.amount,
                        0,
                      );

                      return (
                        <div className="mt-3 pt-3 border-t border-border">
                          <div className="mb-1.5 text-xs font-medium text-muted-foreground">
                            クレジットカード請求
                          </div>
                          {futureBillings.map((b, i) => (
                            <div
                              key={`${b.subAccountName}-${i}`}
                              className="flex items-center justify-between text-sm"
                            >
                              {/* 名前と日付を縦に積む（横並びだと狭い幅で日付が切れる） */}
                              <div className="min-w-0 flex-1">
                                <span className="block text-muted-foreground wrap-anywhere">
                                  {b.subAccountName}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                  {formatJSTDate(b.billingDate)}
                                </span>
                              </div>
                              <span className="type-numeric text-danger text-sm shrink-0 ml-2">
                                {formatCurrency(b.amount)}
                              </span>
                            </div>
                          ))}
                          {thisMonthBillings.length > 0 && (
                            <div className="mt-1.5 pt-1.5 border-t border-border flex items-center justify-between text-sm font-medium">
                              <span className="text-secondary-foreground">
                                今月合計
                              </span>
                              <span className="type-numeric text-danger">
                                {formatCurrency(thisMonthTotal)}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                </Link>
              </CardContent>
            </Card>
          </div>
        );
      })}
    </div>
  );
}
