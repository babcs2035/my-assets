"use client";

import {
  ArrowDownUp,
  ArrowRight,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  List,
  Loader2,
  SlidersHorizontal,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import type { getCategories } from "@/actions/categories";
import {
  type getTransactionFilterOptions,
  getTransactionPageData,
  type getTransactions,
  updateTransactionCategory,
} from "@/actions/transactions";
import { CalendarGrid } from "@/components/transactions/calendar-grid";
import { TransferDialog } from "@/components/transactions/transfer-dialog";
import { UnmarkTransferButton } from "@/components/transactions/unmark-transfer-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MonthNavigator } from "@/components/ui/month-navigator";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency, formatJSTDate, nowJST } from "@/lib/utils";

/**
 * 取引明細の型定義である．
 */
type Transaction = Awaited<
  ReturnType<typeof getTransactions>
>["transactions"][number];

/**
 * カテゴリーの型定義である．
 */
type Category = Awaited<ReturnType<typeof getCategories>>[number];
type FilterOption = Awaited<
  ReturnType<typeof getTransactionFilterOptions>
>[number];

/**
 * 明細管理ページのメインコンテンツコンポーネントである．
 * カレンダー表示と一覧表示の 2 つの形式で取引明細を確認・管理できる．
 */
export type SortKey = "date" | "amount";
export type SortDirection = "asc" | "desc";

/**
 * ページが URL から読んで渡す表示状態である．再読み込みや戻る操作で同じ表示を開き直す (TX-7)．
 * 金融機関・子口座の ID は選択肢を取得するまで確かめられないので，そのまま受け取る．
 */
export type TransactionsInitialState = {
  year: number;
  month: number;
  day: number | null;
  page: number;
  mainAccountId: string;
  subAccountId: string;
};

// 「明細一覧」の見出しの id．振替設定の後にフォーカスを移す先として使う (TX-18)
const LIST_HEADING_ID = "transactions-list-heading";

// 描画関数の中で定義すると毎回別のコンポーネントとして扱われ作り直されるため，最上位に置く
function SortIcon({
  columnKey,
  sortKey,
  sortDir,
}: {
  columnKey: SortKey;
  sortKey: SortKey;
  sortDir: SortDirection;
}) {
  if (sortKey !== columnKey) {
    return <ArrowUpDown className="ml-1 h-3 w-3 text-muted-foreground" />;
  }
  return sortDir === "asc" ? (
    <ChevronUp className="ml-1 h-3 w-3 text-secondary-foreground" />
  ) : (
    <ChevronDown className="ml-1 h-3 w-3 text-secondary-foreground" />
  );
}

/** 明細とカレンダーを表示し，変更された条件に応じて再取得する． */
export function TransactionsContent({
  initialState,
  initialData,
  initialCategories: categories,
  initialOptions: filterOptions,
  optionsFailed,
}: {
  initialState: TransactionsInitialState;
  initialData: Awaited<ReturnType<typeof getTransactionPageData>> | null;
  initialCategories: Category[];
  initialOptions: FilterOption[];
  optionsFailed: boolean;
}): React.JSX.Element {
  // 月の切り替えと同じく UTC 真夜中で生成する（DB の日付規約と同一）
  const [currentDate, setCurrentDate] = useState<Date>(
    () => new Date(Date.UTC(initialState.year, initialState.month - 1, 1)),
  );
  const [selectedDay, setSelectedDay] = useState<number | null>(
    initialState.day,
  );
  const [page, setPage] = useState(initialState.page);
  const [transactions, setTransactions] = useState<Transaction[]>(
    initialData?.list.transactions ?? [],
  );
  const [totalPages, setTotalPages] = useState(
    initialData?.list.totalPages ?? 1,
  );
  const [calendarData, setCalendarData] = useState<
    Record<string, { income: number; expense: number }>
  >(initialData?.calendar ?? {});
  const [selectedMainAccountId, setSelectedMainAccountId] = useState(
    initialState.mainAccountId,
  );
  const [selectedSubAccountId, setSelectedSubAccountId] = useState(
    initialState.subAccountId,
  );
  const [isLoading, setIsLoading] = useState(false);
  // 取得に失敗したことを一覧の場所に出し，再試行できるようにする (TX-9)
  const [loadFailed, setLoadFailed] = useState(initialData === null);
  const [, startTransition] = useTransition();
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");

  // 振替設定ダイアログの状態
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [transferTargetTx, setTransferTargetTx] = useState<{
    id: string;
    desc: string;
    sourceSubAccountId: string | null;
  } | null>(null);
  // 振替設定が済んだ明細の ID．取り直しが終わったらその行の取り消しボタンにフォーカスを移す．
  // 押した「振替設定」ボタンは取り直しで消え，そのままではフォーカスが body に落ちる (TX-18)
  const pendingFocusTxIdRef = useRef<string | null>(null);
  // 振替設定ダイアログを開いたボタン．キャンセルで閉じたときにフォーカスを戻す (TX-18)
  const transferOpenerRef = useRef<HTMLElement | null>(null);

  // JST 基準で年月を導出する（ローカル TZ の getFullYear/getMonth では
  // JST 日付境界で前後 1 日ずれる）
  const currentDateKey = formatJSTDate(currentDate);
  const year = Number(currentDateKey.slice(0, 4));
  const month = Number(currentDateKey.slice(5, 7));
  const activeMainAccountId =
    selectedMainAccountId === "all" ? undefined : selectedMainAccountId;
  const activeSubAccountId =
    selectedSubAccountId === "all" ? undefined : selectedSubAccountId;
  // 毎回新しい配列を作ると，これに依存する子口座の検証 useEffect が描画のたびに動くため memo 化する
  const availableSubAccounts = useMemo(
    () =>
      selectedMainAccountId === "all"
        ? filterOptions.flatMap(ma =>
            ma.subAccounts.map(sa => ({
              ...sa,
              mainLabel: ma.label,
            })),
          )
        : (filterOptions.find(ma => ma.id === selectedMainAccountId)
            ?.subAccounts ?? []),
    [filterOptions, selectedMainAccountId],
  );

  /**
   * 現在の年・月・日・ページに基づいてデータをフェッチする関数である．
   * ローカルなローディング状態を管理しながら実行する．
   */
  const requestIdRef = useRef(0);
  const calendarKey = JSON.stringify([
    year,
    month,
    selectedMainAccountId,
    selectedSubAccountId,
  ]);
  const lastCalendarKey = useRef(initialData ? calendarKey : null);
  const listKey = JSON.stringify([
    calendarKey,
    selectedDay,
    page,
    sortKey,
    sortDir,
  ]);
  const lastListKey = useRef(listKey);
  const previousInitialData = useRef(initialData);
  const fetchData = useCallback(
    (forceCalendar = false) => {
      const requestId = ++requestIdRef.current;
      setIsLoading(true);
      startTransition(async () => {
        try {
          const { list: txResult, calendar: calResult } =
            await getTransactionPageData(
              {
                mainAccountId: activeMainAccountId,
                subAccountId: activeSubAccountId,
                year,
                month,
                day: selectedDay ?? undefined,
                page,
                pageSize: 50,
                sortKey,
                sortDir,
              },
              forceCalendar || lastCalendarKey.current !== calendarKey,
            );
          // 古いフェッチの結果は破棄する
          if (requestId !== requestIdRef.current) return;
          // ソートはサーバー側で全件に対して行い済み
          setTransactions(txResult.transactions);
          setTotalPages(txResult.totalPages);
          if (calResult) {
            setCalendarData(calResult);
            lastCalendarKey.current = calendarKey;
          }
          setLoadFailed(false);
          // URL で件数より大きいページ番号を開くと空の一覧になるため，最後のページに寄せる (TX-7)
          if (page > txResult.totalPages) {
            setPage(Math.max(txResult.totalPages, 1));
          }
        } catch {
          if (requestId !== requestIdRef.current) return;
          // 前の月のデータを残すと，新しい年月の見出しの下に古い明細と合計が並ぶ (TX-9)
          setTransactions([]);
          setTotalPages(1);
          setCalendarData({});
          lastCalendarKey.current = null;
          setLoadFailed(true);
          toast.error("データの取得に失敗しました．");
        } finally {
          if (requestId === requestIdRef.current) setIsLoading(false);
        }
      });
    },
    [
      activeMainAccountId,
      activeSubAccountId,
      calendarKey,
      year,
      month,
      selectedDay,
      page,
      sortKey,
      sortDir,
    ],
  );

  useEffect(() => {
    if (lastListKey.current === listKey) return;
    lastListKey.current = listKey;
    fetchData();
  }, [fetchData, listKey]);

  useEffect(() => {
    if (previousInitialData.current === initialData) return;
    previousInitialData.current = initialData;
    if (!initialData) return;
    if (
      year !== initialState.year ||
      month !== initialState.month ||
      selectedMainAccountId !== initialState.mainAccountId ||
      selectedSubAccountId !== initialState.subAccountId
    )
      return;

    if (initialData.calendar) {
      setCalendarData(initialData.calendar);
      lastCalendarKey.current = calendarKey;
    }
    if (
      sortKey !== "date" ||
      sortDir !== "desc" ||
      page !== initialState.page ||
      selectedDay !== initialState.day
    ) {
      fetchData();
      return;
    }
    setTransactions(initialData.list.transactions);
    setTotalPages(initialData.list.totalPages);
    setLoadFailed(false);
  }, [
    initialData,
    initialState,
    year,
    month,
    selectedMainAccountId,
    selectedSubAccountId,
    calendarKey,
    sortKey,
    sortDir,
    page,
    selectedDay,
    fetchData,
  ]);

  useEffect(() => {
    if (optionsFailed)
      toast.error("フィルターオプションの取得に失敗しました．");
  }, [optionsFailed]);

  // 表示状態を URL に残し，再読み込みや戻る操作で同じ表示を開き直せるようにする (TX-7)．
  // 状態を変える箇所が多いので，setter ごとではなく状態から組み立てる．
  // router.replace はサーバーでの描き直しを伴うので，収支ページと同じく履歴の項目を置き換えるだけにする
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    params.set("month", `${year}-${String(month).padStart(2, "0")}`);
    if (selectedDay === null) params.delete("day");
    else params.set("day", String(selectedDay));
    if (page === 1) params.delete("page");
    else params.set("page", String(page));
    if (selectedMainAccountId === "all") params.delete("mainAccount");
    else params.set("mainAccount", selectedMainAccountId);
    if (selectedSubAccountId === "all") params.delete("subAccount");
    else params.set("subAccount", selectedSubAccountId);
    window.history.replaceState(null, "", `?${params.toString()}`);
  }, [
    year,
    month,
    selectedDay,
    page,
    selectedMainAccountId,
    selectedSubAccountId,
  ]);

  /**
   * 取引のカテゴリーを変更し，必要に応じて自動分類ルールを更新するハンドラである．
   */
  const handleCategoryChange = async (
    transactionId: string,
    subCategoryId: string | null,
  ) => {
    // Select は tx.subCategoryId を表示するため，取り直すまで元の値に戻って見えた (TX-4)．先に表示を変える
    setTransactions(prev =>
      prev.map(tx => (tx.id === transactionId ? { ...tx, subCategoryId } : tx)),
    );
    try {
      const { ruleAppliedCount } = await updateTransactionCategory({
        transactionId,
        subCategoryId,
        createRule: true,
      });
      toast.success(
        "カテゴリーを更新しました．",
        ruleAppliedCount === null
          ? undefined
          : {
              description:
                ruleAppliedCount > 0
                  ? `同じ摘要の他の明細 ${ruleAppliedCount} 件にもルールを適用しました．`
                  : "同じ摘要の明細に使う自動分類ルールを作成しました．",
            },
      );
      fetchData();
    } catch {
      toast.error("カテゴリーの更新に失敗しました．");
      // 先に変えた表示を元に戻す
      fetchData();
    }
  };

  /**
   * ページ番号を変更するハンドラである．
   */
  const handlePageChange = (newPage: number) => {
    setPage(newPage);
  };

  /**
   * ソートキー・ソート方向を切り替えるハンドラである．
   */
  const handleSort = (key: SortKey) => {
    // 並び順が変わるとページの中身も変わるため，先頭ページに戻す
    setPage(1);
    if (sortKey === key) {
      setSortDir(prev => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "date" ? "desc" : "asc");
    }
  };

  /**
   * 振替設定ダイアログを開くハンドラである．
   */
  const openTransferDialog = (tx: Transaction, opener: HTMLElement) => {
    // Safari はクリックしたボタンにフォーカスを移さないため，activeElement ではなく押した要素を覚える
    transferOpenerRef.current = opener;
    setTransferTargetTx({
      id: tx.id,
      desc: tx.desc,
      sourceSubAccountId: tx.subAccount?.id ?? null,
    });
    setTransferDialogOpen(true);
  };

  /**
   * 振替設定が済んだときのハンドラである．
   * フォーカスを移す明細を覚えてから一覧を取り直す．
   */
  const handleTransferDone = () => {
    pendingFocusTxIdRef.current = transferTargetTx?.id ?? null;
    fetchData(true);
  };

  // 取り直しが終わったら，振替にした明細の取り消しボタンにフォーカスを移す．
  // モバイルとデスクトップの両方に描画されるので，表示されている方を選ぶ．
  // 入金を振替にした行のように一覧から消えた場合は，一覧の見出しに移す (TX-18)
  useEffect(() => {
    if (isLoading) return;
    const txId = pendingFocusTxIdRef.current;
    if (txId === null) return;
    pendingFocusTxIdRef.current = null;
    const button = Array.from(
      document.querySelectorAll<HTMLElement>(
        `[data-unmark-transfer-id="${CSS.escape(txId)}"]`,
      ),
    ).find(el => el.offsetParent !== null);
    (button ?? document.getElementById(LIST_HEADING_ID))?.focus();
  }, [isLoading]);

  return (
    <div className="space-y-6">
      <div className="space-y-6">
        {/* 年月ナビゲーター */}
        <MonthNavigator
          year={year}
          month={month}
          onMonthChange={(newYear, newMonth) => {
            // UTC 真夜中で生成する（DB の日付規約と同一）。
            // ローカル TZ コンストラクタだと JST より東の TZ で formatJSTDate が 1 日ずれる
            setCurrentDate(new Date(Date.UTC(newYear, newMonth - 1, 1)));
            setSelectedDay(null);
            setPage(1);
          }}
          onThisMonth={() => {
            // 年月導出が JST 基準になったため，「今月」も nowJST() で一貫させる
            setCurrentDate(nowJST());
            setSelectedDay(null);
            setPage(1);
          }}
        />

        {/* カレンダー表示エリア */}
        <Card className="relative gap-0">
          <CardHeader className="gap-0 pb-0 px-4">
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <CardTitle className="flex flex-wrap items-center gap-2">
                カレンダー
                {selectedDay && (
                  <Badge variant="secondary">
                    {month}/{selectedDay} の明細
                  </Badge>
                )}
              </CardTitle>
              <Button asChild variant="link" size="sm" className="px-0">
                <a href={`#${LIST_HEADING_ID}`}>明細一覧へ</a>
              </Button>
            </div>
            {/* カレンダーは振替を除いて集計するが，日付で絞り込んだ一覧には振替も並ぶ．
                断りがないと日の金額と一覧が合わないように見える (TX-16) */}
            <p className="text-xs text-muted-foreground">
              振替を除いた日ごとの収支
            </p>
          </CardHeader>
          <CardContent className="relative p-4">
            {isLoading && (
              <div className="absolute inset-0 z-10 flex items-center justify-center rounded-md bg-background/80">
                <div role="status" className="flex flex-col items-center gap-2">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  <span className="text-sm text-muted-foreground">
                    読み込み中...
                  </span>
                </div>
              </div>
            )}
            <CalendarGrid
              year={year}
              month={month}
              selectedDay={selectedDay}
              calendarData={calendarData}
              onDayClick={day => {
                if (selectedDay === day) {
                  setSelectedDay(null);
                } else {
                  setSelectedDay(day);
                }
                setPage(1);
              }}
            />
          </CardContent>
        </Card>

        {/* 明細一覧表示エリア */}
        <Card className="relative">
          <CardHeader>
            <CardTitle
              id={LIST_HEADING_ID}
              // 振替設定の後にフォーカスを受けられるようにする (TX-18)
              tabIndex={-1}
              className="flex scroll-mt-[calc(4rem+env(safe-area-inset-top))] items-center gap-2 focus:outline-none"
            >
              明細一覧
            </CardTitle>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 justify-start gap-2"
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                    <span className="truncate">
                      {selectedSubAccountId !== "all"
                        ? `子口座: ${availableSubAccounts.find(sa => sa.id === selectedSubAccountId)?.name ?? "選択中"}`
                        : selectedMainAccountId !== "all"
                          ? `金融機関: ${filterOptions.find(ma => ma.id === selectedMainAccountId)?.label ?? "選択中"}`
                          : "金融機関・子口座で絞り込み"}
                    </span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-72">
                  <DropdownMenuLabel>表示フィルター</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => {
                      setSelectedMainAccountId("all");
                      setSelectedSubAccountId("all");
                      setSelectedDay(null);
                      setPage(1);
                    }}
                  >
                    すべての金融機関・子口座
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {filterOptions.map(ma => (
                    <DropdownMenuSub key={ma.id}>
                      <DropdownMenuSubTrigger>
                        {ma.label}
                      </DropdownMenuSubTrigger>
                      <DropdownMenuPortal>
                        <DropdownMenuSubContent className="w-72">
                          <DropdownMenuItem
                            onSelect={() => {
                              setSelectedMainAccountId(ma.id);
                              setSelectedSubAccountId("all");
                              setSelectedDay(null);
                              setPage(1);
                            }}
                          >
                            {ma.label}（すべて）
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          {ma.subAccounts.map(sa => (
                            <DropdownMenuItem
                              key={sa.id}
                              onSelect={() => {
                                setSelectedMainAccountId(ma.id);
                                setSelectedSubAccountId(sa.id);
                                setSelectedDay(null);
                                setPage(1);
                              }}
                            >
                              {sa.name}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuSubContent>
                      </DropdownMenuPortal>
                    </DropdownMenuSub>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                type="button"
                variant="outline"
                className="h-9"
                onClick={() => {
                  setSelectedMainAccountId("all");
                  setSelectedSubAccountId("all");
                  setSelectedDay(null);
                  setPage(1);
                }}
              >
                絞り込み解除
              </Button>
            </div>
          </CardHeader>
          <CardContent className="@container relative p-0">
            {isLoading && (
              <div className="absolute inset-0 z-10 flex items-center justify-center rounded-md bg-background/80">
                <div role="status" className="flex flex-col items-center gap-2">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  <span className="text-sm text-muted-foreground">
                    読み込み中...
                  </span>
                </div>
              </div>
            )}
            {loadFailed && !isLoading ? (
              <div className="flex flex-col items-center justify-center gap-3 py-16">
                <p className="text-sm text-danger">
                  {year}年{month}月の明細を取得できませんでした．
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fetchData(true)}
                >
                  再試行する
                </Button>
              </div>
            ) : transactions.length === 0 && !isLoading ? (
              // データがない場合の表示（読み込み中はオーバーレイで覆われるため表示しない）
              <div className="flex flex-col items-center justify-center py-16">
                <List className="h-10 w-10 text-muted-foreground" />
                <p className="mt-3 text-sm text-muted-foreground">
                  {selectedMainAccountId !== "all" ||
                  selectedSubAccountId !== "all" ||
                  selectedDay !== null
                    ? "条件に一致する明細はありません．"
                    : "この月の明細はありません．"}
                </p>
              </div>
            ) : (
              <>
                {/* 表の横幅が足りない場合は，明細を 1 件ずつ表示する． */}
                <div className="divide-y @min-[800px]:hidden">
                  <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
                    <span className="text-xs text-muted-foreground">
                      並び順
                    </span>
                    {(["date", "amount"] as const).map(key => (
                      <Button
                        key={key}
                        type="button"
                        variant={sortKey === key ? "secondary" : "ghost"}
                        size="sm"
                        aria-pressed={sortKey === key}
                        aria-label={`${key === "date" ? "日付" : "金額"}${sortKey === key ? `（${sortDir === "asc" ? "昇順" : "降順"}）` : ""}`}
                        onClick={() => handleSort(key)}
                      >
                        {key === "date" ? "日付" : "金額"}
                        <SortIcon
                          columnKey={key}
                          sortKey={sortKey}
                          sortDir={sortDir}
                        />
                      </Button>
                    ))}
                  </div>
                  {transactions.map(tx => (
                    <div
                      key={tx.id}
                      className={`p-3 ${tx.isTransfer ? "opacity-70" : ""} ${!tx.subCategoryId && !tx.isTransfer ? "!bg-warning/10" : ""}`}
                    >
                      <div className="flex justify-between items-start gap-2 min-w-0">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start gap-2 mb-0.5">
                            <span className="text-xs text-muted-foreground shrink-0">
                              {formatJSTDate(tx.date)
                                .slice(5)
                                .replace("-", "/")}
                            </span>
                            {tx.isTransfer ? (
                              <Badge
                                variant="secondary"
                                className="text-xs px-1 py-0 h-4 bg-primary/10 text-primary border-primary/30"
                              >
                                振替
                              </Badge>
                            ) : (
                              <span
                                className="text-sm font-medium text-foreground wrap-anywhere"
                                title={tx.desc}
                              >
                                {tx.desc}
                              </span>
                            )}
                          </div>
                          {tx.isTransfer && tx.linkedAccount ? (
                            // 出金元と入金先を並べるだけでは向きが分からなかったため，入金先に矢印を添え，
                            // 読み上げ用にも振替元・振替先を示す (TX-14)
                            <div className="flex flex-col gap-1 text-xs text-primary mt-0.5">
                              <div className="flex items-start gap-1.5 min-w-0">
                                <span className="sr-only">振替元</span>
                                <span className="wrap-anywhere">
                                  {tx.amount < 0
                                    ? `${tx.subAccount.mainAccount.label}（${tx.subAccount.currentName}）`
                                    : `${tx.linkedAccount.mainAccountLabel}（${tx.linkedAccount.subAccountName}）`}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 truncate">
                                <ArrowRight
                                  className="h-3 w-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="sr-only">振替先</span>
                                <span className="truncate">
                                  {tx.amount < 0
                                    ? `${tx.linkedAccount.mainAccountLabel}（${tx.linkedAccount.subAccountName}）`
                                    : `${tx.subAccount.mainAccount.label}（${tx.subAccount.currentName}）`}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div className="text-xs text-muted-foreground wrap-anywhere">
                              {tx.subAccount.mainAccount.label}（
                              {tx.subAccount.currentName}）
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col items-end shrink-0 gap-1">
                          <div
                            className={`tabular-nums font-semibold text-sm ${
                              tx.isTransfer
                                ? "text-primary"
                                : tx.amount >= 0
                                  ? "text-success"
                                  : "text-danger"
                            }`}
                          >
                            {formatCurrency(tx.amount)}
                          </div>
                        </div>
                      </div>
                      {/* 同期で取り込んだ振替 (transferId なし) は次の同期で戻るので，取り消しボタンを出さない */}
                      {tx.isTransfer && tx.transferId && (
                        <div className="flex justify-end mt-2">
                          <UnmarkTransferButton
                            transactionId={tx.id}
                            transactionDesc={tx.desc}
                            className="h-9 w-9 pointer-coarse:size-11"
                            onDone={() => fetchData(true)}
                          />
                        </div>
                      )}
                      {/* 振替でない場合のみカテゴリーセレクターと振替設定ボタンを表示する */}
                      {!tx.isTransfer && (
                        <div className="flex items-center justify-between mt-2 gap-2">
                          <Select
                            value={tx.subCategoryId ?? "none"}
                            onValueChange={val =>
                              handleCategoryChange(
                                tx.id,
                                val === "none" ? null : val,
                              )
                            }
                          >
                            <SelectTrigger
                              className="min-w-0 w-full text-sm sm:max-w-60"
                              aria-label={`${tx.desc}のカテゴリー`}
                            >
                              <SelectValue placeholder="未分類" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">未分類</SelectItem>
                              {categories
                                .filter(
                                  mc =>
                                    mc.type ===
                                    (tx.amount >= 0 ? "INCOME" : "EXPENSE"),
                                )
                                .map(mc =>
                                  mc.subCategories.map(sc => (
                                    <SelectItem key={sc.id} value={sc.id}>
                                      {mc.name} / {sc.name}
                                    </SelectItem>
                                  )),
                                )}
                            </SelectContent>
                          </Select>
                          <button
                            type="button"
                            onClick={e =>
                              openTransferDialog(tx, e.currentTarget)
                            }
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary pointer-coarse:size-11"
                            aria-label="振替設定"
                            title="振替設定"
                          >
                            <ArrowDownUp className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* デスクトップ用ビュー (テーブル形式) */}
                <div className="hidden @min-[800px]:block">
                  <Table className="min-w-[800px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead
                          className="w-[100px] whitespace-nowrap"
                          aria-sort={
                            sortKey === "date"
                              ? sortDir === "asc"
                                ? "ascending"
                                : "descending"
                              : undefined
                          }
                        >
                          <button
                            type="button"
                            onClick={() => handleSort("date")}
                            // mx-auto で中央に置くと，左寄せのセルと見出しがずれる (TX-17)
                            className="flex cursor-pointer select-none items-center gap-1 hover:text-secondary-foreground pointer-coarse:min-h-11"
                          >
                            日付
                            <SortIcon
                              columnKey="date"
                              sortKey={sortKey}
                              sortDir={sortDir}
                            />
                          </button>
                        </TableHead>
                        <TableHead className="select-none whitespace-nowrap">
                          口座
                        </TableHead>
                        <TableHead className="select-none whitespace-nowrap">
                          摘要
                        </TableHead>
                        <TableHead
                          className="w-[120px] text-right whitespace-nowrap"
                          aria-sort={
                            sortKey === "amount"
                              ? sortDir === "asc"
                                ? "ascending"
                                : "descending"
                              : undefined
                          }
                        >
                          <button
                            type="button"
                            onClick={() => handleSort("amount")}
                            // 右寄せのセルに揃えるため，ボタンごと右端に寄せる (TX-17)
                            className="ml-auto flex cursor-pointer select-none items-center justify-end gap-1 hover:text-secondary-foreground pointer-coarse:min-h-11"
                          >
                            金額
                            <SortIcon
                              columnKey="amount"
                              sortKey={sortKey}
                              sortDir={sortDir}
                            />
                          </button>
                        </TableHead>
                        <TableHead className="whitespace-nowrap">
                          カテゴリー
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {transactions.map(tx => (
                        <TableRow
                          key={tx.id}
                          className={`${tx.isTransfer ? "opacity-60" : ""} ${!tx.subCategoryId && !tx.isTransfer ? "hover:!bg-warning/10 bg-warning/10" : ""}`}
                        >
                          <TableCell className="whitespace-nowrap text-secondary-foreground">
                            {formatJSTDate(tx.date).slice(5).replace("-", "/")}
                          </TableCell>
                          <TableCell className="text-muted-foreground text-sm">
                            {tx.isTransfer && tx.linkedAccount ? (
                              <div className="flex flex-col gap-1 text-xs text-primary">
                                <div className="flex items-center gap-1.5 truncate">
                                  <Badge
                                    variant="secondary"
                                    className="text-xs px-1 py-0 h-4 bg-primary/10 text-primary border-primary/30 shrink-0"
                                  >
                                    振替
                                  </Badge>
                                  {/* モバイル表示と同じく，入金先に矢印と読み上げ用の振替元・振替先を添える (TX-14) */}
                                  <span className="sr-only">振替元</span>
                                  <span className="truncate">
                                    {tx.amount < 0
                                      ? `${tx.subAccount.mainAccount.label}（${tx.subAccount.currentName}）`
                                      : `${tx.linkedAccount.mainAccountLabel}（${tx.linkedAccount.subAccountName}）`}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 truncate ml-[38px]">
                                  <ArrowRight
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span className="sr-only">振替先</span>
                                  <span className="truncate">
                                    {tx.amount < 0
                                      ? `${tx.linkedAccount.mainAccountLabel}（${tx.linkedAccount.subAccountName}）`
                                      : `${tx.subAccount.mainAccount.label}（${tx.subAccount.currentName}）`}
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <>
                                <span className="text-secondary-foreground">
                                  {tx.subAccount.mainAccount.label}
                                </span>
                                <br />
                                <span className="text-muted-foreground text-xs">
                                  {tx.subAccount.currentName}
                                </span>
                              </>
                            )}
                          </TableCell>
                          <TableCell
                            className="max-w-[300px] truncate text-foreground"
                            title={tx.isTransfer ? undefined : tx.desc}
                          >
                            {tx.isTransfer ? (
                              <span className="text-sm text-muted-foreground italic">
                                —
                              </span>
                            ) : (
                              tx.desc
                            )}
                          </TableCell>
                          <TableCell
                            className={`text-right tabular-nums font-bold ${
                              tx.isTransfer
                                ? "text-primary"
                                : tx.amount >= 0
                                  ? "text-success"
                                  : "text-danger"
                            }`}
                          >
                            {formatCurrency(tx.amount)}
                          </TableCell>
                          <TableCell>
                            {tx.isTransfer ? (
                              // 同期で取り込んだ振替 (transferId なし) は次の同期で戻るので，取り消しボタンを出さない
                              tx.transferId ? (
                                <UnmarkTransferButton
                                  transactionId={tx.id}
                                  transactionDesc={tx.desc}
                                  className="h-8 w-8 pointer-coarse:size-11"
                                  onDone={() => fetchData(true)}
                                />
                              ) : (
                                <span className="text-sm text-muted-foreground italic">
                                  —
                                </span>
                              )
                            ) : (
                              <div className="flex items-center gap-2">
                                <Select
                                  value={tx.subCategoryId ?? "none"}
                                  onValueChange={val =>
                                    handleCategoryChange(
                                      tx.id,
                                      val === "none" ? null : val,
                                    )
                                  }
                                >
                                  <SelectTrigger
                                    className="h-8 w-[150px] text-sm"
                                    aria-label={`${tx.desc}のカテゴリー`}
                                  >
                                    <SelectValue placeholder="未分類" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="none">未分類</SelectItem>
                                    {categories
                                      .filter(
                                        mc =>
                                          mc.type ===
                                          (tx.amount >= 0
                                            ? "INCOME"
                                            : "EXPENSE"),
                                      )
                                      .map(mc =>
                                        mc.subCategories.map(sc => (
                                          <SelectItem key={sc.id} value={sc.id}>
                                            {mc.name} / {sc.name}
                                          </SelectItem>
                                        )),
                                      )}
                                  </SelectContent>
                                </Select>
                                <button
                                  type="button"
                                  onClick={e =>
                                    openTransferDialog(tx, e.currentTarget)
                                  }
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary pointer-coarse:size-11"
                                  aria-label="振替設定"
                                  title="振替設定"
                                >
                                  <ArrowDownUp className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}

            {/* ページネーションコントロール */}
            {totalPages > 1 && (
              <div className="py-4 border-t border-border">
                <Pagination>
                  <PaginationContent>
                    <PaginationItem>
                      <PaginationPrevious
                        href="#"
                        aria-disabled={page <= 1 || undefined}
                        tabIndex={page <= 1 ? -1 : undefined}
                        onClick={e => {
                          e.preventDefault();
                          if (page > 1) {
                            handlePageChange(page - 1);
                          }
                        }}
                        className={
                          page <= 1 ? "pointer-events-none opacity-50" : ""
                        }
                      />
                    </PaginationItem>
                    <PaginationItem>
                      <span className="text-sm text-muted-foreground mx-2">
                        {page} / {totalPages} ページ
                      </span>
                    </PaginationItem>
                    <PaginationItem>
                      <PaginationNext
                        href="#"
                        aria-disabled={page >= totalPages || undefined}
                        tabIndex={page >= totalPages ? -1 : undefined}
                        onClick={e => {
                          e.preventDefault();
                          if (page < totalPages) {
                            handlePageChange(page + 1);
                          }
                        }}
                        className={
                          page >= totalPages
                            ? "pointer-events-none opacity-50"
                            : ""
                        }
                      />
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 振替設定ダイアログ */}
      {transferTargetTx && (
        <TransferDialog
          open={transferDialogOpen}
          onOpenChange={setTransferDialogOpen}
          transactionId={transferTargetTx.id}
          transactionDesc={transferTargetTx.desc}
          sourceSubAccountId={transferTargetTx.sourceSubAccountId}
          filterOptions={filterOptions}
          returnFocusRef={transferOpenerRef}
          onDone={handleTransferDone}
        />
      )}
    </div>
  );
}
