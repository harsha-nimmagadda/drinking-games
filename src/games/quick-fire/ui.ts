/** The play screen: a matchbox label, the question, whose turn it is, and one big thing to do. */
import { drinkText } from '../../drink/drinks';
import { LEVELS } from '../../drink/night';
import { avatar } from '../../party/avatar';
import { h, type Child } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import { bomb, flame, label, matchStick, smoke } from './art';
import { isBuzz, itemText, losersOf, MINI_NAMES, type QFAction, type QFPriv, type QFPub, type QFSettings } from './engine';
import { renderResults } from './results';
import { sounds } from './sounds';
import { itemLabel, plural, ruleOf, whyText } from './text';

const calm = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
/** A new button in the place of an old one ignores taps for this long: nobody means to press what they could not read. */
const GUARD_MS = 350;
const GUARD_RESULT_MS = 1000;

export function createUI(ctx: UICtx<QFAction, QFSettings>): GameUI<QFPub, QFPriv> {
  const nameOf = (s: Seat): string => ctx.players[s]?.name ?? `Player ${s + 1}`;
  const me = ctx.localSeats.length === 1 ? ctx.localSeats[0]! : null;
  const isLocal = (s: Seat): boolean => ctx.localSeats.includes(s);

  const head = h('div', { class: 'qf-head' });
  const main = h('div', { class: 'qf-main' });
  const foot = h('div', { class: 'qf-foot' });
  const tools = h('div', { class: 'qf-tools' });
  const closed = h('div', { class: 'qf-closed', attrs: { hidden: '' } });
  const root = h('div', { class: 'qf' }, head, main, foot, tools, closed);
  ctx.mount.replaceChildren(root);

  let pub: QFPub | null = null;
  let phaseKey = '';
  let turnKey = '';
  let armedAt = 0;
  let peek = false;
  /** When this phone first showed the flame. */
  let litAt: number | null = null;
  let tapSent = false;
  let clock: ReturnType<typeof setTimeout> | null = null;

  const sig = new Map<HTMLElement, string>();
  const part = (el: HTMLElement, key: unknown, build: () => Child[]): boolean => {
    const k = JSON.stringify(key);
    if (sig.get(el) === k) return false;
    sig.set(el, k);
    el.replaceChildren();
    for (const c of build()) if (c) el.append(c);
    return true;
  };

  const act = (a: QFAction, seat: Seat): void => ctx.act(a, seat);
  const guarded = (fn: () => void) => () => {
    if (performance.now() >= armedAt) fn();
  };
  function button(text: string, cls: string, fn: () => void, sub?: string): HTMLButtonElement {
    return h('button', { class: `btn big ${cls}`, attrs: { type: 'button' }, on: { click: guarded(fn) } }, h('span', { text }), sub ? h('small', { text: sub }) : null);
  }
  const waiting = (text: string): HTMLElement => h('p', { class: 'qf-wait', text });

  // ---- clocks: the fuse and the five-second match ----

  function stopClock(): void {
    if (clock) clearTimeout(clock);
    clock = null;
  }
  /** Only the time already gone drives the ticking, so it gives nothing away about the fuse. */
  function runFuse(): void {
    stopClock();
    const t0 = performance.now();
    const loop = (): void => {
      const s = (performance.now() - t0) / 1000;
      const heat = Math.min(1, s / 30);
      sounds.tick(heat);
      if (!calm()) main.querySelector('.qf-bomb')?.animate([{ transform: 'none' }, { transform: `scale(${1.05 + heat * 0.08}) rotate(-3deg)` }, { transform: 'none' }], { duration: 160 });
      clock = setTimeout(loop, Math.max(200, 900 - s * 22));
    };
    loop();
  }
  function runMatch(ms: number): void {
    stopClock();
    const opt: KeyframeAnimationOptions = { duration: ms, fill: 'forwards', easing: 'linear' };
    main.querySelector('.qf-stick')?.animate([{ transform: 'none' }, { transform: 'scaleX(0)' }], opt);
    main.querySelector('.qf-fire')?.animate([{ transform: 'none' }, { transform: 'translateX(-100%)' }], opt);
    const t0 = performance.now();
    const step = (): void => {
      const left = Math.max(0, Math.ceil((ms - (performance.now() - t0)) / 1000));
      const el = main.querySelector('.qf-secs');
      if (el) el.textContent = String(left);
      if (left <= 0) return;
      sounds.tick(1 - left / 6);
      clock = setTimeout(step, Math.max(60, ms - (left - 1) * 1000 - (performance.now() - t0)));
    };
    step();
  }

  // ---- pieces ----

  function person(s: Seat, sub: string): HTMLElement {
    const you = s === me;
    const name = you ? 'You' : nameOf(s);
    return h('div', { class: `qf-who${you ? ' you' : ''}` }, avatar(nameOf(s), s, 'md'), h('div', null, h('b', { class: name.length > 10 ? 'long' : '', text: name }), h('span', { text: sub })));
  }
  function slideIn(el: Element | null): void {
    if (el && !calm()) el.animate([{ transform: 'translateX(38%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 190, easing: 'cubic-bezier(.2,.8,.3,1)' });
  }

  function picker(p: QFPub, onPick: (s: Seat) => void): HTMLElement {
    return h(
      'div',
      { class: 'qf-people' },
      ...ctx.players
        .filter((x) => !p.gone[x.seat])
        .map((x) => h('button', { class: 'qf-person', attrs: { type: 'button' }, on: { click: guarded(() => onPick(x.seat)) } }, avatar(x.name, x.seat, 'sm'), h('span', { text: x.seat === me ? 'Me' : x.name }))),
    );
  }

  /** The side of the box: drag the match across it. */
  function striker(onStrike: () => void): HTMLElement {
    const stick = matchStick('qf-match');
    const strip = h('div', { class: 'qf-striker', attrs: { 'aria-hidden': 'true' } }, h('span', { text: 'Swipe to strike' }), stick);
    let from: number | null = null;
    let done = false;
    const move = (e: PointerEvent): void => {
      if (from === null || done) return;
      const max = strip.clientWidth - 150;
      const d = Math.max(0, Math.min(max, e.clientX - from));
      stick.style.transform = `translateX(${d}px) rotate(-6deg)`;
      if (d >= Math.min(max * 0.75, 170) && performance.now() >= armedAt) {
        done = true;
        onStrike();
      }
    };
    const stop = (): void => {
      from = null;
      if (!done) stick.style.transform = '';
    };
    strip.addEventListener('pointerdown', (e) => {
      from = e.clientX;
      strip.setPointerCapture(e.pointerId);
    });
    strip.addEventListener('pointermove', move);
    strip.addEventListener('pointerup', stop);
    strip.addEventListener('pointercancel', stop);
    return strip;
  }

  function paintHead(p: QFPub, burnt: boolean): void {
    const question = p.phase === 'intro' || p.phase === 'result' ? '' : p.mini === 'buzz' ? `Buzz on ${p.buzzN}` : p.mini === 'reflex' && !p.pass ? 'Wait for the flame' : itemText(p.itemId);
    const kicker = p.mini === 'buzz' || (p.mini === 'reflex' && !p.pass) ? '' : itemLabel(p.mini);
    root.dataset.mini = p.mini;
    part(head, [p.round, p.phase === 'intro', burnt, question], () => [
      label(p.mini, burnt),
      question ? h('div', { class: 'qf-q' }, kicker ? h('span', { text: kicker }) : null, h('b', { class: question.length > 34 ? 'long' : '', text: question })) : null,
    ]);
    head.classList.toggle('small', !!question);
  }

  function paintTools(): void {
    part(tools, [!!ctx.requestEnd], () => [ctx.requestEnd ? h('button', { class: 'btn', text: 'End game', attrs: { type: 'button' }, on: { click: ctx.requestEnd } }) : null]);
  }

  // ---- phases ----

  function paintIntro(p: QFPub): void {
    const mine = isLocal(p.holder);
    const item = p.mini === 'buzz' ? '' : itemText(p.itemId);
    part(main, ['intro', p.round], () => [
      item ? h('div', { class: 'qf-card' }, h('span', { text: itemLabel(p.mini) }), h('b', { class: item.length > 34 ? 'long' : '', text: item }), p.maxLevel > 1 ? h('i', { text: LEVELS[p.level].label }) : null) : null,
      h('p', { class: 'qf-rule', text: ruleOf(p) }),
    ]);
    part(foot, ['intro', p.round, p.holder], () => {
      if (!mine) return [waiting(`${nameOf(p.holder)} strikes the match`)];
      const go = (): void => {
        sounds.strike();
        act({ t: 'go' }, p.holder);
      };
      return [me === null ? h('p', { class: 'qf-wait', text: p.mini === 'reflex' ? 'Put the phone where all can see it' : `Give the phone to ${nameOf(p.holder)}` }) : null, striker(go), button('Strike the match', 'primary', go)];
    });
  }

  function paintBomb(p: QFPub, turned: boolean): void {
    const mine = isLocal(p.holder);
    if (!main.querySelector('.qf-bomb')) sig.delete(main);
    part(main, ['bomb', p.round], () => [bomb(), h('div', { class: 'qf-slot' })]);
    part(main.querySelector<HTMLElement>('.qf-slot')!, [p.counter], () => [person(p.holder, p.holder === me ? 'have the bomb' : 'has the bomb')]);
    if (turned) slideIn(main.querySelector('.qf-who'));
    part(foot, ['bomb', p.counter], () => [
      mine ? button('Pass it on', 'primary huge', () => (sounds.pass(), act({ t: 'pass', turn: p.counter }, p.holder)), me === null ? `then hand over the phone` : 'when you have said one') : waiting('Say nothing, sweat a little'),
    ]);
  }

  function paintBuzz(p: QFPub, turned: boolean): void {
    const mine = isLocal(p.holder);
    part(main, ['buzz', p.counter, peek], () => [
      person(p.holder, p.holder === me ? 'say the next number' : 'says the next number'),
      peek
        ? h('div', { class: 'qf-card answer' }, h('span', { text: `Number ${p.count}: the right answer is` }), h('b', { text: isBuzz(p.count, p.buzzN) ? 'Buzz' : String(p.count) }))
        : h('button', { class: 'btn qf-peek', text: 'Said it? Check the answer', attrs: { type: 'button' }, on: { click: () => ((peek = true), sounds.tap(), paint(false)) } }),
    ]);
    if (turned) slideIn(main.querySelector('.qf-who'));
    part(foot, ['buzz', p.counter, p.prev], () => {
      if (!mine) return [waiting(`${nameOf(p.holder)} keeps the count going`)];
      return [
        button('Right, next', 'primary huge', () => (sounds.pass(), act({ t: 'said', turn: p.counter }, p.holder))),
        h(
          'div',
          { class: 'qf-pair' },
          button(me === null ? `${nameOf(p.holder)} got it wrong` : 'I got it wrong', 'dark', () => act({ t: 'oops', turn: p.counter, prev: false }, p.holder)),
          p.prev === null ? null : button(`${nameOf(p.prev)} was wrong`, 'dark', () => act({ t: 'oops', turn: p.counter, prev: true }, p.holder)),
        ),
      ];
    });
  }

  function paintClash(p: QFPub, turned: boolean): void {
    const mine = isLocal(p.holder);
    const fresh = part(main, ['clash', p.counter], () => [
      h('div', { class: 'qf-burn', attrs: { role: 'timer', 'aria-label': 'Five seconds' } }, h('div', { class: 'qf-track' }, h('div', { class: 'qf-stick' }), h('div', { class: 'qf-fire' }, flame('qf-flame'))), h('b', { class: 'qf-secs' })),
      person(p.holder, p.holder === me ? 'name one now' : 'names one now'),
    ]);
    if (fresh) runMatch(p.limitMs ?? 5000);
    if (turned) slideIn(main.querySelector('.qf-who'));
    part(foot, ['clash', p.counter, p.prev], () => {
      if (!mine) return [waiting(`Listen for a repeat`)];
      return [
        button('Said one', 'primary huge', () => (sounds.pass(), act({ t: 'ok', turn: p.counter }, p.holder)), me === null ? 'then hand over the phone' : undefined),
        h(
          'div',
          { class: 'qf-pair' },
          button(me === null ? `${nameOf(p.holder)} is stuck` : "I'm stuck", 'dark', () => act({ t: 'fail', turn: p.counter, prev: false }, p.holder)),
          p.prev === null ? null : button(`${nameOf(p.prev)} repeated`, 'dark', () => act({ t: 'fail', turn: p.counter, prev: true }, p.holder)),
        ),
      ];
    });
  }

  function paintReflex(p: QFPub): void {
    const go = p.stage === 'go';
    if (go && litAt === null) {
      // The clock starts when the flame is really on this screen.
      litAt = performance.now();
      requestAnimationFrame(() => (litAt = performance.now()));
      sounds.go();
    }
    if (p.pass) {
      part(main, ['reflex', p.round, go], () => [
        h('div', { class: `qf-pad ${go ? 'go' : 'wait'}`, attrs: { 'aria-live': 'assertive' } }, go ? flame('qf-flame') : matchStick('qf-match'), h('b', { text: go ? 'Go!' : 'Wait' }), go ? null : h('span', { text: 'Eyes on the match, phone in the middle' })),
        go ? h('p', { class: 'qf-ask', text: 'Who was last?' }) : null,
        go ? picker(p, (s) => (sounds.tap(), act({ t: 'loser', seat: s }, liveLocal(p)))) : null,
      ]);
      part(foot, ['none'], () => []);
      return;
    }
    const seat = ctx.localSeats[0]!;
    const early = p.falseStarts.includes(seat);
    const tapped = p.tapped.includes(seat) || tapSent;
    const live = p.gone.filter((g) => !g).length;
    const state = early ? 'early' : tapped && go ? 'done' : go ? 'go' : 'wait';
    part(main, ['reflex', p.round, state], () => {
      const pad = h(
        'button',
        { class: `qf-pad ${state}`, attrs: { type: 'button', 'aria-live': 'assertive' } },
        state === 'go' ? flame('qf-flame') : state === 'early' ? smoke() : matchStick('qf-match'),
        h('b', { text: state === 'go' ? 'Tap!' : state === 'done' ? 'Got it' : state === 'early' ? 'Too early' : 'Wait' }),
        h('span', { text: state === 'go' ? 'Anywhere in here' : state === 'done' ? 'Waiting for the others' : state === 'early' ? 'That one is on you' : 'Tap when it lights, not before' }),
      );
      const tap = (at: number): void => {
        if (tapSent || early) return;
        tapSent = true;
        sounds.tap();
        act({ t: 'tap', ms: litAt === null ? null : Math.max(0, Math.min(60_000, Math.round(at - litAt))) }, seat);
        paint(false);
      };
      pad.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        tap(Math.min(e.timeStamp || performance.now(), performance.now()));
      });
      pad.addEventListener('keydown', (e) => {
        if (e.key === ' ' || e.key === 'Enter') tap(performance.now());
      });
      return [pad];
    });
    const inn = p.tapped.length + p.falseStarts.length;
    part(foot, ['reflex', go, inn, live], () => [waiting(go || inn ? `${inn} of ${live} have tapped` : 'Any second now')]);
  }

  const liveLocal = (p: QFPub): Seat => ctx.localSeats.find((s) => !p.gone[s]) ?? ctx.localSeats[0]!;

  function paintRhyme(p: QFPub): void {
    const judge = isLocal(p.holder);
    part(main, ['rhyme', p.round, p.holder, p.gone], () =>
      judge
        ? [h('p', { class: 'qf-ask', text: me === null ? `${nameOf(p.holder)} starts. Who ran dry?` : 'You start. Who ran dry?' }), picker(p, (s) => act({ t: 'loser', seat: s }, p.holder))]
        : [person(p.holder, 'starts, then go round the table')],
    );
    part(foot, ['rhyme', p.round, p.holder], () => (judge ? [] : [button('I ran dry', 'primary huge', () => act({ t: 'loser', seat: me! }, me!))]));
  }

  function paintResult(p: QFPub, entering: boolean): void {
    const r = p.result!;
    const losers = losersOf(p);
    const fact =
      r.mini === 'bomb' && r.fuseMs !== null
        ? `The fuse was ${(r.fuseMs / 1000).toFixed(1)} seconds`
        : r.mini === 'buzz' && r.count !== null
          ? `Number ${r.count} is ${isBuzz(r.count, p.buzzN) ? '“Buzz”' : `just ${r.count}`}`
          : '';
    part(main, ['result', p.round, p.water, p.gone], () => [
      h(
        'div',
        { class: `qf-losers${r.penalties.length > 3 ? ' many' : ''}` },
        r.penalties.length === 0 ? h('p', { class: 'qf-ask', text: 'Nobody got burnt' }) : null,
        ...r.penalties.map((x) => {
          const wet = p.water.includes(x.seat);
          const you = x.seat === me;
          const b = h(
            'button',
            { class: `qf-water${wet ? ' on' : ''}`, attrs: { type: 'button', 'aria-pressed': String(wet), 'aria-label': `${nameOf(x.seat)}: water instead` }, on: { click: () => (sounds.pour(), act({ t: 'water', on: !wet }, x.seat)) } },
            wet ? '💧 Water' : 'Water?',
          );
          b.disabled = !isLocal(x.seat) || p.gone[x.seat]!;
          return h(
            'div',
            { class: 'qf-loser' },
            avatar(nameOf(x.seat), x.seat, 'sm'),
            h('div', null, h('b', { class: !you && nameOf(x.seat).split(' ').some((w) => w.length > 8) ? 'long' : '', text: you ? 'You' : nameOf(x.seat) }), h('span', { text: whyText(x.why) })),
            h('strong', { text: p.gone[x.seat] ? 'left' : wet ? 'a glass' : drinkText(x.drink) }),
            isLocal(x.seat) || wet ? b : null,
          );
        }),
      ),
      fact ? h('p', { class: 'qf-fact', text: fact }) : null,
      r.taps.length ? h('ol', { class: 'qf-times', attrs: { 'aria-label': 'Reaction times' } }, ...r.taps.map((t, i) => h('li', null, h('i', { text: String(i + 1) }), h('span', { text: t.seat === me ? 'You' : nameOf(t.seat) }), h('b', { text: `${t.ms} ms` })))) : null,
    ]);
    const mine = losers.length ? losers.find(isLocal) : liveLocal(p);
    part(foot, ['result', p.round, mine ?? null], () => [
      mine === undefined
        ? waiting(losers.length === 1 ? `${nameOf(losers[0]!)} drinks, then the next box` : `${plural(losers.length, 'player')} drink, then the next box`)
        : button(losers.length ? 'Cheers!' : 'Next box', 'primary', () => (losers.length ? sounds.cheers() : sounds.tap(), act({ t: 'next' }, mine)), p.round >= p.rounds ? 'then close the tin' : 'then the next box'),
    ]);
    if (!entering) return;
    if (r.mini === 'bomb') sounds.boom();
    else if (losers.length) sounds.fizzle();
    if (calm() || !losers.length) return;
    head.querySelector('.qf-label')?.animate([{ transform: 'scale(1.18) rotate(-4deg)' }, { transform: 'scale(.97) rotate(1deg)', offset: 0.6 }, { transform: 'none' }], { duration: 340, easing: 'ease-out' });
    const cloud = smoke();
    head.append(cloud);
    cloud.animate([{ transform: 'translate(-50%, 0) scale(.5)', opacity: 0.95 }, { transform: 'translate(-50%, -60%) scale(1.7)', opacity: 0 }], { duration: 900, easing: 'ease-out', fill: 'forwards' }).onfinish = () => cloud.remove();
  }

  function paint(entering: boolean, turned = false): void {
    const p = pub;
    if (!p) return;
    const over = p.phase === 'over';
    root.classList.toggle('over', over);
    closed.hidden = !over;
    if (over) {
      closed.replaceChildren(renderResults({ pub: p, players: ctx.players, localSeats: ctx.localSeats }));
      return;
    }
    root.dataset.phase = p.phase;
    paintHead(p, p.phase === 'result' && p.result!.penalties.length > 0);
    head.querySelector('.qf-label')?.setAttribute('aria-label', MINI_NAMES[p.mini]);
    paintTools();
    if (p.phase === 'intro') paintIntro(p);
    else if (p.phase === 'bomb') paintBomb(p, turned);
    else if (p.phase === 'buzz') paintBuzz(p, turned);
    else if (p.phase === 'clash') paintClash(p, turned);
    else if (p.phase === 'reflex') paintReflex(p);
    else if (p.phase === 'rhyme') paintRhyme(p);
    else paintResult(p, entering);
  }

  return {
    update(view) {
      const p = view.pub;
      const first = pub === null;
      pub = p;
      const pk = `${p.round}:${p.phase}`;
      const tk = `${pk}:${p.counter}`;
      const entering = pk !== phaseKey;
      const turned = tk !== turnKey && !entering;
      if (tk !== turnKey) {
        peek = false;
        armedAt = performance.now() + (p.phase === 'result' ? GUARD_RESULT_MS : GUARD_MS);
      }
      if (entering) {
        stopClock();
        litAt = null;
        tapSent = false;
        main.scrollTop = 0;
        // Somebody else struck it: the flare is for everybody.
        if (!first && p.phase !== 'intro' && p.phase !== 'result' && p.phase !== 'over' && !isLocal(p.holder)) sounds.strike();
        if (p.phase === 'over' && !first) sounds.tin();
      }
      phaseKey = pk;
      turnKey = tk;
      paint(entering, turned);
      if (entering && p.phase === 'bomb') runFuse();
      if (entering && p.phase === 'intro' && !calm()) head.querySelector('.qf-label')?.animate([{ transform: 'translateY(-30px) rotate(-5deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'ease-out' });
      root.classList.toggle('settling', entering && p.phase === 'result');
      if (entering && p.phase === 'result') setTimeout(() => root.classList.remove('settling'), GUARD_RESULT_MS);
    },
    destroy() {
      stopClock();
      root.remove();
    },
  };
}
