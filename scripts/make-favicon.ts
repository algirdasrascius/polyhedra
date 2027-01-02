// Draws src/favicon.svg: a solved puzzle on the snub dodecahedron, looking straight at a pentagon.
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { generate, validate } from '../src/generator';
import { END_RADII, endPath, ribbon, throughPath } from '../src/lines';
import type { P2 } from '../src/lines';
import { buildSolid, findSolid } from '../src/solids';
import { FACE_COLORS, OUTLINE, PALETTE, SOLVED_COLOR, SOLVED_TINT } from '../src/view';

const SIZE = 256;
// wider than in the game, to stay recognizable at 16 pixels
const LINE = 0.34;
const LINE_OUTLINE = 0.46;

const g = buildSolid(findSolid('A13')!);
const { edgeColor } = generate(g, 5, 0.5, 0.5);
if (validate(g, edgeColor, 6).length) throw new Error('invalid puzzle');

const front = new THREE.Vector3(...g.faces.find((f) => f.sides === 5)!.normal);
const view = new THREE.Quaternion().setFromUnitVectors(front, new THREE.Vector3(0, 0, 1));
const light = new THREE.Vector3(-0.4, 0.6, 1).normalize();

const shapes: string[] = [];
const polygon = (points: THREE.Vector3[], fill: string) => {
  const d = points.map((p) => `${(SIZE / 2 + p.x * (SIZE / 2 - 3)).toFixed(1)} ${(SIZE / 2 - p.y * (SIZE / 2 - 3)).toFixed(1)}`).join('L');
  shapes.push(`<path fill="${fill}" d="M${d}Z"/>`);
};

for (const face of g.faces) {
  const normal = new THREE.Vector3(...face.normal).applyQuaternion(view);
  if (normal.z < 0.02) continue;
  const shade = 0.8 + 0.2 * Math.max(0, normal.dot(light));
  const tone = (c: THREE.ColorRepresentation) => `#${new THREE.Color(c).convertLinearToSRGB().multiplyScalar(shade).convertSRGBToLinear().getHexString()}`;

  const center = new THREE.Vector3(...face.center).applyQuaternion(view);
  const corners = face.verts.map((v) => new THREE.Vector3(...g.vertices[v]).applyQuaternion(view));
  const x = corners[0].clone().sub(center).normalize();
  const y = new THREE.Vector3().crossVectors(normal, x);
  const at = ([a, b]: P2) => center.clone().addScaledVector(x, a).addScaledVector(y, b);
  const strip = (path: Parameters<typeof ribbon>[0], width: number, fill: string) => {
    const pos = ribbon(path, width * g.edgeLength, 0).getAttribute('position');
    const left: THREE.Vector3[] = [];
    const right: THREE.Vector3[] = [];
    const step = pos.count > 4 ? 4 : 1; // a few points are enough at this size
    for (let i = 0; i < pos.count / 2; i += step) {
      left.push(at([pos.getX(2 * i), pos.getY(2 * i)]));
      right.unshift(at([pos.getX(2 * i + 1), pos.getY(2 * i + 1)]));
    }
    polygon([...left, ...right], fill);
  };
  const disc = (c: P2, radius: number, fill: string) =>
    polygon(
      Array.from({ length: 16 }, (_, i) => {
        const a = (i * Math.PI) / 8;
        return at([c[0] + radius * g.edgeLength * Math.cos(a), c[1] + radius * g.edgeLength * Math.sin(a)]);
      }),
      fill,
    );

  polygon(corners, OUTLINE);
  polygon(corners.map((p) => p.clone().sub(center).multiplyScalar(0.96).add(center)), tone(FACE_COLORS[face.sides].clone().lerp(SOLVED_COLOR, SOLVED_TINT)));

  const slots = new Map<number, number[]>();
  face.edges.forEach((e, k) => {
    if (edgeColor[e] >= 0) slots.set(edgeColor[e], [...(slots.get(edgeColor[e]) ?? []), k]);
  });
  for (const [color, [j, k]] of [...slots].sort((a, b) => b[1].length - a[1].length)) {
    const path = k === undefined ? endPath(face.sides, g.edgeLength, j) : throughPath(face.sides, g.edgeLength, j, k);
    const fill = tone(PALETTE[color]);
    strip(path, LINE_OUTLINE, OUTLINE);
    if (k === undefined) disc(path.points[1], END_RADII.outline, OUTLINE);
    strip(path, LINE, fill);
    if (k === undefined) {
      disc(path.points[1], END_RADII.color, fill);
      disc(path.points[1], END_RADII.dot, '#fff');
    }
  }
}

writeFileSync(
  new URL('../src/favicon.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">${shapes.join('')}</svg>\n`,
);
