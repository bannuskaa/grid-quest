# Grid Quest

A static Vite + TypeScript browser game: 8 grid-world levels. Play each one by hand, watch BFS, DFS,
Dijkstra, A\*, value iteration or Q-learning solve it, then tune their parameters to pass a challenge
that unlocks the next level.

## Run

```sh
npm install
npm run dev       # http://localhost:5173/grid-quest/
npm test          # Vitest: levels, GridEnv, search, RL, challenges, CSV log
npm run lint
npm run build     # type-check + production build into dist/
```

## Layout

- `src/env/` — level loader and validation, `GridEnv` (slip, costs, seeded mulberry32 RNG)
- `src/algos/` — hand-written generators that yield one step at a time; `worker.ts` runs long Q-learning off the main thread
- `src/runner.ts` — Play / Pause / Step / speed over any generator
- `src/render/` — canvas grid and overlays (frontier, heatmaps, policy arrows, Q triangles)
- `src/ui/` — Play / Watch / Tune screen, sliders, runs table, reward chart, Arcade HUD theme tokens
- `src/challenges.ts` — the per-level Tune challenge checks (covered by `tests/challenges.test.ts`)
- `public/levels/*.json` — the 8 levels; `public/teachers.html` — the teachers' guide

## Deploy

`.github/workflows/deploy.yml` lints, tests, builds and publishes to GitHub Pages on every push to
`main`. The Vite `base` is taken from the repository name, so the site works under any repo name.
In the repository settings, set **Pages → Source** to **GitHub Actions**.
