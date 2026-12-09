import { drinkChip, DrinkCard, drinkText, fill, seatPicker, type Drink } from '../../drink';
import { avatar, bigButton, buttonRow, injectStyle, note, PartyScreen, promptCard, scoreboard, TextEntry } from '../../party/kit';
import { seatColor } from '../../party/colors';
import { h } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import { RULE_MAX, sips, type Effect, type SipAction, type SipPriv, type SipPub, type SipSettings, type SipView } from './engine';
import { DARE_BY_ID } from './prompts';

const CSS = `
.sd .sd-turn { display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; padding: 10px 14px; border-radius: 20px; background: var(--panel); border: 1px solid var(--border-soft); }
.sd .sd-turn-name { font-family: var(--font-display); font-size: 1.3rem; font-weight: 900; }
.sd .sd-boss { font-size: .95rem; font-weight: 800; color: var(--accent); }
.sd .sd-stage { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 14px 8px; border-radius: 22px; background: radial-gradient(ellipse at 50% 20%, rgba(255,182,39,.16), rgba(255,255,255,.03) 70%); border: 1px solid var(--border-soft); }
.sd .sd-dice { display: flex; gap: clamp(14px, 6vw, 36px); }
.sd .sd-die { width: clamp(84px, 24vw, 130px); aspect-ratio: 1; border-radius: 22%; background: #fff8e7; border: 4px solid #120d1c; box-shadow: 0 6px 0 #120d1c, 0 10px 18px rgba(0,0,0,.4); display: grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); padding: 12%; }
.sd .sd-die.idle { opacity: .55; }
.sd .sd-die i { border-radius: 50%; margin: 14%; }
.sd .sd-die i.on { background: #120d1c; }
.sd .sd-die.hot i.on { background: #d0105f; }
.sd .sd-die.tumble { animation: sd-tumble 1s cubic-bezier(.3,.7,.4,1) both; }
.sd .sd-die.tumble + .sd-die.tumble { animation-delay: .06s; animation-duration: 1.05s; }
@keyframes sd-tumble {
  0% { transform: translateY(-30px) rotate(0) scale(.9); }
  20% { transform: translateY(8px) rotate(200deg) scale(1.05); }
  40% { transform: translateY(-18px) rotate(380deg); }
  60% { transform: translateY(4px) rotate(520deg); }
  80% { transform: translateY(-6px) rotate(690deg); }
  100% { transform: translateY(0) rotate(720deg) scale(1); }
}
@media (prefers-reduced-motion: reduce) { .sd .sd-die.tumble { animation: none; } }
.sd .sd-cap { font-family: var(--font-display); font-weight: 900; font-size: 1.15rem; text-align: center; }
.sd .sd-cap small { display: block; font-size: .85rem; color: var(--dim); font-weight: 700; }
.sd .sd-effects { display: flex; flex-direction: column; gap: 8px; }
.sd .sd-eff { padding: 10px 12px; border-radius: 18px; background: var(--panel); border: 2px solid var(--border-soft); display: flex; flex-direction: column; gap: 6px; }
.sd .sd-eff.fresh { border-color: var(--accent); background: rgba(255,182,39,.09); }
.sd .sd-eff-title { font-weight: 900; font-size: 1.08rem; line-height: 1.25; }
.sd .sd-eff-title em { font-style: normal; color: var(--accent); }
.sd .sd-eff-who { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sd .sd-eff-who .name { font-weight: 800; flex: 1; min-width: 6ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd .sd-water.on { border-color: var(--lvl-1); background: rgba(79,209,197,.2); color: var(--lvl-1); }
.sd .sd-ho { display: flex; flex-direction: column; gap: 8px; }
.sd .sd-ho-head { font-weight: 900; font-size: 1.1rem; text-align: center; }
.sd .sd-ho-row { display: flex; align-items: center; gap: 10px; padding: 6px 10px; border-radius: 18px; background: var(--panel); border: 2px solid var(--border-soft); }
.sd .sd-ho-row.has { border-color: var(--accent); }
.sd .sd-ho-name { flex: 1; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd .sd-ho-n { min-width: 2ch; text-align: center; font-family: var(--font-display); font-size: 1.4rem; font-weight: 900; }
.sd .sd-ho-btn { min-width: 52px; min-height: 52px; font-size: 1.5rem; font-weight: 900; }
.sd .sd-rules { padding: 10px 12px; border-radius: 18px; border: 1px dashed var(--border-soft); }
.sd .sd-rules h4 { margin: 0 0 6px; font-size: .8rem; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); }
.sd .sd-rules ul { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 4px; }
.sd .sd-rules li { font-weight: 700; overflow-wrap: anywhere; }
.sd .sd-board { display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 8px; }
.sd .sd-tile { position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 4px; border-radius: 16px; background: var(--panel); border: 2px solid var(--border-soft); min-width: 0; }
.sd .sd-tile.act { border-color: var(--accent); background: rgba(255,182,39,.12); }
.sd .sd-tile.gone { opacity: .4; }
.sd .sd-tile .nm { font-weight: 800; font-size: .85rem; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd .sd-tile .dr { font-size: .85rem; color: var(--dim); font-weight: 800; }
.sd .sd-crown { position: absolute; top: -10px; right: 4px; font-size: 1.4rem; filter: drop-shadow(0 2px 0 #120d1c); }
.sd .sd-sheet-btn { min-height: 44px; }
.sd-sheet-wrap { position: fixed; inset: 0; z-index: 60; background: rgba(8,5,16,.78); display: flex; align-items: flex-end; justify-content: center; }
.sd-sheet { width: min(640px, 100%); max-height: 88vh; overflow-y: auto; background: var(--panel-solid); border: 2px solid var(--border-soft); border-radius: 24px 24px 0 0; padding: 16px 16px 24px; display: flex; flex-direction: column; gap: 10px; color: var(--text); }
.sd-sheet h3 { font-size: 1.3rem; }
.sd-sheet table { border-collapse: collapse; width: 100%; }
.sd-sheet td { padding: 7px 6px; border-top: 1px solid var(--border-soft); vertical-align: top; font-size: .95rem; line-height: 1.3; }
.sd-sheet td:first-child { white-space: nowrap; font-weight: 900; color: var(--accent); padding-right: 12px; }
.sd-sheet .sd-sheet-x { min-height: 52px; }
`;

