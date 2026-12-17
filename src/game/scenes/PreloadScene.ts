import Phaser from 'phaser';
import { ATLASES } from '../../assets/manifest';
import { VISUAL_KEYS } from '../../content/visuals';
import type { VisualProvider } from '../../render/visuals';
import { VISUALS_KEY } from '../registry';

const FALLBACK_START_MS = 1200;

/**
 * Loads the atlases listed in `src/assets/manifest.ts`, then bakes placeholders
 * for keys that have no real art yet. District atlases stay lazy.
 */
export class PreloadScene extends Phaser.Scene {
  private finished = false;

  constructor() {
    super('Preload');
  }

  preload(): void {
    for (const atlas of ATLASES) {
      if (atlas.json) this.load.atlas(atlas.key, atlas.file, atlas.json);
      else this.load.image(atlas.key, atlas.file);
    }
    this.load.image('ui.logo', 'assets/ui/logo.webp');
  }

  create(): void {
    const visuals = this.registry.get(VISUALS_KEY) as VisualProvider | undefined;
    visuals?.prepare(VISUAL_KEYS);

    const { width, height } = this.scale;

    this.cameras.main.setBackgroundColor('#12081f');

    this.add
      .text(width / 2, height * 0.44, 'SUNSET COURIER\nОПАСНЫЙ ГРУЗ', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ff2a85',
        align: 'center',
      })
      .setOrigin(0.5);

    const barWidth = Math.min(280, width * 0.55);
    this.add.rectangle(width / 2, height * 0.55, barWidth, 4, 0xffffff, 0.12);
    const fill = this.add
      .rectangle(width / 2 - barWidth / 2, height * 0.55, barWidth, 4, 0xff2a85)
      .setOrigin(0, 0.5);
    fill.setScale(0, 1);

    this.tweens.add({
      targets: fill,
      scaleX: 1,
      duration: 420,
      ease: 'Sine.easeInOut',
      onComplete: () => this.finish(),
    });

    // Wall-clock safety net: a throttled tab must not hang on the spinner.
    window.setTimeout(() => this.finish(), FALLBACK_START_MS);
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;

    const requested = new URLSearchParams(window.location.search).get('scene');
    this.scene.start(requested === 'showcase' ? 'Showcase' : 'Menu');
  }
}
