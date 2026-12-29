// three.js rendering of a polyhedron, its faces and the line patterns.

import * as THREE from 'three';
import type { Face, Polyhedron } from './geometry';

export const PALETTE = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#8e24aa', '#fb8c00'];

/** Face tint by number of sides. */
const FACE_COLORS: Record<number, THREE.Color> = {
  3: new THREE.Color('#ead3cf'),
  4: new THREE.Color('#d5dfcb'),
  5: new THREE.Color('#c9d3e1'),
  6: new THREE.Color('#efe8d8'),
  8: new THREE.Color('#d8cfe4'),
  10: new THREE.Color('#cbe0e0'),
};
const OUTLINE = '#1a1d26';
/** Height of the faces above the dark core. */
const LIFT = 0.002;

interface FaceView {
  face: Face;
  orient: THREE.Group;
  spinner: THREE.Group;
  poly: THREE.Mesh;
  material: THREE.MeshLambertMaterial;
  angle: number;
  target: number;
}

type P2 = [number, number];

export class SolidView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
  readonly solid = new THREE.Group();
  private faces: FaceView[] = [];
  private polys: THREE.Mesh[] = [];
  private raycaster = new THREE.Raycaster();
  private lineMats: THREE.MeshLambertMaterial[] = PALETTE.map((c) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide }));
  private outlineMat = new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.DoubleSide });
  private dotMat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  private coreMat = new THREE.MeshLambertMaterial({ color: '#232838' });
  private edgeLen = 1;
  /** Share of the canvas height available for the solid. */
  private fit = 1;
  zoom = 1;
  hovered = -1;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene.add(this.solid);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6a7590, 2.0));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-2, 3, 5);
    this.scene.add(sun);
  }

  /** Replace the displayed polyhedron and reset the viewpoint. */
  setSolid(geo: Polyhedron) {
    this.solid.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    for (const fv of this.faces) fv.material.dispose();
    this.solid.clear();
    this.faces = [];
    this.polys = [];
    this.hovered = -1;
    this.edgeLen = geo.edgeLength;
    this.solid.add(new THREE.Mesh(coreGeometry(geo), this.coreMat));
    for (const face of geo.faces) this.buildFace(geo, face);
    this.solid.quaternion.copy(startView(geo));
    this.zoom = 1;
  }

  private buildFace(geo: Polyhedron, face: Face) {
    const c = new THREE.Vector3(...face.center);
    const n = new THREE.Vector3(...face.normal);
    const x = new THREE.Vector3(...geo.vertices[face.verts[0]]).sub(c).normalize();
    const y = new THREE.Vector3().crossVectors(n, x);
    const orient = new THREE.Group();
    orient.position.copy(c);
    orient.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, n));
    const spinner = new THREE.Group();
    spinner.position.z = LIFT; // keep clear of the core
    orient.add(spinner);

    const local = face.verts.map((vi) => {
      const d = new THREE.Vector3(...geo.vertices[vi]).sub(c);
      return [d.dot(x), d.dot(y)] as P2;
    });
    const shape = new THREE.Shape(local.map(([a, b]) => new THREE.Vector2(a * 0.95, b * 0.95)));
    const material = new THREE.MeshLambertMaterial({ color: FACE_COLORS[face.sides] });
    const poly = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
    poly.userData.faceId = face.id;
    spinner.add(poly);
    this.solid.add(orient);
    this.faces.push({ face, orient, spinner, poly, material, angle: 0, target: 0 });
    this.polys.push(poly);
  }

  /** Rebuild the line drawing of every face from its pattern (color per local edge slot). */
  setPatterns(patterns: number[][]) {
    for (const fv of this.faces) {
      for (const child of [...fv.spinner.children]) {
        if (child === fv.poly) continue;
        fv.spinner.remove(child);
        (child as THREE.Mesh).geometry.dispose();
      }
      this.drawLines(fv, patterns[fv.face.id]);
    }
  }

  private drawLines(fv: FaceView, pattern: number[]) {
    const face = fv.face;
    const n = face.sides;
    const apothem = this.edgeLen / (2 * Math.tan(Math.PI / n));
    const mid = (k: number): P2 => {
      const a = (2 * Math.PI * (k + 0.5)) / n;
      return [Math.cos(a) * apothem, Math.sin(a) * apothem];
    };
    // vertex 0 lies on +x, so edge k's midpoint is at angle (k + 0.5) * 2pi/n
    const W = this.edgeLen * 0.15;
    const O = this.edgeLen * 0.25;
    const Z = Math.min(1, this.edgeLen / 0.4) * 0.006; // layer height

    // A triangle has no room for a dot next to a passing line, so its dot is smaller and off center.
    const dot = n === 3 ? 0.55 : 1;
    const end = (k: number): P2 => (n === 3 ? [mid(k)[0] * 0.45, mid(k)[1] * 0.45] : [0, 0]);

    const byColor = new Map<number, number[]>();
    pattern.forEach((c, k) => {
      if (c >= 0) byColor.set(c, [...(byColor.get(c) ?? []), k]);
    });
    const lines = [...byColor.entries()].sort((a, b) => b[1].length - a[1].length); // terminals last (on top)
    lines.forEach(([color, slots], i) => {
      const z = (i + 0.7) * Z;
      let pts: P2[];
      if (slots.length === 2) {
        const [p, q] = [mid(slots[0]), mid(slots[1])];
        let sep = Math.abs(slots[0] - slots[1]);
        sep = Math.min(sep, n - sep);
        const pull = n === 3 ? 0.2 : sep === 1 ? 0.5 : 0.6;
        const p1: P2 = [p[0] * (1 - pull), p[1] * (1 - pull)];
        const q1: P2 = [q[0] * (1 - pull), q[1] * (1 - pull)];
        pts = bezier(p, p1, q1, q, 24);
      } else {
        pts = [mid(slots[0]), end(slots[0])];
      }
      this.addMesh(fv, ribbon(pts, O, z), this.outlineMat);
      this.addMesh(fv, ribbon(pts, W, z + 2 * Z / 6), this.lineMats[color]);
      if (slots.length === 1) {
        const c = end(slots[0]);
        this.addMesh(fv, disc(c, dot * O * 1.15, z + 1 * Z / 6), this.outlineMat);
        this.addMesh(fv, disc(c, dot * W * 1.45, z + 3 * Z / 6), this.lineMats[color]);
        this.addMesh(fv, disc(c, dot * W * 0.45, z + 4 * Z / 6), this.dotMat);
      }
    });
  }

  private addMesh(fv: FaceView, g: THREE.BufferGeometry, m: THREE.Material) {
    const mesh = new THREE.Mesh(g, m);
    mesh.raycast = () => {}; // only polygons are pickable
    fv.spinner.add(mesh);
  }

  /** Set the logical rotation of a face; animate unless instant. */
  setRotation(faceId: number, steps: number, instant = false) {
    const fv = this.faces[faceId];
    fv.target = (steps * 2 * Math.PI) / fv.face.sides;
    if (instant) fv.angle = fv.target;
  }

  setHighlight(matched: boolean[] | null) {
    for (const fv of this.faces) {
      fv.material.color.copy(FACE_COLORS[fv.face.sides]);
      if (matched && matched[fv.face.id]) fv.material.color.lerp(new THREE.Color('#b8f0b0'), 0.55);
      fv.material.emissive.set(fv.face.id === this.hovered ? '#3a3a2a' : '#000000');
    }
  }

  pick(clientX: number, clientY: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const p = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(p, this.camera);
    const hit = this.raycaster.intersectObjects(this.polys, false)[0];
    return hit ? (hit.object.userData.faceId as number) : -1;
  }

  /** Rotate the whole solid by a screen-space drag (pixels). */
  dragBy(dx: number, dy: number) {
    const rect = this.canvas.getBoundingClientRect();
    const speed = 3.2 / Math.min(rect.width, rect.height) / this.zoom;
    const angle = Math.hypot(dx, dy) * speed;
    if (angle === 0) return;
    const axis = new THREE.Vector3(dy, dx, 0).normalize();
    this.solid.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle));
  }

  /** Fit to the canvas, centering the solid between `top` and `bottom` pixels taken by the UI. */
  resize(top: number, bottom: number) {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.fit = Math.min(w, Math.max(h - top - bottom, h / 3)) / h;
    this.camera.setViewOffset(w, h, 0, (bottom - top) / 2, w, h);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Advance animations; returns true while anything is still moving. */
  frame(dt: number): boolean {
    const half = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const d = 1.02 / Math.sin(Math.atan(Math.tan(half) * this.fit)) / this.zoom;
    this.camera.position.set(0, 0, d);
    this.camera.lookAt(0, 0, 0);

    let moving = false;
    const k = 1 - Math.exp(-dt * 18);
    for (const fv of this.faces) {
      const diff = fv.target - fv.angle;
      if (Math.abs(diff) > 1e-4) {
        fv.angle += diff * k;
        moving = true;
      } else fv.angle = fv.target;
      fv.spinner.rotation.z = fv.angle;
    }
    this.renderer.render(this.scene, this.camera);
    return moving;
  }
}

