/**
 * 角まで背景色で塗った正方形のアプリのアイコン（PNG）を生成する Next.js の apple-icon ファイルである．
 * generateImageMetadata の id ごとに `/my-assets/apple-icon/<id>` で配信される．
 * iOS は apple-touch-icon に SVG を使えないので PNG で用意する．
 * 180 px は src/app/layout.tsx の metadata.icons.apple から，
 * 512 px は src/app/manifest.ts で Android の maskable アイコンとして参照する．
 */
import { notFound } from "next/navigation";
import type { ImageResponse } from "next/og";
import { renderAppIconPng } from "@/lib/app-icon-image";

// 180 px は iPhone のホーム画面の大きさ，512 px は Android の maskable アイコンに使う
const APPLE_ICON_SIZES_PX = [180, 512] as const;

/**
 * 生成するアイコンの一覧を返す．id は配信する URL の末尾になる．
 */
export function generateImageMetadata(): {
  id: string;
  size: { width: number; height: number };
  contentType: string;
}[] {
  return APPLE_ICON_SIZES_PX.map(sizePx => ({
    id: String(sizePx),
    size: { width: sizePx, height: sizePx },
    contentType: "image/png",
  }));
}

/**
 * id（一辺の画素数）に応じた正方形のアイコンを返す．一覧にない id には 404 を返す．
 */
export default async function AppleIcon({
  id,
}: {
  id: Promise<string>;
}): Promise<ImageResponse> {
  const iconId = await id;
  const sizePx = APPLE_ICON_SIZES_PX.find(size => String(size) === iconId);
  if (sizePx === undefined) {
    notFound();
  }
  return renderAppIconPng(sizePx, "square");
}
