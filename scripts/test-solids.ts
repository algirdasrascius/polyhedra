// Checks every solid against an independent table: vertex count, faces by type and symmetry order.
import { dot, len, sub } from '../src/geometry';
import type { Polyhedron } from '../src/geometry';
import { FAMILIES, buildSolid } from '../src/solids';

// "vertices; triangles squares pentagons hexagons octagons decagons; order of the full symmetry group"
const EXPECTED: Record<string, string[]> = {
  P: ['4;4;24', '8;0 6;48', '6;8;48', '20;0 0 12;120', '12;20;120'],
  A: [
    '12;4 0 0 4;24', '12;8 6;48', '24;8 0 0 0 6;48', '24;0 6 0 8;48', '24;8 18;48', '48;0 12 0 8 6;48', '24;32 6;24',
    '30;20 0 12;120', '60;20 0 0 0 0 12;120', '60;0 0 12 20;120', '60;20 30 12;120', '120;0 30 0 20 0 12;120', '60;80 0 12;60',
  ],
  J: [
    '5;4 1;8', '6;5 0 1;10', '9;4 3 0 1;6', '12;4 5 0 0 1;8', '15;5 5 1 0 0 1;10', '20;10 0 6 0 0 1;10',
    '7;4 3;6', '9;4 5;8', '11;5 5 1;10', '9;12 1;8', '11;15 0 1;10', '5;6;12', '7;10;20', '8;6 3;12', '10;8 4;16',
    '12;10 5;20', '10;16;16', '15;4 9 0 1;6', '20;4 13 0 0 1;8', '25;5 15 1 0 0 1;10', '30;10 10 6 0 0 1;10',
    '15;16 3 0 1;6', '20;20 5 0 0 1;8', '25;25 5 1 0 0 1;10', '30;30 0 6 0 0 1;10', '8;4 4;8', '12;8 6;12',
    '16;8 10;16', '16;8 10;16', '20;10 10 2;20', '20;10 10 2;20', '25;15 5 7;10', '25;15 5 7;10', '30;20 0 12;20',
    '18;8 12;12', '18;8 12;12', '24;8 18;16', '30;10 20 2;20', '30;10 20 2;20', '35;15 15 7;10', '35;15 15 7;10',
    '40;20 10 12;20', '40;20 10 12;20', '18;20 6;6', '24;24 10;8', '30;30 10 2;10', '35;35 5 7;5', '40;40 0 12;10',
    '7;6 2;4', '8;10 1;4', '9;14;12', '11;4 4 2;4', '12;8 3 2;4', '13;4 5 0 2;4', '14;8 4 0 2;8', '14;8 4 0 2;4',
    '15;12 3 0 2;12', '21;5 0 11;10', '22;10 0 10;20', '22;10 0 10;4', '23;15 0 9;6', '10;10 0 2;4', '9;5 0 3;6',
    '10;7 0 3;6', '15;8 3 0 3;6', '28;12 5 0 0 5;8', '32;16 10 0 0 4;16', '65;25 5 1 0 0 11;10', '70;30 10 2 0 0 10;20',
    '70;30 10 2 0 0 10;4', '75;35 15 3 0 0 9;6', '60;20 30 12;10', '60;20 30 12;20', '60;20 30 12;4', '60;20 30 12;6',
    '55;15 25 11 0 0 1;10', '55;15 25 11 0 0 1;10', '55;15 25 11 0 0 1;2', '55;15 25 11 0 0 1;2', '50;10 20 10 0 0 2;20',
    '50;10 20 10 0 0 2;4', '50;10 20 10 0 0 2;2', '45;5 15 9 0 0 3;6', '8;12;8', '16;24 2;16', '10;12 2;4', '11;16 1;2',
    '12;16 2;4', '14;18 3;4', '16;20 4;8', '14;8 2 4;8', '18;13 3 3 1;6',
  ],
};
const TYPES = [3, 4, 5, 6, 8, 10];

