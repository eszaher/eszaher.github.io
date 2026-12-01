// The background manifold.
// Every particle carries chart coordinates (u, v) in [0,1]^2; the vertex shader
// maps them onto the active surface, so a morph is a mix of two parametrisations.
// The surface turns on its own and can be dragged with a mouse or pen.
import * as THREE from 'three';

const MANIFOLDS = {
  klein:   { id: 0, name: 'Klein bottle',    inv: 'χ = 0 · non-orientable' },
  torus:   { id: 1, name: 'Torus T²',        inv: 'χ = 0 · ∫ K dA = 0' },
  swiss:   { id: 2, name: 'Swiss roll',      inv: 'K = 0 · intrinsically flat' },
  trefoil: { id: 3, name: 'Knotted torus',   inv: 'χ = 0 · core curve is a trefoil' },
  enneper: { id: 4, name: 'Enneper surface', inv: 'H = 0 · a minimal surface' },
  sphere:  { id: 5, name: 'Sphere S²',       inv: 'χ = 2 · ∫ K dA = 4π' },
};
const CYCLE = ['klein', 'torus', 'sphere', 'swiss', 'trefoil', 'enneper'];

const LAYOUT = {
  hero:    { desk: { x: 0.50, y: 0.00, s: 0.86, o: 1.00 }, mob: { x: 0, y: 0.50, s: 0.50, o: 0.95 } },
  content: { desk: { x: 0.62, y: 0.00, s: 0.80, o: 0.24 }, mob: { x: 0, y: 0.00, s: 0.70, o: 0.16 } },
};
// On wide screens the hero manifold is fitted into the space to the right of the text.
const FIT = { hero: '.hero-inner' };
const R_EFF = 1.3;          // rough screen radius of a surface, in world units
const TILT = 0.42;          // resting tilt
const TILT_MAX = 1.35;
// Elements that keep their own pointer behaviour: a drag never starts on them.
const NO_GRAB = 'a, button, input, textarea, select, label, dialog, p, h1, h2, h3, h4, li, dt, dd, figure, img, pre, .tag, .topbar, .hud';

