/** The case file: titles, why anybody drank, and one record sheet per player. */
import { count, deedText, nameList, unsolvedLine } from './text';
import { h } from '../../ui/dom';
import type { ResultsCtx, Seat } from '../types';
import { suspect } from './art';
import { computeAwards, LOG_MAX, type NHPub } from './engine';

export function renderResults(rc: ResultsCtx<NHPub>): HTMLElement {
  const p = rc.pub;
  const nameOf = (s: Seat) => rc.players[s]?.name ?? p.names[s] ?? `Player ${s + 1}`;
  const me = rc.localSeats.length === 1 ? rc.localSeats[0] : null;
  const log = p.log ?? [];
  const awards = computeAwards(p);

  const times = (n: number) => (n === 1 ? 'once' : `${n} times`);
  const title = (label: string, a: { seats: Seat[]; count: number } | null, why: (n: number) => string) =>
    a && h('div', { class: 'nh-title' }, h('dt', { text: label }), h('dd', null, h('b', { text: nameList(a.seats, nameOf) }), h('span', { text: why(a.count) })));
  const each = (a: { seats: Seat[] } | null) => (a && a.seats.length > 1 ? ' each' : '');
  const titles = [
    title('Most wanted', awards.guiltiest, (n) => `guilty of ${n}${each(awards.guiltiest)}`),
    // Half the room at one confession each is no title.
    title('The Saint', awards.saint && awards.saint.seats.length > 3 ? null : awards.saint, (n) => (n === 0 ? 'clean record' : `only ${n}${each(awards.saint)}`)),
    title('Caught alone', awards.darkHorse, (n) => `${times(n)}${each(awards.darkHorse)}`),
  ].filter((t) => t !== null);

  const sheet = (seat: Seat): HTMLElement => {
    const guilty = p.guilty[seat] ?? 0;
    const covered = p.covered[seat] ?? 0;
    const mine = log.filter((e) => e.who.includes(seat));
    const notes = [
      count(p.drinks[seat] ?? 0, 'sip'),
      p.waters[seat] ? count(p.waters[seat]!, 'water') : '',
      covered ? `drank ${times(covered)} as the reader` : '',
      p.silences[seat] ? `no answer ${times(p.silences[seat]!)}` : '',
      p.gone[seat] ? 'left early' : '',
    ].filter(Boolean);
    return h(
      'li',
      { class: `nh-sheet${guilty ? ' guilty' : ''}` },
      suspect(seat, 'nh-mug'),
      h(
        'div',
        { class: 'nh-sheet-main' },
        h('div', { class: 'nh-sheet-name', text: nameOf(seat) + (seat === me ? ' (you)' : '') }),
        h('div', { class: 'nh-sheet-notes', text: notes.join(' · ') }),
      ),
      h('div', { class: 'nh-sheet-count' }, h('b', { text: guilty ? String(guilty) : 'Clean' }), guilty ? h('span', { text: 'guilty' }) : null),
      mine.length
        ? h('details', { class: 'nh-deeds' }, h('summary', { text: guilty > mine.length ? `Latest ${mine.length} charges` : guilty === 1 ? 'The charge' : `All ${guilty} charges` }), h('ul', null, ...mine.map((e) => h('li', { text: deedText(e) }))))
        : null,
    );
  };

  const order = p.guilty.map((_, i) => i).sort((a, b) => p.guilty[b]! - p.guilty[a]! || a - b);
  const unsolved = unsolvedLine(p);
  const root = h(
    'div',
    { class: 'nh-file' },
    titles.length ? h('dl', { class: 'nh-titles' }, ...titles) : null,
    unsolved ? h('p', { class: 'nh-unsolved', text: unsolved }) : null,
    h('ol', { class: 'nh-sheets' }, ...order.map(sheet)),
    p.roundsCompleted > LOG_MAX ? h('p', { class: 'nh-unsolved', text: `The sheets list charges from the last ${LOG_MAX} rounds.` }) : null,
  );
  for (const m of root.querySelectorAll<HTMLElement>('.nh-sheet')) m.dataset.face = m.classList.contains('guilty') ? 'caught' : 'free';
  return root;
}
