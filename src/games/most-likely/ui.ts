import { drinkChip, DrinkCard, type Drink } from '../../drink';
import {
  avatar,
  bigButton,
  burstConfetti,
  injectStyle,
  note,
  PartyScreen,
  playerOptions,
  promptCard,
  scoreboard,
  VoteGrid,
} from '../../party/kit';
import { seatColor } from '../../party/colors';
import { h } from '../../ui/dom';
import type { GameUI, PlayerInfo, Seat, UICtx } from '../types';
import { computeAwards, type MLAction, type MLPriv, type MLPub, type MLSettings, type MLView } from './engine';
import { PROMPT_BY_ID } from './prompts';

const CSS = `
.ml .ml-voter-banner {
  display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap;
  padding: 10px 14px; border-radius: 18px; background: var(--panel); border: 1px solid var(--border-soft);
}
.ml .ml-voter-banner .avatar { --av: var(--ink); }
.ml .ml-voter-text { font-family: var(--font-display); font-size: 1.1rem; font-weight: 900; color: var(--text); }
.ml .ml-voter-sub { font-size: .85rem; color: var(--dim); font-weight: 700; }
.ml .ml-hot .dk-card {
  border-color: #ff5a36;
  box-shadow: 0 7px 0 rgba(4, 2, 10, .6), 0 0 42px -10px rgba(255, 90, 54, .7);
}
.ml .ml-hot .dk-card-label { color: #ff8c69; }
.ml .ml-progress {
  display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap;
  padding: 8px 12px; border-radius: 14px; background: rgba(255, 255, 255, .04);
  font-size: .88rem; font-weight: 700; color: var(--dim);
}
.ml .ml-progress-avatars { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.ml .ml-unanimous {
  text-align: center; padding: 12px 16px; border-radius: 20px;
  background: linear-gradient(135deg, rgba(255, 46, 147, .24), rgba(255, 182, 39, .24));
  border: 2px solid var(--accent);
  font-family: var(--font-display); font-size: 1.35rem; font-weight: 900; color: var(--accent);
  letter-spacing: .04em;
}
.ml .ml-drinkers { display: flex; flex-direction: column; gap: 8px; width: 100%; }
.ml .ml-drinker-info { flex: 1; min-width: 7ch; display: flex; flex-direction: column; gap: 2px; }
.ml .ml-drinker-reason { font-size: .8rem; color: var(--dim); font-weight: 700; }
.ml .ml-drinker-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.ml .ml-awards { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; width: 100%; }
.ml .ml-award-card {
  display: flex; flex-direction: column; gap: 8px; padding: 14px; border-radius: 20px;
  background: var(--panel); border: 2px solid var(--border-soft);
}
.ml .ml-award-card.top { border-color: var(--accent); background: rgba(255, 182, 39, .12); }
.ml .ml-award-card.mystery { border-color: #4fd1c5; background: rgba(79, 209, 197, .1); }
.ml .ml-award-title { font-size: .82rem; font-weight: 900; text-transform: uppercase; letter-spacing: .08em; color: var(--dim); }
.ml .ml-award-card.top .ml-award-title { color: var(--accent); }
.ml .ml-award-card.mystery .ml-award-title { color: #4fd1c5; }
.ml .ml-award-winners { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ml .ml-award-name { font-family: var(--font-display); font-size: 1.15rem; font-weight: 900; }
.ml .ml-award-stat { font-size: .85rem; color: var(--dim); font-weight: 700; }
`;

interface VoteStep {
  target: Seat;
  voter: Seat;
}

function buildRevealSteps(counts: readonly number[], voters: readonly Seat[][]): VoteStep[] {
  const steps: VoteStep[] = [];
  for (let target = 0; target < voters.length; target++) {
    for (const voter of voters[target] ?? []) {
      steps.push({ target, voter });
    }
  }
  steps.sort((a, b) => (counts[a.target] ?? 0) - (counts[b.target] ?? 0) || a.target - b.target || a.voter - b.voter);
  return steps;
}

