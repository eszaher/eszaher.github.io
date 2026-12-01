// The background manifold.
// The dots sit on a regular grid of chart coordinates (u, v) in [0,1]^2; the vertex
// shader maps them onto the active surface, so a morph is a mix of two
// parametrisations. Each dot is a small metal bead: it reflects a studio fixed to the
// camera (horizon, softboxes, rim light) through Schlick Fresnel, and its metal tint
// is bronze that follows the angle between the surface normal and the line of sight,
// deep bronze where the surface faces the viewer and pale gold at the silhouette.
// With ?wire in the page URL the surface is drawn instead as bronze wires along its
// coordinate lines; a surface written only to the depth buffer hides the wires behind it,
// which are then drawn faintly. The surface turns on its own, can be dragged with a
// mouse or pen, and a click on it moves to the next surface.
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

const STYLE = new URLSearchParams(location.search).has('wire') ? 'wire' : 'dots';

// shared by every vertex shader: placement on screen, the surfaces, the morph, the tint
const COMMON = /* glsl */`
uniform float uPhase, uA, uB, uMix, uPR, uOpacity;
uniform vec2 uShift;
uniform vec2 uMouse;
uniform float uLens;
uniform float uAspect;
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
// bronze tint, face-on to grazing: deep bronze, bronze, pale gold
vec3 ramp(float t) {
  vec3 c0 = vec3(0.68, 0.35, 0.14), c1 = vec3(0.80, 0.48, 0.21), c2 = vec3(0.96, 0.79, 0.51);
  t = clamp(t, 0.0, 1.0) * 2.0;
  return t < 1.0 ? mix(c0, c1, t) : mix(c1, c2, t - 1.0);
}`;

const VERT = COMMON + /* glsl */`
uniform float uTime, uDot, uPx;
uniform vec2 uStep;              // grid spacing in chart coordinates
attribute vec3 aUV;              // u, v on a regular grid, and a random seed for the morph
varying vec3 vN, vV, vTint;      // view-space normal and view direction, metal tint
varying float vShade, vSize;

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
  vTint = ramp(pow(1.0 - dot(nv, vv), 1.1));              // metal tint, by viewing angle
  float depth = -mv.z;
  vShade = (0.55 + 0.45 * smoothstep(7.5, 3.6, depth)) * (1.0 + 0.35 * lens);
  vSize = max(uDot * uPx * uPR * (5.4 / depth) * (1.0 + 0.4 * lens), 2.0);   // at least two device pixels, so a dot stays round
  gl_PointSize = vSize;
}`;

// shared by both fragment shaders: the studio and the metal seen in it
const METAL = /* glsl */`
uniform float uOpacity;
const vec3 PAGE = vec3(0.031, 0.035, 0.051);   // the page colour, linear in display values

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
// metal with normal n seen along v, its tint given in sRGB
vec3 metal(vec3 n, vec3 v, vec3 tintSRGB, float shade) {
  float cv = clamp(dot(n, v), 0.0, 1.0);
  vec3 tint = pow(tintSRGB, vec3(2.2));                       // sRGB tint to linear reflectance
  vec3 f0 = 0.92 * tint / max(max(tint.r, tint.g), tint.b);   // a bright, coloured metal
  vec3 F = f0 + (1.0 - f0) * 0.35 * pow(1.0 - cv, 5.0);       // Schlick Fresnel, softened so coloured metal keeps its hue
  vec3 col = (studio(reflect(-v, n)) * F + 0.05 * f0) * shade * 1.3;
  return pow(1.0 - exp(-col), vec3(1.0 / 2.2));               // exposure, then sRGB
}`;

const FRAG = METAL + /* glsl */`
varying vec3 vN, vV, vTint;
varying float vShade, vSize;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  if (r > 0.5) discard;
  // each dot is a shallow bead, so its normal tilts toward its rim
  vec3 n = normalize(vN + 0.2 * vec3(2.0 * c.x, -2.0 * c.y, 0.0));
  vec3 col = metal(n, normalize(vV), vTint, vShade);
  // opaque dots; fading toward the page colour is the same as fading the layer
  col = mix(PAGE, col, uOpacity);
  gl_FragColor = vec4(col, smoothstep(0.5, 0.5 - 1.2 / vSize, r));   // alpha sets rim coverage only
}`;

