/** The carved board: house rules, who holds which token, who drinks with whom, and what every card does tonight. */
import { rankName } from '../../drink';
import { avatar } from '../../party/kit';
import { h } from '../../ui/dom';
import type { PlayerInfo, Seat } from '../types';
import { token } from './art';
import { mateGroup, type CustomRule, type RorPub, type RorSettings } from './engine';
import { rulePool } from './rules';
import { joinNames, KIND_HINT } from './text';

/** Every chain of mates once. */
export function chains(mates: RorPub['mates']): Seat[][] {
  const seen = new Set<Seat>();
  const out: Seat[][] = [];
  for (const [a] of mates) {
    if (seen.has(a)) continue;
    const group = mateGroup(mates, a).sort((x, y) => x - y);
    group.forEach((s) => seen.add(s));
    out.push(group);
  }
  return out;
}

export function carvedRules(custom: readonly CustomRule[], nameOf: (s: Seat) => string, none: string): HTMLElement {
  return h(
    'div',
    { class: 'rr-carved' },
    custom.length
      ? h('ol', null, ...custom.map((c) => h('li', null, h('b', { text: c.text }), h('small', { text: nameOf(c.by) }))))
      : h('p', { text: none }),
  );
}

export function boardBody(pub: RorPub, players: readonly PlayerInfo[], settings: RorSettings): HTMLElement {
  const nameOf = (s: Seat): string => players[s]?.name ?? `Player ${s + 1}`;
  const live = players.filter((p) => !pub.gone[p.seat]).length;
  const role = (kind: 'thumb' | 'quiz', title: string, seat: Seat | undefined, none: string) =>
    h('li', null, token(kind, title), h('span', null, h('b', { text: title }), h('small', { text: seat === undefined ? none : nameOf(seat) })));
  const groups = chains(pub.mates);
  return h(
    'div',
    { class: 'rr-board' },
    carvedRules(pub.custom, nameOf, 'Nothing carved yet. Every Jack adds a house rule.'),
    h('h3', { text: 'Tokens' }),
    h(
      'ul',
      { class: 'rr-roles' },
      role('thumb', 'Thumb Boss', pub.thumb?.seat, 'nobody yet, needs a 5'),
      role('quiz', 'Quiz Master', pub.quiz?.seat, 'nobody yet, needs a 10'),
      ...groups.map((g) => {
        const swap = pub.swap;
        return h('li', null, token('mate', 'Mates'), h('span', null, h('b', { text: 'Drink together' }), h('small', { text: joinNames(g.map(nameOf)) + (swap && g.includes(swap[0]) ? `. ${joinNames(swap.map(nameOf))} only until the next 8` : '') })));
      }),
      groups.length ? null : h('li', null, token('mate', 'Mates'), h('span', null, h('b', { text: 'Mates' }), h('small', { text: 'nobody yet, needs an 8' }))),
    ),
    h('h3', { text: 'What the cards do' }),
    h(
      'ul',
      { class: 'rr-index' },
      ...Array.from({ length: 13 }, (_, i) => i + 1).map((rank) =>
        h('li', null, h('b', { class: 'rr-index-rank', text: rankName(rank) }), h('span', null, ...rulePool(settings.preset, rank, settings.night, live).map((d) => h('span', null, h('b', { text: d.name }), `: ${KIND_HINT[d.kind]}`)))),
      ),
    ),
    h('h3', { text: 'Drinks so far' }),
    h('ul', { class: 'rr-sips' }, ...players.map((p) => h('li', { class: pub.gone[p.seat] ? 'gone' : '' }, avatar(p.name, p.seat, 'sm'), h('span', { text: p.name + (pub.gone[p.seat] ? ' (left)' : '') }), h('b', { text: String(pub.drinks[p.seat] ?? 0) })))),
  );
}