/**
 * The main axis of most solids is z: show it upright, slightly tilted towards the viewer,
 * and turned so that as many faces as possible can be seen well.
 */
function startView(geo: Polyhedron): THREE.Quaternion {
  let best = new THREE.Quaternion();
  let most = -1;
  for (let turn = 0; turn < 24; turn++) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + 0.45, 0, -0.35 + (turn * Math.PI) / 12));
    const visible = geo.faces.filter((f) => new THREE.Vector3(...f.normal).applyQuaternion(q).z > 0.25).length;
    if (visible > most) {
      most = visible;
      best = q;
    }
  }
  return best;
}

/** The polyhedron itself, visible in the gaps between the faces. */
function coreGeometry(geo: Polyhedron): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const { verts } of geo.faces)
    for (let k = 1; k + 1 < verts.length; k++) for (const v of [verts[0], verts[k], verts[k + 1]]) pos.push(...geo.vertices[v]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function bezier(p0: P2, p1: P2, p2: P2, p3: P2, steps: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
  }
  return out;
}

/** Flat strip of the given width along a 2D polyline, at height z. */
function ribbon(pts: P2[], width: number, z: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const h = width / 2;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    pos.push(pts[i][0] - ty * h, pts[i][1] + tx * h, z, pts[i][0] + ty * h, pts[i][1] - tx * h, z);
    if (i > 0) {
      const j = i * 2;
      idx.push(j - 2, j - 1, j, j - 1, j + 1, j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

function disc([x, y]: P2, r: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(r, 28);
  g.translate(x, y, z);
  return g;
}
