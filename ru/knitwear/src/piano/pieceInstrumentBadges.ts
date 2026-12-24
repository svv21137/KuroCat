// Instrument badges shared by the piano menu, the in-stage popover and the duet invite list.
import { pieceInstruments, type EnsembleInstrument } from './pianoPieceMeta';

const ICON: Record<EnsembleInstrument, string> = { piano: '🎹', violin: '🎻', drums: '🥁' };
const NAMES: Record<EnsembleInstrument, [ru: string, en: string]> = {
  piano: ['пианино', 'piano'],
  violin: ['скрипка', 'violin'],
  drums: ['барабаны', 'drums'],
};

const MAIN_STYLE = 'padding:1px 4px;border-radius:6px;border:1px solid rgba(245,206,128,.85);background:rgba(245,184,72,.28);';
const EXTRA_STYLE = 'padding:2px 1px;opacity:.75;';

function icon(inst: EnsembleInstrument, main: boolean): HTMLSpanElement {
  const el = document.createElement('span');
  el.style.cssText = main ? MAIN_STYLE : EXTRA_STYLE;
  el.textContent = ICON[inst];
  return el;
}

/** Framed icon = the instrument the piece is meant for, plain icons = others that also suit it. */
export function createInstrumentBadges(id: string, category: string, loc: string): HTMLSpanElement {
  const ru = loc.startsWith('ru');
  const [main, ...extra] = pieceInstruments(id, category);
  const name = (x: EnsembleInstrument): string => NAMES[x][ru ? 0 : 1];
  const box = document.createElement('span');
  box.className = 'kc-inst-badges';
  box.style.cssText = 'display:inline-flex;align-items:center;gap:3px;flex-shrink:0;font-size:11px;line-height:1.2;';
  box.title =
    (ru ? 'Основной инструмент: ' : 'Main instrument: ') +
    name(main) +
    (extra.length ? (ru ? '. Подходят также: ' : '. Also suits: ') + extra.map(name).join(', ') : '');
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', box.title);
  box.append(icon(main, true), ...extra.map((x) => icon(x, false)));
  return box;
}

/** One-line key shown above a song list. */
export function createInstrumentLegend(loc: string): HTMLDivElement {
  const ru = loc.startsWith('ru');
  const el = document.createElement('div');
  el.className = 'kc-inst-legend';
  el.style.cssText = 'display:flex;align-items:center;gap:5px;flex-shrink:0;flex-wrap:wrap;padding:2px 6px 4px;font-size:10px;opacity:.8;grid-column:1/-1;';
  el.append(
    icon('violin', true),
    ru ? 'основной инструмент' : 'main instrument',
    icon('drums', false),
    ru ? 'тоже подходит' : 'also suits',
  );
  return el;
}
