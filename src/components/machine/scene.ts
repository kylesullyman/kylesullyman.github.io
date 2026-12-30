/**
 * The machine: a desktop computer on a desk, rendered in real time and
 * reduced to 1-bit toner. Composed from a notebook sketch: computer lower
 * right under a rainbow arc, cables hanging in from the top, a shadow that
 * dithers away to the left. The keyboard presses along with the real one.
 *
 * The scene is drawn at one texel per PIXEL css pixels, then a second pass
 * outlines it from depth and orders-dithers it. Greys become ink or paper;
 * anything saturated (screen, disc, lamp) keeps its colour.
 *
 * The earlier winged version is kept in ./seraph; index.astro picks which.
 */
import * as THREE from 'three';

import { BLUE, Face } from './face';

const PIXEL = 2;

const grey = (v: number) => new THREE.MeshLambertMaterial({ color: new THREE.Color(v, v, v) });

function roundedRect(w: number, h: number, r: number, target: THREE.Path) {
  const x = -w / 2;
  const y = -h / 2;
  target.moveTo(x + r, y);
  target.lineTo(x + w - r, y);
  target.quadraticCurveTo(x + w, y, x + w, y + r);
  target.lineTo(x + w, y + h - r);
  target.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  target.lineTo(x + r, y + h);
  target.quadraticCurveTo(x, y + h, x, y + h - r);
  target.lineTo(x, y + r);
  target.quadraticCurveTo(x, y, x + r, y);
  return target;
}

/** Rounded slab standing on z = 0, facing +z. */
function slab(w: number, h: number, r: number, depth: number, bevel = 0.05) {
  const shape = roundedRect(w, h, r, new THREE.Shape()) as THREE.Shape;
  return new THREE.ExtrudeGeometry(shape, { depth, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
}

/** Origin at the bottom centre of the front face. */
function buildMonitor(face: Face) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.62;
  group.add(body);
  const casing = grey(0.82);
  const dark = grey(0.03);

  const front = roundedRect(3.2, 2.8, 0.16, new THREE.Shape()) as THREE.Shape;
  const hole = roundedRect(2.44, 1.86, 0.2, new THREE.Path());
  front.holes.push(new THREE.Path(hole.getPoints(8).map((p) => p.add(new THREE.Vector2(0, 0.2)))));
  const bezel = new THREE.Mesh(
    new THREE.ExtrudeGeometry(front, { depth: 0.55, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }),
    casing,
  );
  bezel.position.z = -0.6;
  body.add(bezel);

  // Housing: a slightly smaller box behind the bezel, then the tube's taper.
  const box = new THREE.Mesh(slab(3.0, 2.6, 0.12, 1.05), casing);
  box.position.z = -1.75;
  body.add(box);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.0, 0.8, 4, 1), casing);
  tube.geometry.rotateY(Math.PI / 4).rotateX(-Math.PI / 2);
  tube.scale.y = 0.86;
  tube.position.z = -2.15;
  body.add(tube);
  for (let i = 0; i < 7; i++) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.1, 0.055), dark);
    vent.position.set(1.55, 0.45, -1.62 + i * 0.13);
    body.add(vent);
  }

  const texture = new THREE.CanvasTexture(face.canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const glass = new THREE.PlaneGeometry(2.5, 1.92, 16, 12);
  const pos = glass.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, 0.12 - 0.08 * (pos.getX(i) ** 2 / 1.5 + pos.getY(i) ** 2));
  }
  const screen = new THREE.Mesh(glass, new THREE.MeshBasicMaterial({ map: texture }));
  screen.position.set(0, 0.2, -0.24);
  body.add(screen);

  const slot = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.07, 0.04), dark);
  slot.position.set(-0.75, -1.08, 0.01);
  body.add(slot);
  for (const x of [0.45, 0.78]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 16), dark);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(x, -1.08, 0.03);
    body.add(knob);
  }
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.05), new THREE.MeshBasicMaterial({ color: BLUE }));
  lamp.position.set(1.18, -1.08, 0.02);
  body.add(lamp);

  const foot = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.24, 1.6), grey(0.12));
  foot.position.set(0, 0.1, -1.0);
  group.add(foot);

  return { group, screen, texture };
}