const PIP_CELLS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function dieEl(): HTMLElement {
  return h('div', { class: 'sd-die idle', attrs: { role: 'img' } }, ...Array.from({ length: 9 }, () => h('i')));
}

function setFace(el: HTMLElement, v: number): void {
  const on = new Set(PIP_CELLS[v] ?? []);
  Array.from(el.children).forEach((c, i) => c.classList.toggle('on', on.has(i)));
  el.setAttribute('aria-label', `Die showing ${v}`);
}

/** Cheat-sheet rows, with amounts for the current rule set and pace. */
export function cheatRows(settings: SipSettings): [string, string][] {
  const n = (b: number) => drinkText(sips(b, settings));
  const night = settings.night;
  const shot = settings.ruleSet === 'hardcore' && night.shots;
  return [
    ['Any 3', `The Boss drinks ${n(1)} for each 3 on the dice.`],
    ['3 + 3', shot ? 'The Boss takes a shot. Ouch.' : `The Boss drinks ${n(2)}.`],
    ['1 + 2', 'Coup! The roller takes the Boss crown.'],
    ['Sum 7', `The player on your left drinks ${n(2)}.`],
    ['Sum 11', `The player on your right drinks ${n(2)}.`],
    ['Sum 9', `Your call: Social (everyone drinks ${n(1)}) or point at one player (${n(2)}).`],
    ['Doubles', `Hand out the pip value in sips (4+4 = ${n(4)}), split any way you like.`],
    ['1 + 1', night.level >= 4 ? 'Snake eyes: write a new rule for the table, or draw a dare card.' : 'Snake eyes: write a new rule for the table.'],
    ['5 + 6', `High roller: you drink ${n(1)} (and the right player drinks ${n(2)}).`],
    ['Nothing', `Dud: you drink ${n(1)} and the dice move on.`],
    ['Keep going', 'You keep rolling while something happens (up to 4 rolls in a row).'],
  ];
}

