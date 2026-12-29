// Puzzle generator for any polyhedron.
//
// A solution is a coloring of the edges: each edge is empty (-1) or carries one
// line of color c. Rules (per face, per color c = number of edges of c):
//   at most one color appears on 1 edge (a line end), all others on 0 or 2
// Each color class is then a set of disjoint paths and loops in the dual graph;
// within a face the two edges of one color are joined.
//
// We choose the faces that hold a line end, pair them up with paths and then change
// the drawing with moves that keep the rules and the chosen faces, annealing towards
// the requested number of lines.

import type { Polyhedron } from './geometry';

export type Rng = () => number;

export interface Solution {
  colors: number;
  /** Color per edge, -1 = no line. */
  edgeColor: number[];
}

export const DENSITIES = [
  { id: 'low', label: 'Sparse', fraction: 0.4 },
  { id: 'medium', label: 'Medium', fraction: 0.6 },
  { id: 'high', label: 'Dense', fraction: 0.8 },
  { id: 'max', label: 'Full', fraction: 1.0 },
] as const;

const TIME_LIMIT = 1200; // ms

class State {
  color: Int8Array;
  private cnt: Int8Array; // face * k + color
  used = 0;
  constructor(
    public g: Polyhedron,
    public k: number,
    public rng: Rng,
  ) {
    this.color = new Int8Array(g.edges.length).fill(-1);
    this.cnt = new Int8Array(g.faces.length * k);
  }
  set(e: number, c: number) {
    const old = this.color[e];
    if (old === c) return;
    const [a, b] = this.g.edges[e].f;
    if (old >= 0) {
      this.cnt[a * this.k + old]--;
      this.cnt[b * this.k + old]--;
      this.used--;
    }
    if (c >= 0) {
      this.cnt[a * this.k + c]++;
      this.cnt[b * this.k + c]++;
      this.used++;
    }
    this.color[e] = c;
  }
  restore(saved: Int8Array) {
    for (let e = 0; e < saved.length; e++) this.set(e, saved[e]);
  }
  count(f: number, c: number) {
    return this.cnt[f * this.k + c];
  }
  int(n: number) {
    return Math.floor(this.rng() * n);
  }
  across(e: number, f: number) {
    const [a, b] = this.g.edges[e].f;
    return a === f ? b : a;
  }

  /**
   * Draw a line of color c from face p to one of the open faces.
   * `far` picks any reachable open face, otherwise the nearest one is taken.
   * Returns the face reached or -1.
   */
  route(p: number, open: Set<number>, c: number, far: boolean): number {
    const via = new Map<number, number>([[p, -1]]); // face -> edge it was entered through
    const queue = [p];
    const ends: number[] = [];
    for (let i = 0; i < queue.length; i++) {
      for (const e of shuffle([...this.g.faces[queue[i]].edges], this.rng)) {
        const h = this.across(e, queue[i]);
        if (this.color[e] >= 0 || via.has(h) || this.count(h, c) > 0) continue;
        via.set(h, e);
        if (open.has(h)) ends.push(h); // do not run lines through faces that still need their own end
        else queue.push(h);
      }
    }
    if (!ends.length) return -1;
    const q = far ? ends[this.int(ends.length)] : ends[0];
    for (let f = q; f !== p; ) {
      const e = via.get(f)!;
      this.set(e, c);
      f = this.across(e, f);
    }
    return q;
  }

  /**
   * Toggle color c on all edges around a vertex. This makes a detour or a shortcut,
   * adds or removes a small loop, or reconnects lines. Every face at the vertex has
   * exactly two of the edges, so parities (and line ends) are preserved.
   */
  flip(vtx: number, c: number): boolean {
    const es = this.g.vertexEdges[vtx];
    for (const e of es) if (this.color[e] >= 0 && this.color[e] !== c) return false;
    for (const e of es) this.set(e, this.color[e] === c ? -1 : c);
    if (this.g.vertexFaces[vtx].every((f) => this.count(f, c) <= 2)) return true;
    for (const e of es) this.set(e, this.color[e] === c ? -1 : c);
    return false;
  }

  /** Find a closed walk over empty edges starting at a face and draw it as a loop. */
  fillLoop(start: number): boolean {
    const path = [start]; // faces
    const edges: number[] = [];
    for (;;) {
      const f = path[path.length - 1];
      const options = this.g.faces[f].edges.filter((e) => this.color[e] < 0 && e !== edges[edges.length - 1]);
      if (!options.length) return false;
      const e = options[this.int(options.length)];
      const h = this.across(e, f);
      edges.push(e);
      const i = path.indexOf(h);
      if (i < 0) {
        path.push(h);
        continue;
      }
      const faces = path.slice(i);
      const free = [...Array(this.k).keys()].filter((c) => faces.every((x) => this.count(x, c) === 0));
      if (!free.length) return false;
      const c = free[this.int(free.length)];
      for (const x of edges.slice(i)) this.set(x, c);
      return true;
    }
  }