function buildHalo() {
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { turn: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 p;
      void main() {
        p = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    // A compact disc: hue runs along the radius, brightness in broad streaks.
    fragmentShader: /* glsl */ `
      uniform float turn;
      varying vec2 p;
      void main() {
        float a = atan(p.y, p.x) + turn;
        float r = length(p);
        float streak = pow(abs(cos(a * 1.5)), 2.5) + 0.7 * pow(abs(cos(a * 1.5 + 0.9)), 8.0);
        vec3 hue = 0.5 + 0.5 * cos(6.2831 * (r * 1.25 + sin(a) * 0.12 + vec3(0.0, 0.33, 0.67)));
        float base = 0.6 + 0.12 * sin(r * 150.0);
        vec3 c = mix(vec3(base), hue, clamp(streak, 0.0, 1.0));
        if (r > 0.975) c = vec3(0.95);
        gl_FragColor = vec4(c * c, 1.0);
      }`,
  });
  return new THREE.Mesh(new THREE.RingGeometry(0.16, 1, 128), material);
}

/** Physical layout, ANSI. Each key: KeyboardEvent.code, width in units. */
type KeyDef = [code: string, width: number];
const letters = (chars: string): KeyDef[] => [...chars].map((c) => [`Key${c}`, 1]);
const ROWS: KeyDef[][] = [
  [
    ['Backquote', 1],
    ...[...'1234567890'].map((c): KeyDef => [`Digit${c}`, 1]),
    ['Minus', 1], ['Equal', 1], ['Backspace', 2],
  ],
  [['Tab', 1.5], ...letters('QWERTYUIOP'), ['BracketLeft', 1], ['BracketRight', 1], ['Backslash', 1.5]],
  [['CapsLock', 1.75], ...letters('ASDFGHJKL'), ['Semicolon', 1], ['Quote', 1], ['Enter', 2.25]],
  [
    ['ShiftLeft', 2.25], ...letters('ZXCVBNM'),
    ['Comma', 1], ['Period', 1], ['Slash', 1], ['ShiftRight', 2.75],
  ],
  [
    ['ControlLeft', 1.25], ['AltLeft', 1.25], ['MetaLeft', 1.25], ['Space', 6.25],
    ['MetaRight', 1.25], ['AltRight', 1.25], ['ContextMenu', 1.25], ['ControlRight', 1.25],
  ],
];

interface Key {
  mesh: THREE.Mesh;
  top: THREE.MeshLambertMaterial;
  held: boolean;
  /** Even a quick tap stays down until this time, so it can be seen. */
  until: number;
  down: number;
}

const KEY_UNIT = 0.285;
const KEY_ROW = 0.31;

/** Lies on y = 0, back edge at z = 0. */
function buildKeyboard() {
  const group = new THREE.Group();
  const keys = new Map<string, Key>();
  const width = 15 * KEY_UNIT;
  const depth = ROWS.length * KEY_ROW;

  // Deck and keys share one tilted frame, so the keys sit on the slope.
  const deck = new THREE.Group();
  deck.position.set(0, 0.42, 0.12);
  deck.rotation.x = 0.13;
  group.add(deck);
  const tray = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.3, depth + 0.3), grey(0.5));
  tray.position.set(0, -0.17, depth / 2);
  const well = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.02, depth + 0.04), grey(0));
  well.position.set(0, -0.012, depth / 2);
  deck.add(tray, well);

  const sides = grey(0.22);
  ROWS.forEach((row, line) => {
    let x = -width / 2;
    for (const [code, units] of row) {
      const w = units * KEY_UNIT - 0.045;
      const cap = new THREE.BoxGeometry(w, 0.2, KEY_ROW - 0.045);
      const pos = cap.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) > 0) pos.setXYZ(i, pos.getX(i) - Math.sign(pos.getX(i)) * 0.028, 0.1, pos.getZ(i) * 0.82);
      }
      cap.computeVertexNormals();
      // Two materials: everything but the top, then the top.
      cap.clearGroups();
      cap.addGroup(0, 12, 0);
      cap.addGroup(12, 6, 1);
      cap.addGroup(18, 18, 0);
      const top = grey(1);
      const mesh = new THREE.Mesh(cap, [sides, top]);
      mesh.position.set(x + (units * KEY_UNIT) / 2, 0.1, (line + 0.5) * KEY_ROW);
      deck.add(mesh);
      keys.set(code, { mesh, top, held: false, until: 0, down: 0 });
      x += units * KEY_UNIT;
    }
  });
  return { group, keys };
}

/**
 * The desk is only an outline and a shadow on the page. It writes a shadow
 * density into alpha, below the 0.5 that marks solid objects; the toner pass
 * turns that into ink on bare paper. It still hides the disc behind it.
 */
