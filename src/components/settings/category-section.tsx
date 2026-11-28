"use client";

import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Download,
  Edit2,
  GripVertical,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import {
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import {
  createMainCategory,
  createSubCategory,
  deleteMainCategory,
  deleteSubCategory,
  exportCategories,
  type getCategories,
  importCategories,
  reorderMainCategories,
  reorderSubCategories,
  updateMainCategory,
  updateSubCategory,
} from "@/actions/categories";
import { CategoryTypeIcon } from "@/components/settings/category-type-icon";
import { DeleteConfirmDialog } from "@/components/settings/delete-confirm-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatJSTDate } from "@/lib/utils";

type Category = Awaited<ReturnType<typeof getCategories>>[number];

/**
 * メイン・サブカテゴリーの追加・名前の変更・削除・並べ替えと，エクスポート・インポートを行う設定画面のセクションである．
 * 一覧の取得は親の SettingsContent がまとめて行うため，変更後は onChanged で再取得を依頼する．
 */
export function CategorySection({
  categories,
  onChanged,
}: {
  categories: Category[];
  onChanged: () => void;
}) {
  // ドラッグ中に並べ替えた順序はドロップで保存するまでこの state に持つ．
  // 親が再取得して categories が変わったら描画中に作り直す
  // （useEffect で作り直すと，古い順序のまま 1 回余分に描画される）
  const [prevCategories, setPrevCategories] = useState(categories);
  const [expenseCategoryItems, setExpenseCategoryItems] = useState(() =>
    categories.filter(cat => cat.type === "EXPENSE"),
  );
  const [incomeCategoryItems, setIncomeCategoryItems] = useState(() =>
    categories.filter(cat => cat.type === "INCOME"),
  );
  if (categories !== prevCategories) {
    setPrevCategories(categories);
    setExpenseCategoryItems(categories.filter(cat => cat.type === "EXPENSE"));
    setIncomeCategoryItems(categories.filter(cat => cat.type === "INCOME"));
  }
  const [isReordering, startTransition] = useTransition();

  // Category Form State
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryType, setNewCategoryType] = useState<string>("EXPENSE");
  // 追加中のフラグ（ダブルクリックによる二重作成を防ぐ）
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [isAddingSubCategory, setIsAddingSubCategory] = useState(false);
  const [selectedMainCategory, setSelectedMainCategory] = useState<
    string | null
  >(null);
  const [newSubCategoryName, setNewSubCategoryName] = useState("");
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    new Set(),
  );
  const [draggedMainIndex, setDraggedMainIndex] = useState<number | null>(null);
  const [draggedMainType, setDraggedMainType] = useState<
    "INCOME" | "EXPENSE" | null
  >(null);
  const [draggedSubContext, setDraggedSubContext] = useState<{
    mainCategoryId: string;
    index: number;
  } | null>(null);

  // ドラッグ中のハンドラが stale な state を参照しないよう、
  // 常に最新の state 値を参照するための ref である．
  const expenseCategoryItemsRef = useRef<Category[]>([]);
  const incomeCategoryItemsRef = useRef<Category[]>([]);

  // Category Edit State
  const [editingMainCategory, setEditingMainCategory] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [editingSubCategory, setEditingSubCategory] = useState<{
    id: string;
    name: string;
  } | null>(null);

  // Category Import State
  const [isImporting, setIsImporting] = useState(false);
  // インポート対象ファイル（確認ダイアログで承認されるまで保持する．
  // インポートは既存カテゴリー・ルールの全削除という破壊的操作のため）
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null);

  // state 変更時に ref を最新に保つ（ドラッグハンドラが常に最新データを参照するため）
  useEffect(() => {
    expenseCategoryItemsRef.current = expenseCategoryItems;
  }, [expenseCategoryItems]);
  useEffect(() => {
    incomeCategoryItemsRef.current = incomeCategoryItems;
  }, [incomeCategoryItems]);

  // --- ハンドラ関数群 ---

  const handleAddMainCategory = async () => {
    // trim しないと空白のみが zod min(1) を通過し，空白名のカテゴリーが作成される
    const name = newCategoryName.trim();
    if (!name || isAddingCategory) return;
    // 本番の Server Action は throw したエラーの本文を返さず，一意制約の失敗も「失敗しました」としか
    // 出せない．一覧は手元にあるので，送る前に重複を確かめて理由を示す (SET-11)
    if (categories.some(c => c.type === newCategoryType && c.name === name)) {
      toast.error(`「${name}」はすでにあります．`);
      return;
    }
    setIsAddingCategory(true);
    try {
      await createMainCategory({
        name,
        type: newCategoryType as "INCOME" | "EXPENSE",
      });
      toast.success("カテゴリーを追加しました．");
      setNewCategoryName("");
      onChanged();
    } catch {
      toast.error("カテゴリーの追加に失敗しました．");
    } finally {
      setIsAddingCategory(false);
    }
  };

  const handleDeleteMainCategory = async (id: string) => {
    try {
      await deleteMainCategory(id);
      toast.success("カテゴリーを削除しました．");
      onChanged();
    } catch {
      toast.error("カテゴリーの削除に失敗しました．");
    }
  };

  // Enter の連打や Enter とボタンの両方で，同じ名前変更が二重に送られないようにする (SET-7)．
  // state は再描画まで古い値のままなので，同じ tick に届く keydown を止められない．
  // 判定は同期的に書き換わる ref で行い，state はボタンの disabled 表示にだけ使う
  const isRenamingRef = useRef(false);
  const [isRenaming, setIsRenaming] = useState(false);

  const handleUpdateMainCategory = async (id: string, name: string) => {
    if (isRenamingRef.current) return;
    // trim して空の場合は更新しない（zod min(1) は空白のみを通過させるため）
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("カテゴリー名は空にできません．");
      return;
    }
    // 一意制約は種類ごとなので，同じ種類の別のカテゴリーとだけ比べる (SET-11)
    const targetType = categories.find(c => c.id === id)?.type;
    if (
      categories.some(
        c => c.id !== id && c.type === targetType && c.name === trimmed,
      )
    ) {
      toast.error(`「${trimmed}」はすでにあります．`);
      return;
    }
    isRenamingRef.current = true;
    setIsRenaming(true);
    try {
      await updateMainCategory(id, { name: trimmed });
      toast.success("カテゴリー名を更新しました．");
      setEditingMainCategory(null);
      onChanged();
    } catch {
      // server action の ZodError の message は issues の JSON 文字列になるため，
      // ユーザーには共通の表現で通知する（内部状態を推測させない）
      toast.error("カテゴリー名の更新に失敗しました．");
    } finally {
      isRenamingRef.current = false;
      setIsRenaming(false);
    }
  };

  const handleDeleteSubCategory = async (id: string) => {
    try {
      await deleteSubCategory(id);
      toast.success("サブカテゴリーを削除しました．");
      onChanged();
    } catch {
      toast.error("サブカテゴリーの削除に失敗しました．");
    }
  };

  const handleUpdateSubCategory = async (id: string, name: string) => {
    if (isRenamingRef.current) return;
    // trim して空の場合は更新しない（zod min(1) は空白のみを通過させるため）
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("サブカテゴリー名は空にできません．");
      return;
    }
    // 一意制約は親カテゴリーごとなので，同じ親の別のサブカテゴリーとだけ比べる (SET-11)
    const parent = categories.find(c =>
      c.subCategories.some(sc => sc.id === id),
    );
    if (parent?.subCategories.some(sc => sc.id !== id && sc.name === trimmed)) {
      toast.error(`「${trimmed}」はこの親カテゴリーにすでにあります．`);
      return;
    }
    isRenamingRef.current = true;
    setIsRenaming(true);
    try {
      await updateSubCategory(id, { name: trimmed });
      toast.success("サブカテゴリー名を更新しました．");
      setEditingSubCategory(null);
      onChanged();
    } catch {
      // server action の ZodError の message は issues の JSON 文字列になるため，
      // ユーザーには共通の表現で通知する（内部状態を推測させない）
      toast.error("サブカテゴリー名の更新に失敗しました．");
    } finally {
      isRenamingRef.current = false;
      setIsRenaming(false);
    }
  };

  const handleExportCategories = async () => {
    try {
      const data = await exportCategories();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      // ファイル名の日付は JST 基準にする（toISOString は UTC ため
      // JST 深夜帯に前日付になる）
      a.download = `categories-export-${formatJSTDate(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("エクスポートしました．");
    } catch {
      toast.error("エクスポートに失敗しました．");
    }
  };

  const handleImportCategories = async (file: File) => {
    setPendingImportFile(null);
    setIsImporting(true);
    try {
      const text = await file.text();
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        // SyntaxError の原文はユーザーにとって意味がないため，
        // 共通の表現にまとめる
        toast.error(
          "ファイルが不正な形式です．JSON ファイルを選択してください．",
        );
        return;
      }
      await importCategories(data);
      toast.success("インポートしました．");
      onChanged();
    } catch {
      // server action の ZodError の message は issues の JSON 文字列になるため，
      // ユーザーには共通の表現で通知する（内部状態を推測させない）
      toast.error(
        "インポートに失敗しました．ファイルの内容を確認してください．",
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleAddSubCategory = async () => {
    // trim しないと空白のみが zod min(1) を通過し，空白名のカテゴリーが作成される
    const name = newSubCategoryName.trim();
    // 応答までボタンが押せたままだと，連打で同じサブカテゴリーを二重に作ろうとして一意制約で失敗する (SET-10)
    if (!selectedMainCategory || !name || isAddingSubCategory) return;
    // 送る前に重複を確かめて理由を示す (SET-11)
    if (
      categories
        .find(c => c.id === selectedMainCategory)
        ?.subCategories.some(sc => sc.name === name)
    ) {
      toast.error(`「${name}」はこの親カテゴリーにすでにあります．`);
      return;
    }
    setIsAddingSubCategory(true);
    try {
      await createSubCategory({
        mainCategoryId: selectedMainCategory,
        name,
      });
      toast.success("サブカテゴリーを追加しました．");
      setNewSubCategoryName("");
      setExpandedCategories(prev => new Set(prev).add(selectedMainCategory));
      onChanged();
    } catch {
      toast.error("サブカテゴリーの追加に失敗しました．");
    } finally {
      setIsAddingSubCategory(false);
    }
  };

  const toggleCategory = (id: string) => {
    const newExpanded = new Set(expandedCategories);
    if (newExpanded.has(id)) {
      newExpanded.delete(id);
    } else {
      newExpanded.add(id);
    }
    setExpandedCategories(newExpanded);
  };

  const handleMainDragStart = (
    e: React.DragEvent,
    type: "INCOME" | "EXPENSE",
    index: number,
  ) => {
    e.dataTransfer.effectAllowed = "move";
    setDraggedMainType(type);
    setDraggedMainIndex(index);
  };

  const handleMainDragOver = (
    e: React.DragEvent,
    type: "INCOME" | "EXPENSE",
    index: number,
  ) => {
    e.preventDefault();
    if (
      draggedMainType !== type ||
      draggedMainIndex === null ||
      draggedMainIndex === index
    ) {
      return;
    }

    const source =
      type === "EXPENSE" ? [...expenseCategoryItems] : [...incomeCategoryItems];
    const [dragged] = source.splice(draggedMainIndex, 1);
    source.splice(index, 0, dragged);

    if (type === "EXPENSE") {
      setExpenseCategoryItems(source);
    } else {
      setIncomeCategoryItems(source);
    }
    setDraggedMainIndex(index);
  };

  const saveMainCategoryOrder = (
    type: "INCOME" | "EXPENSE",
    orderedItems: Category[],
  ) => {
    if (type === "EXPENSE") {
      setExpenseCategoryItems(orderedItems);
    } else {
      setIncomeCategoryItems(orderedItems);
    }
    const orderedIds = orderedItems.map(item => item.id);
    startTransition(async () => {
      try {
        await reorderMainCategories(type, orderedIds);
        toast.success("並び順を更新しました．");
      } catch {
        toast.error("カテゴリーの並べ替えに失敗しました．");
      } finally {
        // 成功時は保存結果を，失敗時は DB に残っている元の順序を画面に反映する
        onChanged();
      }
    });
  };

  const handleMainDragEnd = () => {
    if (draggedMainType === null || draggedMainIndex === null) return;

    const currentType = draggedMainType;
    const targetItems =
      currentType === "EXPENSE" ? expenseCategoryItems : incomeCategoryItems;

    setDraggedMainType(null);
    setDraggedMainIndex(null);
    saveMainCategoryOrder(currentType, targetItems);
  };

  // HTML5 DnD はタッチでもキーボードでも動かないため，ボタンでも 1 つずつ動かせるようにする (SET-8)
  const moveMainCategory = (
    type: "INCOME" | "EXPENSE",
    index: number,
    offset: -1 | 1,
  ) => {
    const items = [
      ...(type === "EXPENSE" ? expenseCategoryItems : incomeCategoryItems),
    ];
    const target = index + offset;
    if (target < 0 || target >= items.length) return;
    [items[index], items[target]] = [items[target], items[index]];
    saveMainCategoryOrder(type, items);
  };

  const handleSubDragStart = (
    e: React.DragEvent,
    mainCategoryId: string,
    index: number,
  ) => {
    e.dataTransfer.effectAllowed = "move";
    setDraggedSubContext({ mainCategoryId, index });
  };

  const handleSubDragOver = (
    e: React.DragEvent,
    parentType: "INCOME" | "EXPENSE",
    mainCategoryId: string,
    index: number,
  ) => {
    e.preventDefault();
    if (
      !draggedSubContext ||
      draggedSubContext.mainCategoryId !== mainCategoryId ||
      draggedSubContext.index === index
    ) {
      return;
    }

    const items =
      parentType === "EXPENSE"
        ? [...expenseCategoryItemsRef.current]
        : [...incomeCategoryItemsRef.current];
    const parentIndex = items.findIndex(item => item.id === mainCategoryId);
    if (parentIndex < 0) return;

    const subItems = [...items[parentIndex].subCategories];
    const [dragged] = subItems.splice(draggedSubContext.index, 1);
    subItems.splice(index, 0, dragged);
    items[parentIndex] = { ...items[parentIndex], subCategories: subItems };

    if (parentType === "EXPENSE") {
      setExpenseCategoryItems(items);
    } else {
      setIncomeCategoryItems(items);
    }
    setDraggedSubContext({ mainCategoryId, index });
  };

  const saveSubCategoryOrder = (
    parentType: "INCOME" | "EXPENSE",
    mainCategoryId: string,
    orderedSubItems: Category["subCategories"],
  ) => {
    const items =
      parentType === "EXPENSE" ? expenseCategoryItems : incomeCategoryItems;
    const updatedItems = items.map(item =>
      item.id === mainCategoryId
        ? { ...item, subCategories: orderedSubItems }
        : item,
    );
    if (parentType === "EXPENSE") {
      setExpenseCategoryItems(updatedItems);
    } else {
      setIncomeCategoryItems(updatedItems);
    }
    const orderedIds = orderedSubItems.map(sc => sc.id);
    startTransition(async () => {
      try {
        await reorderSubCategories(mainCategoryId, orderedIds);
        toast.success("並び順を更新しました．");
      } catch {
        toast.error("サブカテゴリーの並べ替えに失敗しました．");
      } finally {
        // 成功時は保存結果を，失敗時は DB に残っている元の順序を画面に反映する
        onChanged();
      }
    });
  };

  const handleSubDragEnd = (parentType: "INCOME" | "EXPENSE") => {
    if (!draggedSubContext) return;
    const { mainCategoryId } = draggedSubContext;

    const items =
      parentType === "EXPENSE" ? expenseCategoryItems : incomeCategoryItems;
    const parent = items.find(item => item.id === mainCategoryId);

    setDraggedSubContext(null);
    if (!parent || parent.subCategories.length === 0) return;
    saveSubCategoryOrder(parentType, mainCategoryId, parent.subCategories);
  };

  const moveSubCategory = (
    parentType: "INCOME" | "EXPENSE",
    parent: Category,
    index: number,
    offset: -1 | 1,
  ) => {
    const subItems = [...parent.subCategories];
    const target = index + offset;
    if (target < 0 || target >= subItems.length) return;
    [subItems[index], subItems[target]] = [subItems[target], subItems[index]];
    saveSubCategoryOrder(parentType, parent.id, subItems);
  };

  // --- カテゴリーを収入・支出に分類する ---
  const expenseCategories = expenseCategoryItems;
  const incomeCategories = incomeCategoryItems;

  /**
   * カテゴリー一覧のレンダリングヘルパー
   */
  const renderCategoryList = (cats: Category[], type: "INCOME" | "EXPENSE") => (
    <div className="space-y-1">
      {cats.map((mc, index) => (
        <Collapsible
          key={mc.id}
          open={expandedCategories.has(mc.id)}
          onOpenChange={() => toggleCategory(mc.id)}
          className="w-full"
        >
          {/* biome-ignore lint/a11y/noStaticElementInteractions: Drag and drop requires these handlers */}
          <div
            draggable
            onDragStart={e => handleMainDragStart(e, type, index)}
            onDragOver={e => handleMainDragOver(e, type, index)}
            onDragEnd={handleMainDragEnd}
            className={`flex w-full items-center justify-between rounded-md px-2 py-2 hover:bg-muted/50 cursor-grab active:cursor-grabbing transition-opacity ${
              draggedMainType === type && draggedMainIndex === index
                ? "opacity-50 scale-[0.98]"
                : ""
            }`}
          >
            <div className="flex flex-1 items-center gap-2 min-w-0 mr-2">
              {/* ドラッグハンドル（HTML5 DnD はタッチ非対応のためモバイルでは非表示） */}
              <GripVertical className="hidden h-4 w-4 shrink-0 text-muted-foreground md:block" />
              <CollapsibleTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-auto p-0 hover:bg-transparent min-w-0"
                >
                  {expandedCategories.has(mc.id) ? (
                    <ChevronDown className="mr-2 h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  ) : (
                    <ChevronRight className="mr-2 h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  )}
                  <span className="text-sm font-medium text-foreground truncate">
                    {mc.name}
                  </span>
                </Button>
              </CollapsibleTrigger>
              <Badge variant="secondary" className="text-xs shrink-0">
                {mc.subCategories.length}
              </Badge>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground"
                onClick={() => moveMainCategory(type, index, -1)}
                disabled={isReordering || index === 0}
                aria-label={`カテゴリー「${mc.name}」を上へ移動`}
              >
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground"
                onClick={() => moveMainCategory(type, index, 1)}
                disabled={isReordering || index === cats.length - 1}
                aria-label={`カテゴリー「${mc.name}」を下へ移動`}
              >
                <ArrowDown className="h-4 w-4" />
              </Button>
              <Dialog
                open={editingMainCategory?.id === mc.id}
                onOpenChange={open => {
                  if (!open) setEditingMainCategory(null);
                }}
              >
                <DialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-primary"
                    aria-label={`カテゴリー「${mc.name}」を編集`}
                    onClick={() =>
                      setEditingMainCategory({ id: mc.id, name: mc.name })
                    }
                  >
                    <Edit2 className="h-4 w-4" />
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>メインカテゴリー名の変更</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-3">
                    <Label htmlFor="edit-main-category-name">
                      カテゴリー名
                    </Label>
                    <Input
                      id="edit-main-category-name"
                      defaultValue={mc.name}
                      onKeyDown={e => {
                        if (isSubmitEnter(e)) {
                          const input = e.currentTarget;
                          handleUpdateMainCategory(mc.id, input.value);
                        }
                      }}
                    />
                  </div>
                  <DialogFooter>
                    <Button
                      variant="outline"
                      onClick={() => setEditingMainCategory(null)}
                    >
                      キャンセル
                    </Button>
                    <Button
                      disabled={isRenaming}
                      onClick={() => {
                        const input = document.getElementById(
                          "edit-main-category-name",
                        ) as HTMLInputElement;
                        if (input) handleUpdateMainCategory(mc.id, input.value);
                      }}
                    >
                      変更
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              <DeleteConfirmDialog
                trigger={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-danger"
                    aria-label={`カテゴリー「${mc.name}」を削除`}
                    onClick={e => e.stopPropagation()}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                }
                onConfirm={() => handleDeleteMainCategory(mc.id)}
              >
                {/* deleteMainCategory は配下のサブカテゴリーとルールもまとめて消すため，巻き込む件数を押す前に示す */}
                {`メインカテゴリー「${mc.name}」と配下のサブカテゴリー ${mc.subCategories.length} 件を削除しますか？`}
                {mc.subCategories.length > 0 &&
                  `ルール ${mc.subCategories.reduce((sum, sc) => sum + sc._count.rules, 0)} 件も削除され，明細 ${mc.subCategories.reduce((sum, sc) => sum + sc._count.transactions, 0)} 件は未分類に戻ります．`}
                この操作は元に戻せません．
              </DeleteConfirmDialog>
            </div>
          </div>
          <CollapsibleContent>
            <div className="ml-6 space-y-0.5 border-l border-border pl-3">
              {mc.subCategories.map((sc, scIndex) => (
                // biome-ignore lint/a11y/noStaticElementInteractions: Drag and drop requires these handlers
                <div
                  key={sc.id}
                  draggable
                  onDragStart={e => handleSubDragStart(e, mc.id, scIndex)}
                  onDragOver={e => handleSubDragOver(e, type, mc.id, scIndex)}
                  onDragEnd={() => handleSubDragEnd(type)}
                  className={`flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-muted/30 cursor-grab active:cursor-grabbing transition-opacity ${
                    draggedSubContext?.mainCategoryId === mc.id &&
                    draggedSubContext?.index === scIndex
                      ? "opacity-50 scale-[0.98]"
                      : ""
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 overflow-hidden">
                    <GripVertical className="hidden h-3 w-3 shrink-0 text-muted-foreground md:block" />
                    <span className="text-sm text-secondary-foreground truncate">
                      {sc.name}
                    </span>
                    <span className="text-xs text-muted-foreground shrink-0">
                      ({sc._count.transactions} 明細, {sc._count.rules} ルール)
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 ml-2">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground"
                      onClick={() => moveSubCategory(type, mc, scIndex, -1)}
                      disabled={isReordering || scIndex === 0}
                      aria-label={`サブカテゴリー「${sc.name}」を上へ移動`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground"
                      onClick={() => moveSubCategory(type, mc, scIndex, 1)}
                      disabled={
                        isReordering || scIndex === mc.subCategories.length - 1
                      }
                      aria-label={`サブカテゴリー「${sc.name}」を下へ移動`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Dialog
                      open={editingSubCategory?.id === sc.id}
                      onOpenChange={open => {
                        if (!open) setEditingSubCategory(null);
                      }}
                    >
                      <DialogTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-primary"
                          aria-label={`サブカテゴリー「${sc.name}」を編集`}
                          onClick={() =>
                            setEditingSubCategory({ id: sc.id, name: sc.name })
                          }
                        >
                          <Edit2 className="h-4 w-4" />
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>サブカテゴリー名の変更</DialogTitle>
                        </DialogHeader>
                        <div className="space-y-3">
                          <Label htmlFor="edit-sub-category-name">
                            サブカテゴリー名
                          </Label>
                          <Input
                            id="edit-sub-category-name"
                            defaultValue={sc.name}
                            onKeyDown={e => {
                              if (isSubmitEnter(e)) {
                                const input = e.currentTarget;
                                handleUpdateSubCategory(sc.id, input.value);
                              }
                            }}
                          />
                        </div>
                        <DialogFooter>
                          <Button
                            variant="outline"
                            onClick={() => setEditingSubCategory(null)}
                          >
                            キャンセル
                          </Button>
                          <Button
                            disabled={isRenaming}
                            onClick={() => {
                              const input = document.getElementById(
                                "edit-sub-category-name",
                              ) as HTMLInputElement;
                              if (input)
                                handleUpdateSubCategory(sc.id, input.value);
                            }}
                          >
                            変更
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                    <DeleteConfirmDialog
                      trigger={
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-danger"
                          aria-label={`サブカテゴリー「${sc.name}」を削除`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      }
                      onConfirm={() => handleDeleteSubCategory(sc.id)}
                    >
                      {`サブカテゴリー「${sc.name}」を削除しますか？ルール ${sc._count.rules} 件も削除され，明細 ${sc._count.transactions} 件は未分類に戻ります．`}
                      この操作は元に戻せません．
                    </DeleteConfirmDialog>
                  </div>
                </div>
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>
      ))}
      {cats.length === 0 && (
        <div className="py-4 text-center text-sm text-muted-foreground">
          カテゴリーがありません
        </div>
      )}
    </div>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          カテゴリー管理
        </CardTitle>
      </CardHeader>
      <CardContent className="@container space-y-4">
        {/* Export/Import Buttons（モバイルでは折り返して水平オーバーフローを防ぐ） */}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCategories}
            className="text-muted-foreground hover:text-foreground"
          >
            <Download className="mr-2 h-3.5 w-3.5" />
            カテゴリーをエクスポート
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              document.getElementById("category-import-input")?.click()
            }
            disabled={isImporting}
            className="text-muted-foreground hover:text-foreground"
          >
            <Upload className="mr-2 h-3.5 w-3.5" />
            {isImporting ? "インポート中..." : "カテゴリーをインポート"}
          </Button>
          <input
            id="category-import-input"
            type="file"
            accept=".json"
            className="hidden"
            onChange={e => {
              const file = e.target.files?.[0];
              if (file) setPendingImportFile(file);
              // 同一ファイルを再選択しても onChange が発火するようリセット
              e.target.value = "";
            }}
          />
          {/* インポートは全カテゴリー・ルールの削除という破壊的操作のため，
                  ファイル選択後に確認ステップを挟む */}
          <AlertDialog
            open={pendingImportFile !== null}
            onOpenChange={open => {
              if (!open) setPendingImportFile(null);
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>インポートの確認</AlertDialogTitle>
                <AlertDialogDescription>
                  インポートすると，既存のカテゴリー・ルールはすべてファイルの内容に置き換わります．
                  明細の分類は，種別・メインカテゴリー名・サブカテゴリー名が同じサブカテゴリーがファイルにあれば引き継ぎ，なければ未分類になります．
                  <br />
                  引き続きインポートしますか？
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>キャンセル</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    if (pendingImportFile) {
                      void handleImportCategories(pendingImportFile);
                    }
                  }}
                  className="bg-destructive"
                >
                  インポートする
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>

        <div className="grid gap-6 @2xl:grid-cols-2 @2xl:gap-4">
          <div className="space-y-2">
            <Label htmlFor="new-main-category-name">メインカテゴリー追加</Label>
            <div className="flex gap-2 w-full">
              <Select
                value={newCategoryType}
                onValueChange={setNewCategoryType}
              >
                <SelectTrigger
                  className="w-[100px]"
                  aria-label="メインカテゴリーの種類"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="EXPENSE">支出</SelectItem>
                  <SelectItem value="INCOME">収入</SelectItem>
                </SelectContent>
              </Select>
              <Input
                id="new-main-category-name"
                placeholder="食費，日用品など"
                value={newCategoryName}
                onChange={e => setNewCategoryName(e.target.value)}
                className="flex-1 min-w-0"
              />
              <Button
                onClick={handleAddMainCategory}
                disabled={!newCategoryName.trim() || isAddingCategory}
                size="icon"
                className="shrink-0"
                aria-label="メインカテゴリーを追加"
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <div className="space-y-2 min-w-0">
            <Label>サブカテゴリー追加</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Select
                value={selectedMainCategory ?? ""}
                onValueChange={setSelectedMainCategory}
              >
                <SelectTrigger
                  className="w-full sm:w-[180px]"
                  aria-label="親カテゴリー"
                >
                  <SelectValue placeholder="親カテゴリー" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map(c => (
                    <SelectItem key={c.id} value={c.id}>
                      <span className="flex items-center gap-1">
                        <CategoryTypeIcon type={c.type} className="h-3 w-3" />
                        {c.name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex gap-2 flex-1 min-w-0">
                <Input
                  aria-label="サブカテゴリー名"
                  placeholder="詳細分類"
                  value={newSubCategoryName}
                  onChange={e => setNewSubCategoryName(e.target.value)}
                  className="flex-1 min-w-0 text-sm"
                />
                <Button
                  onClick={handleAddSubCategory}
                  disabled={
                    !selectedMainCategory ||
                    !newSubCategoryName.trim() ||
                    isAddingSubCategory
                  }
                  size="icon"
                  className="shrink-0"
                  aria-label="サブカテゴリーを追加"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* 支出カテゴリー */}
        <div className="space-y-2">
          <h3 className="type-subheading text-danger">支出カテゴリー</h3>
          <div className="rounded-md border border-border p-2">
            {renderCategoryList(expenseCategories, "EXPENSE")}
          </div>
        </div>

        {/* 収入カテゴリー */}
        <div className="space-y-2">
          <h3 className="type-subheading text-success">収入カテゴリー</h3>
          <div className="rounded-md border border-border p-2">
            {renderCategoryList(incomeCategories, "INCOME")}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * 名前変更の入力欄で，送信として扱う Enter かどうかを返す．
 * IME の変換を確定する Enter でも keydown は発火するので，それを送信と取り違えないようにする (SET-7)．
 * Safari は確定の Enter で isComposing が false になる場合があり，keyCode 229 も合わせて見る．
 */
function isSubmitEnter(e: KeyboardEvent<HTMLInputElement>): boolean {
  return (
    e.key === "Enter" &&
    !e.nativeEvent.isComposing &&
    e.nativeEvent.keyCode !== 229
  );
}
