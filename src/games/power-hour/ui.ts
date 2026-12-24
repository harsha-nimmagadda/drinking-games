/** The deck: the countdown on the label, what everybody takes, the twist sleeve, the hour as a waveform. */
import { fill, LEVELS } from '../../drink';
import { avatar } from '../../party/avatar';
import { openModal, type ModalHandle } from '../../ui/dialog';
import { h, type Child } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import { ARM_REST, armAngle, deck, drop, meter, wave } from './art';
import { hostSeat, isWaterRound, type PHAction, type PHPriv, type PHPub, type PHSettings } from './engine';
import { renderResults } from './results';
import { sounds } from './sounds';
import { joinNames, nextLine, nowLine, twistAsk } from './text';
import { TWIST_BY_ID } from './twists';

/** How long SIP fills the screen. The twist waits for it. */
const CALL_MS = 2000;
/** A guest's clock is only moved if it is really off. */
const DRIFT_MS = 350;

const calm = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
/** A word this long only fits a small button in smaller type. */
const longName = (name: string): string => (name.split(' ').some((w) => w.length > 9) ? 'long' : '');

/** A buzz where the phone can, and only once somebody has touched the page (browsers log an error before that). */
function buzz(pattern: number[]): void {
  if (!navigator.userActivation?.hasBeenActive) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}

