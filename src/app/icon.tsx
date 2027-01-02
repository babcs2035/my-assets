/**
 * 角の丸いアプリのアイコン（PNG）を生成する Next.js の icon ファイルである．
 * generateImageMetadata の id ごとに `/my-assets/icon/<id>` で配信される．
 * src/app/layout.tsx の metadata.icons と src/app/manifest.ts の icons から参照する．
 */
import { notFound } from "next/navigation";
import type { ImageResponse } from "next/og";
import { renderAppIconPng } from "@/lib/app-icon-image";

// Chrome はインストールできるアプリの条件として 192 px と 512 px のアイコンを求める
const ICON_SIZES_PX = [192, 512] as const;

/**
 * 生成するアイコンの一覧を返す．id は配信する URL の末尾になる．
 */
export function generateImageMetadata(): {
  id: string;
  size: { width: number; height: number };
  contentType: string;
}[] {
  return ICON_SIZES_PX.map(sizePx => ({
    id: String(sizePx),
    size: { width: sizePx, height: sizePx },
    contentType: "image/png",
  }));
}

/**
 * id（一辺の画素数）に応じた角の丸いアイコンを返す．一覧にない id には 404 を返す．
 */
export default async function Icon({
  id,
}: {
  id: Promise<string>;
}): Promise<ImageResponse> {
  const iconId = await id;
  const sizePx = ICON_SIZES_PX.find(size => String(size) === iconId);
  if (sizePx === undefined) {
    notFound();
  }
  return renderAppIconPng(sizePx, "rounded");
}
