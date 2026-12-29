// Catalogue of the convex solids with regular faces: 5 Platonic, 13 Archimedean and 92 Johnson solids.
// Every entry computes vertex coordinates with edge length 1; faces follow from the convex hull.

import { add, buildPolyhedron, centroid, cross, dot, hullFaces, len, norm, scale, sub, unitEdges } from './geometry';
import type { Polyhedron, Vec3 } from './geometry';

const PHI = (1 + Math.sqrt(5)) / 2;
const { PI, sin, cos, sqrt, SQRT2 } = Math;

// ---- symmetric point sets ----------------------------------------------------

/** All sign combinations of the coordinates (zeros are not duplicated). */
const signs = (p: Vec3): Vec3[] =>
  p.reduce<number[][]>((acc, x) => acc.flatMap((q) => (x === 0 ? [[...q, 0]] : [[...q, x], [...q, -x]])), [[]]) as Vec3[];
/** Cyclic (= even) permutations of the coordinates. */
const cyclic = ([x, y, z]: Vec3): Vec3[] => [[x, y, z], [y, z, x], [z, x, y]];
const unique = (ps: Vec3[]) => ps.filter((p, i) => !ps.slice(0, i).some((q) => len(sub(p, q)) < 1e-6));
const evenPerms = (...seeds: Vec3[]) => unitEdges(unique(seeds.flatMap(signs).flatMap(cyclic)));
const allPerms = (...seeds: Vec3[]) => evenPerms(...seeds, ...seeds.map(([x, y, z]): Vec3 => [y, x, z]));
const negatives = (p: Vec3) => p.filter((x) => x < 0).length;

function rotate(p: Vec3, axis: Vec3, angle: number): Vec3 {
  const k = norm(axis);
  return add(add(scale(p, cos(angle)), scale(cross(k, p), sin(angle))), scale(k, dot(k, p) * (1 - cos(angle))));
}

const tetrahedron = () => unitEdges(signs([1, 1, 1]).filter((p) => negatives(p) % 2 === 0));
const cube = () => unitEdges(signs([1, 1, 1]));
const octahedron = () => evenPerms([1, 0, 0]);
const dodecahedron = () => evenPerms([1, 1, 1], [0, 1 / PHI, PHI]);
const icosahedron = () => evenPerms([0, 1, PHI]);

const truncatedTetrahedron = () => unitEdges(cyclic([3, 1, 1]).flatMap(signs).filter((p) => negatives(p) % 2 === 0));
const cuboctahedron = () => evenPerms([1, 1, 0]);
const truncatedCube = () => evenPerms([SQRT2 - 1, 1, 1]);
const truncatedOctahedron = () => allPerms([0, 1, 2]);
const rhombicuboctahedron = () => evenPerms([1, 1, 1 + SQRT2]);
const truncatedCuboctahedron = () => allPerms([1, 1 + SQRT2, 1 + 2 * SQRT2]);
const icosidodecahedron = () => evenPerms([0, 0, 2 * PHI], [1, PHI, PHI ** 2]);
const truncatedDodecahedron = () => evenPerms([0, 1 / PHI, 2 + PHI], [1 / PHI, PHI, 2 * PHI], [PHI, 2, PHI ** 2]);
const truncatedIcosahedron = () => evenPerms([0, 1, 3 * PHI], [1, 2 + PHI, 2 * PHI], [PHI, 2, 2 * PHI + 1]);
const rhombicosidodecahedron = () => evenPerms([1, 1, PHI ** 3], [PHI ** 2, PHI, 2 * PHI], [2 + PHI, 0, PHI ** 2]);
const truncatedIcosidodecahedron = () =>
  evenPerms(
    [1 / PHI, 1 / PHI, 3 + PHI],
    [2 / PHI, PHI, 1 + 2 * PHI],
    [1 / PHI, PHI ** 2, 3 * PHI - 1],
    [2 * PHI - 1, 2, 2 + PHI],
    [PHI, 3, 2 * PHI],
  );

function snubCube(): Vec3[] {
  const t = (1 + Math.cbrt(19 + 3 * sqrt(33)) + Math.cbrt(19 - 3 * sqrt(33))) / 3; // tribonacci constant
  const even = cyclic([1, 1 / t, t]).flatMap(signs).filter((p) => negatives(p) % 2 === 1);
  const odd = cyclic([1 / t, 1, t]).flatMap(signs).filter((p) => negatives(p) % 2 === 0);
  return unitEdges([...even, ...odd]);
}

