/**
 * Play screen: an oak table. Fixed areas (`top`, `bench`, `say`, `main`, `side`, `foot`) that theme.css arranges for
 * upright and sideways phones. The screen is rebuilt when the view changes; `fresh` marks a new step, the only time
 * anything moves, so a water swap or a player leaving never replays an animation.
 */
import { LEVELS, type Level } from '../../drink';
import { avatar, bigButton, TextEntry } from '../../party/kit';
import { openModal, type ModalHandle } from '../../ui/dialog';
import { h, type Child } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import { candle, crowns, Tankard, token } from './art';
import { boardBody } from './board';
import { cardName, faceSvg, flipCard } from './cards';
import { hostSeat, mateGroup, RULE_MAX, waitSeat, type Pending, type RorAction, type RorPriv, type RorPub, type RorSettings } from './engine';
import { renderResults } from './results';
import { Ring } from './ring';
import { RULE_BY_ID, type RuleDef } from './rules';
import { sounds } from './sounds';
import { drinks, ideas, joinNames, lastLine, plural, ruleText } from './text';

const calm = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Smaller type for names with long words, so they stay in one piece. */
const nameSize = (name: string): string => {
  const longest = Math.max(...name.split(/[\s-]+/).map((w) => Array.from(w).length));
  return longest > 9 ? ' long' : longest > 7 ? ' mid' : '';
};

const kindOf = (ruleId: string | undefined) => (ruleId ? RULE_BY_ID.get(ruleId)?.kind : undefined);

