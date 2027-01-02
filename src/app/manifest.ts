/**
 * PWA の Web App Manifest を生成する Next.js の manifest ファイルである．
 * `/my-assets/manifest.webmanifest` で配信され，Next.js が全ページに <link rel="manifest"> を出力する．
 * Next.js はマニフェストの中の URL に basePath を付けないので，URL は `/my-assets` から書く．
 * 色を変えるときは，src/app/layout.tsx の viewport.themeColor と src/app/globals.css の背景色も揃える．
 */
import type { MetadataRoute } from "next";

/**
 * マニフェストの内容を返す．
 * icons の URL は src/app/icon.tsx と src/app/apple-icon.tsx の generateImageMetadata の id に対応する．
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    // id を省くと start_url が id になる．start_url を変えても別のアプリとして扱われないよう，明示する
    id: "/my-assets/",
    name: "My Assets",
    short_name: "My Assets",
    description: "Personal Asset Management Dashboard",
    lang: "ja",
    start_url: "/my-assets/",
    scope: "/my-assets/",
    display: "standalone",
    background_color: "#151b25",
    theme_color: "#192130",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/my-assets/icon/192",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/my-assets/icon/512",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      // 角の丸いアイコンを maskable にすると，OS の切り抜きで透明な角が塗られるので，角まで塗った正方形を使う
      {
        src: "/my-assets/apple-icon/512",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "ダッシュボード",
        url: "/my-assets/",
        description: "資産状況の確認",
      },
      {
        name: "入出金明細",
        url: "/my-assets/transactions",
        description: "取引履歴の確認",
      },
    ],
    categories: ["finance"],
  };
}
