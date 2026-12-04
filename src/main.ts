import './style.css';
import { loadAllLevels, type Level } from './env/levels';
import { isUnlocked, levelProgress, loadProgress, resetProgress } from './storage';
import { clear, h } from './ui/dom';
import { LevelScreen, type Mode } from './ui/modes';

const CHAPTERS = [
  { title: 'Finding a way', ids: [1, 2], blurb: 'Breadth-first and depth-first search.' },
  { title: 'Paying the cost', ids: [3, 4], blurb: 'Dijkstra and A*.' },
  { title: 'Planning under pressure', ids: [5, 6], blurb: 'Greedy heuristics and slippery ice.' },
  { title: 'Learning by doing', ids: [7, 8], blurb: 'Q-learning by trial and error.' },
];

const IDEAS: Record<number, string> = {
  1: 'BFS explores in rings',
  2: 'BFS is optimal, DFS is not',
  3: 'Fewest steps ≠ cheapest',
  4: 'A good heuristic saves work',
  5: 'Greed can cost optimality',
  6: 'Uncertainty favours safety',
  7: 'ε controls exploration',
  8: 'Explore to find the best',
};

const app = document.getElementById('app')!;
let levels: Level[] = [];
let screen: LevelScreen | null = null;

function show(el: HTMLElement): void {
  screen?.destroy();
  screen = null;
  clear(app);
  app.append(el);
  window.scrollTo(0, 0);
}

function nextLevel(): number {
  for (const l of levels) if (isUnlocked(l.id) && !levelProgress(l.id).challenge) return l.id;
  return levels.length;
}

function titleScreen(): HTMLElement {
  const base = import.meta.env.BASE_URL;
  return h(
    'div',
    { class: 'screen title-screen' },
    h('h1', { class: 'px logo-big' }, 'GRID QUEST'),
    h(
      'p',
      { class: 'tagline' },
      'Eight grid worlds. Solve each one yourself, then watch BFS, DFS, Dijkstra, A*, value iteration and Q-learning solve it, then tune them until they beat you.',
    ),
    h(
      'div',
      { class: 'title-actions' },
      h('a', { class: 'btn go big', href: `#/level/${nextLevel()}` }, '▶ Start'),
      h('a', { class: 'btn big', href: '#/levels' }, 'Level select'),
    ),
    h(
      'a',
      { class: 'teachers', href: `${base}teachers.html` },
      'For teachers: what each level teaches',
    ),
  );
}

function levelSelect(): HTMLElement {
  const grid = h('div', { class: 'chapters' });
  CHAPTERS.forEach((ch, i) => {
    const cards = h('div', { class: 'cards' });
    for (const id of ch.ids) {
      const l = levels.find((x) => x.id === id);
      if (!l) continue;
      const p = levelProgress(id);
      const open = isUnlocked(id);
      const status = p.challenge ? 'CLEARED' : open ? 'OPEN' : 'LOCKED';
      const body = [
        h('span', { class: 'px card-num' }, `LV ${id}`),
        h('span', { class: 'card-name' }, l.name),
        h('span', { class: 'muted small' }, IDEAS[id]),
        h(
          'span',
          { class: 'card-meta' },
          h('span', { class: `px badge ${status.toLowerCase()}` }, status),
          h(
            'span',
            { class: 'muted small' },
            p.bestSteps !== null
              ? `Best ${p.bestSteps} steps`
              : open
                ? 'Not played'
                : 'Clear the previous level',
          ),
        ),
      ];
      cards.append(
        open
          ? h(
              'a',
              { class: `level-card${p.challenge ? ' cleared' : ''}`, href: `#/level/${id}` },
              ...body,
            )
          : h('div', { class: 'level-card locked', 'aria-disabled': 'true' }, ...body),
      );
    }
    grid.append(
      h(
        'section',
        { class: 'chapter' },
        h('h2', { class: 'px chapter-title' }, `CHAPTER ${i + 1}`),
        h(
          'p',
          { class: 'chapter-name' },
          ch.title,
          h('span', { class: 'muted' }, ` · ${ch.blurb}`),
        ),
        cards,
      ),
    );
  });
  return h(
    'div',
    { class: 'screen select-screen' },
    h(
      'header',
      { class: 'top' },
      h(
        'div',
        { class: 'brand' },
        h('a', { class: 'px logo', href: '#/' }, 'GRID QUEST'),
        h('span', { class: 'px lv' }, 'LEVEL SELECT'),
      ),
    ),
    grid,
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        {
          class: 'btn',
          type: 'button',
          onclick: () => {
            if (confirm('Reset all progress? Every level except the first will lock again.')) {
              resetProgress();
              route();
            }
          },
        },
        'Reset progress',
      ),
    ),
  );
}

function route(): void {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'levels') return show(levelSelect());
  if (parts[0] === 'level') {
    const id = Number(parts[1]);
    const level = levels.find((l) => l.id === id);
    if (!level || !isUnlocked(id)) {
      location.hash = '#/levels';
      return;
    }
    const mode = (['play', 'watch', 'tune'].includes(parts[2]) ? parts[2] : 'play') as Mode;
    const s = new LevelScreen(level, mode, { levels });
    show(s.el);
    screen = s;
    return;
  }
  show(titleScreen());
}

async function boot(): Promise<void> {
  loadProgress();
  try {
    levels = await loadAllLevels(import.meta.env.BASE_URL);
  } catch (err) {
    clear(app);
    app.append(
      h(
        'div',
        { class: 'screen' },
        h('h1', { class: 'px' }, 'LOAD ERROR'),
        h('p', {}, String(err)),
      ),
    );
    return;
  }
  window.addEventListener('hashchange', route);
  route();
}

boot();
