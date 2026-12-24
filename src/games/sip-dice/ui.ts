/** The play screen: a cover (who rolls, who is the Boss), the table with the dice, the cover lines, and one decision. */
import { drinkText, fill } from '../../drink';
import { avatar } from '../../party/avatar';
import { TextEntry } from '../../party/kit';
import { openModal } from '../../ui/dialog';
import { h, type Child } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import { hat } from './art';
import { calm, Dice, Thrower } from './dice';
import { drinkersOf, neighbour, RULE_MAX, sips, type SipAction, type SipPriv, type SipPub, type SipSettings } from './engine';
import { DARE_BY_ID, RULE_IDEAS } from './prompts';
import { renderResults } from './results';
import { sounds } from './sounds';
import { cheatRows, linesOf, type Who } from './text';

const HAT_MS = 720;
/** A word this long only fits a small button in smaller type. */
const longName = (name: string): string => (name.split(' ').some((w) => w.length > 9) ? 'long' : '');

export function createUI(ctx: UICtx<SipAction, SipSettings>): GameUI<SipPub, SipPriv> {
  const names = ctx.players.map((p) => p.name);
  const nameOf = (s: Seat): string => names[s] ?? `Player ${s + 1}`;
  const me = ctx.localSeats.length === 1 ? ctx.localSeats[0]! : null;
  const who: Who = { nameOf, me };
  const isLocal = (s: Seat): boolean => ctx.localSeats.includes(s);

  // ---- fixed parts ----
  const dice = new Dice();
  const title = h('div', { class: 'sd-title', attrs: { 'aria-live': 'polite' } });
  const boss = h('div', { class: 'sd-boss' });
  const cover = h('div', { class: 'sd-cover' }, title, boss);
  const hint = h('p', { class: 'sd-hint' });
  const table = h('div', { class: 'sd-table' }, dice.el, hint);
  const lines = h('div', { class: 'sd-lines', attrs: { 'aria-live': 'polite' } });
  const panel = h('div', { class: 'sd-panel' });
  const foot = h('div', { class: 'sd-foot' });
  const tools = h('div', { class: 'sd-tools' });
  const side = h('aside', { class: 'sd-side' });
  const closed = h('div', { class: 'sd-closed', attrs: { hidden: '' } });
  const root = h('div', { class: 'sd' }, cover, table, lines, panel, foot, tools, side, closed);
  ctx.mount.replaceChildren(root);

  // ---- state of this screen only ----
  let pub: SipPub | null = null;
  let seenRolls: number | null = null;
  /** The Boss as drawn: the hat may still be in the air. */
  let shownBoss: Seat | null = null;
  let flight: { ghost: HTMLElement; anim: Animation } | null = null;
  let dir: 1 | -1 = 1;
  let handKey = -1;
  let give: number[] = [];
  let given: Seat[] = [];
  let pointing = false;
  let idea = Math.floor(Math.random() * RULE_IDEAS.length);
  const sig = new Map<HTMLElement, string>();
  /** Rebuild a part only when what it shows has changed (updates come often, taps must not get lost). */
  const part = (el: HTMLElement, key: unknown, build: () => Child[]): boolean => {
    const k = JSON.stringify(key);
    if (sig.get(el) === k) return false;
    sig.set(el, k);
    el.replaceChildren();
    for (const c of build()) if (c) el.append(c);
    return true;
  };

  const ruleEntry = new TextEntry({ max: RULE_MAX, placeholder: 'Your house rule', submitText: 'Make it law', onSubmit: (text) => pub && act({ t: 'rule', text }) });
  const act = (a: SipAction, seat: Seat = pub!.actor): void => ctx.act(a, seat);
  const canRoll = (): boolean => !!pub && (pub.phase === 'boss' || pub.phase === 'roll') && isLocal(pub.actor) && !dice.rolling && !flight;

  const thrower = new Thrower(table, (d) => roll(d));
  function roll(d: 1 | -1 = 1): void {
    if (!canRoll()) return;
    dir = d;
    act({ t: 'roll' });
  }

  function button(text: string, cls: string, onClick: () => void, sub?: string): HTMLButtonElement {
    return h('button', { class: `btn big ${cls}`, attrs: { type: 'button' }, on: { click: onClick } }, h('span', { text }), sub ? h('small', { text: sub }) : null);
  }
  const waiting = (text: string): HTMLElement => h('p', { class: 'sd-wait', text });

  // ---- things that happen once ----

  function landed(): void {
    const p = pub;
    if (!p?.last) return;
    if (p.boss !== shownBoss && p.boss !== null) {
      fly(p.boss);
      return;
    }
    announce(p);
    paint();
  }

  function announce(p: SipPub): void {
    const ids = p.last!.effects.map((e) => e.id);
    if (ids.includes('coup') || ids.includes('crown')) sounds.coup();
    else if (ids.includes('dud')) sounds.dud();
    else if (ids.includes('miss')) sounds.tap();
    else sounds.sting();
  }

  /** The hat leaves the old Boss (or the peg) and lands on the new one. */
  function fly(to: Seat): void {
    const from = boss.querySelector('.sd-hat');
    paintTitle(pub!, to);
    const target = title.querySelector('.avatar');
    if (calm() || !from || !target) {
      shownBoss = to;
      sounds.hat();
      announce(pub!);
      paint();
      return;
    }
    const a = from.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    const box = root.getBoundingClientRect();
    const ghost = hat('sd-hat sd-ghost');
    Object.assign(ghost.style, { left: `${a.left - box.left}px`, top: `${a.top - box.top}px`, width: `${a.width}px` });
    root.append(ghost);
    (from as HTMLElement).style.visibility = 'hidden';
    const dx = b.left + b.width / 2 - (a.left + a.width / 2);
    const dy = b.top - (a.top + a.height * 0.62);
    sounds.whoosh();
    const anim = ghost.animate(
      [
        { transform: 'none', easing: 'cubic-bezier(.3,0,.6,1)' },
        { transform: `translate(${dx * 0.45}px, ${dy + 70}px) rotate(-200deg) scale(1.5)`, offset: 0.5, easing: 'cubic-bezier(.4,0,.7,1)' },
        { transform: `translate(${dx}px, ${dy}px) rotate(-360deg)` },
      ],
      { duration: HAT_MS, fill: 'forwards' },
    );
    flight = { ghost, anim };
    anim.onfinish = () => {
      sounds.hat();
      endFlight();
      if (!pub) return;
      shownBoss = pub.boss;
      announce(pub);
      paint();
    };
  }
  function endFlight(): void {
    if (!flight) return;
    flight.anim.onfinish = null;
    flight.anim.cancel();
    flight.ghost.remove();
    flight = null;
  }

  // ---- painting ----

  function paintTitle(p: SipPub, seat: Seat): void {
    const you = seat === me;
    const rolls = dice.rolling || p.phase === 'boss' || p.phase === 'roll';
    const name = you ? (rolls ? 'You' : 'Your') : nameOf(seat);
    part(title, [seat, rolls, seat === shownBoss], () => [
      avatar(nameOf(seat), seat, 'md'),
      h('div', { class: 'sd-title-text' }, h('b', { class: name.length > 9 ? (name.length > 15 ? 'xlong' : 'long') : '', text: you && !rolls ? 'Your' : name }), h('span', { text: rolls ? (you ? 'roll now' : 'rolls') : you ? 'roll' : 'rolled' })),
    ]);
  }

  function paintBoss(p: SipPub): void {
    const b = shownBoss !== null && !p.gone[shownBoss] ? shownBoss : null;
    const drew = part(boss, [b, me], () => [
      h('span', { class: 'sd-boss-tag', text: 'The Boss' }),
      h('span', { class: `sd-boss-head${b === null ? ' peg' : ''}` }, hat(), b === null ? null : avatar(nameOf(b), b, 'md')),
      h('b', { class: b !== null ? longName(nameOf(b)) : '', text: b === null ? 'Nobody yet' : b === me ? 'You' : nameOf(b) }),
    ]);
    if (drew && b !== null && !calm()) boss.querySelector('.sd-hat')?.animate([{ transform: 'translateY(-34px) rotate(-14deg)' }, { transform: 'translateY(3px)', offset: 0.7 }, { transform: 'none' }], { duration: 260, easing: 'ease-in' });
  }

  function cheat(p: SipPub, own = false): HTMLElement {
    const ids = new Set(p.last && !dice.rolling ? p.last.effects.map((e) => e.id) : []);
    return h(
      'div',
      { class: 'sd-cheat' },
      own ? h('h3', { text: 'The rules' }) : null,
      h(
        'ul',
        null,
        ...cheatRows(ctx.settings).map((r) => {
          const hit = r.ids.some((i) => ids.has(i));
          return h('li', { class: hit ? 'hit' : '' }, h('b', { text: r.roll }), h('span', null, r.text, hit ? h('em', { text: ' Just rolled' }) : null));
        }),
      ),
      h('p', { text: 'Keep rolling while something happens, up to four times.' }),
      p.rules.length ? h('div', { class: 'sd-laws' }, h('h4', { text: 'House rules tonight' }), h('ol', null, ...p.rules.map((r) => h('li', { text: r })))) : null,
    );
  }

  function openRules(): void {
    sounds.tap();
    if (pub) openModal({ title: ctx.settings.ruleSet === 'hardcore' ? 'The rules: Hardcore' : 'The rules', body: [cheat(pub)], transient: true });
  }

  function paintTools(p: SipPub): void {
    part(tools, [p.rules.length, thrower.asks], () => [
      h('button', { class: 'btn', text: p.rules.length ? `Rules +${p.rules.length}` : 'Rules', attrs: { type: 'button' }, on: { click: openRules } }),
      thrower.asks ? h('button', { class: 'btn', text: 'Shake it', attrs: { type: 'button' }, on: { click: () => void thrower.ask().then(paint) } }) : null,
      ctx.requestEnd ? h('button', { class: 'btn sd-end', text: 'End game', attrs: { type: 'button' }, on: { click: ctx.requestEnd } }) : null,
    ]);
  }

  function paintLines(p: SipPub, busy: boolean): void {
    const last = p.last;
    const fresh = part(lines, [busy, p.rolls, last?.effects, last?.committed, p.phase === 'pick', p.gone], () => {
      if (busy || !last) return [];
      return linesOf(p, ctx.settings, who)
        .slice(0, 3)
        .map((l) => h('div', { class: `sd-line${l.drink ? ' drink' : ''}` }, h('b', { text: l.head }), h('span', { text: l.text })));
    });
    if (fresh && !busy && !calm()) {
      Array.from(lines.children).forEach((el, i) => el.animate([{ transform: 'scale(1.55) rotate(-3deg)', opacity: 0 }, { transform: 'scale(.97)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 230, delay: i * 110, easing: 'ease-in', fill: 'backwards' }));
    }
    lines.classList.toggle('old', p.phase === 'roll' || p.phase === 'boss');
  }

  function paintDrinkers(p: SipPub): void {
    const seats = drinkersOf(p);
    part(panel, ['drink', p.rolls, seats, p.water], () => {
      if (!seats.length) return [];
      const few = seats.length < 3;
      return [
        few || !seats.some(isLocal) ? null : h('p', { class: 'sd-ask small', text: me === null ? 'Tap a name for water instead' : 'Tap your name for water instead' }),
        h(
          'div',
          { class: `sd-people${few ? ' few' : ''}` },
          ...seats.map((s) => {
            const wet = p.water.includes(s);
            const b = h(
              'button',
              { class: `sd-person${wet ? ' on' : ''}`, attrs: { type: 'button', 'aria-pressed': String(wet), 'aria-label': `${nameOf(s)}: water instead` }, on: { click: () => (sounds.pour(), act({ t: 'water', on: !wet }, s)) } },
              avatar(nameOf(s), s, 'sm'),
              h('span', { class: longName(nameOf(s)), text: s === me ? 'You' : nameOf(s) }),
              h('i', { text: wet ? (few ? '💧 Water' : '💧') : few && isLocal(s) ? 'Water?' : '' }),
            );
            b.disabled = !isLocal(s);
            return b;
          }),
        ),
      ];
    });
  }

  function paintHandout(p: SipPub, total: number, mine: boolean): void {
    if (handKey !== p.rolls || give.length !== p.n || given.some((s) => p.gone[s])) {
      handKey = p.rolls;
      give = Array<number>(p.n).fill(0);
      given = [];
    }
    const left = total - given.length;
    part(panel, ['hand', p.rolls, give, mine, p.gone], () => [
      h('p', { class: 'sd-ask', text: mine ? (left ? `Tap a name for each sip: ${left} left` : 'All handed out') : `${nameOf(p.actor)} is handing out ${drinkText({ k: 'sip', n: total })}` }),
      mine
        ? h(
            'div',
            { class: 'sd-people' },
            ...ctx.players
              .filter((x) => x.seat !== p.actor && !p.gone[x.seat])
              .map((x) => {
                const n = give[x.seat]!;
                const b = h(
                  'button',
                  { class: `sd-person${n ? ' on' : ''}`, attrs: { type: 'button', 'aria-label': `${x.name}: ${drinkText({ k: 'sip', n })}` }, on: { click: () => (sounds.tap(), give[x.seat]!++, given.push(x.seat), paint()) } },
                  avatar(x.name, x.seat, 'sm'),
                  h('span', { class: longName(x.name), text: x.name }),
                  h('i', { text: n ? `+${n}` : '' }),
                );
                b.disabled = left === 0;
                return b;
              }),
          )
        : null,
    ]);
    part(foot, ['hand', left, total, mine], () => {
      if (!mine) return [waiting('Hold on to your glass')];
      const undo = button('Undo', '', () => (sounds.tap(), given.length && give[given.pop()!]!--, paint()));
      const go = button(left ? `${left} left` : 'Hand them out', 'primary', () => act({ t: 'handout', give: give.slice() }));
      undo.disabled = given.length === 0;
      go.disabled = left > 0;
      return [undo, go];
    });
  }

  function paintPick(p: SipPub, mine: boolean): void {
    const pend = p.pending!;
    const name = nameOf(p.actor);
    if (pend.k === 'handout') return paintHandout(p, pend.total, mine);
    if (pend.k === 'social') {
      const one = drinkText(sips(2, ctx.settings));
      part(panel, ['nine', p.rolls, pointing, mine, p.gone], () => [
        h('p', { class: 'sd-ask', text: !mine ? `${name} decides who drinks` : pointing ? `Who drinks ${one}?` : 'Your call' }),
        mine && pointing
          ? h(
              'div',
              { class: 'sd-people' },
              ...ctx.players
                .filter((x) => x.seat !== p.actor && !p.gone[x.seat])
                .map((x) => h('button', { class: 'sd-person', attrs: { type: 'button' }, on: { click: () => act({ t: 'point', to: x.seat }) } }, avatar(x.name, x.seat, 'sm'), h('span', { class: longName(x.name), text: x.name }))),
            )
          : null,
      ]);
      part(foot, ['nine', p.rolls, pointing, mine], () => {
        if (!mine) return [waiting('Hold on to your glass')];
        if (pointing) return [button('Back', '', () => ((pointing = false), sounds.tap(), paint()))];
        return [button('Everyone', 'primary', () => act({ t: 'social' }), `${drinkText(sips(1, ctx.settings))} each`), button('One player', 'dark', () => ((pointing = true), sounds.tap(), paint()), one)];
      });
      return;
    }
    if (pend.k === 'snake') {
      part(panel, ['snake', p.rolls, mine], () => [
        h('p', { class: 'sd-ask', text: mine ? 'Make a rule for the whole table' : `${name} is writing a house rule` }),
        mine ? ruleEntry.el : null,
        mine
          ? h('button', {
              class: 'btn sd-idea',
              text: 'Give me an idea',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  idea = (idea + 1) % RULE_IDEAS.length;
                  ruleEntry.input.value = RULE_IDEAS[idea]!;
                  ruleEntry.input.dispatchEvent(new Event('input'));
                  sounds.tap();
                },
              },
            })
          : null,
      ]);
      part(foot, ['snake', mine, pend.dare], () => (mine ? (pend.dare ? [button('Draw a dare instead', 'dark', () => act({ t: 'dare' }))] : []) : [waiting('No objections, please')]));
      return;
    }
    const card = DARE_BY_ID.get(pend.id);
    const side = (d: 1 | -1) => nameOf(neighbour(p.n, p.gone, p.actor, d) ?? p.actor);
    const raw = (card?.text ?? '').replace(/^\{a\}: /, '').replace(/\{left\}/g, side(-1)).replace(/\{right\}/g, side(1)).replace(/\{drink\}/g, drinkText(pend.drink));
    const text = fill(raw, { names, actor: p.actor, target: pend.target ?? undefined, rules: ctx.settings.night });
    part(panel, ['dare', pend, mine], () => [h('div', { class: 'sd-dare' }, h('b', { text: p.actor === me ? 'Your dare' : `A dare for ${name}` }), h('p', { text: text.charAt(0).toUpperCase() + text.slice(1) }))]);
    part(foot, ['dare', pend, mine], () => (mine ? [button('Did it', 'primary', () => (sounds.cheers(), act({ t: 'dareDone' }))), button('No way', 'dark', () => act({ t: 'dareDrink' }), drinkText(pend.drink))] : [waiting(`Waiting for ${name}`)]));
  }

  function paint(): void {
    const p = pub;
    if (!p) return;
    const over = p.phase === 'over';
    root.classList.toggle('over', over);
    closed.hidden = !over;
    if (over) {
      closed.replaceChildren(renderResults({ pub: p, players: ctx.players, localSeats: ctx.localSeats }));
      return;
    }
    const busy = dice.rolling || !!flight;
    const mine = isLocal(p.actor);
    root.classList.toggle('picking', !busy && p.phase === 'pick');
    // While the dice are in the air it is still the thrower's show.
    if (!flight) paintTitle(p, busy || p.phase === 'result' || p.phase === 'pick' ? (p.last?.roller ?? p.actor) : p.actor);
    if (!busy) paintBoss(p);
    paintLines(p, busy);
    paintTools(p);
    thrower.enabled = canRoll();
    table.classList.toggle('grab', thrower.enabled);
    const mayRoll = p.phase === 'boss' || p.phase === 'roll';
    hint.textContent = busy ? '' : mayRoll ? (mine ? 'Swipe the dice to throw' : '') : p.last ? `${p.last.dice[0]} + ${p.last.dice[1]} = ${p.last.dice[0] + p.last.dice[1]}` : '';
    part(side, [busy, p.last?.effects, p.rules], () => [cheat(p, true)]);

    if (busy) {
      part(panel, ['busy'], () => []);
      part(foot, ['busy'], () => []);
      return;
    }
    if (p.phase === 'pick' && p.pending) return paintPick(p, mine);
    if (p.phase === 'result') {
      paintDrinkers(p);
      const n = drinkersOf(p).length;
      const crown = p.last?.kind === 'boss';
      part(foot, ['result', p.rolls, p.last?.committed, mine, n], () => [
        mine
          ? button(crown ? 'Start the game' : n ? 'Cheers!' : p.pending ? 'Decide' : 'Go on', 'primary', () => (n ? sounds.cheers() : sounds.tap(), act({ t: 'ok' })))
          : waiting(`Waiting for ${nameOf(p.actor)}`),
      ]);
      return;
    }
    part(panel, ['roll', p.last === null], () => (p.last ? [] : [h('p', { class: 'sd-ask', text: 'First to roll a 3 takes the hat' })]));
    part(foot, ['roll', p.actor, p.phase, p.streak > 0], () => [mine ? button(p.phase === 'boss' ? 'Roll for the hat' : p.streak > 0 ? 'Roll again' : 'Roll', 'primary', () => roll()) : waiting(`${nameOf(p.actor)} has the dice`)]);
  }

  return {
    update(view) {
      const p = view.pub;
      pub = p;
      if (p.phase === 'over') {
        dice.stop();
        endFlight();
      } else if (seenRolls === null) {
        // Fresh screen, or back after a reload: show where things stand.
        shownBoss = p.boss;
        if (p.last) dice.show(p.last.dice);
      } else if (p.rolls !== seenRolls && p.last) {
        endFlight();
        pointing = false;
        dice.throw(p.last.dice, dir, landed);
        dir = 1;
      } else if (!dice.rolling && !flight && p.boss !== shownBoss) shownBoss = p.boss; // the Boss left
      seenRolls = p.rolls;
      paint();
    },
    destroy() {
      dice.stop();
      endFlight();
      thrower.destroy();
      root.remove();
    },
  };
}
