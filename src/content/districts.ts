export type DistrictId = 'strip' | 'docks' | 'heights';

export interface DistrictDef {
  id: DistrictId;
  nameKey: string;
  palette: {
    sky: number;
    ground: number;
    accent: number;
    neon: number;
    /** Block interior (plaza between buildings). */
    plaza: number;
    /** Pavement ring around every block. */
    sidewalk: number;
    /** Park block interior. */
    park: number;
    /** Road asphalt. */
    asphalt: number;
  };
  /** World-space rectangle in meters. */
  bounds: { x: number; y: number; w: number; h: number };
  trafficDensity: number;
}

export const DISTRICTS: readonly DistrictDef[] = [
  {
    id: 'strip',
    nameKey: 'district.strip',
    palette: {
      sky: 0xff7b00,
      ground: 0x231d33,
      accent: 0xff2a85,
      neon: 0x00f0ff,
      plaza: 0x241d36,
      sidewalk: 0x4a4158,
      park: 0x1c3524,
      asphalt: 0x2a2338,
    },
    bounds: { x: 0, y: 0, w: 1200, h: 400 },
    trafficDensity: 1,
  },
  {
    id: 'docks',
    nameKey: 'district.docks',
    palette: {
      sky: 0x1a0b2e,
      ground: 0x1b2233,
      accent: 0x00f0ff,
      neon: 0xff2a85,
      plaza: 0x1d2633,
      sidewalk: 0x3a4653,
      park: 0x1b2f2e,
      asphalt: 0x252b38,
    },
    bounds: { x: 0, y: 400, w: 1200, h: 400 },
    trafficDensity: 0.7,
  },
  {
    id: 'heights',
    nameKey: 'district.heights',
    palette: {
      sky: 0xffd9a0,
      ground: 0x2b2536,
      accent: 0xff7b00,
      neon: 0x39ff88,
      plaza: 0x2b2536,
      sidewalk: 0x50465e,
      park: 0x25402f,
      asphalt: 0x2f2a3d,
    },
    bounds: { x: 0, y: 800, w: 1200, h: 400 },
    trafficDensity: 0.85,
  },
] as const;

export function districtDef(id: DistrictId): DistrictDef {
  return DISTRICTS.find((entry) => entry.id === id) ?? DISTRICTS[0]!;
}

/** Index of the district under a world point; defaults to the start district. */
export function districtAt(x: number, y: number): DistrictId {
  for (const district of DISTRICTS) {
    const b = district.bounds;
    if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return district.id;
  }
  return 'strip';
}
