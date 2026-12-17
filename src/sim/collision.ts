/** 2D collision primitives for the top-down simulation. No engine dependencies. */

export interface Aabb {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Oriented box. `angle` 0 means the length axis points east. */
export interface Obb {
  x: number;
  y: number;
  halfLength: number;
  halfWidth: number;
  angle: number;
}

export interface Contact {
  /** Normal pointing from the static box toward the moving body. */
  nx: number;
  ny: number;
  depth: number;
  /** Approximate contact point in world space. */
  x: number;
  y: number;
}

export interface Impact {
  x: number;
  y: number;
  nx: number;
  ny: number;
  /** Closing speed along the normal, m/s. */
  speed: number;
}

export interface StaticCollider {
  id: number;
  aabb: Aabb;
}

const MAX_CELLS = 512;

function cellKey(cx: number, cy: number): number {
  return (cx + MAX_CELLS) * (MAX_CELLS * 2) + (cy + MAX_CELLS);
}

/**
 * Uniform grid broadphase for static geometry (buildings, walls, parked cars).
 * Query reuses internal buffers: use the result before querying again.
 */
export class StaticGrid {
  readonly cellSize: number;

  private readonly cells = new Map<number, StaticCollider[]>();
  private readonly seen = new Set<number>();
  private readonly queryBuffer: StaticCollider[] = [];
  private colliderCount = 0;

  constructor(cellSize = 20) {
    this.cellSize = cellSize;
  }

  get count(): number {
    return this.colliderCount;
  }

  insert(collider: StaticCollider): void {
    const { minX, minY, maxX, maxY } = collider.aabb;
    const x0 = Math.floor(minX / this.cellSize);
    const x1 = Math.floor(maxX / this.cellSize);
    const y0 = Math.floor(minY / this.cellSize);
    const y1 = Math.floor(maxY / this.cellSize);

    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = cellKey(cx, cy);
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(collider);
      }
    }
    this.colliderCount++;
  }

  query(aabb: Aabb): readonly StaticCollider[] {
    const out = this.queryBuffer;
    out.length = 0;
    this.seen.clear();

    const x0 = Math.floor(aabb.minX / this.cellSize);
    const x1 = Math.floor(aabb.maxX / this.cellSize);
    const y0 = Math.floor(aabb.minY / this.cellSize);
    const y1 = Math.floor(aabb.maxY / this.cellSize);

    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const bucket = this.cells.get(cellKey(cx, cy));
        if (!bucket) continue;
        for (const collider of bucket) {
          if (this.seen.has(collider.id)) continue;
          this.seen.add(collider.id);
          out.push(collider);
        }
      }
    }
    return out;
  }

  clear(): void {
    this.cells.clear();
    this.colliderCount = 0;
  }
}

export function aabbOverlap(a: Aabb, b: Aabb): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function obbToAabb(obb: Obb): Aabb {
  const cos = Math.cos(obb.angle);
  const sin = Math.sin(obb.angle);
  const ex = obb.halfLength * Math.abs(cos) + obb.halfWidth * Math.abs(sin);
  const ey = obb.halfLength * Math.abs(sin) + obb.halfWidth * Math.abs(cos);
  return { minX: obb.x - ex, minY: obb.y - ey, maxX: obb.x + ex, maxY: obb.y + ey };
}

