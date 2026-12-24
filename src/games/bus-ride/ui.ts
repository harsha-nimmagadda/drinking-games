/**
 * Play screen: the last night bus. Four areas: `br-board` (the display board says what is going on), `br-view` (the
 * bus and its route, or the pyramid timetable), `br-panel` (hands, tickets, who gets the drink) and `br-foot`
 * (buttons). Areas are rebuilt once per step (`key`) and then patched, so the frequent updates do not eat taps.
 */
import { rankName, rankWord, type Card, type Suit } from '../../drink/cards';
import { scaleDrink } from '../../drink/drinks';
import { avatar, Countdown } from '../../party/kit';
import { h, type Child } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import { busCard, cardText, miniCard, suitIcon } from './art';
import { BUS_CAP, busGuesses, rowValue, warmGuesses, WARM_ROUNDS, type BusAction, type BusPriv, type BusPub, type BusSettings, type BusView, type Due, type Guess, type Settle } from './engine';
import { punchCard, renderResults } from './results';
import { Ride, type RideState, type StopMark } from './ride';
import { sounds } from './sounds';
import { busStop, dareText, GUESS_TEXT, guessHint, joinNames, plural, sips, WARM_QUESTION, WARM_STOPS } from './text';

const aRank = (r: number): string => `${r === 1 || r === 8 ? 'an' : 'a'} ${rankWord(r).toLowerCase()}`;
/** "sixes", not "sixs". */
const ranks = (r: number): string => `${rankWord(r).toLowerCase()}${r === 6 ? 'es' : 's'}`;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function createUI(ctx: UICtx<BusAction, BusSettings>): GameUI<BusPub, BusPriv> {
  const pass = ctx.mode === 'pass';
  const me: Seat | null = !pass && ctx.localSeats.length === 1 ? ctx.localSeats[0]! : null;
  const names = ctx.players.map((p) => p.name);
  const nameOf = (s: Seat) => names[s] ?? `Player ${s + 1}`;
  const isLocal = (s: Seat) => ctx.localSeats.includes(s);
  /** "Mia drinks" / "You drink". */
  const does = (s: Seat, verb: string) => (s === me ? `You ${verb}` : `${nameOf(s)} ${verb}s`);
  const whose = (s: Seat) => (s === me ? 'Your' : `${nameOf(s)}'s`);

  const head = h('p', { class: 'br-head' });
  const sub = h('p', { class: 'br-sub' });
  const countdown = new Countdown();
  countdown.onLow = () => sounds.tick();
  const end = ctx.requestEnd ? h('button', { class: 'br-stop-btn', text: 'End', attrs: { type: 'button', 'aria-label': 'End the game' }, on: { click: () => ctx.requestEnd?.() } }) : null;
  const words = h('div', { class: 'br-words', attrs: { role: 'status' } }, head, sub);
  const board = h('div', { class: 'br-board' }, h('span', { class: 'br-badge', text: 'N4', attrs: { 'aria-hidden': 'true' } }), words, end, countdown.el);
  const view = h('div', { class: 'br-view' });
  const panel = h('div', { class: 'br-panel' });
  const foot = h('div', { class: 'br-foot' });
  const root = h('div', { class: 'br' }, board, view, panel, foot);
  ctx.mount.replaceChildren(root);
  const ride = new Ride();

  let key = '';
  let stepKey = '';
  let patch: (v: BusView) => void = () => {};

  // ---- building blocks ------------------------------------------------------------------------

  function say(main: string, detail = ''): void {
    if (head.textContent !== main) {
      head.textContent = main;
      words.classList.remove('new');
      void words.offsetWidth;
      words.classList.add('new');
    }
    sub.textContent = detail;
    sub.hidden = !detail;
  }

  function show(kind: string, inView: Child[], inPanel: Child[], inFoot: Child[]): void {
    root.className = `br ${kind}`;
    for (const [el, nodes] of [[view, inView], [panel, inPanel], [foot, inFoot]] as const) {
      const keep = nodes.filter((n): n is Node | string => !!n);
      // The bus stays in the page, so its drive to the next stop is not cut short.
      if (!(keep.length === 1 && el.childNodes.length === 1 && el.firstChild === keep[0])) el.replaceChildren(...keep);
      el.hidden = keep.length === 0;
    }
    panel.scrollTop = 0;
  }

  function button(text: string, onClick: () => void, opts: { cls?: string; sub?: string; icon?: Node[] } = {}): HTMLButtonElement {
    return h(
      'button',
      { class: `btn big ${opts.cls ?? ''}`.trim(), attrs: { type: 'button' }, on: { click: onClick } },
      h('span', { class: 'big-main' }, ...(opts.icon ?? []), h('span', { text })),
      opts.sub ? h('span', { class: 'big-sub', text: opts.sub }) : null,
    );
  }

  const row = (...nodes: Child[]) => h('div', { class: 'br-row' }, ...nodes);
  const waiting = (text: string) => h('p', { class: 'br-wait', text });
  const news = (text: string, tone = '') => h('p', { class: `br-news ${tone}`.trim(), text });

  function guessIcon(g: string): Node[] {
    if (g === 'red') return [suitIcon('H'), suitIcon('D')];
    if (g === 'black') return [suitIcon('S'), suitIcon('C')];
    if ('SHDC'.includes(g)) return [suitIcon(g as Suit)];
    return [h('i', { class: `br-arrow ${g}`, attrs: { 'aria-hidden': 'true' } })];
  }

  function guessButtons(options: readonly string[], cards: readonly Card[], seat: Seat): HTMLElement {
    return h(
      'div',
      { class: `br-guess${options.length > 2 ? ' four' : ''}` },
      ...options.map((g) => button(cap(GUESS_TEXT[g] ?? g), () => ctx.act({ t: 'guess', g: g as Guess }, seat), { icon: guessIcon(g), sub: guessHint(g, cards) })),
    );
  }

  /** Small cards per passenger. `skip`: whoever is already on show. `rank`: the rank that matters right now. */
  function hands(pub: BusPub, skip: (s: Seat) => boolean, rank = 0): HTMLElement | null {
    const list = ctx.players
      .filter((p) => !pub.gone[p.seat] && !skip(p.seat))
      .map((p) => ({ p, cards: (pub.hands[p.seat] ?? []).filter((c): c is Card => c !== null) }))
      .filter((x) => x.cards.length > 0)
      .sort((a, b) => Number(b.p.seat === me) - Number(a.p.seat === me));
    if (list.length === 0) return null;
    return h(
      'ul',
      { class: 'br-hands' },
      ...list.map(({ p, cards }) =>
        h(
          'li',
          { class: p.seat === me ? 'me' : '' },
          avatar(p.name, p.seat, 'sm'),
          h('span', { class: 'br-hand' }, h('b', { text: p.seat === me ? 'You' : p.name }), h('span', { class: 'br-minis' }, ...cards.map((c) => miniCard(c, c.r === rank)))),
        ),
      ),
    );
  }

  /** Online, your own cards always have a place on the pyramid screens. */
  function myCards(v: BusView, rank: number): HTMLElement | null {
    if (me === null) return null;
    const cards = v.priv?.hand ?? (v.pub.hands[me] ?? []).filter((c): c is Card => c !== null);
    return h(
      'div',
      { class: 'br-mine' },
      h('span', { text: v.pub.liar ? 'Your cards (secret)' : 'Your cards' }),
      cards.length ? h('span', { class: 'br-mine-cards' }, ...cards.map((c) => busCard(c, c.r === rank ? 'hot' : ''))) : h('b', { text: 'all played' }),
    );
  }

  function picker(pub: BusPub, giver: Seat, n: number): HTMLElement {
    const list = ctx.players.filter((p) => p.seat !== giver && !pub.gone[p.seat]);
    const small = list.length > 6 && list.every((p) => p.name.length <= 9);
    return h(
      'div',
      { class: `br-tiles${small ? ' small' : ''}`, attrs: { role: 'group', 'aria-label': 'Who drinks?' } },
      ...list.map((p) =>
        h(
          'button',
          { class: `br-tile${p.name.length > 11 ? ' long' : ''}`, attrs: { type: 'button', 'aria-label': `${p.name} drinks ${sips(n)}` }, on: { click: () => ctx.act({ t: 'give', to: p.seat }, giver) } },
          avatar(p.name, p.seat, 'sm'),
          h('span', null, h('b', { text: p.name }), h('small', { text: `${sips(pub.drinks[p.seat] ?? 0)} so far` })),
        ),
      ),
    );
  }

  function dueReason(d: Due): string {
    if (d.why === 'miss') return 'for a wrong guess';
    if (d.why === 'lie') return 'for a bluff that was caught';
    if (d.why === 'doubt') return 'for doubting an honest player';
    return `from ${d.from === me ? 'you' : nameOf(d.from)}`;
  }

  const STAMP: Record<Settle, string> = { drink: 'Drunk', water: 'Water', dare: 'Dare done' };

  /** One ticket per drinker. On one phone with several drinkers each ticket has its own water switch. */
  function tickets(pub: BusPub, wet: Set<Seat> | null, onToggle: () => void): HTMLElement {
    const seats = [...new Set(pub.due.map((d) => d.seat))];
    return h(
      'ul',
      { class: 'br-tickets' },
      ...seats.map((s) => {
        const mine = pub.due.filter((d) => d.seat === s);
        const done = mine[0]!.done;
        const total = mine.reduce((a, d) => a + d.n, 0);
        const on = wet?.has(s) ?? false;
        return h(
          'li',
          { class: `br-ticket${done ? ' done' : ''}${on || done === 'water' ? ' wet' : ''}` },
          h('i', { class: 'br-hole', attrs: { 'aria-hidden': 'true' } }),
          h(
            'span',
            { class: 'br-ticket-text' },
            h('b', { text: s === me ? 'You' : nameOf(s) }),
            h('span', { text: mine.length > 1 ? mine.map((d) => `${d.n} ${dueReason(d)}`).join(', ') : dueReason(mine[0]!) }),
          ),
          h('strong', { text: on || done === 'water' ? 'Water' : sips(total) }),
          done
            ? h('span', { class: 'br-stamp', text: STAMP[done] })
            : wet
              ? h('button', {
                  class: `br-water${on ? ' on' : ''}`,
                  text: '💧',
                  attrs: { type: 'button', 'aria-pressed': String(on), 'aria-label': `${nameOf(s)}: water instead`, title: 'Water instead' },
                  on: {
                    click: () => {
                      if (on) wet.delete(s);
                      else wet.add(s);
                      sounds.tap();
                      onToggle();
                    },
                  },
                })
              : null,
        );
      }),
    );
  }

  // ---- the bus --------------------------------------------------------------------------------

  const cardsOf = (pub: BusPub, s: Seat) => (pub.hands[s] ?? []).filter((c): c is Card => c !== null);

  function warmRide(pub: BusPub): RideState {
    const cards = cardsOf(pub, pub.turn);
    const guessing = pub.sub === 'guess';
    const marks = (pub.marks[pub.turn] ?? []).map((m): StopMark => (m === null ? 'skip' : m ? 'ok' : 'miss'));
    if (guessing) marks.push('now');
    const seats: RideState['seats'] = Array.from({ length: WARM_ROUNDS }, (_, i) => cards[i]);
    if (guessing) seats[cards.length] = null;
    return { sign: `${whose(pub.turn)} cards`, seats, hot: cards.length - (guessing ? 0 : 1), stops: WARM_STOPS, marks, at: guessing ? cards.length : cards.length - (marks[cards.length - 1] === 'ok' ? 0 : 1) };
  }

  function busRide(pub: BusPub): RideState {
    const l = pub.last?.k === 'bus' ? pub.last : null;
    const missed = l !== null && !l.ok && (pub.sub === 'take' || (pub.phase === 'over' && pub.streak.length === 0));
    const cards = missed ? [...l.run, l.card!] : pub.streak;
    const open = pub.phase === 'bus' && pub.sub === 'guess';
    const seats: RideState['seats'] = Array.from({ length: pub.need }, (_, i) => cards[i]);
    if (open) seats[cards.length] = null;
    const marks = cards.map((_, i): StopMark => (missed && i === cards.length - 1 ? 'miss' : 'ok'));
    if (open) marks.push('now');
    return {
      sign: pub.rider >= 0 ? nameOf(pub.rider) : 'Night bus',
      seats,
      hot: missed || !open ? cards.length - 1 : cards.length,
      stops: Array.from({ length: pub.need }, (_, i) => busStop(i)),
      marks,
      at: !missed ? cards.length : pub.phase === 'over' ? 0 : cards.length - 0.6,
      back: missed && pub.phase !== 'over' ? 0 : undefined,
    };
  }

  // ---- warm-up --------------------------------------------------------------------------------

  function recap(pub: BusPub): HTMLElement | null {
    const l = pub.last;
    if (!l?.card || !l.g) return null;
    return news(`${l.seat === me ? 'You' : nameOf(l.seat)} guessed ${GUESS_TEXT[l.g]} and drew ${cardText(l.card)}: ${l.ok ? 'right' : 'wrong'}.`);
  }

  function buildWarm(v: BusView): void {
    const { pub } = v;
    const seat = pub.turn;
    const n = sipsAt(pub.round);
    const q = WARM_QUESTION[pub.round]!;
    say(seat === me ? `Your turn: ${q}` : `${nameOf(seat)}: ${q}`, `Right: hand out ${sips(n)}. Wrong: drink ${n === 1 ? 'it' : 'them'}.${pub.round === 2 || pub.round === 3 ? ' Ties lose.' : ''}`);
    ride.set(warmRide(pub), null);
    show(
      'warm guess',
      [ride.el],
      [recap(pub), hands(pub, (s) => s === seat) ?? (pub.last ? null : h('p', { class: 'br-hint', text: 'Four rounds, one card each time. Keep your cards in mind: they come back in the pyramid.' }))],
      [isLocal(seat) ? guessButtons(warmGuesses(pub.round), cardsOf(pub, seat), seat) : waiting(`Waiting for ${nameOf(seat)}`)],
    );
  }

  const sipsAt = (base: number): number => {
    const d = scaleDrink({ k: 'sip', n: base }, ctx.settings.night);
    return d.k === 'sip' ? d.n : 0;
  };

  // ---- the pyramid ----------------------------------------------------------------------------

  /** The pyramid as a bus-stop timetable: one line per row, the dearest on top. */
  function timetable(pub: BusPub, flip: boolean): HTMLElement {
    const starts: number[] = [];
    pub.rows.reduce((acc, r) => (starts.push(acc), acc + r), 0);
    const cur = pub.flipped - 1;
    const el = h('div', { class: 'br-tt' });
    el.style.setProperty('--rows', String(pub.rows.length));
    el.style.setProperty('--cols', String(pub.rows[0]));
    const lines = pub.rows.map((len, r) => {
      const cards = Array.from({ length: len }, (_, i) => {
        const idx = starts[r]! + i;
        return busCard(pub.pyr[idx] ?? null, idx === cur ? `hot${flip ? ' turn' : ''}` : idx < cur ? 'old' : '');
      });
      const now = Math.min(pub.flipped, pub.pyr.length - 1);
      const active = cur >= starts[r]! && cur < starts[r]! + len ? true : cur < 0 && now >= starts[r]! && now < starts[r]! + len;
      return h('li', { class: active ? 'now' : '' }, h('span', { class: 'br-tt-n' }, h('b', { text: String(sipsAt(r + 1)) }), h('small', { text: sipsAt(r + 1) === 1 ? 'sip' : 'sips' })), h('span', { class: 'br-tt-cards' }, ...cards));
    });
    el.append(h('div', { class: 'br-tt-head' }, h('b', { text: 'Pyramid timetable' }), h('span', { text: `${pub.flipped} of ${pub.pyr.length}` })), h('ol', null, ...lines.reverse()));
    return el;
  }

  /** The flipped card on its own, for upright phones while drinks are handed out. */
  function flippedCard(pub: BusPub, flip: boolean): HTMLElement | null {
    const c = pub.pyr[pub.flipped - 1];
    if (!c) return null;
    const n = sipsAt(rowValue(pub.rows, pub.flipped - 1));
    return h('div', { class: 'br-match' }, busCard(c, `hot${flip ? ' turn' : ''}`), h('p', null, h('b', { text: cap(ranks(c.r)) }), h('span', { text: `${sips(n)} per matching card` })));
  }

  function revealNews(pub: BusPub): HTMLElement[] {
    return pub.reveals.map((r) => {
      const by = joinNames(r.by.map((s) => (s === me ? 'you' : nameOf(s))));
      return r.truth ? news(`${r.seat === me ? 'You were' : `${nameOf(r.seat)} was`} honest. Doubted by ${by}.`, 'good') : news(`${r.seat === me ? 'You were' : `${nameOf(r.seat)} was`} bluffing! Caught by ${by}.`, 'bad');
    });
  }

  function buildFlip(v: BusView, fresh: boolean): void {
    const { pub } = v;
    const c = pub.pyr[pub.flipped - 1] ?? null;
    const next = sipsAt(rowValue(pub.rows, pub.flipped));
    const seat = me ?? ctx.localSeats.find((s) => !pub.gone[s]) ?? 0;
    const unmatched = c !== null && pub.last?.k === 'flip' && !pub.last.ok;
    if (!c) say('The pyramid', pub.liar ? 'Claim a match, honest or not. The table decides whether to believe you.' : 'Every card you hold that matches lets you hand out sips.');
    else if (unmatched) say(`${cardText(c)}: no match`, `Nobody holds ${aRank(c.r)}. Next card: ${sips(next)} each.`);
    else say(pub.liar && pub.last?.k === 'flip' ? 'Nobody claimed it' : 'Next card, please', `Worth ${sips(next)} per match.`);
    show(
      'pyr flip',
      [timetable(pub, fresh && pub.last?.k === 'flip')],
      [myCards(v, 0), pub.liar ? null : hands(pub, (s) => s === me)],
      [button(pub.flipped === 0 ? 'Turn the first card' : 'Turn the next card', () => ctx.act({ t: 'flip' }, seat), { cls: 'primary' })],
    );
  }

  function buildGive(v: BusView, fresh: boolean): void {
    const { pub } = v;
    const o = pub.owed[0]!;
    const l = pub.last;
    const mine = isLocal(o.seat);
    const body = mine ? picker(pub, o.seat, o.n) : waiting(`${nameOf(o.seat)} is choosing who drinks`);
    if (pub.phase === 'warm') {
      say(`Right! It is ${l?.card ? cardText(l.card) : 'a match'}`, `${does(o.seat, 'hand')} out ${sips(o.n)}. Who drinks?`);
      ride.set(warmRide(pub), fresh ? 'go' : null);
      show(`warm give${mine && pub.gone.filter((g) => !g).length > 7 ? ' crowded' : ''}`, [ride.el], [body], []);
      return;
    }
    const c = pub.pyr[pub.flipped - 1]!;
    const doubted = pub.reveals.some((r) => r.seat === o.seat);
    if (pub.liar) say(doubted ? `${o.seat === me ? 'You told' : `${nameOf(o.seat)} told`} the truth` : `Nobody doubted ${o.seat === me ? 'you' : nameOf(o.seat)}`, `${does(o.seat, 'hand')} out ${sips(o.n)}. Who drinks?`);
    else {
      const m = Math.max(1, Math.round(o.n / Math.max(1, l?.n ?? 1)));
      say(`${o.seat === me ? 'You have' : `${nameOf(o.seat)} has`} ${m > 1 ? `${m} ${ranks(c.r)}` : aRank(c.r)}`, `${does(o.seat, 'hand')} out ${sips(o.n)}. Who drinks?`);
    }
    show('pyr give', [timetable(pub, fresh), flippedCard(pub, fresh)], [...revealNews(pub), body, mine ? null : myCards(v, 0)], []);
  }

  // ---- drinking up ----------------------------------------------------------------------------

  function buildTake(v: BusView, fresh: boolean): void {
    const { pub } = v;
    const open = pub.due.filter((d) => d.done === null);
    const seats = [...new Set(open.map((d) => d.seat))];
    const everyone = [...new Set(pub.due.map((d) => d.seat))];
    const solo = pass && everyone.length === 1 ? everyone[0]! : me !== null && seats.includes(me) ? me : null;
    const miss = pub.due.find((d) => d.why === 'miss');
    const l = pub.last;
    const wet = new Set<Seat>();
    const slot = h('div');
    const dare = miss?.dare ? dareText(miss.dare, miss.seat, names, pub.gone, ctx.settings.night) : null;
    const settle = (seat: Seat, how: Settle) => {
      if (how === 'drink') sounds.cheers();
      else sounds.tap();
      ctx.act({ t: 'next', how }, seat);
    };

    if (miss && l?.card) {
      const than = pub.phase === 'bus' && l.run.length && l.round % 2 === 1 ? ` than ${rankName(l.run[l.run.length - 1]!.r)}` : '';
      say(`Wrong! It is ${cardText(l.card)}`, `${does(miss.seat, 'drink')} ${sips(miss.n)} for guessing ${GUESS_TEXT[l.g ?? ''] ?? ''}${than}.${pub.phase === 'bus' ? ' Back to the start.' : ''}`);
    } else if (everyone.length === 1) {
      const s = everyone[0]!;
      say(`${does(s, 'drink')} ${sips(pub.due.reduce((a, d) => a + d.n, 0))}`, pub.phase === 'warm' ? `Ticket punched by ${pub.due[0]!.from === me ? 'you' : nameOf(pub.due[0]!.from)}.` : '');
    } else say(me !== null && everyone.includes(me) ? `You drink ${sips(pub.due.filter((d) => d.seat === me).reduce((a, d) => a + d.n, 0))}` : 'Time to drink', `Tickets for ${joinNames(everyone.map((s) => (s === me ? 'you' : nameOf(s))))}.`);

    const total = solo === null ? 0 : open.filter((d) => d.seat === solo).reduce((a, d) => a + d.n, 0);
    const drinkIt = (s: Seat) => button(`Drink ${sips(total)}`, () => settle(s, 'drink'), { cls: 'primary' });
    const waterIt = (s: Seat) => button(dare ? 'Water instead' : 'Water', () => settle(s, 'water'), { cls: 'water' });
    const buttons: Child[] =
      solo !== null
        ? dare
          ? [drinkIt(solo), row(button('Do the dare', () => settle(solo, 'dare')), waterIt(solo))]
          : [row(drinkIt(solo), waterIt(solo))]
        : pass
          ? [button('Everyone has had theirs', () => { sounds.cheers(); for (const s of seats) ctx.act({ t: 'next', how: wet.has(s) ? 'water' : 'drink' }, s); }, { cls: 'primary' })]
          : [];
    const wait = h('div');

    if (pub.phase === 'pyr') {
      show('pyr take', [timetable(pub, false), flippedCard(pub, false)], [...revealNews(pub), slot, me !== null ? myCards(v, 0) : null], [...buttons, wait]);
    } else {
      ride.set(pub.phase === 'warm' ? warmRide(pub) : busRide(pub), fresh && miss ? 'brake' : null);
      show(`${pub.phase} take${dare ? ' dared' : ''}`, [ride.el], [dare ? h('div', { class: 'br-dare' }, h('b', { text: 'Or do a dare instead' }), h('p', { text: dare })) : slot, pub.phase === 'bus' ? punchCard(pub) : null], [...buttons, wait]);
    }
    const draw = (p: BusPub) => slot.replaceChildren(tickets(p, pass && solo === null ? wet : null, () => draw(p)));
    if (!fresh) slot.classList.add('still');
    patch = ({ pub: p }) => {
      draw(p);
      const left = [...new Set(p.due.filter((d) => d.done === null).map((d) => d.seat))];
      wait.replaceChildren(...(solo === null && !pass && left.length ? [waiting(`Waiting for ${joinNames(left.map(nameOf))}`)] : []));
      wait.hidden = !wait.childElementCount;
    };
  }

  // ---- liar mode (online) ---------------------------------------------------------------------

  function buildClaim(v: BusView, fresh: boolean): void {
    const { pub } = v;
    const c = pub.pyr[pub.flipped - 1]!;
    const said = me === null ? null : (v.priv?.claim ?? null);
    say(`${cardText(c)}: who has ${aRank(c.r)}?`, `A match hands out ${sips(sipsAt(rowValue(pub.rows, pub.flipped - 1)))}. Bluffing is allowed.`);
    const status = h('div');
    const answer = (yes: boolean) => {
      sounds.tap();
      if (me !== null) ctx.act({ t: 'claim', yes }, me);
    };
    show(
      'pyr claim',
      [timetable(pub, fresh)],
      [myCards(v, c.r)],
      [me !== null && said === null && !pub.gone[me] ? row(button('I have one', () => answer(true), { cls: 'primary', sub: 'true or not' }), button('Not me', () => answer(false))) : null, status],
    );
    patch = ({ pub: p }) => status.replaceChildren(waiting(`${said === null ? '' : said ? `You claimed ${aRank(c.r)}. ` : 'You passed. '}${answered(p)}`));
  }

  const answered = (p: BusPub): string => {
    const live = p.gone.filter((g) => !g).length;
    return `${p.decided.filter((d, i) => d && !p.gone[i]).length} of ${live} answered`;
  };

  function buildCall(v: BusView): void {
    const { pub } = v;
    const c = pub.pyr[pub.flipped - 1]!;
    const claimers = pub.claims.map((x, i) => (x === true && !pub.gone[i] ? i : -1)).filter((i) => i >= 0);
    const others = claimers.filter((s) => s !== me);
    const call = me === null ? null : (v.priv?.call ?? null);
    say(claimers.length > 3 ? `${claimers.length} players claim ${ranks(c.r)}` : claimers.length === 1 ? `${claimers[0] === me ? 'You claim' : `${nameOf(claimers[0]!)} claims`} ${aRank(c.r)}` : `${joinNames(claimers.map((s) => (s === me ? 'you' : nameOf(s))))} claim ${ranks(c.r)}`.replace(/^you/, 'You'), `Whoever is wrong drinks ${sips(2 * sipsAt(rowValue(pub.rows, pub.flipped - 1)))}.`);
    const status = h('div');
    const answer = (target: Seat | null) => {
      sounds.tap();
      if (me !== null) ctx.act({ t: 'call', target }, me);
    };
    const canCall = me !== null && call === null && !pub.gone[me];
    show(
      `pyr call${others.length > 3 ? ' crowded' : ''}`,
      [timetable(pub, false), flippedCard(pub, false)],
      [
        canCall
          ? h(
              'div',
              { class: 'br-tiles' },
              ...others.map((s) => h('button', { class: `br-tile liar${nameOf(s).length > 11 ? ' long' : ''}`, attrs: { type: 'button' }, on: { click: () => answer(s) } }, avatar(nameOf(s), s, 'sm'), h('span', null, h('b', { text: nameOf(s) }), h('small', { text: 'is bluffing!' })))),
            )
          : null,
        myCards(v, c.r),
      ],
      [canCall ? button(others.length > 1 ? 'Believe them all' : `Believe ${nameOf(others[0] ?? 0)}`, () => answer(null), { cls: 'primary' }) : null, status],
    );
    const mine = canCall ? '' : call !== null && call >= 0 ? `You doubt ${nameOf(call)}. ` : others.length === 0 ? 'Do they believe you? ' : me !== null && !pub.gone[me] ? 'You believe it. ' : '';
    patch = ({ pub: p }) => status.replaceChildren(waiting(`${mine}${answered(p)}`));
  }

  // ---- boarding, riding, the end --------------------------------------------------------------

  function buildBoard(v: BusView): void {
    const { pub } = v;
    const r = pub.rider;
    const top = pub.drinks[r] ?? 0;
    const why = pub.riderWhy === 'most' ? `Most to drink so far: ${sips(top)}.` : pub.riderWhy === 'cards' ? `Tied on ${sips(top)}, with the most cards left.` : `Tied on ${sips(top)}, so it was drawn by lot.`;
    const c = pub.last?.k === 'flip' && !pub.last.ok ? pub.last.card : null;
    const order = pub.drinks.map((_, i) => i).filter((i) => !pub.gone[i]).sort((a, b) => Number(b === r) - Number(a === r) || pub.drinks[b]! - pub.drinks[a]! || a - b);
    say(`${does(r, 'ride')} the bus`, why);
    ride.set(busRide(pub), null);
    show(
      'bus board',
      [ride.el],
      [
        c ? news(`Last pyramid card: ${cardText(c)}, no match.`) : null,
        h('p', { class: 'br-hint', text: `Get ${pub.need} right in a row to get off. A miss costs a sip per card in that run and starts it again.` }),
        h('ol', { class: 'br-queue' }, ...order.map((s) => h('li', { class: s === r ? 'rider' : '' }, avatar(nameOf(s), s, 'sm'), h('b', { text: nameOf(s) }), h('span', { text: sips(pub.drinks[s] ?? 0) })))),
      ],
      [button(r === me ? 'Get on board' : 'All aboard', () => ctx.act({ t: 'board' }, me ?? ctx.localSeats.find((s) => !pub.gone[s]) ?? 0), { cls: 'primary' })],
    );
  }

  function buildBus(v: BusView, fresh: boolean): void {
    const { pub } = v;
    const at = pub.streak.length;
    const l = pub.last?.k === 'bus' ? pub.last : null;
    const q = at % 2 === 0 ? 'red or black?' : 'higher or lower?';
    const left = pub.need - at;
    say(`${l?.ok && at > 0 ? 'Right! ' : pub.rider === me ? 'Your turn: ' : `${nameOf(pub.rider)}: `}${l?.ok && at > 0 ? cap(q) : q}`, `${left === 1 ? 'Last stop!' : `${left} stops to go.`} A miss costs ${sips(sipsAt(at + 1))}.${at % 2 ? ' Ties lose.' : ''}`);
    ride.set(busRide(pub), fresh && l?.ok && at > 0 ? 'go' : null);
    show(
      'bus guess',
      [ride.el],
      [h('div', { class: 'br-punch' }, h('p', null, h('b', { text: `Flip ${Math.min(BUS_CAP, pub.flips + 1)} of ${BUS_CAP}` }), h('span', { text: 'After that the bus breaks down.' })), punchCard(pub)), hands(pub, (s) => s !== me)],
      [isLocal(pub.rider) ? guessButtons(busGuesses(at), pub.streak, pub.rider) : waiting(`Waiting for ${nameOf(pub.rider)}`)],
    );
  }

  function buildOver(v: BusView): void {
    const { pub } = v;
    const r = pub.rider;
    if (pub.endReason === 'bus') say('Last stop: home', `${r === me ? 'You got' : `${nameOf(r)} got`} all ${pub.need} right after ${plural(pub.flips, 'flip')}.`);
    else if (pub.endReason === 'breakdown') say('Out of service', `The bus broke down after ${BUS_CAP} flips.`);
    else if (pub.endReason === 'asleep') say('End of the ride', `${nameOf(r)} fell asleep on the back seat.`);
    else if (pub.endReason === 'left') say('End of the ride', r >= 0 && pub.gone[r] ? `${nameOf(r)} left the bus.` : 'Not enough passengers left.');
    else say('End of the ride', 'The game was ended early.');
    const rode = r >= 0;
    if (rode) ride.set(busRide(pub), pub.endReason === 'bus' ? 'go' : null);
    show('over', rode ? [ride.el] : [], [renderResults({ pub, players: ctx.players, localSeats: ctx.localSeats })], []);
  }

  // ---- update ---------------------------------------------------------------------------------

  /** Sound for arriving at a new step (never for the first thing this screen shows). */
  function play(pub: BusPub): void {
    const l = pub.last;
    if (pub.phase === 'over') return sounds.end(pub.endReason === 'bus');
    switch (pub.sub) {
      case 'give':
        if (pub.phase === 'warm') sounds.go();
        else if (pub.reveals.length) sounds.verdict(pub.reveals.every((r) => r.truth));
        else sounds.ding();
        return;
      case 'take':
        if (pub.due.some((d) => d.why === 'miss')) sounds.brake();
        else {
          if (pub.reveals.length && !pub.due.some((d) => d.why === 'gift')) sounds.verdict(pub.reveals.every((r) => r.truth));
          sounds.punch(new Set(pub.due.map((d) => d.seat)).size);
        }
        return;
      case 'flip':
        if (pub.flipped === 0) sounds.chime();
        else if (l?.k === 'flip') sounds.flip();
        return;
      case 'claim':
      case 'call':
        return sounds.ding();
      case 'board':
        return sounds.chime();
      case 'guess':
        if (pub.phase === 'bus' && l?.k === 'bus' && l.ok && pub.streak.length) sounds.go();
    }
  }

  function render(v: BusView): void {
    const { pub, priv } = v;
    // A new step plays its animation; the same step drawn again (somebody left, you answered) does not.
    const step = [pub.phase, pub.sub, pub.round, pub.turn, pub.flipped, pub.flips, pub.owed.length, pub.owed[0]?.seat ?? ''].join(':');
    const iOwe = me !== null && pub.due.some((d) => d.seat === me && d.done === null);
    const k = [step, pub.gone.map(Number).join(''), priv?.claim ?? '', priv?.call ?? '', iOwe].join('|');
    if (k !== key) {
      const first = key === '';
      const fresh = step !== stepKey && !first;
      key = k;
      stepKey = step;
      patch = () => {};
      if (pub.phase === 'over') buildOver(v);
      else if (pub.sub === 'give') buildGive(v, fresh);
      else if (pub.sub === 'take') buildTake(v, fresh);
      else if (pub.sub === 'flip') buildFlip(v, fresh);
      else if (pub.sub === 'claim') buildClaim(v, fresh);
      else if (pub.sub === 'call') buildCall(v);
      else if (pub.sub === 'board') buildBoard(v);
      else if (pub.phase === 'bus') buildBus(v, fresh);
      else buildWarm(v);
      if (end) end.hidden = pub.phase === 'over';
      if (fresh) play(pub);
    }
    countdown.sync(pub.timer, pub.limitMs);
    patch(v);
  }

  return {
    update: (v) => render(v),
    destroy() {
      ride.destroy();
      countdown.destroy();
      root.remove();
    },
  };
}
