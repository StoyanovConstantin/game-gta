import { describe, expect, it } from 'vitest';
import { Rng } from '../core/rng';
import type { CityRoad } from './city';
import { buildLaneGraph, laneAngle, lanePoint, nextLane, nextTrafficLane } from './lanes';

function roads(positions: number[], axis: 'v' | 'h', width = 10): CityRoad[] {
  return positions.map((pos) => ({ axis, pos, width, major: false }));
}

describe('lane graph', () => {
  const graph = buildLaneGraph(roads([0, 100], 'v'), roads([0, 100], 'h'));

  it('creates two directed lanes per road segment', () => {
    // 2 vertical roads x 1 segment x 2 directions + 2 horizontal x 1 x 2.
    expect(graph.edges).toHaveLength(8);
    expect(graph.nodes).toHaveLength(4);
  });

  it('keeps right-hand traffic offsets', () => {
    const south = graph.edges.find(
      (edge) => edge.axis === 'v' && edge.dirY === 1 && edge.lanePos === 0 - 2.5,
    );
    const north = graph.edges.find(
      (edge) => edge.axis === 'v' && edge.dirY === -1 && edge.lanePos === 0 + 2.5,
    );
    const east = graph.edges.find(
      (edge) => edge.axis === 'h' && edge.dirX === 1 && edge.lanePos === 0 + 2.5,
    );
    const west = graph.edges.find(
      (edge) => edge.axis === 'h' && edge.dirX === -1 && edge.lanePos === 0 - 2.5,
    );

    expect(south).toBeDefined();
    expect(north).toBeDefined();
    expect(east).toBeDefined();
    expect(west).toBeDefined();
  });

  it('maps distance along the lane to world space', () => {
    const edge = graph.edges.find((item) => item.axis === 'v' && item.dirY === 1)!;
    const mid = lanePoint(graph, edge.id, edge.length / 2);

    expect(mid.x).toBeCloseTo(edge.lanePos, 6);
    expect(mid.y).toBeCloseTo(50, 6);
    expect(laneAngle(graph, edge.id)).toBeCloseTo(Math.PI / 2, 6);
  });

  it('never immediately reverses direction while a turn exists', () => {
    const rng = new Rng(7);
    const edge = graph.edges[0]!;

    for (let i = 0; i < 50; i++) {
      const next = graph.edges[nextLane(graph, edge.id, rng)]!;
      expect(next.id).not.toBe(edge.id);
      expect(next.nodeFrom).toBe(edge.nodeTo);
    }
  });

  it('lets NPC traffic only go straight or turn right', () => {
    const wide = buildLaneGraph(roads([0, 100, 200, 300], 'v'), roads([0, 100, 200, 300], 'h'));
    const rng = new Rng(19);

    for (const edge of wide.edges) {
      for (let i = 0; i < 12; i++) {
        const nextId = nextTrafficLane(wide, edge.id, rng);
        if (nextId < 0) continue;
        const next = wide.edges[nextId]!;
        if (next.axis === edge.axis) {
          expect(next.dirX * edge.dirX + next.dirY * edge.dirY).toBeGreaterThan(0.9);
        } else {
          expect(next.dirX).toBeCloseTo(-edge.dirY, 6);
          expect(next.dirY).toBeCloseTo(edge.dirX, 6);
        }
      }
    }
  });

  it('routes around a junction in either direction', () => {
    const wide = buildLaneGraph(roads([0, 100, 200], 'v'), roads([0, 100, 200], 'h'));
    const rng = new Rng(11);
    let edgeId = 0;
    let turns = 0;
    let previous = -1;

    for (let i = 0; i < 40; i++) {
      const edge = wide.edges[edgeId]!;
      const next = nextLane(wide, edgeId, rng);
      expect(wide.edges[next]!.nodeFrom).toBe(edge.nodeTo);
      if (wide.edges[next]!.axis !== edge.axis) turns++;
      expect(next).not.toBe(previous);
      previous = edgeId;
      edgeId = next;
    }

    expect(turns).toBeGreaterThan(0);
  });
});
