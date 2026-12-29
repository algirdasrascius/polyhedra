// Topology and geometry of convex polyhedra whose faces are regular polygons
// and whose edges all have the same length.

export type Vec3 = [number, number, number];

export interface Face {
  id: number;
  sides: number;
  /** Vertex indices, counter-clockwise when seen from outside. */
  verts: number[];
  /** edges[k] = edge id between verts[k] and verts[k+1]. */
  edges: number[];
  center: Vec3;
  normal: Vec3;
}

export interface Edge {
  id: number;
  v: [number, number];
  /** The two faces sharing this edge and the local slot of the edge in each. */
  f: [number, number];
  slot: [number, number];
}

export interface Polyhedron {
  /** Centered on the origin, farthest vertex at distance 1. */
  vertices: Vec3[];
  faces: Face[];
  edges: Edge[];
  /** For every vertex: the faces and the edges meeting at it (unordered). */
  vertexFaces: number[][];
  vertexEdges: number[][];
  edgeLength: number;
}

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: Vec3) => Math.sqrt(dot(a, a));
export const norm = (a: Vec3) => scale(a, 1 / len(a));
export const centroid = (ps: Vec3[]): Vec3 => scale(ps.reduce(add, [0, 0, 0]), 1 / ps.length);

const EPS = 1e-6;

/** Scale a point set so that its smallest distance (the edge length) is 1. */
export function unitEdges(points: Vec3[]): Vec3[] {
  let min = Infinity;
  for (let i = 0; i < points.length; i++) for (let j = 0; j < i; j++) min = Math.min(min, len(sub(points[i], points[j])));
  return points.map((p) => scale(p, 1 / min));
}

/**
 * Faces of the convex hull of `points`, assuming every hull edge has length 1.
 * Two unit edges at a vertex span a face exactly when all points lie on one side of their plane.
 */
export function hullFaces(points: Vec3[]): { verts: number[]; normal: Vec3; center: Vec3 }[] {
  const found = new Map<string, { verts: number[]; normal: Vec3; center: Vec3 }>();
  points.forEach((p, v) => {
    const nbrs = points.flatMap((q, i) => (i !== v && Math.abs(len(sub(p, q)) - 1) < EPS ? [i] : []));
    for (const a of nbrs)
      for (const b of nbrs) {
        if (a >= b) continue;
        let normal = norm(cross(sub(points[a], p), sub(points[b], p)));
        const dist = points.map((q) => dot(sub(q, p), normal));
        if (dist.some((d) => d > EPS)) {
          if (dist.some((d) => d < -EPS)) continue;
          normal = scale(normal, -1);
        }
        const verts = points.flatMap((_, i) => (Math.abs(dist[i]) < EPS ? [i] : []));
        const key = verts.join();
        if (found.has(key)) continue;
        const center = centroid(verts.map((i) => points[i]));
        const x = norm(sub(points[verts[0]], center));
        const y = cross(normal, x);
        const angle = new Map(
          verts.map((i) => {
            const d = sub(points[i], center);
            return [i, Math.atan2(dot(d, y), dot(d, x))];
          }),
        );
        verts.sort((i, j) => angle.get(i)! - angle.get(j)!);
        found.set(key, { verts, normal, center });
      }
  });
  return [...found.values()];
}

/** Build the polyhedron spanned by points with unit edges; throws if it is not closed. */
export function buildPolyhedron(points: Vec3[]): Polyhedron {
  const c = centroid(points);
  const radius = Math.max(...points.map((p) => len(sub(p, c))));
  const place = (p: Vec3) => scale(sub(p, c), 1 / radius);
  const vertices = points.map(place);

  const faces: Face[] = hullFaces(points).map((f, id) => ({
    id,
    sides: f.verts.length,
    verts: f.verts,
    edges: [],
    center: place(f.center),
    normal: f.normal,
  }));

  const edgeMap = new Map<string, number>();
  const edges: Edge[] = [];
  for (const f of faces)
    for (let k = 0; k < f.sides; k++) {
      const a = f.verts[k];
      const b = f.verts[(k + 1) % f.sides];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      let e = edgeMap.get(key);
      if (e === undefined) {
        e = edges.length;
        edgeMap.set(key, e);
        edges.push({ id: e, v: [a, b], f: [f.id, -1], slot: [k, -1] });
      } else {
        if (edges[e].f[1] >= 0) throw new Error('edge shared by more than two faces');
        edges[e].f[1] = f.id;
        edges[e].slot[1] = k;
      }
      f.edges[k] = e;
    }

  const vertexFaces: number[][] = vertices.map(() => []);
  const vertexEdges: number[][] = vertices.map(() => []);
  for (const f of faces) for (const v of f.verts) vertexFaces[v].push(f.id);
  for (const e of edges) for (const v of e.v) vertexEdges[v].push(e.id);

  if (edges.some((e) => e.f[1] < 0) || vertices.length - edges.length + faces.length !== 2) throw new Error('polyhedron is not closed');
  return { vertices, faces, edges, vertexFaces, vertexEdges, edgeLength: 1 / radius };
}
