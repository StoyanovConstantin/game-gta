import Phaser from 'phaser';
import { VisualProvider } from '../../render/visuals';
import { VISUALS_KEY } from '../registry';

/**
 * Creates the visual provider. Placeholder textures are baked after the real
 * atlases are loaded in Preload, so real art can replace them by key.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    const visuals = new VisualProvider(this);
    this.registry.set(VISUALS_KEY, visuals);
    this.scene.start('Preload');
  }
}
