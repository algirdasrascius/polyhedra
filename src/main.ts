import './style.css';
import { DENSITIES, OPEN_SHARES, generate } from './generator';
import type { Polyhedron } from './geometry';
import { FAMILIES, buildSolid, findSolid } from './solids';
import type { Solid } from './solids';
import { PALETTE, SolidView } from './view';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('solid');
const familySel = $<HTMLSelectElement>('family');
const shapeSel = $<HTMLSelectElement>('shape');
const colorsSel = $<HTMLSelectElement>('colors');
const densitySel = $<HTMLSelectElement>('density');
const openSel = $<HTMLSelectElement>('open');
const assistBox = $<HTMLInputElement>('assist');
const movesEl = $('moves');
const timeEl = $('time');
const leftEl = $('left');
const swatches = $('swatches');
const overlay = $('overlay');
const help = $('help');
const busy = $('busy');

for (const f of FAMILIES) familySel.add(new Option(f.label, f.id));
for (const d of DENSITIES) densitySel.add(new Option(d.label, d.id));
for (const o of OPEN_SHARES) openSel.add(new Option(o.label, o.id));
// Storage may be missing or throw (sandboxed frames); the game works without it.
const store = {
  get(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  },
};
interface Settings {
  solid: string;
  colors: number;
  density: string;
  open: string;
  assist: boolean;
}
const saveSettings = () => {
  const settings: Settings = {
    solid: shapeSel.value,
    colors: Number(colorsSel.value),
    density: densitySel.value,
    open: openSel.value,
    assist: assistBox.checked,
  };
  store.set('polyhedra.settings', JSON.stringify(settings));
};

const DEFAULT_SOLID = findSolid('A10')!; // the buckyball

/** Fill the shape list with the solids of one family. */
function listShapes(familyId: string) {
  const { solids } = FAMILIES.find((f) => f.id === familyId)!;
  shapeSel.replaceChildren(...solids.map((s) => new Option(s.name, s.id)));
}
function selectSolid(solid: Solid) {
  familySel.value = FAMILIES.find((f) => f.solids.includes(solid))!.id;
  listShapes(familySel.value);
  shapeSel.value = solid.id;
}

let saved: Partial<Settings> = {};
try {
  saved = JSON.parse(store.get('polyhedra.settings') ?? '{}') ?? {};
} catch {
  /* ignore */
}
selectSolid(findSolid(saved.solid ?? '') ?? DEFAULT_SOLID);
colorsSel.value = String(saved.colors);
if (!colorsSel.value) colorsSel.value = '4';
densitySel.value = saved.density ?? '';
if (!densitySel.value) densitySel.value = 'medium';
openSel.value = saved.open ?? '';
if (!openSel.value) openSel.value = '50';
assistBox.checked = !!saved.assist;

const view = new SolidView(canvas);

// ---- game state -----------------------------------------------------------
let geo: Polyhedron;
let solidId = ''; // the solid that geo was built from
let patterns: number[][] = []; // per face: color per local edge slot in solved orientation
let rot: number[] = []; // per face: rotation in steps (CCW positive)
let moves = 0;
let startTime = 0;
let solvedAt = 0;
let solved = false;
let newGameTimer = 0;
let solvedTimer = 0;

const mod = (a: number, n: number) => ((a % n) + n) % n;
const shown = (f: number, slot: number) => {
  const n = geo.faces[f].sides;
  return patterns[f][mod(slot - rot[f], n)];
};

function mismatches(): { count: number; faceOk: boolean[] } {
  const faceOk = geo.faces.map(() => true);
  let count = 0;
  for (const e of geo.edges) {
    if (shown(e.f[0], e.slot[0]) !== shown(e.f[1], e.slot[1])) {
      count++;
      faceOk[e.f[0]] = faceOk[e.f[1]] = false;
    }
  }
  return { count, faceOk };
}

function refreshStatus() {
  if (!patterns.length) return; // still generating the first puzzle
  const { count, faceOk } = mismatches();
  leftEl.textContent = String(count);
  movesEl.textContent = String(moves);
  view.setHighlight(assistBox.checked || solved ? faceOk : null);
  if (count === 0 && !solved) {
    solved = true;
    solvedAt = Date.now();
    view.setHighlight(faceOk);
    $('solved-stats').textContent = `${moves} moves · ${fmtTime(solvedAt - startTime)}`;
    solvedTimer = window.setTimeout(() => overlay.classList.add('show'), 450);
  }
}

