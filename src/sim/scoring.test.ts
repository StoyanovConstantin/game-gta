import { describe, expect, it } from 'vitest';
import { RUN, SCORING } from '../content/balance';
import { deliveryReward } from './scoring';

describe('delivery reward', () => {
  it('pays base cash without style', () => {
    const reward = deliveryReward(10);
    expect(reward.cash).toBe(SCORING.cashPerDelivery);
    expect(reward.style).toBe(false);
  });

  it('applies the style bonus', () => {
    const reward = deliveryReward(30);
    expect(reward.style).toBe(true);
    expect(reward.cash).toBe(Math.round(SCORING.cashPerDelivery * SCORING.styleBonus));
  });

  it('keeps the timer cap configurable', () => {
    expect(RUN.timePerDelivery).toBeGreaterThan(0);
    expect(RUN.timeCap).toBeGreaterThan(RUN.startTime);
  });
});
