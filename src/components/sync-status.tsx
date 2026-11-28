"use client";

import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Minus,
  XCircle,
} from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { getSyncStatusView } from "@/actions/system";
import { useSidebar } from "@/components/ui/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * 同期状態の型定義である．
 * "aborted" はユーザーが意図的に中止した状態（失敗とは区別して表示する）．
 * "stale" は今日の自動同期の時刻を過ぎても同期されていない状態である．
 */
type SyncState = "idle" | "syncing" | "success" | "error" | "aborted" | "stale";

/**
 * システムの同期状態を表示するコンポーネントである．
 * サイドバー内に配置され，最終同期時刻や現在のステータスをアイコンとテキストで示す．
 */
export function SyncStatus({
  initialStatus,
}: {
  initialStatus: Awaited<ReturnType<typeof getSyncStatusView>>;
}): React.JSX.Element {
  const [status, setStatus] = useState<SyncState>(initialStatus.status);
  const [lastSyncText, setLastSyncText] = useState(initialStatus.text);
  const { expanded, isMobile } = useSidebar();
  const isSyncing = useEffectEvent(() => status === "syncing");

  useEffect(() => {
    let active = true;
    let checking = false;
    let lastCheckedAt = Date.now();

    /** 画面を表示している間だけ同期状態を問い合わせる． */
    async function checkSync(): Promise<void> {
      if (
        checking ||
        document.hidden ||
        document.querySelector("[data-myassets-not-found]")
      )
        return;
      checking = true;
      lastCheckedAt = Date.now();
      try {
        const view = await getSyncStatusView();
        if (active) {
          setStatus(view.status);
          setLastSyncText(view.text);
        }
      } catch (error) {
        console.error("Failed to refresh the sync status.", error);
        if (active) {
          setStatus("error");
          setLastSyncText("エラー");
        }
      } finally {
        checking = false;
      }
    }

    const handleProviderSyncStatus = (event: Event) => {
      const customEvent = event as CustomEvent<{ status?: SyncState }>;
      if (customEvent.detail?.status === "syncing") {
        setStatus("syncing");
        setLastSyncText("同期中");
        return;
      }
      if (customEvent.detail?.status === "success") {
        setStatus("success");
        setLastSyncText("完了");
        void checkSync();
        return;
      }
      if (customEvent.detail?.status === "error") {
        setStatus("error");
        setLastSyncText("失敗");
        void checkSync();
        return;
      }
      if (customEvent.detail?.status === "aborted") {
        // 中止は失敗とは区別して表示する（ユーザーの意図的な操作）
        setStatus("aborted");
        setLastSyncText("中止");
        void checkSync();
      }
    };

    window.addEventListener("provider-sync-status", handleProviderSyncStatus);

    document.addEventListener("visibilitychange", checkSync);
    const POLL_INTERVAL_MS = 60_000;
    const SYNCING_POLL_INTERVAL_MS = 5_000;
    const interval = setInterval(() => {
      if (isSyncing() || Date.now() - lastCheckedAt >= POLL_INTERVAL_MS)
        void checkSync();
    }, SYNCING_POLL_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", checkSync);
      window.removeEventListener(
        "provider-sync-status",
        handleProviderSyncStatus,
      );
    };
  }, []);

  /**
   * 現在のステータスに応じたアイコンを取得する．
   */
  const getStatusIcon = () => {
    if (status === "syncing") {
      return <Loader2 className="h-4 w-4 animate-spin text-primary" />;
    }
    if (status === "success") {
      return <CheckCircle2 className="h-4 w-4 text-success" />;
    }
    if (status === "error") {
      return <XCircle className="h-4 w-4 text-danger" />;
    }
    if (status === "aborted") {
      return <Minus className="h-4 w-4 text-muted-foreground" />;
    }
    if (status === "stale") {
      return <AlertCircle className="h-4 w-4 text-warning" />;
    }
    return <CheckCircle2 className="h-4 w-4 text-muted-foreground" />;
  };

  /**
   * 現在のステータスに応じたカラー情報を取得する．
   */
  const getStatusColor = () => {
    if (status === "syncing") {
      return "border-primary/30 bg-primary/10 text-primary";
    }
    if (status === "success") {
      return "border-success/30 bg-success/10 text-success";
    }
    if (status === "error") {
      return "border-danger/30 bg-danger/10 text-danger";
    }
    if (status === "aborted") {
      return "border-border bg-muted/50 text-secondary-foreground";
    }
    if (status === "stale") {
      return "border-warning/30 bg-warning/10 text-warning";
    }
    return "border-border bg-muted text-muted-foreground";
  };

  // サイドバーが閉じられている ( collapsed ) 時の表示内容である．
  if (!expanded && !isMobile) {
    return (
      <div className="flex justify-center py-2">
        <TooltipProvider delayDuration={0}>
          <Tooltip>
            <TooltipTrigger asChild>
              <div
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-md border transition-colors cursor-help",
                  getStatusColor().split(" ").slice(0, 2).join(" "),
                )}
              >
                {getStatusIcon()}
              </div>
            </TooltipTrigger>
            <TooltipContent
              side="right"
              className="bg-card border-border text-foreground"
            >
              <p className="text-xs font-medium">同期: {lastSyncText}</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
    );
  }

  // サイドバーが開いている時の通常表示内容である．
  return (
    <div className="px-2 py-2 overflow-hidden">
      <div
        className={cn(
          "flex flex-col gap-1 rounded-md border p-2 text-xs transition-colors",
          getStatusColor(),
        )}
      >
        {/* opacity-70 を重ねると idle 状態のコントラストが ~2.3:1 になるため，
            色だけで階調を出す */}
        <span className="font-medium">同期ステータス</span>
        <div className="flex items-center gap-1.5">
          {getStatusIcon()}
          <span className="tabular-nums font-medium">{lastSyncText}</span>
        </div>
      </div>
    </div>
  );
}
