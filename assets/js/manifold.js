// The background manifold.
// Every particle carries chart coordinates (u, v) in [0,1]^2; the vertex shader
// maps them onto the active surface, so a morph is a mix of two parametrisations.
import * as THREE from 'three';

const MANIFOLDS = {
  klein:   { id: 0, name: 'Klein bottle',    inv: 'χ = 0 · non-orientable' },
  torus:   { id: 1, name: 'Torus T²',        inv: 'χ = 0 · ∫ K dA = 0' },
  swiss:   { id: 2, name: 'Swiss roll',      inv: 'K = 0 · intrinsically flat' },
  trefoil: { id: 3, name: 'Knotted torus',   inv: 'χ = 0 · core curve is a trefoil' },
  enneper: { id: 4, name: 'Enneper surface', inv: 'H = 0 · a minimal surface' },
  sphere:  { id: 5, name: 'Sphere S²',       inv: 'χ = 2 · ∫ K dA = 4π' },
  earth:   { id: 6, name: 'Earth as S²',     inv: 'geodesics are great circles' },
};
const CYCLE = ['klein', 'torus', 'sphere', 'swiss', 'trefoil', 'enneper'];
const R_SPHERE = 1.18;
const BRISBANE = [-27.47, 153.03];
const EARTH_TILT = -0.22;   // tip the southern hemisphere towards the reader, so Australia is not foreshortened

const LAYOUT = {
  hero:    { desk: { x: 0.50, y: 0.00, s: 0.86, o: 1.00 }, mob: { x: 0, y: 0.50, s: 0.50, o: 0.95 } },
  content: { desk: { x: 0.62, y: 0.00, s: 0.80, o: 0.24 }, mob: { x: 0, y: 0.00, s: 0.70, o: 0.16 } },
  none:    { desk: { x: 0.62, y: 0.00, s: 0.80, o: 0.00 }, mob: { x: 0, y: 0.00, s: 0.70, o: 0.00 } },
  earth:   { desk: { x: 0.46, y: 0.00, s: 0.92, o: 1.00 }, mob: { x: 0, y: 0.40, s: 0.62, o: 1.00 } },
};
// On wide screens the hero manifold and the globe are fitted into the space
// to the right of these text blocks, so the two never overlap.
const FIT = { hero: '.hero-inner', earth: '.readers-grid' };
const R_EFF = 1.3;   // rough screen radius of either object, in world units

const SHARED_GLSL = /* glsl */`
uniform vec2 uShift;
uniform vec2 uMouse;
uniform float uLens;
uniform float uAspect;
// screen-space placement and the cursor lens, shared by every layer
vec4 warp(vec4 clip, out float lens) {
  clip.xy += uShift * clip.w;
  vec2 d = clip.xy / clip.w - uMouse;
  d.x *= uAspect;
  lens = uLens * exp(-dot(d, d) / 0.035);
  vec2 push = normalize(d + 1e-5) * lens * 0.09;
  push.x /= uAspect;
  clip.xy += push * clip.w;
  return clip;
}`;

