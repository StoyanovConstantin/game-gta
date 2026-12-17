import type { Rng } from '../core/rng';
import type { CityRoad } from './city';

/**
 * Lane graph derived from the road grid. One directed lane per road direction,
 * offset to the right-hand side of the road (GTA-style right-hand traffic).
 *
 * Nodes are intersections. An edge runs between two adjacent intersections and
 * always stores its travel direction (`from` -> `to`), so `lanePoint(edge, s)`
 * is enough to place a car.
 */
export interface LaneEdge {
  id: number;
  /** 'v' runs north-south at x = lanePos, 'h' runs west-east at y = lanePos. */
  axis: 'v' | 'h';
  /** Lane centre: x for 'v', y for 'h'. */
  lanePos: number;
  /** Travel start and end along the axis. */
  from: number;
  to: number;
  length: number;
  nodeFrom: number;
  nodeTo: number;
  major: boolean;
  dirX: number;
  dirY: number;
}

export interface LaneNode {
  id: number;
  x: number;
  y: number;
  edges: number[];
}

export interface LaneGraph {
  nodes: LaneNode[];
  edges: LaneEdge[];
  roadsV: number;
  roadsH: number;
}

function addEdge(
  graph: LaneGraph,
  axis: 'v' | 'h',
  lanePos: number,
  from: number,
  to: number,
  nodeFrom: number,
  nodeTo: number,
  major: boolean,
  dirX: number,
  dirY: number,
): void {
  const id = graph.edges.length;
  graph.edges.push({
    id,
    axis,
    lanePos,
    from,
    to,
    length: Math.abs(to - from),
    nodeFrom,
    nodeTo,
    major,
    dirX,
    dirY,
  });
  graph.nodes[nodeFrom]!.edges.push(id);
  graph.nodes[nodeTo]!.edges.push(id);
}

/** Builds the directed lane graph from the already generated road grid. */
export function buildLaneGraph(roadsV: readonly CityRoad[], roadsH: readonly CityRoad[]): LaneGraph {
  const nodes: LaneNode[] = [];

  for (let j = 0; j < roadsH.length; j++) {
    for (let i = 0; i < roadsV.length; i++) {
      nodes.push({
        id: j * roadsV.length + i,
        x: roadsV[i]!.pos,
        y: roadsH[j]!.pos,
        edges: [],
      });
    }
  }

  const graph: LaneGraph = { nodes, edges: [], roadsV: roadsV.length, roadsH: roadsH.length };
  const nodeId = (i: number, j: number): number => j * roadsV.length + i;

  for (let i = 0; i < roadsV.length; i++) {
    const road = roadsV[i]!;
    const offset = road.width / 4;
    for (let j = 0; j < roadsH.length - 1; j++) {
      const from = roadsH[j]!.pos;
      const to = roadsH[j + 1]!.pos;

      // Southbound (+Y) keeps to the west side; northbound to the east side.
      addEdge(graph, 'v', road.pos - offset, from, to, nodeId(i, j), nodeId(i, j + 1), road.major, 0, 1);
      addEdge(graph, 'v', road.pos + offset, to, from, nodeId(i, j + 1), nodeId(i, j), road.major, 0, -1);
    }
  }

  for (let j = 0; j < roadsH.length; j++) {
    const road = roadsH[j]!;
    const offset = road.width / 4;
    for (let i = 0; i < roadsV.length - 1; i++) {
      const from = roadsV[i]!.pos;
      const to = roadsV[i + 1]!.pos;

      // Eastbound (+X) keeps to the south side; westbound to the north side.
      addEdge(graph, 'h', road.pos + offset, from, to, nodeId(i, j), nodeId(i + 1, j), road.major, 1, 0);
      addEdge(graph, 'h', road.pos - offset, to, from, nodeId(i + 1, j), nodeId(i, j), road.major, -1, 0);
    }
  }

  return graph;
}

export function lanePoint(graph: LaneGraph, edgeId: number, s: number): { x: number; y: number } {
  const edge = graph.edges[edgeId];
  if (!edge) return { x: 0, y: 0 };
  const t = edge.length > 0 ? Math.max(0, Math.min(1, s / edge.length)) : 0;
  const along = edge.from + (edge.to - edge.from) * t;
  return edge.axis === 'v' ? { x: edge.lanePos, y: along } : { x: along, y: edge.lanePos };
}

export function laneAngle(graph: LaneGraph, edgeId: number): number {
  const edge = graph.edges[edgeId];
  if (!edge) return 0;
  return Math.atan2(edge.dirY, edge.dirX);
}

/**
 * NPC traffic only goes straight or turns right ("far corner" rule in screen
 * coordinates): north→east, south→west, west→north, east→south.
 */
export function nextTrafficLane(graph: LaneGraph, edgeId: number, rng: Rng): number {
  const edge = graph.edges[edgeId];
  if (!edge) return edgeId;

  const node = graph.nodes[edge.nodeTo];
  if (!node) return edgeId;

  const outgoing = node.edges.filter((id) => graph.edges[id]?.nodeFrom === node.id);
  if (outgoing.length === 0) return edgeId;

  const straight = outgoing.find((id) => {
    const other = graph.edges[id]!;
    return other.axis === edge.axis && other.dirX * edge.dirX + other.dirY * edge.dirY > 0.9;
  });
  const right = outgoing.find((id) => {
    const other = graph.edges[id]!;
    return (
      Math.abs(other.dirX - -edge.dirY) < 1e-6 &&
      Math.abs(other.dirY - edge.dirX) < 1e-6
    );
  });

  if (straight !== undefined && right !== undefined) {
    return rng.chance(0.62) ? straight : right;
  }
  if (straight !== undefined) return straight;
  if (right !== undefined) return right;

  // No straight/right at the map edge: the caller recycles the car elsewhere
  // instead of allowing a left turn or U-turn.
  return -1;
}

/** Picks the next lane at the end of `edgeId`, preferring to go straight. */
export function nextLane(graph: LaneGraph, edgeId: number, rng: Rng): number {
  const edge = graph.edges[edgeId];
  if (!edge) return edgeId;

  const node = graph.nodes[edge.nodeTo];
  if (!node) return edgeId;

  const outgoing = node.edges.filter((id) => graph.edges[id]?.nodeFrom === node.id);
  const reverse = outgoing.find((id) => {
    const other = graph.edges[id];
    return other !== undefined && other.nodeTo === edge.nodeFrom && other.axis === edge.axis;
  });

  const candidates = outgoing.filter((id) => id !== reverse);
  if (candidates.length === 0) return reverse ?? edgeId;

  const straight = candidates.find((id) => {
    const other = graph.edges[id]!;
    return other.axis === edge.axis && other.dirX * edge.dirX + other.dirY * edge.dirY > 0.9;
  });

  if (straight !== undefined && rng.chance(0.62)) return straight;
  return rng.pick(candidates);
}
