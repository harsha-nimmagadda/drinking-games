/** The stall: a sign (whose turn, what just happened), the attraction, and a card that slides up over it. */
import { drinkText, fill, LEVELS, type Drink } from '../../drink';
import { avatar } from '../../party/avatar';
import { seatColor } from '../../party/colors';
import { h, type Child } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import { at, barrelTop, bottle, Bulbs, glass, ring, RIM_BULBS, SHELF_BULBS, svg, WHEEL_BOX, wheelFace, wheelFrame, wheelMark, wheelPointer } from './art';
import {
  bottleOf,
  canPick,
  decider,
  drinkersOf,
  isChallenge,
  LIFT_MS,
  liveSeatsList,
  neighbourSeat,
  rouletteLoadedDrink,
  rouletteSafeDrink,
  spinMs,
  wedgeOf,
  type GlassState,
  type SpinAction,
  type SpinPriv,
  type SpinPub,
  type SpinSettings,
} from './engine';
import { lastLine } from './prizes';
import { renderResults } from './results';
import { sounds } from './sounds';
import { calm, Spinner } from './spinner';
import { WEDGE_BY_ID } from './wedges';

/** Darkness between the lights going out and the bell, and between the bell and the card. */
const DARK_MS = 900;
const BELL_MS = 650;
/** One phone: the next player cannot pick by accident while the last glass is still being put down. */
const LOCK_MS = 700;
/** Look where it stopped before the card slides over it. */
const BEAT_MS = 650;

/** A short buzz where the phone can, and only once somebody has touched the page (browsers log an error before that). */
function buzz(ms: number): void {
  if (!navigator.userActivation?.hasBeenActive) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported */
  }
}

const BOTTLE_TITLE = { drink: 'Bottoms up', truth: 'Truth or drink', dare: 'Dare or drink', both: 'You two' } as const;

/** A word this long only fits a small button in smaller type. */
const longName = (name: string): string => (name.split(' ').some((w) => w.length > 9) ? 'long' : '');

