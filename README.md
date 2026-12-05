# Grid Quest

**Repository:** https://github.com/bannuskaa/grid-quest

**Live demo:** https://bannuskaa.github.io/grid-quest/

A browser game that teaches search and reinforcement learning (AI in Practice, BME MSc 2026, homework #36).
Each level is a grid world: first you solve it by hand, then you watch an algorithm solve it, then you tune
the algorithm's parameters to pass a challenge that unlocks the next level.

- 8 levels: search (BFS, DFS, Dijkstra, A\*), planning (value iteration) and learning (Q-learning)
- Runs entirely in the browser, on desktop and phone, with no backend and no install
- **Teachers' guide:** [teachers.html](https://bannuskaa.github.io/grid-quest/teachers.html), which maps each level to a learning outcome

## How to play

1. **Pick a level** on the level select screen. Later levels unlock as you pass challenges.
2. **Play:** move with the arrow keys / WASD, or swipe on a phone, and reach the goal. The result card compares your steps with the optimal path or, on levels 6–8, your total reward with the best achievable reward.
3. **Watch:** choose an algorithm and press **Run**. Explored cells, the frontier and the final path are drawn step by step. Use **Step** to go one move at a time and the speed buttons (1× / 10× / 50×) to go faster. The stats panel shows nodes expanded, path length and cost.
4. **Tune:** change the parameters (heuristic weight w, γ, α, ε, slip, episodes) and re-run. Each run is added to the runs table so you can compare. Pass the level's challenge to unlock the next one.

## The algorithms

Every algorithm is implemented from scratch in `src/algos/` (no libraries) and runs on the
same grid environment (`src/env/GridEnv.ts`) that the player uses. The code was generated with Claude Code;
I reviewed each algorithm against its textbook version.

### Search (finding a path)

- **BFS** – Explores the grid ring by ring from the start, using a queue. The first time it reaches the goal it has the path with the fewest steps. It ignores cell costs, so on mud it can choose an expensive route.
- **DFS** – Goes as deep as it can in one direction, then backtracks, using a stack. It finds *a* path quickly, but usually not the shortest one.
- **Dijkstra** – Always expands the cell with the lowest cost so far (g), using a priority queue. It takes costs like mud into account and always finds the cheapest path, but it searches in every direction.
- **A\*** – Dijkstra plus a guess of the remaining distance (h = Manhattan distance). Cells are ranked by f = g + w·h. With w = 1 the guess never overestimates, so A\* still finds the cheapest path while expanding far fewer cells. With w > 1 (weighted A\*) it is faster, but the path can be up to w times longer than optimal.

### Planning and learning (deciding how to act)

- **Value iteration** – Knows the rules of the world, including the chance of slipping on ice. It repeatedly updates the value of every cell, V(s) = max over actions of the expected (reward + γ·V(next cell)), until the largest change is below 0.0001. The arrows show the best action in each cell.
- **Q-learning** – Does not know the rules and learns by trial and error. After each move it updates Q(s,a) ← Q(s,a) + α·(reward + γ·max Q(next cell) − Q(s,a)). With probability ε it moves randomly to explore. The reward chart shows how the return per episode improves during training. Runs are seeded, so the same settings give the same result.

### Parameters you can tune

| Parameter | Used by | Effect |
| --- | --- | --- |
| w (heuristic weight) | A\* | Higher = fewer cells expanded, but paths may get longer |
| γ (discount) | Value iteration, Q-learning | How much future rewards count; low γ is short-sighted |
| α (learning rate) | Q-learning | How big each update is; too high is noisy, too low is slow |
| ε (exploration) | Q-learning | How often to act randomly; ε = 0 can get stuck on a nearby small reward |
| slip | Value iteration | Chance of sliding sideways; the policy moves away from holes as it grows |

## Run locally

```sh
npm install
npm run dev       # http://localhost:5173/grid-quest/
npm test          # Vitest: levels, GridEnv, search, RL, challenges, CSV log
npm run lint
npm run build     # type-check + production build into dist/
```

## Project layout

- `src/env/` — level loader and validation, `GridEnv` (slip, costs, seeded mulberry32 RNG)
- `src/algos/` — the algorithms, written as generators that yield one step at a time; `worker.ts` runs long Q-learning off the main thread
- `src/runner.ts` — Play / Pause / Step / speed over any generator
- `src/render/` — canvas grid and overlays (frontier, heatmaps, policy arrows, Q triangles)
- `src/ui/` — Play / Watch / Tune screen, sliders, runs table, reward chart, Arcade HUD theme
- `src/challenges.ts` — the per-level Tune challenge checks (covered by `tests/challenges.test.ts`)
- `public/levels/*.json` — the 8 levels; `public/teachers.html` — the teachers' guide

## Deploy

`.github/workflows/deploy.yml` lints, tests, builds and publishes to GitHub Pages on every push to `main`.
The Vite `base` is taken from the repository name, so the site works under any repo name. In the repository
settings, set **Pages → Source** to **GitHub Actions**.

## Experiences and lessons learned

### Tools used

- **Claude (chat)** — writing the implementation plan (build steps, level design, architecture), designing the UI (three visual directions; I picked the "Arcade HUD" one), writing a UI spec for the coding agent, and reviewing the algorithm code.
- **Claude Code** — implementing the whole game from the plan and the UI spec: algorithms, environment, rendering, UI, tests and the deploy workflow.

### Workflow

1. Planned the app in chat first: 14 build steps, each with a "done when" check, so the agent could work step by step.
2. Made UI mockups, picked one, and turned it into a written spec (colours, fonts, layout) for Claude Code.
3. Gave Claude Code the plan and the spec, and let it build and test step by step.
4. Reviewed the algorithms (BFS, DFS, Dijkstra, A\*, value iteration, Q-learning) against their textbook versions.
5. Pushed to GitHub and deployed with GitHub Pages.

### Key prompts

- Browser game that teaches search and RL. Build a levelled puzzle game in which the player first solves grid worlds by hand, then watches BFS, A\*, value iteration and Q-learning solve them, then tunes their parameters. Include a teacher's guide that maps each level to a learning outcome. Write a detailed implementation plan.
- Read the implementation plan and build the game step by step. Each step must pass its 'done when' check and its tests before you move on.
- Read `docs/UI_SPEC.md` and use it as the visual design. `docs/Arcade-reference.dc.html` is the approved mockup of the Watch screen. Match its look, but build it with the plan's architecture: canvas grid, TypeScript, no framework.
- Write the teachers' guide: for every level, the learning outcome, one discussion question and the expected answer.

### What had to be fixed 

- **Wrong comparison on the reward levels:** while testing, I noticed that the result card compared my steps with Dijkstra's shortest path on every level, including levels 6–8, where the goal is reward, not distance. On level 8 that hid the whole point of the level: taking the nearby small reward looked just as good as reaching the far treasure. I had Claude Code change the card on those levels to compare my total reward with the best achievable reward.

### Lessons learned


- Planning first paid off: a detailed plan with clear checks let the coding agent work through the project with little back-and-forth. This made my job much easier because most problems were caught by its tests before I started playing.
- I generated multiple mockups for how the app should look like and chose the one I prefered, downloaded it as a written UI spec to give to Claude Code. A written UI spec worked better than describing the look in a chat message; the agent matched the mockup closely.
- Claude chose Typescript as the ideal programming language which after some consideration made a lot of sense because the game has to run in the browser as a static site, so it had to be JavaScript, and TypeScript adds type checking that catches algorithm bugs.
- I haven't worked with TypeScript before but it is very intuitive, so I could still check the algorithms by comparing them with their textbook versions and by watching them run step by step.
- AI-generated code still needs checking: tests and playing every level were how I found problems.