const DESK = { left: -4.5, right: 30, back: -3.3, front: 70, taper: 0.3 };
function buildDesk() {
  const { left, right, back, front, taper } = DESK;
  const plane = new THREE.PlaneGeometry(right - left, front - back);
  plane.rotateX(-Math.PI / 2).translate((left + right) / 2, 0, (back + front) / 2);
  // The left edge closes in toward the viewer, as in the sketch.
  const pos = plane.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getX(i) < 0) pos.setX(i, left + taper * (pos.getZ(i) - back));
  }
  const material = new THREE.ShaderMaterial({
    blending: THREE.NoBlending,
    vertexShader: /* glsl */ `
      varying vec2 p;
      void main() {
        p = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 p;
      float box(vec2 q, vec2 centre, vec2 half_) {
        vec2 d = abs(q - centre) - half_;
        return length(max(d, 0.0));
      }
      void main() {
        // Light comes from the right, so shadows lean left and thin out.
        vec2 lean = vec2(p.x, p.y + 0.3 * min(0.0, p.x + 1.6));
        float monitor = 1.5 * exp(-box(lean, vec2(0.0, -1.0), vec2(1.55, 1.1)) * 0.95);
        float mat = 0.9 * exp(-box(p, vec2(-0.2, 1.65), vec2(2.45, 1.05)) * 4.0);
        float d = clamp(max(monitor * step(p.x, 1.3), mat), 0.0, 1.0);
        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.02 + 0.4 * d);
      }`,
  });
  return new THREE.Mesh(plane, material);
}

/**
 * Cables, as fractions of the sketch's page (u across, v down).
 * `loose` hang from the top left; `wired` are drawn relative to the monitor
 * and finish at a point on it, in monitor space.
 */
type Point2 = [number, number];
const LOOSE: { r: number; path: Point2[] }[] = [
  { r: 0.055, path: [[0.09, -0.06], [0.015, 0.06], [0.045, 0.15], [0.03, 0.25], [0.065, 0.37], [0.06, 0.45]] },
  { r: 0.035, path: [[0.125, -0.06], [0.1, 0.06], [0.14, 0.15], [0.145, 0.25]] },
  { r: 0.045, path: [[0.22, -0.06], [0.2, 0.04], [0.225, 0.1], [0.23, 0.18]] },
  { r: 0.06, path: [[0.29, -0.06], [0.25, 0.2], [0.275, 0.36], [0.28, 0.44]] },
];
const WIRED: { r: number; back?: number; path: Point2[]; end?: [number, number, number] }[] = [
  { r: 0.05, path: [[0.725, -0.08], [0.715, 0.03], [0.76, 0.08], [0.82, 0.11], [0.8, 0.24], [0.77, 0.32]], end: [-0.5, 3.0, -1.0] },
  { r: 0.07, path: [[0.82, -0.08], [0.83, 0.1], [0.86, 0.18], [0.845, 0.3]], end: [0.2, 3.0, -1.3] },
  { r: 0.045, path: [[0.88, -0.08], [0.92, 0.07], [0.9, 0.2], [0.875, 0.32]], end: [0.65, 3.0, -0.9] },
  { r: 0.035, path: [[0.93, -0.08], [0.885, 0.12], [0.885, 0.24], [0.9, 0.33]], end: [1.0, 3.0, -1.5] },
  { r: 0.06, path: [[0.965, -0.08], [0.955, 0.17], [0.985, 0.35], [0.985, 0.5]], end: [0.9, 0.5, -1.9] },
  { r: 0.05, path: [[1.12, 0.14], [1.0, 0.24], [0.95, 0.31]], end: [1.35, 3.0, -1.2] },
  { r: 0.04, path: [[1.12, 0.42], [1.02, 0.38], [0.965, 0.38]], end: [1.5, 2.5, -2.0] },
  { r: 0.045, path: [[1.12, 0.48], [1.02, 0.53], [0.99, 0.62]], end: [0.9, 0.7, -1.6] },
  // The tangle behind: these pass further back and vanish behind the casing.
  { r: 0.08, back: 1.6, path: [[0.79, -0.08], [0.775, 0.08], [0.8, 0.2], [0.785, 0.33]], end: [-0.2, 2.2, -2.2] },
  { r: 0.04, back: 1.9, path: [[0.76, -0.08], [0.79, 0.06], [0.745, 0.17], [0.73, 0.28], [0.75, 0.37]], end: [-0.7, 2.0, -2.2] },
  { r: 0.055, back: 1.4, path: [[0.855, -0.08], [0.8, 0.1], [0.825, 0.22], [0.865, 0.34]], end: [0.4, 2.2, -2.2] },
  { r: 0.035, back: 2.1, path: [[0.9, -0.08], [0.945, 0.12], [0.93, 0.25], [0.86, 0.36]], end: [0.5, 2.2, -2.3] },
  { r: 0.07, back: 1.7, path: [[1.01, -0.08], [1.0, 0.1], [0.93, 0.2], [0.925, 0.36]], end: [0.9, 2.0, -2.2] },
  { r: 0.04, back: 1.5, path: [[1.12, 0.06], [1.03, 0.16], [0.97, 0.22], [0.945, 0.38]], end: [1.0, 1.8, -2.2] },
  { r: 0.06, back: 1.8, path: [[1.12, 0.3], [1.03, 0.33], [1.0, 0.45], [0.96, 0.52]], end: [1.0, 1.4, -2.2] },
  // Slack loops that swing out past the left side and tuck back in.
  { r: 0.05, back: 1.6, path: [[0.7, -0.08], [0.69, 0.1], [0.655, 0.24], [0.625, 0.38], [0.64, 0.5]], end: [-0.9, 1.3, -2.2] },
  { r: 0.035, back: 2.0, path: [[0.745, -0.08], [0.7, 0.14], [0.69, 0.28], [0.65, 0.4], [0.655, 0.47]], end: [-0.9, 1.7, -2.3] },
];

