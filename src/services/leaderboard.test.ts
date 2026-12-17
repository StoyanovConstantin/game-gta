import { describe, expect, it } from 'vitest';
import { FakePlatform } from '../test/fakePlatform';
import { LeaderboardService } from './leaderboard';
import { SaveService } from './save';

async function saveWithBest(platform: FakePlatform, bestCash: number): Promise<SaveService> {
  platform.cloudData = {
    cash: 0,
    runs: 1,
    best: { cash: bestCash, deliveries: 2, combo: 2 },
  };
  const save = new SaveService(platform);
  await save.load();
  return save;
}

describe('leaderboard service', () => {
  it('builds a sorted local board around the player', async () => {
    const platform = new FakePlatform();
    const save = await saveWithBest(platform, 5000);
    const board = new LeaderboardService(platform, save);

    const data = await board.load();

    expect(data.source).toBe('local');
    expect(data.playerScore).toBe(5000);
    expect(data.rows).toHaveLength(10);
    expect(data.playerRank).toBe(6);
    expect(data.rows.find((row) => row.isPlayer)?.score).toBe(5000);

    for (let i = 1; i < data.rows.length; i++) {
      expect(data.rows[i - 1]!.score).toBeGreaterThanOrEqual(data.rows[i]!.score);
    }
  });

  it('uses platform entries when the SDK has a board', async () => {
    const platform = new FakePlatform('yandex');
    const save = await saveWithBest(platform, 5000);
    platform.board = {
      entries: [
        { rank: 1, name: 'NEO', score: 9000, isPlayer: false },
        { rank: 2, name: 'Tester', score: 5000, isPlayer: true },
      ],
      playerRank: 2,
      available: true,
    };

    const data = await new LeaderboardService(platform, save).load();

    expect(data.source).toBe('platform');
    expect(data.playerRank).toBe(2);
    expect(data.rows).toHaveLength(2);
  });

  it('does not submit scores for guests but still stores the stat', async () => {
    const platform = new FakePlatform();
    const save = await saveWithBest(platform, 0);
    const board = new LeaderboardService(platform, save);

    expect(await board.submit(1234)).toBe(false);
    expect(platform.submitted).toHaveLength(0);
    expect(platform.stats[platform.stats.length - 1]).toEqual({ best_cash: 1234 });
  });

  it('rate-limits authorised submissions', async () => {
    const platform = new FakePlatform('yandex');
    platform.authorized = true;
    const save = await saveWithBest(platform, 0);
    let now = 50_000;
    const board = new LeaderboardService(platform, save, () => now);

    expect(await board.submit(1000)).toBe(true);
    expect(await board.submit(2000)).toBe(false);
    expect(platform.submitted).toEqual([{ name: 'best_cash', score: 1000 }]);

    now += 2000;
    expect(await board.submit(2000)).toBe(true);
    expect(platform.submitted).toHaveLength(2);
  });

  it('submits the saved best after login', async () => {
    const platform = new FakePlatform('yandex');
    platform.loginResult = true;
    const save = await saveWithBest(platform, 4321);
    const board = new LeaderboardService(platform, save);

    expect(await board.login()).toBe(true);
    expect(save.isAuthorized).toBe(true);
    expect(platform.submitted[platform.submitted.length - 1]).toEqual({
      name: 'best_cash',
      score: 4321,
    });
  });
});
