import {
  drinkChip,
  DrinkCard,
  drinkText,
  fill,
  levelBadge,
  scaleDrink,
  WhoDrinks,
  type Drink,
} from '../../drink';
import {
  avatar,
  bigButton,
  buttonRow,
  injectStyle,
  note,
  PartyScreen,
  promptCard,
  scoreboard,
} from '../../party/kit';
import { seatColor } from '../../party/colors';
import { h } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import type { DoDAction, DoDPriv, DoDPub, DoDSettings, DoDView } from './engine';
import { PROMPT_BY_ID } from './prompts';

const CSS = `
.dod .dod-turn {
  display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap;
  padding: 10px 14px; border-radius: 20px; background: var(--panel); border: 1px solid var(--border-soft);
}
.dod .dod-turn-name { font-family: var(--font-display); font-size: 1.25rem; font-weight: 900; color: var(--text); }
.dod .dod-turn-sub { font-size: .88rem; color: var(--dim); font-weight: 700; }
.dod .dod-lvl-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  padding: 8px 12px; border-radius: 16px; background: rgba(255, 255, 255, .04); border: 1px solid var(--border-soft);
}
.dod .dod-lvl-info { display: flex; align-items: center; gap: 8px; font-size: .88rem; font-weight: 700; color: var(--dim); }
.dod .dod-lvl-btns { display: flex; gap: 6px; }
.dod .dod-group-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.dod .dod-group-list { display: flex; flex-direction: column; gap: 8px; }
.dod .dod-group-row {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 8px 12px; border-radius: 18px; background: var(--panel); border: 2px solid var(--border-soft);
}
.dod .dod-group-row.drank { border-color: var(--accent); background: rgba(255, 182, 39, .1); }
.dod .dod-group-row .avatar { --av: var(--ink); }
.dod .dod-group-name { flex: 1; min-width: 7ch; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dod .dod-group-pick.on { border-color: var(--accent); background: rgba(255, 182, 39, .2); color: var(--accent); }
.dod .dod-water-btn.on { border-color: var(--lvl-1); background: rgba(79, 209, 197, .2); color: var(--lvl-1); }
.dod .dod-water-refuse { min-height: 44px; }
`;