const TONER = /* glsl */ `
  uniform sampler2D colour;
  uniform sampler2D depth;
  uniform vec2 size;
  uniform float reveal;
  uniform float step_;
  uniform vec3 ink;
  uniform vec3 paper;

  float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
  float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
  float bayer8(vec2 a) { return bayer4(0.5 * a) * 0.25 + bayer2(a); }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float z(vec2 o) {
    float d = texture2D(depth, (gl_FragCoord.xy + o) / size).r * 2.0 - 1.0;
    return 2.0 * NEAR * FAR / (FAR + NEAR - d * (FAR - NEAR));
  }

  void main() {
    vec4 c = texture2D(colour, gl_FragCoord.xy / size);
    float grain = hash(floor(gl_FragCoord.xy));
    // Coarse blocks arrive at different times, so it assembles as it appears.
    if (reveal < 1.0 && reveal < hash(floor(gl_FragCoord.xy / 9.0)) * 0.6 + grain * 0.4) discard;

    float here = z(vec2(0.0));
    float jump = max(
      max(z(vec2(1.0, 0.0)), z(vec2(-1.0, 0.0))),
      max(z(vec2(0.0, 1.0)), z(vec2(0.0, -1.0)))) - here;
    // Low alpha marks the desk: bare paper carrying only a shadow density.
    if (c.a < 0.5) {
      float edge = step(3.0, jump) * step(0.001, c.a);
      if (edge < 0.5 && (c.a - 0.02) / 0.4 < mix(bayer8(gl_FragCoord.xy), grain, 0.3) + 0.02) discard;
      gl_FragColor = vec4(ink, 1.0);
      return;
    }
    if (jump > step_) { gl_FragColor = vec4(ink, 1.0); return; }

    vec3 s = pow(c.rgb, vec3(1.0 / 2.2));
    float hi = max(s.r, max(s.g, s.b));
    float lo = min(s.r, min(s.g, s.b));
    float t = mix(bayer8(gl_FragCoord.xy), grain, 0.16);
    if (hi - lo > 0.16) {
      gl_FragColor = vec4(floor(s * 3.0 + t) / 3.0, 1.0);
      return;
    }
    float l = dot(s, vec3(0.3, 0.59, 0.11));
    l = (l - 0.12) * 1.18;
    gl_FragColor = vec4(l > t ? paper : ink, 1.0);
  }`;

/**
 * Rubber sheathing: near-black at the edges with one hard glint along the
 * length, so every cable in a crowd keeps its own outline after dithering.
 */
function rubber(body: number) {
  return new THREE.ShaderMaterial({
    uniforms: { body: { value: body } },
    vertexShader: /* glsl */ `
      attribute vec3 along;
      varying vec3 n;
      varying vec3 eye;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        n = normalMatrix * normal;
        // Drop the part of the view that looks along the cable.
        vec3 run = normalize(normalMatrix * along);
        eye = -p.xyz + run * dot(p.xyz, run);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform float body;
      varying vec3 n;
      varying vec3 eye;
      void main() {
        // Measured against the eye, so it holds whichever way the cable runs.
        float facing = dot(normalize(n), normalize(eye));
        float glint = smoothstep(0.94, 0.975, facing);
        gl_FragColor = vec4(vec3(body * smoothstep(0.5, 0.85, facing) + glint * 0.7), 1.0);
      }`,
  });
}

/** Small repeatable random source (mulberry32). */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Which of the `LOOSE` cables is live, and shorts out now and then. */
const LIVE = 3;

