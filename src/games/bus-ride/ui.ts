import { cardFace, flipIn, rankName, rankWord, suitSymbol, type Card } from '../../drink/cards';
import { fill } from '../../drink/content';
import { drinkChip, drinkText, scaleDrink, seatPicker, levelBadge } from '../../drink';
import { avatar, bigButton, buttonRow, injectStyle, note, PartyScreen, promptCard, scoreboard } from '../../party/kit';
import { seatColor } from '../../party/colors';
import { h } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import { busGuesses, rowValue, warmGuesses, type BusAction, type BusPriv, type BusPub, type BusSettings, type BusView } from './engine';
import { DARE_BY_ID } from './prompts';

const CSS = `
.br .br-turn { display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; }
.br .br-turn-name { font-family: var(--font-display); font-size: 1.3rem; font-weight: 900; }
.br .br-cards { display: flex; justify-content: center; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 0; }
.br .br-cards .dk-pcard-md { width: clamp(64px, 20vw, 108px); height: clamp(90px, 28vw, 152px); }
.br .br-big { display: flex; justify-content: center; padding: 4px 0; }
.br .br-big .dk-pcard-lg { width: clamp(110px, 34vw, 150px); height: clamp(154px, 48vw, 212px); }
.br .br-verdict { text-align: center; font-family: var(--font-display); font-size: 1.5rem; font-weight: 900; }
.br .br-verdict.ok { color: var(--good); }
.br .br-verdict.bad { color: var(--danger); }
.br .br-chips { display: flex; justify-content: center; gap: 8px; flex-wrap: wrap; }
.br .br-table { display: flex; flex-direction: column; gap: 6px; }
.br .br-row {
  display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 16px;
  background: var(--panel); border: 2px solid var(--border-soft);
}
.br .br-row.me, .br .br-row.act { border-color: var(--ink); }
.br .br-row.gone { opacity: .4; }
.br .br-row .avatar { --av: var(--ink); flex: none; }
.br .br-row-name { flex: 1; min-width: 0; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.br .br-hand { display: flex; gap: 3px; flex: none; }
.br .br-hand .dk-pcard-sm { width: 34px; height: 48px; padding: 2px; border-radius: 6px; box-shadow: none; align-items: flex-start; }
.br .br-hand .dk-pcard-center, .br .br-hand .dk-pcard-corner.br { display: none; }
.br .br-hand .dk-pcard-rank { font-size: .8rem; }
.br .br-hand .dk-pcard-mini { width: 11px; height: 11px; }
.br .br-hand .dk-pcard.back { align-items: center; padding: 2px; }
.br .br-drinks { flex: none; font-weight: 900; font-size: .9rem; color: var(--accent); min-width: 3.6ch; text-align: right; }
.br .br-pyr { display: flex; flex-direction: column; gap: 6px; align-items: center; --cw: clamp(42px, calc((100vw - 76px) / 5.4), 78px); }
.br .br-pyr-row { display: flex; gap: 6px; justify-content: center; align-items: center; }
.br .br-pyr-val { font-size: .78rem; font-weight: 900; color: var(--dim); min-width: 3.6ch; text-align: right; flex: none; }
.br .br-pyr .dk-pcard-sm { width: var(--cw); height: calc(var(--cw) * 1.4); padding: 3px; border-radius: 8px; }
.br .br-pyr .dk-pcard.front .dk-pcard-rank { font-size: .85rem; }
.br .br-pyr .dk-pcard.cur { outline: 3px solid var(--accent); outline-offset: 2px; }
.br .br-pyr .dk-pcard.done { opacity: .75; }
.br .br-bus { display: flex; flex-direction: column; gap: 6px; padding: 8px 6px 2px; }
.br .br-bus-track { position: relative; display: flex; justify-content: space-between; align-items: flex-end; padding-top: 34px; }
.br .br-bus-track::before { content: ''; position: absolute; left: 14px; right: 14px; bottom: 15px; height: 6px; border-radius: 3px; background: rgba(255, 255, 255, .14); }
.br .br-stop {
  position: relative; z-index: 1; width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
  font-weight: 900; background: var(--panel-solid); border: 3px solid var(--border-soft); color: var(--dim);
}
.br .br-stop.done { background: var(--good); border-color: var(--good); color: #120d1c; }
.br .br-stop.next { border-color: var(--accent); color: var(--accent); }
.br .br-busicon { position: absolute; top: 0; font-size: 1.9rem; line-height: 1; transform: translateX(-50%); transition: left .4s cubic-bezier(.3, 1.4, .5, 1); }
.br .br-guess { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.br .br-guess.four { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.br .br-guess .btn { min-height: 64px; font-size: 1.15rem; }
.br .br-suit-red { color: #ff6b8a; }
.br .br-dare { padding: 10px 12px; border-radius: 16px; background: rgba(255, 46, 147, .12); border: 2px dashed var(--lvl-4, #ff2e93); text-align: center; font-weight: 700; line-height: 1.35; }
.br .br-claims { display: flex; flex-direction: column; gap: 8px; }
.br .br-mine { text-align: center; font-weight: 800; color: var(--dim); font-size: .9rem; }
`;

