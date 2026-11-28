"use client";

import type { AssetType, SubAccount } from "@prisma/client";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  reorderSubAccounts,
  updateSubAccountAssetType,
  updateSubAccountHidden,
} from "@/actions/accounts";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { assetTypeColor, formatCurrency } from "@/lib/utils";

/**
 * 子口座の管理画面で使用する項目である．
 */
type ManagedSubAccount = Pick<
  SubAccount,
  "id" | "currentName" | "balance" | "assetType" | "isHidden"
>;

/**
 * 金融機関配下の子口座を管理するためのコンポーネントである．
 * 各子口座の資産区分の変更や，現在の残高の確認を行うことができる．
 */
export function AccountSubAccountManager({
  subAccounts,
  onSubAccountsChanged,
}: {
  subAccounts: ManagedSubAccount[];
  /** 変更後に詳細ページのグラフと合計へ反映するため，口座データを取り直すコールバック */
  onSubAccountsChanged: () => Promise<void>;
}) {
  const [isPending, startTransition] = useTransition();
  const saving = useRef(false);
  const [items, setItems] = useState(subAccounts);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  // props が更新されたら（onSubAccountsChanged で取り直した残高・区分など）
  // ローカル状態を同期する（useState(props) は初回のみ参照される）
  useEffect(() => {
    setItems(subAccounts);
  }, [subAccounts]);

  /** 保存と口座詳細の再取得を直列化し，保存に失敗したら変更前の表示に戻す． */
  function saveChange({
    save,
    nextItems,
    previousItems = items,
    success,
    failure,
  }: {
    save: () => Promise<unknown>;
    nextItems: ManagedSubAccount[];
    previousItems?: ManagedSubAccount[];
    success: string;
    failure: string;
  }): void {
    if (saving.current) return;
    saving.current = true;
    setItems(nextItems);
    startTransition(async () => {
      try {
        await save();
        toast.success(success);
        await onSubAccountsChanged();
      } catch (error) {
        console.error("Failed to save a subaccount change.", error);
        setItems(previousItems);
        toast.error(failure);
      } finally {
        saving.current = false;
      }
    });
  }

  /** 資産区分を保存し，グラフと子口座一覧へ反映する． */
  const handleAssetTypeChange = (
    subAccountId: string,
    newType: AssetType,
  ): void => {
    saveChange({
      save: () => updateSubAccountAssetType(subAccountId, newType),
      nextItems: items.map(item =>
        item.id === subAccountId ? { ...item, assetType: newType } : item,
      ),
      success: "資産区分を更新しました．",
      failure: "資産区分の更新に失敗しました．",
    });
  };

  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (saving.current || draggedIndex === null || draggedIndex === index)
      return;

    const newItems = [...items];
    const [draggedItem] = newItems.splice(draggedIndex, 1);
    newItems.splice(index, 0, draggedItem);
    setItems(newItems);
    setDraggedIndex(index);
  };

  /** ドラッグまたは上下ボタンで決めた並び順を保存する． */
  const saveSubAccountOrder = (orderedItems: ManagedSubAccount[]): void => {
    saveChange({
      save: () => reorderSubAccounts(orderedItems.map(item => item.id)),
      nextItems: orderedItems,
      previousItems: subAccounts,
      success: "並び順を更新しました．",
      failure: "並び順の更新に失敗しました．",
    });
  };

  const handleDragEnd = () => {
    if (draggedIndex === null) return;
    setDraggedIndex(null);
    saveSubAccountOrder(items);
  };

  // HTML5 DnD はタッチでもキーボードでも動かないため，ボタンでも 1 つずつ動かせるようにする (ACC-11)
  const moveSubAccount = (index: number, offset: -1 | 1) => {
    const target = index + offset;
    if (target < 0 || target >= items.length) return;
    const newItems = [...items];
    [newItems[index], newItems[target]] = [newItems[target], newItems[index]];
    saveSubAccountOrder(newItems);
  };

  /** 表示対象の変更を保存し，グラフの選択肢と合計を更新する． */
  const handleHiddenChange = (
    subAccountId: string,
    isHidden: boolean,
  ): void => {
    saveChange({
      save: () => updateSubAccountHidden(subAccountId, isHidden),
      nextItems: items.map(item =>
        item.id === subAccountId ? { ...item, isHidden } : item,
      ),
      success: isHidden
        ? "子口座を非表示にしました．"
        : "子口座を表示にしました．",
      failure: "表示設定の更新に失敗しました．",
    });
  };

  if (items.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
        子口座が登録されていません
      </p>
    );
  }

  return (
    <div className="space-y-2" aria-busy={isPending}>
      {/* 子口座リスト */}
      {items.map((sa, index) => (
        // biome-ignore lint/a11y/noStaticElementInteractions: Drag and drop requires these handlers
        <div
          key={sa.id}
          draggable={!isPending}
          onDragStart={() => handleDragStart(index)}
          onDragOver={e => handleDragOver(e, index)}
          onDragEnd={handleDragEnd}
          className={`flex flex-wrap items-center gap-3 rounded-lg border border-border px-4 py-3 cursor-grab active:cursor-grabbing transition-opacity ${
            isPending ? "opacity-50" : ""
          } ${draggedIndex === index ? "opacity-50 scale-[0.98]" : ""}`}
          style={{
            borderLeft: `3px solid ${assetTypeColor(sa.assetType)}`,
          }}
        >
          {/* ドラッグハンドル（HTML5 DnD はタッチ非対応のためモバイルでは非表示） */}
          <GripVertical className="hidden h-4 w-4 text-muted-foreground shrink-0 md:block" />

          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground wrap-anywhere">
              {sa.currentName}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {formatCurrency(sa.balance)}
            </p>
          </div>

          {/* モバイルではコントロールを 2 行目に折り返す（口座名の表示幅確保） */}
          <div className="flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1 sm:w-auto sm:justify-end">
            <div className="flex items-center">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => moveSubAccount(index, -1)}
                disabled={isPending || index === 0}
                aria-label={`${sa.currentName} を上へ移動`}
              >
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => moveSubAccount(index, 1)}
                disabled={isPending || index === items.length - 1}
                aria-label={`${sa.currentName} を下へ移動`}
              >
                <ArrowDown className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">非表示</span>
              <Switch
                checked={sa.isHidden}
                disabled={isPending}
                aria-label={`${sa.currentName} を非表示にする`}
                onCheckedChange={checked => handleHiddenChange(sa.id, checked)}
              />
            </div>

            {/* 区分変更用のセレクトボックス */}
            <Select
              value={sa.assetType}
              disabled={isPending}
              onValueChange={(val: string) =>
                handleAssetTypeChange(sa.id, val as AssetType)
              }
            >
              <SelectTrigger
                className="ml-auto w-40 shrink-0 gap-1 px-2"
                size="sm"
                aria-label={`${sa.currentName}の資産区分`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="CASH">預金・現金</SelectItem>
                <SelectItem value="INVESTMENT">投資信託・証券</SelectItem>
                <SelectItem value="CRYPTO">暗号資産</SelectItem>
                <SelectItem value="POINT">ポイント</SelectItem>
                <SelectItem value="LIABILITY">負債</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      ))}
    </div>
  );
}
