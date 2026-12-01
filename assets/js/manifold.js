// The background manifold.
// Every point of the surface is a point (u, v) of the chart [0,1]^2 that the vertex shader
// maps onto the active surface, so a morph is a mix of two parametrisations. By default the
// surface is drawn as a triangle mesh in wire, after the wireframe style of Manifold Studio:
// grid lines and one diagonal in every cell, coloured by a bronze colour map of the Gaussian
// curvature, which the vertex shader computes by central differences. A copy of the mesh written
// only to the depth buffer dims the wires behind the surface. With ?dots in the page URL the
// surface is drawn instead as a lattice of metal beads, tinted by viewing angle. The surface
// turns on its own, can be dragged with a mouse or pen, and a click on it moves to the next surface.
import * as THREE from 'three';

// surface ids, as used by the vertex shader
const MANIFOLDS = { klein: 0, torus: 1, boy: 2, trefoil: 3, enneper: 4, hopf: 5, calabiyau: 6 };
// Largest projected radius of each surface over every orientation a drag can reach,
// in world units; each surface is scaled by R_EFF / EXTENT so all share one screen size.
const EXTENT = [1.32, 1.50, 1.33, 1.26, 1.14, 1.36, 1.33];
const CYCLE = ['klein', 'boy', 'hopf', 'trefoil', 'calabiyau', 'torus', 'enneper'];
// The chart is cut into BLOCKS x BLOCKS blocks, each inset by INSET (in block units) on every
// side, so that a surface made of patches (the Calabi-Yau section) never joins two patches.
const BLOCKS = 5, INSET = 1e-4;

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

const STYLE = new URLSearchParams(location.search).has('dots') ? 'dots' : 'wire';