const GUESS_TEXT: Record<string, string> = {
  red: 'Red',
  black: 'Black',
  higher: 'Higher',
  lower: 'Lower',
  inside: 'Inside',
  outside: 'Outside',
  S: 'Spades ♠',
  H: 'Hearts ♥',
  D: 'Diamonds ♦',
  C: 'Clubs ♣',
};

const QUESTION = ['', 'Red or black?', 'Higher or lower?', 'Inside or outside?', 'Which suit?'];
const QUESTION_HELP = [
  '',
  'Guess the colour of your next card.',
  'Higher or lower than your first card? A tie counts as wrong.',
  'Between your first two cards, or outside them? A tie counts as wrong.',
  'Name the suit of your next card.',
];

export function createUI(ctx: UICtx<BusAction, BusSettings>): GameUI<BusPub, BusPriv> {
  injectStyle('bus-ride', CSS);
  const scr = new PartyScreen(ctx.mount, { className: 'br' });
  const names = ctx.players.map((p) => p.name);
  const nameOf = (s: Seat) => ctx.players[s]?.name ?? `Player ${s + 1}`;
  const night = ctx.settings.night;
  const isLocal = (s: Seat) => ctx.localSeats.includes(s);
  const sipsText = (n: number) => drinkText({ k: 'sip', n });

  let lastKey = '';

  const act = (a: BusAction, seat: Seat) => ctx.act(a, seat);
  const anySeat = (viewer: Seat | null): Seat => viewer ?? ctx.localSeats[0] ?? 0;

  function fresh(key: string): boolean {
    const f = key !== lastKey;
    lastKey = key;
    return f;
  }

  function cardEl(c: Card | null, size: 'sm' | 'md' | 'lg', animate = false): HTMLElement {
    const el = cardFace(c, size);
    return animate ? flipIn(el) : el;
  }

  function turnBanner(seat: Seat, sub: string): HTMLElement {
    return h('div', { class: 'br-turn' }, avatar(nameOf(seat), seat, 'md'), h('span', { class: 'br-turn-name', text: `${nameOf(seat)}` }), h('span', { class: 'dim', text: sub }));
  }

  function tablePanel(pub: BusPub, viewer: Seat | null, view: BusView): HTMLElement {
    const rows = ctx.players.map((p) => {
      const mine = view.priv && viewer === p.seat ? view.priv.hand : null;
      const cards = mine ?? pub.hands[p.seat] ?? [];
      const active = pub.phase !== 'over' && (pub.phase === 'warm' ? pub.turn === p.seat : pub.phase === 'bus' ? pub.rider === p.seat : false);
      const row = h(
        'div',
        { class: `br-row${pub.gone[p.seat] ? ' gone' : ''}${active ? ' act' : ''}${viewer === p.seat ? ' me' : ''}` },
        avatar(p.name, p.seat, 'sm'),
        h('span', { class: 'br-row-name', text: p.name }),
        h('div', { class: 'br-hand' }, ...cards.map((c) => cardFace(c, 'sm'))),
        h('span', { class: 'br-drinks', text: `🍺${pub.drinks[p.seat] ?? 0}` }),
      );
      row.style.setProperty('--ink', seatColor(p.seat));
      return row;
    });
    return h('div', { class: 'br-table' }, ...rows);
  }

  function pyramid(pub: BusPub): HTMLElement {
    const wrap = h('div', { class: 'br-pyr' });
    const starts: number[] = [];
    let acc = 0;
    for (const r of pub.rows) {
      starts.push(acc);
      acc += r;
    }
    for (let r = pub.rows.length - 1; r >= 0; r--) {
      const row = h('div', { class: 'br-pyr-row' }, h('span', { class: 'br-pyr-val', text: `×${r + 1}` }));
      for (let i = 0; i < pub.rows[r]!; i++) {
        const idx = starts[r]! + i;
        const c = pub.pyr[idx] ?? null;
        const el = cardFace(c, 'sm');
        if (idx === pub.flipped - 1) el.classList.add('cur');
        else if (idx < pub.flipped) el.classList.add('done');
        row.append(el);
      }
      wrap.append(row);
    }
    return wrap;
  }

  function busBar(pub: BusPub): HTMLElement {
    const track = h('div', { class: 'br-bus-track' });
    for (let i = 0; i < pub.need; i++) {
      const cls = i < pub.streak.length ? 'done' : i === pub.streak.length ? 'next' : '';
      track.append(h('span', { class: `br-stop ${cls}`, text: i < pub.streak.length ? '✓' : String(i + 1) }));
    }
    const bus = h('span', { class: 'br-busicon', text: '🚌', attrs: { 'aria-hidden': 'true' } });
    // position over the next stop (stops spread evenly with 16px half-width margins)
    const frac = pub.need > 1 ? Math.min(pub.streak.length, pub.need - 1) / (pub.need - 1) : 0;
    bus.style.left = `calc(16px + (100% - 32px) * ${frac})`;
    track.append(bus);
    return h(
      'div',
      { class: 'br-bus' },
      track,
      h('div', { class: 'dim', attrs: { style: 'text-align:center;font-weight:700' }, text: `${pub.streak.length} of ${pub.need} in a row · flip ${pub.flips} of 30` }),
    );
  }

  function guessButtons(options: readonly string[], seat: Seat, enabled: boolean): HTMLElement {
    const grid = h('div', { class: `br-guess${options.length > 2 ? ' four' : ''}` });
    for (const g of options) {
      const b = h('button', {
        class: 'btn big',
        text: GUESS_TEXT[g] ?? g,
        attrs: { type: 'button' },
        on: {
          click: () => {
            ctx.sound('flip');
            act({ t: 'guess', g: g as never }, seat);
          },
        },
      });
      if (g === 'H' || g === 'D' || g === 'red') b.classList.add('br-suit-red');
      b.disabled = !enabled;
      grid.append(b);
    }
    return grid;
  }

  function giveBlock(pub: BusPub, viewer: Seat | null): { body: HTMLElement[]; foot: HTMLElement[] } {
    const head = pub.owed[0]!;
    const mine = isLocal(head.seat);
    const picker = seatPicker(
      ctx.players,
      (to) => {
        ctx.sound('chip');
        act({ t: 'give', to }, head.seat);
      },
      { filter: (p) => p.seat !== head.seat && !pub.gone[p.seat], disabled: !mine, columns: 2 },
    );
    void viewer;
    return {
      body: [
        h('div', { class: 'br-chips' }, drinkChip({ k: 'sip', n: Math.min(20, head.n) })),
        h('p', { class: 'pk-note', text: head.n > 20 ? `That is ${head.n} sips in total.` : '' }),
        picker,
      ],
      foot: mine ? [] : [note(`Waiting for ${nameOf(head.seat)} to pick who drinks…`, { pulse: true })],
    };
  }

  function render(view: BusView, viewer: Seat | null, _canAct: boolean): void {
    const { pub } = view;

    if (pub.phase === 'over') {
      const reasonText =
        pub.endReason === 'bus'
          ? `${nameOf(pub.rider)} made it off the bus in ${pub.flips} flips.`
          : pub.endReason === 'breakdown'
            ? `The bus broke down after ${pub.flips} flips. ${nameOf(pub.rider)} walks free.`
            : 'Someone left the table, so that is the end of the ride.';
      scr.setHeader('Game over', 'Finished');
      scr.setPrompt(promptCard('Bus Ride', pub.endReason === 'left' ? 'Game over' : `${nameOf(pub.rider)} rode the bus`, { sub: reasonText, tone: 'good' }));
      scr.setBody(scoreboard(ctx.players, pub.drinks, { me: ctx.localSeats.length === 1 ? ctx.localSeats[0] : null }), h('p', { class: 'pk-note', text: 'Scores are total sips drunk.' }));
      scr.setFooter();
      return;
    }

    const table = tablePanel(pub, viewer, view);

    // ---------------- warm-up ----------------
    if (pub.phase === 'warm') {
      const seat = pub.turn;
      const name = nameOf(seat);
      const hand = (pub.hands[seat] ?? []).filter((c): c is Card => c !== null);
      scr.setHeader(`Warm-up ${pub.round} of 4`, QUESTION[pub.round]);
      const n = scaleDrink({ k: 'sip', n: pub.round }, night);
      const nText = drinkText(n);
      if (pub.sub === 'guess') {
        lastKey = '';
        scr.setPrompt(promptCard(`${name} · round ${pub.round}`, QUESTION[pub.round]!, { sub: `${QUESTION_HELP[pub.round]} Wrong: drink ${nText}. Right: hand out ${nText}.` }));
        const row = h('div', { class: 'br-cards' }, ...hand.map((c) => cardFace(c, 'md')), cardFace(null, 'md'));
        scr.setBody(row, table);
        scr.setFooter(isLocal(seat) ? guessButtons(warmGuesses(pub.round), seat, true) : note(`${name} is guessing…`, { pulse: true }));
        return;
      }
      const l = pub.last;
      const animate = fresh(`w${pub.round}:${seat}:${l?.card?.r}${l?.card?.s}`);
      const verdict = h('div', { class: `br-verdict ${l?.ok ? 'ok' : 'bad'}`, text: l?.ok ? 'Correct!' : 'Wrong!' });
      const big = h('div', { class: 'br-big' }, cardEl(l?.card ?? null, 'lg', animate));
      scr.setPrompt(turnBanner(seat, `guessed ${GUESS_TEXT[l?.g ?? ''] ?? ''}`));
      if (pub.sub === 'give') {
        const g = giveBlock(pub, viewer);
        scr.setBody(big, verdict, h('p', { class: 'pk-note', text: `${name}, hand out ${nText}: pick who drinks.` }), ...g.body, table);
        scr.setFooter(...g.foot);
        return;
      }
      // result (wrong): settle the drink
      const p = pub.pending!;
      const dareP = p.dare ? DARE_BY_ID.get(p.dare) : undefined;
      const dareText = dareP ? fill(dareP.text, { names, actor: seat, rules: night }) : null;
      const mine = isLocal(p.seat);
      scr.setBody(
        big,
        verdict,
        h('div', { class: 'br-chips' }, drinkChip({ k: 'sip', n: p.n })),
        dareText ? h('div', { class: 'br-dare' }, h('div', { class: 'dim', text: 'Or do a dare instead' }), h('div', { text: dareText }), levelBadge(4)) : null,
        table,
      );
      scr.setFooter(
        mine
          ? h(
              'div',
              { class: 'pk-foot' },
              bigButton('Drink', () => (ctx.sound('hit'), act({ t: 'next', how: 'drink' }, p.seat)), { variant: 'danger', sub: sipsText(p.n) }),
              dareText ? bigButton('Do the dare', () => act({ t: 'next', how: 'dare' }, p.seat), { variant: 'primary' }) : null,
              bigButton('💧 Water instead', () => act({ t: 'next', how: 'water' }, p.seat), { variant: 'ghost' }),
            )
          : note(`${name} is settling up…`, { pulse: true }),
      );
      return;
    }

    // ---------------- pyramid ----------------
    if (pub.phase === 'pyr') {
      const total = pub.pyr.length;
      scr.setHeader(`Pyramid · ${pub.flipped} of ${total}`, 'Hand out drinks');
      const cur = pub.flipped > 0 ? pub.pyr[pub.flipped - 1] : null;
      const value = cur ? rowValue(pub.rows, pub.flipped - 1) : 0;
      const valueText = cur ? drinkText(scaleDrink({ k: 'sip', n: value }, night)) : '';
      const reveals = pub.reveals.map((r) =>
        h('p', {
          class: 'pk-note',
          text: r.truth
            ? `${nameOf(r.seat)} told the truth: ${r.by.map(nameOf).join(' & ')} drink${r.by.length === 1 ? 's' : ''} double!`
            : `${nameOf(r.seat)} was LYING and drinks double!`,
        }),
      );
      const header = cur
        ? promptCard(`Row ×${value} · ${valueText} per match`, `${rankName(cur.r)}${suitSymbol(cur.s)}  ${rankWord(cur.r)}s`, {
            sub: 'Anyone holding a card of this rank hands out drinks.',
          })
        : promptCard('The pyramid', 'Flip the first card', { sub: 'Bottom row first. Higher rows are worth more sips.' });
      if (cur && fresh(`p${pub.flipped}`)) header.classList.add('dk-flip-in');

      if (pub.sub === 'flip') {
        scr.setPrompt(header);
        scr.setBody(...reveals, pyramid(pub), table);
        const seat = anySeat(viewer);
        scr.setFooter(bigButton(pub.flipped === 0 ? 'Flip the first card' : 'Flip next card', () => (ctx.sound('flip'), act({ t: 'flip' }, seat)), { variant: 'primary' }));
        return;
      }
      if (pub.sub === 'give') {
        const g = giveBlock(pub, viewer);
        const head = pub.owed[0]!;
        scr.setPrompt(header);
        scr.setBody(h('p', { class: 'pk-note', text: `${nameOf(head.seat)} matched! Hand out ${head.n} sip${head.n === 1 ? '' : 's'}.` }), ...reveals, ...g.body, pyramid(pub));
        scr.setFooter(...g.foot);
        return;
      }
      // claim / call (liar mode, online)
      const mineHand = view.priv?.hand ?? [];
      const myHandRow = h('div', { class: 'br-cards' }, ...mineHand.map((c) => cardFace(c, 'sm')));
      const mineSeats = ctx.localSeats.filter((s) => !pub.gone[s]);
      if (pub.sub === 'claim') {
        scr.setPrompt(header);
        const undecided = mineSeats.filter((s) => pub.claims[s] === null);
        scr.setBody(h('div', { class: 'br-mine', text: 'Your hand (secret)' }), myHandRow, pyramid(pub), table);
        scr.setFooter(
          ...(undecided.length
            ? undecided.map((s) =>
                buttonRow(
                  bigButton('I have it', () => act({ t: 'claim', yes: true }, s), { variant: 'good', sub: 'Maybe bluff…' }),
                  bigButton('Not me', () => act({ t: 'claim', yes: false }, s), { variant: 'ghost' }),
                ),
              )
            : [note('Waiting for everyone to claim…', { pulse: true })]),
        );
        return;
      }
      const claimers = Array.from({ length: pub.n }, (_, i) => i).filter((i) => pub.claims[i] === true && !pub.gone[i]);
      const undecided = mineSeats.filter((s) => pub.calls[s] === null);
      scr.setPrompt(header);
      scr.setBody(
        h('p', { class: 'pk-note', text: 'Who is bluffing? Call Liar! A false claim drinks double; a wrong call drinks double.' }),
        h('div', { class: 'br-mine', text: 'Your hand (secret)' }),
        myHandRow,
        table,
      );
      scr.setFooter(
        ...(undecided.length
          ? undecided.map((s) =>
              h(
                'div',
                { class: 'br-claims' },
                ...claimers
                  .filter((c) => c !== s)
                  .map((c) => bigButton(`Liar! ${nameOf(c)}`, () => (ctx.sound('knock'), act({ t: 'call', target: c }, s)), { variant: 'danger' })),
                bigButton('No call', () => act({ t: 'call', target: null }, s), { variant: 'ghost' }),
              ),
            )
          : [note('Waiting for the others to decide…', { pulse: true })]),
      );
      return;
    }

    // ---------------- the bus ----------------
    const rider = pub.rider;
    const name = nameOf(rider);
    const step = pub.streak.length;
    scr.setHeader(`The Bus · ${step} of ${pub.need}`, `${name} rides`);
    const l = pub.last;
    if (pub.sub === 'result' && pub.pending) {
      const p = pub.pending;
      const animate = fresh(`b${pub.flips}`);
      scr.setPrompt(turnBanner(rider, `guessed ${GUESS_TEXT[l?.g ?? ''] ?? ''}`));
      scr.setBody(
        busBar(pub),
        h('div', { class: 'br-big' }, cardEl(l?.card ?? null, 'lg', animate)),
        h('div', { class: 'br-verdict bad', text: 'Wrong! The streak resets.' }),
        h('div', { class: 'br-chips' }, drinkChip({ k: 'sip', n: p.n })),
      );
      scr.setFooter(
        isLocal(p.seat)
          ? h(
              'div',
              { class: 'pk-foot' },
              bigButton('Drink', () => (ctx.sound('hit'), act({ t: 'next', how: 'drink' }, p.seat)), { variant: 'danger', sub: sipsText(p.n) }),
              bigButton('💧 Water instead', () => act({ t: 'next', how: 'water' }, p.seat), { variant: 'ghost' }),
            )
          : note(`${name} is paying up…`, { pulse: true }),
      );
      return;
    }
    fresh(`bg${pub.flips}`);
    const first = pub.flips === 0;
    scr.setPrompt(
      promptCard(first ? 'Bus time' : `${name} · stop ${step + 1}`, first ? `${name} rides the bus` : step % 2 === 0 ? 'Red or black?' : 'Higher or lower?', {
        sub: first
          ? `Get ${pub.need} right in a row. Every miss: drink one sip per card flipped, then start over. Ties are wrong.`
          : step % 2 === 0
            ? 'Guess the colour of the next card.'
            : 'Higher or lower than the card before? A tie is wrong.',
        tone: 'bad',
      }),
    );
    const prev = pub.streak.length;
    const cardsRow = h('div', { class: 'br-cards' }, ...pub.streak.map((c, i) => cardEl(c, 'md', i === prev - 1)), cardFace(null, 'md'));
    scr.setBody(busBar(pub), cardsRow, table);
    scr.setFooter(isLocal(rider) ? guessButtons(busGuesses(step), rider, true) : note(`${name} is guessing…`, { pulse: true }));
  }

  return {
    update(view, viewer, canAct) {
      render(view, viewer, canAct);
    },
    destroy() {
      scr.destroy();
    },
  };
}
