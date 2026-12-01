// The background manifold.
// The dots sit on a regular grid of chart coordinates (u, v) in [0,1]^2; the vertex
// shader maps them onto the active surface, so a morph is a mix of two
// parametrisations. Each dot is a small metal bead: it reflects a studio fixed to the
// camera (horizon, softboxes, rim light) through Schlick Fresnel, and its metal tint
// follows the angle between the surface normal and the line of sight, indigo where
// the surface faces the viewer and gold at the silhouette.
// The surface turns on its own, can be dragged with a mouse or pen, and a click
// on it moves to the next surface.
import * as THREE from 'three';

// surface ids, as used by the vertex shader
const MANIFOLDS = { klein: 0, torus: 1, swiss: 2, trefoil: 3, enneper: 4, sphere: 5 };
// Largest projected radius of each surface over every orientation a drag can reach,
// in world units; each surface is scaled by R_EFF / EXTENT so all share one screen size.
const EXTENT = [1.32, 1.50, 1.63, 1.26, 1.14, 1.19];
const CYCLE = ['klein', 'torus', 'sphere', 'swiss', 'trefoil', 'enneper'];

// Fallback placement (normalised screen coordinates, scale, opacity): a faint backdrop
// behind the text, used whenever the space beside the main column is too narrow.
const LAYOUT = {
  intro:   { desk: { x: 0.80, y: 0.00, s: 0.80, o: 0.14 }, mob: { x: 0.2, y: 0.05, s: 0.70, o: 0.12 } },
  content: { desk: { x: 0.80, y: 0.00, s: 0.80, o: 0.10 }, mob: { x: 0.0, y: 0.00, s: 0.70, o: 0.10 } },
};
// On wide screens the surface is fitted into the space to the right of the main column.
const MAIN = '.page > main';
const CLEAR = 30;           // px kept clear on each side of the fitted surface
const MIN_R = 80;           // smallest fitted radius worth showing, px
const FIT_OPACITY = { intro: 0.92, content: 0.45 };
const R_EFF = 1.32;         // screen radius of every surface after scaling, in world units
const TILT = 0.42;          // resting tilt
const TILT_MAX = 1.35;
// Elements that keep their own pointer behaviour: a drag never starts on them.
const NO_GRAB = 'a, button, input, textarea, select, label, dialog, p, h1, h2, h3, h4, li, dt, dd, figure, img, pre, .tag, .topbar, .profile';

