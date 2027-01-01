"use client";

import {
  ArrowDownUp,
  ArrowLeftRight,
  Building2,
  FileText,
  LayoutDashboard,
  Settings,
  TrendingUp,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ComponentProps, useEffect } from "react";
import type { getSyncStatusView } from "@/actions/system";
import { SyncStatus } from "@/components/sync-status";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { isNavHrefActive } from "@/lib/navigation";

/**
 * サイドバーのナビゲーション項目を定義する配列である．
 */
const navItems = [
  {
    href: "/",
    label: "ダッシュボード",
    icon: LayoutDashboard,
  },
  {
    href: "/assets",
    label: "資産",
    icon: TrendingUp,
  },
  {
    href: "/income-expense",
    label: "収支",
    icon: ArrowLeftRight,
  },
  {
    href: "/transactions",
    label: "入出金明細",
    icon: ArrowDownUp,
  },
  {
    href: "/accounts",
    label: "口座管理",
    icon: Building2,
  },
  {
    href: "/analysis",
    label: "分析",
    icon: FileText,
  },
  {
    href: "/settings",
    label: "設定",
    icon: Settings,
  },
];

/**
 * アプリケーションの共通サイドバーコンポーネントである．
 * ナビゲーションおよび同期状態 (SyncStatus) を表示する．
 */
export function AppSidebar({
  initialSyncStatus,
  ...props
}: ComponentProps<typeof Sidebar> & {
  initialSyncStatus: Awaited<ReturnType<typeof getSyncStatusView>>;
}): React.JSX.Element {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    let pendingFrame = 0;
    // 戻る・進むで保存済みの画面を再利用した場合は，編集後の最新データを取得する．
    const refreshHistory = () => {
      cancelAnimationFrame(pendingFrame);
      pendingFrame = requestAnimationFrame(() => router.refresh());
    };
    window.addEventListener("popstate", refreshHistory);
    return () => {
      cancelAnimationFrame(pendingFrame);
      window.removeEventListener("popstate", refreshHistory);
    };
  }, [router]);
  const basePath = "/my-assets";

  /**
   * 指定されたパスが現在のパスと一致するか，またはその配下であるかを判定する関数である．
   * usePathname() は basePath を除いたパス（例: `/assets`）を返すため，href とそのまま比べる．
   */
  const isActive = (href: string) => isNavHrefActive(pathname, href);

  return (
    <Sidebar collapsible="icon" {...props}>
      {/* サイドバーヘッダー部分．スマホでは開いたメニューの区切り線がページのヘッダーと揃うよう，同じ 48px にする */}
      <SidebarHeader className="h-12 justify-center border-b border-sidebar-border px-3 py-0 pr-14 lg:h-auto lg:py-3 lg:pr-3 group-data-[collapsible=icon]:px-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild className="max-lg:p-1.5">
              <Link href="/">
                <div className="flex aspect-square size-8 items-center justify-center overflow-hidden rounded-md">
                  <Image
                    src={`${basePath}/icon.svg`}
                    // 隣に同じ名前の文字があるので，読み上げが二重にならないよう飾りとして扱う
                    alt=""
                    width={32}
                    height={32}
                    className="size-8"
                  />
                </div>
                <div className="grid flex-1 text-left text-base leading-tight">
                  <span className="truncate font-semibold">My Assets</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      {/* ナビゲーションメニューエリア */}
      <SidebarContent className="px-3 py-3 group-data-[collapsible=icon]:px-2">
        <nav aria-label="メインナビゲーション">
          <SidebarMenu>
            {navItems.map(item => (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton
                  asChild
                  isActive={isActive(item.href)}
                  tooltip={item.label}
                >
                  <Link
                    href={item.href}
                    aria-current={isActive(item.href) ? "page" : undefined}
                  >
                    <item.icon />
                    <span>{item.label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </nav>
      </SidebarContent>

      {/* サイドバーフッター部分：同期状態を表示する． */}
      <SidebarFooter className="border-t border-sidebar-border">
        <div className="p-2">
          <SyncStatus initialStatus={initialSyncStatus} />
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