/** Separating axis test. Returns the minimum translation vector, or null. */
export function obbVsAabb(obb: Obb, box: Aabb): Contact | null {
  const cx = (box.minX + box.maxX) * 0.5;
  const cy = (box.minY + box.maxY) * 0.5;
  const hx = (box.maxX - box.minX) * 0.5;
  const hy = (box.maxY - box.minY) * 0.5;

  const cos = Math.cos(obb.angle);
  const sin = Math.sin(obb.angle);
  const dx = obb.x - cx;
  const dy = obb.y - cy;

  let bestDepth = Number.POSITIVE_INFINITY;
  let bestNx = 0;
  let bestNy = 0;

  // Box axes.
  for (let axis = 0; axis < 2; axis++) {
    const ax = axis === 0 ? 1 : 0;
    const ay = axis === 0 ? 0 : 1;

    const dist = Math.abs(dx * ax + dy * ay);
    const rObb = obb.halfLength * Math.abs(cos * ax + sin * ay) + obb.halfWidth * Math.abs(-sin * ax + cos * ay);
    const rBox = hx * Math.abs(ax) + hy * Math.abs(ay);
    const depth = rObb + rBox - dist;
    if (depth <= 0) return null;

    if (depth < bestDepth) {
      bestDepth = depth;
      const sign = dx * ax + dy * ay >= 0 ? 1 : -1;
      bestNx = ax * sign;
      bestNy = ay * sign;
    }
  }

  // OBB axes.
  for (let axis = 0; axis < 2; axis++) {
    const ax = axis === 0 ? cos : -sin;
    const ay = axis === 0 ? sin : cos;

    const dist = Math.abs(dx * ax + dy * ay);
    const rObb = obb.halfLength * Math.abs(cos * ax + sin * ay) + obb.halfWidth * Math.abs(-sin * ax + cos * ay);
    const rBox = hx * Math.abs(ax) + hy * Math.abs(ay);
    const depth = rObb + rBox - dist;
    if (depth <= 0) return null;

    if (depth < bestDepth) {
      bestDepth = depth;
      const sign = dx * ax + dy * ay >= 0 ? 1 : -1;
      bestNx = ax * sign;
      bestNy = ay * sign;
    }
  }

  const radiusAlongNormal =
    obb.halfLength * Math.abs(cos * bestNx + sin * bestNy) +
    obb.halfWidth * Math.abs(-sin * bestNx + cos * bestNy);

  return {
    nx: bestNx,
    ny: bestNy,
    depth: bestDepth,
    x: obb.x - bestNx * radiusAlongNormal,
    y: obb.y - bestNy * radiusAlongNormal,
  };
}

export interface CollisionBody {
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
}

/** A car-like body that can be pushed by another body (player, traffic, police). */
export interface DynamicBody extends CollisionBody {
  halfLength: number;
  halfWidth: number;
  mass: number;
}

function projectRadius(halfLength: number, halfWidth: number, angle: number, ax: number, ay: number): number {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return halfLength * Math.abs(cos * ax + sin * ay) + halfWidth * Math.abs(-sin * ax + cos * ay);
}

/** Separating axis test for two oriented boxes. Normal points from `b` to `a`. */
export function obbVsObb(a: Obb, b: Obb): Contact | null {
  const cosA = Math.cos(a.angle);
  const sinA = Math.sin(a.angle);
  const cosB = Math.cos(b.angle);
  const sinB = Math.sin(b.angle);

  const axes: ReadonlyArray<readonly [number, number]> = [
    [cosA, sinA],
    [-sinA, cosA],
    [cosB, sinB],
    [-sinB, cosB],
  ];

  const dx = a.x - b.x;
  const dy = a.y - b.y;

  let bestDepth = Number.POSITIVE_INFINITY;
  let bestNx = 0;
  let bestNy = 0;

  for (const [ax, ay] of axes) {
    const dist = dx * ax + dy * ay;
    const rA = projectRadius(a.halfLength, a.halfWidth, a.angle, ax, ay);
    const rB = projectRadius(b.halfLength, b.halfWidth, b.angle, ax, ay);
    const depth = rA + rB - Math.abs(dist);
    if (depth <= 0) return null;

    if (depth < bestDepth) {
      bestDepth = depth;
      const sign = dist >= 0 ? 1 : -1;
      bestNx = ax * sign;
      bestNy = ay * sign;
    }
  }

  const rA = projectRadius(a.halfLength, a.halfWidth, a.angle, bestNx, bestNy);
  return {
    nx: bestNx,
    ny: bestNy,
    depth: bestDepth,
    x: a.x - bestNx * rA,
    y: a.y - bestNy * rA,
  };
}