const VERT = /* glsl */`
uniform float uTime, uPhase, uA, uB, uMix, uSize, uPR, uOpacity;
uniform vec2 uShift;
uniform vec2 uMouse;
uniform float uLens;
uniform float uAspect;
attribute vec4 aUV;              // u, v, seed, kind (0 scatter, 1 iso-v line, 2 iso-u line)
varying vec3 vColor;
varying float vAlpha;
#define PI 3.14159265359
#define TAU 6.28318530718

// screen-space placement and the cursor lens
vec4 warp(vec4 clip, out float lens) {
  clip.xy += uShift * clip.w;
  vec2 d = clip.xy / clip.w - uMouse;
  d.x *= uAspect;
  lens = uLens * exp(-dot(d, d) / 0.035);
  vec2 push = normalize(d + 1e-5) * lens * 0.09;
  push.x /= uAspect;
  clip.xy += push * clip.w;
  return clip;
}
vec3 klein(vec2 p) {             // figure-8 immersion
  float t = TAU * p.x, s = TAU * p.y;
  float a = 1.0 + cos(0.5 * t) * sin(s) - sin(0.5 * t) * sin(2.0 * s);
  return 0.58 * vec3(a * cos(t), sin(0.5 * t) * sin(s) + cos(0.5 * t) * sin(2.0 * s), a * sin(t));
}
vec3 torus(vec2 p) {
  float t = TAU * p.x, s = TAU * p.y;
  return vec3((1.05 + 0.42 * cos(s)) * cos(t), 0.42 * sin(s), (1.05 + 0.42 * cos(s)) * sin(t));
}
vec3 swiss(vec2 p) {
  float t = PI * (1.5 + 3.0 * p.x);
  float r = t / (4.5 * PI);
  return vec3(1.35 * r * cos(t), 1.7 * (p.y - 0.5), 1.35 * r * sin(t));
}
vec3 trefoil(vec2 p) {           // tube around a trefoil knot
  float t = TAU * p.x, s = TAU * p.y;
  vec3 c = 0.36 * vec3(sin(t) + 2.0 * sin(2.0 * t), cos(t) - 2.0 * cos(2.0 * t), -sin(3.0 * t));
  vec3 T = normalize(vec3(cos(t) + 4.0 * cos(2.0 * t), -sin(t) + 4.0 * sin(2.0 * t), -3.0 * cos(3.0 * t)));
  vec3 N = normalize(cross(T, vec3(0.0, 0.0, 1.0)));
  vec3 B = cross(T, N);
  return c + 0.16 * (cos(s) * N + sin(s) * B);
}
vec3 enneper(vec2 p) {           // minimal surface on a disc of radius 1.35
  float t = TAU * p.x, r = 1.35 * sqrt(p.y);
  float a = r * cos(t), b = r * sin(t);
  vec3 q = vec3(a - a * a * a / 3.0 + a * b * b, b - b * b * b / 3.0 + b * a * a, a * a - b * b);
  return 0.52 * vec3(q.x, q.z, q.y);
}
vec3 sphere(vec2 p, float kind) {
  // latitude circles evenly spaced; everything else uniform in area
  float t = TAU * p.x;
  float f = (kind > 0.5 && kind < 1.5) ? PI * p.y : acos(clamp(1.0 - 2.0 * p.y, -1.0, 1.0));
  return 1.18 * vec3(-sin(f) * cos(t), cos(f), sin(f) * sin(t));
}
vec3 surf(float id, vec2 p, float kind) {
  if (id < 0.5) return klein(p);
  if (id < 1.5) return torus(p);
  if (id < 2.5) return swiss(p);
  if (id < 3.5) return trefoil(p);
  if (id < 4.5) return enneper(p);
  return sphere(p, kind);
}
vec3 palette(float t) {          // ink blue, ivory, brass; cyclic in u
  vec3 c1 = vec3(0.42, 0.56, 0.84), c2 = vec3(0.94, 0.91, 0.86), c3 = vec3(0.86, 0.62, 0.32);
  t = fract(t) * 3.0;
  if (t < 1.0) return mix(c1, c2, t);
  if (t < 2.0) return mix(c2, c3, t - 1.0);
  return mix(c3, c1, t - 2.0);
}

void main() {
  float seed = aUV.z, kind = aUV.w;
  float spd = 0.02 * (0.35 + 0.65 * fract(seed * 13.7));
  vec2 p = aUV.xy;
  if (kind < 1.5) p.x = fract(p.x + uPhase * spd);   // stream along u
  else            p.y = fract(p.y + uPhase * spd);   // meridians stream along v

  // staggered morph: each particle leaves at its own moment and arcs outward
  float m = clamp(uMix * 1.6 - seed * 0.6, 0.0, 1.0);
  m = m * m * (3.0 - 2.0 * m);
  vec3 pos = mix(surf(uA, p, kind), surf(uB, p, kind), m);
  vec3 dir = normalize(pos + vec3(1e-4));
  pos += dir * sin(PI * m) * (0.18 + 0.4 * seed);
  pos += dir * 0.012 * sin(uTime * 1.3 + seed * 40.0);

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  float lens;
  gl_Position = warp(projectionMatrix * mv, lens);

  float depth = -mv.z;
  float fade = smoothstep(7.5, 3.6, depth);
  float isLine = kind > 0.5 ? 1.0 : 0.0;
  vec3 col = palette(p.x + 0.22 * sin(TAU * p.y) + 0.03 * uTime);
  col = mix(col, vec3(1.0, 0.95, 0.88), 0.35 * isLine);

  float alpha = mix(0.5, 0.85, isLine);
  alpha *= (0.35 + 0.65 * fade) * (1.0 + 1.6 * lens) * uOpacity;
  vColor = col;
  vAlpha = alpha;
  gl_PointSize = uSize * uPR * (4.6 / depth) * (0.65 + 0.7 * fract(seed * 7.31)) * (1.0 + 0.5 * lens);
}`;

const FRAG = /* glsl */`
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = dot(c, c);
  if (d > 0.25) discard;
  gl_FragColor = vec4(vColor, smoothstep(0.25, 0.02, d) * vAlpha);
}`;

