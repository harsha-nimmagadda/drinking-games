import { cardFace, DrinkCard, drinkText, fill, flipIn, rankWord, seatPicker, WhoDrinks, type Level } from '../../drink';
import { avatar, bigButton, buttonRow, injectStyle, note, PartyScreen, promptCard, scoreboard, TextEntry } from '../../party/kit';
import { seatColor } from '../../party/colors';
import { h, svgEl } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import { hostSeat, mateGroup, RULE_MAX, type RorAction, type RorPriv, type RorPub, type RorSettings, type RorView } from './engine';
import { RULE_BY_ID } from './rules';

const CSS = `
.ror .ror-turn {
  display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap;
  padding: 10px 14px; border-radius: 20px; background: var(--panel); border: 1px solid var(--border-soft);
}
.ror .ror-turn-name { font-family: var(--font-display); font-size: 1.3rem; font-weight: 900; }
.ror .ror-turn-sub { font-size: .9rem; color: var(--dim); font-weight: 700; }
.ror .ror-tablewrap { display: flex; justify-content: center; }
.ror .ror-table { position: relative; width: 260px; height: 260px; flex: none; }
.ror .ror-tablewrap.compact { height: 156px; overflow: hidden; }
.ror .ror-tablewrap.compact .ror-table { transform: scale(.6); transform-origin: top center; }
.ror .ror-back { position: absolute; left: 50%; top: 50%; width: 64px; height: 92px; pointer-events: none; }
.ror .ror-back .dk-pcard { box-shadow: 0 1px 3px rgba(0, 0, 0, .5); }
.ror .ror-cup {
  position: absolute; left: 50%; top: 50%; width: 112px; transform: translate(-50%, -50%);
  display: flex; flex-direction: column; align-items: center; gap: 2px;
}
.ror .ror-cup svg { width: 84px; height: 94px; }
.ror .ror-cup-label { font-weight: 900; font-size: .95rem; color: var(--accent); white-space: nowrap; }
.ror .ror-drawn { display: flex; justify-content: center; }
.ror .ror-hint { margin: 0; text-align: center; font-weight: 800; font-size: 1.05rem; }
.ror .ror-panel { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 18px; background: var(--panel); border: 1px solid var(--border-soft); }
.ror .ror-panel h3 { margin: 0; font-size: .85rem; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); }
.ror .ror-roster { display: flex; flex-wrap: wrap; gap: 8px; }
.ror .ror-who {
  display: flex; align-items: center; gap: 6px; padding: 4px 10px 4px 4px; border-radius: 999px;
  background: rgba(255, 255, 255, .05); border: 2px solid var(--border-soft); font-weight: 800; font-size: .95rem;
}
.ror .ror-who.turn { border-color: var(--accent); background: rgba(255, 182, 39, .12); }
.ror .ror-who.gone { opacity: .4; text-decoration: line-through; }
.ror .ror-who .avatar { --av: var(--ink); }
.ror .ror-who-name { max-width: 9ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ror .ror-badge { font-size: 1rem; }
.ror .ror-units { font-size: .8rem; color: var(--dim); font-variant-numeric: tabular-nums; }
.ror .ror-mates { display: flex; flex-wrap: wrap; gap: 8px; }
.ror .ror-chain { display: inline-flex; align-items: center; gap: 4px; padding: 4px 8px; border-radius: 999px; background: rgba(255, 46, 147, .12); border: 1px solid rgba(255, 46, 147, .4); }
.ror .ror-chain .avatar { --av: var(--ink); }
.ror .ror-rules { margin: 0; padding-left: 1.3em; display: flex; flex-direction: column; gap: 4px; font-weight: 700; line-height: 1.3; }
.ror .ror-rules small { color: var(--dim); font-weight: 600; }
.ror .ror-banner { text-align: center; font-weight: 800; padding: 8px 12px; border-radius: 14px; background: rgba(255, 182, 39, .12); border: 1px solid rgba(255, 182, 39, .4); }
`;

