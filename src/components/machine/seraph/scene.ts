/**
 * The machine: a seraph assembled from computer parts, rendered in real time
 * and reduced to 1-bit toner.
 *
 *   body   CRT monitor whose screen is an eye (see face.ts)
 *   halo   a compact disc
 *   wings  six fans of RAM sticks
 *   wheel  a ring of keycaps; typing presses the matching key
 *
 * The scene is drawn at one texel per PIXEL css pixels, then a second pass
 * outlines it from depth and orders-dithers it. Greys become ink or paper;
 * anything saturated (screen, disc, pressed keys) keeps its colour.
 */
import * as THREE from 'three';

import { BLUE, Face } from './face';

const PIXEL = 2;
const KEYS = 'qwertyuiopasdfghjklzxcvbnm1234567890';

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

function buildMonitor(face: Face) {
  const group = new THREE.Group();
  const casing = grey(0.62);
  const dark = grey(0.05);

  const front = roundedRect(3.1, 2.7, 0.2, new THREE.Shape()) as THREE.Shape;
  const hole = roundedRect(2.44, 1.86, 0.2, new THREE.Path());
  front.holes.push(new THREE.Path(hole.getPoints(8).map((p) => p.add(new THREE.Vector2(0, 0.16)))));
  const bezel = new THREE.Mesh(
    new THREE.ExtrudeGeometry(front, { depth: 0.5, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 }),
    casing,
  );
  group.add(bezel);

  // Tube housing tapering away behind the bezel.
  const back = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 2.02, 1.5, 4, 1), casing);
  back.geometry.rotateY(Math.PI / 4).rotateX(-Math.PI / 2);
  back.scale.y = 0.86;
  back.position.z = -0.75;
  group.add(back);

  const texture = new THREE.CanvasTexture(face.canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const glass = new THREE.PlaneGeometry(2.5, 1.92, 16, 12);
  const pos = glass.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, 0.16 - 0.09 * (pos.getX(i) ** 2 / 1.5 + pos.getY(i) ** 2));
  }
  const screen = new THREE.Mesh(glass, new THREE.MeshBasicMaterial({ map: texture }));
  screen.position.set(0, 0.16, 0.28);
  group.add(screen);

  // Front panel: drive slot, two knobs, a power lamp.
  const slot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.07, 0.05), dark);
  slot.position.set(-0.7, -1.08, 0.57);
  group.add(slot);
  for (const x of [0.5, 0.82]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 16), dark);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(x, -1.08, 0.6);
    group.add(knob);
  }
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), new THREE.MeshBasicMaterial({ color: BLUE }));
  lamp.position.set(1.2, -1.08, 0.58);
  group.add(lamp);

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
    // Diffraction streaks: hue runs along the radius, brightness around it.
    fragmentShader: /* glsl */ `
      uniform float turn;
      varying vec2 p;
      void main() {
        float a = atan(p.y, p.x) + turn;
        float r = length(p);
        float streak = pow(abs(cos(a * 1.5)), 5.0) + 0.6 * pow(abs(cos(a * 1.5 + 0.9)), 14.0);
        vec3 hue = 0.5 + 0.5 * cos(6.2831 * (r * 0.42 + sin(a) * 0.12 + vec3(0.0, 0.33, 0.67)));
        float base = 0.52 + 0.12 * sin(r * 46.0);
        vec3 c = mix(vec3(base), hue, clamp(streak, 0.0, 1.0));
        if (r > 2.86 || r < 1.0) c = vec3(0.75);
        gl_FragColor = vec4(c * c, 1.0);
      }`,
  });
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.45, 2.95, 96), material);
  halo.position.set(0, 0.55, -1.5);
  return halo;
}

interface Wing {
  group: THREE.Group;
  rest: number;
  side: number;
  phase: number;
}