/** Start a puzzle with the selected settings. */
function newGame() {
  const solid = findSolid(shapeSel.value)!;
  const colors = Number(colorsSel.value);
  const density = DENSITIES.find((d) => d.id === densitySel.value)!;
  const { share } = OPEN_SHARES.find((o) => o.id === openSel.value)!;
  saveSettings();
  overlay.classList.remove('show');
  clearTimeout(solvedTimer);
  busy.classList.add('show');
  // let the "generating" note paint before the (short) blocking generation
  clearTimeout(newGameTimer);
  newGameTimer = window.setTimeout(() => {
    if (solid.id !== solidId) {
      geo = buildSolid(solid);
      solidId = solid.id;
      view.setSolid(geo);
    }
    const sol = generate(geo, colors, density.fraction, share);
    patterns = geo.faces.map((f) => f.edges.map((e) => sol.edgeColor[e]));
    shuffleFaces();
    startGame(solid, colors);
    busy.classList.remove('show');
  }, 30);
}

/** Pick everything at random: kind of solid, shape, colors, density and share of open lines. */
function randomGame() {
  const pick = <T>(list: ArrayLike<T>) => list[Math.floor(Math.random() * list.length)];
  // choose the family first, otherwise nearly every game would be a Johnson solid
  let solid: Solid;
  do solid = pick(pick(FAMILIES).solids);
  while (solid.id === solidId);
  selectSolid(solid);
  colorsSel.value = pick(colorsSel.options).value;
  densitySel.value = pick(densitySel.options).value;
  openSel.value = pick(openSel.options).value;
  newGame();
}

/** Turn every face randomly, avoiding positions that happen to be (almost) solved. */
function shuffleFaces() {
  const enough = Math.min(10, geo.edges.length / 2);
  let most = -1;
  for (let i = 0; i < 100 && most < enough; i++) {
    const previous = rot;
    rot = geo.faces.map((f) => Math.floor(Math.random() * f.sides));
    const { count } = mismatches();
    if (count > most) most = count;
    else rot = previous;
  }
}

/** Show the current patterns and rotations as a fresh game. */
function startGame(solid: Solid, colors: number) {
  view.setPatterns(patterns);
  rot.forEach((r, f) => view.setRotation(f, r, true));
  moves = 0;
  startTime = 0;
  solved = false;
  $('solid-name').textContent = solid.name;
  $('solid-info').textContent = `${geo.faces.length} faces · ${geo.edges.length} edges · ${geo.vertices.length} vertices`;
  swatches.innerHTML = PALETTE.slice(0, colors).map((c) => `<i style="background:${c}"></i>`).join('');
  refreshStatus();
  layout(); // the bars may have changed height
}

function rotateFace(f: number, dir: 1 | -1) {
  if (solved || f < 0) return;
  rot[f] += dir;
  view.setRotation(f, rot[f]);
  moves++;
  if (!startTime) startTime = Date.now();
  refreshStatus();
  wake();
}

function fmtTime(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---- input ------------------------------------------------------------------
const pointers = new Map<number, { x: number; y: number }>();
let tap: { x: number; y: number; t: number; button: number; shift: boolean } | null = null;
let pinchDist = 0;
let velocity = { x: 0, y: 0 };
let lastMoveT = 0;

canvas.addEventListener('pointerdown', (ev) => {
  canvas.setPointerCapture(ev.pointerId);
  pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  velocity = { x: 0, y: 0 };
  if (pointers.size === 1) tap = { x: ev.clientX, y: ev.clientY, t: performance.now(), button: ev.button, shift: ev.shiftKey };
  else {
    tap = null;
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
  }
});

canvas.addEventListener('pointermove', (ev) => {
  const p = pointers.get(ev.pointerId);
  if (!p) {
    if (ev.pointerType === 'mouse') {
      const f = view.pick(ev.clientX, ev.clientY);
      if (f !== view.hovered) {
        view.hovered = f;
        refreshStatus();
        wake();
      }
    }
    return;
  }
  const dx = ev.clientX - p.x;
  const dy = ev.clientY - p.y;
  p.x = ev.clientX;
  p.y = ev.clientY;
  if (pointers.size === 1) {
    if (tap && Math.hypot(ev.clientX - tap.x, ev.clientY - tap.y) > 8) tap = null;
    if (!tap) {
      view.dragBy(dx, dy);
      const now = performance.now();
      const dt = Math.max(1, now - lastMoveT);
      lastMoveT = now;
      velocity = { x: (dx / dt) * 16, y: (dy / dt) * 16 };
      wake();
    }
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist > 0) setZoom(view.zoom * (d / pinchDist));
    pinchDist = d;
  }
});

