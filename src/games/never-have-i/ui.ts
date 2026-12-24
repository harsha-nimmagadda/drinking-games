/**
 * The line-up. Portrait: charge board, wall with the suspects, verdict, buttons. Landscape phones: wall on the left.
 * Everything is built once and updated in place. The reveal is staged here, on each device, after the engine has
 * already decided it: flash, stamps one by one, then the verdict and the reader's button.
 */
import { drinkText } from '../../drink/drinks';
import { calm, FitText, LevelControl } from '../../kits/say-it/kit';
import { bigButton, Countdown, TextEntry } from '../../party/kit';
import { h } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import { stoop, suspect } from './art';
import type { NHAction, NHPriv, NHPub, NHSettings, NHView } from './engine';
import { sounds } from './sounds';
import { chargeText, closingLine, count, readerLine, verdictLine } from './text';

const MAX_ROWS = 2;
const MAX_COL = 190;

interface Suspect {
  el: HTMLButtonElement;
  name: HTMLElement;
  line: HTMLElement;
  long: number;
}

/** How far this device has got with showing a verdict. */
interface Reveal {
  round: number;
  stamped: Set<Seat>;
  done: boolean;
}

/** No staging for people who asked for less motion, nor in a background tab, where it would all play late. */
const still = (): boolean => calm() || document.hidden;

const setText = (el: HTMLElement, text: string): void => {
  if (el.textContent !== text) el.textContent = text;
};