function buildWings(): Wing[] {
  const board = new THREE.BoxGeometry(1, 0.4, 0.05);
  const chip = new THREE.BoxGeometry(0.2, 0.24, 0.05);
  const contact = new THREE.BoxGeometry(0.9, 0.05, 0.06);
  const boardMat = grey(0.4);
  const chipMat = grey(0.02);
  const contactMat = grey(1);

  // Upper pair raised, middle pair spread, lower pair folded down.
  const fans = [
    { y: 0.75, from: 0.42, step: 0.115, count: 8, length: 3.7, z: -1.0 },
    { y: 0.1, from: -0.22, step: 0.1, count: 6, length: 3.3, z: -0.75 },
    { y: -0.5, from: -1.16, step: 0.125, count: 7, length: 2.9, z: -1.05 },
  ];

  const wings: Wing[] = [];
  const m = new THREE.Matrix4();
  const place = new THREE.Matrix4();

  for (const side of [1, -1]) {
    fans.forEach((fan, f) => {
      const group = new THREE.Group();
      const chips = 7;
      const boards = new THREE.InstancedMesh(board, boardMat, fan.count);
      const pins = new THREE.InstancedMesh(contact, contactMat, fan.count);
      const dies = new THREE.InstancedMesh(chip, chipMat, fan.count * chips);
      for (let i = 0; i < fan.count; i++) {
        const t = i / (fan.count - 1);
        // Longest feather sits past the middle, as on a bird.
        const length = fan.length * (0.62 + 0.38 * Math.sin(Math.PI * (0.2 + t * 0.62)));
        place
          .makeRotationZ(fan.from + i * fan.step)
          .multiply(m.makeTranslation(0.9 + length / 2, 0, i * 0.07))
          .multiply(m.makeRotationX(0.3));
        boards.setMatrixAt(i, m.copy(place).scale(new THREE.Vector3(length, 1, 1)));
        pins.setMatrixAt(
          i,
          m.copy(place).multiply(new THREE.Matrix4().makeTranslation(0, -0.18, 0)).scale(new THREE.Vector3(length, 1, 1)),
        );
        for (let c = 0; c < chips; c++) {
          const x = (c / (chips - 1) - 0.5) * (length - 0.45);
          dies.setMatrixAt(i * chips + c, m.copy(place).multiply(new THREE.Matrix4().makeTranslation(x, 0.03, 0.04 * side)));
        }
      }
      // Bounds are computed from instances; the wing is always in view anyway.
      for (const mesh of [boards, pins, dies]) {
        mesh.frustumCulled = false;
        group.add(mesh);
      }
      const holder = new THREE.Group();
      holder.add(group);
      // Rotating rather than mirroring keeps the winding (and lighting) valid.
      if (side < 0) holder.rotation.y = Math.PI;
      holder.position.set(side * 0.5, fan.y, fan.z);
      wings.push({ group: holder, rest: 0, side, phase: f * 0.9 });
    });
  }
  return wings;
}

interface Key {
  angle: number;
  mesh: THREE.Mesh;
  press: number;
  materials: THREE.MeshLambertMaterial[];
}

function buildWheel() {
  const group = new THREE.Group();
  const radius = 3.55;
  const keys = new Map<string, Key>();

  // Keycap: a box whose outward face is smaller than its base.
  const cap = new THREE.BoxGeometry(0.5, 0.5, 0.3);
  const pos = cap.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getZ(i) > 0) pos.setXY(i, pos.getX(i) * 0.76, pos.getY(i) * 0.76);
  }
  cap.computeVertexNormals();

  [...KEYS].forEach((char, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = '#000';
    ctx.font = 'bold 27px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(char.toUpperCase(), 16, 18);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;

    const side = grey(0.3);
    const top = new THREE.MeshLambertMaterial({ map });
    const mesh = new THREE.Mesh(cap, [side, side, side, side, top, side]);
    const holder = new THREE.Group();
    const angle = (i / KEYS.length) * Math.PI * 2;
    holder.rotation.y = angle;
    mesh.position.z = radius;
    holder.add(mesh);
    group.add(holder);
    keys.set(char, { angle, mesh, press: 0, materials: [side, top] });
  });

  const rail = new THREE.Mesh(new THREE.CylinderGeometry(radius - 0.2, radius - 0.2, 0.16, 96, 1, true), grey(0.12));
  (rail.material as THREE.Material).side = THREE.DoubleSide;
  group.add(rail);
  return { group, keys, radius };
}

/** Toothed ring standing behind everything. */
function buildGear() {
  const group = new THREE.Group();
  const material = grey(0.1);
  group.add(new THREE.Mesh(new THREE.TorusGeometry(4.05, 0.045, 6, 128), material));
  const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.2, 0.08), material, 96);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 96; i++) {
    m.makeRotationZ((i / 96) * Math.PI * 2).multiply(new THREE.Matrix4().makeTranslation(0, 4.15, 0));
    teeth.setMatrixAt(i, m);
  }
  group.add(teeth);
  return group;
}

/** `sweep` carries the loose ends off to the right, clear of the name on phones. */
function buildCables(sweep: number) {
  const group = new THREE.Group();
  const material = grey(0.03);
  const runs = [
    [-1.0, -1.5, 0.05],
    [-0.65, -0.35, 0.08],
    [-0.3, -0.9, 0.04],
    [0.02, 0.35, 0.1],
    [0.35, -0.1, 0.045],
    [0.7, 1.3, 0.07],
    [1.05, 0.8, 0.04],
  ];
  runs.forEach(([x, end, r], i) => {
    const bend = i % 2 ? 0.45 : -0.4;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, -1.1, -0.6),
      new THREE.Vector3(x * 1.05, -2.2, -0.7),
      new THREE.Vector3(x + bend + sweep * 0.3, -3.6, -0.3),
      new THREE.Vector3((end - bend * 0.7) * (sweep ? 0.6 : 1) + sweep * 0.85, -5.4, -0.5),
      new THREE.Vector3(end * (sweep ? 0.5 : 1) + sweep, sweep ? -7.5 : -12, -0.5),
      ...(sweep ? [new THREE.Vector3(end * 0.5 + sweep, -20, -0.5)] : []),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, r, 7), material));
  });
  return group;
}

