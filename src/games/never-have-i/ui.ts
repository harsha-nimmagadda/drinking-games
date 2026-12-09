import { DrinkCard, drinkText, levelBadge, WhoDrinks } from '../../drink';
import { seatColor } from '../../party/colors';
import {
  avatar,
  bigButton,
  buttonRow,
  injectStyle,
  note,
  PartyScreen,
  promptCard,
  scoreboard,
  TextEntry,
} from '../../party/kit';
import { h } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import {
  computeAwards,
  type ActivePrompt,
  type NHAction,
  type NHPriv,
  type NHPub,
  type NHSettings,
  type NHView,
} from './engine';
import { PROMPT_BY_ID } from './prompts';

const CSS = `
.nhi .nhi-reader {
  display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap;
  padding: 8px 14px; border-radius: 20px; background: var(--panel); border: 1px solid var(--border-soft);
}
.nhi .nhi-reader-name { font-family: var(--font-display); font-size: 1.15rem; font-weight: 900; color: var(--text); }
.nhi .nhi-reader-sub { font-size: .86rem; color: var(--dim); font-weight: 700; }

.nhi .nhi-lvl-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  padding: 8px 12px; border-radius: 16px; background: rgba(255, 255, 255, .04); border: 1px solid var(--border-soft);
}
.nhi .nhi-lvl-info { display: flex; align-items: center; gap: 8px; font-size: .88rem; font-weight: 700; color: var(--dim); }
.nhi .nhi-lvl-btns { display: flex; gap: 6px; }

.nhi .nhi-grid-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.nhi .nhi-grid-title { font-size: .92rem; font-weight: 800; color: var(--dim); }
.nhi .nhi-grid-actions { display: flex; align-items: center; gap: 6px; }
.nhi .nhi-grid {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; width: 100%;
}
@media (min-width: 560px) {
  .nhi .nhi-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
.nhi .nhi-tile {
  --ink: var(--accent);
  display: flex; align-items: center; gap: 10px; text-align: left;
  min-height: 62px; padding: 10px 12px; border-radius: 18px;
  background: var(--panel); border: 2px solid var(--border-soft); color: var(--text);
  transition: transform .08s, border-color .12s, background .12s;
}
.nhi .nhi-tile .avatar { --av: var(--ink); }
.nhi .nhi-tile:active:not(:disabled) { transform: scale(.97); }
.nhi .nhi-tile.on {
  border-color: var(--accent);
  background: rgba(255, 182, 39, .18);
  box-shadow: 0 0 0 1px var(--accent) inset;
}
.nhi .nhi-tile-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.nhi .nhi-tile-name { font-weight: 800; font-size: .96rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nhi .nhi-tile-tag { font-size: .78rem; font-weight: 800; color: var(--dim); }
.nhi .nhi-tile.on .nhi-tile-tag { color: var(--accent); }

.nhi .nhi-status-wrap { display: flex; flex-direction: column; gap: 8px; }
.nhi .nhi-status-head { font-size: .88rem; font-weight: 800; color: var(--dim); text-align: center; }
.nhi .nhi-status-chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
.nhi .nhi-ans-chip {
  display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 6px;
  border-radius: 999px; font-size: .82rem; font-weight: 800;
  background: rgba(255, 255, 255, .05); border: 1px solid var(--border-soft); color: var(--dim);
}
.nhi .nhi-ans-chip.done {
  background: rgba(61, 220, 132, .16); border-color: rgba(61, 220, 132, .45); color: var(--text);
}

.nhi .nhi-locked {
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  padding: 12px 14px; border-radius: 18px; text-align: center;
  background: rgba(255, 255, 255, .06); border: 1.5px solid var(--border-soft);
}
.nhi .nhi-locked-main { font-weight: 900; font-size: 1.05rem; color: var(--text); }

.nhi .nhi-callout {
  padding: 12px 14px; border-radius: 20px; text-align: center;
  display: flex; flex-direction: column; gap: 4px;
  background: var(--panel); border: 2px solid var(--border-soft);
}
.nhi .nhi-callout.only-you {
  border-color: var(--pink);
  background: rgba(255, 46, 147, .14);
}
.nhi .nhi-callout.nobody {
  border-color: var(--lvl-1);
  background: rgba(79, 209, 197, .12);
}
.nhi .nhi-callout-title { font-family: var(--font-display); font-size: 1.25rem; font-weight: 900; color: var(--text); }
.nhi .nhi-callout-sub { font-size: .92rem; font-weight: 700; color: var(--text); line-height: 1.35; }
.nhi .nhi-story { font-size: .88rem; font-weight: 800; color: var(--accent); margin-top: 2px; }

.nhi .nhi-safe-wrap { display: flex; flex-direction: column; gap: 6px; padding-top: 2px; }
.nhi .nhi-safe-label { font-size: .82rem; font-weight: 800; color: var(--dim); }
.nhi .nhi-safe-list { display: flex; flex-wrap: wrap; gap: 6px; }

.nhi .nhi-awards { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 8px; }
.nhi .nhi-award {
  display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: 16px;
  background: var(--panel); border: 1.5px solid var(--border-soft);
}
.nhi .nhi-award-k { font-size: .78rem; font-weight: 900; text-transform: uppercase; letter-spacing: .06em; color: var(--accent); }
.nhi .nhi-award-v { font-weight: 900; font-size: 1rem; color: var(--text); }
.nhi .nhi-award-sub { font-size: .82rem; color: var(--dim); font-weight: 700; }
`;