const VERT = /* glsl */`
uniform float uTime, uPhase, uA, uB, uMix, uDot, uPx, uPR, uOpacity;
uniform vec2 uShift;
uniform vec2 uMouse;
uniform float uLens;
uniform float uAspect;
uniform vec2 uStep;              // grid spacing in chart coordinates
attribute vec3 aUV;              // u, v on a regular grid, and a random seed for the morph
varying vec3 vN, vV, vTint;      // view-space normal and view direction, metal tint
varying float vShade, vSize;
#define PI 3.14159265359
#define TAU 6.28318530718

// screen-space placement and the cursor lens
vec4 warp(vec4 clip, out float lens) {
  clip.xy += uShift * clip.w;
  vec2 d = clip.xy / clip.w - uMouse;
  d.x *= uAspect;
  lens = uLens * exp(-dot(d, d) / 0.024);
  vec2 push = normalize(d + 1e-5) * lens * 0.06;   // hole radius ~0.06 of half the viewport height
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
vec3 sphere(vec2 p) {             // latitude circles evenly spaced
  float t = TAU * p.x, f = PI * p.y;
  return 1.18 * vec3(-sin(f) * cos(t), cos(f), sin(f) * sin(t));
}
vec3 surf(float id, vec2 p) {
  if (id < 0.5) return klein(p);
  if (id < 1.5) return torus(p);
  if (id < 2.5) return swiss(p);
  if (id < 3.5) return trefoil(p);
  if (id < 4.5) return enneper(p);
  return sphere(p);
}
// a point of the morph from surface A to surface B, m in [0, 1]
vec3 at(vec2 p, float m) {
  if (m <= 0.0) return surf(uA, p);
  if (m >= 1.0) return surf(uB, p);
  return mix(surf(uA, p), surf(uB, p), m);
}
// face-on to grazing: indigo, violet, magenta, coral, amber, pale gold
vec3 ramp(float t) {
  vec3 c0 = vec3(0.20, 0.12, 0.52), c1 = vec3(0.36, 0.16, 0.70), c2 = vec3(0.64, 0.20, 0.64);
  vec3 c3 = vec3(0.91, 0.34, 0.36), c4 = vec3(0.98, 0.60, 0.26), c5 = vec3(0.99, 0.88, 0.56);
  t = clamp(t, 0.0, 1.0) * 5.0;
  if (t < 1.0) return mix(c0, c1, t);
  if (t < 2.0) return mix(c1, c2, t - 1.0);
  if (t < 3.0) return mix(c2, c3, t - 2.0);
  if (t < 4.0) return mix(c3, c4, t - 3.0);
  return mix(c4, c5, t - 4.0);
}

void main() {
  float seed = aUV.z;
  vec2 p = vec2(fract(aUV.x + uPhase * 0.006), aUV.y);   // the whole lattice slides slowly along u

  // staggered morph: each dot leaves at its own moment and arcs outward
  float m = clamp(uMix * 1.6 - seed * 0.6, 0.0, 1.0);
  m = m * m * (3.0 - 2.0 * m);
  vec3 pos = at(p, m);
  // surface normal from forward differences in the chart, a third of a grid step apart
  vec3 n = cross(at(p + vec2(0.35 * uStep.x, 0.0), m) - pos, at(p + vec2(0.0, 0.35 * uStep.y), m) - pos);
  n = dot(n, n) > 1e-24 ? normalize(n) : normalize(pos + 1e-4);
  vec3 dir = normalize(pos + vec3(1e-4));
  pos += dir * sin(PI * m) * (0.18 + 0.4 * seed);

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  float lens;
  gl_Position = warp(projectionMatrix * mv, lens);

  vec3 nv = normalize(normalMatrix * n), vv = normalize(-mv.xyz);
  if (dot(nv, vv) < 0.0) nv = -nv;                        // two-sided: light the side we see
  vN = nv; vV = vv;
  vTint = ramp(pow(1.0 - dot(nv, vv), 1.1));              // anodised tint, by viewing angle
  float depth = -mv.z;
  vShade = (0.55 + 0.45 * smoothstep(7.5, 3.6, depth)) * (1.0 + 0.35 * lens);
  vSize = max(uDot * uPx * uPR * (5.4 / depth) * (1.0 + 0.4 * lens), 2.0);   // at least two device pixels, so a dot stays round
  gl_PointSize = vSize;
}`;

const FRAG = /* glsl */`
uniform float uOpacity;
varying vec3 vN, vV, vTint;
varying float vShade, vSize;

// A studio fixed to the camera, seen in reflection: a dark ground and a sky that is
// brightest at a crisp horizon, a key softbox above left, a strip light at the right,
// and a rim light behind the surface that lights its silhouette.
vec3 studio(vec3 r) {
  float sky = smoothstep(-0.025, 0.025, r.y);
  vec3 c = mix(vec3(0.010, 0.010, 0.013), vec3(0.025 + 0.42 * exp(-6.0 * max(r.y, 0.0))), sky);
  c += 6.0 * smoothstep(0.955, 0.985, dot(r, normalize(vec3(-0.55, 0.62, 0.55))));
  c += 2.2 * smoothstep(0.90, 0.95, dot(r, normalize(vec3(0.92, -0.05, 0.38))));
  c += 1.8 * smoothstep(0.25, 0.95, -r.z);
  return c;
}

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  if (r > 0.5) discard;
  // each dot is a shallow bead, so its normal tilts toward its rim
  vec3 n = normalize(vN + 0.2 * vec3(2.0 * c.x, -2.0 * c.y, 0.0));
  vec3 v = normalize(vV);
  float cv = clamp(dot(n, v), 0.0, 1.0);
  vec3 tint = pow(vTint, vec3(1.4));
  vec3 f0 = 0.92 * tint / max(max(tint.r, tint.g), tint.b);   // a bright, saturated, coloured metal
  vec3 F = f0 + (1.0 - f0) * 0.35 * pow(1.0 - cv, 5.0);       // Schlick Fresnel, softened so coloured metal keeps its hue
  vec3 col = (studio(reflect(-v, n)) * F + 0.05 * f0) * vShade * 1.3;
  col = pow(1.0 - exp(-col), vec3(1.0 / 2.2));                 // exposure, then sRGB
  // opaque dots; fading toward the page colour is the same as fading the layer
  col = mix(vec3(0.031, 0.035, 0.051), col, uOpacity);
  gl_FragColor = vec4(col, smoothstep(0.5, 0.5 - 1.2 / vSize, r));   // alpha sets rim coverage only
}`;

