// A geodesic under a pullback metric.
// The surface is the graph f(x, y) = (x, h(x, y), y) of a sum of Gaussian bumps,
// so the pullback metric is g = I + ∇h ∇hᵀ. A path z_0 … z_{K−1} with fixed ends
// relaxes towards a geodesic by Gauss–Seidel descent on the discrete energy
// E = Σ ‖f(z_{k+1}) − f(z_k)‖², preconditioned by g⁻¹ (Sherman–Morrison).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const K = 48;          // nodes on the discrete path
const SUB = 4;         // latent subdivisions per segment when measuring length
const STEP = 0.45;     // 0.5 would be the exact Gauss–Newton solve for one node
const LIM = 0.94;      // latent domain is [−LIM, LIM]²
const NB = 6;          // bump slots (padded with zero amplitude, so morphs line up)

const DEFAULT_BUMPS = [
  { x: 0.04, y: -0.03, a: 0.74, s: 0.24 },
  { x: -0.55, y: 0.52, a: -0.28, s: 0.24 },
  { x: 0.56, y: -0.56, a: 0.30, s: 0.22 },
  { x: 0.62, y: 0.62, a: 0.16, s: 0.30 },
  { x: -0.62, y: -0.66, a: 0.12, s: 0.26 },
];
const pad = bs => {
  const out = bs.slice(0, NB).map(b => ({ ...b }));
  while (out.length < NB) out.push({ x: 0, y: 0, a: 0, s: 0.3 });
  return out;
};

let bumps = pad(DEFAULT_BUMPS);
const G = [0, 0];

// height and its gradient (written to out)
function hg(x, y, out = G) {
  let h = 0, gx = 0, gy = 0;
  for (const b of bumps) {
    if (b.a === 0) continue;
    const dx = x - b.x, dy = y - b.y, is2 = 1 / (b.s * b.s);
    const e = b.a * Math.exp(-(dx * dx + dy * dy) * 0.5 * is2);
    h += e; gx -= e * dx * is2; gy -= e * dy * is2;
  }
  out[0] = gx; out[1] = gy;
  return h;
}
const clampL = v => Math.max(-LIM, Math.min(LIM, v));

