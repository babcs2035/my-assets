// PWA のマニフェストが，basePath の配下で，インストールに必要なアイコンを揃えていることを確かめるテストである．
import { describe, expect, it } from "vitest";
import { generateImageMetadata as generateAppleIconMetadata } from "@/app/apple-icon";
import { generateImageMetadata as generateIconMetadata } from "@/app/icon";
import manifest from "@/app/manifest";

// next.config.ts の basePath．マニフェストの URL には Next.js が basePath を付けない
const BASE_PATH = "/my-assets";

describe("manifest", () => {
  const result = manifest();
  const icons = result.icons ?? [];

  it("開始 URL，スコープ，id は basePath の配下にある", () => {
    expect(result.start_url).toBe(`${BASE_PATH}/`);
    expect(result.scope).toBe(`${BASE_PATH}/`);
    expect(result.id).toBe(`${BASE_PATH}/`);
  });

  it("ショートカットの URL は basePath の配下にある", () => {
    for (const shortcut of result.shortcuts ?? []) {
      expect(shortcut.url.startsWith(`${BASE_PATH}/`)).toBe(true);
    }
  });

  it("purpose が any の 192 px と 512 px の PNG のアイコンを持つ", () => {
    const anySizes = icons
      .filter(icon => icon.type === "image/png" && icon.purpose === "any")
      .map(icon => icon.sizes);
    expect(anySizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  });

  it("maskable のアイコンは角まで塗った apple-icon を指す", () => {
    const maskableIcons = icons.filter(icon => icon.purpose === "maskable");
    expect(maskableIcons.length).toBeGreaterThan(0);
    for (const icon of maskableIcons) {
      expect(icon.src.startsWith(`${BASE_PATH}/apple-icon/`)).toBe(true);
    }
  });

  it("アイコンの URL と大きさは，icon と apple-icon が生成する画像と一致する", () => {
    // generateImageMetadata の id は `/icon/<id>` と `/apple-icon/<id>` の末尾になる
    const generated = [
      ...generateIconMetadata().map(meta => ({ route: "icon", meta })),
      ...generateAppleIconMetadata().map(meta => ({
        route: "apple-icon",
        meta,
      })),
    ].map(({ route, meta }) => ({
      src: `${BASE_PATH}/${route}/${meta.id}`,
      sizes: `${meta.size.width}x${meta.size.height}`,
    }));

    for (const icon of icons) {
      expect(generated).toContainEqual({ src: icon.src, sizes: icon.sizes });
    }
  });
});
