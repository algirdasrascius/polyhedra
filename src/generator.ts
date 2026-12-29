// Puzzle generator for any polyhedron.
//
// A solution is a coloring of the edges: each edge is empty (-1) or carries one
// line of color c. Rules (per face, per color c = number of edges of c):
//   at most one color appears on 1 edge (a line end), all others on 0 or 2
// Each color class is then a set of disjoint paths and loops in the dual graph;
// within a face the two edges of one color are joined.
//
// Starting from an empty drawing we apply random moves that keep the rules, annealing
// towards the requested number of used edges and the requested share of open lines
// (lines with two ends, as opposed to loops).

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

/** Share of lines that have ends; the others are loops. */
export const OPEN_SHARES = [
  { id: '0', label: '0% (only loops)', share: 0 },
  { id: '25', label: '25%', share: 0.25 },
  { id: '50', label: '50%', share: 0.5 },
  { id: '75', label: '75%', share: 0.75 },
  { id: '100', label: '100% (no loops)', share: 1 },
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
    return across(this.g, e, f);
  }
  private valid(f: number) {
    let ends = 0;
    for (let c = 0; c < this.k; c++) {
      const n = this.count(f, c);
      if (n > 2 || (n === 1 && ++ends > 1)) return false;
    }
    return true;
  }

  /** Draw or erase a single edge: starts, extends, shortens, joins, splits, closes or opens a line. */
  toggle(e: number, c: number): boolean {
    const old = this.color[e];
    this.set(e, old < 0 ? c : -1);
    if (this.g.edges[e].f.every((f) => this.valid(f))) return true;
    this.set(e, old);
    return false;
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

  /** `ends`: whether moves may create line ends; all moves except toggle preserve them. */
  randomMove(ends: boolean): boolean {
    const r = this.rng();
    if (r < 0.15) return this.swapColors(this.int(this.g.edges.length), this.int(this.k));
    if (r < 0.25) return this.fillLoop(this.int(this.g.faces.length));
    if (ends && r < 0.6) return this.toggle(this.int(this.g.edges.length), this.int(this.k));
    return this.flip(this.int(this.g.vertices.length), this.int(this.k));
  }
}

const across = (g: Polyhedron, e: number, f: number) => (g.edges[e].f[0] === f ? g.edges[e].f[1] : g.edges[e].f[0]);

export interface LineCount {
  /** Lines with two ends. */
  open: number;
  loops: number;
  /** Open lines that cross only one edge. */
  short: number;
  /** Number of edges crossed by each loop. */
  loopLengths: number[];
}

export function countLines(g: Polyhedron, edgeColor: ArrayLike<number>): LineCount {
  const seen = new Uint8Array(g.edges.length);
  const result: LineCount = { open: 0, loops: 0, short: 0, loopLengths: [] };
  for (const start of g.edges) {
    const c = edgeColor[start.id];
    if (c < 0 || seen[start.id]) continue;
    let length = 0;
    let closed = false;
    for (const side of start.f) {
      // follow the line from the first edge through this face until it ends or returns
      let f = side;
      let e: number | undefined = start.id;
      while (e !== undefined) {
        if (!seen[e]) length++;
        seen[e] = 1;
        const from: number = e;
        e = undefined;
        for (const x of g.faces[f].edges)
          if (x !== from && edgeColor[x] === c) {
            e = x;
            break;
          }
        if (e === start.id) {
          closed = true;
          break;
        }
        if (e !== undefined) f = across(g, e, f);
      }
      if (closed) break;
    }
    if (closed) {
      result.loops++;
      result.loopLengths.push(length);
    } else {
      result.open++;
      if (length === 1) result.short++;
    }
  }
  return result;
}

/** By how many lines the drawing misses the requested share; below 0.5 it cannot be rounded any better. */
export function shareGap({ open, loops }: LineCount, openShare: number): number {
  const gap = Math.abs(open - openShare * (open + loops));
  return gap < 0.499 ? 0 : gap;
}

/** Upper bound for the number of edges that can carry a line. */
export function maxLines(g: Polyhedron, colors: number, openShare: number): number {
  const perFace = g.faces.map(({ sides }) => {
    if (openShare === 0) return Math.min(sides - (sides % 2), 2 * colors); // without ends faces use an even number of edges
    return Math.min(sides, sides % 2 ? 2 * colors - 1 : 2 * colors);
  });
  return Math.floor(perFace.reduce((a, b) => a + b, 0) / 2);
}

/** While annealing, missing the share by one line is as bad as missing the density by this many edges. */
const SHARE_WEIGHT = 8;
/** ... and a loop that is too short by one edge as bad as this many edges. */
const LOOP_WEIGHT = 0.3;

/** Loops should cross at least this many edges, where possible. The smallest loops, around a vertex, have 3 to 5. */
export const loopTarget = (g: Polyhedron) => Math.round(1.3 * Math.sqrt(g.edges.length));

export function generate(g: Polyhedron, colors: number, fraction: number, openShare: number, rng: Rng = Math.random): Solution {
  const target = Math.min(Math.round(g.edges.length * fraction), maxLines(g, colors, openShare));
  const wantedLoop = loopTarget(g);
  const deadline = Date.now() + TIME_LIMIT;
  let best: Int8Array | null = null;
  let bestGap = Infinity;

  for (let attempt = 0; attempt < 30 && bestGap > 0 && (best === null || Date.now() < deadline); attempt++) {
    const s = new State(g, colors, rng);
    const evaluate = () => {
      const lines = countLines(g, s.color);
      const density = Math.abs(s.used - target);
      const share = shareGap(lines, openShare);
      let loops = 0;
      for (const length of lines.loopLengths) loops += LOOP_WEIGHT * Math.max(0, wantedLoop - length);
      return {
        gap: density + loops + 1000 * share, // for choosing the result: the share comes first
        energy: density + loops + SHARE_WEIGHT * share + lines.short / 2, // lines crossing a single edge are dull: avoid them if possible
      };
    };
    let now = evaluate();

    // Anneal; the first phase only mixes the drawing.
    const mixing = 40 * g.edges.length;
    const iterations = 1500 * g.edges.length;
    const start = Date.now();
    let T = 0;
    for (let i = 0; i < iterations; i++) {
      if (i > mixing && s.used > 0) {
        if (now.gap < bestGap) {
          best = s.color.slice();
          bestGap = now.gap;
        }
        if (now.gap === 0) break;
      }
      if ((i & 255) === 0) {
        // cool down in time even where the iterations take longer than the time limit
        const elapsed = (Date.now() - start) / (deadline - start);
        if (elapsed > 1 && best) break;
        T = 1.2 * Math.max(0, 1 - Math.max(i / iterations, elapsed)) + 0.05;
      }
      const saved = s.color.slice();
      if (!s.randomMove(openShare > 0)) continue;
      const next = evaluate();
      if (next.energy > now.energy && rng() > Math.exp((now.energy - next.energy) / T)) s.restore(saved);
      else now = next;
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
