"use server";

import { Prisma } from "@prisma/client";
import logger from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { syncLockStaleBefore } from "@/lib/sync-lock";
import {
  formatJSTDate,
  formatJSTDateTime,
  nowJST,
  retrieveTodaySyncTimeJST,
} from "@/lib/utils";

/**
 * 最後に同期が実行された Provider の情報を取得する関数である．
 * 有効な Provider の lastSyncAt / lastSyncSuccess を参照し，最も新しい同期情報を返す．
 * 最新の結果が失敗の Provider があれば，そちらを優先して返す．
 * 期限切れのロック（同期の途中でプロセスが落ちて残ったもの）は同期中とせず，失敗として返す．
 */
export async function getLastSyncInfo() {
  // sync-status.tsx が開いているタブごとに 60 秒おきに呼ぶため，info だとログが増え続ける
  logger.debug("🕒 Fetching last sync info from providers...");
  const [provider] = await prisma.$queryRaw<
    Array<{
      lastSyncAt: Date;
      lastSyncSuccess: boolean | null;
      name: string;
      syncing: boolean;
    }>
  >(Prisma.sql`
    SELECT "lastSyncAt", "lastSyncSuccess", name,
      "lastSyncSuccess" IS NULL AND "lastSyncAt" >= ${syncLockStaleBefore()} AS syncing
    FROM "Provider"
    WHERE "isActive" AND "lastSyncAt" IS NOT NULL
    ORDER BY syncing DESC, ("lastSyncSuccess" IS NOT TRUE) DESC, "lastSyncAt" DESC
    LIMIT 1
  `);

  if (!provider) {
    return null;
  }

  if (provider.syncing) {
    return {
      date: provider.lastSyncAt,
      success: null,
      status: "syncing" as const,
      providerName: provider.name,
    };
  }

  return {
    date: provider.lastSyncAt,
    success: provider.lastSyncSuccess ?? false,
    status: provider.lastSyncSuccess
      ? ("success" as const)
      : ("error" as const),
    providerName: provider.name,
  };
}

/**
 * 同期状態と表示文言を同じ JST 基準で生成する．
 * 状態はアイコンで示すため，text は最終同期時刻だけにする．時刻がないときだけ「未実行」などの語を返す
 */
export async function getSyncStatusView(): Promise<{
  status: "idle" | "syncing" | "success" | "error" | "stale";
  text: string;
}> {
  try {
    const info = await getLastSyncInfo();
    if (!info) return { status: "idle", text: "未実行" };
    // 同期中の lastSyncAt は前回の同期時刻を指す
    if (info.success === null) {
      return {
        status: "syncing",
        text: info.date ? formatJSTDateTime(info.date) : "同期中",
      };
    }

    const time = formatJSTDateTime(info.date);
    if (!info.success) return { status: "error", text: time };
    const now = nowJST();
    const scheduledTime = retrieveTodaySyncTimeJST();
    if (now >= scheduledTime && info.date < scheduledTime) {
      return { status: "stale", text: time };
    }

    return {
      status:
        formatJSTDate(now) === formatJSTDate(info.date) ? "success" : "idle",
      text: time,
    };
  } catch (error) {
    logger.error({ err: error }, "Failed to read the sync status.");
    return { status: "error", text: "エラー" };
  }
}
