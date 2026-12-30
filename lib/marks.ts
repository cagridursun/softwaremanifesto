/**
 * The twelve figures of the "front row": one plain mark per principle, drawn from its idea.
 * viewBox 0 0 48 96, a single path with the even-odd fill rule. Used in the hero, the principle
 * bar, principle pages, Open Graph images and share cards.
 */
export const MARK_VIEWBOX = { width: 48, height: 96 };

export const MARKS: string[] = [
  'M12 0h24v96H12z', // 1 value: whole
  'M12 48h24v48H12zM12 28h24v12H12zM12 0h24v20H12z', // 2 future: still going
  'M8 0h8v96H8zM20 0h8v96h-8zM32 0h8v96h-8z', // 3 gains: shared equally
  'M12 0h24v32H12zM12 64h24v32H12z', // 4 rest: the middle third is off
  'M4 0h40v22H4zM8 30h12v66H8zM28 30h12v66H28z', // 5 evaluation: the same beam for everyone
  'M8 64h11V32h10V0h11v96H8z', // 6 learning tools: steps
  'M10 0h28v11H10zM10 17h28v11H10zM10 34h28v11H10zM10 51h28v11H10zM10 68h28v11H10zM10 85h28v11H10z', // 7 education: layers
  'M6 0h16v96H6zM28 52h14v44H28z', // 8 entry: senior and junior
  'M10 40h16V0h12v96H10z', // 9 a say: raised hand
  'M16 0h16v76h14v20H2V76h14z', // 10 responsibility: footing
  'M10 0h28v96H10zM17 20v34h14V20z', // 11 privacy: covered window
  'M6 0h10v84h16V0h10v96H6z', // 12 open source: open top
];

/** Mark of a principle number; archived texts with more principles fall back to the plain figure. */
export function markPath(no: number): string {
  return MARKS[no - 1] ?? MARKS[0];
}

/** Uneven lower and upper edges of the banner cloth, viewBox 0 0 1200 12. */
export const CLOTH_X = [0, 150, 250, 350, 450, 550, 650, 750, 850, 950, 1050, 1200];
const BOTTOM = [1, 8, 3, 11, 4, 10, 2, 9, 4, 12, 3, 7];
const TOP = [9, 3, 7, 1, 5, 2, 8, 1, 6, 4, 8, 2];
const line = (y: number[]) => CLOTH_X.map((x, i) => `${x},${y[i]}`).join(' ');
export const CLOTH_TOP = `${line(TOP)} 1200,12 0,12`;
export const CLOTH_BOTTOM = `0,0 1200,0 ${CLOTH_X.map((x, i) => `${x},${BOTTOM[i]}`).reverse().join(' ')}`;