// Wires. The morph of a wire must keep the surface whole, so the moment each point leaves
// is a smooth function of its chart position rather than a random seed per vertex.
const WIRE_COMMON = COMMON + /* glsl */`
float seedAt(vec2 p) { return 0.5 + 0.3 * sin(TAU * (p.x + 2.0 * p.y)) + 0.2 * sin(TAU * (3.0 * p.x - p.y)); }
vec3 place(vec2 p) {
  float seed = seedAt(p);
  float m = clamp(uMix * 1.6 - seed * 0.6, 0.0, 1.0);
  m = m * m * (3.0 - 2.0 * m);
  vec3 pos = at(p, m);
  return pos + normalize(pos + 1e-4) * sin(PI * m) * (0.18 + 0.4 * seed);
}`;

// Each wire segment is a strip of two triangles: both ends are placed on the surface and
// projected, and the four corners are pushed sideways in screen space by half the width.
const WIRE_VERT = WIRE_COMMON + /* glsl */`
uniform vec2 uRes;               // drawing buffer, device px
uniform float uWidth;            // wire width in CSS px at the reference depth
attribute vec4 aSeg;             // chart coordinates of the segment's two ends
attribute vec2 aEnd;             // which end (0, 1) and which side (-1, +1)
varying vec3 vN, vV, vTint;
varying float vShade, vHalf, vAcross;

void main() {
  vec2 pa = vec2(fract(aSeg.x + uPhase * 0.006), aSeg.y);   // the wires slide slowly along u
  vec2 pb = pa + aSeg.zw - aSeg.xy;
  bool atA = aEnd.x < 0.5;
  vec2 p = atA ? pa : pb;
  vec3 A = place(pa), B = place(pb), P = atA ? A : B;
  vec3 n = cross(place(p + vec2(1e-3, 0.0)) - P, place(p + vec2(0.0, 1e-3)) - P);
  n = dot(n, n) > 1e-24 ? normalize(n) : normalize(P + 1e-4);

  // a small step toward the camera along the line of sight keeps a wire in front of the
  // depth surface it lies on, without moving it on screen
  vec4 mA = modelViewMatrix * vec4(A, 1.0), mB = modelViewMatrix * vec4(B, 1.0);
  mA.xyz *= 0.997; mB.xyz *= 0.997;
  float lA, lB;
  vec4 cA = warp(projectionMatrix * mA, lA), cB = warp(projectionMatrix * mB, lB);
  vec2 d = (cB.xy / cB.w - cA.xy / cA.w) * uRes;
  float len = length(d);
  d = len > 1e-5 ? d / len : vec2(1.0, 0.0);
  vec4 c = atA ? cA : cB;
  vec4 mv = atA ? mA : mB;
  float lens = atA ? lA : lB;
  float depth = -mv.z;
  float w = max(uWidth * uPR * (5.4 / depth) * (1.0 + 0.3 * lens), 1.0);   // device px
  float h = 0.5 * w + 1.0;                                                  // half the strip, with a pixel of soft edge
  vec2 off = vec2(-d.y, d.x) * aEnd.y * h + d * (atA ? -0.5 : 0.5) * w;    // ends overlap by half a width
  c.xy += off / uRes * 2.0 * c.w;
  gl_Position = c;
  vHalf = 0.5 * w; vAcross = aEnd.y * h;

  vec3 nv = normalize(normalMatrix * n), vv = normalize(-mv.xyz);
  if (dot(nv, vv) < 0.0) nv = -nv;
  vN = nv; vV = vv;
  vTint = ramp(pow(1.0 - dot(nv, vv), 1.1));
  vShade = (0.55 + 0.45 * smoothstep(7.5, 3.6, depth)) * (1.0 + 0.35 * lens);
}`;

const WIRE_FRAG = METAL + /* glsl */`
uniform float uFade;             // 1 for the wires in front, less for the wires behind the surface
varying vec3 vN, vV, vTint;
varying float vShade, vHalf, vAcross;
void main() {
  float cover = clamp(vHalf + 0.5 - abs(vAcross), 0.0, 1.0);   // coverage across the wire
  if (cover <= 0.0) discard;
  vec3 col = metal(normalize(vN), normalize(vV), vTint, vShade);
  gl_FragColor = vec4(mix(PAGE, col, uOpacity * uFade), cover);
}`;