function init() {
  const stage = document.querySelector('.geo-stage');
  const canvas = document.getElementById('geo-canvas');
  if (!stage || !canvas) return;
  const labA = document.getElementById('lab-a');
  const labB = document.getElementById('lab-b');
  const out = {
    straight: document.getElementById('len-straight'),
    geo: document.getElementById('len-geo'),
    ratio: document.getElementById('len-ratio'),
  };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch (err) {
    stage.classList.add('no-webgl');
    stage.insertAdjacentHTML('beforeend', '<p class="geo-fallback">This demonstration needs WebGL.</p>');
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1.25, 0.1, 30);
  camera.position.setFromSphericalCoords(4.3, 0.98, 0.62);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.1, 0);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.55;
  controls.minPolarAngle = 0.3;
  controls.maxPolarAngle = 1.28;
  controls.autoRotate = !reduceMotion;
  controls.autoRotateSpeed = 0.35;
  controls.update();
  canvas.style.touchAction = 'pan-y';   // keep page scrolling on phones

  // surface -------------------------------------------------------------------
  const SEG = 150;
  const surfGeo = new THREE.PlaneGeometry(2, 2, SEG, SEG);
  surfGeo.rotateX(-Math.PI / 2);          // (x, y, 0) → (x, 0, −y); the domain stays [−1, 1]²
  const surfMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    vertexShader: /* glsl */`
      varying vec3 vP;
      varying vec3 vN;
      void main() {
        vP = position;
        vN = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vP;
      varying vec3 vN;
      float lineAA(float c) {
        float d = abs(fract(c - 0.5) - 0.5) / fwidth(c);
        return 1.0 - min(d, 1.0);
      }
      void main() {
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float diff = clamp(dot(n, normalize(vec3(-0.45, 0.9, 0.35))), 0.0, 1.0);
        vec3 col = mix(vec3(0.05, 0.06, 0.085), vec3(0.15, 0.17, 0.23), diff);
        // chart grid: iso-x and iso-y curves of the latent coordinates
        float grid = max(lineAA(vP.x * 10.0), lineAA(vP.z * 10.0));
        col += grid * vec3(0.32, 0.43, 0.62) * 0.42;
        // level sets of h
        float cont = lineAA(vP.y * 14.0 + 0.5);
        col += cont * vec3(0.85, 0.62, 0.32) * 0.38;
        float edge = smoothstep(1.0, 0.9, max(abs(vP.x), abs(vP.z)));
        col *= mix(0.25, 1.0, edge);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const surface = new THREE.Mesh(surfGeo, surfMat);
  scene.add(surface);

  function updateSurface() {
    const p = surfGeo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, hg(p.getX(i), p.getZ(i)));
    p.needsUpdate = true;
    surfGeo.computeVertexNormals();
  }

  // the two endpoints and the path --------------------------------------------
  const A = { x: -0.8, y: -0.35 };   // x′, the baseline
  const B = { x: 0.8, y: 0.35 };     // x, the input
  const px = new Float64Array(K), py = new Float64Array(K);
  const fh = new Float64Array(K), hx = new Float64Array(K), hy = new Float64Array(K);

  function refreshNode(k) { fh[k] = hg(px[k], py[k]); hx[k] = G[0]; hy[k] = G[1]; }
  function nudge(amount) {   // a small sideways offset, so a path over a summit is not balanced on it
    const nx = -(B.y - A.y), ny = B.x - A.x, nl = Math.hypot(nx, ny) || 1;
    for (let k = 1; k < K - 1; k++) {
      const s = amount * Math.sin(Math.PI * k / (K - 1));
      px[k] = clampL(px[k] + s * nx / nl); py[k] = clampL(py[k] + s * ny / nl);
    }
  }
  function straightPath() {
    for (let k = 0; k < K; k++) {
      const t = k / (K - 1);
      px[k] = A.x + (B.x - A.x) * t; py[k] = A.y + (B.y - A.y) * t;
    }
  }
  straightPath();
  nudge(0.03);

  function relax(n) {
    for (let k = 0; k < K; k++) refreshNode(k);
    let moved = 0;
    for (let it = 0; it < n; it++) {
      moved = 0;
      for (let k = 1; k < K - 1; k++) {
        const ex = 2 * px[k] - px[k - 1] - px[k + 1];
        const ey = 2 * py[k] - py[k - 1] - py[k + 1];
        const eh = 2 * fh[k] - fh[k - 1] - fh[k + 1];
        let gx = ex + hx[k] * eh, gy = ey + hy[k] * eh;                  // Jᵀe
        const q = (hx[k] * gx + hy[k] * gy) / (1 + hx[k] * hx[k] + hy[k] * hy[k]);
        gx -= q * hx[k]; gy -= q * hy[k];                                // g⁻¹ Jᵀe
        const nxk = clampL(px[k] - STEP * gx), nyk = clampL(py[k] - STEP * gy);
        moved = Math.max(moved, Math.abs(nxk - px[k]), Math.abs(nyk - py[k]));
        px[k] = nxk; py[k] = nyk;
        refreshNode(k);
      }
    }
    return moved;
  }

  // length of f applied to a piecewise-linear latent curve
  function lengthOf(xs, ys) {
    let L = 0, x0 = xs[0], y0 = ys[0], h0 = hg(x0, y0);
    for (let k = 0; k < xs.length - 1; k++) {
      for (let s = 1; s <= SUB; s++) {
        const t = s / SUB;
        const x = xs[k] + (xs[k + 1] - xs[k]) * t, y = ys[k] + (ys[k + 1] - ys[k]) * t, h = hg(x, y);
        L += Math.hypot(x - x0, h - h0, y - y0);
        x0 = x; y0 = y; h0 = h;
      }
    }
    return L;
  }
  const sx = new Float64Array(K), sy = new Float64Array(K);
  function measure() {
    for (let k = 0; k < K; k++) {
      const t = k / (K - 1);
      sx[k] = A.x + (B.x - A.x) * t; sy[k] = A.y + (B.y - A.y) * t;
    }
    const Ls = lengthOf(sx, sy), Lg = lengthOf(px, py);
    out.straight.textContent = Ls.toFixed(3);
    out.geo.textContent = Lg.toFixed(3);
    out.ratio.textContent = (Ls / Lg).toFixed(3);
  }

  // geometry of the curves
  const tubeMat = new THREE.MeshBasicMaterial({ color: 0xe8b265 });
  const tube = new THREE.Mesh(new THREE.BufferGeometry(), tubeMat);
  scene.add(tube);
  const FINE = 3;
  function rebuildTube() {
    const pts = [];
    for (let k = 0; k < K - 1; k++) {
      for (let s = 0; s < FINE; s++) {
        const t = s / FINE;
        const x = px[k] + (px[k + 1] - px[k]) * t, y = py[k] + (py[k + 1] - py[k]) * t;
        pts.push(new THREE.Vector3(x, hg(x, y) + 0.02, y));
      }
    }
    pts.push(new THREE.Vector3(px[K - 1], hg(px[K - 1], py[K - 1]) + 0.02, py[K - 1]));
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 200, 0.013, 8, false);
    tube.geometry.dispose();
    tube.geometry = geo;
  }

  const SN = 160;
  const straightGeo = new THREE.BufferGeometry();
  straightGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SN * 3), 3));
  const straight = new THREE.Line(straightGeo, new THREE.LineDashedMaterial({
    color: 0xc4d2e8, dashSize: 0.035, gapSize: 0.028, transparent: true, opacity: 0.9,
  }));
  scene.add(straight);
  function rebuildStraight() {
    const arr = straightGeo.attributes.position.array;
    for (let i = 0; i < SN; i++) {
      const t = i / (SN - 1);
      const x = A.x + (B.x - A.x) * t, y = A.y + (B.y - A.y) * t;
      arr[i * 3] = x; arr[i * 3 + 1] = hg(x, y) + 0.012; arr[i * 3 + 2] = y;
    }
    straightGeo.attributes.position.needsUpdate = true;
    straightGeo.computeBoundingSphere();
    straight.computeLineDistances();
  }

  // handles
  const ballGeo = new THREE.SphereGeometry(0.046, 28, 18);
  const hitGeo = new THREE.SphereGeometry(0.12, 10, 8);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  function makeHandle(color, which) {
    const m = new THREE.Mesh(ballGeo, new THREE.MeshBasicMaterial({ color }));
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.userData.which = which;
    m.add(hit);
    scene.add(m);
    return { mesh: m, hit };
  }
  const hA = makeHandle(0x9bb8e2, 'A');
  const hB = makeHandle(0xf1cd93, 'B');
  function placeHandles() {
    hA.mesh.position.set(A.x, hg(A.x, A.y) + 0.046, A.y);
    hB.mesh.position.set(B.x, hg(B.x, B.y) + 0.046, B.y);
  }

  // interaction --------------------------------------------------------------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function aim(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }
  function pickHandle(e) {
    aim(e);
    const hit = ray.intersectObjects([hA.hit, hB.hit], false)[0];
    return hit ? hit.object.userData.which : null;
  }
  // march the ray against the height field, then bisect the crossing
  function surfacePoint(e) {
    aim(e);
    const o = ray.ray.origin, d = ray.ray.direction;
    const above = t => (o.y + d.y * t) - hg(o.x + d.x * t, o.z + d.z * t);
    let t0 = 0, f0 = above(0);
    for (let t = 0.02; t < 9; t += 0.02) {
      const f = above(t);
      if (f0 > 0 && f <= 0) {
        let lo = t0, hi = t;
        for (let i = 0; i < 24; i++) { const m = 0.5 * (lo + hi); if (above(m) > 0) lo = m; else hi = m; }
        const x = o.x + d.x * hi, z = o.z + d.z * hi;
        if (Math.abs(x) <= 1 && Math.abs(z) <= 1) return { x: clampL(x), y: clampL(z) };
      }
      t0 = t; f0 = f;
    }
    if (Math.abs(d.y) > 1e-6) {        // fall back to the plane h = 0
      const t = -o.y / d.y;
      if (t > 0) return { x: clampL(o.x + d.x * t), y: clampL(o.z + d.z * t) };
    }
    return null;
  }

  let dirty = true, settled = false, dragging = null, tap = null, morph = null, visible = false;
  function wake() { settled = false; dirty = true; }
  function moveEnd(which, x, y) {
    const P = which === 'A' ? A : B;
    const dx = x - P.x, dy = y - P.y;
    // carry the interior with the endpoint, so the previous geodesic is a warm start
    for (let k = 1; k < K - 1; k++) {
      const w = which === 'A' ? 1 - k / (K - 1) : k / (K - 1);
      px[k] = clampL(px[k] + w * dx); py[k] = clampL(py[k] + w * dy);
    }
    P.x = x; P.y = y;
    const e = which === 'A' ? 0 : K - 1;
    px[e] = x; py[e] = y;
    rebuildStraight();
    wake();
  }
  function stopAuto() { controls.autoRotate = false; }

  stage.addEventListener('pointerdown', e => {
    stopAuto();
    if (e.pointerType === 'mouse') {
      const which = pickHandle(e);
      if (which) {
        dragging = which;
        controls.enabled = false;
        canvas.setPointerCapture(e.pointerId);
        canvas.classList.add('dragging');
        e.preventDefault();
      } else controls.enabled = true;
    } else {
      // touch and pen: the page keeps scrolling; a tap moves the nearer endpoint
      controls.enabled = false;
      tap = { x: e.clientX, y: e.clientY, t: performance.now() };
    }
  }, { capture: true });

  canvas.addEventListener('pointermove', e => {
    if (dragging) {
      const p = surfacePoint(e);
      if (p) moveEnd(dragging, p.x, p.y);
    } else if (e.pointerType === 'mouse' && !e.buttons) {
      canvas.classList.toggle('over-handle', !!pickHandle(e));
    }
  });
  function release(e) {
    if (dragging) {
      dragging = null;
      controls.enabled = true;
      canvas.classList.remove('dragging');
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    }
    if (tap && e.type === 'pointerup') {
      const moved = Math.hypot(e.clientX - tap.x, e.clientY - tap.y);
      if (moved < 10 && performance.now() - tap.t < 600) {
        const p = surfacePoint(e);
        if (p) {
          const dA = Math.hypot(p.x - A.x, p.y - A.y), dB = Math.hypot(p.x - B.x, p.y - B.y);
          moveEnd(dA < dB ? 'A' : 'B', p.x, p.y);
        }
      }
    }
    tap = null;
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  document.getElementById('geo-toggle')?.addEventListener('click', e => {
    straight.visible = !straight.visible;
    e.currentTarget.setAttribute('aria-pressed', String(straight.visible));
  });

  function randomBumps() {
    const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
    const sign = Math.random() < 0.7 ? 1 : -1;
    const list = [{ x: mx + (Math.random() - 0.5) * 0.24, y: my + (Math.random() - 0.5) * 0.24, a: sign * (0.55 + 0.25 * Math.random()), s: 0.2 + 0.08 * Math.random() }];
    const extra = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < extra; i++) {
      list.push({ x: (Math.random() * 2 - 1) * 0.85, y: (Math.random() * 2 - 1) * 0.85, a: (Math.random() * 2 - 1) * 0.32, s: 0.16 + 0.18 * Math.random() });
    }
    return pad(list);
  }
  document.getElementById('geo-reshape')?.addEventListener('click', () => {
    morph = { from: bumps.map(b => ({ ...b })), to: randomBumps(), t: 0 };
    stopAuto();
    wake();
  });

  // sizing and visibility ------------------------------------------------------
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage);
  resize();
  new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
  }, { rootMargin: '120px 0px' }).observe(stage);

  const vec = new THREE.Vector3();
  function label(el, mesh) {
    vec.copy(mesh.position);
    vec.y += 0.06;
    vec.project(camera);
    const x = (vec.x + 1) / 2 * stage.clientWidth, y = (1 - vec.y) / 2 * stage.clientHeight;
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -150%)`;
  }

  updateSurface();
  rebuildStraight();
  placeHandles();
  rebuildTube();
  measure();

  const clock = new THREE.Clock();
  let shown = 0;
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!visible) return;
    shown += dt;

    if (morph) {
      morph.t = Math.min(1, morph.t + dt / (reduceMotion ? 0.3 : 1.1));
      const s = morph.t * morph.t * (3 - 2 * morph.t);
      bumps = morph.from.map((b, i) => {
        const c = morph.to[i];
        return { x: b.x + (c.x - b.x) * s, y: b.y + (c.y - b.y) * s, a: b.a + (c.a - b.a) * s, s: b.s + (c.s - b.s) * s };
      });
      updateSurface();
      rebuildStraight();
      if (morph.t === 1) { morph = null; nudge(0.01); }
      wake();
    }

    // hold the straight segment for a moment on first view, then let it relax
    if (!settled && shown > 0.6) {
      const moved = relax(dragging ? 40 : reduceMotion ? 400 : 8);
      if (moved < 1e-6 && !morph) settled = true;
      dirty = true;
    }
    if (dirty) {
      placeHandles();
      rebuildTube();
      measure();
      dirty = false;
    }

    controls.update();
    renderer.render(scene, camera);
    label(labA, hA.mesh);
    label(labB, hB.mesh);
  }
  frame();
}

init();