function rolePill(text: string): HTMLElement {
  return h('span', { class: 'ror-badge', text, attrs: { 'aria-hidden': 'true' } });
}

export function createUI(ctx: UICtx<RorAction, RorSettings>): GameUI<RorPub, RorPriv> {
  injectStyle('ring-of-rules', CSS);
  const scr = new PartyScreen(ctx.mount, { className: 'ror' });
  const cardView = new DrinkCard();
  const whoDrinks = new WhoDrinks();
  const names = ctx.players.map((p) => p.name);
  const nameOf = (s: Seat) => ctx.players[s]?.name ?? `Player ${s + 1}`;
  const night = ctx.settings.night;

  let mode: 'thumb' | 'quiz' | null = null;
  let lastKey = '';
  let lastView: RorView | null = null;
  let drawnEl: HTMLElement | null = null;

  const ruleEntry = new TextEntry({
    max: RULE_MAX,
    placeholder: 'Type your house rule',
    submitText: 'Make it law',
    onSubmit: (text) => {
      const seat = actSeat(lastView?.pub);
      if (seat !== null) ctx.act({ t: 'rule', text }, seat);
    },
  });

  const anyLocal = (): Seat => ctx.localSeats[0] ?? 0;
  /** The local seat that may resolve the current step: the drawer, or the host standing in. */
  function actSeat(pub: RorPub | undefined): Seat | null {
    if (!pub) return null;
    if (ctx.localSeats.includes(pub.actor)) return pub.actor;
    const host = hostSeat(pub);
    return ctx.localSeats.includes(host) ? host : null;
  }
  const act = (a: RorAction, seat: Seat | null) => {
    if (seat !== null) ctx.act(a, seat);
  };
  const rerender = () => {
    if (lastView) render(lastView);
  };

  function tableEl(pub: RorPub, compact: boolean): HTMLElement {
    const count = Math.ceil((pub.left * 26) / pub.deckSize);
    const backs: HTMLElement[] = [];
    for (let i = 0; i < count; i++) {
      const angle = (i * 360) / Math.max(count, 1);
      const back = h('div', { class: 'ror-back' }, cardFace(null, 'sm'));
      back.style.transform = `translate(-50%, -50%) rotate(${angle.toFixed(1)}deg) translateY(-92px) scale(.62)`;
      backs.push(back);
    }
    // The cup fills one quarter per king.
    const fillH = (pub.kings / 4) * 56;
    const cup = svgEl(
      'svg',
      { viewBox: '0 0 80 90', 'aria-hidden': 'true' },
      svgEl('clipPath', { id: 'ror-cupclip' }, svgEl('polygon', { points: '14,14 66,14 58,80 22,80' })),
      svgEl('rect', { x: 0, y: 80 - fillH, width: 80, height: fillH, fill: '#ffb627', 'clip-path': 'url(#ror-cupclip)' }),
      svgEl('polygon', { points: '14,14 66,14 58,80 22,80', fill: 'rgba(255,255,255,.08)', stroke: '#fff8e7', 'stroke-width': 3.5, 'stroke-linejoin': 'round' }),
      svgEl('rect', { x: 28, y: 80, width: 24, height: 6, rx: 3, fill: '#fff8e7' }),
    );
    const cupEl = h(
      'div',
      { class: 'ror-cup', attrs: { role: 'img', 'aria-label': `The Cup: ${pub.kings} of 4 kings drawn` } },
      cup,
      h('div', { class: 'ror-cup-label', text: `👑 ${pub.kings}/4` }),
    );
    const table = h('div', { class: 'ror-table' }, ...backs, cupEl);
    return h('div', { class: `ror-tablewrap${compact ? ' compact' : ''}` }, table);
  }

  function rosterEl(pub: RorPub): HTMLElement {
    const items = ctx.players.map((p) => {
      const gone = pub.gone[p.seat];
      const el = h(
        'span',
        { class: `ror-who${pub.actor === p.seat && pub.phase !== 'over' ? ' turn' : ''}${gone ? ' gone' : ''}` },
        avatar(p.name, p.seat, 'sm'),
        h('span', { class: 'ror-who-name', text: p.name }),
        pub.thumb?.seat === p.seat ? rolePill('👍') : null,
        pub.quiz?.seat === p.seat ? rolePill('❓') : null,
        h('span', { class: 'ror-units', text: String(pub.drinks[p.seat] ?? 0) }),
      );
      el.style.setProperty('--ink', seatColor(p.seat));
      return el;
    });
    const parts: (HTMLElement | null)[] = [h('h3', { text: 'Players  ·  👍 Thumb Boss  ·  ❓ Quiz Master' }), h('div', { class: 'ror-roster' }, ...items)];

    const seen = new Set<Seat>();
    const chains: HTMLElement[] = [];
    for (const [a] of pub.mates) {
      if (seen.has(a)) continue;
      const group = mateGroup(pub.mates, a);
      group.forEach((g) => seen.add(g));
      const chain = h('span', { class: 'ror-chain', attrs: { 'aria-label': `Mates: ${group.map(nameOf).join(', ')}` } });
      group.forEach((g, i) => {
        if (i > 0) chain.append(h('span', { text: '🔗', attrs: { 'aria-hidden': 'true' } }));
        const av = avatar(nameOf(g), g, 'sm');
        av.style.setProperty('--ink', seatColor(g));
        chain.append(av);
      });
      chains.push(chain);
    }
    if (chains.length) parts.push(h('h3', { text: 'Drinking mates' }), h('div', { class: 'ror-mates' }, ...chains));
    return h('div', { class: 'ror-panel' }, ...parts);
  }

  function houseRulesEl(pub: RorPub): HTMLElement | null {
    if (pub.custom.length === 0) return null;
    return h(
      'div',
      { class: 'ror-panel' },
      h('h3', { text: 'House rules (all game)' }),
      h('ol', { class: 'ror-rules' }, ...pub.custom.map((c) => h('li', {}, h('span', { text: c.text }), h('small', { text: `  - ${nameOf(c.by)}` })))),
    );
  }

  function render(view: RorView): void {
    const pub = view.pub;
    const actorName = nameOf(pub.actor);
    const resolver = actSeat(pub);
    const header = `${pub.left} cards left`;

    if (pub.phase === 'over') {
      const top = Math.max(0, ...pub.drinks);
      const leaders = pub.drinks.map((v, i) => (v === top ? nameOf(i) : '')).filter(Boolean);
      const headline =
        pub.endReason === 'cup' ? `${pub.finisher !== null ? nameOf(pub.finisher) : 'Someone'} drank the Cup!` : pub.endReason === 'deck' ? 'The deck is done' : 'Game over';
      scr.setHeader('Game over', header);
      scr.setPrompt(
        promptCard('Ring of Rules', headline, {
          sub: top > 0 ? `Thirstiest: ${leaders.join(' & ')}  ·  ${pub.turns} cards drawn` : `${pub.turns} cards drawn`,
          tone: 'good',
        }),
      );
      scr.setBody(scoreboard(ctx.players, pub.drinks, { me: ctx.localSeats.length === 1 ? ctx.localSeats[0] : null }), houseRulesEl(pub));
      scr.setFooter();
      return;
    }

    const def = pub.rule ? RULE_BY_ID.get(pub.rule.id) : undefined;
    const sub =
      pub.phase === 'draw' ? 'draws next' : pub.phase === 'drink' ? (pub.pending?.why ?? 'drink') : def?.name ?? 'rule';
    scr.setHeader(header, `Cup ${pub.kings}/4`);
    scr.setPrompt(
      h(
        'div',
        { class: 'ror-turn' },
        avatar(actorName, pub.actor, 'md'),
        h('span', { class: 'ror-turn-name', text: actorName }),
        h('span', { class: 'ror-turn-sub', text: sub }),
      ),
    );

    const compact = pub.phase !== 'draw';
    const body: (HTMLElement | null)[] = [tableEl(pub, compact)];
    let footer: (HTMLElement | null)[] = [];

    if (pub.card) {
      const key = `${pub.turns}:${pub.card.r}${pub.card.s}`;
      if (key !== lastKey) {
        lastKey = key;
        drawnEl = flipIn(h('div', { class: 'ror-drawn' }, cardFace(pub.card, 'lg')));
        ctx.sound('deal');
      }
      body.push(drawnEl);
    } else {
      lastKey = '';
      drawnEl = null;
    }

    if (def && pub.card) {
      const level = Math.min(4, Math.max(1, def.level)) as Level;
      cardView.set({
        id: `${pub.turns}:${def.id}`,
        level,
        label: `${rankWord(pub.card.r)} · ${def.name}`,
        text: fill(def.text, { names, actor: pub.actor, drink: def.drink, rules: night }),
        drink: pub.rule?.drink ?? undefined,
      });
      body.push(cardView.el);
    }

    if (pub.phase === 'draw') {
      mode = mode && (mode === 'thumb' ? pub.thumb : pub.quiz) ? mode : null;
      const isMine = ctx.localSeats.includes(pub.actor);
      body.push(note(isMine ? `${actorName}, draw a card.` : `Waiting for ${actorName} to draw…`, { pulse: !isMine }));
      const roleBtns: HTMLElement[] = [];
      if (pub.thumb) {
        roleBtns.push(
          bigButton('👍 Thumb down!', () => ((mode = mode === 'thumb' ? null : 'thumb'), rerender()), { variant: 'ghost', sub: `${nameOf(pub.thumb.seat)} is boss` }),
        );
      }
      if (pub.quiz) {
        roleBtns.push(
          bigButton('❓ Someone answered', () => ((mode = mode === 'quiz' ? null : 'quiz'), rerender()), { variant: 'ghost', sub: `${nameOf(pub.quiz.seat)} is Quiz Master` }),
        );
      }
      if (roleBtns.length) body.push(buttonRow(...roleBtns));
      if (mode) {
        const role = mode === 'thumb' ? pub.thumb! : pub.quiz!;
        const why = mode;
        body.push(
          h('p', { class: 'ror-hint', text: why === 'thumb' ? 'Who was the last thumb?' : 'Who answered the Quiz Master?' }),
          seatPicker(
            ctx.players,
            (seat) => {
              mode = null;
              ctx.sound('hit');
              act({ t: 'penalty', why, seat }, anyLocal());
            },
            { filter: (p) => !pub.gone[p.seat] && p.seat !== role.seat, sub: (p) => (pub.mates.some((m) => m.includes(p.seat)) ? '🔗 mates drink too' : undefined) },
          ),
        );
      }
      footer = [isMine ? bigButton('Draw a card', () => (ctx.sound('flip'), act({ t: 'draw' }, pub.actor)), { variant: 'primary' }) : null];
    } else if (pub.phase === 'rule' && def) {
      mode = null;
      const mine = resolver !== null;
      const wait = note(`Waiting for ${actorName}…`, { pulse: true });
      const skipBtn = (label: string) => bigButton(label, () => act({ t: 'skip' }, resolver), { variant: 'ghost' });
      switch (def.kind) {
        case 'target':
          body.push(
            h('p', { class: 'ror-hint', text: `${actorName}, who drinks?` }),
            seatPicker(ctx.players, (seat) => (ctx.sound('hit'), act({ t: 'pick', seat }, resolver)), { filter: (p) => !pub.gone[p.seat] && p.seat !== pub.actor, disabled: !mine }),
          );
          break;
        case 'loser':
          body.push(
            h('p', { class: 'ror-hint', text: 'Who lost?' }),
            seatPicker(ctx.players, (seat) => (ctx.sound('hit'), act({ t: 'pick', seat }, resolver)), {
              filter: (p) => !pub.gone[p.seat],
              disabled: !mine,
              sub: (p) => (pub.mates.some((m) => m.includes(p.seat)) ? '🔗 mates drink too' : undefined),
            }),
          );
          footer = [mine ? skipBtn('Nobody lost') : wait];
          break;
        case 'mate': {
          const linked = (seat: Seat) => pub.mates.some(([a, b]) => (a === pub.actor && b === seat) || (b === pub.actor && a === seat));
          body.push(
            h('p', { class: 'ror-hint', text: `${actorName}, pick a drinking mate` }),
            seatPicker(ctx.players, (seat) => (ctx.sound('claim'), act({ t: 'pick', seat }, resolver)), {
              filter: (p) => !pub.gone[p.seat] && p.seat !== pub.actor && !linked(p.seat),
              disabled: !mine,
            }),
          );
          footer = [mine ? skipBtn('No mate') : wait];
          break;
        }
        case 'rule':
          ruleEntry.setDisabled(!mine);
          body.push(mine ? h('div', { class: 'ror-panel' }, h('h3', { text: 'Your house rule' }), ruleEntry.el) : wait);
          footer = [mine ? skipBtn('Skip, no rule') : null];
          break;
        case 'dare':
          footer = mine
            ? [
                buttonRow(
                  bigButton('Done', () => (ctx.sound('claim'), act({ t: 'done' }, resolver)), { variant: 'good' }),
                  bigButton('Drink instead', () => (ctx.sound('hit'), act({ t: 'refuse' }, resolver)), { variant: 'danger', sub: pub.rule?.drink ? drinkText(pub.rule.drink) : undefined }),
                ),
              ]
            : [wait];
          break;
        default:
          // thumb / quiz / pour: just take it in
          footer = [mine ? bigButton('Got it', () => (ctx.sound('claim'), act({ t: 'ack' }, resolver)), { variant: 'primary' }) : wait];
      }
    } else if (pub.phase === 'drink' && pub.pending) {
      mode = null;
      const pend = pub.pending;
      const mine = resolver !== null;
      const key = `${pub.turns}:${pend.why}:${pend.seats.join(',')}`;
      whoDrinks.set({
        key,
        drinkers: pend.seats.map((seat) => ({ seat, name: nameOf(seat), drink: pend.drink })),
        confirmLabel: pend.finish ? 'Down the Cup 🍻' : 'Cheers 🍻',
        disabled: !mine,
        onConfirm: (water) => {
          ctx.sound('chips');
          act({ t: 'cheers', water }, resolver);
        },
      });
      body.push(
        pend.finish
          ? h('div', { class: 'ror-banner', text: `The 4th king! ${nameOf(pend.seats[0] ?? pub.actor)} drinks the whole Cup. Everyone cheer.` })
          : null,
        whoDrinks.el,
      );
      if (pend.seats.length > 1 && pub.rule && def?.kind !== 'cascade') body.push(note('Mates drink together 🔗'));
      footer = [mine ? null : note(`Waiting for ${actorName} to confirm…`, { pulse: true })];
    }

    body.push(rosterEl(pub), houseRulesEl(pub));
    const endBtn = h('button', {
      class: 'btn tiny',
      text: 'End game',
      attrs: { type: 'button' },
      on: { click: () => ctx.requestEnd?.() },
    });
    if (ctx.requestEnd) body.push(h('div', { class: 'pk-row' }, endBtn));
    scr.setBody(...body);
    scr.setFooter(...footer);
  }

  return {
    update(view) {
      lastView = view;
      render(view);
    },
    destroy() {
      whoDrinks.el.remove();
      scr.destroy();
    },
  };
}
