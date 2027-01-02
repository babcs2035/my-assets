/**
 * public/icon.svg を元に，アプリのアイコンの PNG 画像を ImageResponse で描くファイルである．
 * src/app/icon.tsx（角の丸いアイコン）と src/app/apple-icon.tsx（角まで塗った正方形のアイコン）から使う．
 * 図柄を変えるときは public/icon.svg だけを編集すればよい．
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// public/icon.svg の背景（rect）の fill と同じ色にする．正方形のアイコンで，SVG の角の丸みの外側を塗る
const ICON_BACKGROUND_COLOR = "#244d83";

/**
 * アイコンの外形である．
 * - rounded: SVG のとおり角を丸めて，角の外側を透明にする．ブラウザのタブやデスクトップのアプリ一覧に使う．
 * - square: 角まで背景色で塗る．iOS のホーム画面と Android の maskable アイコンに使う．
 *   どちらも OS が角を切り抜くので，透明な角を残すと黒や白で塗られてしまう．
 */
export type AppIconShape = "rounded" | "square";

/**
 * public/icon.svg を，縦横 sizePx の PNG として描いた ImageResponse を返す．
 * 図柄は中心から幅の約 35 % 以内に収まっており，maskable アイコンの安全領域（中心から半径 40 %）の内側にあるので，
 * square でも図柄を縮めずに SVG をそのまま重ねる．
 */
export async function renderAppIconPng(
  sizePx: number,
  shape: AppIconShape,
): Promise<ImageResponse> {
  // ビルド時とサーバーの起動時のどちらも，作業ディレクトリは public/ を含むプロジェクトのルートである
  const svg = await readFile(join(process.cwd(), "public/icon.svg"));
  const svgDataUrl = `data:image/svg+xml;base64,${svg.toString("base64")}`;

  return new ImageResponse(
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        background: shape === "square" ? ICON_BACKGROUND_COLOR : "transparent",
      }}
    >
      {/* biome-ignore lint/performance/noImgElement: ImageResponse（satori）は next/image を描けないので，img 要素で SVG を読み込む */}
      <img src={svgDataUrl} width={sizePx} height={sizePx} alt="" />
    </div>,
    { width: sizePx, height: sizePx },
  );
}