export function createUI(ctx: UICtx<MLAction, MLSettings>): GameUI<MLPub, MLPriv> {
  injectStyle('most-likely', CSS);
  const scr = new PartyScreen(ctx.mount, { className: 'ml' });
  scr.countdown.onLow = () => ctx.sound('tick');

  const cardView = new DrinkCard();
  const cardWrap = h('div', { class: 'ml-card-wrap' }, cardView.el);

  const nameOf = (s: Seat): string => ctx.players[s]?.name ?? `Player ${s + 1}`;
  const anyLocalSeat = (): Seat => ctx.localSeats[0] ?? 0;

  let draftVote: Seat | null = null;
  let lastVoteKey = '';
  let lastRevealKey = '';
  let revealSteps: VoteStep[] = [];
  let revealShown = 0;
  let revealTimer: ReturnType<typeof setInterval> | null = null;
  let waterSeats = new Set<Seat>();
  let lastView: { view: MLView; viewer: Seat | null; canAct: boolean } | null = null;

  const voteGrid = new VoteGrid(ctx.players, {
    max: 1,
    columns: 2,
    onPick: (ids) => {
      draftVote = ids[0] ?? null;
      if (lastView) render(lastView.view, lastView.viewer, lastView.canAct);
    },
  });

  function stopRevealTimer(): void {
    if (revealTimer) clearInterval(revealTimer);
    revealTimer = null;
  }

  function finishRevealNow(unanimous: boolean): void {
    stopRevealTimer();
    revealShown = revealSteps.length;
    ctx.sound(unanimous ? 'win' : 'chips');
    if (unanimous) burstConfetti(scr.el);
    if (lastView) render(lastView.view, lastView.viewer, lastView.canAct);
  }

  function formatPrompt(pub: MLPub): { label: string; text: string; sub?: string } {
    const raw = pub.promptId ? PROMPT_BY_ID.get(pub.promptId) : undefined;
    const stem = raw?.text ?? 'bring the best vibes tonight?';
    if (pub.hotTake) {
      return {
        label: '🔥 Hot take · Least likely',
        text: `Who's the LEAST likely to ${stem}`,
        sub: 'Plot twist! Vote for who is LEAST likely — most votes still drinks.',
      };
    }
    return {
      label: 'Most Likely To',
      text: `Who's most likely to ${stem}`,
      sub: pub.phase === 'vote' ? 'Vote secretly · Self-vote adds +1 sip tax' : undefined,
    };
  }

  function renderDrinkChips(base: Drink | null, tax: Drink | null, isWater: boolean): HTMLElement {
    if (isWater) {
      return h('div', { class: 'ml-drinker-chips' }, drinkChip({ k: 'water' }));
    }
    if (base && tax && base.k === 'sip' && tax.k === 'sip') {
      return h('div', { class: 'ml-drinker-chips' }, drinkChip({ k: 'sip', n: base.n + tax.n }));
    }
    return h(
      'div',
      { class: 'ml-drinker-chips' },
      base ? drinkChip(base) : null,
      tax ? drinkChip(tax) : null,
    );
  }

  function renderVotePhase(pub: MLPub, priv: MLPriv | null, viewer: Seat | null, canAct: boolean): void {
    stopRevealTimer();
    lastRevealKey = '';
    waterSeats.clear();

    const voteKey = `${pub.round}:${viewer ?? 'shared'}`;
    if (voteKey !== lastVoteKey) {
      lastVoteKey = voteKey;
      draftVote = null;
      ctx.sound('deal');
    }

    const roundText = pub.rounds === 'endless' ? `Round ${pub.round}` : `Round ${pub.round} of ${pub.rounds}`;
    scr.setHeader(roundText, pub.hotTake ? 'Hot take!' : 'Vote');
    scr.countdown.sync(pub.timer, pub.limitMs);

    const formatted = formatPrompt(pub);
    cardWrap.classList.toggle('ml-hot', pub.hotTake);
    cardView.set({
      id: `v:${pub.round}:${pub.promptId ?? 'none'}`,
      level: pub.promptLevel,
      label: formatted.label,
      text: formatted.text,
      sub: formatted.sub,
    });
    scr.setPrompt(cardWrap);

    const livePlayers: PlayerInfo[] = ctx.players.filter((p) => !pub.gone[p.seat]);
    const options = playerOptions(livePlayers, () => true, (p) =>
      viewer !== null && p.seat === viewer ? 'You (+1 sip tax)' : undefined,
    );

    const actingSeat = viewer;
    const hasVoted = actingSeat !== null && !!pub.voted[actingSeat];
    const canVote = canAct && actingSeat !== null && !hasVoted && !pub.gone[actingSeat];

    const selected = hasVoted
      ? priv
        ? [priv.vote]
        : []
      : draftVote !== null && !pub.gone[draftVote]
        ? [draftVote]
        : [];

    voteGrid.update({
      options,
      selected,
      disabled: !canVote,
    });

    const bodyNodes: HTMLElement[] = [];

    if (ctx.mode === 'pass' && actingSeat !== null) {
      const voterBanner = h(
        'div',
        { class: 'ml-voter-banner' },
        avatar(nameOf(actingSeat), actingSeat, 'sm'),
        h('span', { class: 'ml-voter-text', text: `${nameOf(actingSeat)}'s vote` }),
        h('span', { class: 'ml-voter-sub', text: 'Keep it secret!' }),
      );
      voterBanner.style.setProperty('--ink', seatColor(actingSeat));
      bodyNodes.push(voterBanner);
    }

    bodyNodes.push(voteGrid.el);

    const votedSeats = livePlayers.filter((p) => pub.voted[p.seat]);
    if (ctx.mode === 'online') {
      const progress = h(
        'div',
        { class: 'ml-progress' },
        h('span', { text: `${votedSeats.length} / ${livePlayers.length} voted` }),
        votedSeats.length > 0
          ? h(
              'div',
              { class: 'ml-progress-avatars' },
              ...votedSeats.map((p) => avatar(p.name, p.seat, 'sm')),
            )
          : null,
      );
      bodyNodes.push(progress);
    }

    scr.setBody(...bodyNodes);

    const endBtn =
      pub.rounds === 'endless' && ctx.localSeats.length > 0
        ? bigButton('End game', () => ctx.act({ t: 'end' }, anyLocalSeat()), { variant: 'ghost' })
        : null;

    if (canVote && actingSeat !== null) {
      const isSelf = draftVote === actingSeat;
      const btnText = draftVote === null
        ? 'Pick a player to vote'
        : isSelf
          ? `Vote for yourself (+1 sip tax)`
          : `Lock in vote for ${nameOf(draftVote)}`;
      const lockBtn = bigButton(
        btnText,
        () => {
          if (draftVote === null) return;
          const target = draftVote;
          draftVote = null;
          ctx.sound('click');
          ctx.act({ t: 'vote', target }, actingSeat);
        },
        { variant: 'primary', disabled: draftVote === null },
      );
      scr.setFooter(lockBtn, endBtn);
    } else if (hasVoted) {
      const waitingFor = livePlayers.filter((p) => !pub.voted[p.seat]).map((p) => p.name);
      const waitMsg = waitingFor.length > 0 ? `Vote locked! Waiting for ${waitingFor.join(', ')}…` : 'All votes in!';
      scr.setFooter(note(waitMsg, { pulse: true }), endBtn);
    } else {
      scr.setFooter(note('Waiting for votes…', { pulse: true }), endBtn);
    }
  }

  function renderRevealPhase(pub: MLPub): void {
    lastVoteKey = '';
    draftVote = null;
    const rev = pub.reveal;
    const roundText = pub.rounds === 'endless' ? `Round ${pub.round}` : `Round ${pub.round} of ${pub.rounds}`;
    scr.setHeader(roundText, 'Reveal');
    scr.countdown.sync(null, 0);

    const formatted = formatPrompt(pub);
    cardWrap.classList.toggle('ml-hot', pub.hotTake);
    cardView.set({
      id: `r:${pub.round}:${pub.promptId ?? 'none'}`,
      level: pub.promptLevel,
      label: formatted.label,
      text: formatted.text,
      sub: pub.hotTake ? 'Hot take round — most votes still drinks!' : undefined,
    });
    scr.setPrompt(cardWrap);

    if (!rev) {
      scr.setBody(note('Tallying votes…', { pulse: true }));
      scr.setFooter();
      return;
    }

    const revealKey = `rev:${pub.round}`;
    if (revealKey !== lastRevealKey) {
      lastRevealKey = revealKey;
      waterSeats.clear();
      revealSteps = buildRevealSteps(rev.counts, rev.voters);
      revealShown = 0;
      stopRevealTimer();
      if (revealSteps.length > 0) {
        const stepMs = Math.max(220, Math.min(480, Math.floor(2600 / revealSteps.length)));
        revealTimer = setInterval(() => {
          revealShown++;
          if (revealShown >= revealSteps.length) {
            finishRevealNow(rev.unanimous);
          } else {
            ctx.sound('flip');
            if (lastView) render(lastView.view, lastView.viewer, lastView.canAct);
          }
        }, stepMs);
      } else if (rev.unanimous) {
        ctx.sound('win');
        burstConfetti(scr.el);
      }
    }

    const doneRevealing = revealShown >= revealSteps.length;
    const partialReveal: Record<number, Seat[]> = {};
    for (let i = 0; i < pub.n; i++) partialReveal[i] = [];
    for (let k = 0; k < Math.min(revealShown, revealSteps.length); k++) {
      const step = revealSteps[k]!;
      partialReveal[step.target]!.push(step.voter);
    }

    const shownPlayers = ctx.players.filter((p) => !pub.gone[p.seat] || (partialReveal[p.seat]?.length ?? 0) > 0);
    voteGrid.update({
      options: playerOptions(shownPlayers),
      selected: [],
      disabled: true,
      reveal: partialReveal,
      highlight: doneRevealing ? rev.topSeats : [],
    });

    const bodyNodes: HTMLElement[] = [voteGrid.el];

    if (!doneRevealing) {
      bodyNodes.unshift(note(`Revealing votes… (${revealShown} / ${revealSteps.length})`, { pulse: true }));
      scr.setBody(...bodyNodes);
      scr.setFooter(
        bigButton('Show all votes', () => finishRevealNow(rev.unanimous), { variant: 'ghost' }),
      );
      return;
    }

    if (rev.unanimous) {
      bodyNodes.push(
        h('div', {
          class: 'ml-unanimous',
          text: `🔥 UNANIMOUS! ${rev.topSeats.map(nameOf).join(' & ')}`,
        }),
      );
    }

    if (rev.drinkers.length === 0) {
      bodyNodes.push(note('No votes cast — everyone stays dry this round!'));
    } else {
      const canToggleWater = ctx.localSeats.length > 0;
      const rows = rev.drinkers.map((d) => {
        const isWater = waterSeats.has(d.seat);
        const votesGot = rev.counts[d.seat] ?? 0;
        const reasonParts: string[] = [];
        if (d.base) {
          reasonParts.push(rev.unanimous ? 'Unanimous!' : `${votesGot} ${votesGot === 1 ? 'vote' : 'votes'}`);
        }
        if (d.tax) {
          reasonParts.push('Self-aware tax (+1)');
        }
        const swapBtn = h('button', {
          class: `btn tiny dk-water-btn${isWater ? ' on' : ''}`,
          text: isWater ? '💧 Water' : '💧 water instead',
          attrs: { type: 'button', 'aria-pressed': String(isWater) },
          on: {
            click: () => {
              if (waterSeats.has(d.seat)) waterSeats.delete(d.seat);
              else waterSeats.add(d.seat);
              if (lastView) render(lastView.view, lastView.viewer, lastView.canAct);
            },
          },
        });
        swapBtn.disabled = !canToggleWater;
        const row = h(
          'div',
          { class: `dk-who-row${isWater ? ' water' : ''}` },
          avatar(nameOf(d.seat), d.seat, 'md'),
          h(
            'div',
            { class: 'ml-drinker-info' },
            h('span', { class: 'dk-who-name', text: nameOf(d.seat) }),
            h('span', { class: 'ml-drinker-reason', text: reasonParts.join(' · ') }),
          ),
          renderDrinkChips(d.base, d.tax, isWater),
          swapBtn,
        );
        row.style.setProperty('--ink', seatColor(d.seat));
        return row;
      });
      bodyNodes.push(h('div', { class: 'ml-drinkers' }, ...rows));
    }

    scr.setBody(...bodyNodes);

    const canAdvance = ctx.localSeats.some((s) => !pub.gone[s]);
    const isFinalRound = pub.rounds !== 'endless' && pub.round >= pub.rounds;
    const nextLabel = isFinalRound ? 'Cheers! See final awards 🍻' : 'Cheers! Next round 🍻';
    const nextSeat = ctx.localSeats.find((s) => !pub.gone[s]) ?? anyLocalSeat();
    const endBtn =
      pub.rounds === 'endless' && canAdvance
        ? bigButton('End game', () => ctx.act({ t: 'end' }, nextSeat), { variant: 'ghost' })
        : null;

    scr.setFooter(
      canAdvance
        ? bigButton(
            nextLabel,
            () => {
              ctx.sound('chips');
              ctx.act({ t: 'next', water: [...waterSeats].sort((a, b) => a - b) }, nextSeat);
            },
            { variant: 'primary' },
          )
        : note('Waiting to continue…', { pulse: true }),
      endBtn,
    );
  }

  function renderOverPhase(pub: MLPub): void {
    stopRevealTimer();
    scr.countdown.sync(null, 0);
    const awards = computeAwards(pub);

    const topNames = awards.mostLikely.map(nameOf);
    const mysteryNames = awards.mystery.map(nameOf);

    const summaryLine =
      awards.mostLikely.length > 0
        ? `Most likely to everything: ${topNames.join(' & ')}`
        : 'No votes cast this match!';

    scr.setHeader('Game over', 'Awards');
    scr.setPrompt(promptCard('Most Likely To', summaryLine, { sub: `${pub.round} rounds played`, tone: 'good' }));

    const awardCards: HTMLElement[] = [];
    if (awards.mostLikely.length > 0) {
      awardCards.push(
        h(
          'div',
          { class: 'ml-award-card top' },
          h('div', { class: 'ml-award-title', text: '🏆 Most likely to everything' }),
          h(
            'div',
            { class: 'ml-award-winners' },
            ...awards.mostLikely.map((s) => avatar(nameOf(s), s, 'md')),
            h('span', { class: 'ml-award-name', text: topNames.join(' & ') }),
          ),
          h('div', {
            class: 'ml-award-stat',
            text: `${awards.maxVotes} total ${awards.maxVotes === 1 ? 'vote' : 'votes'} received`,
          }),
        ),
      );
    }
    if (awards.mystery.length > 0) {
      awardCards.push(
        h(
          'div',
          { class: 'ml-award-card mystery' },
          h('div', { class: 'ml-award-title', text: '🕵️ Mystery' }),
          h(
            'div',
            { class: 'ml-award-winners' },
            ...awards.mystery.map((s) => avatar(nameOf(s), s, 'md')),
            h('span', { class: 'ml-award-name', text: mysteryNames.join(' & ') }),
          ),
          h('div', {
            class: 'ml-award-stat',
            text: `Fewest votes: ${awards.minVotes} ${awards.minVotes === 1 ? 'vote' : 'votes'}`,
          }),
        ),
      );
    }

    scr.setBody(
      awardCards.length > 0 ? h('div', { class: 'ml-awards' }, ...awardCards) : null,
      scoreboard(ctx.players, pub.scores, { me: ctx.localSeats.length === 1 ? ctx.localSeats[0] : null }),
    );
    scr.setFooter();
  }

  function render(view: MLView, viewer: Seat | null, canAct: boolean): void {
    const { pub, priv } = view;
    if (pub.phase === 'over') {
      renderOverPhase(pub);
      return;
    }
    if (pub.phase === 'vote') {
      renderVotePhase(pub, priv, viewer, canAct);
      return;
    }
    renderRevealPhase(pub);
  }

  return {
    update(view, viewer, canAct) {
      lastView = { view, viewer, canAct };
      render(view, viewer, canAct);
    },
    destroy() {
      stopRevealTimer();
      scr.destroy();
    },
  };
}