export function createUI(ctx: UICtx<RorAction, RorSettings>): GameUI<RorPub, RorPriv> {
  const me = ctx.mode !== 'pass' && ctx.localSeats.length === 1 ? ctx.localSeats[0]! : null;
  const nameOf = (s: Seat): string => ctx.players[s]?.name ?? `Player ${s + 1}`;
  const nameYou = (s: Seat): string => (s === me ? `${nameOf(s)} (you)` : nameOf(s));

  const top = h('div', { class: 'rr-top' });
  const bench = h('div', { class: 'rr-bench', attrs: { role: 'list', 'aria-label': 'Players' } });
  const say = h('div', { class: 'rr-say', attrs: { role: 'status' } });
  const main = h('div', { class: 'rr-main' });
  const side = h('div', { class: 'rr-side' });
  const foot = h('div', { class: 'rr-foot' });
  const root = h('div', { class: 'rr' }, top, bench, say, main, side, foot);
  ctx.mount.replaceChildren(root);

  const cup = new Tankard();
  const cupLabel = h('span', { class: 'rr-cup-label' });
  cup.el.append(cupLabel);
  const ring = new Ring(cup, { hover: () => sounds.touch(), pull: (at) => pull(at) });

  let pub: RorPub | null = null;
  let stepKey = '';
  let sig = '';
  /** "Who was the last thumb?" is open on this phone. */
  let asking: 'thumb' | 'quiz' | null = null;
  let board: ModalHandle | null = null;

  const entry = new TextEntry({
    max: RULE_MAX,
    placeholder: 'Your house rule',
    submitText: 'Carve it',
    autocomplete: true,
    onSubmit: (text) => act({ t: 'rule', text }),
  });

  // ---- who may do what ------------------------------------------------------------------------

  const isLocal = (s: Seat): boolean => ctx.localSeats.includes(s);
  /** The seat on this phone that may settle the current step: the drawer, or the host standing in for them. */
  function resolver(p: RorPub): Seat | null {
    if (isLocal(p.actor) && !p.gone[p.actor]) return p.actor;
    const host = hostSeat(p);
    return isLocal(host) ? host : null;
  }
  const act = (a: RorAction): void => {
    const seat = pub && resolver(pub);
    if (seat !== null) ctx.act(a, seat);
  };
  const pull = (at: number): void => {
    if (pub?.phase === 'draw' && isLocal(pub.actor)) ctx.act({ t: 'draw', at }, pub.actor);
  };

  // ---- pieces ---------------------------------------------------------------------------------

  function fill(el: HTMLElement, nodes: Child[]): void {
    el.replaceChildren();
    for (const n of nodes) if (n) el.append(n);
    el.hidden = el.childElementCount === 0;
  }
  const headline = (text: string, sub = ''): Child[] => [h('p', { class: `rr-line${text.length > 34 ? ' small' : ''}`, text }), sub ? h('p', { class: 'rr-sub', text: sub }) : null];
  const button = (text: string, onClick: () => void, sub = ''): HTMLElement => bigButton(text, onClick, { variant: 'primary', sub: sub || undefined });
  const ghost = (text: string, onClick: () => void, sub = ''): HTMLElement => bigButton(text, onClick, { variant: 'ghost', sub: sub || undefined });
  const row = (...nodes: Child[]): HTMLElement | null => (nodes.some(Boolean) ? h('div', { class: 'rr-row' }, ...nodes) : null);
  const waiting = (text: string): HTMLElement => h('p', { class: 'rr-wait', text });

  /** A tankard that is topped up from `from` to `to` kings while everybody watches. */
  function pouring(from: number, to: number, fresh: boolean): HTMLElement {
    const pot = new Tankard(fresh && !calm() ? from : to);
    if (fresh) requestAnimationFrame(() => requestAnimationFrame(() => pot.set(to)));
    return pot.el;
  }

  function openBoard(): void {
    if (!pub) return;
    board = openModal({ title: 'The board', body: [boardBody(pub, ctx.players, ctx.settings)], transient: true, onClose: () => (board = null) });
  }

  function renderTop(p: RorPub): void {
    const n = p.custom.length;
    fill(top, [
      h('span', { class: 'rr-kings', attrs: { role: 'img', 'aria-label': `${p.kings} of 4 kings drawn` } }, crowns(p.kings), h('span', { text: `${p.kings} of 4 kings` })),
      h('button', { class: 'btn rr-open', attrs: { type: 'button', 'aria-label': `The board: ${plural(n, 'house rule')}` }, on: { click: openBoard } }, h('span', { text: 'House rules' }), h('b', { text: String(n) })),
    ]);
  }

  function renderBench(p: RorPub): void {
    const up = p.phase === 'over' ? -1 : waitSeat(p);
    const chips = ctx.players.map(({ seat, name }) => {
      const gone = !!p.gone[seat];
      const on = seat === up;
      const mates = gone ? [] : mateGroup(p.mates, seat).filter((s) => s !== seat);
      return h(
        'span',
        { class: `rr-seat${on ? ' on' : ''}${gone ? ' gone' : ''}`, attrs: { role: 'listitem', ...(on ? { 'aria-current': 'true' } : {}) } },
        avatar(name, seat, 'sm'),
        h('span', { class: 'rr-seat-name', text: gone ? `${name} (left)` : nameYou(seat) }),
        p.thumb?.seat === seat ? token('thumb', 'Thumb Boss') : null,
        p.quiz?.seat === seat ? token('quiz', 'Quiz Master') : null,
        mates.length ? token('mate', `Drinks with ${joinNames(mates.map(nameOf))}`) : null,
      );
    });
    fill(bench, chips);
    const chip = chips[up];
    if (chip && bench.scrollWidth > bench.clientWidth) bench.scrollLeft = chip.offsetLeft - (bench.clientWidth - chip.offsetWidth) / 2;
  }

  /** Pick a player: only people still at the table are ever shown. */
  function picker(p: RorPub, ok: (s: Seat) => boolean, onPick: (s: Seat) => void, withMates: boolean): HTMLElement {
    const list = ctx.players.filter((x) => !p.gone[x.seat] && ok(x.seat));
    return h(
      'div',
      { class: `rr-pick${list.length > 8 ? ' many' : ''}`, attrs: { role: 'group' } },
      ...list.map(({ seat, name }) => {
        const mates = withMates ? mateGroup(p.mates, seat).filter((s) => s !== seat && !p.gone[s]) : [];
        return h(
          'button',
          { class: `rr-tile${nameSize(name)}`, attrs: { type: 'button' }, on: { click: () => onPick(seat) } },
          avatar(name, seat, 'sm'),
          h('span', { class: 'rr-tile-text' }, h('b', { text: nameYou(seat) }), mates.length ? h('small', { text: `and ${mates.length > 2 ? plural(mates.length, 'mate') : joinNames(mates.map(nameOf))}` }) : null),
        );
      }),
    );
  }

  /** The card on the table with its rule printed next to it. */
  function sheet(p: RorPub, def: RuleDef): HTMLElement {
    const card = p.card!;
    const level = def.level as Level;
    const text = ruleText(def, p, ctx.players, ctx.settings.night);
    return h(
      'div',
      { class: 'rr-sheet' },
      flipCard(card),
      h(
        'div',
        { class: 'rr-rule' },
        h('p', { class: 'rr-rule-who', text: `${nameOf(p.actor)}: ${cardName(card)}` }),
        h('h3', { text: def.name }),
        h('p', { class: `rr-rule-text${text.length > 110 ? ' long' : ''}`, text }),
        level > 1 ? h('p', { class: 'rr-rule-level', text: `${LEVELS[level].label} card` }) : null,
      ),
    );
  }

  /** The touched card leaves the ring, turns over with some weight and lands in front of the drawer. */
  function fly(from: ReturnType<Ring['place']>): void {
    const card = main.querySelector<HTMLElement>('.rr-card');
    if (!card || calm() || !card.animate) return;
    const box = card.getBoundingClientRect();
    if (box.width === 0) return;
    const start = from
      ? `translate(${from.x - box.left - box.width / 2}px, ${from.y - box.top - box.height / 2}px) rotate(${from.deg}deg) scale(${from.w / box.width})`
      : 'translate(0, 40px) scale(.7)';
    card.animate(
      [
        { transform: start, easing: 'cubic-bezier(.3, 0, .3, 1)' },
        { transform: 'translate(0, -10px) rotate(-3deg) scale(1.1)', offset: 0.72, easing: 'cubic-bezier(.6, 0, .9, .5)' },
        { transform: 'none' },
      ],
      { duration: 520 },
    );
    card.querySelector('.rr-card-in')?.animate(
      [{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(180deg)', offset: 0.25, easing: 'cubic-bezier(.4, 0, .3, 1)' }, { transform: 'rotateY(0deg)', offset: 0.85 }, { transform: 'rotateY(0deg)' }],
      { duration: 520 },
    );
  }

  // ---- steps ----------------------------------------------------------------------------------

  function drawStep(p: RorPub): void {
    const name = nameOf(p.actor);
    const mine = isLocal(p.actor);
    const you = me === p.actor;
    fill(say, headline(you ? 'Touch any card' : mine ? `${name}, touch any card` : `${name} is choosing a card`, p.turns === 0 ? (you ? 'You start tonight' : `${name} starts tonight`) : ''));
    cup.set(p.kings);
    cupLabel.textContent = plural(p.left, 'card');
    ring.set(p.ring, p.deckSize, mine);
    fill(main, [ring.el]);
    const last = p.last;
    const def = last && RULE_BY_ID.get(last.rule);
    const roles = (['thumb', 'quiz'] as const).map((why) => {
      const role = p[why];
      if (!role || !ctx.localSeats.some((s) => !p.gone[s])) return null;
      const thumb = why === 'thumb';
      return h(
        'button',
        { class: 'btn rr-role', attrs: { type: 'button' }, on: { click: () => ((asking = why), draw(true)) } },
        token(why, thumb ? 'Thumb Boss' : 'Quiz Master'),
        h('span', null, h('b', { text: thumb ? 'Last thumb?' : 'Who answered?' }), h('small', { text: nameOf(role.seat) })),
      );
    });
    fill(side, [
      last && def ? h('div', { class: 'rr-last' }, faceSvg(last.card), h('p', null, h('b', { text: `Last card: ${def.name}` }), h('span', { text: lastLine(last, def.kind, nameOf) }))) : null,
      row(...roles),
    ]);
    fill(foot, [
      row(ctx.requestEnd ? ghost('End game', () => ctx.requestEnd?.()) : null, mine ? button('Pull one for me', () => pull(p.ring[Math.floor(Math.random() * p.ring.length)]!)) : null),
    ]);
  }

  function askStep(p: RorPub, why: 'thumb' | 'quiz'): void {
    const role = p[why]!;
    fill(main, []);
    fill(say, headline(why === 'thumb' ? 'Who was the last thumb?' : 'Who answered the question?', `They ${drinks(role.drink, true)}`));
    fill(side, [
      picker(
        p,
        (s) => s !== role.seat,
        (seat) => {
          const by = ctx.localSeats.find((s) => !p.gone[s]);
          asking = null;
          if (by !== undefined) ctx.act({ t: 'penalty', why, seat }, by);
        },
        true,
      ),
    ]);
    fill(foot, [ghost('Back to the ring', () => ((asking = null), draw(true)))]);
  }

  function ruleStep(p: RorPub, def: RuleDef, fresh: boolean): void {
    const name = nameOf(p.actor);
    const own = isLocal(p.actor);
    const can = resolver(p) !== null;
    const you = me === p.actor;
    /** The host may settle it for somebody else: say so, or it looks like their own turn. */
    const stand = can && !own ? `You are the host: you can tap for ${name}` : '';
    const forName = stand ? `for ${name}` : '';
    const pick = (ok: (s: Seat) => boolean, withMates: boolean) => (can ? picker(p, ok, (seat) => act({ t: 'pick', seat }), withMates) : null);
    let ask: Child[] = [];
    let body: Child[] = [];
    let end: Child = null;
    switch (def.kind) {
      case 'target':
        ask = headline(you ? 'Who drinks?' : own ? `${name}, who drinks?` : `${name} chooses who drinks`, stand);
        body = [pick((s) => s !== p.actor, true)];
        break;
      case 'loser':
        ask = headline(own ? 'Who lost?' : `${name} taps who lost`, stand);
        body = [pick(() => true, true)];
        end = can ? ghost('Nobody lost', () => act({ t: 'skip' })) : null;
        break;
      case 'mate': {
        const free = (s: Seat) => s !== p.actor && !p.mates.some((m) => m.includes(s) && m.includes(p.actor));
        const any = ctx.players.some((x) => !p.gone[x.seat] && free(x.seat));
        ask = headline(!any ? `${name} is mates with everyone` : you ? 'Pick your mate' : own ? `${name}, pick your mate` : `${name} is picking a mate`, any ? stand : '');
        body = [p.split ? h('p', { class: 'rr-news', text: `${joinNames(p.split.map(nameOf))} swap seats back and are no longer mates` }) : null, any ? pick(free, false) : null];
        end = !can ? null : any ? ghost('No mate', () => act({ t: 'skip' })) : button('Carry on', () => act({ t: 'skip' }), forName);
        break;
      }
      case 'rule':
        ask = headline(you ? 'Carve your house rule' : own ? `${name}, carve a house rule` : `${name} is carving a house rule`);
        if (own) {
          const idea = (text: string) => () => {
            entry.input.value = text;
            entry.input.dispatchEvent(new Event('input'));
            sounds.touch();
          };
          body = [entry.el, h('div', { class: 'rr-ideas' }, ...ideas(p.turns, p.custom).map((text) => h('button', { class: 'btn', text, attrs: { type: 'button' }, on: { click: idea(text) } })))];
          end = ghost('No rule', () => act({ t: 'skip' }));
        }
        break;
      case 'dare':
        ask = headline(you ? 'Do it or drink' : `${name}: do it or drink`, stand);
        end = can ? row(ghost('Drink', () => act({ t: 'refuse' })), button('Did it', () => act({ t: 'done' }))) : null;
        break;
      case 'pour': {
        const left = 4 - p.kings;
        ask = headline(`${plural(p.kings, 'king')} in the Cup`, left === 1 ? 'The next king drinks it all!' : `${plural(left, 'king')} to go`);
        body = [h('div', { class: 'rr-pot' }, pouring(p.kings - 1, p.kings, fresh))];
        end = can ? button('Poured', () => act({ t: 'ack' }), forName) : null;
        break;
      }
      default: {
        const thumb = def.kind === 'thumb';
        ask = headline(`${name} is ${thumb ? 'Thumb Boss' : 'Quiz Master'}`, `Until the next ${thumb ? 5 : 10} is pulled`);
        body = [h('div', { class: 'rr-bigtoken' }, token(thumb ? 'thumb' : 'quiz', def.name))];
        end = can ? button('Got it', () => act({ t: 'ack' }), forName) : null;
      }
    }
    fill(main, [sheet(p, def)]);
    fill(say, ask);
    fill(side, body);
    fill(foot, [end ?? (can ? null : waiting(`Waiting for ${name}`))]);
  }

  function drinkers(p: RorPub, pend: Pending, inOrder: boolean): HTMLElement {
    const boss = resolver(p);
    return h(
      'ol',
      { class: `rr-drinkers${pend.seats.length > 8 ? ' many' : pend.seats.length === 1 ? ' one' : ''}` },
      ...pend.seats.map((seat, i) => {
        const wet = pend.water.includes(seat);
        const name = nameOf(seat);
        const label = wet ? `${name}: back to the drink` : `${name}: water instead`;
        const by = isLocal(seat) ? seat : boss;
        const swap =
          by === null
            ? null
            : h('button', {
                class: `rr-water${wet ? ' on' : ''}`,
                text: '💧',
                attrs: { type: 'button', 'aria-pressed': String(wet), 'aria-label': label, title: label },
                on: { click: () => ctx.act({ t: 'water', seat, on: !wet }, by) },
              });
        return h(
          'li',
          { class: `rr-tile${nameSize(name)}${wet ? ' wet' : ''}` },
          inOrder ? h('b', { class: 'rr-place', text: String(i + 1) }) : avatar(name, seat, 'sm'),
          h('span', { class: 'rr-tile-text' }, h('b', { text: nameYou(seat) }), wet ? h('small', { text: 'has water' }) : null),
          swap,
        );
      }),
    );
  }

  function drinkStep(p: RorPub, pend: Pending, def: RuleDef | undefined, fresh: boolean): void {
    const n = pend.seats.length;
    const first = nameOf(pend.seats[0]!);
    const boss = waitSeat(p);
    const chain = def?.kind === 'cascade';
    const all = n === p.gone.filter((g) => !g).length;
    const iDrink = me !== null && pend.seats.includes(me);
    const alone = iDrink && n === 1;
    const mine = iDrink ? [me!, ...pend.seats.filter((x) => x !== me)] : pend.seats;
    const who = alone ? 'You' : n === 1 ? first : all ? 'Everyone' : n <= 3 ? joinNames(mine.map((x) => (x === me && iDrink ? 'You' : nameOf(x)))) : plural(n, 'mate');
    const notes = [
      pend.after === 'same' ? pend.why : '',
      chain ? `In this order${def.reverse ? ', the other way round' : ''}` : n > 1 ? 'Mates drink together' : '',
      iDrink && n > 3 && !all ? 'You drink too' : '',
      p.gone[p.actor] ? `${nameOf(p.actor)} left the table` : '',
    ].filter(Boolean);
    fill(say, headline(`${who} ${drinks(pend.drink, alone || (n > 1 && !all), pend.finish)}`, notes.join('. ')));

    if (pend.finish && p.card) {
      fill(main, [h('p', { class: 'rr-scene-line', text: 'The fourth king' }), h('div', { class: 'rr-scene' }, candle('a'), flipCard(p.card), pouring(3, 4, fresh), candle('b'))]);
    } else fill(main, [def && p.card ? sheet(p, def) : null]);
    fill(side, [drinkers(p, pend, chain)]);

    const by = resolver(p) ?? (alone ? me : null);
    if (by === null) return fill(foot, [waiting(`Waiting for ${n === 1 ? first : nameOf(boss)}`)]);
    const picked = pend.after === 'same' || (!p.gone[p.actor] && (def?.kind === 'target' || def?.kind === 'loser' || def?.kind === 'dare'));
    const label = pend.water.length === n ? 'Cheers, with water' : pend.finish ? 'The Cup is empty' : 'Cheers';
    fill(foot, [
      row(
        picked && resolver(p) !== null ? ghost(def?.kind === 'dare' ? 'Go back' : 'Wrong name', () => act({ t: 'back' })) : null,
        button(label, () => ctx.act({ t: 'cheers' }, by), isLocal(boss) || alone ? '' : `for ${nameOf(boss)}`),
      ),
    ]);
  }

  function overStep(p: RorPub): void {
    fill(say, headline(p.cup?.drank.length ? 'The Cup is empty!' : p.cup ? 'The fourth king!' : 'The game is over'));
    fill(main, []);
    fill(side, [renderResults({ pub: p, players: ctx.players, localSeats: ctx.localSeats })]);
    fill(foot, []);
  }

  // ---- update ---------------------------------------------------------------------------------

  /** One sound per change. */
  function hear(prev: RorPub, p: RorPub): void {
    const played = kindOf(prev.rule?.id);
    if (p.turns > prev.turns) {
      sounds.pull();
      if (p.kings >= 4) sounds.fourth();
      else if (p.kings > prev.kings) sounds.pour(p.kings);
    } else if (p.phase === 'over') {
      if (prev.phase !== 'over') sounds.empty();
    } else if (p.custom.length > prev.custom.length) sounds.carve();
    else if (p.mates.length > prev.mates.length || (prev.phase === 'rule' && p.phase === 'draw' && (played === 'thumb' || played === 'quiz'))) sounds.token();
    else if (p.pending && !prev.pending) sounds.yours();
    else if (p.pending && prev.pending && p.pending.water.length > prev.pending.water.length) sounds.water();
    else if (prev.pending && p.phase === 'draw' && String([p.drinks, p.stats.waters]) !== String([prev.drinks, prev.stats.waters])) sounds.cheers();
  }

  function draw(force = false): void {
    const p = pub;
    if (!p) return;
    const nextSig = JSON.stringify(p);
    if (!force && nextSig === sig) return;
    sig = nextSig;
    if (p.phase !== 'draw' || (asking && !p[asking])) asking = null;

    const step = `${p.phase}:${p.turns}:${p.actor}:${asking ?? ''}:${p.pending?.why ?? ''}`;
    const fresh = step !== stepKey;
    const newCard = p.card !== null && stepKey !== '' && !stepKey.includes(`:${p.turns}:`);
    const from = newCard && p.from !== null && ring.el.isConnected ? ring.place(p.from) : null;
    const typing = document.activeElement === entry.input;
    const scroll = side.scrollTop;
    if (fresh) entry.clear();
    stepKey = step;

    const def = p.rule ? RULE_BY_ID.get(p.rule.id) : undefined;
    const kind = p.phase === 'draw' ? (asking ? 'asks' : 'draws') : p.pending?.finish ? 'fourth' : p.phase === 'over' ? 'over' : p.pending && !p.card ? 'asks' : 'plays';
    root.className = `rr ${kind}${fresh ? ' fresh' : ''}${newCard ? ' dealt' : ''}`;
    renderTop(p);
    renderBench(p);
    if (p.phase === 'over') overStep(p);
    else if (p.pending) drinkStep(p, p.pending, def, fresh);
    else if (p.phase === 'rule' && def) ruleStep(p, def, fresh);
    else if (asking) askStep(p, asking);
    else drawStep(p);
    side.scrollTop = fresh ? 0 : scroll;
    if (typing && entry.el.isConnected) entry.focus();
    if (newCard) fly(from);
    if (board) {
      const at = board.body.scrollTop;
      board.setBody([boardBody(p, ctx.players, ctx.settings)]);
      board.body.scrollTop = at;
    }
  }

  return {
    update(view) {
      const prev = pub;
      pub = view.pub;
      if (prev) hear(prev, pub);
      draw();
    },
    destroy() {
      board?.close();
      root.remove();
    },
  };
}