/** Orbit of one point under the 60 rotations of the icosahedron. */
function snubDodecahedron(): Vec3[] {
  const seed: Vec3 = [0.33092102472984425, 0.3748216581145623, 2.097053835252088]; // solved numerically
  return [0, 1, 2, 3, 4].flatMap((j) => {
    const [x, y, z] = rotate(seed, [0, 1, PHI], (2 * PI * j) / 5);
    return ([[x, y, z], [x, -y, -z], [-x, y, -z], [-x, -y, z]] as Vec3[]).flatMap(cyclic);
  });
}

// ---- stacks: a band between two caps -------------------------------------------

/** Regular n-gon with unit sides whose edge midpoints are at angles phase + 2k*pi/n. */
function ring(n: number, z: number, phase = 0): Vec3[] {
  const r = 1 / (2 * sin(PI / n));
  return Array.from({ length: n }, (_, k) => {
    const a = phase + ((2 * k + 1) * PI) / n;
    return [r * cos(a), r * sin(a), z] as Vec3;
  });
}

/**
 * A cap sits on a base polygon at z = 0 with an edge midpoint at angle 0; `points` excludes the base.
 * On cupolas the base edges at even multiples of pi/n carry squares, the odd ones triangles;
 * on the rotunda the even ones carry triangles and the odd ones pentagons.
 */
interface Cap {
  base: number;
  points: Vec3[];
}
const NONE = (base: number): Cap => ({ base, points: [] });
const pyramid = (n: number): Cap => ({ base: n, points: [[0, 0, sqrt(1 - 1 / (4 * sin(PI / n) ** 2))]] });
const cupola = (n: number): Cap => ({ base: 2 * n, points: ring(n, sqrt(1 - 1 / (4 * sin(PI / n) ** 2))) });
const rotunda = (): Cap => {
  const r = 1 / (2 * sin(PI / 5));
  const middle = Array.from({ length: 5 }, (_, k): Vec3 => {
    const a = (2 * PI * k) / 5;
    return [PHI * r * cos(a), PHI * r * sin(a), sqrt(PHI ** 2 - (PHI * r) ** 2)];
  });
  return { base: 10, points: [...middle, ...ring(5, sqrt(PHI ** 2 - r ** 2))] };
};

type Band = 'none' | 'prism' | 'antiprism';

/** Top cap, band, mirrored bottom cap. `gyro` turns the bottom cap by one base edge. */
function stack(top: Cap, band: Band, bottom: Cap, gyro = false): Vec3[] {
  const n = top.base;
  const half = band === 'antiprism' ? PI / n : 0;
  const h = band === 'none' ? 0 : band === 'prism' ? 1 : sqrt(1 - (sin(PI / (2 * n)) / sin(PI / n)) ** 2);
  const turn = half + (gyro ? (2 * PI) / n : 0);
  return [
    ...ring(n, 0),
    ...top.points,
    ...(h ? ring(n, -h, half) : []),
    ...bottom.points.map(([x, y, z]): Vec3 => rotate([x, y, -z - h], [0, 0, 1], turn)),
  ];
}
const single = (cap: Cap, band: Band = 'none') => stack(cap, band, NONE(cap.base));
const prism = (n: number) => stack(NONE(n), 'prism', NONE(n));

// ---- surgery: augmenting, diminishing, gyrating ----------------------------------

type HullFace = ReturnType<typeof hullFaces>[number];

/** `count` faces with the given number of sides whose normals pairwise have the given dot product. */
function pickFaces(points: Vec3[], sides: number, count: number, cosine = 0): HullFace[] {
  const faces = hullFaces(points).filter((f) => f.verts.length === sides);
  const search = (picked: HullFace[]): HullFace[] | null => {
    if (picked.length === count) return picked;
    for (const f of faces) {
      if (picked.some((p) => Math.abs(dot(p.normal, f.normal) - cosine) > 1e-6)) continue;
      const result = search([...picked, f]);
      if (result) return result;
    }
    return null;
  };
  const result = search([]);
  if (!result) throw new Error('no such faces');
  return result;
}
const PARA = -1; // opposite faces
const META = -1 / sqrt(5); // faces of a dodecahedron that are neither adjacent nor opposite