// shared by every vertex shader: placement on screen, the surfaces, the morph, the tint
const COMMON = /* glsl */`
uniform float uA, uB, uMix, uPR, uOpacity;
uniform vec2 uShift;
uniform vec2 uMouse;
uniform float uLens;
uniform float uAspect;
#define PI 3.14159265359
#define TAU 6.28318530718
#define BLOCKS ${BLOCKS.toFixed(1)}
#define INSET ${INSET.toExponential()}
vec2 gBlock;                     // the chart block being drawn, set once in main()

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

// complex arithmetic on vec2
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 cdiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b); }
vec2 cis(float t) { return vec2(cos(t), sin(t)); }
vec2 cpow(vec2 z, float e) {     // principal branch
  float r = length(z);
  return r < 1e-20 ? vec2(0.0) : pow(r, e) * cis(e * atan(z.y, z.x));
}

vec3 klein(vec2 p) {             // figure-8 immersion of the Klein bottle
  float t = TAU * p.x, s = TAU * p.y;
  float a = 1.0 + cos(0.5 * t) * sin(s) - sin(0.5 * t) * sin(2.0 * s);
  return 0.58 * vec3(a * cos(t), sin(0.5 * t) * sin(s) + cos(0.5 * t) * sin(2.0 * s), a * sin(t));
}
vec3 torus(vec2 p) {
  float t = TAU * p.x, s = TAU * p.y;
  return vec3((1.05 + 0.42 * cos(s)) * cos(t), 0.42 * sin(s), (1.05 + 0.42 * cos(s)) * sin(t));
}
// Boy's surface, the Bryant-Kusner immersion of the projective plane, over the unit disc
// (a small disc about the centre is left out, where the polar chart degenerates)
vec3 boy(vec2 p) {
  vec2 w = mix(0.015, 1.0, p.y) * cis(TAU * p.x);
  vec2 w2 = cmul(w, w), w3 = cmul(w2, w), w4 = cmul(w2, w2), w6 = cmul(w3, w3);
  vec2 d = w6 + 2.2360680 * w3 - vec2(1.0, 0.0);
  vec3 g = vec3(-1.5 * cdiv(cmul(w, vec2(1.0, 0.0) - w4), d).y,
                -1.5 * cdiv(cmul(w, vec2(1.0, 0.0) + w4), d).x,
                cdiv(vec2(1.0, 0.0) + w6, d).y - 0.5);
  vec3 X = g / dot(g, g);
  return 0.84 * vec3(X.x, X.z + 0.779, X.y);     // threefold axis vertical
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
  float t = TAU * p.x, r = 1.35 * mix(0.015, 1.0, p.y);
  float a = r * cos(t), b = r * sin(t);
  vec3 q = vec3(a - a * a * a / 3.0 + a * b * b, b - b * b * b / 3.0 + b * a * a, a * a - b * b);
  return 0.52 * vec3(q.x, q.z, q.y);
}
// A Hopf torus: the circles of the Hopf fibration of S^3 over a closed curve of S^2 with
// fourfold symmetry, stereographically projected to space (Pinkall); the axis of symmetry is
// vertical, so the resting tilt shows its four lobes
vec3 hopf(vec2 p) {
  float s = TAU * p.y, t = TAU * p.x;   // the longer side of the chart runs along the fibres
  float h = 0.5 * (0.5 * PI - 0.55 + 0.45 * sin(4.0 * s));   // half the polar angle of the curve
  vec2 z1 = cos(h) * cis(t + s), z2 = sin(h) * cis(t);
  return 0.6 * vec3(z1.x, z2.x, z1.y) / (1.0 - z2.y);
}
// A section of the quintic Calabi-Yau threefold, z1^5 + z2^5 = 1 in C^2 (Hanson): 25 patches,
// one for each pair of fifth roots of unity, drawn on the 25 blocks of the chart. Near the
// branch points z = 0 and z = i pi/2 a power 2/5 stretches the grid, so the chart is first
// drawn in toward them: z -> b + (z - b)(1 - exp(-|z - b| / 0.2)).
vec2 gather(vec2 z, vec2 b) { vec2 w = z - b; return b + w * (1.0 - exp(-5.0 * length(w))); }
vec3 calabiyau(vec2 p) {
  vec2 l = (p * BLOCKS - gBlock - INSET) / (1.0 - 2.0 * INSET);
  vec2 z = gather(gather(vec2(2.0 * l.x - 1.0, 0.5 * PI * l.y), vec2(0.0)), vec2(0.0, 0.5 * PI));
  vec2 ch = vec2(cosh(z.x) * cos(z.y), sinh(z.x) * sin(z.y));    // cosh z
  vec2 sh = vec2(cosh(z.x) * sin(z.y), -sinh(z.x) * cos(z.y));   // -i sinh z
  vec2 z1 = cmul(cis(TAU * gBlock.x / 5.0), cpow(ch, 0.4));
  vec2 z2 = cmul(cis(TAU * gBlock.y / 5.0), cpow(sh, 0.4));
  return 0.82 * vec3(z1.x, 0.70710678 * (z1.y + z2.y), z2.x);
}
vec3 surf(float id, vec2 p) {
  if (id < 0.5) return klein(p);
  if (id < 1.5) return torus(p);
  if (id < 2.5) return boy(p);
  if (id < 3.5) return trefoil(p);
  if (id < 4.5) return enneper(p);
  if (id < 5.5) return hopf(p);
  return calabiyau(p);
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
uniform float uDot, uPx;
uniform vec2 uStep;              // grid spacing in chart coordinates
attribute vec3 aUV;              // u, v on a regular grid, and a random seed for the morph
varying vec3 vN, vV, vTint;      // view-space normal and view direction, metal tint
varying float vShade, vSize;

void main() {
  float seed = aUV.z;
  vec2 p = aUV.xy;
  gBlock = floor(BLOCKS * p);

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
uniform float uOpacity, uSheen;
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
}
// a wire whose colour comes from the colour map: the colour is kept close to the map, dimmed a
// little where the surface turns away, and the studio adds a faint metal sheen on top (an
// exposure curve here would wash the map out toward pale gold)
vec3 wireMetal(vec3 n, vec3 v, vec3 tintSRGB, float shade) {
  float cv = clamp(dot(n, v), 0.0, 1.0);
  vec3 tint = pow(tintSRGB, vec3(2.2));
  vec3 F = tint + (1.0 - tint) * 0.35 * pow(1.0 - cv, 5.0);
  vec3 col = (tint * (0.62 + 0.45 * cv) + uSheen * studio(reflect(-v, n)) * F) * shade;
  return pow(min(col, vec3(1.0)), vec3(1.0 / 2.2));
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
uniform vec3 uKA, uKB;           // 10th, 50th, 90th percentiles of asinh K on surfaces A and B

float seedAt(vec2 p) { return 0.5 + 0.3 * sin(TAU * (p.x + 2.0 * p.y)) + 0.2 * sin(TAU * (3.0 * p.x - p.y)); }
float morphAt(vec2 p) {
  float m = clamp(uMix * 1.6 - seedAt(p) * 0.6, 0.0, 1.0);
  return m * m * (3.0 - 2.0 * m);
}
vec3 place(vec2 p) {
  float m = morphAt(p);
  vec3 pos = at(p, m);
  return pos + normalize(pos + 1e-4) * sin(PI * m) * (0.18 + 0.4 * seedAt(p));
}
// The point P, unit normal n and Gaussian curvature K of the drawn surface at p, from central
// differences over a chart step H. With u1 - u0 = 2H f_u, u1 - 2P + u0 = H^2 f_uu and so on,
// the powers of H cancel in K = ((f_uu.N)(f_vv.N) - (f_uv.N)^2) / |N|^4, N = f_u x f_v.
const float H = 5e-3;
float curvature(vec2 p, out vec3 P, out vec3 n) {
  P = place(p);
  vec3 u1 = place(p + vec2(H, 0.0)), u0 = place(p - vec2(H, 0.0));
  vec3 v1 = place(p + vec2(0.0, H)), v0 = place(p - vec2(0.0, H));
  vec3 fuu = u1 - 2.0 * P + u0, fvv = v1 - 2.0 * P + v0;
  vec3 fuv = 0.5 * (place(p + H) + place(p - H) - 2.0 * P - fuu - fvv);
  vec3 N = cross(u1 - u0, v1 - v0);
  float a = dot(N, N);
  if (a < 1e-28) { n = normalize(P + 1e-4); return 0.0; }
  n = N * inversesqrt(a);
  float l = dot(fuu, N), q = dot(fvv, N), m = dot(fuv, N);
  float K = 16.0 * (l * q - m * m) / (a * a);
  return isnan(K) ? 0.0 : clamp(K, -1e4, 1e4);
}
// bronze colour map in sRGB: deep bronze, bronze, warm bronze, light bronze, pale gold
vec3 bronze(float t) {
  t = clamp(t, 0.0, 1.0) * 4.0;
  vec3 c0 = vec3(0.30, 0.15, 0.07), c1 = vec3(0.55, 0.30, 0.13), c2 = vec3(0.78, 0.47, 0.20),
       c3 = vec3(0.88, 0.64, 0.33), c4 = vec3(0.96, 0.82, 0.58);
  if (t < 1.0) return mix(c0, c1, t);
  if (t < 2.0) return mix(c1, c2, t - 1.0);
  if (t < 3.0) return mix(c2, c3, t - 2.0);
  return mix(c3, c4, t - 3.0);
}`;

