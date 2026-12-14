import * as THREE from 'three';
import { generatedEffectSheetUrls } from '../pixi/AssetManifest';
import { sculptFigure, type Figure } from './Figure';

export type Effect = keyof typeof generatedEffectSheetUrls;

/** The geometry and source sheets are shared. Each actor owns its pose and paint. */
export class Assets {
  private figures = new Map<string, Figure>();
  private sheets = new Map<Effect, THREE.Texture>();

  async load(progress: (fraction: number) => void): Promise<void> {
    const loader = new THREE.TextureLoader();
    const keys = Object.keys(generatedEffectSheetUrls) as Effect[];
    // Settle outstanding loads before the startup error handler disposes the cache.
    const results = await Promise.allSettled(keys.map(async (key) => {
      const sheet = await loader.loadAsync(generatedEffectSheetUrls[key]);
      sheet.colorSpace = THREE.SRGBColorSpace;
      sheet.repeat.x = 1 / 8;
      this.sheets.set(key, sheet);
      progress(this.sheets.size / keys.length);
    }));
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  }

  sheet(key: Effect): THREE.Texture { return this.sheets.get(key)!.clone(); }

  figure(id: string): Figure {
    if (!this.figures.has(id)) this.figures.set(id, sculptFigure(id));
    return this.figures.get(id)!;
  }

  dispose(): void {
    this.figures.forEach((parts) => Object.values(parts).forEach((part) => part?.dispose()));
    this.figures.clear();
    this.sheets.forEach((sheet) => sheet.dispose());
    this.sheets.clear();
  }
}