function endPointer(ev: PointerEvent) {
  if (!pointers.delete(ev.pointerId)) return;
  if (tap && pointers.size === 0 && ev.type === 'pointerup') {
    const f = view.pick(ev.clientX, ev.clientY);
    rotateFace(f, tap.button === 2 || tap.shift ? 1 : -1);
  }
  if (performance.now() - lastMoveT > 80) velocity = { x: 0, y: 0 };
  tap = null;
  wake();
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => {
  if (view.hovered !== -1 && pointers.size === 0) {
    view.hovered = -1;
    refreshStatus();
    wake();
  }
});
canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
canvas.addEventListener(
  'wheel',
  (ev) => {
    ev.preventDefault();
    setZoom(view.zoom * Math.exp(-ev.deltaY * 0.0015));
  },
  { passive: false },
);

function setZoom(z: number) {
  view.zoom = Math.min(2.6, Math.max(0.7, z));
  wake();
}

// ---- UI ---------------------------------------------------------------------
$('new').addEventListener('click', newGame);
$('random').addEventListener('click', randomGame);
familySel.addEventListener('change', () => {
  listShapes(familySel.value);
  newGame();
});
shapeSel.addEventListener('change', newGame);
$('again').addEventListener('click', newGame);
$('again-random').addEventListener('click', randomGame);
$('close-solved').addEventListener('click', () => overlay.classList.remove('show'));
$('help-btn').addEventListener('click', () => help.classList.toggle('show'));
$('help-close').addEventListener('click', () => help.classList.remove('show'));
assistBox.addEventListener('change', () => {
  saveSettings();
  refreshStatus();
  wake();
});
colorsSel.addEventListener('change', newGame);
densitySel.addEventListener('change', newGame);
openSel.addEventListener('change', newGame);
function layout() {
  const top = document.querySelector('.hud')!.getBoundingClientRect().bottom;
  const bottom = window.innerHeight - document.querySelector('.controls')!.getBoundingClientRect().top;
  view.resize(top, bottom);
  wake();
}
window.addEventListener('resize', layout);

// ---- render loop (sleeps when idle) -----------------------------------------
let running = false;
let last = 0;
function wake() {
  if (running) return;
  running = true;
  last = performance.now();
  requestAnimationFrame(loop);
}
function loop(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  let active = view.frame(dt);
  if (pointers.size === 0 && Math.hypot(velocity.x, velocity.y) > 0.05) {
    view.dragBy(velocity.x, velocity.y);
    const decay = Math.exp(-dt * 3);
    velocity = { x: velocity.x * decay, y: velocity.y * decay };
    active = true;
  }
  if (solved) {
    view.dragBy(0.6, 0.15);
    active = true;
  }
  if (active || pointers.size > 0) requestAnimationFrame(loop);
  else running = false;
}

setInterval(() => {
  timeEl.textContent = startTime ? fmtTime((solved ? solvedAt : Date.now()) - startTime) : '0:00';
}, 250);

layout();
if (!store.get('polyhedra.seenHelp')) {
  help.classList.add('show');
  store.set('polyhedra.seenHelp', '1');
}

newGame();

// Dev-only helper for testing: window.__game.solve() rotates all but the first face into place.
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__game = {
    solve(leave = 1) {
      rot.forEach((_, f) => {
        if (f >= leave) {
          rot[f] = 0;
          view.setRotation(f, 0);
        }
      });
      refreshStatus();
      wake();
      return rot.slice(0, leave);
    },
    rotate: rotateFace,
  };
}