// Each wire is one edge of the triangle mesh, drawn as a strip of two triangles: both ends
// are placed on the surface and projected, and the four corners are pushed sideways in screen
// space by half the width.
const WIRE_VERT = WIRE_COMMON + /* glsl */`
uniform vec2 uRes;               // drawing buffer, device px
uniform float uWidth;            // wire width in CSS px at the reference depth
attribute vec4 aSeg;             // chart coordinates of the edge's two ends
attribute vec2 aEnd;             // which end (0, 1) and which side (-1, +1)
varying vec3 vN, vV, vTint;
varying float vShade, vHalf, vAcross;

void main() {
  gBlock = floor(0.5 * BLOCKS * (aSeg.xy + aSeg.zw));   // the block of the edge, from its midpoint
  bool atA = aEnd.x < 0.5;
  vec2 p = atA ? aSeg.xy : aSeg.zw;
  vec3 P, n;
  float K = curvature(p, P, n);
  vec3 Q = place(atA ? aSeg.zw : aSeg.xy);              // the other end
  vec3 A = atA ? P : Q, B = atA ? Q : P;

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
  // colour by Gaussian curvature: the three percentiles go to 0.1, 0.5 and 0.9 of the map
  vec3 kq = mix(uKA, uKB, morphAt(p));
  float k = asinh(K);
  vTint = bronze(k < kq.y ? 0.5 - 0.4 * (kq.y - k) / (kq.y - kq.x) : 0.5 + 0.4 * (k - kq.y) / (kq.z - kq.y));
  vShade = (0.6 + 0.4 * smoothstep(7.5, 3.6, depth)) * (1.0 + 0.35 * lens);
}`;

