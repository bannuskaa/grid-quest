import type { Level, ParamId } from '../env/levels';
import { PARAM_DEFS, type Params } from '../params';
import { h } from './dom';

export interface SliderPanel {
  el: HTMLElement;
  /** Re-read values into the controls (e.g. after Reset to defaults or picking a start cell). */
  sync(p: Params): void;
}

/** Build one control per entry in the level's params list. */
export function buildSliders(
  level: Level,
  params: Params,
  onChange: (id: ParamId) => void,
): SliderPanel {
  const el = h('div', { class: 'sliders' });
  const syncers: ((p: Params) => void)[] = [];

  for (const id of level.params) {
    const def = PARAM_DEFS[id];
    const key = id as keyof Params;
    const inputId = `param-${id}`;
    const help = h('p', { class: 'help' }, def.help);
    const row = h('div', { class: 'param' });

    if (def.kind === 'range') {
      const out = h('output', { for: inputId });
      const input = h('input', {
        id: inputId,
        type: 'range',
        min: def.min,
        max: def.max,
        step: def.step,
      });
      const show = () =>
        (out.textContent = def.format ? def.format(Number(input.value)) : input.value);
      input.addEventListener('input', () => {
        (params[key] as number) = Number(input.value);
        show();
        onChange(id);
      });
      syncers.push((p) => {
        input.value = String(p[key]);
        show();
      });
      row.append(h('label', { for: inputId }, def.label, out), input, help);
    } else if (def.kind === 'select') {
      const select = h('select', { id: inputId });
      for (const o of def.options) select.append(h('option', { value: o.value }, o.label));
      select.addEventListener('change', () => {
        (params[key] as string) = select.value;
        onChange(id);
      });
      syncers.push((p) => (select.value = String(p[key])));
      row.append(h('label', { for: inputId }, def.label), select, help);
    } else if (def.kind === 'toggle') {
      const box = h('input', { id: inputId, type: 'checkbox' });
      box.addEventListener('change', () => {
        (params[key] as boolean) = box.checked;
        onChange(id);
      });
      syncers.push((p) => (box.checked = Boolean(p[key])));
      row.append(h('label', { for: inputId, class: 'toggle' }, box, def.label), help);
    } else if (def.kind === 'number') {
      const num = h('input', {
        id: inputId,
        type: 'number',
        min: 0,
        step: 1,
        inputmode: 'numeric',
      });
      num.addEventListener('change', () => {
        const v = Math.max(0, Math.floor(Number(num.value) || 0));
        num.value = String(v);
        (params[key] as number) = v;
        onChange(id);
      });
      syncers.push((p) => (num.value = String(p[key])));
      row.append(h('label', { for: inputId }, def.label), num, help);
    } else {
      const out = h('output', { class: 'cell-out' });
      syncers.push((p) => {
        out.textContent = `row ${Math.floor(p.start / level.width) + 1}, column ${(p.start % level.width) + 1}`;
      });
      row.append(h('label', {}, def.label, out), help);
    }
    el.append(row);
  }

  const panel = { el, sync: (p: Params) => syncers.forEach((s) => s(p)) };
  panel.sync(params);
  return panel;
}
