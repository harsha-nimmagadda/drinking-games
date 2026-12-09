import { levelBadge, seatPicker, Timer, WhoDrinks } from '../../drink';
import { avatar, bigButton, buttonRow, injectStyle, note, PartyScreen, promptCard, scoreboard } from '../../party/kit';
import { h } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import {
  isBuzz,
  itemText,
  MINI_NAMES,
  type MiniId,
  type QFAction,
  type QFPriv,
  type QFPub,
  type QFResult,
  type QFSettings,
  type QFView,
} from './engine';

const CSS = `
.qf .qf-holder { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 14px 10px; border-radius: 24px; background: var(--panel); border: 2px solid var(--border-soft); text-align: center; }
.qf .qf-holder .avatar { --av: var(--ink, var(--accent)); }
.qf .qf-holder-name { font-family: var(--font-display); font-size: clamp(1.7rem, 7vw, 2.6rem); font-weight: 900; overflow-wrap: anywhere; }
.qf .qf-holder-sub { font-size: .95rem; color: var(--dim); font-weight: 700; }
.qf .qf-bomb { font-size: clamp(3.4rem, 18vw, 6rem); line-height: 1; display: inline-block; animation: qf-throb .7s ease-in-out infinite; }
@keyframes qf-throb { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.14) rotate(-4deg); } }
.qf .qf-boom { font-size: clamp(4rem, 22vw, 7rem); line-height: 1; text-align: center; }
.qf .qf-rule { text-align: center; color: var(--dim); font-weight: 700; font-size: .95rem; margin: 0; }
.qf .qf-bignum { font-family: var(--font-display); font-weight: 900; font-size: clamp(3rem, 18vw, 6rem); line-height: 1.05; color: var(--accent); }
.qf .qf-buzzcard { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 12px; border-radius: 20px; border: 2px dashed var(--border-soft); min-height: 7.5rem; justify-content: center; text-align: center; }
.qf .qf-timer-row { display: flex; justify-content: center; }
.qf .qf-reflex {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center;
  min-height: min(52vh, 420px); width: 100%; border-radius: 28px; border: 3px solid var(--border-soft); color: #fff;
  font-family: var(--font-display); font-weight: 900; padding: 16px; touch-action: manipulation; user-select: none; -webkit-user-select: none;
}
.qf .qf-reflex.wait { background: #7a1f2b; border-color: #ff5a36; }
.qf .qf-reflex.go { background: #1c9c4f; border-color: var(--lime); color: #04200f; animation: qf-throb .5s ease-in-out infinite; }
.qf .qf-reflex.done { background: var(--panel); border-color: var(--border-soft); color: var(--dim); }
.qf .qf-reflex.bad { background: #5a1020; border-color: var(--pink); }
.qf .qf-reflex-big { font-size: clamp(2.4rem, 13vw, 4.5rem); line-height: 1.05; }
.qf .qf-reflex-sub { font-size: 1.05rem; font-weight: 800; opacity: .9; }
.qf .qf-pen { display: flex; flex-direction: column; gap: 6px; }
.qf .qf-line { text-align: center; font-weight: 800; color: var(--dim); }
.qf .qf-taps { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
.qf .qf-tap { padding: 4px 10px; border-radius: 999px; background: var(--panel); border: 1px solid var(--border-soft); font-weight: 800; font-size: .9rem; }
.qf .qf-pickhead { text-align: center; font-weight: 900; font-size: 1.1rem; }
`;

const RULES: Record<MiniId, string> = {
  bomb: 'Say something in the category, then tap Pass and hand it on. Whoever holds the bomb when it blows drinks.',
  buzz: 'Count up round the table. On multiples of the number, or numbers containing it, say "Buzz" instead.',
  clash: 'Name something in the category before the clock runs out. Repeat or freeze and you drink.',
  reflex: 'Wait for it... Quickest wins. Last one drinks.',
  rhyme: 'Go round the table rhyming with the word. First one to dry up drinks.',
};

const WHY_TEXT: Record<string, string> = {
  boom: 'was holding the bomb',
  buzz: 'messed up the count',
  fail: 'failed or repeated',
  time: 'ran out of time',
  last: 'was last',
  slow: 'never reacted',
  false: 'jumped the gun',
  picked: 'ran dry',
};