const WIRE_FRAG = METAL + /* glsl */`
uniform float uFade;             // 1 for the wires in front, less for the wires behind the surface
varying vec3 vN, vV, vTint;
varying float vShade, vHalf, vAcross;
void main() {
  float cover = clamp(vHalf + 0.5 - abs(vAcross), 0.0, 1.0);   // coverage across the wire
  if (cover <= 0.0) discard;
  vec3 col = wireMetal(normalize(vN), normalize(vV), vTint, vShade);
  gl_FragColor = vec4(mix(PAGE, col, uOpacity * uFade), cover);
}`;

// The surface itself, written to the depth buffer only, so that it hides the wires behind it.
const DEPTH_VERT = WIRE_COMMON + /* glsl */`
attribute vec2 aUV;
void main() {
  gBlock = floor(BLOCKS * aUV);
  float lens;
  gl_Position = warp(projectionMatrix * modelViewMatrix * vec4(place(aUV), 1.0), lens);
}`;
const DEPTH_FRAG = /* glsl */`void main() { gl_FragColor = vec4(0.0); }`;

// Asinh of the Gaussian curvature at its 10th, 50th and 90th percentiles over the mesh nodes
// of each surface: a piecewise linear map through them spreads every surface over the whole
// colour map, about evenly.
const K_RANGE = [[-3.10, -0.38, 2.66], [-1.89, 0.09, 1.22], [-3.22, 0.55, 1.36], [-3.16, -0.15, 2.70], [-3.28, -1.87, -0.40], [-3.68, -1.30, 2.85], [-3.57, -1.95, -0.66]];

// chart coordinate of node k of n along one axis of block b
const node = (b, k, n) => (b + INSET + (1 - 2 * INSET) * k / n) / BLOCKS;

// The triangle mesh in wire: in every block, cu x cv cells, each with its two grid edges
// and the diagonal from (i, j) to (i + 1, j + 1), plus the closing edges of the block.
function meshWires(cu, cv) {
  const edges = [];
  for (let bi = 0; bi < BLOCKS; bi++) for (let bj = 0; bj < BLOCKS; bj++) {
    for (let i = 0; i <= cu; i++) for (let j = 0; j <= cv; j++) {
      const u0 = node(bi, i, cu), v0 = node(bj, j, cv), u1 = node(bi, i + 1, cu), v1 = node(bj, j + 1, cv);
      if (j < cv) edges.push([u0, v0, u0, v1]);
      if (i < cu) edges.push([u0, v0, u1, v0]);
      if (i < cu && j < cv) edges.push([u0, v0, u1, v1]);
    }
  }
  const count = edges.length;
  const seg = new Float32Array(count * 16), end = new Float32Array(count * 8), index = new Uint32Array(count * 6);
  edges.forEach((e, s) => {
    for (let k = 0; k < 4; k++) {
      seg.set(e, s * 16 + k * 4);
      end[s * 8 + k * 2] = k >> 1; end[s * 8 + k * 2 + 1] = k & 1 ? 1 : -1;
    }
    const b = s * 4;
    index.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], s * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 12), 3));
  g.setAttribute('aSeg', new THREE.BufferAttribute(seg, 4));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}
