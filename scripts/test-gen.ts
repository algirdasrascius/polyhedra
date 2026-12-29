// Generates puzzles for every solid, number of colors and density, and validates them.
// Shares of open lines alternate, so that every solid, color count and density meets each of them.
// Usage: tsx scripts/test-gen.ts [runs per setting]. The solids are divided among parallel processes.
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { DENSITIES, OPEN_SHARES, countLines, generate, maxLines, shareGap, validate } from '../src/generator';
import { FAMILIES, buildSolid } from '../src/solids';

interface Report {
  puzzles: number;
  slowest: number;
  /** Per requested share: number of puzzles, sum of achieved shares, puzzles off by a line or more. */
  shares: { puzzles: number; sum: number; off: number }[];
  /** Per density: number of puzzles, sum of (used edges / target). */
  densities: { puzzles: number; sum: number }[];
  /** Length of all loops together, and their number. */
  loopEdges: number;
  loops: number;
  invalid: string[];
  /** Puzzles that do not have the requested share of open lines. */
  missed: string[];
}

function check(shard: number, shards: number, runs: number): Report {
  const report: Report = { puzzles: 0, slowest: 0, shares: OPEN_SHARES.map(() => ({ puzzles: 0, sum: 0, off: 0 })), densities: DENSITIES.map(() => ({ puzzles: 0, sum: 0 })), loopEdges: 0, loops: 0, invalid: [], missed: [] };
  for (const [index, solid] of FAMILIES.flatMap((f) => f.solids).entries()) {
    if (index % shards !== shard) continue;
    const g = buildSolid(solid);
    for (const colors of [3, 4, 5, 6])
      for (const d of DENSITIES) {
        const shareIndex = (index + colors + DENSITIES.indexOf(d)) % OPEN_SHARES.length;
        const { share, id } = OPEN_SHARES[shareIndex];
        const target = Math.min(Math.round(g.edges.length * d.fraction), maxLines(g, colors, share));
        const setting = `${solid.id}, ${colors} colors, ${d.label}, ${id}% open`;
        for (let i = 0; i < runs; i++) {
          const t = Date.now();
          const { edgeColor } = generate(g, colors, d.fraction, share);
          report.slowest = Math.max(report.slowest, Date.now() - t);
          report.puzzles++;
          const used = edgeColor.filter((c) => c >= 0).length;
          const lines = countLines(g, edgeColor);
          const stats = report.shares[shareIndex];
          report.loops += lines.loops;
          report.loopEdges += lines.loopLengths.reduce((a, b) => a + b, 0);
          stats.puzzles++;
          stats.sum += lines.open / Math.max(1, lines.open + lines.loops);
          if (shareGap(lines, share) > 0) {
            stats.off++;
            report.missed.push(`${setting}: ${lines.open} open lines, ${lines.loops} loops`);
          }
          const errs = validate(g, edgeColor, colors);
          if (used === 0) errs.push('no lines at all');
          if (errs.length) report.invalid.push(`${setting}: ${errs.join('; ')}`);
          const density = report.densities[DENSITIES.indexOf(d)];
          density.puzzles++;
          density.sum += used / target;
        }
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
  console.log(`${puzzles} puzzles, slowest ${Math.max(...reports.map((r) => r.slowest))} ms`);
  DENSITIES.forEach(({ label }, i) => {
    const sum = (key: 'puzzles' | 'sum') => reports.reduce((n, r) => n + r.densities[i][key], 0);
    console.log(`${label}: ${((100 * sum('sum')) / sum('puzzles')).toFixed(1)}% of the requested edges used on average`);
  });
  OPEN_SHARES.forEach(({ id }, i) => {
    const sum = (key: 'puzzles' | 'sum' | 'off') => reports.reduce((n, r) => n + r.shares[i][key], 0);
    console.log(`${id}% open: ${((100 * sum('sum')) / sum('puzzles')).toFixed(1)}% on average, ${sum('off')} of ${sum('puzzles')} off by a line or more`);
  });
  const total = (key: 'loops' | 'loopEdges') => reports.reduce((n, r) => n + r[key], 0);
  console.log(`loops cross ${(total('loopEdges') / total('loops')).toFixed(1)} edges on average`);
  console.log(invalid.length ? `INVALID:\n${invalid.join('\n')}` : 'all valid');
  process.exitCode = invalid.length ? 1 : 0;
}
