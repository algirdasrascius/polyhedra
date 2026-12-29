// Generates puzzles for every solid, number of colors and density, and validates them.
// Usage: tsx scripts/test-gen.ts [runs per setting]. The solids are divided among parallel processes.
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { DENSITIES, generate, maxLines, validate } from '../src/generator';
import { FAMILIES, buildSolid } from '../src/solids';

interface Report {
  puzzles: number;
  slowest: number;
  /** Faces with a line end: [odd-sided, even-sided], and the number of all faces of these kinds. */
  ends: [number, number];
  faces: [number, number];
  invalid: string[];
  /** Settings that ended up more than one line away from the requested density. */
  missed: string[];
}

function check(shard: number, shards: number, runs: number): Report {
  const report: Report = { puzzles: 0, slowest: 0, ends: [0, 0], faces: [0, 0], invalid: [], missed: [] };
  const solids = FAMILIES.flatMap((f) => f.solids).filter((_, i) => i % shards === shard);
  for (const solid of solids) {
    const g = buildSolid(solid);
    for (const colors of [3, 4, 5, 6])
      for (const d of DENSITIES) {
        const target = Math.min(Math.round(g.edges.length * d.fraction), maxLines(g, colors));
        const setting = `${solid.id}, ${colors} colors, ${d.label}`;
        let worst = 0;
        for (let i = 0; i < runs; i++) {
          const t = Date.now();
          const { edgeColor } = generate(g, colors, d.fraction);
          report.slowest = Math.max(report.slowest, Date.now() - t);
          report.puzzles++;
          const used = edgeColor.filter((c) => c >= 0).length;
          for (const f of g.faces) {
            const even = f.sides % 2 ? 0 : 1;
            const cs = f.edges.map((e) => edgeColor[e]);
            report.faces[even]++;
            if (cs.some((c) => c >= 0 && cs.indexOf(c) === cs.lastIndexOf(c))) report.ends[even]++;
          }
          const errs = validate(g, edgeColor, colors);
          if (used === 0) errs.push('no lines at all');
          if (errs.length) report.invalid.push(`${setting}: ${errs.join('; ')}`);
          worst = Math.max(worst, Math.abs(used - target));
        }
        if (worst > 1) report.missed.push(`${setting}: off by ${worst} of ${target}`);
      }
  }
  return report;
}

const isWorker = process.send !== undefined;
if (isWorker) {
  const [shard, shards, runs] = process.argv.slice(2).map(Number);
  const report = check(shard, shards, runs);
  process.send!(report, undefined, undefined, () => process.disconnect?.());
} else {
  const runs = Number(process.argv[2] ?? 1);
  const shards = Math.min(8, Math.max(1, Math.floor(availableParallelism() / 2)));
  const reports = await Promise.all(
    Array.from(
      { length: shards },
      (_, i) =>
        new Promise<Report>((resolve, reject) => {
          let report: Report | undefined;
          const child = fork(fileURLToPath(import.meta.url), [i, shards, runs].map(String));
          child.on('message', (m) => (report = m as Report));
          child.on('error', reject);
          child.on('exit', (code) => (report ? resolve(report) : reject(new Error(`worker ${i} exited with code ${code}`))));
        }),
    ),
  );
  const invalid = reports.flatMap((r) => r.invalid);
  const missed = reports.flatMap((r) => r.missed);
  const puzzles = reports.reduce((n, r) => n + r.puzzles, 0);
  console.log(missed.join('\n'));
  console.log(`${puzzles} puzzles, slowest ${Math.max(...reports.map((r) => r.slowest))} ms, ${missed.length} settings off by more than one line`);
  ['odd', 'even'].forEach((kind, i) => {
    const sum = (key: 'ends' | 'faces') => reports.reduce((n, r) => n + r[key][i], 0);
    console.log(`${kind}-sided faces with a line end: ${((100 * sum('ends')) / sum('faces')).toFixed(0)}%`);
  });
  console.log(invalid.length ? `INVALID:\n${invalid.join('\n')}` : 'all valid');
  process.exitCode = invalid.length ? 1 : 0;
}
