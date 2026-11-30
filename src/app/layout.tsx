import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { connection } from "next/server";
import { getSyncStatusView } from "@/actions/system";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";
import { AppSidebar } from "@/components/app-sidebar";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import logger from "@/lib/logger";

/**
 * 基本となるフォント設定として Inter を使用する．
 */
const inter = Inter({ subsets: ["latin"] });

/**
 * Web アプリケーションのメタデータを定義する定数である．
 */
export const metadata: Metadata = {
  title: "My Assets",
  description: "Personal Asset Management Dashboard",
  manifest: "/my-assets/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "My Assets",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: "/my-assets/icon.svg",
    shortcut: "/my-assets/icon.svg",
    apple: "/my-assets/icon.svg",
  },
};

/**
 * 画面の表示領域に関する設定 (ビューポート) を定義する定数である．
 */
export const viewport: Viewport = {
  themeColor: "#192130", // manifest.json に合わせる．
  width: "device-width",
  initialScale: 1,
  // maximumScale / userScalable: false は WCAG 1.4.4（ズーム可能）に
  // 抵触するため設定しない
  viewportFit: "cover", // Notch などセーフエリア対応
};

/**
 * アプリケーション全体のレイアウトを規定するルートレイアウトコンポーネントである．
 */
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>): Promise<React.JSX.Element> {
  await connection();
  const syncStatus = await getSyncStatusView();
  logger.info("🏗️ Rendering RootLayout...");

  return (
    <html lang="ja">
      <body className={inter.className}>
        {/* キーボードユーザー向けスキップリンク（フォーカス時のみ表示） */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[100] focus:rounded-md focus:bg-muted focus:px-3 focus:py-2 focus:text-sm focus:text-foreground focus:outline-none focus:ring-2 focus:ring-sidebar-ring"
        >
          メインコンテンツへスキップ
        </a>
        <SidebarProvider>
          <div className="flex min-h-svh w-full bg-background">
            {/* サイドバーコンポーネント */}
            <AppSidebar initialSyncStatus={syncStatus} />

            <SidebarInset>
              {/* モバイル表示用のヘッダー部分．
                  viewportFit: cover と black-translucent ではステータスバーの下まで描画されるため，
                  上端の safe-area 分だけ余白を取り，その分だけ高さも増やす */}
              <header className="sticky top-0 z-10 flex h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b bg-sidebar px-3 pt-[env(safe-area-inset-top)] lg:hidden">
                <SidebarTrigger className="size-11" />
                <div className="text-base font-semibold">My Assets</div>
              </header>

              {/* メインコンテンツエリア（スキップリンクの目的地。
                  sticky ヘッダー 56px と上端の safe-area の分だけ下方にずらす）．
                  下端はホームインジケーター，md 以上の上端はヘッダーがないためステータスバーと重ならないよう safe-area を足す */}
              <div
                id="main-content"
                tabIndex={-1}
                className="mx-auto flex w-full min-w-0 max-w-[90rem] flex-1 scroll-mt-[calc(3.5rem+env(safe-area-inset-top))] flex-col px-4 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] outline-none sm:px-6 lg:px-8 lg:pt-[calc(2rem+env(safe-area-inset-top))] lg:pb-[calc(2rem+env(safe-area-inset-bottom))] xl:px-10"
              >
                {/* children を Suspense で包まない．包むとストリーミングが先に始まり，
                    ページ内の notFound() が HTTP 200 になる（口座詳細の soft 404）．
                    データを待つページは，それぞれページ内に Suspense を持つ */}
                {children}
              </div>
            </SidebarInset>
          </div>
        </SidebarProvider>

        {/* トースト通知用のコンポーネント */}
        <Toaster />
      </body>
    </html>
  );
}
