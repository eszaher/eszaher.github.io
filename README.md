# eszaher.github.io

Personal page of Eslam Zaher, served by GitHub Pages from `main`.

The page is static HTML with two ES modules and no build step.

| File | Role |
| --- | --- |
| `index.html` | content |
| `assets/css/site.css` | typography and layout |
| `assets/js/manifold.js` | the background: a regular lattice of dots on a surface that morphs between a Klein bottle, a Swiss roll and an Enneper surface as the reader scrolls. Each dot is shaded as a small metal bead that reflects a studio fixed to the camera, and its bronze tint follows the angle between the surface normal and the line of sight, deep bronze where the surface faces the viewer and pale gold at the silhouette. With `?wire` at the end of the page URL the surface is drawn instead as bronze wires along its coordinate lines, with the wires behind it drawn faintly. The surface can be dragged to rotate, and a click on it moves to the next surface |
| `assets/js/site.js` | section tracking, BibTeX, reveal on scroll |
| `files/Resume_EslamZaher.pdf` | the CV linked from the page |

three.js r160 is loaded from jsDelivr through the import map in `index.html`.

The stylesheet and both scripts are linked with a version tag (`?v=...`) because GitHub Pages lets browsers reuse files for ten minutes. Change the tag in `index.html` whenever a CSS or JS file changes, so a reload fetches the new file.

## Visits

Visits are counted by [GoatCounter](https://www.goatcounter.com/), which sets no cookies. The counts, including the country of each visit, are shown on the GoatCounter dashboard and are not published on the page. Until a GoatCounter site with the code `eszaher` exists, the counter request fails harmlessly. To use another code, change the `data-goatcounter` URL at the end of `index.html`.

## Local preview

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000. GoatCounter ignores visits from localhost.