const TONER = /* glsl */ `
  uniform sampler2D colour;
  uniform sampler2D depth;
  uniform vec2 size;
  uniform float reveal;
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
    if (c.a < 0.5) discard;
    if (jump > 0.12) { gl_FragColor = vec4(ink, 1.0); return; }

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
  const halo = buildHalo();
  const wings = buildWings();
  const wheel = buildWheel();
  const gear = buildGear();
  wheel.group.position.y = -1.15;
  gear.position.set(0, 0.35, -2);
  const wheelTilt = new THREE.Group();
  wheelTilt.rotation.set(0.26, 0, -0.07);
  wheelTilt.add(wheel.group);
  const cables = { wide: buildCables(0), tall: buildCables(2.7) };
  machine.add(monitor.group, halo, gear, wheelTilt, cables.wide, cables.tall, ...wings.map((w) => w.group));
  scene.add(machine);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x222222, 0.9));
  const sun = new THREE.DirectionalLight(0xffffff, 3.1);
  sun.position.set(-4, 6, 7);
  scene.add(sun);

  const toner = new THREE.ShaderMaterial({
    defines: { NEAR: near.toFixed(1), FAR: far.toFixed(1) },
    uniforms: {
      colour: { value: target.texture },
      depth: { value: target.depthTexture },
      size: { value: new THREE.Vector2() },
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

  const look = new THREE.Vector2();
  const aim = new THREE.Vector2();
  const blue = new THREE.Color(BLUE);
  const none = new THREE.Color(0);
  const timer = { last: performance.now(), now: 0 };
  let visible = true;
  let frame = 0;
  let awakeUntil = 0;
  let seek = 0;
  let seekUntil = 0;

  function resize() {
    const w = Math.max(1, Math.ceil(canvas.clientWidth / PIXEL));
    const h = Math.max(1, Math.ceil(canvas.clientHeight / PIXEL));
    renderer.setSize(w, h, false);
    target.setSize(w, h);
    toner.uniforms.size.value.set(w, h);
    camera.aspect = w / h;
    const tall = camera.aspect < 0.85;
    // Fit the full height; on phones fit the body and let the wings crop.
    const half = Math.tan((camera.fov * Math.PI) / 360);
    camera.position.z = Math.max((tall ? 6.6 : 4.75) / half, 3.7 / (half * camera.aspect));
    camera.position.y = -0.1;
    // Leave the lower left to the name: up on tall screens, right on wide ones.
    cables.tall.visible = tall;
    cables.wide.visible = !tall;
    camera.setViewOffset(w, h, tall ? 0 : -0.04 * w, tall ? 0.13 * h : 0, w, h);
    request();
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
    machine.rotation.set(look.y * 0.1, look.x * 0.26, 0);
    machine.position.y = Math.sin(motion * 0.8) * 0.07;
    halo.material.uniforms.turn.value = motion * 0.25 + look.x * 1.4;
    gear.rotation.z = motion * 0.05;
    // Drifts on its own; typing swings the pressed key round to the front.
    if (stamp < seekUntil) {
      const gap = Math.atan2(Math.sin(seek - wheel.group.rotation.y), Math.cos(seek - wheel.group.rotation.y));
      wheel.group.rotation.y += gap * (moving ? 1 - Math.exp(-dt * 9) : 1);
    } else if (moving) {
      wheel.group.rotation.y += dt * 0.14;
    }
    for (const wing of wings) wing.group.rotation.z = Math.sin(motion * 0.8 + wing.phase) * 0.045 * wing.side;

    for (const key of wheel.keys.values()) {
      key.press = Math.max(0, key.press - dt * 1.6);
      const down = Math.min(1, key.press * 2);
      key.mesh.position.z = wheel.radius - down * 0.16;
      for (const mat of key.materials) mat.emissive.copy(none).lerp(blue, down);
      key.materials[1].color.setScalar(1 - down * 0.85);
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

    if (visible && (moving || stamp < awakeUntil)) request();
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

  window.addEventListener('keydown', (event) => {
    if (!visible || event.metaKey || event.ctrlKey || event.altKey) return;
    const char = event.key.toLowerCase();
    const key = wheel.keys.get(char);
    if (!key) return;
    key.press = 1;
    seek = -key.angle;
    seekUntil = performance.now() + 1800;
    face.type(char, timer.now);
    wake(3.5);
  });

  const ray = new THREE.Raycaster();
  const hits = (event: MouseEvent) => {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2),
      camera,
    );
    return ray.intersectObject(monitor.screen).length > 0;
  };
  canvas.addEventListener('click', (event) => {
    if (!hits(event)) return;
    face.love(timer.now);
    wake(3);
  });
  canvas.addEventListener('pointermove', (event) => {
    canvas.style.cursor = hits(event) ? 'pointer' : '';
  });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    timer.last = performance.now();
    if (visible) request();
  }).observe(canvas);
  new ResizeObserver(resize).observe(canvas);
  still.addEventListener('change', request);
  resize();
}
