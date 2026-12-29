// Shapes of the line pieces drawn on a face, in the plane of the face.
//
// The face is a regular n-gon centered on the origin with vertex 0 on the +x axis.
// Every piece meets its edges at their midpoints and at exactly 90 degrees.

import * as THREE from 'three';

export type P2 = [number, number];

/** Center line of a piece with the exact travel directions at both ends. */
export interface Path {
  points: P2[];
  startDir: P2;
  endDir: P2;
}

const STEPS = 32;

/** Unit vector from the center of an n-gon to the midpoint of edge k: the edge's outward normal. */
export function edgeNormal(n: number, k: number): P2 {
  const a = (2 * Math.PI * (k + 0.5)) / n;
  return [Math.cos(a), Math.sin(a)];
}

const times = ([x, y]: P2, s: number): P2 => [x * s, y * s];

/** Piece joining edges j and k. */
export function throughPath(n: number, edgeLen: number, j: number, k: number): Path {
  const apothem = edgeLen / (2 * Math.tan(Math.PI / n));
  const u = edgeNormal(n, j);
  const v = edgeNormal(n, k);
  const points = n === 3 ? cornerArc(edgeLen, u, v) : bezier(apothem, u, v, Math.min(Math.abs(j - k), n - Math.abs(j - k)) === 1 ? 0.5 : 0.6);
  return { points, startDir: times(u, -1), endDir: v };
}

/**
 * Radii of a line end's circles in edge lengths, the same on every face. The outline touches the edge.
 * The size is limited by triangles: there the circle covers part of a passing line, but about half
 * of that line's width stays visible.
 */
export const END_RADII = { outline: 0.185, color: 0.15, dot: 0.052 };

/** Piece from edge k straight to the line end, the same on every face; the last point is the center of the dot. */
export function endPath(n: number, edgeLen: number, k: number): Path {
  const apothem = edgeLen / (2 * Math.tan(Math.PI / n));
  const u = edgeNormal(n, k);
  return { points: [times(u, apothem), times(u, apothem - END_RADII.outline * edgeLen)], startDir: times(u, -1), endDir: times(u, -1) };
}

/** Triangle: circular arc around the vertex between the two edges. */
function cornerArc(edgeLen: number, u: P2, v: P2): P2[] {
  const circumradius = edgeLen / Math.sqrt(3);
  const corner: P2 = times([u[0] + v[0], u[1] + v[1]], circumradius); // |u + v| = 1 for a triangle
  const apothem = circumradius / 2;
  const from = Math.atan2(u[1] * apothem - corner[1], u[0] * apothem - corner[0]);
  const to = Math.atan2(v[1] * apothem - corner[1], v[0] * apothem - corner[0]);
  const sweep = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return Array.from({ length: STEPS + 1 }, (_, i): P2 => {
    const a = from + (sweep * i) / STEPS;
    return [corner[0] + (edgeLen / 2) * Math.cos(a), corner[1] + (edgeLen / 2) * Math.sin(a)];
  });
}

/** Cubic curve leaving both edges along their normals; `pull` is the handle length relative to the apothem. */
function bezier(apothem: number, u: P2, v: P2, pull: number): P2[] {
  return Array.from({ length: STEPS + 1 }, (_, i): P2 => {
    const t = i / STEPS;
    const s = 1 - t;
    const a = apothem * (s * s * s + 3 * s * s * t * (1 - pull));
    const b = apothem * (t * t * t + 3 * s * t * t * (1 - pull));
    return [a * u[0] + b * v[0], a * u[1] + b * v[1]];
  });
}

/** Flat strip of the given width along a path, at height z. */
export function ribbon({ points, startDir, endDir }: Path, width: number, z: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const h = width / 2;
  const last = points.length - 1;
  points.forEach(([x, y], i) => {
    let dir: P2;
    // exact directions at the ends, so that the end caps lie along the edges
    if (i === 0) dir = startDir;
    else if (i === last) dir = endDir;
    else dir = [points[i + 1][0] - points[i - 1][0], points[i + 1][1] - points[i - 1][1]];
    const [tx, ty] = times(dir, 1 / Math.hypot(...dir));
    pos.push(x - ty * h, y + tx * h, z, x + ty * h, y - tx * h, z);
    if (i > 0) {
      const j = i * 2;
      idx.push(j - 2, j - 1, j, j - 1, j + 1, j);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}