  /** Exchange colors a and b in the connected region of a- and b-lines around edge e. Always valid. */
  swapColors(e: number, b: number): boolean {
    const a = this.color[e];
    if (a < 0 || a === b) return false;
    const seen = new Set<number>([e]);
    for (const x of seen)
      for (const f of this.g.edges[x].f)
        for (const y of this.g.faces[f].edges) if (this.color[y] === a || this.color[y] === b) seen.add(y);
    for (const x of seen) this.set(x, this.color[x] === a ? b : a);
    return true;
  }

  randomMove(): boolean {
    const r = this.rng();
    if (r < 0.15) return this.swapColors(this.int(this.g.edges.length), this.int(this.k));
    if (r < 0.25) return this.fillLoop(this.int(this.g.faces.length));
    return this.flip(this.int(this.g.vertices.length), this.int(this.k));
  }
}

function shuffle<T>(a: T[], rng: Rng): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Choose the faces that hold a line end. A face can have lines on all its edges only if it has an
 * end exactly when its number of sides is odd. Up to half of the faces deviate from that, as far
 * as the edges that stay empty allow: every two deviating faces need at least one empty edge.
 */
function chooseEnds(g: Polyhedron, emptyEdges: number, rng: Rng): number[] {
  const count = 2 * Math.floor(Math.min(g.faces.length / 2, emptyEdges) / 2); // even, like the number of odd faces
  const deviating = new Set(shuffle(g.faces.map((f) => f.id), rng).slice(0, count));
  return g.faces.filter((f) => (f.sides % 2 === 1) !== deviating.has(f.id)).map((f) => f.id);
}

/** Join the given faces in pairs, so that each of them holds one line end. */
function initialPaths(s: State, ends: number[], far: boolean): boolean {
  const open = new Set(shuffle([...ends], s.rng));
  while (open.size) {
    // the most enclosed face first, so that it does not get cut off
    const freedom = (f: number) => s.g.faces[f].edges.filter((e) => s.color[e] < 0 && open.has(s.across(e, f))).length;
    const p = far ? [...open][0] : [...open].reduce((a, b) => (freedom(b) < freedom(a) ? b : a));
    open.delete(p);
    const colors = shuffle([...Array(s.k).keys()], s.rng).filter((c) => s.count(p, c) === 0);
    let q = -1;
    for (const c of colors) if ((q = s.route(p, open, c, far)) >= 0) break;
    if (q < 0) return false;
    open.delete(q);
  }
  return true;
}

/** Upper bound for the number of edges that can carry a line. */
export function maxLines(g: Polyhedron, colors: number): number {
  const perFace = g.faces.map((f) => Math.min(f.sides, f.sides % 2 ? 2 * colors - 1 : 2 * colors));
  return Math.floor(perFace.reduce((a, b) => a + b, 0) / 2);
}

export function generate(g: Polyhedron, colors: number, fraction: number, rng: Rng = Math.random): Solution {
  const target = Math.min(Math.round(g.edges.length * fraction), maxLines(g, colors));
  const emptyEdges = Math.round(g.edges.length * (1 - fraction));
  const deadline = Date.now() + TIME_LIMIT;
  let best: Int8Array | null = null;
  let bestGap = Infinity;

  for (let attempt = 0; bestGap > 0 && (best === null || Date.now() < deadline); attempt++) {
    if (attempt > 5000) break;
    const s = new State(g, colors, rng);
    // long random paths first; where they get in each other's way, join neighbours
    if (!initialPaths(s, chooseEnds(g, emptyEdges, rng), attempt < 10)) continue;

    // Anneal the distance to the target; the first phase only mixes the drawing.
    const mixing = 20 * g.edges.length;
    const iterations = 1500 * g.edges.length;
    for (let i = 0; i < iterations; i++) {
      const gap = Math.abs(s.used - target);
      if (i > mixing) {
        if (gap < bestGap) {
          best = s.color.slice();
          bestGap = gap;
        }
        if (gap === 0) break;
      }
      const T = 1.2 * (1 - i / iterations) + 0.05;
      const saved = s.color.slice();
      if (!s.randomMove()) continue;
      const delta = Math.abs(s.used - target) - gap;
      if (delta > 0 && rng() > Math.exp(-delta / T)) s.restore(saved);
      if ((i & 255) === 0 && best && Date.now() > deadline) break;
    }
  }
  if (!best) throw new Error('generation failed');
  return { colors, edgeColor: Array.from(best) };
}

/** Check that an edge coloring satisfies all rules. Returns a list of problems. */
export function validate(g: Polyhedron, edgeColor: number[], colors: number): string[] {
  const errs: string[] = [];
  if (edgeColor.length !== g.edges.length || edgeColor.some((c) => c < -1 || c >= colors)) errs.push('bad colors');
  for (const f of g.faces) {
    const cnt = new Array(colors).fill(0);
    for (const e of f.edges) if (edgeColor[e] >= 0) cnt[edgeColor[e]]++;
    const ones = cnt.filter((x) => x === 1).length;
    if (cnt.some((x) => x > 2)) errs.push(`face ${f.id}: color used >2 times`);
    if (ones > 1) errs.push(`face ${f.id} (${f.sides} sides): ${ones} line ends`);
  }
  return errs;
}
