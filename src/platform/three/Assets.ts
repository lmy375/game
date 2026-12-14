import * as THREE from 'three';
import { generatedEffectSheetUrls, unitPortraitUrls } from '../pixi/AssetManifest';
import { sculptFigure, type Figure } from './Figure';

export type Effect = keyof typeof generatedEffectSheetUrls;
const surfaces = {
  faces: new URL('./textures/faces.webp', import.meta.url).href,
  paving: new URL('./textures/paving.webp', import.meta.url).href,
  relief: new URL('./textures/relief.webp', import.meta.url).href,
  oak: new URL('./textures/oak.webp', import.meta.url).href,
};
type Surface = keyof typeof surfaces;

/** The geometry and source sheets are shared. Each actor owns its pose and paint. */
export class Assets {
  private figures = new Map<string, Figure>();
  private sheets = new Map<Effect, THREE.Texture>();
  private portraits = new Map<string, THREE.Texture>();
  private surfaces = new Map<Surface, THREE.Texture>();

  async load(progress: (fraction: number) => void): Promise<void> {
    const loader = new THREE.TextureLoader();
    const keys = Object.keys(generatedEffectSheetUrls) as Effect[];
    const portraits = Object.entries(unitPortraitUrls);
    const materials = Object.keys(surfaces) as Surface[];
    const loaded = () => progress((this.sheets.size + this.portraits.size + this.surfaces.size) /
      (keys.length + portraits.length + materials.length));
    // Settle outstanding loads before the startup error handler disposes the cache.
    const results = await Promise.allSettled([
      ...materials.map(async (key) => {
        const texture = await loader.loadAsync(surfaces[key]);
        texture.anisotropy = 4;
        if (key === 'relief') texture.channel = 1;
        else texture.colorSpace = THREE.SRGBColorSpace;
        this.surfaces.set(key, texture);
        loaded();
      }),
      ...keys.map(async (key) => {
        const sheet = await loader.loadAsync(generatedEffectSheetUrls[key]);
        sheet.colorSpace = THREE.SRGBColorSpace;
        sheet.repeat.x = 1 / 8;
        this.sheets.set(key, sheet);
        loaded();
      }),
      ...portraits.map(async ([id, url]) => {
        const texture = await loader.loadAsync(url);
        texture.colorSpace = THREE.SRGBColorSpace;
        this.portraits.set(id, texture);
        loaded();
      }),
    ]);
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  }

  sheet(key: Effect): THREE.Texture { return this.sheets.get(key)!.clone(); }
  portrait(id: string): THREE.Texture | null { return this.portraits.get(id) ?? null; }
  surface(id: Surface): THREE.Texture { return this.surfaces.get(id)!; }

  figure(id: string): Figure {
    if (!this.figures.has(id)) this.figures.set(id, sculptFigure(id));
    return this.figures.get(id)!;
  }

  dispose(): void {
    this.figures.forEach((parts) => Object.values(parts).forEach((part) => part?.dispose()));
    this.figures.clear();
    this.sheets.forEach((sheet) => sheet.dispose());
    this.sheets.clear();
    this.portraits.forEach((texture) => texture.dispose()); this.portraits.clear();
    this.surfaces.forEach((texture) => texture.dispose()); this.surfaces.clear();
  }
}