const VERT = /* glsl */`
uniform float uTime, uPhase, uA, uB, uMix, uSize, uPR, uOpacity;
uniform sampler2D uLand;
attribute vec4 aUV;              // u, v, seed, kind (0 scatter, 1 iso-v line, 2 iso-u line)
varying vec3 vColor;
varying float vAlpha;
#define PI 3.14159265359
#define TAU 6.28318530718
${SHARED_GLSL}

float sphPhi(float v, float kind) {
  // latitude circles evenly spaced; everything else uniform in area
  return (kind > 0.5 && kind < 1.5) ? PI * v : acos(clamp(1.0 - 2.0 * v, -1.0, 1.0));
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
  float t = TAU * p.x, f = sphPhi(p.y, kind);
  return ${R_SPHERE.toFixed(2)} * vec3(-sin(f) * cos(t), cos(f), sin(f) * sin(t));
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

  // the Earth: land read from an equirectangular mask
  float e = (uA > 5.5 ? 1.0 - m : 0.0) + (uB > 5.5 ? m : 0.0);
  float land = 0.0;
  if (e > 0.0) land = texture2D(uLand, vec2(p.x, sphPhi(p.y, kind) / PI)).r;

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  float lens;
  gl_Position = warp(projectionMatrix * mv, lens);

  float depth = -mv.z;
  float fade = smoothstep(7.5, 3.6, depth);
  float isLine = kind > 0.5 ? 1.0 : 0.0;
  vec3 col = palette(p.x + 0.22 * sin(TAU * p.y) + 0.03 * uTime);
  col = mix(col, vec3(1.0, 0.95, 0.88), 0.35 * isLine);
  vec3 landCol = mix(vec3(0.95, 0.78, 0.52), vec3(0.98, 0.95, 0.90), fract(seed * 5.1) * 0.6);
  col = mix(col, mix(vec3(0.35, 0.47, 0.72), landCol, land), e);

  float alpha = mix(0.5, 0.85, isLine);
  alpha *= mix(1.0, mix(0.14, 1.1, land) * mix(1.0, 0.55, isLine), e);
  alpha *= (0.35 + 0.65 * fade) * (1.0 + 1.6 * lens) * uOpacity;
  vColor = col;
  vAlpha = alpha;
  gl_PointSize = uSize * uPR * (4.6 / depth) * (0.65 + 0.7 * fract(seed * 7.31))
               * (1.0 + 0.5 * lens) * mix(1.0, 1.25, e * land);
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

// arcs and markers for the readers' globe ------------------------------------
const ARC_VERT = /* glsl */`
uniform float uAlpha;
attribute float aT;
varying float vA;
${SHARED_GLSL}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec3 c = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float facing = dot(normalize(wp.xyz - c), normalize(cameraPosition - c));
  float lens;
  gl_Position = warp(projectionMatrix * viewMatrix * wp, lens);
  vA = uAlpha * smoothstep(-0.3, 0.25, facing) * (0.25 + 0.75 * sin(3.14159 * aT));
}`;
const ARC_FRAG = /* glsl */`
uniform vec3 uColor;
varying float vA;
void main() { gl_FragColor = vec4(uColor, vA); }`;

const DOT_VERT = /* glsl */`
uniform float uAlpha, uPR;
attribute float aSize;
varying float vA;
${SHARED_GLSL}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec3 c = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float facing = dot(normalize(wp.xyz - c), normalize(cameraPosition - c));
  float lens;
  vec4 mv = viewMatrix * wp;
  gl_Position = warp(projectionMatrix * mv, lens);
  gl_PointSize = aSize * uPR * (4.6 / -mv.z);
  vA = uAlpha * smoothstep(-0.25, 0.2, facing);
}`;
const DOT_FRAG = /* glsl */`
uniform vec3 uColor;
varying float vA;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float core = smoothstep(0.22, 0.0, d);
  float ring = smoothstep(0.06, 0.0, abs(d - 0.4)) * 0.6;
  gl_FragColor = vec4(uColor, (core + ring) * vA);
}`;

function latLonToVec(lat, lon, r = R_SPHERE) {
  const f = (90 - lat) * Math.PI / 180, t = (lon + 180) * Math.PI / 180;
  return new THREE.Vector3(-r * Math.sin(f) * Math.cos(t), r * Math.cos(f), r * Math.sin(f) * Math.sin(t));
}

function main() {
  const canvas = document.getElementById('manifold');
  const hudName = document.getElementById('hud-name');
  const hudInv = document.getElementById('hud-inv');
  const hud = document.getElementById('hud');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = () => innerWidth < 720;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (err) {
    document.body.classList.add('no-webgl', 'hud-off');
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

  const shared = {
    uShift: { value: new THREE.Vector2() },
    uMouse: { value: new THREE.Vector2(9, 9) },
    uLens: { value: 0 },
    uAspect: { value: 1 },
  };
  const landTex = new THREE.TextureLoader().load('assets/img/land_mask.png');
  landTex.flipY = false;
  landTex.minFilter = THREE.LinearFilter;
  landTex.generateMipmaps = false;

  const pr = Math.min(devicePixelRatio || 1, small() ? 1.5 : 1.75);
  const uniforms = {
    ...shared,
    uTime: { value: 0 }, uPhase: { value: 0 },
    uA: { value: 0 }, uB: { value: 0 }, uMix: { value: 1 },
    uSize: { value: small() ? 2.2 : 2.0 }, uPR: { value: pr }, uOpacity: { value: 1 },
    uLand: { value: landTex },
  };
  const points = new THREE.Points(geom, new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  }));
  points.frustumCulled = false;
  world.add(points);

  // readers' globe overlays -------------------------------------------------
  const globe = new THREE.Group();
  world.add(globe);
  const arcMat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uAlpha: { value: 0 }, uColor: { value: new THREE.Color(0xe8b56d) } },
    vertexShader: ARC_VERT, fragmentShader: ARC_FRAG,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  });
  const dotMat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uAlpha: { value: 0 }, uPR: { value: pr }, uColor: { value: new THREE.Color(0xf6dcae) } },
    vertexShader: DOT_VERT, fragmentShader: DOT_FRAG,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  });
  const pulseMat = dotMat.clone();
  pulseMat.uniforms = { ...shared, uAlpha: { value: 0 }, uPR: { value: pr }, uColor: { value: new THREE.Color(0xffffff) } };

  const home = latLonToVec(...BRISBANE);
  let arcs = [];            // [{ pts: Vector3[] }]
  let pulseGeom = null;

  function buildGlobe(countries) {
    globe.clear();
    arcs = [];
    const b = home.clone().normalize();
    const dotPos = [home.x, home.y, home.z], dotSize = [11];
    const maxC = Math.max(1, ...countries.map(c => c.count));
    for (const c of countries) {
      const p = latLonToVec(c.lat, c.lon);
      const a = p.clone().normalize();
      const w = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
      dotPos.push(p.x, p.y, p.z);
      dotSize.push(4 + 6 * Math.sqrt(c.count / maxC));
      if (w < 0.03) continue;
      const S = 72, pos = [], ts = [], pts = [];
      const lift = 0.03 + 0.15 * w / Math.PI;
      for (let k = 0; k <= S; k++) {
        const t = k / S;
        // great circle by spherical interpolation, lifted off the surface
        const v = a.clone().multiplyScalar(Math.sin((1 - t) * w)).add(b.clone().multiplyScalar(Math.sin(t * w))).divideScalar(Math.sin(w));
        v.multiplyScalar(R_SPHERE * (1.006 + lift * Math.sin(Math.PI * t)));
        pos.push(v.x, v.y, v.z); ts.push(t); pts.push(v);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aT', new THREE.Float32BufferAttribute(ts, 1));
      const line = new THREE.Line(g, arcMat);
      line.frustumCulled = false;
      globe.add(line);
      arcs.push({ pts, offset: Math.random(), speed: 0.10 + 0.08 * Math.random(), size: 3 + 4 * Math.sqrt(c.count / maxC) });
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(dotPos, 3));
    dg.setAttribute('aSize', new THREE.Float32BufferAttribute(dotSize, 1));
    const dots = new THREE.Points(dg, dotMat);
    dots.frustumCulled = false;
    globe.add(dots);
    if (arcs.length) {
      pulseGeom = new THREE.BufferGeometry();
      pulseGeom.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(arcs.length * 3), 3));
      pulseGeom.setAttribute('aSize', new THREE.Float32BufferAttribute(arcs.map(a => a.size), 1));
      const pulses = new THREE.Points(pulseGeom, pulseMat);
      pulses.frustumCulled = false;
      globe.add(pulses);
    } else pulseGeom = null;
  }
  buildGlobe([]);
  addEventListener('visitors', e => buildGlobe(e.detail.countries || []));

  // state -------------------------------------------------------------------
  let from = 'klein', to = 'klein', mix = 1, preset = 'hero', dim = 1;
  const lay = { ...LAYOUT.hero[small() ? 'mob' : 'desk'] };
  let yaw = 0.6, tilt = 0.42, earthAlign = false;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, last: -1e9 };

  function setHud(name) {
    const m = MANIFOLDS[name];
    if (hudName && m) { hudName.textContent = m.name; hudInv.textContent = m.inv; }
  }
  function setTarget(name) {
    if (!MANIFOLDS[name] || name === to) return;
    from = mix < 0.5 ? from : to;
    to = name; mix = 0;
    if (name === 'earth') earthAlign = true;
    setHud(name);
  }
  addEventListener('chart', e => {
    const { manifold } = e.detail;
    dim = e.detail.dim || 1;
    if (manifold === 'none') { preset = 'none'; return; }
    preset = manifold === 'earth' ? 'earth' : e.detail.hero ? 'hero' : 'content';
    setTarget(manifold);
  });
  hud?.addEventListener('click', () => {
    const i = CYCLE.indexOf(to);
    setTarget(CYCLE[(i + 1) % CYCLE.length]);
  });

  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    mouse.tx = (e.clientX / innerWidth) * 2 - 1;
    mouse.ty = -(e.clientY / innerHeight) * 2 + 1;
    mouse.last = performance.now();
  }, { passive: true });

  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    shared.uAspect.value = w / h;
    measureFits();
  }

  let fits = {};
  function measureFits() {
    fits = {};
    const W = innerWidth, H = innerHeight;
    const unit = H / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z);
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
    if (lay.o < 0.004 && target.o === 0) return;   // hidden: skip the draw

    if (mix < 1) { mix = Math.min(1, mix + dt / (reduceMotion ? 0.8 : 2.4)); if (mix === 1) from = to; }
    const isEarth = to === 'earth' && mix > 0.6;
    phase += dt * flowRate * (to === 'earth' ? 0.35 : 1);

    // pointer: parallax and lens
    mouse.x += (mouse.tx - mouse.x) * (1 - Math.exp(-dt * 3));
    mouse.y += (mouse.ty - mouse.y) * (1 - Math.exp(-dt * 3));
    const active = performance.now() - mouse.last < 1600 ? 1 : 0;
    shared.uLens.value += (active * (reduceMotion ? 0.3 : 1) - shared.uLens.value) * (1 - Math.exp(-dt * 4));
    shared.uMouse.value.set(mouse.tx, mouse.ty);
    shared.uShift.value.set(lay.x, lay.y);

    // orientation: free spin, or turn Brisbane towards the reader on arrival at the Earth
    if (earthAlign) {
      const p = home.clone();
      const face = -Math.atan2(p.x, p.z) + 0.3;
      const twoPi = Math.PI * 2;
      let d = ((face - yaw) % twoPi + twoPi * 1.5) % twoPi - Math.PI;
      yaw += d * (1 - Math.exp(-dt * 1.6));
      tilt += (EARTH_TILT - tilt) * (1 - Math.exp(-dt * 1.6));
      if (Math.abs(d) < 0.01 || to !== 'earth') earthAlign = false;
    } else {
      yaw += dt * spin * (to === 'earth' ? 0.2 : 1);
      tilt += ((to === 'earth' ? EARTH_TILT : 0.42) - tilt) * (1 - Math.exp(-dt * 1.2));
    }
    world.rotation.set(tilt + mouse.y * 0.12, yaw + mouse.x * 0.25, 0);
    world.scale.setScalar(lay.s);

    uniforms.uTime.value = t;
    uniforms.uPhase.value = phase;
    uniforms.uA.value = MANIFOLDS[from].id;
    uniforms.uB.value = MANIFOLDS[to].id;
    uniforms.uMix.value = mix;
    uniforms.uOpacity.value = lay.o;

    const globeA = (isEarth ? 1 : 0) * lay.o;
    for (const m of [arcMat, dotMat, pulseMat]) {
      m.uniforms.uAlpha.value += ((m === arcMat ? 0.55 : 1) * globeA - m.uniforms.uAlpha.value) * (1 - Math.exp(-dt * 2));
    }
    globe.visible = dotMat.uniforms.uAlpha.value > 0.003;
    if (globe.visible && pulseGeom) {
      const arr = pulseGeom.attributes.position.array;
      arcs.forEach((a, i) => {
        const s = (a.offset + t * a.speed) % 1;
        const v = a.pts[Math.min(a.pts.length - 1, Math.floor(s * (a.pts.length - 1)))];
        arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z;
      });
      pulseGeom.attributes.position.needsUpdate = true;
    }

    renderer.render(scene, camera);
    if (first) { canvas.classList.add('ready'); first = false; }
  }
  setHud('klein');
  frame();
}

main();
