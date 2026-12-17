import { describe, expect, it } from 'vitest';
import {
  computeMenuLayout,
  MENU_BUTTON_HEIGHT,
  MENU_SECONDARY_HEIGHT,
  MENU_SECONDARY_WIDTH,
} from './menuLayout';

const RESOLUTIONS = [
  { w: 1280, h: 720, name: 'desktop 16:9' },
  { w: 1920, h: 1080, name: 'desktop full-hd' },
  { w: 1024, h: 768, name: 'tablet 4:3' },
  { w: 844, h: 390, name: 'phone landscape' },
  { w: 960, h: 600, name: 'small laptop' },
  { w: 667, h: 375, name: 'small phone landscape' },
];

describe('menu layout', () => {
  it.each(RESOLUTIONS)('keeps every control on screen at $name', ({ w, h }) => {
    const layout = computeMenuLayout(w, h);

    expect(layout.playY - MENU_BUTTON_HEIGHT / 2).toBeGreaterThan(
      layout.titleY + layout.titleSize * 0.78,
    );
    expect(layout.playY + MENU_BUTTON_HEIGHT / 2).toBeLessThan(h);

    // Row 1: upgrades + leaderboard.
    expect(layout.leaderboardY).toBe(layout.upgradesY);
    expect(layout.upgradesY - MENU_SECONDARY_HEIGHT / 2).toBeGreaterThan(
      layout.playY + MENU_BUTTON_HEIGHT / 2,
    );

    // Row 2: settings + showcase.
    expect(layout.showcaseY).toBe(layout.settingsY);
    expect(layout.settingsY - MENU_SECONDARY_HEIGHT / 2).toBeGreaterThan(
      layout.upgradesY + MENU_SECONDARY_HEIGHT / 2,
    );

    // Row 2 stays above the footer.
    expect(layout.showcaseY + MENU_SECONDARY_HEIGHT / 2).toBeLessThan(h - 20);

    // Both columns fit horizontally.
    expect(w / 2 + layout.secondaryX + MENU_SECONDARY_WIDTH / 2).toBeLessThan(w);
    expect(w / 2 - layout.secondaryX - MENU_SECONDARY_WIDTH / 2).toBeGreaterThan(0);

    expect(layout.titleSize).toBeGreaterThanOrEqual(24);
    expect(layout.titleY - layout.titleSize / 2).toBeGreaterThan(0);
  });

  it('switches to the compact layout on short screens', () => {
    expect(computeMenuLayout(844, 390).compact).toBe(true);
    expect(computeMenuLayout(1280, 720).compact).toBe(false);
    expect(computeMenuLayout(844, 390).titleSize).toBeLessThan(computeMenuLayout(1280, 720).titleSize);
  });
});