export function createUI(ctx: UICtx<QFAction, QFSettings>): GameUI<QFPub, QFPriv> {
  injectStyle('quick-fire', CSS);
  const scr = new PartyScreen(ctx.mount, { className: 'qf' });
  const who = new WhoDrinks();
  const timer = new Timer();
  const nameOf = (s: Seat) => ctx.players[s]?.name ?? `Player ${s + 1}`;
  const pass = ctx.mode === 'pass';

  let lastKey = '';
  let peek = false;
  let peekKey = '';
  let tickTimer: ReturnType<typeof setTimeout> | null = null;
  let bombKey = '';
  let lastView: { view: QFView; viewer: Seat | null } | null = null;

  function stopTicks(): void {
    if (tickTimer) clearTimeout(tickTimer);
    tickTimer = null;
    bombKey = '';
  }

  /** Accelerating tick: only the elapsed time is used, so it leaks nothing about the hidden fuse. */
  function startTicks(key: string): void {
    if (bombKey === key) return;
    stopTicks();
    bombKey = key;
    const t0 = performance.now();
    const loop = () => {
      if (bombKey !== key) return;
      ctx.sound('tick');
      const el = (performance.now() - t0) / 1000;
      tickTimer = setTimeout(loop, Math.max(170, 900 - el * 22));
    };
    loop();
  }

  const liveLocal = (pub: QFPub): Seat | null => ctx.localSeats.find((s) => !pub.gone[s]) ?? null;
  const act = (a: QFAction, seat: Seat | null) => {
    if (seat !== null) ctx.act(a, seat);
  };
  const holderSeat = (pub: QFPub): Seat | null => (pass ? (liveLocal(pub) === null ? null : pub.holder) : ctx.localSeats.includes(pub.holder) ? pub.holder : null);

  function holderBox(pub: QFPub, emoji: string, sub: string): HTMLElement {
    const box = h(
      'div',
      { class: 'qf-holder' },
      h('span', { class: 'qf-bomb', text: emoji }),
      avatar(nameOf(pub.holder), pub.holder, 'lg'),
      h('span', { class: 'qf-holder-name', text: nameOf(pub.holder) }),
      h('span', { class: 'qf-holder-sub', text: sub }),
    );
    return box;
  }

  function resultBody(pub: QFPub, res: QFResult): HTMLElement[] {
    const lines: HTMLElement[] = [];
    if (res.mini === 'bomb') lines.push(h('div', { class: 'qf-boom', text: '💥' }));
    if (res.mini === 'bomb' && res.fuseMs !== null) lines.push(h('p', { class: 'qf-line', text: `The fuse was ${Math.round(res.fuseMs / 100) / 10} s long.` }));
    if (res.mini === 'buzz' && res.count !== null) {
      const ex = isBuzz(res.count, pub.buzzN) ? 'Buzz' : String(res.count);
      lines.push(h('p', { class: 'qf-line', text: `It was ${res.count}: the right answer was "${ex}".` }));
    }
    if (res.taps.length > 0) {
      lines.push(
        h(
          'div',
          { class: 'qf-taps' },
          ...res.taps.map((t, i) => h('span', { class: 'qf-tap', text: `${i + 1}. ${nameOf(t.seat)} ${t.ms} ms` })),
        ),
      );
    }
    for (const p of res.penalties) {
      lines.push(h('p', { class: 'qf-line', text: `${nameOf(p.seat)} ${WHY_TEXT[p.why] ?? 'lost'}` }));
    }
    if (res.penalties.length === 0) lines.push(h('p', { class: 'qf-line', text: 'Nobody drinks this time.' }));
    return lines;
  }

  function render(view: QFView, viewer: Seat | null): void {
    const { pub } = view;
    const name = MINI_NAMES[pub.mini];
    const roundText = `Round ${pub.round} of ${pub.rounds}`;
    const me = ctx.localSeats.find((s) => !pub.gone[s]) ?? null;
    const item = itemText(pub.itemId);

    // Sound / tick bookkeeping, one-shot per phase entry.
    const phaseKey = `${pub.round}:${pub.phase}`;
    const entering = phaseKey !== lastKey;
    lastKey = phaseKey;

    if (pub.phase !== 'bomb') stopTicks();
    if (pub.phase !== 'clash') timer.sync(null, 0);

    if (pub.phase === 'over') {
      const top = Math.max(...pub.drinks);
      const leaders = pub.drinks.map((v, i) => (v === top ? nameOf(i) : '')).filter(Boolean);
      scr.setHeader('Game over', 'Finished');
      scr.setPrompt(
        promptCard('Quick Fire', top > 0 ? `Most wasted: ${leaders.join(' & ')}` : 'Everyone stayed sober!', {
          sub: `${pub.round} rounds played`,
          tone: 'good',
        }),
      );
      scr.setBody(scoreboard(ctx.players, pub.drinks, { me: ctx.localSeats.length === 1 ? ctx.localSeats[0] : null }));
      scr.setFooter();
      if (entering) ctx.sound('win');
      return;
    }

    if (pub.phase === 'intro') {
      if (entering) ctx.sound('flip');
      const hasItem = pub.mini === 'bomb' || pub.mini === 'clash' || pub.mini === 'rhyme' || (pub.mini === 'reflex' && pub.pass);
      const label = pub.mini === 'rhyme' ? 'Rhyme with' : pub.mini === 'reflex' ? 'Challenge' : 'Category';
      scr.setHeader(roundText, name);
      scr.setPrompt(
        h(
          'div',
          { class: 'qf-intro' },
          promptCard(name, hasItem ? item : pub.mini === 'buzz' ? `Buzz on ${pub.buzzN}` : 'Be quick on the green', {
            sub: hasItem ? `${label} · ${RULES[pub.mini]}` : RULES[pub.mini],
          }),
        ),
      );
      scr.setBody(h('div', { class: 'qf-line' }, levelBadge(pub.level)));
      scr.setFooter(bigButton("Let's go", () => (ctx.sound('start'), act({ t: 'go' }, me)), { variant: 'primary' }));
      return;
    }

    if (pub.phase === 'bomb') {
      startTicks(`${pub.round}:${pub.counter}`);
      scr.setHeader(roundText, name);
      scr.setPrompt(promptCard('Name things in this category', item, { sub: 'Say one, then pass the bomb' }));
      const mine = holderSeat(pub);
      scr.setBody(holderBox(pub, '💣', 'Ticking...'));
      scr.setFooter(
        mine !== null
          ? bigButton('Pass ➜', () => (ctx.sound('click'), act({ t: 'pass' }, mine)), { variant: 'primary', sub: pass ? 'tap when they have answered' : undefined })
          : note(`${nameOf(pub.holder)} has the bomb...`, { pulse: true }),
      );
      return;
    }

    if (pub.phase === 'buzz') {
      const key = `${pub.round}:${pub.count}`;
      if (key !== peekKey) {
        peekKey = key;
        peek = false;
      }
      const expected = isBuzz(pub.count, pub.buzzN) ? 'Buzz' : String(pub.count);
      const mine = holderSeat(pub);
      scr.setHeader(roundText, name);
      scr.setPrompt(promptCard(`Buzz on ${pub.buzzN}`, `Multiples of ${pub.buzzN} or any number with a ${pub.buzzN} in it`, { sub: 'Say "Buzz" instead of the number' }));
      const reveal = peek
        ? h('div', { class: 'qf-buzzcard' }, h('span', { class: 'qf-holder-sub', text: `The number is ${pub.count}. Right answer:` }), h('span', { class: 'qf-bignum', text: expected }))
        : h(
            'div',
            { class: 'qf-buzzcard' },
            h('span', { class: 'qf-holder-sub', text: 'Say it first, then check' }),
            h('button', {
              class: 'btn tiny',
              text: '👀 Check the answer',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  peek = true;
                  if (lastView) render(lastView.view, lastView.viewer);
                },
              },
            }),
          );
      scr.setBody(holderBox(pub, '🔢', `${nameOf(pub.holder)}, you're up`), reveal);
      scr.setFooter(
        buttonRow(
          bigButton('Said it ✓', () => (ctx.sound('claim'), act({ t: 'said' }, mine)), { variant: 'good', disabled: mine === null }),
          bigButton('Messed up ✗', () => (ctx.sound('error'), act({ t: 'oops' }, me)), { variant: 'danger' }),
        ),
      );
      return;
    }

    if (pub.phase === 'clash') {
      const mine = holderSeat(pub);
      scr.setHeader(roundText, name);
      scr.setPrompt(promptCard('Name one in this category', item, { sub: 'Repeat or freeze: drink' }));
      timer.sync(`${pub.round}:${pub.counter}`, pub.limitMs ?? 5000);
      timer.onDone = () => ctx.sound('error');
      scr.setBody(holderBox(pub, '⚡', `${nameOf(pub.holder)}, 5 seconds!`), h('div', { class: 'qf-timer-row' }, timer.el));
      scr.setFooter(
        buttonRow(
          bigButton('Got it ✓', () => (ctx.sound('claim'), act({ t: 'ok' }, mine)), { variant: 'good', disabled: mine === null }),
          bigButton('Fail ✗', () => (ctx.sound('error'), act({ t: 'fail' }, me)), { variant: 'danger', sub: 'repeat or nothing' }),
        ),
      );
      return;
    }

    if (pub.phase === 'reflex') {
      scr.setHeader(roundText, name);
      if (pub.pass) {
        const go = pub.stage === 'go';
        if (go && entering) ctx.sound('start');
        scr.setPrompt(
          h(
            'div',
            { class: `qf-reflex ${go ? 'go' : 'wait'}` },
            h('span', { class: 'qf-reflex-big', text: go ? 'GO!' : 'Wait...' }),
            h('span', { class: 'qf-reflex-sub', text: item }),
          ),
        );
        if (!go) {
          scr.setBody(note('Hold the pose, watch for green...', { pulse: true }));
          scr.setFooter();
        } else {
          scr.setBody(
            h('div', { class: 'qf-pickhead', text: 'Who was last? Tap them' }),
            seatPicker(ctx.players, (s) => (ctx.sound('hit'), act({ t: 'loser', seat: s }, me)), { filter: (p) => !pub.gone[p.seat] }),
          );
          scr.setFooter();
        }
        return;
      }
      // Online: every phone is a button.
      const iTapped = viewer !== null && pub.tapped.includes(viewer);
      const iFalse = viewer !== null && pub.falseStarts.includes(viewer);
      const canTap = viewer !== null && !pub.gone[viewer] && !iTapped && !iFalse;
      let cls = 'wait';
      let big = 'Wait...';
      let sub = "Don't tap until it turns green";
      if (iFalse) {
        cls = 'bad';
        big = 'Too early!';
        sub = 'False start: 3 sips';
      } else if (pub.stage === 'go') {
        cls = iTapped ? 'done' : 'go';
        big = iTapped ? 'Tapped' : 'TAP!';
        sub = iTapped ? `${pub.tapped.length} of ${pub.n - pub.gone.filter(Boolean).length} in` : 'Fastest wins, last one drinks';
      }
      if (entering && pub.stage === 'go') ctx.sound('start');
      const btn = h(
        'div',
        { class: `qf-reflex ${cls}`, attrs: { role: 'button', tabindex: '0', 'aria-label': big } },
        h('span', { class: 'qf-reflex-big', text: big }),
        h('span', { class: 'qf-reflex-sub', text: sub }),
      );
      if (canTap) {
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          act({ t: 'tap' }, viewer);
        });
        btn.addEventListener('keydown', (e) => {
          if (e.key === ' ' || e.key === 'Enter') act({ t: 'tap' }, viewer);
        });
      }
      scr.setPrompt();
      scr.setBody(btn);
      scr.setFooter();
      return;
    }

    if (pub.phase === 'rhyme') {
      scr.setHeader(roundText, name);
      scr.setPrompt(promptCard('Rhyme with', item, { sub: 'Go round the table. Repeats and blanks lose.' }));
      scr.setBody(
        h('div', { class: 'qf-pickhead', text: 'Who dried up? Tap them' }),
        seatPicker(ctx.players, (s) => (ctx.sound('hit'), act({ t: 'loser', seat: s }, me)), { filter: (p) => !pub.gone[p.seat] }),
      );
      scr.setFooter();
      return;
    }

    // result
    const res = pub.result!;
    if (entering) ctx.sound(res.mini === 'bomb' ? 'lose' : 'hit');
    scr.setHeader(roundText, 'Drink up');
    scr.setPrompt(promptCard(name, res.penalties.length ? 'Drink up!' : 'Phew!', { tone: 'bad' }));
    who.set({
      key: `${pub.round}`,
      drinkers: res.penalties.map((p) => ({ seat: p.seat, name: nameOf(p.seat), drink: p.drink })),
      rules: undefined,
      confirmLabel: pub.round >= pub.rounds ? 'Finish 🍻' : 'Cheers, next 🍻',
      disabled: me === null,
      onConfirm: (water) => {
        ctx.sound('chips');
        act({ t: 'next', water }, me);
      },
    });
    scr.setBody(...resultBody(pub, res), res.penalties.length ? who.el : null);
    if (!res.penalties.length) {
      scr.setFooter(bigButton('Next', () => act({ t: 'next', water: [] }, me), { variant: 'primary' }));
    } else {
      scr.setFooter();
    }
  }

  return {
    update(view, viewer) {
      lastView = { view, viewer };
      render(view, viewer);
    },
    destroy() {
      stopTicks();
      timer.destroy();
      who.el.remove();
      scr.destroy();
    },
  };
}