function main() {
  const canvas = document.getElementById('manifold');
  const body = document.body;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = () => innerWidth < 720;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (err) {
    body.classList.add('no-webgl');
    return;
  }
  renderer.setClearColor(0x08090d, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
  camera.position.set(0, 0, 5.4);
  const world = new THREE.Group();
  scene.add(world);

  // dots on a regular grid ----------------------------------------------------
  const [NU, NV] = small() ? [220, 160] : [300, 220];
  const N = NU * NV;
  const aUV = new Float32Array(N * 3);
  for (let i = 0, k = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++, k += 3) {
      aUV[k] = (i + 0.5) / NU; aUV[k + 1] = (j + 0.5) / NV; aUV[k + 2] = Math.random();
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  geom.setAttribute('aUV', new THREE.BufferAttribute(aUV, 3));

  const pr = Math.min(devicePixelRatio || 1, 2);
  const uniforms = {
    uShift: { value: new THREE.Vector2() },
    uMouse: { value: new THREE.Vector2(9, 9) },
    uLens: { value: 0 },
    uAspect: { value: 1 },
    uTime: { value: 0 }, uPhase: { value: 0 },
    uA: { value: 0 }, uB: { value: 0 }, uMix: { value: 1 },
    uStep: { value: new THREE.Vector2(1 / NU, 1 / NV) },
    uDot: { value: 0.0224 * 300 / NU },          // dot diameter in surface units
    uPx: { value: 1 },                             // CSS px per surface unit at the origin
    uPR: { value: pr }, uOpacity: { value: 1 },
  };
  const points = new THREE.Points(geom, new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: false, depthWrite: true, depthTest: true, alphaToCoverage: true,
  }));
  points.frustumCulled = false;
  world.add(points);

  // state -------------------------------------------------------------------
  let from = 'klein', to = 'klein', mix = 1, preset = 'intro', dim = 1;
  const lay = { ...LAYOUT.intro[small() ? 'mob' : 'desk'] };
  let yaw = 0.6, tilt = TILT;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, lx: 9, ly: 9, last: -1e9 };

  function setTarget(name) {
    if (!(name in MANIFOLDS) || name === to) return;
    from = mix < 0.5 ? from : to;
    to = name; mix = 0;
  }
  addEventListener('chart', e => {
    dim = e.detail.dim || 1;
    preset = e.detail.intro ? 'intro' : 'content';
    setTarget(e.detail.manifold);
  });
  const nextSurface = () => setTarget(CYCLE[(CYCLE.indexOf(to) + 1) % CYCLE.length]);

  // dragging ------------------------------------------------------------------
  // The canvas sits behind the page and ignores the pointer, so the page listens
  // instead and starts a drag on empty space over the surface's screen disc.
  let unit = 1;                                   // pixels per world unit at the origin
  const drag = { on: false, id: -1, x: 0, y: 0, t: 0, x0: 0, y0: 0, t0: 0 };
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
    drag.x = drag.x0 = e.clientX; drag.y = drag.y0 = e.clientY;
    drag.t = drag.t0 = performance.now();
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
    const now = performance.now();
    if (e && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5 && now - drag.t0 < 350) {
      nextSurface();                                         // a click, not a drag
      vYaw = vTilt = 0;
    }
    if (now - drag.t > 90) vYaw = vTilt = 0;                 // held still before letting go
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
    const el = document.querySelector(MAIN);
    if (small() || !el) return;
    const W = innerWidth, H = innerHeight;
    const right = el.getBoundingClientRect().right;
    const free = W - right;
    const r = Math.min(free / 2 - CLEAR, H * 0.36);
    if (r < MIN_R) return;                       // too narrow: keep the faint backdrop
    const cx = right + free / 2;
    for (const key of Object.keys(LAYOUT)) {
      fits[key] = { x: (2 * cx) / W - 1, y: 0, s: r / (R_EFF * unit), o: FIT_OPACITY[key] };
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
    const ext = EXTENT[MANIFOLDS[from]] + (EXTENT[MANIFOLDS[to]] - EXTENT[MANIFOLDS[from]]) * mix;
    world.scale.setScalar(lay.s * R_EFF / ext);
    uniforms.uPx.value = world.scale.x * unit;

    uniforms.uTime.value = t;
    uniforms.uPhase.value = phase;
    uniforms.uA.value = MANIFOLDS[from];
    uniforms.uB.value = MANIFOLDS[to];
    uniforms.uMix.value = mix;
    uniforms.uOpacity.value = lay.o;

    renderer.render(scene, camera);
    if (first) { canvas.classList.add('ready'); first = false; }
  }
  frame();
}

main();