/** Short bursts of sparks that fall away from a point. */
function buildSparks() {
  const group = new THREE.Group();
  // No depth, so the toner pass doesn't outline them: they are too small to
  // survive it. Transparent only to be drawn after everything solid.
  const materials = [0xffd000, 0xff6a00, 0xff2a00].map(
    (color) => new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.NoBlending, depthWrite: false }),
  );
  const shape = new THREE.PlaneGeometry(1, 1);
  const down = new THREE.Vector3(0, -1, 0);
  const heading = new THREE.Vector3();
  const sparks = Array.from({ length: 48 }, (_, i) => {
    const mesh = new THREE.Mesh(shape, materials[i % materials.length]);
    mesh.visible = false;
    group.add(mesh);
    return { mesh, velocity: new THREE.Vector3(), age: 0, life: 0 };
  });
  let next = 0;

  function burst(from: THREE.Vector3, count: number) {
    for (let i = 0; i < count; i++) {
      const spark = sparks[next++ % sparks.length];
      const angle = (Math.random() - 0.5) * 2.6;
      const speed = 1.2 + Math.random() * 2.6;
      spark.velocity.set(Math.sin(angle) * speed, -Math.cos(angle) * speed * 0.6 + 0.8, 0);
      spark.mesh.position.copy(from);
      spark.age = 0;
      spark.life = 0.3 + Math.random() * 0.5;
      spark.mesh.visible = true;
    }
  }

  function update(dt: number) {
    for (const spark of sparks) {
      if (!spark.mesh.visible) continue;
      spark.age += dt;
      if (spark.age >= spark.life) {
        spark.mesh.visible = false;
        continue;
      }
      spark.velocity.y -= 7 * dt;
      spark.mesh.position.addScaledVector(spark.velocity, dt);
      // Streaks along the way they travel, shrinking as they burn out.
      const left = 1 - spark.age / spark.life;
      spark.mesh.quaternion.setFromUnitVectors(down, heading.copy(spark.velocity).normalize());
      spark.mesh.scale.set(0.035 + 0.035 * left, 0.06 + spark.velocity.length() * 0.05 * left, 1);
    }
  }

  function clear() {
    for (const { mesh } of sparks) mesh.visible = false;
  }

  return { group, burst, update, clear };
}

/** The computer is turned to show its right side. */
const REST = -0.44;

