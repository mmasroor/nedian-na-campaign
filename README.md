# NEDIAN-NA Campaign – Muhammad Masroor

Campaign flyer page for Chairman, NEDIAN-NA (2027–2028), served with GitHub Pages.

- `index.html` – page
- `flyer.png` – full-quality flyer (download)
- `flyer.jpg` – web-optimized flyer
- `og-image.jpg` – link-preview image

To update the flyer: replace `flyer.png` / `flyer.jpg` and commit.

## Analytics
- `index.html` loads GoatCounter (invisible) and tags the Call / Email / Download buttons and flyer image as click events.
- `stats.html` (not linked from the main page, `noindex`) shows visits, clicks, click-through rate, daily chart, country and region, referrers, UTM campaigns, devices, browsers, OS and languages.
- It asks for a GoatCounter API key, which is kept only in the viewer's browser and never committed to this repo.
- Site code is set in two places: `data-goatcounter` in `index.html` and `GC_CODE` in `stats.html` (currently `masroor`).