/** Glue caps onto faces. Cupolas are turned so that their squares meet the triangles around the face. */
function augment(points: Vec3[], cap: Cap, targets: HullFace[]): Vec3[] {
  const triangles = hullFaces(points).filter((f) => f.verts.length === 3);
  const added = targets.flatMap(({ verts, normal, center }) => {
    const n = verts.length;
    const nextToTriangle = verts.findIndex((v, k) => triangles.some((t) => t.verts.includes(v) && t.verts.includes(verts[(k + 1) % n])));
    const k = cap.points.length > 1 ? nextToTriangle : 0;
    const x = norm(sub(centroid([points[verts[k]], points[verts[(k + 1) % n]]]), center));
    const y = cross(normal, x);
    return cap.points.map((p) => add(center, add(add(scale(x, p[0]), scale(y, p[1])), scale(normal, p[2]))));
  });
  return [...points, ...added];
}
const augmented = (points: Vec3[], cap: Cap, count: number, cosine = 0) =>
  augment(points, cap, pickFaces(points, cap.base, count, cosine));

/** Icosahedron without `count` pairwise non-adjacent, non-opposite vertices. */
function diminishedIcosahedron(count: number): Vec3[] {
  const points = icosahedron();
  const removed: Vec3[] = [];
  for (const p of points)
    if (removed.length < count && removed.every((q) => Math.abs(dot(norm(p), norm(q)) - META) < 1e-6)) removed.push(p);
  return points.filter((p) => !removed.includes(p));
}

function augmentedTridiminishedIcosahedron(): Vec3[] {
  const points = diminishedIcosahedron(3);
  const faces = hullFaces(points);
  const pentagons = faces.filter((f) => f.verts.length === 5);
  const target = faces.find(
    (f) => f.verts.length === 3 && pentagons.every((p) => p.verts.filter((v) => f.verts.includes(v)).length === 2),
  )!;
  return augment(points, pyramid(3), [target]);
}

/** Rhombicosidodecahedron with some of its pentagonal cupolas turned ("g") or removed ("d"). */
function rhombi(ops: string, cosine = 0): Vec3[] {
  const points = rhombicosidodecahedron();
  const caps = pickFaces(points, 5, ops.length, cosine);
  return points.flatMap((p, i) => {
    const k = caps.findIndex((c) => c.verts.includes(i));
    if (k < 0) return [p];
    return ops[k] === 'd' ? [] : [rotate(p, caps[k].normal, PI / 5)];
  });
}

// ---- the irregular ones -------------------------------------------------------------

const x2 = (x: number, z: number): Vec3[] => [[x, 0, z], [-x, 0, z]];
const y2 = (y: number, z: number): Vec3[] => [[0, y, z], [0, -y, z]];
const xy4 = (x: number, y: number, z: number): Vec3[] => signs([x, y, 0]).map(([a, b]) => [a, b, z]);
/** Four-fold roto-reflection image, for solids with antiprismatic symmetry. */
const flipTurn = (ps: Vec3[]): Vec3[] => ps.map(([x, y, z]) => [-y, x, -z]);

function snubDisphenoid(): Vec3[] {
  let q = 0.169; // root of 2q^3 + 11q^2 + 4q - 1
  for (let i = 0; i < 20; i++) q -= (2 * q ** 3 + 11 * q ** 2 + 4 * q - 1) / (6 * q ** 2 + 22 * q + 4);
  const r = sqrt(q);
  const s = sqrt((1 - q) / (2 * q));
  const t = 2 * r * s;
  return unitEdges([[t, r, 0], [-t, r, 0], [0, -r, t], [0, -r, -t], [1, -s, 0], [-1, -s, 0], [0, s, 1], [0, s, -1]]);
}