export function mountMachine(canvas: HTMLCanvasElement) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
  // The dither pass already outputs display colours.
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setPixelRatio(1);

  const near = 4;
  const far = 60;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, near, far);
  const target = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthTexture: new THREE.DepthTexture(1, 1),
  });

  const face = new Face();
  const machine = new THREE.Group();
  const monitor = buildMonitor(face);
  const keyboard = buildKeyboard();
  keyboard.group.position.z = 0.75;
  const mat = new THREE.Mesh(slab(4.9, 2.1, 0.22, 0.02, 0.03).rotateX(-Math.PI / 2), grey(0.75));
  mat.position.set(0, 0.03, 1.65);
  const wires = new THREE.Group();
  machine.add(monitor.group, keyboard.group, mat, buildDesk(), wires);
  const halo = buildHalo();
  const loose = new THREE.Group();
  const sparks = buildSparks();
  scene.add(machine, halo, loose, sparks.group);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 2.6);
  sun.position.set(5, 7, 7);
  scene.add(sun);

  const toner = new THREE.ShaderMaterial({
    defines: { NEAR: near.toFixed(1), FAR: far.toFixed(1) },
    uniforms: {
      colour: { value: target.texture },
      depth: { value: target.depthTexture },
      size: { value: new THREE.Vector2() },
      step_: { value: 0.12 },
      reveal: { value: still.matches ? 1 : 0 },
      ink: { value: new THREE.Vector3(12, 12, 13).divideScalar(255) },
      paper: { value: new THREE.Vector3(241, 241, 236).divideScalar(255) },
    },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: TONER,
    transparent: true,
    depthTest: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), toner);
  quad.frustumCulled = false;
  const flat = new THREE.Scene();
  flat.add(quad);

  const stage = canvas.parentElement!;
  const look = new THREE.Vector2();
  const aim = new THREE.Vector2();
  const timer = { last: performance.now(), now: 0 };
  let visible = true;
  let frame = 0;
  let awakeUntil = 0;
  // The live cable: where it sparks from, when it next does, and its recoil.
  const live = { end: new THREE.Object3D(), next: 2.5, again: 0, kick: 0 };

  const cableMaterial = grey(0.02);
  const sheaths = [0.02, 0.06, 0.12, 0.3].map(rubber);
  const plugMaterial = grey(0.45);

  /** World point under a screen fraction, at a distance in front of the camera. */
  function under(u: number, v: number, distance: number) {
    const ray = new THREE.Vector3(u * 2 - 1, 1 - v * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    const ahead = camera.getWorldDirection(new THREE.Vector3());
    return ray.multiplyScalar(distance / ray.dot(ahead)).add(camera.position);
  }

  function cable(points: THREE.Vector3[], r: number, material: THREE.Material = cableMaterial) {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    const sides = r > 0.1 ? 14 : 7;
    const tube = new THREE.TubeGeometry(curve, points.length * 14, r, sides);
    // The sheathing shader needs to know which way the cable runs.
    const along = tube.tangents.flatMap((t) => Array.from({ length: sides + 1 }, () => t.toArray()).flat());
    tube.setAttribute('along', new THREE.Float32BufferAttribute(along, 3));
    return new THREE.Mesh(tube, material);
  }

  function resize() {
    const w = Math.max(1, Math.ceil(canvas.clientWidth / PIXEL));
    const h = Math.max(1, Math.ceil(canvas.clientHeight / PIXEL));
    renderer.setSize(w, h, false);
    target.setSize(w, h);
    toner.uniforms.size.value.set(w, h);
    camera.aspect = w / h;

    // Where the computer sits on screen: lower right, or upper middle on
    // phones, where the name needs the whole bottom.
    const tall = camera.aspect < 1.1;
    const at = tall ? { u: 0.65, v: 0.46 } : { u: 0.745, v: 0.51 };
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const words = stage.querySelector<HTMLElement>('.intro');
    const wordsV = words ? words.offsetTop / canvas.clientHeight : 1;
    // On tall screens the disc and keyboard (6.7 units) must fit above the words.
    const reach = tall ? Math.max(5.2, 3.5 / camera.aspect, 6.7 / (2 * wordsV)) : Math.max(4.5, 3.2 / (2 * (1 - at.u) * camera.aspect));
    const distance = reach / half;
    // Depth jump that counts as an edge: coarser texels span more of a slope.
    toner.uniforms.step_.value = Math.max(0.12, (11 * reach) / h);
    // Keep the keyboard, and the loose cables, clear of the name.
    if (tall) at.v = Math.min(at.v, wordsV - 3.1 / (2 * reach));
    const pitch = 0.36;
    camera.position.set(0, 1.4 + distance * Math.sin(pitch), distance * Math.cos(pitch));
    camera.lookAt(0, 1.4, 0);
    camera.setViewOffset(w, h, (0.5 - at.u) * w, (0.5 - at.v) * h, w, h);
    camera.updateMatrixWorld();

    halo.quaternion.copy(camera.quaternion);
    const behind = distance + 7;
    halo.position.copy(under(at.u - 0.5 / (reach * camera.aspect), at.v - 0.35 / reach, behind));
    // Smaller on phones, so bare paper still shows down the left.
    halo.scale.setScalar(((tall ? 3.0 : 3.75) * behind) / distance);

    // Sketch fractions -> this screen, keeping the drawing's proportions.
    for (const group of [wires, loose]) {
      group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
      group.clear();
    }
    machine.rotation.set(0, REST, 0);
    machine.updateMatrixWorld(true);
    const top = monitor.group.localToWorld(new THREE.Vector3(0, 3.1, -1)).project(camera);
    const topV = (1 - top.y) / 2;
    for (const { r, back = 0, path, end } of WIRED) {
      const points = path.map(([u, v]) =>
        machine.worldToLocal(under(at.u + ((u - 0.77) * 13.7) / (2 * reach * camera.aspect), (v * topV) / 0.42, distance + 1.2 + back)),
      );
      if (end) points.push(new THREE.Vector3(...end).add(monitor.group.position));
      wires.add(cable(points, r));
    }
    // The same tangle every time, whatever the window size.
    const random = seeded(11);
    const between = (a: number, b: number) => a + (b - a) * random();
    const sheath = () => sheaths[Math.floor(random() * sheaths.length)];

    // Backdrop: two layers of thick cable behind the disc. It always
    // leaves the left of the page bare.
    const from = tall ? 0.33 : 0.42;
    const scale = (distance + 9) / distance;
    const span = (1.08 - from) * 2 * reach * camera.aspect;
    for (let layer = 0; layer < 2; layer++) {
      const count = Math.ceil(span / 0.4);
      for (let i = 0; i < count; i++) {
        const u = from + ((i + random()) / count) * (1.08 - from);
        const points: THREE.Vector3[] = [];
        let drift = 0;
        for (let v = -0.1; v < 1.1; v += 0.29) {
          // The leftmost lean in behind the disc as they fall.
          const lean = Math.max(0, from + 0.08 - u) * Math.max(0, v) * 1.4;
          points.push(under(u + drift + lean, v + between(-0.05, 0.05), distance + 8.4 + layer * 0.9 + random() * 0.6));
          drift = (between(-0.7, 0.7) / (2 * reach * camera.aspect));
        }
        wires.add(cable(points.map((p) => machine.worldToLocal(p)), between(0.17, 0.3) * scale, sheath()));
      }
    }

    // Heavy ones drop down the right side and turn into the computer's flank.
    // They nest: the further out a cable falls, the lower it plugs in, and the
    // outer ones slump onto the desk on the way.
    const px = 1 / (2 * reach * camera.aspect);
    const drops = 8;
    for (let i = 0; i < drops; i++) {
      const t = i / (drops - 1);
      const r = between(0.13, 0.18);
      const u = at.u + (1.9 + t * 2.0 + between(-0.1, 0.1)) * px;
      const x = 2.15 + t * 1.75;
      const socket = new THREE.Vector3(1.5, 2.75 - (i % 4) * 0.36 - t * 1.05, i % 2 ? -0.95 : -1.45);
      const low = Math.max(r, socket.y - 0.35 - t * 1.1);
      const z = socket.z + t * 1.5;
      const points = [-0.12, 0.16].map((v) => machine.worldToLocal(under(u, v * (topV / 0.42), distance + 1.6 - t * 1.2)));
      points.push(
        new THREE.Vector3(x + 0.1, Math.max(low + 0.7, 2.7 - t * 0.9), socket.z + t * 0.7),
        new THREE.Vector3(x - 0.05, low + 0.28, z),
        new THREE.Vector3(x - 0.4 - t * 0.35, low, z + 0.1),
        new THREE.Vector3(2.0, low + (socket.y - low) * 0.55, socket.z + t * 0.6),
        new THREE.Vector3(1.75, socket.y, socket.z),
        socket.clone().setX(1.3),
      );
      wires.add(cable(points, r, sheaths[i % 3]));
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.45, r * 1.45, 0.16, 16), plugMaterial);
      collar.rotation.z = Math.PI / 2;
      collar.position.copy(socket).setX(1.6);
      wires.add(collar);
    }

    const hang = Math.min(topV / (tall ? 0.62 : 0.5), (wordsV - 0.08) / 0.45);
    sparks.clear();
    LOOSE.forEach(({ r, path }, i) => {
      const points = path.map(([u, v]) => under(u, v * hang, distance));
      const pivot = new THREE.Group();
      pivot.position.copy(points[0]);
      const local = points.map((p) => p.clone().sub(points[0]));
      pivot.add(cable(local, r));
      const tip = local[local.length - 1];
      const plug = new THREE.Mesh(new THREE.BoxGeometry(r * 4.5, 0.26, r * 3), plugMaterial);
      plug.position.copy(tip);
      plug.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), tip.clone().sub(local[local.length - 2]).normalize());
      pivot.add(plug);
      if (i === LIVE) {
        live.end = new THREE.Object3D();
        live.end.position.y = -0.15;
        plug.add(live.end);
      }
      loose.add(pivot);
    });
    laidAt = NaN;
    request();
  }

  /**
   * Lays the page's links flat on the desk: works out where a rectangle of
   * desk lands on screen and gives the element the matching CSS transform.
   */
  const links = stage.querySelector<HTMLElement>('.intro nav');
  const corner = new THREE.Vector3();
  function layLinks() {
    if (!links) return;
    const { offsetWidth: w, offsetHeight: h } = links;
    const box = links.offsetParent as HTMLElement;
    const left = links.offsetLeft + (box === stage ? 0 : box.offsetLeft);
    const top = links.offsetTop + (box === stage ? 0 : box.offsetTop);
    const tall = camera.aspect < 1.1;
    // Desk units per css pixel. Depth is stretched to offset the low camera.
    const across = (tall ? 0.62 : 0.5) / parseFloat(getComputedStyle(links).fontSize);
    const deep = across * 1.4;
    // Square to the table's left edge: lines start along it and run out from it.
    const lean = Math.hypot(1, DESK.taper);
    const [cos, sin] = [1 / lean, DESK.taper / lean];
    const z = 3.9;
    const x = DESK.left + DESK.taper * (z - DESK.back) + (tall ? 0.95 : 0.35);
    machine.updateMatrixWorld();
    const at = (px: number, py: number) => {
      machine.localToWorld(corner.set(x + px * across * cos + py * deep * sin, 0, z + py * deep * cos - px * across * sin)).project(camera);
      return [((corner.x + 1) / 2) * canvas.clientWidth - left, ((1 - corner.y) / 2) * canvas.clientHeight - top];
    };
    const [x0, y0] = at(0, 0);
    const [x1, y1] = at(w, 0);
    const [x2, y2] = at(w, h);
    const [x3, y3] = at(0, h);
    // Unit square to quadrilateral (Heckbert), then scaled to the element.
    const dx = x0 - x1 + x2 - x3;
    const dy = y0 - y1 + y2 - y3;
    const det = (x1 - x2) * (y3 - y2) - (x3 - x2) * (y1 - y2);
    const g = (dx * (y3 - y2) - (x3 - x2) * dy) / det;
    const k = ((x1 - x2) * dy - dx * (y1 - y2)) / det;
    const m = [
      (x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w,
      (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h,
      0, 0, 1, 0,
      x0, y0, 0, 1,
    ];
    links.style.transform = `matrix3d(${m.map((n) => n.toFixed(8)).join()})`;
    links.classList.add('is-laid');
  }
  let laidAt = NaN;

  const origin = new THREE.Vector3();
  function spark(t: number, dt: number) {
    if (t >= live.next) {
      // Mostly in stuttering runs of two or three, then a quiet spell.
      if (live.again <= 0) live.again = 1 + Math.floor(Math.random() * 3);
      live.again--;
      live.next = t + (live.again > 0 ? 0.08 + Math.random() * 0.16 : 2 + Math.random() * 3.5);
      live.kick = (Math.random() < 0.5 ? -1 : 1) * 0.03;
      sparks.burst(live.end.getWorldPosition(origin), 8 + Math.floor(Math.random() * 7));
    }
    live.kick *= Math.exp(-dt * 7);
    loose.children[LIVE].rotation.z += live.kick * Math.cos(t * 38);
    sparks.update(dt);
  }

  function render() {
    frame = 0;
    const stamp = performance.now();
    const dt = Math.min(0.05, (stamp - timer.last) / 1000);
    timer.last = stamp;
    timer.now += dt;
    const t = timer.now;
    const moving = !still.matches;
    const motion = moving ? t : 0;

    look.lerp(aim, moving ? 1 - Math.exp(-dt * 6) : 1);
    machine.rotation.set(0, REST + look.x * 0.02, 0);
    if (!(Math.abs(look.x - laidAt) < 0.002)) {
      laidAt = look.x;
      layLinks();
    }
    halo.material.uniforms.turn.value = motion * 0.6;
    loose.children.forEach((pivot, i) => (pivot.rotation.z = Math.sin(motion * 0.7 + i * 1.7) * 0.02));
    if (moving) spark(t, dt);
    else sparks.clear();

    let settling = false;
    for (const key of keyboard.keys.values()) {
      const goal = key.held || stamp < key.until ? 1 : 0;
      key.down += (goal - key.down) * (1 - Math.exp(-dt * (goal ? 60 : 22)));
      key.mesh.position.y = 0.1 - key.down * 0.17;
      // Down in the well it loses the light.
      key.top.color.setScalar(1 - key.down * 0.93);
      settling ||= goal === 1 || key.down > 0.01;
    }

    face.blinks = moving;
    face.draw(t, look.x, look.y);
    monitor.texture.needsUpdate = true;
    toner.uniforms.reveal.value = moving ? Math.min(1, toner.uniforms.reveal.value + dt / 1.3) : 1;

    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(flat, camera);

    if (visible && (moving || settling || stamp < awakeUntil)) request();
  }

  function request() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  function wake(seconds: number) {
    awakeUntil = performance.now() + seconds * 1000;
    request();
  }

  window.addEventListener('pointermove', (event) => {
    if (!visible || still.matches) return;
    aim.set((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1);
  }, { passive: true });

  let lastTyped = 0;
  window.addEventListener('keydown', (event) => {
    const key = keyboard.keys.get(event.code);
    if (!visible || !key) return;
    const now = performance.now();
    // Mid-sentence, a space is a space; otherwise it still scrolls the page.
    if (event.code === 'Space' && event.target === document.body && now - lastTyped < 2500) event.preventDefault();
    if (event.key.length === 1 && event.code !== 'Space') lastTyped = now;
    key.held = true;
    key.until = now + 110;
    request();
  });
  const release = () => keyboard.keys.forEach((key) => (key.held = false));
  window.addEventListener('keyup', (event) => {
    // macOS never reports keyup for keys pressed along with Command.
    if (event.key === 'Meta') release();
    const key = keyboard.keys.get(event.code);
    if (key) key.held = false;
  });
  window.addEventListener('blur', release);

  const ray = new THREE.Raycaster();
  const hits = (event: MouseEvent) => {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2),
      camera,
    );
    return ray.intersectObject(monitor.screen).length > 0;
  };
  // The canvas lies over the links, so it lets the pointer through and the
  // hero listens in its place.
  canvas.style.pointerEvents = 'none';
  stage.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a') || !hits(event)) return;
    face.love(timer.now);
    wake(3);
  });
  stage.addEventListener('pointermove', (event) => {
    stage.style.cursor = hits(event) ? 'pointer' : '';
  });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    timer.last = performance.now();
    if (visible) request();
  }).observe(canvas);
  new ResizeObserver(resize).observe(canvas);
  still.addEventListener('change', request);
  resize();
  // The lettering changes size once its font arrives.
  document.fonts.ready.then(resize);
}
