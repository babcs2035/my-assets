import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { connection } from "next/server";
import { getSyncStatusView } from "@/actions/system";
import { Toaster } from "@/components/ui/sonner";
// フォントは npm パッケージ（lockfile で版を固定）から自前で配信し，ビルドと開発時に Google Fonts へ取りに行かない．
// M PLUS 1p は日本語を約 120 個のファイルに分けて unicode-range 付きで宣言しており，ブラウザは表示する文字を含むファイルだけを取得する．
// next/font/local は unicode-range ごとのファイルの分割を扱えないので，@fontsource の CSS をそのまま読み込む．
// 太さは使っているものだけを読み込む（font-semibold の 600 は M PLUS 1p にないので，ブラウザは 700 を使う）．
import "@fontsource/m-plus-1p/400.css";
import "@fontsource/m-plus-1p/500.css";
import "@fontsource/m-plus-1p/700.css";
// Roboto Mono は可変フォントなので，1 つの CSS で 100 から 700 までの太さを扱える．
import "@fontsource-variable/roboto-mono/wght.css";
// font-family の割り当て（--font-sans，--font-mono，type-numeric）は globals.css で行う．
import "./globals.css";
import { AppSidebar } from "@/components/app-sidebar";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import logger from "@/lib/logger";

/**
 * 数値の桁区切りの「,」と小数点の「.」だけを描く Roboto である．
 * Roboto Mono の「,」と「.」は数字と同じ 0.6 em の枠を持ち，字形の前後が約 0.46 em 空く．
 * Roboto Mono の元になった Roboto では，「,」は幅 0.197 em，「.」は幅 0.264 em なので，
 * unicode-range をこの 2 文字に絞って --font-mono の先頭に置き，その文字だけを差し替える．
 */
const numericPunctuation = localFont({
  src: "../../node_modules/@fontsource-variable/roboto/files/roboto-latin-wght-normal.woff2",
  weight: "100 900",
  declarations: [{ prop: "unicode-range", value: "U+002C, U+002E" }],
  // 自動で作られる代替フォントの face には unicode-range が付かず，すべての文字を Arial で描いてしまうので作らない
  adjustFontFallback: false,
  variable: "--font-numeric-punctuation",
});

/**
 * Web アプリケーションのメタデータを定義する定数である．
 * マニフェストの <link> は，src/app/manifest.ts から Next.js が basePath 付きで出力するので，ここには書かない．
 * アイコンの画像は src/app/icon.tsx と src/app/apple-icon.tsx が生成するが，Turbopack のビルドでは
 * ファイル規約のアイコンの <link> に basePath が付かない．そのため icons に basePath 付きの URL を書く．
 * icons を書くと，Next.js はファイル規約のアイコン（src/app/favicon.ico を含む）の <link> を出力しない．
 */
export const metadata: Metadata = {
  title: "My Assets",
  description: "Personal Asset Management Dashboard",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "My Assets",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    // ブラウザのタブには SVG を優先して使い，SVG を使えない環境のために PNG も並べる
    icon: [
      { url: "/my-assets/icon.svg", type: "image/svg+xml" },
      { url: "/my-assets/icon/192", type: "image/png", sizes: "192x192" },
      { url: "/my-assets/icon/512", type: "image/png", sizes: "512x512" },
    ],
    shortcut: "/my-assets/icon.svg",
    // iOS は apple-touch-icon に SVG を使えないので，角まで塗った PNG を使う
    apple: [
      { url: "/my-assets/apple-icon/180", type: "image/png", sizes: "180x180" },
    ],
  },
};

/**
 * 画面の表示領域に関する設定 (ビューポート) を定義する定数である．
 */
export const viewport: Viewport = {
  themeColor: "#192130", // src/app/manifest.ts の theme_color に合わせる．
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
    // --font-mono は :root（html）で --font-numeric-punctuation を参照するので，変数は html に付ける
    <html lang="ja" className={numericPunctuation.variable}>
      <body>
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
              <header className="sticky top-0 z-10 flex h-[calc(3rem+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b bg-sidebar px-3 pt-[env(safe-area-inset-top)] lg:hidden">
                <SidebarTrigger className="size-11" />
                <div className="text-base font-semibold">My Assets</div>
              </header>

              {/* メインコンテンツエリア（スキップリンクの目的地。
                  sticky ヘッダー 48px と上端の safe-area の分だけ下方にずらす）．
                  下端はホームインジケーター，md 以上の上端はヘッダーがないためステータスバーと重ならないよう safe-area を足す */}
              <div
                id="main-content"
                tabIndex={-1}
                className="mx-auto flex w-full min-w-0 max-w-[90rem] flex-1 scroll-mt-[calc(3rem+env(safe-area-inset-top))] flex-col px-4 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] outline-none sm:px-6 lg:px-8 lg:pt-[calc(2rem+env(safe-area-inset-top))] lg:pb-[calc(2rem+env(safe-area-inset-bottom))] xl:px-10"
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