// The constants below solve "all edges have length 1" for the respective symmetric layout.
function snubSquareAntiprism(): Vec3[] {
  const turn = (ps: Vec3[]) => ps.flatMap((p) => [0, 1, 2, 3].map((k) => rotate(p, [0, 0, 1], (k * PI) / 2)));
  const quarter = (r: number, eighths: number, z: number): Vec3 => [r * cos((eighths * PI) / 4), r * sin((eighths * PI) / 4), z];
  const [r, h, z] = [1.2132055458663134, 0.6768685090313561, 0.18560702128217985];
  return turn([quarter(1 / SQRT2, 0, h), quarter(r, 1, z), quarter(r, 0, -z), quarter(1 / SQRT2, 1, -h)]);
}
const sphenocorona = () => [
  ...y2(0.5, 0),
  ...xy4(0.8527269428464169, 0.5, 0.5223569286836385),
  ...y2(0.7894276266608715, 0.9571999001908927),
  ...x2(0.5, 1.3132954242635544),
];
const sphenomegacorona = () => [
  ...y2(0.5, 0),
  ...xy4(0.5946333356326385, 0.5, 0.8039970125282816),
  ...y2(1.283102338831269, 0.6218928580688126),
  ...x2(0.5, 1.6648364469102344),
  ...y2(0.8547430824889651, 1.5255013725848436),
];
const hebesphenomegacorona = () => [
  ...xy4(0.5, 0.5, 0),
  ...xy4(0.7168448157134568, 0.5, 0.9762060878207004),
  ...y2(1.101296042047278, 0.6232520114835396),
  ...x2(0.5, 1.814644115284983),
  ...y2(0.8356590717223669, 1.5873251414880027),
];
function disphenocingulum(): Vec3[] {
  const half = [
    ...y2(0.5, -1.104437942079934),
    ...xy4(0.7671311139834616, 0.5, -0.4629476039153647),
    ...y2(1.1264831470789796, -0.3250029759499703),
  ];
  return [...half, ...flipTurn(half)];
}
const bilunabirotunda = (): Vec3[] => [
  ...signs([1 / 2, 1 / 2, PHI / 2]),
  ...signs([PHI / 2, 0, 0]),
  ...signs([0, PHI ** 2 / 2, 1 / 2]),
];
/** The 12 top vertices of an icosidodecahedron seen along a 3-fold axis, above a unit hexagon. */
function triangularHebesphenorotunda(): Vec3[] {
  const points = icosidodecahedron();
  const [top] = pickFaces(points, 3, 1);
  const n = top.normal;
  const height = (p: Vec3) => dot(p, n);
  const crown = [...points].sort((p, q) => height(q) - height(p)).slice(0, 12);
  // the lowest crown vertices sit above the midpoints of alternate hexagon edges
  const low = crown[11];
  const x = norm(sub(low, scale(n, height(low))));
  const y = cross(n, x);
  const rho = dot(low, x);
  const z = height(low) - sqrt(3 / 4 - (rho - sqrt(3) / 2) ** 2);
  return [...crown, ...ring(6, z).map((p) => add(add(scale(x, p[0]), scale(y, p[1])), scale(n, p[2])))];
}

// ---- catalogue -------------------------------------------------------------------------

export interface Solid {
  /** Stable key, e.g. "P1", "A13", "J92". */
  id: string;
  name: string;
  points: () => Vec3[];
}

export interface Family {
  id: string;
  label: string;
  solids: Solid[];
}

const family = (id: string, label: string, list: [string, () => Vec3[]][]): Family => ({
  id,
  label,
  solids: list.map(([name, points], i) => ({ id: `${id}${i + 1}`, name, points })),
});