// the same mesh as triangles, for the depth surface
function meshSurface(cu, cv) {
  const per = (cu + 1) * (cv + 1), blocks = BLOCKS * BLOCKS;
  const uv = new Float32Array(blocks * per * 2), index = new Uint32Array(blocks * cu * cv * 6);
  let k = 0, t = 0, base = 0;
  for (let bi = 0; bi < BLOCKS; bi++) for (let bj = 0; bj < BLOCKS; bj++, base += per) {
    for (let i = 0; i <= cu; i++) for (let j = 0; j <= cv; j++) { uv[k++] = node(bi, i, cu); uv[k++] = node(bj, j, cv); }
    for (let i = 0; i < cu; i++) for (let j = 0; j < cv; j++, t += 6) {
      const a = base + i * (cv + 1) + j, b = a + cv + 1;     // nodes (i, j) and (i + 1, j)
      index.set([a, b, b + 1, a, b + 1, a + 1], t);
    }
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

  // dots on a regular grid, or the triangle mesh in wire ------------------------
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
    uA: { value: 0 }, uB: { value: 0 }, uMix: { value: 1 },
    uStep: { value: new THREE.Vector2(1 / NU, 1 / NV) },
    uDot: { value: 0.0224 * 300 / NU },          // dot diameter in surface units
    uPx: { value: 1 },                             // CSS px per surface unit at the origin
    uPR: { value: pr }, uOpacity: { value: 1 }, uSheen: { value: 0 },
  };
  if (STYLE === 'dots') {
    const points = new THREE.Points(geom, new THREE.ShaderMaterial({
      uniforms, vertexShader: VERT, fragmentShader: FRAG,
      transparent: false, depthWrite: true, depthTest: true, alphaToCoverage: true,
    }));
    points.frustumCulled = false;
    world.add(points);
  } else {
    // cells per block; an odd count along u keeps the nodes off the branch points of the
    // Calabi-Yau patches
    const [CU, CV] = small() ? [9, 5] : [11, 7];
    Object.assign(uniforms, {
      uRes: { value: new THREE.Vector2(1, 1) },
      uWidth: { value: 1.0 },                      // wire width in CSS px
      uSheen: { value: 0.25 },
      uKA: { value: new THREE.Vector3() }, uKB: { value: new THREE.Vector3() },
    });
    const depth = new THREE.Mesh(meshSurface(CU, CV), new THREE.ShaderMaterial({
      uniforms, vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide,
      colorWrite: false, depthWrite: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    }));
    const wires = meshWires(CU, CV);
    const wireMaterial = (fade, depthFunc, depthWrite) => new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uFade: { value: fade } }, vertexShader: WIRE_VERT, fragmentShader: WIRE_FRAG,
      side: THREE.DoubleSide, depthFunc, depthWrite, alphaToCoverage: true,
    });
    const behind = new THREE.Mesh(wires, wireMaterial(0.35, THREE.GreaterDepth, false));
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
  let first = true;
  const spin = reduceMotion ? 0.01 : 0.07;

  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);

    const target = targetLayout();
    const k = 1 - Math.exp(-dt * 2.4);
    for (const key of ['x', 'y', 's']) lay[key] += (target[key] - lay[key]) * k;
    lay.o += (target.o * dim - lay.o) * k;

    if (mix < 1) { mix = Math.min(1, mix + dt / (reduceMotion ? 0.8 : 2.4)); if (mix === 1) from = to; }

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

    uniforms.uA.value = MANIFOLDS[from];
    uniforms.uB.value = MANIFOLDS[to];
    uniforms.uKA?.value.fromArray(K_RANGE[MANIFOLDS[from]]);
    uniforms.uKB?.value.fromArray(K_RANGE[MANIFOLDS[to]]);
    uniforms.uMix.value = mix;
    uniforms.uOpacity.value = lay.o;

    renderer.render(scene, camera);
    if (first) { canvas.classList.add('ready'); first = false; }
  }
  frame();
}

main();
