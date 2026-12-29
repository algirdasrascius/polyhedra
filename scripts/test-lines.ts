// Checks the drawn strips: every end on an edge is centered on the edge's midpoint, its cap lies
// along the edge, and the strip leaves the edge at 90 degrees.
import { edgeNormal, endPath, ribbon, throughPath } from '../src/lines';
import type { P2, Path } from '../src/lines';

const L = 1;
let bad = 0;
let ends = 0;
const near = (a: number, b: number, eps: number) => Math.abs(a - b) < eps;

function checkEnd(n: number, k: number, path: Path, atStart: boolean, label: string) {
  ends++;
  const pos = ribbon(path, 0.25, 0).getAttribute('position');
  const [u0, u1] = edgeNormal(n, k);
  const apothem = L / (2 * Math.tan(Math.PI / n));
  const along = (i: number) => pos.getX(i) * u0 + pos.getY(i) * u1; // distance from the center towards the edge
  const across = (i: number) => -pos.getX(i) * u1 + pos.getY(i) * u0;
  const cap = atStart ? [0, 1] : [pos.count - 2, pos.count - 1];
  const errs: string[] = [];
  if (!cap.every((i) => near(along(i), apothem, 1e-6))) errs.push('cap is not on the edge');
  if (!near(across(cap[0]) + across(cap[1]), 0, 1e-6)) errs.push('not centered on the midpoint');
  const dir: P2 = atStart ? path.startDir : path.endDir;
  if (!near(Math.abs(dir[0] * u0 + dir[1] * u1), 1, 1e-12)) errs.push('direction is not normal to the edge');
  // the curve itself: extrapolate the slope of its first two chords to the edge
  const pts = atStart ? path.points : [...path.points].reverse();
  if (pts.length > 2) {
    const slope = (i: number) => {
      const [dx, dy] = [pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]];
      return (Math.atan2(-dx * u1 + dy * u0, -(dx * u0 + dy * u1)) * 180) / Math.PI;
    };
    const angle = 1.5 * slope(0) - 0.5 * slope(1);
    if (!near(angle, 0, 0.5)) errs.push(`curve is ${angle.toFixed(2)} degrees off`);
  }
  if (errs.length) {
    bad++;
    console.log(`${label}: ${errs.join('; ')}`);
  }
}

// line ends must look the same on every face
const depths = [3, 4, 5, 6, 8, 10].map((n) => {
  const [[ax, ay], [bx, by]] = endPath(n, L, 0).points;
  return Math.hypot(ax - bx, ay - by);
});
if (depths.some((d) => !near(d, depths[0], 1e-9))) {
  bad++;
  console.log(`line ends differ in length: ${depths}`);
}

for (const n of [3, 4, 5, 6, 8, 10])
  for (let j = 0; j < n; j++) {
    checkEnd(n, j, endPath(n, L, j), true, `${n}-gon, end at ${j}`);
    for (let k = 0; k < n; k++) {
      if (k === j) continue;
      const path = throughPath(n, L, j, k);
      checkEnd(n, j, path, true, `${n}-gon, ${j} to ${k}, start`);
      checkEnd(n, k, path, false, `${n}-gon, ${j} to ${k}, end`);
    }
  }
console.log(bad ? `${bad} of ${ends} ends wrong` : `all ${ends} line ends are perpendicular`);
process.exitCode = bad ? 1 : 0;
