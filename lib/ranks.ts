export type RankLayout = { path: string; last: string; height: number; density: 'wide' | 'medium' | 'fine'; perStroke: number };

const LIMIT = 1728;

/**
 * Geometry of the ranks behind the front row: one plain stroke per signature. Position and height
 * come from the order alone, never from anything about the person who signed.
 */
export function rankLayout(signatures: number): RankLayout | null {
  if (signatures < 1) return null;
  const perStroke = signatures > LIMIT ? 12 * Math.ceil(signatures / (LIMIT * 12)) : 1;
  const strokes = Math.ceil(signatures / perStroke);
  const [perRank, pitch, density] = strokes <= 72 ? ([12, 46, 'wide'] as const) : strokes <= 288 ? ([24, 24, 'medium'] as const) : ([72, 12, 'fine'] as const);
  const unit = 1200 / perRank;
  const parts: string[] = [];
  for (let i = 0; i < strokes; i++) {
    const rank = Math.floor(i / perRank);
    const x = ((i % perRank) + 0.5) * unit + (rank % 2 ? 0.14 : -0.14) * unit;
    const base = (rank + 1) * pitch - 4;
    const height = pitch * (0.52 + ((7 * i) % 5) * 0.065);
    parts.push(`M${x.toFixed(1)} ${base.toFixed(1)}V${(base - height).toFixed(1)}`);
  }
  return { path: parts.slice(0, -1).join(''), last: parts[parts.length - 1], height: Math.ceil(strokes / perRank) * pitch, density, perStroke };
}