// The surface itself, written to the depth buffer only, so that it hides the wires behind it.
const DEPTH_VERT = WIRE_COMMON + /* glsl */`
attribute vec2 aUV;
void main() {
  float lens;
  gl_Position = warp(projectionMatrix * modelViewMatrix * vec4(place(aUV), 1.0), lens);
}`;
const DEPTH_FRAG = /* glsl */`void main() { gl_FragColor = vec4(0.0); }`;

// wire strips along the coordinate lines: nu lines of constant u, each cut into sv
// segments along v, and nv lines of constant v, each cut into su segments along u
function wireGeometry(nu, nv, su, sv) {
  const count = nu * sv + nv * su;
  const seg = new Float32Array(count * 16), end = new Float32Array(count * 8), index = new Uint32Array(count * 6);
  let s = 0;
  const add = (u0, v0, u1, v1) => {
    for (let k = 0; k < 4; k++) {
      seg[s * 16 + k * 4] = u0; seg[s * 16 + k * 4 + 1] = v0; seg[s * 16 + k * 4 + 2] = u1; seg[s * 16 + k * 4 + 3] = v1;
      end[s * 8 + k * 2] = k >> 1; end[s * 8 + k * 2 + 1] = k & 1 ? 1 : -1;
    }
    const b = s * 4;
    index.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], s * 6);
    s++;
  };
  for (let i = 0; i < nu; i++) { const u = (i + 0.5) / nu; for (let j = 0; j < sv; j++) add(u, j / sv, u, (j + 1) / sv); }
  for (let j = 0; j < nv; j++) { const v = (j + 0.5) / nv; for (let i = 0; i < su; i++) add(i / su, v, (i + 1) / su, v); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 12), 3));
  g.setAttribute('aSeg', new THREE.BufferAttribute(seg, 4));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}
// the closed grid of the chart, as triangles, for the depth surface
function chartGeometry(mu, mv) {
  const uv = new Float32Array((mu + 1) * (mv + 1) * 2), index = new Uint32Array(mu * mv * 6);
  for (let i = 0, k = 0; i <= mu; i++) for (let j = 0; j <= mv; j++, k += 2) { uv[k] = i / mu; uv[k + 1] = j / mv; }
  for (let i = 0, k = 0; i < mu; i++) for (let j = 0; j < mv; j++, k += 6) {
    const a = i * (mv + 1) + j, b = a + mv + 1;
    index.set([a, b, a + 1, b, b + 1, a + 1], k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(uv.length / 2 * 3), 3));
  g.setAttribute('aUV', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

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

  // dots on a regular grid, or wires along the coordinate lines ----------------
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
  if (STYLE === 'dots') {
    const points = new THREE.Points(geom, new THREE.ShaderMaterial({
      uniforms, vertexShader: VERT, fragmentShader: FRAG,
      transparent: false, depthWrite: true, depthTest: true, alphaToCoverage: true,
    }));
    points.frustumCulled = false;
    world.add(points);
  } else {
    const [WU, WV] = small() ? [54, 36] : [72, 48];   // coordinate lines of constant u, of constant v
    Object.assign(uniforms, {
      uRes: { value: new THREE.Vector2(1, 1) },
      uWidth: { value: 1.2 },
    });
    const depth = new THREE.Mesh(chartGeometry(small() ? 120 : 180, small() ? 80 : 120), new THREE.ShaderMaterial({
      uniforms, vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide,
      colorWrite: false, depthWrite: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    }));
    const wires = wireGeometry(WU, WV, small() ? 288 : 384, small() ? 192 : 256);
    const wireMaterial = (fade, depthFunc, depthWrite) => new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uFade: { value: fade } }, vertexShader: WIRE_VERT, fragmentShader: WIRE_FRAG,
      side: THREE.DoubleSide, depthFunc, depthWrite, alphaToCoverage: true,
    });
    const behind = new THREE.Mesh(wires, wireMaterial(0.2, THREE.GreaterDepth, false));
    const front = new THREE.Mesh(wires, wireMaterial(1, THREE.LessEqualDepth, true));
    // order: the depth surface, then the faint wires behind it, then the wires in front
    [depth, behind, front].forEach((m, i) => { m.renderOrder = i; m.frustumCulled = false; world.add(m); });
  }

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
    uniforms.uRes?.value.set(w * pr, h * pr);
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