/**
 * Separates two dynamic car bodies and exchanges an impulse.
 * The returned impact speed is the closing speed along the contact normal.
 */
export function collideDynamic(
  a: DynamicBody,
  b: DynamicBody,
  restitution = 0.25,
  friction = 0.12,
): Impact | null {
  const contact = obbVsObb(
    { x: a.x, y: a.y, halfLength: a.halfLength, halfWidth: a.halfWidth, angle: a.angle },
    { x: b.x, y: b.y, halfLength: b.halfLength, halfWidth: b.halfWidth, angle: b.angle },
  );
  if (!contact) return null;

  const invA = a.mass > 0 ? 1 / a.mass : 0;
  const invB = b.mass > 0 ? 1 / b.mass : 0;
  const invTotal = invA + invB;
  if (invTotal <= 0) return null;

  const shareA = invA / invTotal;
  a.x += contact.nx * contact.depth * shareA;
  a.y += contact.ny * contact.depth * shareA;
  b.x -= contact.nx * contact.depth * (1 - shareA);
  b.y -= contact.ny * contact.depth * (1 - shareA);

  const rvx = a.vx - b.vx;
  const rvy = a.vy - b.vy;
  const vn = rvx * contact.nx + rvy * contact.ny;
  if (vn >= 0) return null;

  const impulse = (-(1 + restitution) * vn) / invTotal;
  a.vx += contact.nx * impulse * invA;
  a.vy += contact.ny * impulse * invA;
  b.vx -= contact.nx * impulse * invB;
  b.vy -= contact.ny * impulse * invB;

  // Coulomb friction along the tangent.
  const tx = -contact.ny;
  const ty = contact.nx;
  const vt = rvx * tx + rvy * ty;
  const maxFriction = impulse * friction;
  const frictionImpulse = Math.max(-maxFriction, Math.min(maxFriction, -vt / invTotal));
  a.vx += tx * frictionImpulse * invA;
  a.vy += ty * frictionImpulse * invA;
  b.vx -= tx * frictionImpulse * invB;
  b.vy -= ty * frictionImpulse * invB;

  return { x: contact.x, y: contact.y, nx: contact.nx, ny: contact.ny, speed: -vn };
}

/**
 * Pushes the body out of static geometry and reflects its velocity.
 * Returns the strongest impact of this call (or null when nothing was hit).
 */
export function collideWithWorld(
  body: CollisionBody,
  halfLength: number,
  halfWidth: number,
  grid: StaticGrid,
  restitution = 0.22,
  friction = 0.16,
  iterations = 3,
): Impact | null {
  const obb: Obb = { x: body.x, y: body.y, halfLength, halfWidth, angle: body.angle };
  let strongest: Impact | null = null;

  for (let iteration = 0; iteration < iterations; iteration++) {
    const bounds = obbToAabb(obb);
    const candidates = grid.query(bounds);

    let best: Contact | null = null;
    for (const collider of candidates) {
      if (!aabbOverlap(bounds, collider.aabb)) continue;
      const contact = obbVsAabb(obb, collider.aabb);
      if (contact && (!best || contact.depth > best.depth)) best = contact;
    }

    if (!best) break;

    body.x += best.nx * best.depth;
    body.y += best.ny * best.depth;
    obb.x = body.x;
    obb.y = body.y;

    const vn = body.vx * best.nx + body.vy * best.ny;
    if (vn >= 0) continue;

    // Split velocity into normal and tangential parts (static surface: infinite mass).
    const tvx = body.vx - best.nx * vn;
    const tvy = body.vy - best.ny * vn;

    body.vx = tvx - best.nx * vn * restitution;
    body.vy = tvy - best.ny * vn * restitution;

    body.vx -= tvx * friction;
    body.vy -= tvy * friction;

    const speed = -vn;
    if (!strongest || speed > strongest.speed) {
      strongest = { x: best.x, y: best.y, nx: best.nx, ny: best.ny, speed };
    }
  }

  return strongest;
}
