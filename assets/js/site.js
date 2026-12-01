// Page behaviour: active section, BibTeX, reveal on scroll.
const body = document.body;
const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));

// top bar and the active section --------------------------------------------------
const topbar = document.querySelector('.topbar');
const charts = [...document.querySelectorAll('.chart[data-manifold]')];
const tocLinks = new Map([...document.querySelectorAll('.toc a[href^="#"]')].map(a => [a.getAttribute('href').slice(1), a]));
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
  const hero = active.classList.contains('hero');
  body.classList.toggle('in-hero', hero);
  body.classList.toggle('hud-off', body.classList.contains('no-webgl'));
  for (const [id, a] of tocLinks) a.classList.toggle('active', id === active.id);
  emit('chart', { manifold: active.dataset.manifold, hero, dim: +active.dataset.dim || 1 });
}
let ticking = false;
addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => { ticking = false; onScroll(); });
}, { passive: true });
addEventListener('resize', onScroll);
onScroll();

// no text selection while the surface is being turned
addEventListener('selectstart', e => { if (body.classList.contains('grabbing')) e.preventDefault(); });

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
const revealables = document.querySelectorAll('.chart:not(.hero) .chart-label, .about-grid, .sub, .pubs > li, .cols > div');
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