/** Number of isometries: count images of a reference vertex frame that extend to the whole vertex set. */
function symmetryOrder(g: Polyhedron): number {
  const vs = g.vertices;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-5;
  const D = vs.map((p) => vs.map((q) => len(sub(p, q))));
  const n = vs.length;
  // reference frame: an edge plus a third vertex not coplanar with the center
  const [a, b] = g.edges[0].v;
  let c = -1;
  for (let i = 0; i < n && c < 0; i++) {
    const [p, q, r] = [vs[a], vs[b], vs[i]];
    const det = p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0]);
    if (Math.abs(det) > 1e-3) c = i;
  }
  const R = vs.map((p) => len(p));
  const signature = (x: number, y: number, z: number, i: number) => [D[x][i], D[y][i], D[z][i], R[i]];
  const ref = vs.map((_, i) => signature(a, b, c, i));
  let count = 0;
  for (let x = 0; x < n; x++) {
    if (!near(R[x], R[a])) continue;
    for (let y = 0; y < n; y++) {
      if (!near(D[x][y], D[a][b]) || !near(R[y], R[b])) continue;
      for (let z = 0; z < n; z++) {
        if (!near(D[x][z], D[a][c]) || !near(D[y][z], D[b][c]) || !near(R[z], R[c])) continue;
        const ok = ref.every((s) => vs.some((_, j) => signature(x, y, z, j).every((v, k) => near(v, s[k]))));
        if (ok) count++;
      }
    }
  }
  return count;
}

const fingerprint = (g: Polyhedron) => {
  const L = g.edgeLength;
  return g.vertices.flatMap((p, i) => g.vertices.slice(0, i).map((q) => len(sub(p, q)) / L)).sort((x, y) => x - y).map((d) => d.toFixed(4)).join();
};

let bad = 0;
let total = 0;
const prints = new Map<string, string>();
for (const family of FAMILIES) {
  if (family.solids.length !== EXPECTED[family.id].length) throw new Error(`${family.label}: wrong number of solids`);
  family.solids.forEach((solid, i) => {
    total++;
    const fail = (msg: string) => {
      bad++;
      console.log(`${solid.id} ${solid.name}: ${msg}`);
    };
    let g: Polyhedron;
    try {
      g = buildSolid(solid);
    } catch (err) {
      return fail(String(err));
    }
    const [v, faces, order] = EXPECTED[family.id][i].split(';');
    const want = TYPES.map((_, k) => Number(faces.split(' ')[k] ?? 0)).join(' ');
    const got = TYPES.map((n) => g.faces.filter((f) => f.sides === n).length).join(' ');
    if (g.vertices.length !== Number(v)) fail(`${g.vertices.length} vertices, expected ${v}`);
    if (got !== want || g.faces.some((f) => !TYPES.includes(f.sides))) fail(`faces ${got}, expected ${want}`);

    for (const f of g.faces) {
      const r = g.edgeLength / (2 * Math.sin(Math.PI / f.sides));
      const regular = f.verts.every((p, k) => {
        const side = len(sub(g.vertices[p], g.vertices[f.verts[(k + 1) % f.sides]]));
        return Math.abs(side - g.edgeLength) < 1e-6 && Math.abs(len(sub(g.vertices[p], f.center)) - r) < 1e-6;
      });
      if (!regular) fail(`face ${f.id} is not regular`);
      if (dot(f.normal, f.center) <= 0) fail(`face ${f.id} points inwards`);
    }
    for (const e of g.edges) if (dot(g.faces[e.f[0]].normal, g.faces[e.f[1]].normal) > 1 - 1e-6) fail(`edge ${e.id} is flat`);

    const sym = symmetryOrder(g);
    if (sym !== Number(order)) fail(`symmetry order ${sym}, expected ${order}`);
    const print = fingerprint(g);
    if (prints.has(print)) fail(`congruent to ${prints.get(print)}`);
    prints.set(print, solid.id);
  });
}
console.log(bad ? `${bad} problems` : `all ${total} solids correct`);
process.exitCode = bad ? 1 : 0;
