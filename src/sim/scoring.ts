import { SCORING } from '../content/balance';

export interface DeliveryReward {
  cash: number;
  base: number;
  bonus: number;
  style: boolean;
}

/** Base courier pay plus the Style Bonus; the order-bar multiplier is applied in stepSim. */
export function deliveryReward(speed: number): DeliveryReward {
  const style = speed >= SCORING.styleSpeed;
  const base = SCORING.cashPerDelivery;
  const cash = Math.round(base * (style ? SCORING.styleBonus : 1));
  return { cash, base, bonus: cash - base, style };
}
