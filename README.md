# Personal website

Static site: Vite + Three.js, no backend.

- `npm run dev` runs it locally; `npm run build` writes `dist/`.
- `graph.json` is the whole knowledge graph: points, text and links. Work holds only positions, Education only degrees; `links` joins them to projects.
- All other text is in `index.html`.
- `src/ask.js` answers visitors' questions from `graph.json`, in the browser, without a language model. The suggested questions have written answers in `graph.json`, under `answers`.
- `src/shapes.js` holds the particle shapes; `src/scene.js` draws them; `src/main.js` handles scrolling and clicks.

## Deploy free on GitHub Pages

Push to `main` in a public GitHub repository, then set Settings > Pages > Source to "GitHub Actions".
`.github/workflows/deploy.yml` builds and publishes on every push.

## Photos

`public/negin.jpg` is the portrait beside the name: a square, shown as a circle.

`public/sourdough.jpg` appears in the graph under Interests. Add `public/travel.jpg` and it appears there too.

## Link preview

`public/social.png` (1200 by 630) is the picture LinkedIn and others show with a link to the site.

## Colors

Each section in `graph.json` has a `color`. Its points, labels, table and text all follow it. Green and yellow are kept for the guardrails step, and `--accent` in `src/style.css` marks what can be clicked.