export function createUI(ctx: UICtx<SpinAction, SpinSettings>): GameUI<SpinPub, SpinPriv> {
  const names = ctx.players.map((p) => p.name);
  const nameOf = (s: Seat): string => names[s] ?? `Player ${s + 1}`;
  const solo = ctx.localSeats.length === 1 ? ctx.localSeats[0]! : null;
  const isLocal = (s: Seat | null): boolean => s !== null && ctx.localSeats.includes(s);
  const mode = ctx.settings.mode;

  // ---- fixed parts ----
  const signFace = h('div', { class: 'ss-sign-face' });
  const signMain = h('b');
  const signSub = h('span');
  const sign = h('div', { class: 'ss-sign', attrs: { 'aria-live': 'polite' } }, signFace, h('div', { class: 'ss-sign-text' }, signMain, signSub));
  const twice = h('div', { class: 'ss-twice', attrs: { hidden: '' } }, h('b', { text: '×2' }), h('span', { text: 'next drink' }));
  const stage = h('div', { class: `ss-stage at-${mode}` });
  const foot = h('div', { class: 'ss-foot' });
  const tools = h('div', { class: 'ss-tools' });
  const board = h('div', { class: 'ss-closed', attrs: { hidden: '' } });
  const sheet = h('section', { class: 'ss-sheet', attrs: { hidden: '' } });
  const root = h('div', { class: 'ss' }, sign, stage, board, foot, tools, sheet);
  ctx.mount.replaceChildren(root);

  // ---- state of this screen only ----
  let pub: SpinPub | null = null;
  let seenSpin = -1;
  let lastTurn = -1;
  let waterNext = false;
  let weak = false;
  let locked = false;
  /** Loaded glass: 'dark' while the lights are out, 'bell' until the card comes up. */
  let drama: 'dark' | 'bell' | null = null;
  let beat = false;
  let faceKey = '';
  let ringSeats: Seat[] = [];
  let sheetSig = '';
  let footSig = '';
  let shelfSig = '';
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (ms: number, fn: () => void): void => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  };

  // ---- attractions ----
  const rotor = h('div', { class: 'ss-rotor' });
  const face = svg('ss-face', WHEEL_BOX, '');
  const faceSvg = face.firstElementChild!;
  const mark = svg('ss-mark', WHEEL_BOX, '');
  const markSvg = mark.firstElementChild!;
  const pointer = wheelPointer();
  const lid = svg('ss-ring', WHEEL_BOX, '');
  const lidSvg = lid.firstElementChild!;
  const shelf = h('div', { class: 'ss-shelf' });
  const night = h('div', { class: 'ss-night', attrs: { 'aria-hidden': 'true' } });
  let bulbs: Bulbs;
  let spinner: Spinner | null = null;

  if (mode === 'roulette') {
    bulbs = new Bulbs('shelf', '0 0 360 34', SHELF_BULBS, 6);
    stage.append(h('div', { class: 'ss-cabinet' }, bulbs.el, shelf), night);
  } else {
    const wheel = mode === 'wheel';
    bulbs = new Bulbs('rim', WHEEL_BOX, wheel ? RIM_BULBS : Array.from({ length: 24 }, (_, i) => at(i * 15 + 7.5, 161)), 6);
    rotor.append(...(wheel ? [face, mark] : [bottle()]));
    const disc = h('div', { class: 'ss-disc' }, wheel ? wheelFrame() : barrelTop(), bulbs.el, ...(wheel ? [rotor, pointer] : [lid, rotor]));
    stage.append(disc);
    spinner = new Spinner({
      el: rotor,
      area: disc,
      step: 30,
      offset: wheel ? 15 : 0,
      flapper: wheel ? pointer : undefined,
      onClick: (slow) => (wheel ? sounds.peg(slow) : sounds.roll(slow)),
      onFlick: (flick) => go(flick),
      onWeak: () => {
        weak = true;
        paint();
      },
    });
  }
  stage.append(twice);
  // Names on the barrel are measured: do it again once the font is there.
  void document.fonts?.ready.then(() => {
    if (pub && mode === 'bottle') paintRing(pub);
  });

  const act = (a: SpinAction, seat: Seat): void => ctx.act(a, seat);

  function go(flick?: number): void {
    if (!pub || pub.phase !== 'ready' || !isLocal(pub.actor)) return;
    sounds.whoosh(Math.abs(flick ?? 0.4));
    act(flick === undefined ? { t: 'spin' } : { t: 'spin', flick }, pub.actor);
  }

  /** Where the drawn piece stops: the host's wedge under the pointer, or the bottle's neck at the host's player. */
  function restAngle(p: SpinPub): number {
    if (mode === 'wheel') return -(p.landedIndex ?? 0) * 30 + p.spinJitter;
    return p.target === null ? 0 : (Math.max(0, ringSeats.indexOf(p.target)) * 360) / Math.max(1, ringSeats.length);
  }

  // ---- things that happen once ----

  function onSpin(p: SpinPub): void {
    if (p.phase !== 'spinning') {
      // Joined late (or a slept phone): just show where it stopped.
      if (p.phase === 'resolve') spinner?.rest(restAngle(p));
      return;
    }
    if (mode === 'roulette') {
      sounds.lift();
      if (calm()) {
        if (ctx.mode === 'pass') later(200, () => settled());
        return;
      }
      bulbs.chase(LIFT_MS, 110);
      shelf.children[p.picked ?? 0]?.firstElementChild?.animate(
        [{ transform: 'none' }, { transform: 'translateY(-16%)', offset: 0.18 }, { transform: 'translateY(-16%) rotate(-7deg)', offset: 0.36 }, { transform: 'translateY(-16%) rotate(7deg)', offset: 0.54 }, { transform: 'translateY(-16%) rotate(-7deg)', offset: 0.72 }, { transform: 'translateY(-16%)' }],
        { duration: LIFT_MS + 250, easing: 'ease-in-out', fill: 'none' },
      );
      return;
    }
    if (!calm()) bulbs.chase(spinMs(p.flick), 180);
    spinner!.spin(restAngle(p), p.flick, () => {
      const kind = pub ? wedgeOf(pub)?.kind : undefined;
      if (kind === 'safe' || kind === 'double') sounds.lucky();
      else sounds.land();
      if (!calm()) bulbs.chase(900, 90);
      buzz(40);
      beat = true;
      later(BEAT_MS, () => {
        beat = false;
        paint();
      });
      if (ctx.mode === 'pass') settled();
      paint();
    });
  }

  function settled(): void {
    if (pub?.phase === 'spinning') act({ t: 'settled' }, pub.actor);
  }

  /** The loaded glass: every bulb goes out, silence, one bell, and then the card. */
  function blackout(): void {
    const quick = calm();
    drama = 'dark';
    sounds.lightsOut();
    later(quick ? 200 : DARK_MS, () => {
      drama = 'bell';
      sounds.bell();
      buzz(200);
      paint();
      if (!quick) shelf.children[pub?.loadedGlass ?? 0]?.firstElementChild?.animate([{ transform: 'scale(.7)' }, { transform: 'scale(1.18)', offset: 0.5 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
      later(quick ? 100 : BELL_MS, () => {
        drama = null;
        paint();
      });
    });
  }

  // ---- painting ----

  function paintSign(p: SpinPub, seat: Seat, main: string, sub: string): void {
    signFace.replaceChildren(avatar(nameOf(seat), seat, 'md'));
    if (signMain.textContent !== main) signMain.textContent = main;
    if (signSub.textContent !== sub) signSub.textContent = sub;
    sign.classList.toggle('mine', solo !== null && decider(p) === solo);
  }

  function paintRing(p: SpinPub): void {
    // Seats stay where they are until the turn is over, so the bottle keeps pointing at the right one.
    if (p.phase === 'ready' || ringSeats.length === 0) ringSeats = liveSeatsList(p.n, p.gone);
    const show = p.phase === 'resolve' && !spinner!.spinning;
    lidSvg.innerHTML = ring(
      ringSeats.map((s) => ({ name: nameOf(s), color: seatColor(s), state: p.gone[s] ? 'gone' : show && s === p.target ? 'target' : s === p.actor ? 'spinner' : 'idle' })),
    );
  }

  function paintShelf(p: SpinPub): void {
    const hide = drama === 'dark' ? p.loadedGlass : null;
    const can = p.phase === 'ready' && isLocal(p.actor) && !locked;
    const sig = JSON.stringify([p.glasses, p.takenBy, hide, can, p.picked]);
    if (sig === shelfSig) return;
    shelfSig = sig;
    if (shelf.childElementCount === 0) {
      for (let i = 0; i < 6; i++) {
        shelf.append(
          h('button', {
            class: 'ss-glass',
            attrs: { type: 'button' },
            on: {
              click: () => {
                if (!pub || locked) return;
                act(waterNext ? { t: 'pickGlass', index: i, water: true } : { t: 'pickGlass', index: i }, pub.actor);
              },
            },
          }),
        );
      }
    }
    (p.glasses ?? []).forEach((g, i) => {
      const b = shelf.children[i] as HTMLButtonElement;
      const state: GlassState = hide === i ? 'closed' : g;
      const by = state === 'closed' ? null : (p.takenBy[i] ?? null);
      const key = `${state}:${by}`;
      if (b.dataset.key !== key) {
        b.dataset.key = key;
        b.replaceChildren(glass(i, state), h('span', { class: 'ss-tag', text: state === 'closed' ? '' : state === 'safe' ? 'Safe' : 'Loaded' }), ...(by === null ? [] : [avatar(nameOf(by), by, 'sm')]));
        b.setAttribute('aria-label', state === 'closed' ? `Glass ${i + 1}` : `Glass ${i + 1}, ${state}${by === null ? '' : `, ${nameOf(by)}`}`);
      }
      b.className = `ss-glass ${state}${p.picked === i ? ' picked' : ''}`;
      b.disabled = !can || g !== 'closed';
    });
  }

  function button(text: string, cls: string, onClick: () => void): HTMLButtonElement {
    return h('button', { class: `btn big ${cls}`, text, attrs: { type: 'button' }, on: { click: onClick } });
  }
  const waiting = (text: string): HTMLElement => h('p', { class: 'ss-wait', text });

  function paintFoot(p: SpinPub): void {
    const mine = isLocal(p.actor);
    const sig = JSON.stringify([p.phase, p.actor, mine, weak, waterNext, p.phase === 'over']);
    if (sig === footSig) return;
    footSig = sig;
    foot.hidden = p.phase === 'over';
    if (p.phase !== 'ready') return foot.replaceChildren(waiting(mode === 'roulette' ? 'Bottoms up…' : 'Where will it stop?'));
    if (mode === 'roulette') {
      const rules = ctx.settings.night;
      const odds = `Safe: ${drinkText(rouletteSafeDrink(rules))}. Loaded: ${drinkText(rouletteLoadedDrink(rules))}.`;
      if (!mine) return foot.replaceChildren(waiting(odds));
      return foot.replaceChildren(
        waiting(`Pick a glass. ${odds}`),
        h('button', {
          class: `btn ss-water${waterNext ? ' on' : ''}`,
          text: waterNext ? '💧 Water in your glass' : '💧 Water instead?',
          attrs: { type: 'button', 'aria-pressed': String(waterNext) },
          on: {
            click: () => {
              waterNext = !waterNext;
              sounds.tap();
              paint();
            },
          },
        }),
      );
    }
    const what = mode === 'wheel' ? 'wheel' : 'bottle';
    if (!mine) return foot.replaceChildren(waiting(`${nameOf(p.actor)} is about to spin the ${what}`));
    foot.replaceChildren(waiting(weak ? 'Too gentle! Flick it harder, or press the button.' : `Flick the ${what}, or press the button`), button(`Spin the ${what}`, 'primary', () => go()));
  }

  let toolSig = '';
  function paintTools(p: SpinPub): void {
    tools.hidden = p.phase === 'over';
    const sig = `${p.level}/${p.maxLevel}`;
    if (sig === toolSig) return;
    toolSig = sig;
    const seat = ctx.localSeats[0];
    const nudge = (delta: 1 | -1, text: string, label: string): HTMLElement => {
      const b = h('button', { class: 'btn ss-step', text, attrs: { type: 'button', 'aria-label': label, title: label }, on: { click: () => (sounds.tap(), act({ t: 'level', delta }, seat!)) } });
      b.disabled = seat === undefined || (delta < 0 ? p.level <= 1 : p.level >= p.maxLevel);
      return b;
    };
    tools.replaceChildren(
      nudge(-1, '−', 'Calm down'),
      h('div', { class: 'ss-level', attrs: { 'aria-label': `Level: ${LEVELS[p.level].label}` } }, h('b', { text: LEVELS[p.level].label }), h('span', { class: 'ss-pips' }, ...Array.from({ length: p.maxLevel }, (_, i) => h('i', { class: i < p.level ? 'on' : '' })))),
      nudge(1, '+', 'Turn it up'),
      ...(ctx.requestEnd ? [h('button', { class: 'btn ss-end', text: 'End game', attrs: { type: 'button' }, on: { click: ctx.requestEnd } })] : []),
    );
  }

  // ---- the card ----

  function cardText(p: SpinPub, template: string): string {
    const side = (d: -1 | 1) => nameOf(neighbourSeat(p.n, p.gone, p.actor, d));
    // The amount is scaled (and doubled) already.
    const text = template.replace(/\{drink\}/g, p.cardDrink ? drinkText(p.cardDrink) : 'nothing').replace(/\{left\}/g, side(-1)).replace(/\{right\}/g, side(1));
    const out = fill(text, { names, actor: p.actor, target: p.target ?? undefined, rules: ctx.settings.night });
    return out.charAt(0).toUpperCase() + out.slice(1);
  }

  const sips = (d: Drink): string => (d.k === 'finish' ? 'finishes the glass' : `drinks ${drinkText(d)}`);

  function drinkerRow(p: SpinPub, seat: Seat, drink: Drink, small: boolean): HTMLElement {
    const water = p.water.includes(seat);
    const can = isLocal(seat);
    const toggle = () => {
      sounds.tap();
      act({ t: 'water', on: !water }, seat);
    };
    if (small) {
      const b = h('button', { class: `ss-mini${water ? ' water' : ''}`, attrs: { type: 'button', 'aria-pressed': String(water), 'aria-label': `${nameOf(seat)}: water instead` }, on: { click: toggle } }, avatar(nameOf(seat), seat, 'sm'), h('span', { class: longName(nameOf(seat)), text: nameOf(seat) }), h('i', { text: water ? '💧' : '' }));
      b.disabled = !can;
      return b;
    }
    return h(
      'div',
      { class: `ss-drinker${water ? ' water' : ''}` },
      avatar(nameOf(seat), seat, 'md'),
      h('span', { class: 'ss-drinker-text' }, h('b', { text: nameOf(seat) }), h('span', { text: water ? 'has water instead' : sips(drink) })),
      can ? h('button', { class: `btn ss-water${water ? ' on' : ''}`, text: water ? 'Undo' : '💧 Water', attrs: { type: 'button', 'aria-label': water ? `${nameOf(seat)}: no water after all` : `${nameOf(seat)}: water instead` }, on: { click: toggle } }) : null,
    );
  }

  function paintSheet(p: SpinPub): void {
    const open = p.phase === 'resolve' && !spinner?.spinning && !beat && !drama;
    if (!open) {
      sheet.hidden = true;
      sheetSig = '';
      return;
    }
    const sig = JSON.stringify([p.spinSeq, p.cardId, p.target, p.pickedTarget, p.water, p.gone, p.loadedGlass]);
    if (sig === sheetSig) return;
    const fresh = sheet.hidden;
    sheetSig = sig;

    const seat = decider(p)!;
    const mine = isLocal(seat);
    const wedge = wedgeOf(p);
    const card = bottleOf(p);
    const picking = wedge?.kind === 'pick' && p.pickedTarget === null;
    const dry = wedge?.kind === 'safe' || wedge?.kind === 'double';
    const challenge = isChallenge(p);
    const drinkers = picking ? [] : drinkersOf(p);
    const drink = p.cardDrink ?? { k: 'sip', n: 2 };
    const wets = drinkers.filter((s) => !p.water.includes(s));

    const title = wedge ? wedge.label : card ? BOTTLE_TITLE[card.kind] : 'Loaded!';
    const text = wedge ? wedge.text : card ? card.text.replace(/^(Truth|Dare) or drink, \{b\}: /, '{b}, ') : `Glass ${(p.loadedGlass ?? 0) + 1} was the loaded one, {a}. That means {drink}!`;

    const body: Child[] = [h('p', { class: 'ss-card-text', text: cardText(p, text) })];
    if (p.doubled) body.push(h('p', { class: 'ss-doubled', text: 'Doubled by the wheel' }));
    if (picking) {
      const seats = ctx.players.filter((x) => canPick(p, x.seat));
      body.push(
        h('p', { class: 'ss-ask', text: mine ? `${solo === seat ? 'You choose' : `${nameOf(seat)} chooses`}: who drinks ${drinkText(drink)}?` : `${nameOf(seat)} is choosing who drinks ${drinkText(drink)}` }),
        mine
          ? h(
              'div',
              { class: 'ss-picker' },
              ...seats.map((x) => h('button', { class: 'ss-pick', attrs: { type: 'button' }, on: { click: () => (sounds.tap(), act({ t: 'pickTarget', target: x.seat }, seat)) } }, avatar(x.name, x.seat, 'sm'), h('span', { class: longName(x.name), text: x.name }))),
            )
          : null,
      );
    } else if (drinkers.length > 0) {
      const small = drinkers.length > (challenge ? 1 : 2);
      if (small) {
        const each = drink.k === 'finish' ? 'all finish the glass' : `${drinkText(drink)} each`;
        const line = `${challenge ? `If not, ${each}` : each.charAt(0).toUpperCase() + each.slice(1)}.`;
        body.push(h('p', { class: 'ss-ask', text: drinkers.some(isLocal) ? `${line} Tap a name for water` : line }));
      } else if (challenge) body.push(h('p', { class: 'ss-ask', text: 'And if not:' }));
      body.push(h('div', { class: small ? 'ss-minis' : 'ss-drinkers' }, ...drinkers.map((s) => drinkerRow(p, s, drink, small))));
    }

    const buttons: HTMLElement[] = [];
    if (!mine) buttons.push(waiting(picking ? 'Any second now' : `Waiting for ${nameOf(seat)}`));
    else if (challenge) {
      buttons.push(
        button(card?.kind === 'truth' ? 'Answered!' : 'Did it!', 'good', () => (sounds.lucky(), act({ t: 'done' }, seat))),
        button(wets.length === 0 ? 'Take water' : drink.k === 'finish' ? 'Finish drink' : drinkers.length > 1 ? 'Both drink' : `Drink ${drinkText(drink)}`, 'primary', () => (sounds.cheers(), act({ t: 'refuse' }, seat))),
      );
    } else if (dry) buttons.push(button('Next player', 'primary', () => (sounds.tap(), act({ t: 'confirm' }, seat))));
    else if (!picking) buttons.push(button(mode === 'roulette' ? 'Cheers! Refill the shelf' : 'Cheers!', 'primary', () => (sounds.cheers(), act({ t: 'confirm' }, seat))));

    sheet.className = `ss-sheet${dry ? ' dry' : ''}${p.loadedGlass !== null ? ' loaded' : ''}`;
    const scroll = h('div', { class: 'ss-card-body', attrs: { 'aria-live': 'polite' } }, ...body);
    sheet.replaceChildren(h('h3', { class: 'ss-card-title', text: title }), scroll, ...(buttons.length ? [h('div', { class: 'ss-card-foot' }, ...buttons)] : []));
    sheet.hidden = false;
    if (fresh && !calm()) sheet.animate([{ transform: 'translateY(105%)' }, { transform: 'translateY(-2.5%)', offset: 0.72 }, { transform: 'none' }], { duration: 360, easing: 'ease-out' });
  }

  // ---- everything ----

  function paint(): void {
    const p = pub;
    if (!p) return;
    const spinning = p.phase === 'spinning' || !!spinner?.spinning;
    const over = p.phase === 'over';
    root.classList.toggle('over', over);
    root.classList.toggle('lights-out', drama === 'dark');
    root.classList.toggle('loaded', p.loadedGlass !== null);
    bulbs.off(p.loadedGlass !== null);
    stage.hidden = over;
    board.hidden = !over;

    if (over) {
      sheet.hidden = true;
      paintSign(p, p.last?.seat ?? p.actor, 'The stall is closed', p.last ? lastLine(p.last, liveSeatsList(p.n, p.gone).length, nameOf) : 'Thanks for playing');
      board.replaceChildren(renderResults({ pub: p, players: ctx.players, localSeats: ctx.localSeats }));
      paintFoot(p);
      paintTools(p);
      return;
    }

    if (mode === 'wheel') {
      const key = (p.wheel ?? []).join();
      if (key !== faceKey) {
        faceKey = key;
        faceSvg.innerHTML = wheelFace((p.wheel ?? []).map((id) => WEDGE_BY_ID.get(id)?.label ?? ''));
      }
      const lit = p.phase === 'resolve' && !spinning && p.landedIndex !== null;
      markSvg.innerHTML = lit ? wheelMark(p.landedIndex!) : '';
    } else if (mode === 'bottle') paintRing(p);
    else paintShelf(p);
    // Would give the spin away: a double is used up the moment the host knows the wedge.
    if (!spinning) twice.hidden = !p.doubleNext;
    spinner?.enable(p.phase === 'ready' && isLocal(p.actor));

    const who = nameOf(p.actor);
    const you = solo === p.actor;
    const thing = mode === 'roulette' ? 'pick' : 'spin';
    if (p.phase === 'ready') {
      const intro = mode === 'roulette' ? 'Six glasses, one of them loaded' : mode === 'wheel' ? 'Step right up' : 'Who will it point at?';
      paintSign(p, p.actor, you ? `Your ${thing}` : `${who}’s ${thing}`, p.last ? lastLine(p.last, liveSeatsList(p.n, p.gone).length, nameOf) : intro);
    } else if (spinning || drama === 'dark') {
      paintSign(p, p.actor, you ? `Your ${thing}` : `${who}’s ${thing}`, mode === 'roulette' ? `Glass ${(p.picked ?? p.loadedGlass ?? 0) + 1}. Is it loaded?` : 'Round and round it goes');
    } else if (mode === 'bottle') {
      const t = p.target ?? p.actor;
      paintSign(p, t, solo === t ? 'It points at you!' : `It points at ${nameOf(t)}!`, you ? 'You spun it' : `${who} spun it`);
    } else {
      paintSign(p, p.actor, you ? `Your ${thing}` : `${who}’s ${thing}`, mode === 'wheel' ? `Landed on “${wedgeOf(p)?.label ?? ''}”` : `Glass ${(p.loadedGlass ?? 0) + 1} was loaded!`);
    }
    paintFoot(p);
    paintTools(p);
    paintSheet(p);
  }

  return {
    update(view) {
      const p = view.pub;
      const first = pub === null;
      const prev = pub;
      pub = p;
      if (p.phase === 'ready') weak = prev?.phase === 'ready' && prev.turnCount === p.turnCount && weak;
      if (p.turnCount !== lastTurn) {
        lastTurn = p.turnCount;
        waterNext = false;
        // A safe glass has just been put back.
        if (!first && mode === 'roulette' && p.last?.glass != null && !p.last.loaded) {
          sounds.safe();
          if (ctx.mode === 'pass' && p.phase === 'ready') {
            locked = true;
            later(LOCK_MS, () => {
              locked = false;
              paint();
            });
          }
        }
      }
      if (mode === 'roulette' && p.loadedGlass !== null && prev && prev.loadedGlass === null) blackout();
      if (p.loadedGlass === null) drama = null;
      if (p.spinSeq !== seenSpin) {
        seenSpin = p.spinSeq;
        if (mode === 'bottle') paintRing(p);
        if (mode === 'wheel' || mode === 'bottle' || p.phase === 'spinning') {
          paint(); // the wheel must show the right wedges before it starts to turn
          onSpin(p);
        }
      } else if (p.phase === 'ready' && spinner?.spinning) spinner.rest(0); // called off mid-spin
      paint();
    },
    destroy() {
      for (const t of timers) clearTimeout(t);
      timers.clear();
      spinner?.destroy();
      bulbs.stop();
      root.remove();
    },
  };
}