export function createUI(ctx: UICtx<PHAction, PHSettings>): GameUI<PHPub, PHPriv> {
  const names = ctx.players.map((p) => p.name);
  const nameOf = (s: Seat): string => names[s] ?? `Player ${s + 1}`;
  const me = ctx.localSeats.length === 1 ? ctx.localSeats[0]! : null;
  const first = ctx.localSeats[0] ?? 0;

  // ---- fixed parts ----
  const table = deck();
  const now = h('b');
  const next = h('span');
  const plate = h('div', { class: 'ph-plate', attrs: { 'aria-live': 'polite' } }, now, next);
  const sleeve = h('section', { class: 'ph-sleeve', attrs: { hidden: '', 'aria-live': 'polite' } });
  const strip = h('div', { class: 'ph-wave' });
  const foot = h('div', { class: 'ph-foot' });
  const closed = h('div', { class: 'ph-closed', attrs: { hidden: '' } });
  const root = h('div', { class: 'ph' }, h('div', { class: 'ph-deck' }, table.el), plate, sleeve, strip, foot, closed);
  ctx.mount.replaceChildren(root);

  // ---- state of this screen only ----
  let pub: PHPub | null = null;
  let seenRound = 0;
  let seenCounter = -1;
  let wasPaused = false;
  /** When this round ends on this phone's clock; null while paused. Wall clock: it keeps going while the phone sleeps. */
  let deadline: number | null = null;
  let lastSecs = -1;
  let beatTimer: ReturnType<typeof setTimeout> | null = null;
  let callEl: HTMLElement | null = null;
  let callTimer: ReturnType<typeof setTimeout> | null = null;
  let shownTwist = '';
  let sheet: ModalHandle | null = null;
  const sheetBody = h('div', { class: 'ph-people' });
  const sig = new Map<HTMLElement, string>();
  /** Rebuild a part only when what it shows has changed (updates come often, taps must not get lost). */
  const part = (el: HTMLElement, key: unknown, build: () => Child[]): boolean => {
    const k = JSON.stringify(key);
    if (sig.get(el) === k) return false;
    sig.set(el, k);
    // The list keeps its place while names are being tapped.
    const top = el.querySelector('.ph-people')?.scrollTop ?? 0;
    const own = el.scrollTop;
    const focus = el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    el.replaceChildren();
    for (const c of build()) if (c) el.append(c);
    const list = el.querySelector('.ph-people');
    if (list) list.scrollTop = top;
    if (own) el.scrollTop = own;
    if (focus) el.querySelector<HTMLElement>(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
    return true;
  };
  const button = (key: string, cls: string, text: string, onClick: () => void, sub = ''): HTMLButtonElement =>
    h('button', { class: `btn ${cls}`, attrs: { type: 'button', 'data-key': key }, on: { click: onClick } }, h('span', { text }), sub ? h('small', { text: sub }) : null);

  // ---- the clock ----

  /** Once a second, on the second: number, ring and arm step together. Nothing moves in between. */
  function beat(): void {
    if (beatTimer) clearTimeout(beatTimer);
    beatTimer = null;
    const p = pub;
    if (!p || p.phase === 'over') return;
    const left = Math.max(0, Math.min(p.intervalMs, deadline === null ? p.limitMs : deadline - Date.now()));
    const secs = Math.ceil(left / 1000);
    if (secs !== lastSecs) {
      const last5 = !p.paused && secs <= 5;
      table.num.textContent = String(secs);
      root.classList.toggle('last5', last5 && secs > 0);
      const done = 1 - (secs * 1000) / p.intervalMs;
      table.ring.style.strokeDashoffset = String(100 - done * 100);
      if (!p.paused) table.arm.style.transform = `rotate(${armAngle(done)}deg)`;
      if (last5 && secs > 0 && lastSecs > secs) sounds.tick(secs);
      lastSecs = secs;
    }
    if (deadline !== null && left > 0) beatTimer = setTimeout(beat, left - (secs - 1) * 1000 + 8);
  }

  function setClock(p: PHPub, fresh: boolean): void {
    if (p.counter === seenCounter) return;
    seenCounter = p.counter;
    const target = p.paused ? null : Date.now() + p.limitMs;
    if (fresh || target === null || deadline === null || Math.abs(target - deadline) > DRIFT_MS) deadline = target;
    if (p.paused !== wasPaused) {
      lastSecs = -1;
      if (p.paused) {
        table.arm.style.transform = `rotate(${ARM_REST}deg)`;
        sounds.stop();
      } else sounds.start();
      wasPaused = p.paused;
    }
    beat();
  }
  const onVisible = (): void => {
    if (!document.hidden) beat();
  };
  document.addEventListener('visibilitychange', onVisible);

  // ---- things that happen once ----

  function endCall(): void {
    if (callTimer) clearTimeout(callTimer);
    callTimer = null;
    callEl?.remove();
    callEl = null;
  }

  /** The chime: the record scratches, the deck jumps, and one word fills the screen. */
  function chime(p: PHPub): void {
    endCall();
    const water = isWaterRound(p.round) || (me !== null && p.wet[me] === true);
    if (water) sounds.water();
    else sounds.sip();
    buzz(water ? [120] : [160, 80, 160]);
    callEl = h('div', { class: `ph-call${water ? ' water' : ''}`, attrs: { 'aria-hidden': 'true' } }, h('b', { text: water ? 'Water' : 'Sip' }));
    root.append(callEl);
    callTimer = setTimeout(() => {
      endCall();
      if (pub) paint(pub);
    }, CALL_MS);
    if (calm()) return;
    callEl.animate([{ transform: 'scaleY(.2)', opacity: 0 }, { transform: 'scaleY(1.08)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
    callEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, delay: CALL_MS - 220, fill: 'forwards' });
    table.record.animate(
      [{ transform: 'rotate(0)' }, { transform: 'rotate(48deg)', offset: 0.2 }, { transform: 'rotate(-34deg)', offset: 0.42 }, { transform: 'rotate(72deg)', offset: 0.68 }, { transform: 'rotate(0)' }],
      { duration: 900, easing: 'ease-in-out' },
    );
    table.el.animate([{ transform: 'none' }, { transform: 'scale(1.045)' }, { transform: 'none' }, { transform: 'scale(1.03)' }, { transform: 'none' }], { duration: 520, delay: 440, easing: 'ease-out' });
  }

  // ---- painting ----

  function person(p: PHPub, s: Seat, on: boolean, note: string, onClick: () => void): HTMLElement {
    return h(
      'button',
      { class: `ph-person${on ? ' on' : ''}`, attrs: { type: 'button', 'aria-pressed': String(on), 'data-key': `p${s}` }, on: { click: onClick } },
      avatar(nameOf(s), s, 'sm'),
      h('span', { class: s === me ? '' : longName(nameOf(s)) }, s === me ? 'You' : nameOf(s), note ? h('small', { text: note }) : null),
      on ? (p.water[s] ? drop() : h('i', { text: '✓' })) : null,
    );
  }

  function paintSleeve(p: PHPub): void {
    const t = p.twist;
    const card = t ? TWIST_BY_ID.get(t.id) : undefined;
    const show = !!t && !!card && !callEl;
    root.classList.toggle('twisted', show);
    sleeve.hidden = !show;
    if (!show) {
      if (!t) shownTwist = '';
      return;
    }
    const host = ctx.localSeats.includes(hostSeat(p));
    const how = me === null ? 'table' : host ? 'host' : 'guest';
    const mark = (s: Seat, on: boolean): void => {
      sounds.tap(on);
      ctx.act({ t: 'pick', seat: s, on }, me ?? s);
    };
    part(sleeve, [p.round, t, p.gone, t.kind === 'pick' ? p.water : 0], () => {
      const text = fill(card.text, { names, actor: t.a, target: t.b, drink: card.drink, rules: ctx.settings.night });
      const picks: Child[] = [];
      if (t.kind === 'pick') {
        if (how === 'guest') {
          const mine = t.picked.includes(me!);
          const others = t.picked.filter((s) => s !== me).map(nameOf);
          picks.push(button('me', `ph-me${mine ? ' on' : ''}`, mine ? '✓ It hit me' : "That's me", () => mark(me!, !mine), mine ? 'Tap again to undo' : ''));
          if (others.length) picks.push(h('p', { class: 'ph-hit', text: `Hit: ${joinNames(others)}` }));
        } else {
          const live = ctx.players.filter((x) => !p.gone[x.seat]);
          picks.push(h('div', { class: 'ph-people' }, ...live.map((x) => person(p, x.seat, t.picked.includes(x.seat), '', () => mark(x.seat, !t.picked.includes(x.seat))))));
        }
      }
      return [
        h('header', null, h('h3', { text: 'Twist' }), h('span', { class: 'ph-lvl' }, meter(t.level), LEVELS[t.level].label), host ? button('skip', 'ph-skip', 'Skip', () => (sounds.tap(false), ctx.act({ t: 'skip' }, hostSeat(p)))) : null),
        h('p', { class: `ph-text${text.length > 110 ? ' long' : ''}`, text }),
        t.drink ? h('p', { class: `ph-ask ${t.kind}`, text: twistAsk(t, how) }) : null,
        ...picks,
      ];
    });
    const id = `${p.round}:${t.id}`;
    if (id === shownTwist) return;
    shownTwist = id;
    sounds.sleeve();
    if (!calm()) sleeve.animate([{ transform: 'translateX(105%) rotate(3deg)' }, { transform: 'translateX(-2%)', offset: 0.75 }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.2,.8,.3,1)' });
  }

  /** Which way somebody is switching, when it starts with the next round. */
  function later(p: PHPub, s: Seat): string {
    if (isWaterRound(p.round) || p.water[s] === p.wet[s]) return '';
    return p.water[s] ? 'from next round' : 'sips next round';
  }

  function paintSheet(p: PHPub): void {
    if (!sheet || sheet.closed) return;
    const live = ctx.players.filter((x) => !p.gone[x.seat]);
    part(sheetBody, [p.water, p.wet, p.round, p.gone], () =>
      live.map((x) =>
        person(p, x.seat, p.water[x.seat]!, later(p, x.seat), () => {
          sounds.tap(!p.water[x.seat]);
          ctx.act({ t: 'water', on: !p.water[x.seat] }, x.seat);
        }),
      ),
    );
  }

  function openSheet(): void {
    sounds.tap();
    sheet = openModal({
      title: 'Who is on water?',
      body: [h('p', { class: 'ph-sheet-note', text: 'Tap a name to swap its sips for water, and again to swap back.' }), sheetBody],
      transient: true,
      onClose: () => (sheet = null),
    });
    if (pub) paintSheet(pub);
  }

  function paintFoot(p: PHPub): void {
    const wet = me !== null && p.water[me] === true;
    const count = p.water.filter((w, i) => w && !p.gone[i]).length;
    const sub = me !== null ? later(p, me) : '';
    part(foot, [p.paused, wet, me === null ? count : 0, sub], () => {
      const water = me === null ? button('water', 'ph-water', count ? `Water: ${count}` : 'Water', openSheet) : button('water', `ph-water${wet ? ' on' : ''}`, wet ? 'On water' : 'Water', () => (sounds.tap(!wet), ctx.act({ t: 'water', on: !wet })), sub);
      if (me !== null) water.setAttribute('aria-pressed', String(wet));
      water.prepend(drop());
      return [
        p.paused ? button('pause', 'primary', 'Play', () => ctx.act({ t: 'resume' }, first)) : button('pause', '', 'Pause', () => ctx.act({ t: 'pause' }, first)),
        water,
        ctx.requestEnd ? button('end', 'ph-end', 'End', ctx.requestEnd) : null,
      ];
    });
  }

  function paint(p: PHPub): void {
    root.classList.toggle('paused', p.paused);
    const line = nowLine(p, me);
    if (now.textContent !== line) now.textContent = line;
    const after = nextLine(p);
    if (next.textContent !== after) next.textContent = after;
    table.unit.textContent = p.paused ? 'paused' : 'seconds';
    part(strip, [p.round, p.missed], () => [wave(p.total, p.round, p.missed), h('b', { attrs: { 'aria-label': `Round ${p.round} of ${p.total}` } }, String(p.round), h('small', { text: `/${p.total}` }))]);
    paintSleeve(p);
    paintFoot(p);
    paintSheet(p);
  }

  return {
    update(view) {
      const p = view.pub;
      pub = p;
      const over = p.phase === 'over';
      if (over && closed.hidden) {
        endCall();
        beat();
        sheet?.close();
        sounds.over();
        closed.replaceChildren(renderResults({ pub: p, players: ctx.players, localSeats: ctx.localSeats }));
      }
      root.classList.toggle('over', over);
      closed.hidden = !over;
      if (over) {
        seenRound = 0;
        seenCounter = -1;
        return;
      }
      const fresh = p.round !== seenRound;
      seenRound = p.round;
      setClock(p, fresh);
      if (fresh) chime(p);
      paint(p);
    },
    destroy() {
      if (beatTimer) clearTimeout(beatTimer);
      endCall();
      sheet?.close();
      document.removeEventListener('visibilitychange', onVisible);
      root.remove();
    },
  };
}