export function createUI(ctx: UICtx<NHAction, NHSettings>): GameUI<NHPub, NHPriv> {
  const me: Seat | null = ctx.mode === 'online' ? (ctx.localSeats[0] ?? null) : null;
  const pass = ctx.mode === 'pass';
  const realName = (s: Seat) => ctx.players[s]?.name ?? `Player ${s + 1}`;
  const nameOf = (s: Seat) => (s === me ? 'You' : realName(s));

  let view: NHView | null = null;
  let picked = new Set<Seat>();
  let chargeKey = '';
  let reveal: Reveal | null = null;
  let timers: ReturnType<typeof setTimeout>[] = [];

  // ---- charge board ----
  const readerEl = h('span', { class: 'nh-reader' });
  const penaltyEl = h('span', { class: 'nh-penalty' });
  const countdown = new Countdown();
  countdown.onLow = () => sounds.tick();
  const chargeEl = h('p', { class: 'nh-charge-text' });
  const chargeBox = h('div', { class: 'nh-charge-box' }, chargeEl);
  const entry = new TextEntry({
    max: 100,
    placeholder: 'cried at an advert',
    submitText: 'Read it out',
    onSubmit: (text) => view && ctx.act({ t: 'writePrompt', text }, view.pub.reader),
  });
  const charge = h('section', { class: 'nh-charge', attrs: { 'aria-label': 'The charge' } }, h('div', { class: 'nh-charge-head' }, readerEl, penaltyEl), chargeBox, entry.el, countdown.el);
  const fit = new FitText(chargeBox, chargeEl, { min: 15, max: 40 });

  // ---- wall ----
  const suspects: Suspect[] = ctx.players.map((p) => {
    const name = h('span', { class: 'nh-name', text: nameOf(p.seat) });
    const line = h('span', { class: 'nh-line' });
    const el = h(
      'button',
      { class: 'nh-sus', attrs: { type: 'button' }, on: { click: () => tapSuspect(p.seat) } },
      h('span', { class: 'nh-body' }, suspect(p.seat), h('span', { class: 'nh-stamp', text: 'GUILTY', attrs: { 'aria-hidden': 'true' } })),
      name,
      line,
    );
    el.style.setProperty('--stoop', String(stoop(p.seat)));
    // The longest word decides how small the name has to be to stay in one piece.
    const long = Math.max(4, ...nameOf(p.seat).split(/\s+/).map((w) => w.length));
    el.style.setProperty('--long', String(long));
    return { el, name, line, long };
  });
  const line = h('div', { class: 'nh-lineup', attrs: { role: 'group', 'aria-label': 'The line-up' } }, ...suspects.map((s) => s.el));
  const spot = h('div', { class: 'nh-spot', attrs: { 'aria-hidden': 'true' } });
  const flash = h('div', { class: 'nh-flash', attrs: { 'aria-hidden': 'true' } });
  const wall = h('section', { class: 'nh-wall' }, h('div', { class: 'nh-chart', attrs: { 'aria-hidden': 'true' } }, ...['7 ft', '6 ft', '5 ft', ''].map((t) => h('span', { text: t }))), spot, line, flash);

  // ---- verdict and buttons ----
  const verdictMain = h('span', { class: 'nh-verdict-main' });
  const verdictSub = h('span', { class: 'nh-verdict-sub' });
  const verdict = h('p', { class: 'nh-verdict', attrs: { 'aria-live': 'polite' } }, verdictMain, verdictSub);

  const act = (a: NHAction, seat = view?.pub.reader ?? 0) => ctx.act(a, seat);
  const revealBtn = bigButton('Reveal', () => act({ t: 'passReveal', have: [...picked].sort((a, b) => a - b) }), { variant: 'primary', sub: ' ' });
  const allBtn = h('button', { class: 'btn nh-all', attrs: { type: 'button' }, on: { click: () => pickAll() } });
  const guiltyBtn = bigButton('I have', () => (sounds.stepIn(), act({ t: 'answer', have: true }, me ?? 0)), { sub: ' ' });
  guiltyBtn.classList.add('nh-have');
  const neverBtn = bigButton('Never', () => (sounds.stepOut(), act({ t: 'answer', have: false }, me ?? 0)), { sub: 'Not guilty' });
  neverBtn.classList.add('nh-never');
  const nextBtn = bigButton('Next charge', () => act({ t: 'next' }), { variant: 'primary' });
  const waterBtn = h('button', { class: 'btn nh-water', attrs: { type: 'button' }, on: { click: () => me !== null && toggleWater(me) } });
  const drawBtn = h('button', { class: 'btn', text: 'No idea? Draw one instead', attrs: { type: 'button' }, on: { click: () => act({ t: 'draw' }) } });
  const acts = h('div', { class: 'nh-acts' }, allBtn, revealBtn, guiltyBtn, neverBtn, waterBtn, nextBtn, drawBtn);

  const level = new LevelControl((delta) => ctx.act({ t: 'level', delta }, ctx.localSeats[0]));
  const endBtn = ctx.requestEnd ? h('button', { class: 'btn nh-end', text: 'End game', attrs: { type: 'button' }, on: { click: ctx.requestEnd } }) : null;
  const tools = h('div', { class: 'nh-tools' }, level.el, endBtn);

  const root = h('div', { class: 'nh' }, charge, wall, h('section', { class: 'nh-desk' }, verdict, acts, tools));
  ctx.mount.replaceChildren(root);

  // ---- layout: as few rows as keep the suspects big ----
  const layout = () => {
    const w = line.clientWidth;
    const hgt = line.clientHeight;
    if (!w || !hgt) return;
    const n = suspects.length;
    let best = { cols: n, size: 0, rows: 1 };
    for (let rows = 1; rows <= Math.min(MAX_ROWS, n); rows++) {
      const cols = Math.ceil(n / rows);
      const size = Math.min(w / cols, (hgt / rows - 34) * 0.85);
      if (size > best.size * 1.1) best = { cols, size, rows };
    }
    const col = Math.min(MAX_COL, Math.floor(w / best.cols));
    line.style.setProperty('--cols', String(best.cols));
    line.style.setProperty('--rows', String(best.rows));
    line.style.setProperty('--col', `${col}px`);
    line.style.setProperty('--fig', `${Math.round(Math.min(col, (hgt / best.rows - 50) / 1.24))}px`);
    root.classList.toggle('dense', col < 62);
    // Typewriter letters are wide: a long name keeps the narrow ones on its board.
    for (const s of suspects) s.name.classList.toggle('narrow', (col - 14) / (s.long * 0.62) < 12);
    aimSpot();
    if (view) paintSuspects(view);
  };
  const ro = new ResizeObserver(layout);
  ro.observe(line);

  function aimSpot(): void {
    const lone = view?.pub.revealKind === 'onlyYou' ? view.pub.drinkers[0]?.seat : undefined;
    if (lone === undefined) return;
    const el = suspects[lone]!.el;
    const body = el.firstElementChild as HTMLElement;
    // The drawing keeps its shape (100 x 124) and stands at the bottom of its box.
    const fig = Math.min(body.offsetWidth, body.offsetHeight / 1.24);
    spot.style.setProperty('--x', `${Math.round(line.offsetLeft + el.offsetLeft + el.offsetWidth / 2)}px`);
    spot.style.setProperty('--y', `${Math.round(line.offsetTop + el.offsetTop + body.offsetHeight - fig * 0.45)}px`);
    spot.style.setProperty('--r', `${Math.round(fig * 0.95)}px`);
  }

  // ---- taps ----
  function tapSuspect(seat: Seat): void {
    if (!view) return;
    if (view.pub.phase === 'reveal') return toggleWater(seat);
    if (!picked.delete(seat)) {
      picked.add(seat);
      sounds.stepIn();
    } else sounds.stepOut();
    render(view);
  }

  function pickAll(): void {
    if (!view) return;
    const here = ctx.players.map((p) => p.seat).filter((s) => !view!.pub.gone[s]);
    picked = here.every((s) => picked.has(s)) ? new Set() : new Set(here);
    if (picked.size) sounds.stepIn();
    else sounds.stepOut();
    render(view);
  }

  function toggleWater(seat: Seat): void {
    if (!view) return;
    const on = !view.pub.wet[seat];
    if (on) sounds.water();
    ctx.act({ t: 'water', on }, seat);
  }

  // ---- the reveal ----
  function stopReveal(): void {
    for (const t of timers) clearTimeout(t);
    timers = [];
    reveal = null;
  }

  function startReveal(p: NHPub): void {
    stopReveal();
    const guilty = p.answers!.flatMap((a, i) => (a ? [i] : []));
    const r: Reveal = { round: p.round, stamped: new Set(), done: false };
    reveal = r;
    const at = (ms: number, f: () => void) =>
      timers.push(
        setTimeout(() => {
          f();
          if (view) render(view);
        }, ms),
      );
    sounds.shutter();
    if (still()) {
      r.stamped = new Set(guilty);
      r.done = true;
      if (guilty.length) sounds.stamp();
      return;
    }
    flash.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
    if (guilty.length === 1) {
      at(550, () => (root.classList.add('spotlit'), sounds.spotlight()));
      at(1500, () => (r.stamped.add(guilty[0]!), sounds.slowStamp()));
      at(2200, () => (r.done = true));
      return;
    }
    const step = Math.min(360, 2400 / Math.max(1, guilty.length));
    guilty.forEach((seat, i) => at(600 + i * step, () => (r.stamped.add(seat), sounds.stamp())));
    at(guilty.length ? 900 + (guilty.length - 1) * step : 700, () => {
      r.done = true;
      if (!guilty.length) sounds.release();
    });
  }

  // ---- drawing ----
  /** What a suspect looks like: how they stand, their face, the line under the name, and what a tap does. */
  function pose(seat: Seat, v: NHView): { cls: string; face: string; line: string; tap?: string } {
    const p = v.pub;
    const dense = root.classList.contains('dense');
    if (p.gone[seat]) return { cls: 'gone', face: 'calm', line: 'left' };
    const n = p.guilty[seat] ?? 0;
    const record = n === 0 ? 'clean' : dense ? `×${n}` : `guilty ×${n}`;

    if (p.phase === 'over') return { cls: n ? 'guilty' : 'free', face: n ? 'caught' : 'free', line: n ? record : dense ? 'clean' : 'clean record' };
    if (p.phase === 'write') return { cls: seat === p.reader ? 'forward' : '', face: 'calm', line: seat === p.reader ? (dense ? 'writes' : 'writing…') : record };

    if (p.phase === 'answer') {
      if (pass) {
        const on = picked.has(seat);
        return { cls: on ? 'forward board' : '', face: on ? 'caught' : 'calm', line: on ? 'I have' : record, tap: on ? `${nameOf(seat)}: has done it. Tap to step back` : `${nameOf(seat)}: tap if they have done it` };
      }
      // Online: who has answered is public, what they said is not. Only my own answer moves my own figure.
      const mine = seat === me && v.priv?.myAnswer === true && !p.silent[seat];
      const state = p.silent[seat] ? 'skipped' : p.answered[seat] ? (dense ? '✓' : '✓ answered') : dense ? '…' : 'thinking…';
      return { cls: `${mine ? 'forward' : ''}${p.answered[seat] ? ' answered' : ''}`, face: 'calm', line: state };
    }

    const r = reveal!;
    const drinks = p.drinkers.find((d) => d.seat === seat);
    const amount = drinks ? (p.wet[seat] ? '💧 water' : drinkText(drinks.drink)) : '';
    const tap = r.done && drinks && (pass || seat === me) ? `${nameOf(seat)}: ${amount}. Tap for ${p.wet[seat] ? drinkText(drinks.drink) : 'water instead'}` : undefined;
    if (r.stamped.has(seat)) return { cls: 'forward board guilty', face: 'caught', line: r.done ? amount : '', tap };
    if (!r.done) return { cls: pass && p.answers![seat] ? 'forward board' : '', face: 'calm', line: '' };
    if (drinks) return { cls: 'forward', face: 'calm', line: amount, tap };
    return { cls: 'free', face: 'free', line: p.silent[seat] ? (dense ? 'silent' : 'no answer') : dense ? 'free' : 'walks free' };
  }

  function paintSuspects(v: NHView): void {
    suspects.forEach((s, seat) => {
      const q = pose(seat, v);
      const reads = seat === v.pub.reader && v.pub.phase !== 'over';
      const cls = `nh-sus ${q.cls}${reads ? ' reader' : ''}${seat === me ? ' me' : ''}`;
      if (s.el.className !== cls) s.el.className = cls;
      s.el.dataset.face = q.face;
      setText(s.line, q.line);
      s.el.disabled = !q.tap;
      s.el.setAttribute('aria-label', q.tap ?? [realName(seat), q.cls.includes('guilty') && v.pub.phase === 'reveal' ? 'guilty' : '', q.line, reads ? 'reader' : ''].filter(Boolean).join(', '));
      if (q.tap && v.pub.phase === 'answer') s.el.setAttribute('aria-pressed', String(picked.has(seat)));
      else s.el.removeAttribute('aria-pressed');
    });
  }

  function verdictFor(v: NHView): [string, string] {
    const p = v.pub;
    const here = ctx.players.filter((x) => !p.gone[x.seat]);
    switch (p.phase) {
      case 'write':
        return p.reader === me || pass ? [`${p.reader === me ? 'Finish' : `${nameOf(p.reader)}, finish`} the sentence.`, 'Pick something somebody here has surely done.'] : [`Waiting for ${nameOf(p.reader)} to write…`, ''];
      case 'answer': {
        if (pass) return ['Done it? Tap your name.', ''];
        const left = here.filter((x) => !p.answered[x.seat]);
        const answered = `${here.length - left.length} of ${here.length} answered`;
        if (me === null) return [answered, ''];
        if (!p.answered[me]) return ['Have you done it?', left.length === 1 ? 'Everybody is waiting for you.' : `Your answer stays secret until the reveal. ${answered}.`];
        const said = p.silent[me] ? 'The host skipped you this time.' : v.priv?.myAnswer ? 'You said: I have.' : 'You said: never.';
        return [said, left.length === 1 ? `Waiting for ${nameOf(left[0]!.seat)}…` : `${answered}.`];
      }
      case 'reveal': {
        if (!reveal!.done) return ['And the guilty are…', ''];
        const hint = pass ? 'Not drinking? Tap your name for water.' : p.reader === me ? '' : `${nameOf(p.reader)} calls the next charge.`;
        return [verdictLine(p, nameOf, me), hint];
      }
      case 'over':
        return [closingLine(p), ''];
    }
  }

  function render(v: NHView): void {
    const p = v.pub;
    const mine = pass || p.reader === me;

    // A new charge (or a rematch): clear the desk.
    const key = `${p.phase === 'write' || p.phase === 'over' ? p.phase : 'charge'}:${p.round}:${p.prompt?.id ?? p.prompt?.customText ?? ''}`;
    if (key !== chargeKey) {
      const first = chargeKey === '';
      chargeKey = key;
      picked = new Set();
      entry.clear();
      setText(chargeEl, p.phase === 'over' ? 'Case closed' : p.phase === 'write' ? 'Never have I ever …' : chargeText(p.prompt));
      root.dataset.phase = p.phase;
      root.classList.toggle('writing', p.phase === 'write' && mine);
      fit.fit();
      if (!still()) chargeBox.animate([{ transform: 'translateY(-14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'ease-out' });
      if (p.phase === 'over') sounds.file();
      else if (!first) sounds.type();
    }
    root.dataset.phase = p.phase;

    if (p.phase !== 'reveal') stopReveal();
    else if (reveal?.round !== p.round) startReveal(p);
    const done = !!reveal?.done;
    root.classList.toggle('spotlit', p.phase === 'reveal' && p.revealKind === 'onlyYou' && (done || root.classList.contains('spotlit')));
    root.classList.toggle('settled', done);

    setText(readerEl, p.phase === 'over' ? '' : readerLine(p, nameOf, me, done));
    const serious = !!p.prompt?.spicy;
    setText(penaltyEl, p.prompt ? `${serious ? 'Serious: ' : ''}${drinkText(p.prompt.drink)}` : '');
    penaltyEl.hidden = !p.prompt;
    penaltyEl.classList.toggle('serious', serious);
    countdown.sync(p.timer, p.timerLimitMs);

    paintSuspects(v);
    aimSpot();
    const [main, sub] = verdictFor(v);
    setText(verdictMain, main.replace(/(\d) (sips?)/g, '$1\u00a0$2'));
    setText(verdictSub, sub);

    // Buttons: only the ones that do something now.
    const answering = p.phase === 'answer';
    entry.el.hidden = drawBtn.hidden = !(p.phase === 'write' && mine);
    allBtn.hidden = revealBtn.hidden = !(answering && pass);
    guiltyBtn.hidden = neverBtn.hidden = !(answering && me !== null && !p.gone[me] && !p.answered[me]);
    const iDrink = done && me !== null && p.drinkers.some((d) => d.seat === me);
    waterBtn.hidden = !iDrink;
    nextBtn.hidden = !(done && mine);
    acts.hidden = [...acts.children].every((b) => (b as HTMLElement).hidden);
    if (answering && pass) {
      setText(revealBtn.lastElementChild as HTMLElement, picked.size ? `${count(picked.size, 'player')} stepped forward` : 'Nobody stepped forward');
      setText(allBtn, picked.size && picked.size === ctx.players.length - p.gone.filter(Boolean).length ? 'Clear all' : 'Everyone');
    }
    if (p.prompt) setText(guiltyBtn.lastElementChild as HTMLElement, `Guilty: ${drinkText(p.prompt.drink)}`);
    if (iDrink) setText(waterBtn, p.wet[me!] ? `Back to ${drinkText(p.drinkers.find((d) => d.seat === me)!.drink)}` : '💧 Water instead');
    setText(nextBtn.firstElementChild as HTMLElement, p.rounds !== 'endless' && p.round >= p.rounds ? 'Close the case' : 'Next charge');

    tools.hidden = p.phase === 'over';
    level.set(p.level, p.maxLevel, ctx.localSeats.length > 0);
    level.el.hidden = p.maxLevel === 1 || ctx.localSeats.length === 0;
  }

  return {
    update(v) {
      view = v;
      render(v);
    },
    destroy() {
      stopReveal();
      ro.disconnect();
      fit.destroy();
      countdown.destroy();
      root.remove();
    },
  };
}