export const FAMILIES: Family[] = [
  family('P', 'Platonic', [
    ['Tetrahedron', tetrahedron],
    ['Cube', cube],
    ['Octahedron', octahedron],
    ['Dodecahedron', dodecahedron],
    ['Icosahedron', icosahedron],
  ]),
  family('A', 'Archimedean', [
    ['Truncated tetrahedron', truncatedTetrahedron],
    ['Cuboctahedron', cuboctahedron],
    ['Truncated cube', truncatedCube],
    ['Truncated octahedron', truncatedOctahedron],
    ['Small rhombicuboctahedron', rhombicuboctahedron],
    ['Great rhombicuboctahedron', truncatedCuboctahedron],
    ['Snub cube', snubCube],
    ['Icosidodecahedron', icosidodecahedron],
    ['Truncated dodecahedron', truncatedDodecahedron],
    ['Truncated icosahedron (buckyball)', truncatedIcosahedron],
    ['Small rhombicosidodecahedron', rhombicosidodecahedron],
    ['Great rhombicosidodecahedron', truncatedIcosidodecahedron],
    ['Snub dodecahedron', snubDodecahedron],
  ]),
  family('J', 'Johnson', [
    ['Square pyramid', () => single(pyramid(4))],
    ['Pentagonal pyramid', () => single(pyramid(5))],
    ['Triangular cupola', () => single(cupola(3))],
    ['Square cupola', () => single(cupola(4))],
    ['Pentagonal cupola', () => single(cupola(5))],
    ['Pentagonal rotunda', () => single(rotunda())],
    ['Elongated triangular pyramid', () => single(pyramid(3), 'prism')],
    ['Elongated square pyramid', () => single(pyramid(4), 'prism')],
    ['Elongated pentagonal pyramid', () => single(pyramid(5), 'prism')],
    ['Gyroelongated square pyramid', () => single(pyramid(4), 'antiprism')],
    ['Gyroelongated pentagonal pyramid', () => single(pyramid(5), 'antiprism')],
    ['Triangular bipyramid', () => stack(pyramid(3), 'none', pyramid(3))],
    ['Pentagonal bipyramid', () => stack(pyramid(5), 'none', pyramid(5))],
    ['Elongated triangular bipyramid', () => stack(pyramid(3), 'prism', pyramid(3))],
    ['Elongated square bipyramid', () => stack(pyramid(4), 'prism', pyramid(4))],
    ['Elongated pentagonal bipyramid', () => stack(pyramid(5), 'prism', pyramid(5))],
    ['Gyroelongated square bipyramid', () => stack(pyramid(4), 'antiprism', pyramid(4))],
    ['Elongated triangular cupola', () => single(cupola(3), 'prism')],
    ['Elongated square cupola', () => single(cupola(4), 'prism')],
    ['Elongated pentagonal cupola', () => single(cupola(5), 'prism')],
    ['Elongated pentagonal rotunda', () => single(rotunda(), 'prism')],
    ['Gyroelongated triangular cupola', () => single(cupola(3), 'antiprism')],
    ['Gyroelongated square cupola', () => single(cupola(4), 'antiprism')],
    ['Gyroelongated pentagonal cupola', () => single(cupola(5), 'antiprism')],
    ['Gyroelongated pentagonal rotunda', () => single(rotunda(), 'antiprism')],
    ['Gyrobifastigium', () => stack(cupola(2), 'none', cupola(2), true)],
    ['Triangular orthobicupola', () => stack(cupola(3), 'none', cupola(3))],
    ['Square orthobicupola', () => stack(cupola(4), 'none', cupola(4))],
    ['Square gyrobicupola', () => stack(cupola(4), 'none', cupola(4), true)],
    ['Pentagonal orthobicupola', () => stack(cupola(5), 'none', cupola(5))],
    ['Pentagonal gyrobicupola', () => stack(cupola(5), 'none', cupola(5), true)],
    ['Pentagonal orthocupolarotunda', () => stack(cupola(5), 'none', rotunda())],
    ['Pentagonal gyrocupolarotunda', () => stack(cupola(5), 'none', rotunda(), true)],
    ['Pentagonal orthobirotunda', () => stack(rotunda(), 'none', rotunda())],
    ['Elongated triangular orthobicupola', () => stack(cupola(3), 'prism', cupola(3))],
    ['Elongated triangular gyrobicupola', () => stack(cupola(3), 'prism', cupola(3), true)],
    ['Elongated square gyrobicupola', () => stack(cupola(4), 'prism', cupola(4), true)],
    ['Elongated pentagonal orthobicupola', () => stack(cupola(5), 'prism', cupola(5))],
    ['Elongated pentagonal gyrobicupola', () => stack(cupola(5), 'prism', cupola(5), true)],
    ['Elongated pentagonal orthocupolarotunda', () => stack(cupola(5), 'prism', rotunda())],
    ['Elongated pentagonal gyrocupolarotunda', () => stack(cupola(5), 'prism', rotunda(), true)],
    ['Elongated pentagonal orthobirotunda', () => stack(rotunda(), 'prism', rotunda())],
    ['Elongated pentagonal gyrobirotunda', () => stack(rotunda(), 'prism', rotunda(), true)],
    ['Gyroelongated triangular bicupola', () => stack(cupola(3), 'antiprism', cupola(3))],
    ['Gyroelongated square bicupola', () => stack(cupola(4), 'antiprism', cupola(4))],
    ['Gyroelongated pentagonal bicupola', () => stack(cupola(5), 'antiprism', cupola(5))],
    ['Gyroelongated pentagonal cupolarotunda', () => stack(cupola(5), 'antiprism', rotunda())],
    ['Gyroelongated pentagonal birotunda', () => stack(rotunda(), 'antiprism', rotunda())],
    ['Augmented triangular prism', () => augmented(prism(3), pyramid(4), 1)],
    ['Biaugmented triangular prism', () => augmented(prism(3), pyramid(4), 2, -1 / 2)],
    ['Triaugmented triangular prism', () => augmented(prism(3), pyramid(4), 3, -1 / 2)],
    ['Augmented pentagonal prism', () => augmented(prism(5), pyramid(4), 1)],
    ['Biaugmented pentagonal prism', () => augmented(prism(5), pyramid(4), 2, cos((4 * PI) / 5))],
    ['Augmented hexagonal prism', () => augmented(prism(6), pyramid(4), 1)],
    ['Parabiaugmented hexagonal prism', () => augmented(prism(6), pyramid(4), 2, PARA)],
    ['Metabiaugmented hexagonal prism', () => augmented(prism(6), pyramid(4), 2, -1 / 2)],
    ['Triaugmented hexagonal prism', () => augmented(prism(6), pyramid(4), 3, -1 / 2)],
    ['Augmented dodecahedron', () => augmented(dodecahedron(), pyramid(5), 1)],
    ['Parabiaugmented dodecahedron', () => augmented(dodecahedron(), pyramid(5), 2, PARA)],
    ['Metabiaugmented dodecahedron', () => augmented(dodecahedron(), pyramid(5), 2, META)],
    ['Triaugmented dodecahedron', () => augmented(dodecahedron(), pyramid(5), 3, META)],
    ['Metabidiminished icosahedron', () => diminishedIcosahedron(2)],
    ['Tridiminished icosahedron', () => diminishedIcosahedron(3)],
    ['Augmented tridiminished icosahedron', augmentedTridiminishedIcosahedron],
    ['Augmented truncated tetrahedron', () => augmented(truncatedTetrahedron(), cupola(3), 1)],
    ['Augmented truncated cube', () => augmented(truncatedCube(), cupola(4), 1)],
    ['Biaugmented truncated cube', () => augmented(truncatedCube(), cupola(4), 2, PARA)],
    ['Augmented truncated dodecahedron', () => augmented(truncatedDodecahedron(), cupola(5), 1)],
    ['Parabiaugmented truncated dodecahedron', () => augmented(truncatedDodecahedron(), cupola(5), 2, PARA)],
    ['Metabiaugmented truncated dodecahedron', () => augmented(truncatedDodecahedron(), cupola(5), 2, META)],
    ['Triaugmented truncated dodecahedron', () => augmented(truncatedDodecahedron(), cupola(5), 3, META)],
    ['Gyrate rhombicosidodecahedron', () => rhombi('g')],
    ['Parabigyrate rhombicosidodecahedron', () => rhombi('gg', PARA)],
    ['Metabigyrate rhombicosidodecahedron', () => rhombi('gg', META)],
    ['Trigyrate rhombicosidodecahedron', () => rhombi('ggg', META)],
    ['Diminished rhombicosidodecahedron', () => rhombi('d')],
    ['Paragyrate diminished rhombicosidodecahedron', () => rhombi('gd', PARA)],
    ['Metagyrate diminished rhombicosidodecahedron', () => rhombi('gd', META)],
    ['Bigyrate diminished rhombicosidodecahedron', () => rhombi('ggd', META)],
    ['Parabidiminished rhombicosidodecahedron', () => rhombi('dd', PARA)],
    ['Metabidiminished rhombicosidodecahedron', () => rhombi('dd', META)],
    ['Gyrate bidiminished rhombicosidodecahedron', () => rhombi('gdd', META)],
    ['Tridiminished rhombicosidodecahedron', () => rhombi('ddd', META)],
    ['Snub disphenoid', snubDisphenoid],
    ['Snub square antiprism', snubSquareAntiprism],
    ['Sphenocorona', sphenocorona],
    ['Augmented sphenocorona', () => augmented(sphenocorona(), pyramid(4), 1)],
    ['Sphenomegacorona', sphenomegacorona],
    ['Hebesphenomegacorona', hebesphenomegacorona],
    ['Disphenocingulum', disphenocingulum],
    ['Bilunabirotunda', bilunabirotunda],
    ['Triangular hebesphenorotunda', triangularHebesphenorotunda],
  ]),
];

export const findSolid = (id: string): Solid | undefined => FAMILIES.flatMap((f) => f.solids).find((s) => s.id === id);

export const buildSolid = (solid: Solid): Polyhedron => buildPolyhedron(solid.points());
