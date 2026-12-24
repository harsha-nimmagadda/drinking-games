/**
 * Play screen: an awards night. Three areas (`aw-a`: category card or envelope, `aw-b`: names or results, `aw-foot`:
 * buttons) between a small head row. A screen is built once per step (its key) and then patched, so taps, focus and
 * scrolling survive the shell's frequent updates.
 */
import { drinkText, type Drink } from '../../drink';
import { calm, FitText, LevelControl } from '../../kits/say-it/kit';
import { avatar, bigButton, burstConfetti, Countdown } from '../../party/kit';
import { h, type Child } from '../../ui/dom';
import type { GameUI, Seat, UICtx } from '../types';
import { ballotBox, Envelope } from './art';
import { joinNames, plural, stem } from './awards';
import { ballotMs, DRUMROLL_MS, stars, type DrinkerBreakdown, type MLAction, type MLPriv, type MLPub, type MLSettings, type MLView, type RevealSummary } from './engine';
import { renderResults } from './results';
import { sounds } from './sounds';

const GOLDS = ['#d9b45b', '#f1dca3', '#fbf5e4', '#8d1f2d'];

interface Ballot {
  voter: Seat;
  target: Seat;
}

/** Reading order: everybody's first vote, then second votes and so on, so the leaders pull away at the end. */
export function readingOrder(r: Pick<RevealSummary, 'counts' | 'voters'>): Ballot[] {
  const all = r.voters.flatMap((vs, target) => vs.map((voter, k) => ({ voter, target, k })));
  all.sort((a, b) => a.k - b.k || (r.counts[a.target] ?? 0) - (r.counts[b.target] ?? 0) || a.target - b.target);
  return all.map(({ voter, target }) => ({ voter, target }));
}

function drinksText(base: Drink | null, tax: Drink | null): string {
  if (base?.k === 'sip' && tax?.k === 'sip') return drinkText({ k: 'sip', n: base.n + tax.n });
  return [base, tax].filter((d): d is Drink => d !== null).map(drinkText).join(' + ');
}

/** Smaller type for longer names, so they stay in one piece. */
const nameSize = (name: string): string => {
  const longest = Math.max(...name.split(/[\s-]+/).map((w) => Array.from(w).length));
  return longest > 14 ? ' xlong' : longest > 9 ? ' long' : '';
};

const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

