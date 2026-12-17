import type { IPlatform, LeaderboardEntry, LeaderboardSnapshot } from '../platform/types';
import type { SaveService } from './save';

export const LEADERBOARD_NAME = 'best_cash';

export interface LeaderboardData {
  rows: LeaderboardEntry[];
  playerRank: number | null;
  playerScore: number;
  source: 'platform' | 'local';
}

/** Offline benchmark so the board still reads like a board without a backend. */
const LOCAL_BENCH: ReadonlyArray<readonly [string, number]> = [
  ['NEO', 15000],
  ['VEGA', 12400],
  ['RAZOR', 9800],
  ['KIRA', 7600],
  ['MAGNUM', 5900],
  ['SUNSET', 4300],
  ['BOLT', 3100],
  ['ACE', 2200],
  ['NOVA', 1500],
  ['RIDER', 900],
];

function localBoard(playerScore: number, playerName: string): LeaderboardData {
  const entries: LeaderboardEntry[] = LOCAL_BENCH.map(([name, score]) => ({
    rank: 0,
    name,
    score,
    isPlayer: false,
  }));

  if (playerScore > 0) {
    entries.push({ rank: 0, name: playerName, score: playerScore, isPlayer: true });
  }

  entries.sort((a, b) => b.score - a.score);
  entries.forEach((entry, index) => {
    entry.rank = index + 1;
  });

  const top = entries.slice(0, 10);
  const own = entries.find((entry) => entry.isPlayer);
  if (own && !top.includes(own)) top.push(own);

  return {
    rows: top,
    playerRank: own?.rank ?? null,
    playerScore,
    source: 'local',
  };
}

/**
 * Leaderboard facade: platform entries when available, deterministic local
 * benchmark otherwise. Submitting is rate-limited and only for signed-in
 * players (Yandex rule: `setScore` is authorized-only).
 */
export class LeaderboardService {
  private lastSubmitAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly platform: IPlatform,
    private readonly save: SaveService,
    private readonly now: () => number = () => Date.now(),
  ) {}

  get playerScore(): number {
    return this.save.value.best.cash;
  }

  get canLogin(): boolean {
    return this.platform.kind === 'yandex' && !this.save.isAuthorized;
  }

  async load(): Promise<LeaderboardData> {
    const score = this.playerScore;
    let snapshot: LeaderboardSnapshot | null = null;

    try {
      snapshot = await this.platform.getLeaderboard(LEADERBOARD_NAME);
    } catch (error) {
      console.warn('[sunset] leaderboard unavailable', error);
    }

    if (snapshot?.available && snapshot.entries.length > 0) {
      return {
        rows: snapshot.entries,
        playerRank: snapshot.playerRank,
        playerScore: score,
        source: 'platform',
      };
    }

    return localBoard(score, this.save.playerName);
  }

  /** Returns true when the platform accepted the score. */
  async submit(score: number): Promise<boolean> {
    const value = Math.max(0, Math.round(score));
    await this.platform.submitStats({ [LEADERBOARD_NAME]: value });

    if (!this.save.isAuthorized) return false;
    if (this.now() - this.lastSubmitAt < 2_000) return false;

    this.lastSubmitAt = this.now();
    return this.platform.submitLeaderboardScore(LEADERBOARD_NAME, value);
  }

  async login(): Promise<boolean> {
    const ok = await this.save.login();
    if (ok) await this.submit(this.save.value.best.cash);
    return ok;
  }
}
