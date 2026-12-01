// Page behaviour: active chart, atlas overlaps, BibTeX, reveal, readers.
const body = document.body;
const SUB = '₀₁₂₃₄₅₆₇₈₉';
const sub = n => String(n).split('').map(d => SUB[+d]).join('');
const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));

// top bar and the active chart ---------------------------------------------------
const topbar = document.querySelector('.topbar');
const charts = [...document.querySelectorAll('.chart[data-manifold]')];
const tocLinks = new Map([...document.querySelectorAll('.toc a')].map(a => [a.getAttribute('href').slice(1), a]));
let current = null;

function onScroll() {
  topbar.classList.toggle('scrolled', scrollY > 24);
  const probe = innerHeight * 0.45;
  let active = charts[0];
  for (const c of charts) {
    const r = c.getBoundingClientRect();
    if (r.top <= probe) active = c;
  }
  if (active === current) return;
  current = active;
  const manifold = active.dataset.manifold;
  const hero = active.classList.contains('hero');
  body.classList.toggle('in-hero', hero);
  body.classList.toggle('hud-off', manifold === 'none' || body.classList.contains('no-webgl'));
  for (const [id, a] of tocLinks) a.classList.toggle('active', id === active.id);
  emit('chart', { manifold, hero, dim: +active.dataset.dim || 1 });
}
let ticking = false;
addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => { ticking = false; onScroll(); });
}, { passive: true });
addEventListener('resize', onScroll);
onScroll();

// the atlas: hovering a chart shows its overlaps -------------------------------------
const atlas = document.getElementById('atlas');
const transition = document.getElementById('transition');
if (atlas) {
  const items = [...atlas.querySelectorAll('li')];
  const show = li => {
    const i = +li.dataset.i;
    const js = li.dataset.overlaps.split(' ').map(Number);
    atlas.classList.add('focus');
    for (const other of items) {
      const j = +other.dataset.i;
      other.classList.toggle('on', j === i);
      other.classList.toggle('overlap', js.includes(j));
    }
    const pairs = js.map(j => `U${sub(i)} ∩ U${sub(j)}`).join(', ');
    transition.textContent = `${pairs} are nonempty, and on each the transition map φⱼ ∘ φ${sub(i)}⁻¹ is smooth.`;
  };
  const clear = () => {
    atlas.classList.remove('focus');
    items.forEach(li => li.classList.remove('on', 'overlap'));
    transition.textContent = ' ';
  };
  for (const li of items) {
    li.tabIndex = 0;
    li.addEventListener('mouseenter', () => show(li));
    li.addEventListener('focus', () => show(li));
    li.addEventListener('click', () => (li.classList.contains('on') ? clear() : show(li)));
  }
  atlas.addEventListener('mouseleave', clear);
  atlas.addEventListener('focusout', e => { if (!atlas.contains(e.relatedTarget)) clear(); });
}

// BibTeX ---------------------------------------------------------------------------
const AUTHORS = 'Zaher, Eslam and Trzaskowski, Maciej and Nguyen, Quan and Roosta, Fred';
const BIB = {
  wall: `@inproceedings{zaher2026geometric,
  title     = {The Geometric Wall: Manifold Structure Predicts Layerwise Sparse Autoencoder Scaling Laws},
  author    = {${AUTHORS}},
  booktitle = {Advances in Neural Information Processing Systems},
  year      = {2026},
  eprint    = {2605.09887},
  archivePrefix = {arXiv}
}`,
  pcg: `@inproceedings{zaher2026counterfactual,
  title     = {Counterfactual Explanations on Robust Perceptual Geodesics},
  author    = {${AUTHORS}},
  booktitle = {International Conference on Learning Representations},
  year      = {2026},
  eprint    = {2601.18678},
  archivePrefix = {arXiv}
}`,
  mig: `@inproceedings{zaher2024manifold,
  title     = {Manifold Integrated Gradients: Riemannian Geometry for Feature Attribution},
  author    = {${AUTHORS}},
  booktitle = {Proceedings of the 41st International Conference on Machine Learning},
  series    = {Proceedings of Machine Learning Research},
  volume    = {235},
  year      = {2024}
}`,
};
const dialog = document.getElementById('bib-dialog');
const bibText = document.getElementById('bib-text');
const bibCopy = document.getElementById('bib-copy');
document.querySelectorAll('.bib[data-bib]').forEach(btn => btn.addEventListener('click', () => {
  bibText.textContent = BIB[btn.dataset.bib] || '';
  bibCopy.textContent = 'Copy';
  if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
}));
bibCopy?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(bibText.textContent);
    bibCopy.textContent = 'Copied';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(bibText);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    bibCopy.textContent = 'Selected';
  }
});
dialog?.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });

// reveal on scroll -------------------------------------------------------------------
const revealables = document.querySelectorAll(
  '.chart:not(.hero) .chart-label, .about-grid, .sub, .sub-note, .atlas, .pubs > li, .geo-grid, .worldline > li, .cols > div, .readers-grid, .contact'
);
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in');
      io.unobserve(e.target);
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  revealables.forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight && r.bottom > 0) return;   // already on screen: leave it be
    el.classList.add('reveal');
    io.observe(el);
  });
}

// readers ---------------------------------------------------------------------------
const summary = document.getElementById('readers-summary');
const list = document.getElementById('countries');
const fmt = new Intl.NumberFormat('en-AU');

fetch('data/visitors.json', { cache: 'no-cache' })
  .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
  .then(data => {
    const countries = (data.countries || [])
      .filter(c => c.count > 0 && Number.isFinite(c.lat) && Number.isFinite(c.lon))
      .sort((a, b) => b.count - a.count);
    if (!countries.length) {
      summary.textContent = 'No readers have been recorded yet. The map is updated once a day.';
      return;
    }
    const total = data.total || countries.reduce((s, c) => s + c.count, 0);
    const when = data.updated
      ? new Date(data.updated).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
      : null;
    summary.textContent = `${fmt.format(total)} visits from ${countries.length} ${countries.length === 1 ? 'country' : 'countries'}`
      + (when ? ` · updated ${when}` : '');
    for (const c of countries.slice(0, 12)) {
      const li = document.createElement('li');
      const name = document.createElement('span');
      const n = document.createElement('span');
      name.textContent = c.name;
      n.textContent = fmt.format(c.count);
      li.append(name, n);
      list.append(li);
    }
    emit('visitors', { countries });
  })
  .catch(() => { summary.textContent = 'The map of readers could not be loaded.'; });
