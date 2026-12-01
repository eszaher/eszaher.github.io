# eszaher.github.io

Personal page of Eslam Zaher, served by GitHub Pages from `main`.

The page is static HTML with two ES modules and no build step.

| File | Role |
| --- | --- |
| `index.html` | content |
| `assets/css/site.css` | typography and layout |
| `assets/js/manifold.js` | the background: a surface that morphs, as the reader scrolls, between a Klein bottle, Boy's surface, a Hopf torus, a trefoil tube, a section of the quintic Calabi-Yau threefold, a torus and an Enneper surface. It is drawn as a triangle mesh in wire, after the wireframe style of Manifold Studio, and each wire takes its colour from a bronze colour map of the Gaussian curvature of the surface, from deep bronze to pale gold. The vertex shader computes the curvature by central differences, and the map is spread over each surface by the 10th, 50th and 90th percentiles of its curvature. The wires behind the surface are drawn faintly. With `?dots` at the end of the page URL the surface is drawn instead as a lattice of metal beads tinted by viewing angle. The surface can be dragged to rotate, and a click on it moves to the next surface |
| `assets/js/site.js` | section tracking, BibTeX, reveal on scroll |
| `files/Resume_EslamZaher.pdf` | the CV linked from the page |

three.js r160 is loaded from jsDelivr through the import map in `index.html`.

The stylesheet and both scripts are linked with a version tag (`?v=...`) because GitHub Pages lets browsers reuse files for ten minutes. Change the tag in `index.html` whenever a CSS or JS file changes, so a reload fetches the new file.

## Visits

Visits are counted by [GoatCounter](https://www.goatcounter.com/), which sets no cookies. The counts, including the country of each visit, are shown on the GoatCounter dashboard and are not published on the page. Until a GoatCounter site with the code `eszaher` exists, the counter request fails harmlessly. To use another code, change the `data-goatcounter` URL at the end of `index.html`.

## Local preview

```sh
python3 -m http.server 8766
```

Then open http://localhost:8766. GoatCounter ignores visits from localhost.
