# eszaher.github.io

Personal page of Eslam Zaher, served by GitHub Pages from `main`.

The page is static HTML with three ES modules and no build step.

| File | Role |
| --- | --- |
| `index.html` | content |
| `assets/css/site.css` | typography and layout |
| `assets/js/manifold.js` | the background: one particle manifold that morphs between a Klein bottle, a torus, a sphere, a Swiss roll, a knotted torus, an Enneper surface and the Earth as the reader scrolls |
| `assets/js/geodesic.js` | the interactive geodesic under a pullback metric |
| `assets/js/site.js` | section tracking, the atlas, BibTeX, the readers list |

three.js r160 is loaded from jsDelivr through the import map in `index.html`.

## Map of readers

Visits are counted by [GoatCounter](https://www.goatcounter.com/), which sets no cookies. Once a day, `.github/workflows/visitors.yml` runs `scripts/fetch_visitors.py`. The script reads the totals per country from the GoatCounter API, joins them with `data/country_centroids.json` and commits `data/visitors.json`. The page draws one great-circle arc per country from that file. The API token stays in the repository secrets and never reaches the browser.

Setup, once:

1. Create a GoatCounter site with the code `eszaher`, or change the `data-goatcounter` URL at the end of `index.html` to your code.
2. In GoatCounter, open *Settings → API* and create a token with permission to read statistics.
3. In this repository, open *Settings → Secrets and variables → Actions*. Add the secret `GOATCOUNTER_TOKEN` (the token) and the variable `GOATCOUNTER_CODE` (for example `eszaher`).
4. Run the workflow once by hand from the *Actions* tab. After that it runs daily.

GitHub pauses scheduled workflows in a repository with no activity for 60 days. A manual run from the *Actions* tab restarts it.

`data/country_centroids.json` and `assets/img/land_mask.png` were derived from Natural Earth (public domain).

## Local preview

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000. GoatCounter ignores visits from localhost.
