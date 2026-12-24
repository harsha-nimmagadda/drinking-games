/**
 * Drink or Dare: gig posters pasted on a wall. Picking peels a poster off, a finished card gets a stamp, a refused one
 * is torn in half, and what is left of the last few stays on the wall behind the next.
 */
import { drinkText, scaleDrink, type Drink } from '../../drink';
import { calm, DrinkSheet, FitText, LevelControl } from '../../kits/say-it/kit';
import { bigButton, buttonRow, note, PartyScreen } from '../../party/kit';
import { h } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import type { DoDAction, DoDPriv, DoDPub, DoDSettings, PastCard } from './engine';
import { buildPoster, cardText, HEADS, type Poster } from './poster';
import { resultsWall } from './results';
import { sounds } from './sounds';

/** Ignore taps this soon after the screen changed: the buttons under a fast double tap have moved. */
const GUARD_MS = 380;
const GHOST_MS = 900;

export function createUI(ctx: UICtx<DoDAction, DoDSettings>): GameUI<DoDPub, DoDPriv> {
  const { players } = ctx;
  const nameOf = (s: Seat) => players[s]?.name ?? `Player ${s + 1}`;
  const scr = new PartyScreen(ctx.mount, { className: 'dod' });

  const lastSlip = h('div', { class: 'dod-last', attrs: { role: 'status' } });
  const level = new LevelControl((delta) => {
    ctx.sound('click');
    ctx.act({ t: 'level', delta }, ctx.localSeats[0]);
  });
  scr.el.querySelector('.pk-head')!.replaceChildren(lastSlip, level.el);

  const layers = h('div', { class: 'dod-layers', attrs: { 'aria-hidden': 'true' } });
  const front = h('div', { class: 'dod-front' });
  const wall = h('div', { class: 'dod-wall' }, layers, front);
  scr.setBody(wall);

  const sheetHead = h('div', { class: 'dod-sheet-head' });
  const sheet = new DrinkSheet(() => syncConfirm());
  const sheetBox = h('div', { class: 'dod-sheet' }, sheetHead, sheet.el);

  let fit: FitText | null = null;
  let shown = '';
  let prev: DoDPub | null = null;
  let changedAt = -1e9;
  let confirm: HTMLButtonElement | null = null;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const later = (ms: number, fn: () => void) => {
    const t = setTimeout(() => (timers.delete(t), fn()), ms);
    timers.add(t);
  };

  /** Play a button's sound and act, unless the screen changed under the finger. */
  const act = (a: DoDAction, seat: Seat, sound?: () => void) => () => {
    if (performance.now() - changedAt < GUARD_MS) return;
    sound?.();
    ctx.act(a, seat);
  };

  /** Move what is on the wall now into a ghost that stamps, tears or peels away while the next thing goes up. */
  function leaveGhost(how: PastCard['how'] | 'peel' | 'fade'): void {
    const old = front.firstElementChild as HTMLElement | null;
    if (!old || calm()) return;
    wall.querySelector('.dod-ghost')?.remove();
    const ghost = h('div', { class: `dod-ghost g-${how}`, attrs: { 'aria-hidden': 'true', inert: '' } });
    if (how === 'refused' || how === 'water') {
      for (const half of ['l', 'r']) {
        const piece = old.cloneNode(true) as HTMLElement;
        piece.classList.add('dod-half', half);
        piece.classList.remove('enter');
        ghost.append(piece);
      }
    } else {
      old.classList.remove('enter');
      ghost.append(old);
      if (how === 'done' || how === 'group') ghost.append(h('span', { class: 'dod-stamp', text: how === 'done' ? 'Done!' : 'Cheers!' }));
    }
    wall.append(ghost);
    later(GHOST_MS, () => ghost.remove());
  }

  function paste(el: HTMLElement, wait: boolean): void {
    el.classList.add('enter');
    if (wait && !calm()) el.classList.add('late');
    front.replaceChildren(el);
  }

  function pastePoster(p: Poster, wait: boolean): void {
    paste(p.el, wait);
    fit?.destroy();
    fit = new FitText(p.box, p.text, { min: 17, max: 76 });
    fit.fit();
  }

  /** The remains of the last few posters, sticking out behind the front one. */
  function drawLayers(pub: DoDPub): void {
    layers.replaceChildren(
      ...pub.wall.slice(-4).map((c, i) => {
        const el = h('div', { class: `dod-layer k-${c.kind}${c.how === 'refused' || c.how === 'water' ? ' torn' : ''}` }, h('span', { text: HEADS[c.kind] }));
        const k = pub.turnCount - pub.wall.slice(-4).length + i;
        el.style.setProperty('--r', `${((k * 53) % 13) - 6}deg`);
        el.style.setProperty('--x', `${((k * 37) % 17) - 8}%`);
        el.style.setProperty('--y', `${((k * 29) % 11) - 5}%`);
        return el;
      }),
    );
  }

  function lastText(pub: DoDPub): string {
    const c = pub.wall[pub.wall.length - 1];
    if (!c) return '';
    const who = nameOf(c.seat);
    switch (c.how) {
      case 'done':
        return c.kind === 'truth' ? `✓ ${who} told the truth` : `✓ ${who} did the dare`;
      case 'refused':
        return `✂ ${who} tore it up and drank`;
      case 'water':
        return `✂ ${who} tore it up: water`;
      case 'group':
        return `✓ Everyone card done`;
    }
  }

  function syncConfirm(): void {
    if (!confirm || prev?.phase !== 'card') return;
    const n = sheet.drank.length;
    confirm.querySelector('.big-main')!.textContent = n === 0 ? 'Nobody drinks' : n === 1 ? '1 drinks. Next' : `${n} drink. Next`;
  }

  function pickBoard(pub: DoDPub, mine: boolean): HTMLElement {
    const seat = pub.actor;
    const poster = (kind: 'truth' | 'dare', sub: string) => {
      const b = h(
        'button',
        {
          class: `dod-pick k-${kind}`,
          attrs: { type: 'button' },
          on: {
            click: () => {
              if (performance.now() - changedAt < GUARD_MS) return;
              b.classList.add('chosen');
              sounds.peel();
              ctx.act({ t: 'choose', kind }, seat);
            },
          },
        },
        h('span', { class: 'dod-pick-word', text: HEADS[kind] }),
        h('span', { class: 'dod-pick-sub', text: sub }),
      );
      b.disabled = !mine;
      return b;
    };
    return h(
      'div',
      { class: 'dod-board' },
      h('div', { class: 'dod-call' }, h('b', { text: mine ? `${nameOf(seat)},` : nameOf(seat) }), h('span', { text: mine ? 'pick a poster' : 'is picking a poster' })),
      h('div', { class: 'dod-picks' }, poster('truth', 'Answer it'), poster('dare', 'Do it')),
    );
  }

  const drinkFoot = (kind: string, d: Drink) => (kind === 'group' ? `If that’s you: ${d.k === 'finish' ? 'finish your drink' : `drink ${drinkText(d)}`}` : d.k === 'finish' ? 'or finish your drink' : `or drink ${drinkText(d)}`);

  function render(pub: DoDPub): void {
    const mine = ctx.localSeats.includes(pub.actor);
    const actor = nameOf(pub.actor);
    const live = players.filter((p) => !pub.gone[p.seat]);
    const over = pub.phase === 'over';

    level.set(pub.level, pub.maxLevel, ctx.localSeats.length > 0);
    level.el.hidden = over;

    const key = JSON.stringify([pub.phase, pub.turnCount, pub.actor, pub.event, pub.card, pub.gone, mine]);
    if (key === shown) return;
    shown = key;
    const before = prev;
    prev = pub;
    changedAt = performance.now();
    confirm = null;

    // What happened to the thing that was on the wall?
    const last = pub.wall[pub.wall.length - 1];
    let hold = false;
    if (before && before.phase === 'card' && pub.turnCount === before.turnCount + 1 && last && last.id === before.card?.id) {
      leaveGhost(last.how);
      hold = true;
      if (last.how === 'done' || last.how === 'group') sounds.stamp();
      else sounds.rip();
      if (last.how === 'water') later(420, () => sounds.pour());
    } else if (before && before.phase === 'pick' && pub.phase === 'card') {
      leaveGhost('peel');
      if (!calm()) later(140, () => sounds.paste());
      else sounds.paste();
    } else if (before) {
      leaveGhost('fade');
      if (before.phase === 'event' && pub.phase === 'pick') (before.event === 'water' ? sounds.pour : sounds.clink)();
    }

    drawLayers(pub);
    lastSlip.textContent = over ? '' : lastText(pub);
    scr.setPrompt();
    wall.classList.toggle('with-sheet', mine && (pub.event === 'cheers' || pub.card?.kind === 'group'));

    if (over) {
      fit?.destroy();
      fit = null;
      front.replaceChildren(resultsWall(pub, players, ctx.settings.night));
      wall.classList.add('over');
      scr.setFooter();
      return;
    }
    wall.classList.remove('over');

    if (pub.phase === 'event') {
      const water = pub.event === 'water';
      const drink = scaleDrink({ k: 'sip', n: 1 }, ctx.settings.night);
      const text = water ? 'Water break. Everyone grab a glass before the next poster.' : `Glasses up! Everyone takes ${drinkText(drink)} together.`;
      pastePoster(buildPoster({ kind: water ? 'water' : 'cheers', text: [text], foot: water ? 'On the house' : 'All together now' }), hold);
      if (!water) {
        sheet.set({ key: `cheers${pub.turnCount}`, rows: live.map((p) => ({ seat: p.seat, name: p.name, drink })), mode: 'all', disabled: !mine });
        sheetHead.replaceChildren(h('span', { text: 'Tap 💧 to have water instead' }));
        if (mine) scr.setPrompt(sheetBox);
      }
      scr.setFooter(
        mine
          ? bigButton(water ? 'Everyone has water' : 'Cheers!', () => act(water ? { t: 'cheers' } : { t: 'cheers', water: sheet.water }, pub.actor)(), { variant: 'primary' })
          : note(`Waiting for ${actor} to carry on…`),
      );
      return;
    }

    if (pub.phase === 'pick') {
      fit?.destroy();
      fit = null;
      paste(pickBoard(pub, mine), hold);
      scr.setFooter(
        mine ? bigButton('Surprise me', act({ t: 'choose', kind: 'random' }, pub.actor, sounds.peel)) : null,
        pub.rounds === 'endless' && ctx.requestEnd ? h('button', { class: 'btn dod-quiet', text: 'End game', attrs: { type: 'button' }, on: { click: ctx.requestEnd } }) : null,
      );
      return;
    }

    const card = pub.card!;
    const group = card.kind === 'group';
    pastePoster(
      buildPoster({
        kind: card.kind,
        name: group ? undefined : actor,
        level: card.level,
        text: cardText({ id: card.id, seat: pub.actor, target: card.target }, players, pub.gone, ctx.settings.night),
        foot: drinkFoot(card.kind, card.drink),
      }),
      true,
    );

    if (group) {
      if (mine) {
        sheet.set({ key: `${pub.turnCount}:${card.id}`, rows: live.map((p) => ({ seat: p.seat, name: p.name, drink: card.drink })), mode: 'pick' });
        sheetHead.replaceChildren(
          h('span', { text: 'Tap everyone who drinks' }),
          h('button', { class: 'dod-link', text: 'All / none', attrs: { type: 'button' }, on: { click: () => sheet.toggleAll() } }),
        );
        scr.setPrompt(sheetBox);
        confirm = bigButton('Nobody drinks', () => act({ t: 'group', drank: sheet.drank, water: sheet.water }, pub.actor, sounds.clink)(), { variant: 'primary' });
        scr.setFooter(confirm);
        syncConfirm();
      } else scr.setFooter(note(`${actor} is ticking off who drinks…`));
      return;
    }

    scr.setFooter(
      ...(mine
        ? [
            buttonRow(
              bigButton(card.kind === 'truth' ? 'Answered' : 'Did it', act({ t: 'done' }, pub.actor), { variant: 'good' }),
              bigButton('Tear it up', act({ t: 'refuse' }, pub.actor), { variant: 'danger', sub: card.drink.k === 'finish' ? 'finish your drink' : `drink ${drinkText(card.drink)}` }),
            ),
            h('button', { class: 'btn dod-quiet', text: '💧 Tear it up, have water', attrs: { type: 'button' }, on: { click: act({ t: 'refuse', water: true }, pub.actor) } }),
          ]
        : [note(card.kind === 'truth' ? `${actor} has to answer…` : `${actor} has to do it…`)]),
    );
  }

  return {
    update(view) {
      render(view.pub);
    },
    destroy() {
      for (const t of timers) clearTimeout(t);
      fit?.destroy();
      scr.destroy();
    },
  };
}
