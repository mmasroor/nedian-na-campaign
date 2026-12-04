# NEDIAN-NA Campaign – Muhammad Masroor

Campaign flyer page for Chairman, NEDIAN-NA (2027–2028), served with GitHub Pages.

- `index.html` – page
- `flyer.png` – full-quality flyer (download)
- `flyer.jpg` – web-optimized flyer
- `og-image.jpg` – link-preview image

To update the flyer: replace `flyer.png` / `flyer.jpg` and commit.

## Analytics (self-hosted, no third-party trackers)
- `track.js` – invisible tracker on `index.html`: page views, clicks on any `data-track="..."` element, time on page.
- `worker/` – Cloudflare Worker + D1 database that stores events (location from Cloudflare's edge, no IPs stored) and serves `/stats`.
- `stats.html` – private dashboard (password = `STATS_KEY`), not linked from the site, `noindex`.
- `config.js` – Worker address, written automatically by `.github/workflows/deploy-stats.yml`.

Hosting: Cloudflare Worker `masroor-stats` (https://masroor-stats.mmasroor.workers.dev) with D1 database `masroor_stats`, bound as `DB`.
Stats password: Worker secret `STATS_KEY` (Worker > Settings > Variables and secrets).
To update the Worker: paste `worker/src/index.js` into the Cloudflare editor and deploy.
Track a new button: add `data-track="click-something"` to it.
Track where a shared link came from: add `?utm_source=whatsapp&utm_campaign=chairman-2027`.