export function createUI(ctx: UICtx<SipAction, SipSettings>): GameUI<SipPub, SipPriv> {
  injectStyle('sip-dice', CSS);
  const scr = new PartyScreen(ctx.mount, { className: 'sd' });
  const names = ctx.players.map((p) => p.name);
  const nameOf = (s: Seat) => ctx.players[s]?.name ?? `Player ${s + 1}`;
  const night = ctx.settings.night;

  const dice = [dieEl(), dieEl()];
  const stage = h('div', { class: 'sd-stage' });
  const diceRow = h('div', { class: 'sd-dice' }, dice[0]!, dice[1]!);
  const cap = h('div', { class: 'sd-cap' });
  stage.append(diceRow, cap);
  setFace(dice[0]!, 5);
  setFace(dice[1]!, 2);

  const dareCard = new DrinkCard();
  const ruleEntry = new TextEntry({
    max: RULE_MAX,
    placeholder: 'Your rule (e.g. no pointing, or drink with your left hand)',
    submitText: 'Make it a rule',
    onSubmit: (text) => ctx.act({ t: 'rule', text }, lastView?.view.pub.actor),
    multiline: false,
  });

  let lastView: { view: SipView; viewer: Seat | null; canAct: boolean } | null = null;
  let seenRolls: number | null = null;
  let animating = false;
  let animTimer: ReturnType<typeof setTimeout> | null = null;
  let shuffleTimer: ReturnType<typeof setInterval> | null = null;
  let waterKey = '';
  let water = new Set<Seat>();
  let handKey = '';
  let give: number[] = [];
  let pointing = false;
  let sheet: HTMLElement | null = null;

  const rerender = () => lastView && render(lastView.view);

  function stopAnim(): void {
    if (animTimer) clearTimeout(animTimer);
    if (shuffleTimer) clearInterval(shuffleTimer);
    animTimer = shuffleTimer = null;
    animating = false;
    for (const d of dice) d.classList.remove('tumble');
  }

  function startAnim(): void {
    stopAnim();
    animating = true;
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ms = reduce ? 150 : 1000;
    for (const d of dice) {
      d.classList.remove('tumble');
      void d.offsetWidth;
      d.classList.add('tumble');
    }
    ctx.sound('shuffle');
    shuffleTimer = setInterval(() => {
      for (const d of dice) setFace(d, 1 + Math.floor(Math.random() * 6));
    }, 80);
    animTimer = setTimeout(() => {
      stopAnim();
      ctx.sound('knock');
      rerender();
    }, ms);
  }

  function openSheet(): void {
    closeSheet();
    const close = () => closeSheet();
    const wrap = h(
      'div',
      { class: 'sd-sheet-wrap', on: { click: (e) => e.target === wrap && close() } },
      h(
        'div',
        { class: 'sd-sheet', attrs: { role: 'dialog', 'aria-label': 'Rules cheat sheet' } },
        h('h3', { text: `Cheat sheet · ${ctx.settings.ruleSet === 'hardcore' ? 'Hardcore' : 'Classic'}` }),
        h('table', null, h('tbody', null, ...cheatRows(ctx.settings).map(([k, v]) => h('tr', null, h('td', { text: k }), h('td', { text: v }))))),
        h('button', { class: 'btn big primary sd-sheet-x', text: 'Got it', attrs: { type: 'button' }, on: { click: close } }),
      ),
    );
    sheet = wrap;
    ctx.mount.append(wrap);
  }
  function closeSheet(): void {
    sheet?.remove();
    sheet = null;
  }

  function effectTitle(e: Effect, pub: SipPub): Node {
    const who = e.who.map(nameOf).join(', ');
    const roller = nameOf(pub.last?.roller ?? pub.actor);
    const em = (t: string) => h('em', { text: t });
    const parts = (...c: (string | Node)[]) => h('span', null, ...c);
    switch (e.id) {
      case 'crown':
        return parts(em(who), e.note === 'high' ? ' takes the crown with the highest roll.' : ' rolled a 3 and is the Boss! 👑');
      case 'miss':
        return parts('No 3 for ', em(who), '. Dice move on.');
      case 'three':
        return parts('Threes! The Boss ', em(who), ' drinks.');
      case 'coup':
        return parts('Coup! ', em(roller), ' takes the Boss crown. 👑');
      case 'seven':
        return parts('Seven: ', em(who), ' (left) drinks.');
      case 'eleven':
        return parts('Eleven: ', em(who), ' (right) drinks.');
      case 'nine':
        return parts('Nine: ', em(roller), ' calls it.');
      case 'social':
        return parts('Social! Everyone drinks. 🥂');
      case 'point':
        return parts(em(roller), ' points at ', em(who), '.');
      case 'double':
        return parts('Doubles! ', em(roller), ` hands out ${e.n ?? ''} (as sips).`);
      case 'handout':
        return parts(em(roller), ' hands it to ', em(who), '.');
      case 'snake':
        return parts('Snake eyes! ', em(roller), ' bends the rules. 🐍');
      case 'rule':
        return parts('New rule: ', em(`"${e.note ?? ''}"`));
      case 'dare':
        return parts(em(roller), ' did the dare. Respect.');
      case 'dareDrink':
        return parts(em(roller), ' chickened out of the dare.');
      case 'high':
        return parts('High roller! ', em(roller), ' drinks and rolls on. 🎩');
      case 'dud':
        return parts('Dud! ', em(roller), ' drinks and the dice move on.');
      case 'tired':
        return parts('Out of steam. The dice move on.');
    }
  }

  function effectRow(e: Effect, pub: SipPub, fresh: boolean, swap: boolean): HTMLElement {
    const drinkers = e.drink
      ? e.who.map((s) => {
          const w = water.has(s);
          const btn = h('button', {
            class: `btn tiny sd-water${w ? ' on' : ''}`,
            text: w ? '💧 Water' : '💧',
            attrs: { type: 'button', 'aria-pressed': String(w), 'aria-label': `${nameOf(s)}: water instead` },
            on: {
              click: () => {
                if (water.has(s)) water.delete(s);
                else water.add(s);
                rerender();
              },
            },
          });
          const row = h('div', { class: 'sd-eff-who' }, avatar(nameOf(s), s, 'sm'), h('span', { class: 'name', text: nameOf(s) }), drinkChip(w ? { k: 'water' } : e.drink!), swap ? btn : null);
          row.style.setProperty('--ink', seatColor(s));
          return row;
        })
      : [];
    return h('div', { class: `sd-eff${fresh ? ' fresh' : ''}` }, h('div', { class: 'sd-eff-title' }, effectTitle(e, pub)), ...drinkers);
  }

  function board(pub: SipPub): HTMLElement {
    return h(
      'div',
      { class: 'sd-board' },
      ...ctx.players.map((p) => {
        const t = h(
          'div',
          { class: `sd-tile${p.seat === pub.actor ? ' act' : ''}${pub.gone[p.seat] ? ' gone' : ''}` },
          pub.boss === p.seat ? h('span', { class: 'sd-crown', text: '👑', attrs: { 'aria-label': 'Boss' } }) : null,
          avatar(p.name, p.seat, 'md'),
          h('span', { class: 'nm', text: p.name }),
          h('span', { class: 'dr', text: `🍺 ${pub.drinks[p.seat] ?? 0}` }),
        );
        return t;
      }),
    );
  }

  function handoutPanel(pub: SipPub, total: number, actor: Seat, mine: boolean): { body: HTMLElement; remaining: number } {
    const key = `${pub.rolls}`;
    if (key !== handKey || give.length !== pub.n) {
      handKey = key;
      give = Array<number>(pub.n).fill(0);
    }
    const used = give.reduce((a, b) => a + b, 0);
    const remaining = total - used;
    const rows = ctx.players
      .filter((p) => p.seat !== actor && !pub.gone[p.seat])
      .map((p) => {
        const g = give[p.seat] ?? 0;
        const minus = h('button', {
          class: 'btn sd-ho-btn',
          text: '−',
          attrs: { type: 'button', 'aria-label': `Less for ${p.name}` },
          on: { click: () => ((give[p.seat] = Math.max(0, g - 1)), rerender()) },
        });
        const plus = h('button', {
          class: 'btn sd-ho-btn',
          text: '+',
          attrs: { type: 'button', 'aria-label': `More for ${p.name}` },
          on: { click: () => ((give[p.seat] = g + 1), rerender()) },
        });
        minus.disabled = !mine || g <= 0;
        plus.disabled = !mine || remaining <= 0;
        const row = h('div', { class: `sd-ho-row${g > 0 ? ' has' : ''}` }, avatar(p.name, p.seat, 'sm'), h('span', { class: 'sd-ho-name', text: p.name }), minus, h('span', { class: 'sd-ho-n', text: String(g) }), plus);
        row.style.setProperty('--ink', seatColor(p.seat));
        return row;
      });
    return {
      remaining,
      body: h('div', { class: 'sd-ho' }, h('div', { class: 'sd-ho-head', text: remaining === 0 ? 'All handed out!' : `${nameOf(actor)}: hand out ${remaining} more ${remaining === 1 ? 'sip' : 'sips'}` }), ...rows),
    };
  }

  function render(view: SipView): void {
    const { pub } = view;
    const actor = pub.actor;
    const actorName = nameOf(actor);
    const mine = ctx.localSeats.includes(actor);
    const act = (a: SipAction) => ctx.act(a, actor);
    const roundText = pub.phase === 'boss' ? 'Crown hunt' : pub.rounds === 'endless' ? `Round ${pub.round}` : `Round ${pub.round} of ${pub.rounds}`;

    if (pub.phase === 'over') {
      stopAnim();
      closeSheet();
      const top = Math.max(...pub.drinks);
      const leaders = pub.drinks.map((v, i) => (v === top ? nameOf(i) : '')).filter(Boolean);
      scr.setHeader('Game over', 'Finished');
      scr.setPrompt(promptCard('Sip Dice', top > 0 ? `Most wasted: ${leaders.join(' & ')} (${top === 1 ? '1 sip' : `${top} sips`})` : 'Everyone stayed sober!', { sub: `${pub.turnCount} turns played`, tone: 'good' }));
      scr.setBody(scoreboard(ctx.players, pub.drinks, { me: ctx.localSeats.length === 1 ? ctx.localSeats[0] : null }));
      scr.setFooter();
      return;
    }

    if (seenRolls === null) seenRolls = pub.rolls;
    else if (pub.rolls !== seenRolls) {
      seenRolls = pub.rolls;
      startAnim();
    }
    const last = pub.last;
    if (last && !animating) {
      setFace(dice[0]!, last.dice[0]);
      setFace(dice[1]!, last.dice[1]);
    }
    for (const d of dice) {
      d.classList.toggle('idle', !last);
      d.classList.toggle('hot', !!last && !animating && last.dice[0] === last.dice[1]);
    }
    if (animating) cap.replaceChildren(document.createTextNode('Rolling…'));
    else if (last) {
      cap.replaceChildren(
        document.createTextNode(`${nameOf(last.roller)} rolled ${last.dice[0]} + ${last.dice[1]} = ${last.dice[0] + last.dice[1]}`),
        ...(pub.streak > 1 && pub.phase !== 'boss' ? [h('small', { text: `Roll ${pub.streak} in a row` })] : []),
      );
    } else cap.replaceChildren(document.createTextNode('Roll to find the Boss: first 3 takes the crown'));

    const bossName = pub.boss === null ? 'No Boss yet' : `👑 Boss: ${nameOf(pub.boss)}`;
    const sheetBtn = h('button', { class: 'btn tiny sd-sheet-btn', text: '📜 Rules', attrs: { type: 'button' }, on: { click: openSheet } });
    scr.setHeader(roundText, pub.ruleSet === 'hardcore' ? 'Hardcore' : 'Classic');
    scr.setPrompt(
      h(
        'div',
        { class: 'sd-turn' },
        avatar(actorName, actor, 'md'),
        h('span', { class: 'sd-turn-name', text: pub.phase === 'result' || pub.phase === 'pick' ? `${actorName}` : `${actorName}'s roll` }),
        h('span', { class: 'sd-boss', text: bossName }),
        sheetBtn,
      ),
    );

    // ---- body ----
    const body: (Node | null)[] = [stage];
    const footer: (Node | null)[] = [];
    const showEffects = !animating && last;

    const key = `${pub.rolls}:${last?.committed ?? 0}`;
    if (key !== waterKey) {
      waterKey = key;
      water = new Set();
    }

    if (showEffects) {
      const fresh = (i: number) => i >= last.committed;
      body.push(h('div', { class: 'sd-effects' }, ...last.effects.map((e, i) => effectRow(e, pub, fresh(i), pub.phase === 'result' && mine && fresh(i) && !!e.drink))));
    }

    const waiting = (t: string) => note(t, { pulse: true });
    if (animating) {
      footer.push(waiting('Rolling…'));
    } else if (pub.phase === 'boss' || pub.phase === 'roll') {
      pointing = false;
      footer.push(
        mine
          ? bigButton(pub.phase === 'boss' ? 'Roll for the crown 🎲' : 'Roll 🎲', () => (ctx.sound('click'), act({ t: 'roll' })), { variant: 'primary' })
          : waiting(`Waiting for ${actorName} to roll…`),
      );
    } else if (pub.phase === 'result') {
      const drinks = !!last && last.effects.slice(last.committed).some((e) => e.drink && e.who.length > 0);
      const label = pub.last?.kind === 'boss' ? "Let's play" : drinks ? 'Drank 🍻' : 'Continue';
      footer.push(mine ? bigButton(label, () => (ctx.sound('chips'), act({ t: 'ok', water: [...water].sort((a, b) => a - b) })), { variant: 'primary' }) : waiting(`Waiting for ${actorName}…`));
    } else if (pub.pending) {
      const p = pub.pending;
      if (p.k === 'social') {
        const everyone = sips(1, ctx.settings);
        const pt = sips(2, ctx.settings);
        if (pointing && mine) {
          body.push(h('p', { class: 'pk-note', text: `Who drinks ${drinkText(pt)}?` }), seatPicker(ctx.players, (s) => ((pointing = false), act({ t: 'point', to: s })), { filter: (pl) => pl.seat !== actor && !pub.gone[pl.seat] }));
          footer.push(bigButton('Back', () => ((pointing = false), rerender()), { variant: 'ghost' }));
        } else {
          footer.push(
            mine
              ? buttonRow(
                  bigButton('Social 🥂', () => act({ t: 'social' }), { variant: 'primary', sub: `everyone drinks ${drinkText(everyone)}` }),
                  bigButton('Point at someone', () => ((pointing = true), rerender()), { sub: drinkText(pt) }),
                )
              : waiting(`${actorName} is choosing…`),
          );
        }
      } else if (p.k === 'handout') {
        const ho = handoutPanel(pub, p.total, actor, mine);
        body.push(ho.body);
        footer.push(
          mine
            ? bigButton(ho.remaining === 0 ? 'Hand them out 🍻' : `${ho.remaining} left to hand out`, () => act({ t: 'handout', give: give.slice() }), { variant: 'primary', disabled: ho.remaining !== 0 })
            : waiting(`${actorName} is handing out drinks…`),
        );
      } else if (p.k === 'snake') {
        ruleEntry.setDisabled(!mine);
        body.push(h('p', { class: 'pk-note', text: mine ? 'Make a rule everyone follows (until the game ends):' : `${actorName} is making a rule…` }), mine ? ruleEntry.el : null);
        if (mine && p.dare) footer.push(bigButton('Draw a dare card instead 🔥', () => act({ t: 'dare' }), { variant: 'ghost' }));
      } else {
        const raw = DARE_BY_ID.get(p.id);
        const text = raw ? fill(raw.text, { names, actor, target: p.target ?? undefined, drink: raw.drink, rules: night }) : p.id;
        dareCard.set({ id: `${pub.rolls}:${p.id}`, level: raw?.level ?? 4, label: `Dare · ${actorName}`, text, drink: p.drink as Drink });
        body.push(dareCard.el);
        footer.push(
          mine
            ? buttonRow(
                bigButton('Done', () => (ctx.sound('claim'), act({ t: 'dareDone' })), { variant: 'good' }),
                bigButton('Drink instead', () => (ctx.sound('hit'), act({ t: 'dareDrink' })), { variant: 'danger', sub: drinkText(p.drink) }),
              )
            : waiting(`Waiting for ${actorName}…`),
        );
      }
    }

    if (pub.rules.length > 0) {
      body.push(h('div', { class: 'sd-rules' }, h('h4', { text: `Rules in force (${pub.rules.length})` }), h('ul', null, ...pub.rules.map((r) => h('li', { text: r })))));
    }
    body.push(board(pub));
    if (pub.rounds === 'endless' && ctx.localSeats.length > 0) {
      footer.push(bigButton('End game', () => ctx.act({ t: 'end' }, ctx.localSeats[0]), { variant: 'ghost' }));
    }
    scr.setBody(...body);
    scr.setFooter(...footer);
  }

  return {
    update(view, viewer, canAct) {
      lastView = { view, viewer, canAct };
      render(view);
    },
    destroy() {
      stopAnim();
      closeSheet();
      scr.destroy();
    },
  };
}