export function createUI(ctx: UICtx<MLAction, MLSettings>): GameUI<MLPub, MLPriv> {
  const pass = ctx.mode === 'pass';
  const nameOf = (s: Seat): string => ctx.players[s]?.name ?? `Player ${s + 1}`;
  const me = ctx.localSeats.length === 1 ? ctx.localSeats[0]! : null;

  const countdown = new Countdown();
  countdown.onLow = () => {
    if (last && last.viewer !== null && !last.view.pub.voted[last.viewer]) sounds.tick();
  };
  /** Any seat on this device that is still in the game (for actions that belong to the whole table). */
  const tableSeat = (pub: MLPub): Seat | null => ctx.localSeats.find((s) => !pub.gone[s]) ?? null;
  const level = new LevelControl((delta) => {
    const seat = last ? tableSeat(last.view.pub) : null;
    if (seat !== null) ctx.act({ t: 'level', delta }, seat);
  });
  const who = h('div', { class: 'aw-who' });
  const head = h('div', { class: 'aw-head' }, level.el, who, countdown.el);
  const a = h('div', { class: 'aw-a' });
  const b = h('div', { class: 'aw-b' });
  const foot = h('div', { class: 'aw-foot' });
  const root = h('div', { class: 'aw' }, head, a, b, foot);
  ctx.mount.replaceChildren(root);

  const envelope = new Envelope();
  const fit = new FitText(envelope.nameBox, envelope.name, { min: 13, max: 46 });

  let last: { view: MLView; viewer: Seat | null } | null = null;
  let key = '';
  let patch: (pub: MLPub, priv: MLPriv | null) => void = () => {};
  let timer: ReturnType<typeof setInterval> | null = null;

  const stopTimer = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  function show(kind: string, inA: Child[], inB: Child[], inFoot: Child[]): void {
    root.className = `aw ${kind}`;
    for (const [el, nodes] of [[a, inA], [b, inB], [foot, inFoot]] as const) {
      el.replaceChildren();
      for (const n of nodes) if (n) el.append(n);
      el.hidden = el.childElementCount === 0;
    }
    b.scrollTop = 0;
  }

  const endButton = (): HTMLElement | null => (ctx.requestEnd ? h('button', { class: 'btn ghost aw-end', text: 'End show', attrs: { type: 'button' }, on: { click: () => ctx.requestEnd?.() } }) : null);

  function categoryCard(pub: MLPub): HTMLElement {
    const text = `${stem(pub.promptId)}?`;
    return h(
      'div',
      { class: `aw-card${pub.hotTake ? ' twist' : ''}${text.length > 70 ? ' s' : text.length > 42 ? ' m' : ''}` },
      pub.hotTake ? h('span', { class: 'aw-ribbon', text: 'Twist' }) : null,
      h('p', { class: 'aw-card-lead', text: pub.hotTake ? 'Who is the LEAST likely to' : 'Who is most likely to' }),
      h('p', { class: 'aw-card-text', text }),
    );
  }

  /** "2 of 5 ballots in" as words and pips. */
  function jury(pub: MLPub): HTMLElement {
    const live = ctx.players.filter((p) => !pub.gone[p.seat]);
    const n = live.filter((p) => pub.voted[p.seat]).length;
    return h(
      'div',
      { class: 'aw-jury' },
      h('span', { text: `${n} of ${live.length} ballots in` }),
      h('span', { class: 'aw-pips', attrs: { 'aria-hidden': 'true' } }, ...live.map((_, i) => h('i', { class: i < n ? 'on' : '' }))),
    );
  }

  // ---- voting ---------------------------------------------------------------------------------

  /** A name tapped but not sealed yet. It survives a redraw of the same ballot, e.g. when somebody leaves. */
  let tapped: { ballot: string; seat: Seat } | null = null;

  function buildPick(pub: MLPub, priv: MLPriv | null, viewer: Seat): void {
    const ballot = `${pub.round}:${viewer}`;
    const kept = priv?.vote ?? null;
    let draft = tapped?.ballot === ballot && !pub.gone[tapped.seat] ? tapped.seat : kept;
    const live = ctx.players.filter((p) => !pub.gone[p.seat]);
    const compact = live.length > 8 && live.every((p) => nameSize(p.name) !== ' xlong');
    const seal = bigButton(
      '',
      () => {
        if (draft === null) return;
        tapped = null;
        ctx.act({ t: 'vote', target: draft }, viewer);
      },
      { variant: 'primary' },
    );
    const label = seal.querySelector('.big-main')!;
    const tiles = live.map((p) => {
      const self = p.seat === viewer;
      const tile = h(
        'button',
        {
          class: `aw-tile${nameSize(p.name)}`,
          attrs: { type: 'button' },
          on: {
            click: () => {
              draft = p.seat;
              tapped = { ballot, seat: p.seat };
              sounds.pick();
              sync();
            },
          },
        },
        avatar(p.name, p.seat, 'sm'),
        h('span', { class: 'aw-tile-text' }, h('span', { class: 'aw-tile-name', text: p.name }), self ? h('span', { class: 'aw-tile-sub', text: 'you, +1 sip' }) : null),
      );
      return { seat: p.seat, tile };
    });
    const sync = () => {
      for (const { seat, tile } of tiles) {
        tile.classList.toggle('on', seat === draft);
        tile.setAttribute('aria-pressed', String(seat === draft));
      }
      seal.disabled = draft === null;
      label.textContent = draft === null ? 'Pick a name' : draft === viewer ? 'Seal a vote for yourself' : `${draft === kept ? 'Keep' : 'Seal'} my vote for ${nameOf(draft)}`;
    };
    sync();
    const left = pub.recast === null ? '' : nameOf(pub.recast);
    const news = !left
      ? null
      : h('p', {
          class: 'aw-news',
          attrs: { role: 'status' },
          text: priv?.lost
            ? `${left} left, so your vote for them is void. Pick again.`
            : kept !== null
              ? `${left} left. Your vote still counts, or change it now.`
              : `${left} left. Votes for them are void.`,
        });
    const progress = h('div');
    show('vote', [categoryCard(pub), news, progress], [h('div', { class: `aw-tiles${compact ? ' compact' : live.length <= 6 ? ' roomy' : ''}`, attrs: { role: 'group', 'aria-label': 'Your vote' } }, ...tiles.map((t) => t.tile))], [seal]);
    patch = (p) => progress.replaceChildren(jury(p));
  }

  function buildSealed(pub: MLPub, priv: MLPriv | null, viewer: Seat | null, animate: boolean): void {
    const voted = viewer !== null && !!pub.voted[viewer];
    if (voted && animate) sounds.drop();
    const pickLine = !pass && priv?.vote != null ? `You picked ${priv.vote === viewer ? 'yourself' : nameOf(priv.vote)}.` : '';
    const waiting = h('div', { class: 'aw-waiting' });
    const progress = h('div');
    show(
      'vote sealed',
      [categoryCard(pub), progress],
      [
        h(
          'div',
          { class: 'aw-sealed', attrs: { role: 'status' } },
          ballotBox(voted && animate),
          h('p', { class: 'aw-big', text: voted ? 'Your vote is sealed' : 'The jury is voting' }),
          pass ? h('p', { text: 'Pass the phone on.' }) : pickLine ? h('p', { text: pickLine }) : null,
        ),
        pass ? null : waiting,
      ],
      [pass ? null : endButton()],
    );
    patch = (p) => {
      progress.replaceChildren(jury(p));
      const missing = ctx.players.filter((x) => !p.gone[x.seat] && !p.voted[x.seat]);
      waiting.replaceChildren(
        ...(missing.length ? [h('span', { text: 'Still voting:' }), ...missing.map((x) => h('span', { class: 'aw-tag' }, avatar(x.name, x.seat, 'sm'), h('b', { text: x.name })))] : []),
      );
    };
  }

  // ---- reveal ---------------------------------------------------------------------------------

  function buildAllIn(pub: MLPub): void {
    const seat = tableSeat(pub);
    const n = pub.voted.filter((v, i) => v && !pub.gone[i]).length;
    show(
      'vote sealed',
      [categoryCard(pub)],
      [h('div', { class: 'aw-sealed' }, ballotBox(true), h('p', { class: 'aw-big', text: `All ${n} votes are in` }), h('p', { text: 'Put the phone where everyone can see it.' }))],
      [bigButton('Open the ballots', () => seat !== null && ctx.act({ t: 'open' }, seat), { variant: 'primary' })],
    );
    sounds.drop();
    patch = () => {};
  }

  function tallyRow(seat: Seat, votes: number, fresh: boolean): HTMLElement {
    return h(
      'li',
      { class: `aw-row${nameSize(nameOf(seat))}` },
      avatar(nameOf(seat), seat, 'sm'),
      h(
        'span',
        { class: 'aw-row-text' },
        h('span', { class: 'aw-row-name', text: nameOf(seat) }),
        h('span', { class: 'aw-pips', attrs: { 'aria-hidden': 'true' } }, ...Array.from({ length: votes }, (_, i) => h('i', { class: `on${fresh && i === votes - 1 ? ' new' : ''}` }))),
      ),
      h('b', { class: 'aw-row-count', text: String(votes) }),
    );
  }

  function buildCounting(pub: MLPub, r: RevealSummary): void {
    const ballots = readingOrder(r);
    const n = ballots.length;
    const step = ballotMs(n);
    // The last ballot stays in the envelope, so the count alone does not give the winner away.
    const read = Math.max(0, n - 1);
    const slot = h('div', { class: 'aw-slot' });
    const line = h('p', { class: 'aw-line', attrs: { role: 'status' } });
    const list = h('ol', { class: 'aw-list' });
    const seat = tableSeat(pub);
    show('reveal counting', [categoryCard(pub), slot, line], [list], [pass && seat !== null ? bigButton('Skip to the envelope', () => ctx.act({ t: 'open' }, seat), { variant: 'ghost' }) : null]);
    const counts = new Map<Seat, number>();
    let i = 0;
    const count = (ballot: Ballot) => {
      counts.set(ballot.target, (counts.get(ballot.target) ?? 0) + 1);
      list.replaceChildren(...[...counts].map(([s, votes]) => tallyRow(s, votes, s === ballot.target)));
    };
    const toEnvelope = () => {
      stopTimer();
      envelope.el.classList.remove('open', 'all');
      envelope.seal.textContent = '?';
      slot.replaceChildren(envelope.el);
      line.textContent = n === 0 ? 'Is there anything in here?' : n === 1 ? 'One vote, and it is in the envelope' : `${read} of ${n} read. The last vote is in the envelope`;
      sounds.drumroll((step + DRUMROLL_MS) / 1000);
    };
    const next = () => {
      const ballot = ballots[i];
      if (i >= read || !ballot) return toEnvelope();
      i++;
      count(ballot);
      slot.replaceChildren(h('div', { class: `aw-ballot${nameSize(nameOf(ballot.target))}` }, h('small', { text: `${nameOf(ballot.voter)} votes for` }), h('b', { text: nameOf(ballot.target) })));
      line.textContent = `Vote ${i} of ${n}`;
      sounds.ballot(i / n);
    };
    if (calm()) {
      ballots.slice(0, read).forEach(count);
      toEnvelope();
    } else {
      next();
      if (n > 1) timer = setInterval(next, step);
    }
    patch = () => {};
  }

  function drinkLine(r: RevealSummary): string {
    const cast = r.counts.reduce((x, y) => x + y, 0);
    const top = r.topSeats[0];
    if (top === undefined) return 'Nobody voted, so nobody drinks';
    const base = r.drinkers.find((d) => d.seat === top)?.base ?? null;
    const drink = base ? drinkText(base) : '';
    if (r.unanimous) return `Everyone agrees: ${drink}`;
    const votes = r.counts[top] ?? 0;
    return r.topSeats.length > 1 ? `${plural(votes, 'vote')} each: ${drink} each` : `${votes} of ${plural(cast, 'vote')}: ${drink}`;
  }

  function buildOpened(pub: MLPub, r: RevealSummary, animate: boolean): void {
    const top = r.topSeats;
    const slot = h('div', { class: 'aw-slot' }, envelope.el);
    const list = h('ol', { class: 'aw-list' });
    const you = h('p', { class: 'aw-you', attrs: { role: 'status' } });
    const seat = tableSeat(pub);
    const lastOne = pub.rounds !== 'endless' && pub.round >= pub.rounds;
    const next = bigButton(
      lastOne ? 'See the programme' : 'Next award',
      () => {
        if (seat === null) return;
        sounds.cheers();
        ctx.act({ t: 'next' }, seat);
      },
      { variant: 'primary' },
    );
    envelope.line.textContent = `${pub.hotTake ? 'LEAST' : 'Most'} likely to ${stem(pub.promptId)}`;
    // Names stay in one piece; a tie breaks between them.
    const names = top.length === 0 ? ['No votes'] : top.length > 4 ? [`${top.length}-way tie`] : top.map((s, i) => nameOf(s) + (i === top.length - 1 ? '' : i === top.length - 2 ? ' &' : ','));
    envelope.name.replaceChildren(...names.flatMap((t, i) => [i ? ' ' : null, h('span', { text: t })]).filter((x): x is string | HTMLElement => x !== null));
    envelope.seal.textContent = String(r.counts[top[0] ?? 0] ?? 0);
    envelope.el.classList.toggle('all', r.unanimous);
    show(
      'reveal opened',
      [slot, h('p', { class: 'aw-line strong', text: drinkLine(r) })],
      [list],
      [me !== null ? you : null, h('div', { class: 'aw-buttons' }, endButton(), next)],
    );
    fit.fit();
    if (animate) {
      if (!calm()) void envelope.el.offsetWidth; // start the opening from the closed envelope
      if (top.length === 0) sounds.silence();
      else if (r.unanimous) {
        sounds.ovation();
        burstConfetti(root, { colors: GOLDS, count: 60 });
      } else sounds.award();
    }
    envelope.el.classList.add('open');

    const order = r.counts.map((_, i) => i).filter((i) => (r.counts[i] ?? 0) > 0).sort((x, y) => (r.counts[y] ?? 0) - (r.counts[x] ?? 0) || x - y);
    const row = (p: MLPub, s: Seat): HTMLElement => {
      const d: DrinkerBreakdown | undefined = p.gone[s] ? undefined : r.drinkers.find((x) => x.seat === s);
      const wet = !!p.water[s];
      const from = r.voters[s] ?? [];
      const voters = from.length > 2 && r.unanimous ? ['everyone'] : from.map((v) => (v === s ? 'themselves' : nameOf(v)));
      const can = !!d && ctx.localSeats.includes(s);
      const water = can
        ? h('button', {
            class: `aw-water${wet ? ' on' : ''}`,
            text: '💧',
            attrs: { type: 'button', 'data-k': String(s), 'aria-pressed': String(wet), 'aria-label': `${nameOf(s)}: water instead`, title: 'Water instead' },
            on: { click: () => ctx.act({ t: 'water', on: !wet }, s) },
          })
        : null;
      return h(
        'li',
        { class: `aw-row full${top.includes(s) ? ' top' : ''}` },
        avatar(nameOf(s), s, 'sm'),
        h(
          'span',
          { class: 'aw-row-text' },
          h('span', { class: 'aw-row-name', text: nameOf(s) }),
          h('small', { text: `${plural(r.counts[s] ?? 0, 'vote')} from ${joinNames(voters)}${d?.tax ? ` (+${drinkText(d.tax)})` : ''}` }),
        ),
        d ? h('span', { class: `aw-drink${wet ? ' wet' : ''}`, text: wet ? 'Water' : cap(drinksText(d.base, d.tax)) }) : null,
        water,
      );
    };
    patch = (p) => {
      next.disabled = p.stage !== 'ready' || seat === null;
      const focus = document.activeElement?.getAttribute('data-k');
      list.replaceChildren(...order.map((s) => row(p, s)));
      if (focus) list.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus();
      if (me !== null) {
        const mine = r.drinkers.find((d) => d.seat === me);
        you.textContent = !mine ? 'You are safe this time' : p.water[me] ? 'You drink water' : `You drink ${drinksText(mine.base, mine.tax)}`;
        you.classList.toggle('drink', !!mine);
      }
    };
  }

  function buildOver(pub: MLPub): void {
    const top = stars(pub);
    show(
      'over',
      [
        h('p', { class: 'aw-line', text: top.length ? (top.length > 1 ? 'Stars of the night' : 'Star of the night') : 'The show is over' }),
        h('p', { class: 'aw-big', text: top.length > 2 ? `${top.length} players tied` : top.length ? joinNames(top.map(nameOf)) : 'No awards tonight' }),
      ],
      [renderResults({ pub, players: ctx.players, localSeats: ctx.localSeats })],
      [],
    );
    patch = () => {};
  }

  // ---- update ---------------------------------------------------------------------------------

  function render(view: MLView, viewer: Seat | null): void {
    const { pub, priv } = view;
    const picking = pub.phase === 'vote' && viewer !== null && !pub.voted[viewer] && !pub.gone[viewer];
    const step =
      pub.phase === 'over'
        ? 'over'
        : pub.phase === 'reveal'
          ? pub.stage === 'ready'
            ? 'opened'
            : pub.stage!
          : `${picking ? 'pick' : 'wait'}:${viewer}:${pub.recast}:${pub.timer}:${picking ? pub.gone.map(Number).join('') : ''}`;
    const k = `${pub.round}:${step}`;
    if (k !== key) {
      const before = key;
      key = k;
      stopTimer();
      if (pub.phase === 'over') buildOver(pub);
      else if (picking) buildPick(pub, priv, viewer);
      else if (pub.phase === 'vote') buildSealed(pub, priv, viewer, before.startsWith(`${pub.round}:pick`));
      else if (pub.stage === 'sealed' || !pub.reveal) buildAllIn(pub);
      else if (pub.stage === 'counting') buildCounting(pub, pub.reveal);
      else buildOpened(pub, pub.reveal, before === `${pub.round}:counting`);
    }
    // On one phone a voter's screen is private: only the shared screens have the level control.
    const alone = pass && pub.phase === 'vote';
    level.el.hidden = alone || pub.phase === 'over';
    level.set(pub.level, pub.maxLevel, tableSeat(pub) !== null);
    who.hidden = !alone;
    who.textContent = alone && viewer !== null ? `${nameOf(viewer)}, your secret vote` : '';
    head.hidden = pub.phase === 'over' || pub.stage === 'counting';
    countdown.sync(pub.timer, pub.limitMs);
    patch(pub, priv);
  }

  return {
    update(view, viewer) {
      last = { view, viewer };
      render(view, viewer);
    },
    destroy() {
      stopTimer();
      fit.destroy();
      countdown.destroy();
      root.remove();
    },
  };
}
