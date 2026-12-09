import { DrinkCard, drinkText, fill, seatPicker, Timer } from '../../drink';
import { seatColor } from '../../party/colors';
import { avatar, bigButton, burstConfetti, buttonRow, injectStyle, note, PartyScreen, promptCard } from '../../party/kit';
import { h } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import { hostSeat, milestone, survivors, type PHAction, type PHPriv, type PHPub, type PHSettings, type PHView } from './engine';
import { TWIST_BY_ID } from './twists';

const CSS = `
.ph .ph-timer-box { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 8px 0 2px; }
.ph .ph-timer-box .dk-timer { width: min(72vw, 46vh, 340px); height: min(72vw, 46vh, 340px); margin: 0 auto; }
.ph .ph-timer-box .dk-timer-ring { stroke-width: 9; }
.ph .ph-timer-box .dk-timer-text { font-size: clamp(2.6rem, 17vw, 5.4rem); }
.ph .ph-round { font-family: var(--font-display); font-weight: 900; font-size: clamp(1.8rem, 9vw, 3rem); line-height: 1; letter-spacing: .02em; }
.ph .ph-round small { font-size: .45em; color: var(--dim); font-weight: 800; margin-left: 6px; }
.ph .ph-paused {
  font-family: var(--font-display); font-weight: 900; font-size: clamp(2rem, 11vw, 3.6rem); text-align: center; line-height: 1.05;
  padding: 18px 10px; border-radius: 28px; border: 3px dashed var(--accent); color: var(--accent); width: min(100%, 420px);
}
.ph .ph-paused small { display: block; font-size: .4em; color: var(--dim); margin-top: 6px; }
.ph .ph-milestone {
  text-align: center; font-family: var(--font-display); font-weight: 900; font-size: clamp(1.3rem, 6vw, 2rem);
  padding: 8px 14px; border-radius: 20px; background: rgba(184, 255, 60, .14); color: var(--good); border: 2px solid var(--good);
}
.ph .ph-twist-picks { display: flex; flex-direction: column; gap: 8px; }
.ph .ph-twist-hint { font-weight: 800; color: var(--dim); font-size: .95rem; text-align: center; }
.ph .ph-chips { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
.ph .ph-list { display: flex; flex-direction: column; gap: 6px; }
.ph .ph-row {
  display: flex; align-items: center; gap: 10px; padding: 6px 10px; border-radius: 18px;
  background: var(--panel); border: 2px solid var(--border-soft); min-height: 52px;
}
.ph .ph-row.water { border-color: var(--lvl-1); background: rgba(79, 209, 197, .1); }
.ph .ph-row.gone { opacity: .45; }
.ph .ph-row .avatar { --av: var(--ink); }
.ph .ph-name { flex: 1; min-width: 6ch; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ph .ph-count { font-variant-numeric: tabular-nums; font-weight: 900; color: var(--accent); white-space: nowrap; }
.ph .ph-water-btn { min-height: 44px; }
.ph .ph-water-btn.on { border-color: var(--lvl-1); background: rgba(79, 209, 197, .2); color: var(--lvl-1); }
.ph .ph-section { display: flex; flex-direction: column; gap: 8px; }
.ph .ph-section h3 { margin: 0; font-size: .85rem; text-transform: uppercase; letter-spacing: .12em; color: var(--dim); }
.ph-flash {
  position: fixed; inset: 0; z-index: 900; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
  background: radial-gradient(circle at 50% 45%, var(--accent), var(--pink, #ff2e93)); color: #120d1c; text-align: center; pointer-events: none;
  animation: ph-flash-in .18s ease-out, ph-flash-out .35s ease-in 1.65s forwards;
}
.ph-flash .ph-flash-main { font-family: var(--font-display); font-weight: 900; font-size: clamp(3.2rem, 20vw, 9rem); line-height: 1; }
.ph-flash .ph-flash-sub { font-weight: 900; font-size: clamp(1.2rem, 6vw, 2.2rem); }
@keyframes ph-flash-in { from { transform: scale(1.25); opacity: 0; } to { transform: scale(1); opacity: 1; } }
@keyframes ph-flash-out { to { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .ph-flash { animation: ph-flash-out .35s ease-in 1.65s forwards; } }
`;

const fmtClock = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
};