function formatPromptSentence(raw: string): string {
  const trimmed = raw.trim();
  if (/^never have i ever\b/i.test(trimmed)) return trimmed;
  return `Never have I ever ${trimmed}`;
}

function promptText(active: ActivePrompt): string {
  if (active.customText !== null) return formatPromptSentence(active.customText);
  if (active.id !== null) {
    const raw = PROMPT_BY_ID.get(active.id);
    if (raw) return formatPromptSentence(raw.text);
  }
  return 'Never have I ever...';
}

export function createUI(ctx: UICtx<NHAction, NHSettings>): GameUI<NHPub, NHPriv> {
  injectStyle('never-have-i', CSS);
  const scr = new PartyScreen(ctx.mount, { className: 'nhi' });
  const cardView = new DrinkCard();
  const whoDrinks = new WhoDrinks();
  const nameOf = (s: Seat, pub?: NHPub) => pub?.names[s] ?? ctx.players[s]?.name ?? `Player ${s + 1}`;
  const anyLocalSeat = (): Seat => ctx.localSeats[0] ?? 0;

  let currentReader: Seat = 0;
  const textEntry = new TextEntry({
    max: 100,
    placeholder: 'e.g. texted my boss by mistake',
    submitText: 'Ask it!',
    onSubmit: (text) => {
      ctx.sound('flip');
      ctx.act({ t: 'writePrompt', text }, currentReader);
    },
  });

  let passSelected = new Set<Seat>();
  let lastRoundKey = '';
  let lastRevealKey = '';
  let lastView: { view: NHView; viewer: Seat | null; canAct: boolean } | null = null;

  scr.countdown.onLow = () => ctx.sound('tick');

  function levelBar(pub: NHPub, allowNudge: boolean): HTMLElement {
    const down = h('button', {
      class: 'btn tiny',
      text: '❄️ Calm down',
      attrs: { type: 'button' },
      on: { click: () => ctx.act({ t: 'level', delta: -1 }, anyLocalSeat()) },
    });
    down.disabled = !allowNudge || pub.level <= 1;

    const up = h('button', {
      class: 'btn tiny',
      text: '🔥 Turn it up',
      attrs: { type: 'button' },
      on: { click: () => ctx.act({ t: 'level', delta: 1 }, anyLocalSeat()) },
    });
    up.disabled = !allowNudge || pub.level >= pub.maxLevel;

    return h(
      'div',
      { class: 'nhi-lvl-bar' },
      h('div', { class: 'nhi-lvl-info' }, h('span', { text: 'Level:' }), levelBadge(pub.level)),
      h('div', { class: 'nhi-lvl-btns' }, down, up),
    );
  }

  function readerBanner(pub: NHPub, sub: string): HTMLElement {
    const readerName = nameOf(pub.reader, pub);
    return h(
      'div',
      { class: 'nhi-reader' },
      avatar(readerName, pub.reader, 'md'),
      h('span', { class: 'nhi-reader-name', text: `Reader: ${readerName}` }),
      h('span', { class: 'nhi-reader-sub', text: sub }),
    );
  }

  function renderPassGrid(pub: NHPub, allowAct: boolean): HTMLElement {
    const live = ctx.players.filter((p) => !pub.gone[p.seat]);
    const allSelected = live.length > 0 && live.every((p) => passSelected.has(p.seat));

    const toggleAll = h('button', {
      class: 'btn tiny',
      text: allSelected ? 'Clear all' : 'Everyone',
      attrs: { type: 'button' },
      on: {
        click: () => {
          if (allSelected) passSelected.clear();
          else for (const p of live) passSelected.add(p.seat);
          ctx.sound('click');
          if (lastView) render(lastView.view, lastView.viewer, lastView.canAct);
        },
      },
    });
    toggleAll.disabled = !allowAct;

    const tiles = live.map((p) => {
      const on = passSelected.has(p.seat);
      const tile = h(
        'button',
        {
          class: `nhi-tile${on ? ' on' : ''}`,
          attrs: { type: 'button', 'aria-pressed': String(on) },
          on: {
            click: () => {
              if (passSelected.has(p.seat)) passSelected.delete(p.seat);
              else passSelected.add(p.seat);
              ctx.sound('chip');
              if (lastView) render(lastView.view, lastView.viewer, lastView.canAct);
            },
          },
        },
        avatar(p.name, p.seat, 'md'),
        h(
          'span',
          { class: 'nhi-tile-meta' },
          h('span', { class: 'nhi-tile-name', text: p.name }),
          h('span', { class: 'nhi-tile-tag', text: on ? 'I have 🍺' : 'Tap if done' }),
        ),
      );
      tile.style.setProperty('--ink', seatColor(p.seat));
      tile.disabled = !allowAct;
      return tile;
    });

    const countText = passSelected.size === 0 ? 'Nobody tapped yet' : `${passSelected.size} tapped`;
    return h(
      'div',
      { class: 'nhi-grid-wrap' },
      h(
        'div',
        { class: 'nhi-grid-head' },
        h('span', { class: 'nhi-grid-title', text: `Tap everyone who has done it (${countText}):` }),
        h('div', { class: 'nhi-grid-actions' }, toggleAll),
      ),
      h('div', { class: 'nhi-grid', attrs: { role: 'group', 'aria-label': 'Players who have done it' } }, ...tiles),
    );
  }

  function renderOnlineStatus(pub: NHPub): HTMLElement {
    const live = ctx.players.filter((p) => !pub.gone[p.seat]);
    const doneCount = live.filter((p) => pub.answered[p.seat]).length;
    return h(
      'div',
      { class: 'nhi-status-wrap' },
      h('div', { class: 'nhi-status-head', text: `Answered: ${doneCount} / ${live.length}` }),
      h(
        'div',
        { class: 'nhi-status-chips' },
        ...live.map((p) => {
          const done = !!pub.answered[p.seat];
          return h(
            'span',
            { class: `nhi-ans-chip${done ? ' done' : ''}` },
            avatar(p.name, p.seat, 'sm'),
            h('span', { text: done ? `${p.name} ✓` : p.name }),
          );
        }),
      ),
    );
  }

  function renderAwards(pub: NHPub): HTMLElement | null {
    const awards = computeAwards(pub);
    const joinNames = (seats: Seat[]) => seats.map((s) => nameOf(s, pub)).join(' & ');
    const cards: HTMLElement[] = [];

    if (awards.guiltiest) {
      cards.push(
        h(
          'div',
          { class: 'nhi-award' },
          h('span', { class: 'nhi-award-k', text: '🏆 Guiltiest' }),
          h('span', { class: 'nhi-award-v', text: joinNames(awards.guiltiest.seats) }),
          h('span', { class: 'nhi-award-sub', text: `${awards.guiltiest.count} / ${Math.max(1, pub.roundsCompleted)} rounds` }),
        ),
      );
    }
    if (awards.saint) {
      cards.push(
        h(
          'div',
          { class: 'nhi-award' },
          h('span', { class: 'nhi-award-k', text: '😇 Saint' }),
          h('span', { class: 'nhi-award-v', text: joinNames(awards.saint.seats) }),
          h('span', { class: 'nhi-award-sub', text: `${awards.saint.count} guilty` }),
        ),
      );
    }
    if (awards.darkHorse) {
      const c = awards.darkHorse.count;
      cards.push(
        h(
          'div',
          { class: 'nhi-award' },
          h('span', { class: 'nhi-award-k', text: '🦄 Dark Horse' }),
          h('span', { class: 'nhi-award-v', text: joinNames(awards.darkHorse.seats) }),
          h('span', { class: 'nhi-award-sub', text: `${c} "Only you!"${c === 1 ? '' : 's'}` }),
        ),
      );
    }
    return cards.length ? h('div', { class: 'nhi-awards' }, ...cards) : null;
  }

  function render(view: NHView, viewer: Seat | null, canAct: boolean): void {
    const { pub, priv } = view;
    currentReader = pub.reader;
    const readerName = nameOf(pub.reader, pub);
    const roundText = pub.rounds === 'endless' ? `Round ${pub.round}` : `Round ${pub.round} of ${pub.rounds}`;
    const isReader = ctx.localSeats.includes(pub.reader);
    const allowNudge = ctx.localSeats.length > 0;
    const endBtn =
      pub.rounds === 'endless' && allowNudge
        ? bigButton('End game', () => ctx.act({ t: 'end' }, anyLocalSeat()), { variant: 'ghost' })
        : null;

    if (pub.phase === 'over') {
      scr.countdown.sync(null, 0);
      scr.setHeader('Game over', 'Finished');
      const awards = computeAwards(pub);
      const joinNames = (seats: Seat[]) => seats.map((s) => nameOf(s, pub)).join(' & ');
      const headline = awards.guiltiest
        ? `Guiltiest: ${joinNames(awards.guiltiest.seats)} (${awards.guiltiest.count} / ${Math.max(1, pub.roundsCompleted)})`
        : 'All saints! Nobody confessed!';
      scr.setPrompt(promptCard('Never Have I Ever', headline, { sub: `${pub.roundsCompleted} rounds played`, tone: 'good' }));
      scr.setBody(
        renderAwards(pub),
        scoreboard(ctx.players, pub.guilty, { me: ctx.localSeats.length === 1 ? ctx.localSeats[0] : null }),
      );
      scr.setFooter();
      return;
    }

    // Sync online answer countdown
    if (pub.phase === 'answer' && pub.mode === 'online' && pub.timer !== null && pub.timerLimitMs > 0) {
      scr.countdown.sync(pub.timer, pub.timerLimitMs);
    } else {
      scr.countdown.sync(null, 0);
    }

    if (pub.phase === 'write') {
      const writeKey = `write:${pub.round}:${pub.reader}`;
      if (writeKey !== lastRoundKey) {
        lastRoundKey = writeKey;
        passSelected.clear();
        textEntry.clear();
        ctx.sound('turn');
      }
      textEntry.setDisabled(!isReader);
      scr.setHeader(roundText, 'Write your own');
      scr.setPrompt(
        readerBanner(pub, 'Bonus round!'),
        promptCard('Write your own', 'Never have I ever ...', {
          sub: isReader ? `${readerName}, type a prompt for the table (max 100 chars).` : `${readerName} is writing a custom prompt…`,
          tone: 'secret',
        }),
      );
      scr.setBody(
        isReader ? textEntry.el : note(`Waiting for ${readerName} to write a prompt…`, { pulse: true }),
        levelBar(pub, allowNudge),
      );
      scr.setFooter(endBtn);
      return;
    }

    const active = pub.prompt!;
    const cardKey = `${pub.round}:${active.id ?? 'custom'}:${active.customText ?? ''}`;
    if (cardKey !== lastRoundKey) {
      lastRoundKey = cardKey;
      passSelected.clear();
      ctx.sound('deal');
    }

    const labelParts = ['Never have I ever'];
    if (active.spicy) labelParts.push('🔥 Spicy');
    if (active.customText !== null) labelParts.push('✍️ Custom');

    cardView.set({
      id: cardKey,
      level: active.level,
      label: labelParts.join(' · '),
      text: promptText(active),
      drink: active.drink,
    });

    if (pub.phase === 'answer') {
      scr.setHeader(roundText, 'Answer');
      scr.setPrompt(readerBanner(pub, 'Read aloud'));

      if (pub.mode === 'pass') {
        scr.setBody(cardView.el, renderPassGrid(pub, isReader), levelBar(pub, allowNudge));
        scr.setFooter(
          isReader
            ? bigButton('Reveal! 👀', () => {
                ctx.sound('flip');
                ctx.act({ t: 'passReveal', have: [...passSelected].sort((a, b) => a - b) }, pub.reader);
              }, { variant: 'primary' })
            : null,
          endBtn,
        );
        return;
      }

      // Online answer phase
      const mySeat = viewer;
      const myDone = mySeat !== null && !!pub.answered[mySeat];
      const myChoice = priv?.myAnswer ?? null;
      const lockedBox = myDone
        ? h(
            'div',
            { class: 'nhi-locked' },
            h('span', {
              class: 'nhi-locked-main',
              text: myChoice === true ? 'You locked in: I have 🍺' : myChoice === false ? 'You locked in: Never 😇' : 'Answer locked in ✓',
            }),
            h('span', { class: 'dim', text: 'Waiting for everyone else…' }),
          )
        : null;

      scr.setBody(cardView.el, renderOnlineStatus(pub), lockedBox, levelBar(pub, allowNudge));

      if (canAct && mySeat !== null && !myDone) {
        scr.setFooter(
          buttonRow(
            bigButton('I have 🍺', () => (ctx.sound('chip'), ctx.act({ t: 'answer', have: true }, mySeat)), {
              variant: 'danger',
              sub: drinkText(active.drink),
            }),
            bigButton('Never 😇', () => (ctx.sound('click'), ctx.act({ t: 'answer', have: false }, mySeat)), {
              variant: 'good',
              sub: 'Safe!',
            }),
          ),
          endBtn,
        );
      } else {
        scr.setFooter(myDone ? endBtn : note('Waiting for players to answer…', { pulse: true }), myDone ? null : endBtn);
      }
      return;
    }

    // phase === 'reveal'
    const revealKey = `reveal:${pub.round}`;
    if (revealKey !== lastRevealKey) {
      lastRevealKey = revealKey;
      ctx.sound(pub.revealKind === 'onlyYou' ? 'chips' : pub.revealKind === 'nobody' ? 'miss' : 'claim');
    }

    scr.setHeader(roundText, 'Reveal');
    scr.setPrompt(readerBanner(pub, pub.revealKind === 'onlyYou' ? 'Story time!' : 'Drinks up!'));

    let callout: HTMLElement;
    if (pub.revealKind === 'onlyYou') {
      const only = pub.drinkers[0]!;
      const onlyName = nameOf(only.seat, pub);
      callout = h(
        'div',
        { class: 'nhi-callout only-you' },
        h('div', { class: 'nhi-callout-title', text: `🎯 Only you, ${onlyName}!` }),
        h('div', { class: 'nhi-callout-sub', text: `${onlyName} drinks double (${drinkText(only.drink)})!` }),
        h('div', { class: 'nhi-story', text: '💬 Story time! The group may ask one follow-up question.' }),
      );
    } else if (pub.revealKind === 'nobody') {
      const d = pub.drinkers[0]!;
      callout = h(
        'div',
        { class: 'nhi-callout nobody' },
        h('div', { class: 'nhi-callout-title', text: '😇 Nobody has!' }),
        h('div', { class: 'nhi-callout-sub', text: `Reader ${readerName} takes ${drinkText(d.drink)}!` }),
      );
    } else {
      callout = h(
        'div',
        { class: 'nhi-callout' },
        h('div', { class: 'nhi-callout-title', text: `🍺 ${pub.drinkers.length} guilty!` }),
        h('div', { class: 'nhi-callout-sub', text: `Everyone who has done it takes ${drinkText(active.drink)}.` }),
      );
    }

    const isLastRound = pub.rounds !== 'endless' && pub.round >= pub.rounds;
    whoDrinks.set({
      key: revealKey,
      drinkers: pub.drinkers.map((d) => ({ seat: d.seat, name: nameOf(d.seat, pub), drink: d.drink })),
      confirmLabel: isLastRound ? 'Cheers 🍻 · Finish' : 'Cheers 🍻 · Next round',
      disabled: !isReader,
      onConfirm: (water) => {
        ctx.sound('chips');
        ctx.act({ t: 'next', water }, pub.reader);
      },
    });

    const safePlayers = ctx.players.filter((p) => !pub.gone[p.seat] && pub.answers?.[p.seat] === false);
    const safeBlock = safePlayers.length
      ? h(
          'div',
          { class: 'nhi-safe-wrap' },
          h('span', { class: 'nhi-safe-label', text: '😇 Safe this round:' }),
          h(
            'div',
            { class: 'nhi-safe-list' },
            ...safePlayers.map((p) => h('span', { class: 'nhi-ans-chip' }, avatar(p.name, p.seat, 'sm'), h('span', { text: p.name }))),
          ),
        )
      : null;

    scr.setBody(cardView.el, callout, whoDrinks.el, safeBlock, levelBar(pub, allowNudge));
    scr.setFooter(
      isReader ? endBtn : note(`Waiting for ${readerName} to tap Cheers…`, { pulse: true }),
      isReader ? null : endBtn,
    );
  }

  return {
    update(view, viewer, canAct) {
      lastView = { view, viewer, canAct };
      render(view, viewer, canAct);
    },
    destroy() {
      whoDrinks.el.remove();
      textEntry.el.remove();
      scr.destroy();
    },
  };
}
