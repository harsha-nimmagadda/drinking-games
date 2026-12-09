import {
  DrinkCard,
  drinkText,
  fill,
  levelBadge,
  seatPicker,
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
import { sfx } from '../../shell/sfx';
import { h, svgEl, svgFragment } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import { BOTTLE_BY_ID } from './bottle';
import {
  liveSeatsList,
  neighbourSeat,
  wheelDrinkers,
  type GlassState,
  type SpinAction,
  type SpinPriv,
  type SpinPub,
  type SpinSettings,
  type SpinView,
} from './engine';
import { WEDGE_BY_ID } from './wedges';

const WEDGE_COLORS = [
  '#ffb627',
  '#ff2e93',
  '#4fd1c5',
  '#b8ff3c',
  '#ff5a36',
  '#a98bff',
  '#ffd23f',
  '#4fa3ff',
  '#3dffb0',
  '#ff7aa2',
  '#ff8a3d',
  '#7ae7ff',
];

const SPIN_DURATION_MS = 3000;

const CSS = `
.spin .spin-turn {
  display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap;
  padding: 10px 14px; border-radius: 20px; background: var(--panel); border: 1px solid var(--border-soft);
}
.spin .spin-turn-name { font-family: var(--font-display); font-size: 1.25rem; font-weight: 900; color: var(--text); }
.spin .spin-turn-sub { font-size: .88rem; color: var(--dim); font-weight: 700; }
.spin .spin-dbl-pill {
  padding: 3px 10px; border-radius: 999px; font-size: .8rem; font-weight: 900;
  background: rgba(255, 46, 147, .22); color: #ff92c7; border: 1.5px solid rgba(255, 46, 147, .6);
}
.spin .spin-lvl-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  padding: 8px 12px; border-radius: 16px; background: rgba(255, 255, 255, .04); border: 1px solid var(--border-soft);
}
.spin .spin-lvl-info { display: flex; align-items: center; gap: 8px; font-size: .88rem; font-weight: 700; color: var(--dim); }
.spin .spin-lvl-btns { display: flex; gap: 6px; }

/* ---- wheel ---- */
.spin .spin-wheel-stage {
  position: relative; width: min(86vw, 332px); aspect-ratio: 1; margin: 4px auto;
  display: flex; align-items: center; justify-content: center;
}
.spin .spin-pointer {
  position: absolute; top: -8px; left: 50%; transform: translateX(-50%);
  width: 28px; height: 28px; z-index: 3; pointer-events: none;
  filter: drop-shadow(0 3px 4px rgba(0,0,0,.65));
}
.spin .spin-wheel-rot {
  width: 100%; height: 100%; border-radius: 50%;
  transition: transform 3s cubic-bezier(.08, .86, .18, 1);
  will-change: transform;
  filter: drop-shadow(0 10px 24px rgba(4, 2, 10, .65));
}
.spin .spin-wheel-rot.instant { transition: none; }
.spin .spin-wheel-svg { width: 100%; height: 100%; display: block; }
.spin .spin-wedge-lbl {
  font-family: var(--font-display); font-size: 11.5px; font-weight: 900;
  fill: #120d1c; pointer-events: none; user-select: none;
}

/* ---- bottle ---- */
.spin .spin-bottle-stage {
  position: relative; width: min(88vw, 344px); aspect-ratio: 1; margin: 6px auto;
  border-radius: 50%; background: radial-gradient(circle, rgba(255,182,39,.09) 0%, rgba(29,22,44,.65) 62%, transparent 74%);
}
.spin .spin-ring-seat {
  position: absolute; display: flex; flex-direction: column; align-items: center; gap: 2px;
  transform: translate(-50%, -50%); pointer-events: none; max-width: 74px;
}
.spin .spin-ring-seat .avatar { transition: transform .2s, box-shadow .2s; }
.spin .spin-ring-seat.actor .avatar { box-shadow: 0 0 0 3px var(--accent), 0 0 14px rgba(255,182,39,.6); transform: scale(1.08); }
.spin .spin-ring-seat.target .avatar { box-shadow: 0 0 0 3px var(--pink), 0 0 18px rgba(255,46,147,.8); transform: scale(1.18); }
.spin .spin-ring-name {
  font-size: 12px; font-weight: 800; line-height: 1.1; color: var(--text);
  background: rgba(13, 11, 20, .82); padding: 1px 6px; border-radius: 999px;
  max-width: 72px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  border: 1px solid var(--border-soft);
}
.spin .spin-ring-seat.target .spin-ring-name { border-color: var(--pink); color: #ffd4ea; }
.spin .spin-bottle-rot {
  position: absolute; left: 50%; top: 50%; width: 34%; height: 34%;
  margin-left: -17%; margin-top: -17%;
  transition: transform 3s cubic-bezier(.08, .86, .18, 1);
  will-change: transform; pointer-events: none;
}
.spin .spin-bottle-rot.instant { transition: none; }
.spin .spin-bottle-svg { width: 100%; height: 100%; display: block; filter: drop-shadow(0 6px 14px rgba(0,0,0,.6)); }

/* ---- roulette ---- */
.spin .spin-roulette-stage {
  position: relative; width: min(86vw, 316px); aspect-ratio: 1; margin: 4px auto;
  border-radius: 50%; background: radial-gradient(circle, rgba(255,90,54,.09) 0%, rgba(29,22,44,.55) 66%, transparent 74%);
}
.spin .spin-roulette-center {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  text-align: center; display: flex; flex-direction: column; align-items: center; gap: 2px;
  pointer-events: none; width: 112px;
}
.spin .spin-roulette-count { font-family: var(--font-display); font-size: 1.15rem; font-weight: 900; color: var(--accent); }
.spin .spin-roulette-sub { font-size: 12px; font-weight: 700; color: var(--dim); }
.spin .spin-glass-btn {
  position: absolute; width: 72px; height: 78px; transform: translate(-50%, -50%);
  border-radius: 18px; border: 2px solid var(--border); background: var(--panel);
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  padding: 4px; box-shadow: 0 5px 14px rgba(4, 2, 10, .55);
  transition: transform .12s, border-color .15s, background .15s, opacity .15s;
}
.spin .spin-glass-btn:hover:not(:disabled) { transform: translate(-50%, -50%) scale(1.07); border-color: var(--accent); background: var(--panel-2); }
.spin .spin-glass-btn:active:not(:disabled) { transform: translate(-50%, -50%) scale(.96); }
.spin .spin-glass-btn.safe { opacity: .55; border-color: rgba(61, 220, 132, .5); background: rgba(61, 220, 132, .08); }
.spin .spin-glass-btn.loaded {
  border-color: var(--pink); background: rgba(255, 46, 147, .22);
  transform: translate(-50%, -50%) scale(1.12);
  box-shadow: 0 0 22px rgba(255, 46, 147, .65);
}
.spin .spin-glass-svg { width: 38px; height: 38px; display: block; }
.spin .spin-glass-lbl { font-size: 12px; font-weight: 800; line-height: 1; }
.spin .spin-water-toggle { display: flex; justify-content: center; margin-top: 2px; }
.spin .spin-water-toggle .btn.on { border-color: var(--lvl-1); background: rgba(79, 209, 197, .2); color: var(--lvl-1); }
.spin .spin-roulette-banner {
  text-align: center; padding: 8px 14px; border-radius: 14px; font-size: .95rem; font-weight: 800;
  background: rgba(61, 220, 132, .12); border: 1.5px solid rgba(61, 220, 132, .4); color: #b6f7d2;
}
.spin .spin-pick-wrap { display: flex; flex-direction: column; gap: 8px; width: 100%; }
`;

function polarPoint(degFromTop: number, r: number): [number, number] {
  const rad = ((degFromTop - 90) * Math.PI) / 180;
  return [r * Math.cos(rad), r * Math.sin(rad)];
}

function wedgePath(centerDeg: number, halfSpan: number, r: number): string {
  const [x1, y1] = polarPoint(centerDeg - halfSpan, r);
  const [x2, y2] = polarPoint(centerDeg + halfSpan, r);
  return `M 0 0 L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

function truncateLabel(s: string, max = 13): string {
  const cps = Array.from(s);
  return cps.length <= max ? s : cps.slice(0, max - 1).join('') + '…';
}

function playRouletteTension(safeCount: number): void {
  sfx.play('chip');
  if (sfx.muted || !sfx.synth.ready) return;
  const baseFreq = 260 + safeCount * 95;
  sfx.synth.tone({ freq: baseFreq, to: baseFreq + 40, dur: 0.11, type: 'triangle', gain: 0.16 });
  if (safeCount >= 3) {
    // Heartbeat double-pulse as remaining glasses shrink
    sfx.synth.tone({ freq: baseFreq + 120, dur: 0.08, type: 'sine', gain: 0.14, at: 0.13 });
  }
  if (safeCount >= 5) {
    sfx.synth.tone({ freq: baseFreq + 220, dur: 0.1, type: 'triangle', gain: 0.16, at: 0.24 });
  }
}

function createBottleSvg(): SVGSVGElement {
  return svgEl(
    'svg',
    { class: 'spin-bottle-svg', viewBox: '0 0 100 100', 'aria-hidden': 'true' },
    ...svgFragment(`
      <path d="M43 8 H57 V24 L67 38 V86 A7 7 0 0 1 60 93 H40 A7 7 0 0 1 33 86 V38 L43 24 Z" fill="#3ddc84" stroke="#120d1c" stroke-width="4" stroke-linejoin="round"/>
      <rect x="42" y="5" width="16" height="7" rx="2.5" fill="#ffb627" stroke="#120d1c" stroke-width="3.2"/>
      <rect x="37" y="47" width="26" height="24" rx="4" fill="#fff8e7" stroke="#120d1c" stroke-width="3"/>
      <polygon points="50,51 53,58 60,59 54,64 56,70 50,67 44,70 46,64 40,59 47,58" fill="#ff2e93"/>
      <path d="M39 39 L44 26" stroke="rgba(255,255,255,0.45)" stroke-width="3" stroke-linecap="round"/>
    `),
  );
}

function createShotGlassSvg(state: GlassState): SVGSVGElement {
  const fill = state === 'loaded' ? '#ff2e93' : state === 'safe' ? '#3ddc84' : '#ffb627';
  const liquid = state === 'safe' ? 'none' : fill;
  return svgEl(
    'svg',
    { class: 'spin-glass-svg', viewBox: '0 0 60 60', 'aria-hidden': 'true' },
    ...svgFragment(`
      <polygon points="12,10 48,10 42,52 18,52" fill="#1d162c" stroke="#120d1c" stroke-width="3.5" stroke-linejoin="round"/>
      ${liquid !== 'none' ? `<polygon points="15,22 45,22 41,49 19,49" fill="${liquid}" opacity="0.9"/>` : ''}
      <polygon points="12,10 48,10 42,52 18,52" fill="none" stroke="#faf7f0" stroke-width="2" stroke-linejoin="round" opacity="0.75"/>
      ${state === 'closed' ? '<text x="30" y="42" text-anchor="middle" font-size="18" font-weight="900" fill="#120d1c">?</text>' : ''}
    `),
  );
}

export function createUI(ctx: UICtx<SpinAction, SpinSettings>): GameUI<SpinPub, SpinPriv> {
  injectStyle('spin-sip', CSS);
  const scr = new PartyScreen(ctx.mount, { className: 'spin' });
  const cardView = new DrinkCard();
  const whoDrinks = new WhoDrinks();
  const names = ctx.players.map((p) => p.name);
  const nameOf = (s: Seat) => ctx.players[s]?.name ?? `Player ${s + 1}`;

  // Persistent Wheel DOM
  const wheelRot = h('div', { class: 'spin-wheel-rot instant' });
  const wheelSvg = svgEl('svg', { class: 'spin-wheel-svg', viewBox: '-160 -160 320 320', 'aria-hidden': 'true' });
  wheelRot.append(wheelSvg);
  const pointerSvg = svgEl(
    'svg',
    { class: 'spin-pointer', viewBox: '0 0 40 40', 'aria-hidden': 'true' },
    ...svgFragment('<polygon points="20,36 4,6 36,6" fill="#b8ff3c" stroke="#120d1c" stroke-width="4" stroke-linejoin="round"/>'),
  );
  const wheelStage = h('div', { class: 'spin-wheel-stage' }, pointerSvg, wheelRot);

  // Persistent Bottle DOM
  const bottleRot = h('div', { class: 'spin-bottle-rot instant' }, createBottleSvg());
  const bottleSeatsLayer = h('div', { class: 'spin-bottle-seats' });
  const bottleStage = h('div', { class: 'spin-bottle-stage' }, bottleSeatsLayer, bottleRot);

  // Animation & local UI state
  let currentAngle = 0;
  let lastSpinSeq = 0;
  let spinning = false;
  let spinDone = false;
  let spinTimer: ReturnType<typeof setTimeout> | null = null;
  let tickTimers: ReturnType<typeof setTimeout>[] = [];
  let lastWheelKey = '';
  let lastCardKey = '';
  let lastRouletteTurn = 0;
  let lastRoulettePhase: string = '';
  let rouletteWater = false;
  let lastView: { view: SpinView; viewer: Seat | null; canAct: boolean } | null = null;

  const actAs = (a: SpinAction, seat: Seat) => ctx.act(a, seat);
  const anyLocalSeat = (): Seat => ctx.localSeats[0] ?? 0;

  function clearAnimTimers(): void {
    if (spinTimer) {
      clearTimeout(spinTimer);
      spinTimer = null;
    }
    for (const t of tickTimers) clearTimeout(t);
    tickTimers = [];
  }

  function scheduleSpinTicks(): void {
    // Decelerating tick sounds across ~2.85 s
    const offsets = [
      80, 170, 270, 380, 500, 630, 770, 920, 1080, 1260, 1460, 1680, 1930, 2210, 2530, 2860,
    ];
    for (const ms of offsets) {
      tickTimers.push(setTimeout(() => ctx.sound('tick'), ms));
    }
  }

  function startSpinAnimation(el: HTMLElement, targetDeg: number): void {
    clearAnimTimers();
    spinning = true;
    spinDone = false;
    const targetMod = ((targetDeg % 360) + 360) % 360;
    const curMod = ((currentAngle % 360) + 360) % 360;
    let delta = targetMod - curMod;
    if (delta <= 0) delta += 360;
    currentAngle += 5 * 360 + delta;
    el.classList.remove('instant');
    el.style.transform = `rotate(${currentAngle}deg)`;
    scheduleSpinTicks();
    spinTimer = setTimeout(() => {
      spinning = false;
      spinDone = true;
      ctx.sound('claim');
      if (lastView) render(lastView.view, lastView.viewer, lastView.canAct);
    }, SPIN_DURATION_MS);
  }

  function syncWheelGraphic(wedgeIds: string[]): void {
    const key = wedgeIds.join(',');
    if (key === lastWheelKey) return;
    lastWheelKey = key;

    const nodes: Node[] = [];
    nodes.push(svgEl('circle', { cx: 0, cy: 0, r: 152, fill: '#120d1c' }));

    for (let i = 0; i < 12; i++) {
      const centerDeg = i * 30;
      const wedge = WEDGE_BY_ID.get(wedgeIds[i]!);
      const color = WEDGE_COLORS[i % WEDGE_COLORS.length]!;
      nodes.push(
        svgEl('path', {
          d: wedgePath(centerDeg, 15, 146),
          fill: color,
          stroke: '#120d1c',
          'stroke-width': 2.8,
          'stroke-linejoin': 'round',
        }),
      );
      const lblText = truncateLabel(wedge?.label ?? 'Sip!');
      const g = svgEl('g', { transform: `rotate(${centerDeg - 90})` });
      const txt = svgEl('text', {
        x: 92,
        y: 4,
        'text-anchor': 'middle',
        class: 'spin-wedge-lbl',
      });
      txt.textContent = lblText;
      g.append(txt);
      nodes.push(g);
    }

    nodes.push(svgEl('circle', { cx: 0, cy: 0, r: 24, fill: '#fff8e7', stroke: '#120d1c', 'stroke-width': 4 }));
    nodes.push(svgEl('circle', { cx: 0, cy: 0, r: 9, fill: '#ff2e93', stroke: '#120d1c', 'stroke-width': 2.5 }));
    wheelSvg.replaceChildren(...nodes);
  }

  function fillPromptText(template: string, pub: SpinPub, drink?: Drink): string {
    const leftSeat = neighbourSeat(pub.n, pub.gone, pub.actor, -1);
    const rightSeat = neighbourSeat(pub.n, pub.gone, pub.actor, 1);
    const patched = template
      .replace(/\{left\}/g, nameOf(leftSeat))
      .replace(/\{right\}/g, nameOf(rightSeat));
    return fill(patched, {
      names,
      actor: pub.actor,
      target: pub.target ?? undefined,
      drink: drink ?? pub.cardDrink ?? { k: 'sip', n: 2 },
      rules: ctx.settings.night,
    });
  }

  function levelBar(pub: SpinPub, allowNudge: boolean): HTMLElement {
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
      { class: 'spin-lvl-bar' },
      h(
        'div',
        { class: 'spin-lvl-info' },
        h('span', { text: 'Level:' }),
        levelBadge(pub.level),
        pub.doubleNext ? h('span', { class: 'spin-dbl-pill', text: '2× NEXT' }) : null,
      ),
      h('div', { class: 'spin-lvl-btns' }, down, up),
    );
  }

  function renderBottleSeats(pub: SpinPub, highlightTarget: boolean): Seat[] {
    const live = liveSeatsList(pub.n, pub.gone);
    const m = live.length;
    const radiusPct = m > 10 ? 41 : 39;
    const avSize = m > 10 ? 'sm' : 'md';
    bottleSeatsLayer.replaceChildren(
      ...live.map((seat, idx) => {
        const rad = (idx / m) * Math.PI * 2;
        const left = 50 + radiusPct * Math.sin(rad);
        const top = 50 - radiusPct * Math.cos(rad);
        const isActor = seat === pub.actor;
        const isTarget = highlightTarget && pub.target === seat;
        const el = h(
          'div',
          { class: `spin-ring-seat${isActor ? ' actor' : ''}${isTarget ? ' target' : ''}` },
          avatar(nameOf(seat), seat, avSize),
          h('span', { class: 'spin-ring-name', text: nameOf(seat) }),
        );
        el.style.left = `${left.toFixed(2)}%`;
        el.style.top = `${top.toFixed(2)}%`;
        return el;
      }),
    );
    return live;
  }

  function renderWheel(pub: SpinPub, roundText: string, allowNudge: boolean): void {
    const actorName = nameOf(pub.actor);
    const isActor = ctx.localSeats.includes(pub.actor);
    const endBtn = pub.rounds === 'endless' ? bigButton('End game', () => actAs({ t: 'end' }, anyLocalSeat()), { variant: 'ghost' }) : null;

    if (pub.phase === 'ready') {
      spinning = false;
      spinDone = false;
      lastCardKey = '';
      if (pub.wheel) syncWheelGraphic(pub.wheel);

      scr.setHeader(roundText, 'Wheel · Spin');
      scr.setPrompt(
        h(
          'div',
          { class: 'spin-turn' },
          avatar(actorName, pub.actor, 'md'),
          h('span', { class: 'spin-turn-name', text: `${actorName}'s spin` }),
          pub.doubleNext ? h('span', { class: 'spin-dbl-pill', text: '2× Active' }) : null,
        ),
      );
      scr.setBody(wheelStage, levelBar(pub, allowNudge));
      scr.setFooter(
        isActor
          ? bigButton('Spin the Wheel! 🎡', () => actAs({ t: 'spin' }, pub.actor), { variant: 'primary' })
          : note(`Waiting for ${actorName} to spin…`, { pulse: true }),
        endBtn,
      );
      return;
    }

    // phase === 'resolve'
    if (pub.spinSeq !== lastSpinSeq) {
      lastSpinSeq = pub.spinSeq;
      if (pub.wheel) syncWheelGraphic(pub.wheel);
      const idx = pub.landedIndex ?? 0;
      const targetAngle = 360 - idx * 30 + pub.spinJitter;
      startSpinAnimation(wheelRot, targetAngle);
    }

    scr.setHeader(roundText, spinning ? 'Spinning…' : 'Resolve');
    scr.setPrompt(
      h(
        'div',
        { class: 'spin-turn' },
        avatar(actorName, pub.actor, 'md'),
        h('span', { class: 'spin-turn-name', text: `${actorName}'s spin` }),
        h('span', { class: 'spin-turn-sub', text: spinning ? 'Good luck…' : 'Landed!' }),
      ),
    );

    if (spinning && !spinDone) {
      scr.setBody(wheelStage, levelBar(pub, allowNudge));
      scr.setFooter(note('Spinning the wheel…', { pulse: true }));
      return;
    }

    const wedgeId = pub.wheel && pub.landedIndex !== null ? pub.wheel[pub.landedIndex] : pub.cardId;
    const wedge = wedgeId ? WEDGE_BY_ID.get(wedgeId) : undefined;
    const cardKey = `wheel:${pub.spinSeq}:${wedge?.id ?? ''}`;
    if (cardKey !== lastCardKey) {
      lastCardKey = cardKey;
    }

    const filledText = wedge ? fillPromptText(wedge.text, pub, pub.cardDrink ?? undefined) : 'Drink!';
    cardView.set({
      id: cardKey,
      level: wedge?.level ?? pub.level,
      label: wedge?.label ?? 'Wheel',
      text: filledText,
      drink: pub.cardDrink ?? undefined,
    });

    if (wedge?.kind === 'pick' && pub.pickedTarget === null) {
      const picker = seatPicker(
        ctx.players,
        (targetSeat) => {
          ctx.sound('click');
          actAs({ t: 'pickTarget', target: targetSeat }, pub.actor);
        },
        {
          filter: (p) => {
            if (pub.gone[p.seat]) return false;
            const liveCount = liveSeatsList(pub.n, pub.gone).length;
            if ((wedge.pickRule ?? 'other') === 'other' && liveCount > 1 && p.seat === pub.actor) return false;
            return true;
          },
          disabled: !isActor,
        },
      );
      scr.setBody(
        wheelStage,
        cardView.el,
        h('div', { class: 'spin-pick-wrap' }, h('div', { class: 'dim', text: `${actorName}, tap who drinks:` }), picker),
        levelBar(pub, allowNudge),
      );
      scr.setFooter(isActor ? null : note(`Waiting for ${actorName} to pick someone…`, { pulse: true }), endBtn);
      return;
    }

    if (wedge?.kind === 'challenge') {
      scr.setBody(wheelStage, cardView.el, levelBar(pub, allowNudge));
      if (isActor) {
        scr.setFooter(
          buttonRow(
            bigButton('Done', () => (ctx.sound('claim'), actAs({ t: 'done' }, pub.actor)), { variant: 'good' }),
            bigButton('Drink instead', () => (ctx.sound('hit'), actAs({ t: 'refuse' }, pub.actor)), {
              variant: 'danger',
              sub: pub.cardDrink ? drinkText(pub.cardDrink) : undefined,
            }),
          ),
          bigButton('💧 Water instead (0 units)', () => (ctx.sound('click'), actAs({ t: 'refuse', water: [pub.actor] }, pub.actor)), {
            variant: 'ghost',
          }),
          endBtn,
        );
      } else {
        scr.setFooter(note(`Waiting for ${actorName}…`, { pulse: true }), endBtn);
      }
      return;
    }

    if (wedge?.kind === 'safe' || wedge?.kind === 'double') {
      scr.setBody(wheelStage, cardView.el, levelBar(pub, allowNudge));
      scr.setFooter(
        isActor
          ? bigButton(wedge.kind === 'double' ? 'Ooh! Next turn →' : 'Nice! Next turn →', () => (ctx.sound('click'), actAs({ t: 'confirm' }, pub.actor)), {
              variant: 'primary',
            })
          : note(`Waiting for ${actorName}…`, { pulse: true }),
        endBtn,
      );
      return;
    }

    // Standard WhoDrinks resolution ('self', 'left', 'right', 'everyone', 'both', 'target', 'pick' after target picked)
    const drinkerSeats = wheelDrinkers(pub);
    const drinkObj = pub.cardDrink ?? { k: 'sip', n: 2 };
    whoDrinks.set({
      key: `${cardKey}:${drinkerSeats.join(',')}`,
      drinkers: drinkerSeats.map((s) => ({ seat: s, name: nameOf(s), drink: drinkObj })),
      confirmLabel: 'Cheers 🍻',
      disabled: !isActor,
      onConfirm: (water) => {
        ctx.sound('chips');
        actAs({ t: 'confirm', water }, pub.actor);
      },
    });
    scr.setBody(wheelStage, cardView.el, whoDrinks.el, levelBar(pub, allowNudge));
    scr.setFooter(isActor ? endBtn : (note(`Waiting for ${actorName} to confirm…`, { pulse: true }), endBtn));
  }

  function renderBottle(pub: SpinPub, roundText: string, allowNudge: boolean): void {
    const actorName = nameOf(pub.actor);
    const isActor = ctx.localSeats.includes(pub.actor);
    const endBtn = pub.rounds === 'endless' ? bigButton('End game', () => actAs({ t: 'end' }, anyLocalSeat()), { variant: 'ghost' }) : null;

    if (pub.phase === 'ready') {
      spinning = false;
      spinDone = false;
      lastCardKey = '';
      renderBottleSeats(pub, false);

      scr.setHeader(roundText, 'Bottle · Spin');
      scr.setPrompt(
        h(
          'div',
          { class: 'spin-turn' },
          avatar(actorName, pub.actor, 'md'),
          h('span', { class: 'spin-turn-name', text: `${actorName} spins the bottle` }),
        ),
      );
      scr.setBody(bottleStage, levelBar(pub, allowNudge));
      scr.setFooter(
        isActor
          ? bigButton('Spin the Bottle! 🍾', () => actAs({ t: 'spin' }, pub.actor), { variant: 'primary' })
          : note(`Waiting for ${actorName} to spin…`, { pulse: true }),
        endBtn,
      );
      return;
    }

    const live = renderBottleSeats(pub, !spinning || spinDone);
    if (pub.spinSeq !== lastSpinSeq) {
      lastSpinSeq = pub.spinSeq;
      const idx = pub.target !== null ? live.indexOf(pub.target) : 0;
      const targetDeg = idx >= 0 ? (idx / Math.max(1, live.length)) * 360 : 0;
      startSpinAnimation(bottleRot, targetDeg);
    }

    const targetSeat = pub.target ?? pub.actor;
    const targetName = nameOf(targetSeat);
    const isTarget = ctx.localSeats.includes(targetSeat);

    scr.setHeader(roundText, spinning ? 'Spinning…' : `${targetName}'s turn`);
    scr.setPrompt(
      h(
        'div',
        { class: 'spin-turn' },
        avatar(actorName, pub.actor, 'md'),
        h('span', { class: 'spin-turn-name', text: spinning ? `${actorName} spun…` : `Points at ${targetName}!` }),
        !spinning ? avatar(targetName, targetSeat, 'md') : null,
      ),
    );

    if (spinning && !spinDone) {
      scr.setBody(bottleStage, levelBar(pub, allowNudge));
      scr.setFooter(note('Bottle is spinning…', { pulse: true }));
      return;
    }

    const card = pub.cardId ? BOTTLE_BY_ID.get(pub.cardId) : undefined;
    const cardKey = `bottle:${pub.spinSeq}:${card?.id ?? ''}`;
    const filledText = card ? fillPromptText(card.text, pub, pub.cardDrink ?? undefined) : 'Drink!';
    const cardLabel =
      card?.kind === 'drink'
        ? `Cheers · ${targetName}`
        : card?.kind === 'truth'
          ? `Truth or Drink · ${targetName}`
          : card?.kind === 'dare'
            ? `Dare or Drink · ${targetName}`
            : `Both · ${targetName} & ${actorName}`;

    cardView.set({
      id: cardKey,
      level: card?.level ?? pub.level,
      label: cardLabel,
      text: filledText,
      drink: pub.cardDrink ?? undefined,
    });

    if (card?.kind === 'drink') {
      const drinkObj = pub.cardDrink ?? { k: 'sip', n: 2 };
      whoDrinks.set({
        key: cardKey,
        drinkers: [{ seat: targetSeat, name: targetName, drink: drinkObj }],
        confirmLabel: 'Cheers 🍻',
        disabled: !isTarget,
        onConfirm: (water) => {
          ctx.sound('chips');
          actAs({ t: 'confirm', water }, targetSeat);
        },
      });
      scr.setBody(bottleStage, cardView.el, whoDrinks.el, levelBar(pub, allowNudge));
      scr.setFooter(isTarget ? endBtn : (note(`Waiting for ${targetName}…`, { pulse: true }), endBtn));
      return;
    }

    // Truth / Dare / Both challenge card -> Done / Drink
    scr.setBody(bottleStage, cardView.el, levelBar(pub, allowNudge));
    if (isTarget) {
      const drinkLabel = card?.bothOnRefuse ? 'Both drink' : 'Drink instead';
      const waterSeats = card?.bothOnRefuse ? [targetSeat, pub.actor] : [targetSeat];
      scr.setFooter(
        buttonRow(
          bigButton('Done', () => (ctx.sound('claim'), actAs({ t: 'done' }, targetSeat)), { variant: 'good' }),
          bigButton(drinkLabel, () => (ctx.sound('hit'), actAs({ t: 'refuse' }, targetSeat)), {
            variant: 'danger',
            sub: pub.cardDrink ? drinkText(pub.cardDrink) : undefined,
          }),
        ),
        bigButton('💧 Water instead (0 units)', () => (ctx.sound('click'), actAs({ t: 'refuse', water: waterSeats }, targetSeat)), {
          variant: 'ghost',
        }),
        endBtn,
      );
    } else {
      scr.setFooter(note(`Waiting for ${targetName}…`, { pulse: true }), endBtn);
    }
  }

  function renderRoulette(pub: SpinPub, roundText: string, allowNudge: boolean): void {
    const actorName = nameOf(pub.actor);
    const isActor = ctx.localSeats.includes(pub.actor);
    const glasses = pub.glasses ?? Array<GlassState>(6).fill('closed');
    const safeCount = glasses.filter((g) => g === 'safe').length;
    const remainingCount = glasses.filter((g) => g === 'closed').length;
    const endBtn = pub.rounds === 'endless' ? bigButton('End game', () => actAs({ t: 'end' }, anyLocalSeat()), { variant: 'ghost' }) : null;

    // Sound triggers on state transitions
    if (pub.phase === 'resolve' && lastRoulettePhase !== 'resolve') {
      lastRoulettePhase = 'resolve';
      rouletteWater = false;
      ctx.sound('hit');
    } else if (pub.phase === 'ready') {
      lastRoulettePhase = 'ready';
      if (pub.turnCount !== lastRouletteTurn) {
        lastRouletteTurn = pub.turnCount;
        rouletteWater = false;
        if (pub.lastRoulette && !pub.lastRoulette.loaded) {
          playRouletteTension(Math.max(1, safeCount));
        }
      }
    }

    const stage = h('div', { class: 'spin-roulette-stage' });
    const center = h(
      'div',
      { class: 'spin-roulette-center' },
      h('span', {
        class: 'spin-roulette-count',
        text: pub.phase === 'resolve' ? '💥 BOOM!' : `${remainingCount} left`,
      }),
      h('span', {
        class: 'spin-roulette-sub',
        text: pub.phase === 'resolve' ? 'Loaded glass!' : '1 loaded glass',
      }),
    );
    stage.append(center);

    for (let i = 0; i < 6; i++) {
      const gs = glasses[i]!;
      const rad = (i / 6) * Math.PI * 2;
      const left = 50 + 36 * Math.sin(rad);
      const top = 50 - 36 * Math.cos(rad);
      const lbl = gs === 'loaded' ? 'BOOM!' : gs === 'safe' ? 'Safe ✓' : `#${i + 1}`;
      const btn = h(
        'button',
        {
          class: `spin-glass-btn ${gs}`,
          attrs: { type: 'button', 'aria-label': `Shot glass ${i + 1}: ${gs}` },
          on: {
            click: () => {
              actAs(rouletteWater ? { t: 'pickGlass', index: i, water: true } : { t: 'pickGlass', index: i }, pub.actor);
            },
          },
        },
        createShotGlassSvg(gs),
        h('span', { class: 'spin-glass-lbl', text: lbl }),
      );
      btn.style.left = `${left.toFixed(2)}%`;
      btn.style.top = `${top.toFixed(2)}%`;
      btn.disabled = pub.phase !== 'ready' || !isActor || gs !== 'closed';
      stage.append(btn);
    }

    if (pub.phase === 'ready') {
      const lastBanner =
        pub.lastRoulette && !pub.lastRoulette.loaded
          ? h('div', {
              class: 'spin-roulette-banner',
              text: `Phew! ${nameOf(pub.lastRoulette.seat)} survived glass #${pub.lastRoulette.index + 1} (${drinkText(pub.lastRoulette.drink)}).`,
            })
          : null;

      const waterToggle = h(
        'div',
        { class: 'spin-water-toggle' },
        h('button', {
          class: `btn small${rouletteWater ? ' on' : ''}`,
          text: rouletteWater ? '💧 Water swap ON (0 units)' : '💧 Use water for next pick',
          attrs: { type: 'button', 'aria-pressed': String(rouletteWater) },
          on: {
            click: () => {
              rouletteWater = !rouletteWater;
              if (lastView) render(lastView.view, lastView.viewer, lastView.canAct);
            },
          },
        }),
      );

      scr.setHeader(roundText, 'Roulette · Pick');
      scr.setPrompt(
        h(
          'div',
          { class: 'spin-turn' },
          avatar(actorName, pub.actor, 'md'),
          h('span', { class: 'spin-turn-name', text: `${actorName}'s pick` }),
          h('span', { class: 'spin-turn-sub', text: `${remainingCount} glasses left` }),
        ),
      );
      scr.setBody(stage, lastBanner, isActor ? waterToggle : null, levelBar(pub, allowNudge));
      scr.setFooter(
        isActor
          ? note(`${actorName}, tap a shot glass — safe = 1 sip, loaded = ${ctx.settings.night.shots ? 'a shot' : '5 sips'}!`)
          : note(`Waiting for ${actorName} to pick a glass…`, { pulse: true }),
        endBtn,
      );
      return;
    }

    // phase === 'resolve' (loaded glass hit!)
    const loadedDrink = pub.cardDrink ?? { k: 'shot' };
    const cardKey = `roulette:${pub.turnCount}:${pub.loadedGlass ?? 0}`;
    cardView.set({
      id: cardKey,
      level: 3,
      label: 'Loaded Glass!',
      text: `BOOM! ${actorName} picked glass #${(pub.loadedGlass ?? 0) + 1} — time for ${drinkText(loadedDrink)}!`,
      drink: loadedDrink,
    });
    whoDrinks.set({
      key: cardKey,
      drinkers: [{ seat: pub.actor, name: actorName, drink: loadedDrink }],
      confirmLabel: 'Cheers & Reset Ring 🥃',
      disabled: !isActor,
      onConfirm: (water) => {
        ctx.sound('shuffle');
        actAs({ t: 'confirm', water }, pub.actor);
      },
    });

    scr.setHeader(roundText, 'Loaded!');
    scr.setPrompt(
      h(
        'div',
        { class: 'spin-turn' },
        avatar(actorName, pub.actor, 'md'),
        h('span', { class: 'spin-turn-name', text: `${actorName} hit the loaded glass!` }),
      ),
    );
    scr.setBody(stage, cardView.el, whoDrinks.el, levelBar(pub, allowNudge));
    scr.setFooter(isActor ? endBtn : (note(`Waiting for ${actorName} to drink & reset…`, { pulse: true }), endBtn));
  }

  function render(view: SpinView, _viewer: Seat | null, _canAct: boolean): void {
    const { pub } = view;
    const roundText = pub.rounds === 'endless' ? `Round ${pub.round}` : `Round ${pub.round} of ${pub.rounds}`;
    const allowNudge = ctx.localSeats.length > 0;

    if (pub.phase === 'over') {
      clearAnimTimers();
      spinning = false;
      const top = Math.max(...pub.drinks);
      const leaders = pub.drinks.map((v, i) => (v === top ? nameOf(i) : '')).filter(Boolean);
      const unitWord = top === 1 ? '1 sip' : `${top} sips`;
      const overText = top > 0 ? `Most wasted: ${leaders.join(' & ')} (${unitWord})` : 'Everyone stayed sober!';
      scr.setHeader('Game over', 'Finished');
      scr.setPrompt(promptCard('Spin & Sip', overText, { sub: `${pub.turnCount} turns played`, tone: 'good' }));
      scr.setBody(scoreboard(ctx.players, pub.drinks, { me: ctx.localSeats.length === 1 ? ctx.localSeats[0] : null }));
      scr.setFooter();
      return;
    }

    if (pub.mode === 'wheel') {
      renderWheel(pub, roundText, allowNudge);
    } else if (pub.mode === 'bottle') {
      renderBottle(pub, roundText, allowNudge);
    } else {
      renderRoulette(pub, roundText, allowNudge);
    }
  }

  return {
    update(view, viewer, canAct) {
      lastView = { view, viewer, canAct };
      render(view, viewer, canAct);
    },
    destroy() {
      clearAnimTimers();
      whoDrinks.el.remove();
      scr.destroy();
    },
  };
}