export function createUI(ctx: UICtx<PHAction, PHSettings>): GameUI<PHPub, PHPriv> {
  injectStyle('power-hour', CSS);
  const scr = new PartyScreen(ctx.mount, { className: 'ph' });
  const timer = new Timer();
  const twistCard = new DrinkCard();
  const names = ctx.players.map((p) => p.name);
  const nameOf = (s: Seat) => ctx.players[s]?.name ?? `Player ${s + 1}`;
  const anyLocal = (): Seat => ctx.localSeats[0] ?? 0;
  const timeouts = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timeouts.delete(t);
      fn();
    }, ms);
    timeouts.add(t);
  };

  let lastRound = 0;
  let lastCounter = -1;
  let overShown = false;
  let deadline: number | null = null;
  let lastBeep = -1;
  let flashEl: HTMLElement | null = null;

  // Countdown beeps for the last 3 seconds (the kit timer is silent).
  const beeper = setInterval(() => {
    if (deadline === null) return;
    const left = Math.ceil((deadline - performance.now()) / 1000);
    if (left >= 1 && left <= 3 && left !== lastBeep) {
      lastBeep = left;
      ctx.sound('tick');
    }
  }, 200);

  function chime(): void {
    ctx.sound('win');
    later(() => ctx.sound('claim'), 480);
    later(() => ctx.sound('hit'), 900);
  }

  function flash(pub: PHPub): void {
    flashEl?.remove();
    const el = h(
      'div',
      { class: 'ph-flash', attrs: { 'aria-hidden': 'true' } },
      h('div', { class: 'ph-flash-main', text: 'DRINK! 🍺' }),
      h('div', { class: 'ph-flash-sub', text: `Everyone takes ${drinkText({ k: 'sip', n: pub.unit })}` }),
    );
    flashEl = el;
    ctx.mount.append(el);
    later(() => {
      el.remove();
      if (flashEl === el) flashEl = null;
    }, 2100);
  }

  function playerList(pub: PHPub): HTMLElement {
    const rows = ctx.players.map((p) => {
      const gone = pub.gone[p.seat] === true;
      const wet = pub.water[p.seat] === true;
      const mine = ctx.localSeats.includes(p.seat);
      const btn = h('button', {
        class: `btn tiny ph-water-btn${wet ? ' on' : ''}`,
        text: wet ? '💧 On water' : "💧 I'm on water",
        attrs: { type: 'button', 'aria-pressed': String(wet) },
        on: { click: () => ctx.act({ t: 'water', on: !wet }, p.seat) },
      });
      btn.disabled = gone || !mine || pub.phase === 'over';
      const row = h(
        'div',
        { class: `ph-row${wet ? ' water' : ''}${gone ? ' gone' : ''}` },
        avatar(p.name, p.seat, 'sm'),
        h('span', { class: 'ph-name', text: p.name }),
        h('span', { class: 'ph-count', text: `🍺 ${pub.sips[p.seat] ?? 0}` }),
        pub.phase === 'over' ? null : btn,
      );
      row.style.setProperty('--ink', seatColor(p.seat));
      return row;
    });
    return h('div', { class: 'ph-section' }, h('h3', { text: 'Players · tap your own button to switch to water' }), h('div', { class: 'ph-list' }, ...rows));
  }

  function twistBlock(pub: PHPub): HTMLElement | null {
    const tw = pub.twist;
    if (!tw) return null;
    const raw = TWIST_BY_ID.get(tw.id);
    if (!raw) return null;
    const text = fill(raw.text, { names, actor: tw.a, target: tw.b, drink: raw.drink, rules: ctx.settings.night });
    twistCard.set({
      id: `${tw.id}:${pub.round}`,
      level: tw.level,
      label: '🌀 Twist!',
      text,
      drink: tw.drink ?? undefined,
      sub: tw.kind === 'all' ? 'Added to everyone\'s tally' : tw.kind === 'pick' ? 'Tap who drinks below' : undefined,
    });
    const parts: (HTMLElement | null)[] = [twistCard.el];
    if (tw.kind === 'pick' && tw.drink) {
      const left = ctx.players.filter((p) => !pub.gone[p.seat] && !tw.picked.includes(p.seat));
      if (tw.picked.length > 0) {
        parts.push(
          h(
            'div',
            { class: 'ph-chips' },
            ...tw.picked.map((s) => h('span', { class: 'dk-drink' }, `${nameOf(s)} ${pub.water[s] ? '💧' : '🍺'}`)),
          ),
        );
      }
      if (left.length > 0) {
        parts.push(
          h(
            'div',
            { class: 'ph-twist-picks' },
            h('div', { class: 'ph-twist-hint', text: `Tap each player it hits: ${drinkText(tw.drink)}` }),
            seatPicker(left, (seat) => ctx.act({ t: 'pick', seat }, anyLocal()), { columns: 2 }),
          ),
        );
      }
    }
    return h('div', { class: 'ph-section' }, ...parts);
  }

  function render(view: PHView, _viewer: Seat | null, _canAct: boolean): void {
    const { pub } = view;
    const isHost = ctx.localSeats.includes(hostSeat(pub));
    const canPause = ctx.localSeats.some((s) => !pub.gone[s]);

    if (pub.phase === 'over') {
      timer.sync(null, 0);
      deadline = null;
      if (flashEl) {
        flashEl.remove();
        flashEl = null;
      }
      if (!overShown) {
        overShown = true;
        ctx.sound('win');
        if (pub.endReason === 'done') burstConfetti(ctx.mount, { count: 90 });
      }
      const surv = survivors(pub);
      const title = pub.endReason === 'done' ? 'Power hour complete! 🏆' : 'Power hour over';
      const survText =
        surv.length === 0 ? 'Nobody took every sip. Water heroes all round.' : `Survivors: ${surv.map(nameOf).join(', ')}`;
      const rows = ctx.players.map((p) => {
        const row = h(
          'div',
          { class: `ph-row${pub.gone[p.seat] ? ' gone' : ''}${pub.water[p.seat] ? ' water' : ''}` },
          avatar(p.name, p.seat, 'sm'),
          h('span', { class: 'ph-name', text: `${surv.includes(p.seat) ? '🏅 ' : ''}${p.name}` }),
          h('span', { class: 'ph-count', text: `🍺 ${pub.sips[p.seat] ?? 0} / ${pub.round}` }),
        );
        row.style.setProperty('--ink', seatColor(p.seat));
        return row;
      });
      scr.setHeader(`${pub.round} / ${pub.total}`, 'Finished');
      scr.setPrompt(promptCard('Final tally', title, { sub: survText, tone: 'good' }));
      scr.setBody(h('div', { class: 'ph-section' }, h('h3', { text: 'Sips taken (rounds joined)' }), h('div', { class: 'ph-list' }, ...rows)));
      scr.setFooter();
      return;
    }

    // ---- running ----
    const roundChanged = pub.round !== lastRound;
    if (roundChanged) {
      if (lastRound !== 0 || pub.round === 1) {
        flash(pub);
        chime();
      }
      const ms = milestone(pub.round, pub.total);
      if (ms && pub.round > 1) burstConfetti(ctx.mount, { count: 70 });
      lastRound = pub.round;
    }
    if (pub.counter !== lastCounter) {
      lastCounter = pub.counter;
      lastBeep = -1;
      deadline = pub.paused ? null : performance.now() + pub.limitMs;
    }
    timer.sync(pub.paused ? null : pub.counter, pub.limitMs);

    const ms = milestone(pub.round, pub.total);
    const mid = pub.paused
      ? h('div', { class: 'ph-paused' }, 'PAUSED', h('small', { text: `${fmtClock(pub.limitMs)} left in this round` }))
      : timer.el;
    const timerBox = h(
      'div',
      { class: 'ph-timer-box' },
      h('div', { class: 'ph-round' }, `${pub.round} / ${pub.total}`, h('small', { text: `every ${Math.round(pub.intervalMs / 1000)}s` })),
      mid,
      h('div', { class: 'pk-note', text: `Next sip: everyone takes ${drinkText({ k: 'sip', n: pub.unit })}` }),
    );
    scr.setHeader(`Round ${pub.round} / ${pub.total}`, pub.paused ? 'Paused' : 'Sip time!');
    scr.setPrompt(timerBox);
    scr.setBody(
      ms ? h('div', { class: 'ph-milestone', text: ms }) : null,
      twistBlock(pub),
      playerList(pub),
      note('Put your own playlist on: change song every round for the classic feel.'),
    );
    scr.setFooter(
      buttonRow(
        pub.paused
          ? bigButton('▶ Resume', () => ctx.act({ t: 'resume' }, anyLocal()), { variant: 'primary', disabled: !canPause })
          : bigButton('⏸ Pause', () => ctx.act({ t: 'pause' }, anyLocal()), { disabled: !canPause }),
        pub.twist && isHost ? bigButton('Skip twist', () => ctx.act({ t: 'skip' }, hostSeat(pub)), { variant: 'ghost' }) : null,
        isHost ? bigButton('End', () => ctx.act({ t: 'end' }, hostSeat(pub)), { variant: 'danger' }) : null,
      ),
    );
  }

  return {
    update(view, viewer, canAct) {
      render(view, viewer, canAct);
    },
    destroy() {
      clearInterval(beeper);
      for (const t of timeouts) clearTimeout(t);
      timeouts.clear();
      flashEl?.remove();
      timer.destroy();
      scr.destroy();
    },
  };
}