function main() {
  const canvas = document.getElementById('manifold');
  const hudName = document.getElementById('hud-name');
  const hudInv = document.getElementById('hud-inv');
  const hud = document.getElementById('hud');
  const body = document.body;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = () => innerWidth < 720;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (err) {
    body.classList.add('no-webgl', 'hud-off');
    return;
  }
  renderer.setClearColor(0x08090d, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
  camera.position.set(0, 0, 5.4);
  const world = new THREE.Group();
  scene.add(world);

  // particles ---------------------------------------------------------------
  const N = small() ? 26000 : 64000;
  const aUV = new Float32Array(N * 4);
  const ISO_V = 14, ISO_U = 18;
  for (let i = 0; i < N; i++) {
    const r = Math.random();
    const kind = r < 0.62 ? 0 : r < 0.81 ? 1 : 2;
    let u = Math.random(), v = Math.random();
    if (kind === 1) v = (Math.floor(v * ISO_V) + 0.5) / ISO_V;
    if (kind === 2) u = (Math.floor(u * ISO_U) + 0.5) / ISO_U;
    aUV.set([u, v, Math.random(), kind], i * 4);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  geom.setAttribute('aUV', new THREE.BufferAttribute(aUV, 4));

  const pr = Math.min(devicePixelRatio || 1, small() ? 1.5 : 1.75);
  const uniforms = {
    uShift: { value: new THREE.Vector2() },
    uMouse: { value: new THREE.Vector2(9, 9) },
    uLens: { value: 0 },
    uAspect: { value: 1 },
    uTime: { value: 0 }, uPhase: { value: 0 },
    uA: { value: 0 }, uB: { value: 0 }, uMix: { value: 1 },
    uSize: { value: small() ? 2.2 : 2.0 }, uPR: { value: pr }, uOpacity: { value: 1 },
  };
  const points = new THREE.Points(geom, new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  }));
  points.frustumCulled = false;
  world.add(points);

  // state -------------------------------------------------------------------
  let from = 'klein', to = 'klein', mix = 1, preset = 'hero', dim = 1;
  const lay = { ...LAYOUT.hero[small() ? 'mob' : 'desk'] };
  let yaw = 0.6, tilt = TILT;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, lx: 9, ly: 9, last: -1e9 };

  function setHud(name) {
    const m = MANIFOLDS[name];
    if (hudName && m) { hudName.textContent = m.name; hudInv.textContent = m.inv; }
  }
  function setTarget(name) {
    if (!MANIFOLDS[name] || name === to) return;
    from = mix < 0.5 ? from : to;
    to = name; mix = 0;
    setHud(name);
  }
  addEventListener('chart', e => {
    dim = e.detail.dim || 1;
    preset = e.detail.hero ? 'hero' : 'content';
    setTarget(e.detail.manifold);
  });
  hud?.addEventListener('click', () => {
    const i = CYCLE.indexOf(to);
    setTarget(CYCLE[(i + 1) % CYCLE.length]);
  });

  // dragging ------------------------------------------------------------------
  // The canvas sits behind the page and ignores the pointer, so the page listens
  // instead and starts a drag on empty space over the surface's screen disc.
  let unit = 1;                                   // pixels per world unit at the origin
  const drag = { on: false, id: -1, x: 0, y: 0, t: 0 };
  let vYaw = 0, vTilt = 0;                        // release velocity, rad/s

  const radiusPx = () => lay.s * R_EFF * unit;
  function overSurface(x, y) {
    if (lay.o < 0.08) return false;
    const cx = (lay.x + 1) / 2 * innerWidth, cy = (1 - lay.y) / 2 * innerHeight;
    const r = radiusPx() * 1.12;
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  }
  const grabbable = e => (e.pointerType === 'mouse' || e.pointerType === 'pen')
    && !(e.target instanceof Element && e.target.closest(NO_GRAB))
    && overSurface(e.clientX, e.clientY);

  addEventListener('pointerdown', e => {
    if (e.button !== 0 || !grabbable(e)) return;
    e.preventDefault();                            // no text selection while turning
    drag.on = true; drag.id = e.pointerId;
    drag.x = e.clientX; drag.y = e.clientY; drag.t = performance.now();
    vYaw = vTilt = 0;
    try { e.target.setPointerCapture(e.pointerId); } catch {}
    body.classList.add('grabbing');
  });
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const now = performance.now();
    mouse.lx = (e.clientX / innerWidth) * 2 - 1;
    mouse.ly = -(e.clientY / innerHeight) * 2 + 1;
    mouse.last = now;
    if (drag.on && e.pointerId === drag.id) {
      const k = 1 / Math.max(140, radiusPx());   // one radius of travel turns about one radian
      const dYaw = (e.clientX - drag.x) * k, dTilt = (e.clientY - drag.y) * k;
      yaw += dYaw;
      tilt = THREE.MathUtils.clamp(tilt + dTilt, -TILT_MAX, TILT_MAX);
      const dts = Math.max(0.008, (now - drag.t) / 1000);
      vYaw = 0.6 * vYaw + 0.4 * dYaw / dts;
      vTilt = 0.6 * vTilt + 0.4 * dTilt / dts;
      drag.x = e.clientX; drag.y = e.clientY; drag.t = now;
      return;
    }
    mouse.tx = mouse.lx; mouse.ty = mouse.ly;      // parallax follows the pointer between drags
    body.classList.toggle('can-grab', grabbable(e));
  }, { passive: true });
  function endDrag(e) {
    if (!drag.on || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return;
    drag.on = false;
    if (performance.now() - drag.t > 90) vYaw = vTilt = 0;   // held still before letting go
    vYaw = THREE.MathUtils.clamp(vYaw, -6, 6);
    vTilt = THREE.MathUtils.clamp(vTilt, -4, 4);
    body.classList.remove('grabbing');
  }
  addEventListener('pointerup', endDrag);
  addEventListener('pointercancel', endDrag);
  addEventListener('blur', () => endDrag());

  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    uniforms.uAspect.value = w / h;
    unit = innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z);
    measureFits();
  }

  let fits = {};
  function measureFits() {
    fits = {};
    const W = innerWidth, H = innerHeight;
    if (small()) {
      // phones: the hero manifold sits in the band between the top bar and the name
      const el = document.querySelector('.hero-inner');
      const bar = document.querySelector('.topbar');
      if (!el) return;
      const top = (bar ? bar.getBoundingClientRect().height : 64) + 6;
      const bottom = el.getBoundingClientRect().top + scrollY - 10;
      const s = Math.min((bottom - top) / 2 / (1.1 * unit), (W / 2 - 14) / (R_EFF * unit));
      if (s >= 0.24) fits.hero = { x: 0, y: 1 - (top + bottom) / H, s, o: 1 };
      else fits.hero = { x: 0, y: 0.30, s: 0.62, o: 0.2 };   // short screens: a faint backdrop
      return;
    }
    for (const [key, sel] of Object.entries(FIT)) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const right = el.getBoundingClientRect().right;
      const free = W - right;
      const r = Math.max(H * 0.22, Math.min(free / 2 - 28, H * 0.41));
      const cx = free / 2 >= r + 28 ? right + free / 2 : W - r - 24;
      fits[key] = { ...LAYOUT[key].desk, x: (2 * cx) / W - 1, s: r / (R_EFF * unit) };
    }
  }
  const targetLayout = () => fits[preset] || LAYOUT[preset][small() ? 'mob' : 'desk'];

  addEventListener('resize', resize);
  addEventListener('load', measureFits);
  document.fonts?.ready.then(measureFits);
  resize();
  Object.assign(lay, targetLayout());

  // loop --------------------------------------------------------------------
  const clock = new THREE.Clock();
  let first = true, phase = 0;
  const flowRate = reduceMotion ? 0.15 : 1;
  const spin = reduceMotion ? 0.01 : 0.07;

  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    const target = targetLayout();
    const k = 1 - Math.exp(-dt * 2.4);
    for (const key of ['x', 'y', 's']) lay[key] += (target[key] - lay[key]) * k;
    lay.o += (target.o * dim - lay.o) * k;

    if (mix < 1) { mix = Math.min(1, mix + dt / (reduceMotion ? 0.8 : 2.4)); if (mix === 1) from = to; }
    phase += dt * flowRate;

    // pointer: parallax and lens
    mouse.x += (mouse.tx - mouse.x) * (1 - Math.exp(-dt * 3));
    mouse.y += (mouse.ty - mouse.y) * (1 - Math.exp(-dt * 3));
    const active = drag.on || performance.now() - mouse.last < 1600 ? 1 : 0;
    uniforms.uLens.value += (active * (reduceMotion ? 0.3 : 1) - uniforms.uLens.value) * (1 - Math.exp(-dt * 4));
    uniforms.uMouse.value.set(mouse.lx, mouse.ly);
    uniforms.uShift.value.set(lay.x, lay.y);

    // orientation: free spin plus whatever momentum a drag left behind;
    // the tilt drifts slowly back to rest once the surface is let go
    if (!drag.on) {
      yaw += dt * (spin + vYaw);
      tilt = THREE.MathUtils.clamp(tilt + dt * vTilt, -TILT_MAX, TILT_MAX);
      const decay = Math.exp(-dt * 2.2);
      vYaw *= decay; vTilt *= decay;
      tilt += (TILT - tilt) * (1 - Math.exp(-dt * 0.3));
    }
    world.rotation.set(tilt + mouse.y * 0.12, yaw + mouse.x * 0.25, 0);
    world.scale.setScalar(lay.s);

    uniforms.uTime.value = t;
    uniforms.uPhase.value = phase;
    uniforms.uA.value = MANIFOLDS[from].id;
    uniforms.uB.value = MANIFOLDS[to].id;
    uniforms.uMix.value = mix;
    uniforms.uOpacity.value = lay.o;

    renderer.render(scene, camera);
    if (first) { canvas.classList.add('ready'); first = false; }
  }
  setHud('klein');
  frame();
}

main();
