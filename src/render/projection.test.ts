import { describe, expect, it } from 'vitest';
import { COS_PITCH, HEIGHT_K, project, screenToWorld, SIN_PITCH, SPRITE_Y_STRETCH } from './projection';

const view = { x: 10, y: 20, zoom: 16, cx: 400, cy: 300 };

describe('projection', () => {
  it('maps the camera center to the screen anchor', () => {
    expect(project(view, view.x, view.y, 0)).toEqual({ x: 400, y: 300 });
  });

  it('scales ground distance by zoom', () => {
    const east = project(view, view.x + 10, view.y, 0);
    expect(east.x).toBeCloseTo(400 + 160, 6);
    expect(east.y).toBeCloseTo(300, 6);
  });

  it('lifts height up the screen by HEIGHT_K', () => {
    const raised = project(view, view.x, view.y, 10);
    expect(raised.y).toBeCloseTo(300 - 10 * 16 * HEIGHT_K, 6);
    expect(raised.y).toBeLessThan(300);
  });

  it('round-trips through screenToWorld', () => {
    const point = project(view, view.x + 13, view.y - 7, 0);
    const world = screenToWorld(view, point.x, point.y, 0);
    expect(world.x).toBeCloseTo(view.x + 13, 6);
    expect(world.y).toBeCloseTo(view.y - 7, 6);
  });

  it('uses a 70 degree pitch', () => {
    expect(HEIGHT_K).toBeCloseTo(0.36397, 4);
    expect(SPRITE_Y_STRETCH).toBeCloseTo(1.06418, 4);
    expect(SIN_PITCH).toBeCloseTo(0.93969, 4);
    expect(COS_PITCH).toBeCloseTo(0.34202, 4);
    expect(SIN_PITCH * SPRITE_Y_STRETCH).toBeCloseTo(1, 6);
  });
});
