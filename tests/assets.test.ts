import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { skills, units, levels } from "@data/index";
import {
  unitSpriteUrls,
  unitPortraitUrls,
  skillIconUrls,
  uiIconUrls,
  terrainTextureUrls,
  generatedEffectSheetUrls,
  battleBackgroundUrls,
  allBattleAssetUrls,
} from "../src/platform/pixi/AssetManifest";

/**
 * 2D 素材契约校验:
 * 1) 清单里的每个 URL 都能在磁盘上找到文件;
 * 2) 每个技能有专属图标、每个单位有战斗小人与头像、每关有背景;
 * 3) 关键素材的尺寸/格式符合渲染层约定(小人 256 透明 PNG、头像 320、图标 128、
 *    序列帧宽度可被 8 整除、背景 1672x941 WebP)。
 * 换素材或加技能/单位/关卡时,本套件会第一时间拦住漏图、尺寸跑偏和格式回退。
 */

function pathOf(url: string): string {
  return fileURLToPath(url);
}

function pngInfo(url: string): { width: number; height: number; colorType: number } {
  const buf = readFileSync(pathOf(url));
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), colorType: buf[25] };
}

function webpInfo(url: string): { width: number; height: number } {
  const buf = readFileSync(pathOf(url));
  expect(buf.toString("ascii", 0, 4)).toBe("RIFF");
  expect(buf.toString("ascii", 8, 12)).toBe("WEBP");
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  }
  if (chunk === "VP8 ") {
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === "VP8L") {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  throw new Error(`未知 WebP 块: ${chunk}`);
}

describe("2D 素材契约", () => {
  it("清单中的每个素材 URL 都指向存在的文件", () => {
    const missing = allBattleAssetUrls.filter((url) => !existsSync(pathOf(url)));
    expect(missing, `缺失素材: ${missing.join(", ")}`).toEqual([]);
  });

  it("每个技能都有专属图标(不得回退到 fallback)", () => {
    const missing = skills
      .map((s) => s.id)
      .filter((id) => {
        const url = (skillIconUrls as Record<string, string>)[id];
        return !url || url === skillIconUrls.fallback;
      });
    expect(missing, `缺少专属图标的技能: ${missing.join(", ")}`).toEqual([]);
  });

  it("每个单位都有战斗小人与头像,且尺寸/通道符合约定", () => {
    for (const unit of units) {
      const sprite = (unitSpriteUrls as Record<string, string>)[unit.id];
      const portrait = (unitPortraitUrls as Record<string, string>)[unit.id];
      expect(sprite, `${unit.id} 缺少战斗小人`).toBeTruthy();
      expect(portrait, `${unit.id} 缺少头像`).toBeTruthy();
      const s = pngInfo(sprite);
      expect(s, `${unit.id} 战斗小人应为 256x256 RGBA`).toMatchObject({ width: 256, height: 256, colorType: 6 });
      const p = pngInfo(portrait);
      expect(p, `${unit.id} 头像应为 320x320`).toMatchObject({ width: 320, height: 320 });
    }
  });

  it("技能/UI 图标统一为 128x128 PNG", () => {
    const icons = [...Object.values(skillIconUrls), ...Object.values(uiIconUrls)];
    for (const url of icons) {
      expect(pngInfo(url), `图标尺寸不对: ${url}`).toMatchObject({ width: 128, height: 128 });
    }
  });

  it("序列帧特效为 WebP 且宽度可被 8 整除(逐帧切片不产生小数帧宽)", () => {
    for (const url of Object.values(generatedEffectSheetUrls)) {
      expect(url.endsWith(".webp"), `序列帧应为 WebP: ${url}`).toBe(true);
      const { width, height } = webpInfo(url);
      expect(width % 8, `序列帧宽度应为 8 的整数倍: ${url} (${width}x${height})`).toBe(0);
      expect(width / 8).toBeGreaterThanOrEqual(200);
    }
  });

  it("关卡背景均为 1672x941 WebP,且每关都有对应清单项", () => {
    for (const level of levels) {
      const id = level.backgroundId;
      expect(!!id && id in battleBackgroundUrls, `${level.id} 的 backgroundId 不在清单`).toBe(true);
    }
    for (const url of Object.values(battleBackgroundUrls)) {
      expect(url.endsWith(".webp"), `背景应为 WebP: ${url}`).toBe(true);
      expect(webpInfo(url), `背景尺寸不对: ${url}`).toEqual({ width: 1672, height: 941 });
    }
  });

  it("地形贴图 5 种齐全且为 144x144 PNG", () => {
    expect(Object.keys(terrainTextureUrls).sort()).toEqual(["fire", "ground", "obstacle", "trap", "wall"]);
    for (const url of Object.values(terrainTextureUrls)) {
      expect(pngInfo(url)).toMatchObject({ width: 144, height: 144 });
    }
  });
});