export function createUI(ctx: UICtx<DoDAction, DoDSettings>): GameUI<DoDPub, DoDPriv> {
  injectStyle('drink-or-dare', CSS);
  const scr = new PartyScreen(ctx.mount, { className: 'dod' });
  const cardView = new DrinkCard();
  const whoDrinks = new WhoDrinks();
  const names = ctx.players.map((p) => p.name);
  const nameOf = (s: Seat) => ctx.players[s]?.name ?? `Player ${s + 1}`;

  let lastCardKey = '';
  let groupDrank = new Set<Seat>();
  let groupWater = new Set<Seat>();
  let lastView: { view: DoDView; viewer: Seat | null; canAct: boolean } | null = null;

  const actAs = (a: DoDAction, seat: Seat) => ctx.act(a, seat);
  const anyLocalSeat = (): Seat => ctx.localSeats[0] ?? 0;

  function levelBar(pub: DoDPub, allowNudge: boolean): HTMLElement {
    const down = h('button', {
      class: 'btn tiny',
      text: '❄️ Calm down',
      attrs: { type: 'button' },
      on: { click: () => actAs({ t: 'level', delta: -1 }, anyLocalSeat()) },
    });
    down.disabled = !allowNudge || pub.level <= 1;

    const up = h('button', {
      class: 'btn tiny',
      text: '🔥 Turn it up',
      attrs: { type: 'button' },
      on: { click: () => actAs({ t: 'level', delta: 1 }, anyLocalSeat()) },
    });
    up.disabled = !allowNudge || pub.level >= pub.maxLevel;

    return h(
      'div',
      { class: 'dod-lvl-bar' },
      h('div', { class: 'dod-lvl-info' }, h('span', { text: 'Level:' }), levelBadge(pub.level)),
      h('div', { class: 'dod-lvl-btns' }, down, up),
    );
  }

  function renderGroupPicker(pub: DoDPub, drink: Drink, allowAct: boolean): HTMLElement {
    const live = ctx.players.filter((p) => !pub.gone[p.seat]);
    const allSelected = live.length > 0 && live.every((p) => groupDrank.has(p.seat));

    const toggleAll = h('button', {
      class: 'btn tiny',
      text: allSelected ? 'Clear all' : 'Everyone drank',
      attrs: { type: 'button' },
      on: {
        click: () => {
          if (allSelected) {
            groupDrank.clear();
            groupWater.clear();
          } else {
            for (const p of live) groupDrank.add(p.seat);
          }
          if (lastView) render(lastView.view, lastView.viewer, lastView.canAct);
        },
      },
    });
    toggleAll.disabled = !allowAct;

    const rows = live.map((p) => {
      const drank = groupDrank.has(p.seat);
      const isWater = groupWater.has(p.seat);
      const toggleDrank = h('button', {
        class: `btn tiny dod-group-pick${drank ? ' on' : ''}`,
        text: drank ? 'Drank ✓' : 'Tap if drank',
        attrs: { type: 'button', 'aria-pressed': String(drank) },
        on: {
          click: () => {
            if (groupDrank.has(p.seat)) {
              groupDrank.delete(p.seat);
              groupWater.delete(p.seat);
            } else {
              groupDrank.add(p.seat);
            }
            if (lastView) render(lastView.view, lastView.viewer, lastView.canAct);
          },
        },
      });
      toggleDrank.disabled = !allowAct;

      const waterBtn = h('button', {
        class: `btn tiny dod-water-btn${isWater ? ' on' : ''}`,
        text: isWater ? '💧 Water' : '💧 water instead',
        attrs: { type: 'button', 'aria-pressed': String(isWater) },
        on: {
          click: () => {
            if (groupWater.has(p.seat)) groupWater.delete(p.seat);
            else groupWater.add(p.seat);
            if (lastView) render(lastView.view, lastView.viewer, lastView.canAct);
          },
        },
      });
      waterBtn.disabled = !allowAct;

      const row = h(
        'div',
        { class: `dod-group-row${drank ? ' drank' : ''}` },
        avatar(p.name, p.seat, 'sm'),
        h('span', { class: 'dod-group-name', text: p.name }),
        drank ? drinkChip(isWater ? { k: 'water' } : drink) : null,
        toggleDrank,
        drank && drink.k !== 'water' ? waterBtn : null,
      );
      row.style.setProperty('--ink', seatColor(p.seat));
      return row;
    });

    return h(
      'div',
      { class: 'dod-group' },
      h('div', { class: 'dod-group-head' }, h('span', { class: 'dim', text: 'Tap who drank:' }), toggleAll),
      h('div', { class: 'dod-group-list' }, ...rows),
    );
  }

  function render(view: DoDView, _viewer: Seat | null, _canAct: boolean): void {
    const { pub } = view;
    const night = ctx.settings.night;
    const actorName = nameOf(pub.actor);
    const roundText = pub.rounds === 'endless' ? `Round ${pub.round}` : `Round ${pub.round} of ${pub.rounds}`;
    const isMyTurn = ctx.localSeats.includes(pub.actor);
    const allowNudge = ctx.localSeats.length > 0;

    if (pub.phase === 'over') {
      const top = Math.max(...pub.drinks);
      const leaders = pub.drinks.map((v, i) => (v === top ? nameOf(i) : '')).filter(Boolean);
      const unitWord = top === 1 ? '1 sip' : `${top} sips`;
      const overText = top > 0 ? `Most wasted: ${leaders.join(' & ')} (${unitWord})` : 'Everyone stayed sober!';
      scr.setHeader('Game over', 'Finished');
      scr.setPrompt(promptCard('Drink or Dare', overText, { sub: `${pub.turnCount} turns played`, tone: 'good' }));
      scr.setBody(scoreboard(ctx.players, pub.drinks, { me: ctx.localSeats.length === 1 ? ctx.localSeats[0] : null }));
      scr.setFooter();
      return;
    }

    const turnBanner = h(
      'div',
      { class: 'dod-turn' },
      avatar(actorName, pub.actor, 'md'),
      h('span', { class: 'dod-turn-name', text: `${actorName}'s turn` }),
      h('span', {
        class: 'dod-turn-sub',
        text:
          pub.phase === 'event'
            ? pub.event === 'water'
              ? 'Water break'
              : 'Round of Cheers'
            : pub.phase === 'pick'
              ? 'Truth or Dare?'
              : pub.card?.kind === 'truth'
                ? 'Truth'
                : pub.card?.kind === 'dare'
                  ? 'Dare'
                  : 'Group card',
      }),
    );

    if (pub.phase === 'event') {
      const isWater = pub.event === 'water';
      const eventKey = `event:${pub.turnCount}:${pub.event}`;
      if (eventKey !== lastCardKey) {
        lastCardKey = eventKey;
        ctx.sound(isWater ? 'claim' : 'chips');
      }
      if (isWater) {
        cardView.set({
          id: eventKey,
          level: 1,
          label: 'Hydration check',
          text: 'Water break! Everyone grab a glass of water before the next round.',
          drink: { k: 'water' },
        });
        scr.setHeader(roundText, 'Water break');
        scr.setPrompt(turnBanner);
        scr.setBody(cardView.el, levelBar(pub, allowNudge));
        scr.setFooter(
          isMyTurn
            ? bigButton('Hydrated 💧', () => (ctx.sound('claim'), actAs({ t: 'cheers' }, pub.actor)), { variant: 'primary' })
            : note(`Waiting for ${actorName} to continue…`, { pulse: true }),
        );
        return;
      }

      const scaled = scaleDrink({ k: 'sip', n: 1 }, night);
      cardView.set({
        id: eventKey,
        level: pub.level,
        label: 'Round of Cheers',
        text: `Glasses up! Everyone takes ${drinkText(scaled)} together.`,
        drink: scaled,
      });
      const live = ctx.players.filter((p) => !pub.gone[p.seat]);
      whoDrinks.set({
        key: eventKey,
        drinkers: live.map((p) => ({ seat: p.seat, name: p.name, drink: scaled })),
        confirmLabel: 'Cheers 🍻',
        disabled: !isMyTurn,
        onConfirm: (water) => {
          ctx.sound('chips');
          actAs({ t: 'cheers', water }, pub.actor);
        },
      });
      scr.setHeader(roundText, 'Cheers!');
      scr.setPrompt(turnBanner);
      scr.setBody(cardView.el, whoDrinks.el, levelBar(pub, allowNudge));
      scr.setFooter(isMyTurn ? null : note(`Waiting for ${actorName} to confirm Cheers…`, { pulse: true }));
      return;
    }

    if (pub.phase === 'pick') {
      lastCardKey = '';
      groupDrank.clear();
      groupWater.clear();
      scr.setHeader(roundText, 'Choose');
      scr.setPrompt(turnBanner);
      scr.setBody(
        levelBar(pub, allowNudge),
        note(isMyTurn ? `${actorName}, pick Truth, Dare, or Surprise me.` : `Waiting for ${actorName} to pick…`, { pulse: !isMyTurn }),
      );
      const endBtn = pub.rounds === 'endless' ? bigButton('End game', () => actAs({ t: 'end' }, anyLocalSeat()), { variant: 'ghost' }) : null;
      if (isMyTurn) {
        scr.setFooter(
          buttonRow(
            bigButton('Truth', () => (ctx.sound('flip'), actAs({ t: 'choose', kind: 'truth' }, pub.actor)), { variant: 'primary' }),
            bigButton('Dare', () => (ctx.sound('flip'), actAs({ t: 'choose', kind: 'dare' }, pub.actor)), { variant: 'primary' }),
          ),
          bigButton('Surprise me', () => (ctx.sound('shuffle'), actAs({ t: 'choose', kind: 'random' }, pub.actor))),
          endBtn,
        );
      } else {
        scr.setFooter(endBtn);
      }
      return;
    }

    // phase === 'card'
    const active = pub.card!;
    const raw = PROMPT_BY_ID.get(active.id);
    const defaultBase: Drink = active.kind === 'truth' ? { k: 'sip', n: 2 } : active.kind === 'dare' ? { k: 'sip', n: 3 } : { k: 'sip', n: 2 };
    const filledText = raw
      ? fill(raw.text, {
          names,
          actor: pub.actor,
          target: active.target ?? undefined,
          drink: raw.drink ?? defaultBase,
          rules: night,
        })
      : active.id;

    const cardKey = `${pub.turnCount}:${active.id}`;
    if (cardKey !== lastCardKey) {
      lastCardKey = cardKey;
      groupDrank.clear();
      groupWater.clear();
      ctx.sound('deal');
    }

    const label =
      active.kind === 'truth'
        ? `Truth · ${actorName}`
        : active.kind === 'dare'
          ? `Dare · ${actorName}`
          : 'Everyone · Group card';

    cardView.set({
      id: cardKey,
      level: active.level,
      label,
      text: filledText,
      drink: active.drink,
    });

    scr.setHeader(roundText, active.kind === 'truth' ? 'Truth' : active.kind === 'dare' ? 'Dare' : 'Group');
    scr.setPrompt(turnBanner);

    if (active.kind === 'group') {
      scr.setBody(cardView.el, renderGroupPicker(pub, active.drink, isMyTurn), levelBar(pub, allowNudge));
      scr.setFooter(
        isMyTurn
          ? bigButton('Cheers 🍻', () => {
              ctx.sound('chips');
              actAs({ t: 'group', drank: [...groupDrank].sort((a, b) => a - b), water: [...groupWater].sort((a, b) => a - b) }, pub.actor);
            }, { variant: 'primary' })
          : note(`Waiting for ${actorName} to log who drank…`, { pulse: true }),
      );
      return;
    }

    scr.setBody(cardView.el, levelBar(pub, allowNudge));
    if (isMyTurn) {
      scr.setFooter(
        buttonRow(
          bigButton('Done', () => (ctx.sound('claim'), actAs({ t: 'done' }, pub.actor)), { variant: 'good' }),
          bigButton(`Drink instead`, () => (ctx.sound('hit'), actAs({ t: 'refuse' }, pub.actor)), {
            variant: 'danger',
            sub: drinkText(active.drink),
          }),
        ),
        bigButton('💧 Water instead (0 units)', () => (ctx.sound('click'), actAs({ t: 'refuse', water: true }, pub.actor)), {
          variant: 'ghost',
        }),
      );
    } else {
      scr.setFooter(note(`Waiting for ${actorName}…`, { pulse: true }));
    }
  }

  return {
    update(view, viewer, canAct) {
      lastView = { view, viewer, canAct };
      render(view, viewer, canAct);
    },
    destroy() {
      whoDrinks.el.remove();
      scr.destroy();
    },
  };
}
