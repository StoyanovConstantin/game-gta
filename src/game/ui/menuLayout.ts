export interface MenuLayout {
  compact: boolean;
  titleSize: number;
  titleY: number;
  playY: number;
  /** Upgrades (left) and leaderboard (right). */
  upgradesY: number;
  leaderboardY: number;
  /** Settings (left) and showcase (right). */
  settingsY: number;
  showcaseY: number;
  footerY: number;
  /** Horizontal offset of each pair from the screen centre. */
  secondaryX: number;
}

export const MENU_BUTTON_HEIGHT = 68;
export const MENU_SECONDARY_HEIGHT = 58;
export const MENU_SECONDARY_WIDTH = 196;

/**
 * Pure layout math so it can be tested at every reference resolution
 * (1280×720 desktop, 844×390 landscape phone, 1024×768 tablet).
 * Secondary actions form two rows of two; the primary Play button stays centred.
 */
export function computeMenuLayout(width: number, height: number): MenuLayout {
  const compact = height < 560;

  const titleSize = Math.round(Math.min(width * 0.072, height * (compact ? 0.105 : 0.125), 74));
  const titleY = height * (compact ? 0.18 : 0.29);

  const playY = height * (compact ? 0.4 : 0.52);
  const row1Y = playY + (compact ? 64 : 78);
  const row2Y = row1Y + (compact ? 60 : 72);

  return {
    compact,
    titleSize,
    titleY,
    playY,
    upgradesY: row1Y,
    leaderboardY: row1Y,
    settingsY: row2Y,
    showcaseY: row2Y,
    footerY: height - 14,
    secondaryX: Math.min(112, width * 0.18),
  };
}
