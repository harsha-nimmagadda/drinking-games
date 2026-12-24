/** The finished wall: one poster per player with their boldest card, plus a sticker for the ones who earned it. */
import type { PlayerInfo, ResultsCtx, Seat } from '../types';
import type { NightRules } from '../../drink';
import { avatar } from '../../party/kit';
import { h } from '../../ui/dom';
import { honours, parseSettings, type DoDPub } from './engine';
import { cardText, HEADS } from './poster';

function sticker(seat: Seat, hon: ReturnType<typeof honours>): string | null {
  if (hon.headliners.length <= 3 && hon.headliners.includes(seat)) return 'Headliner';
  if (hon.shredders.length <= 2 && hon.shredders.includes(seat)) return 'Paper shredder';
  if (hon.clean.includes(seat)) return 'Never tore one';
  return null;
}

export function resultsWall(pub: DoDPub, players: readonly PlayerInfo[], rules?: NightRules): HTMLElement {
  const hon = honours(pub);
  const order = players
    .map((p) => p.seat)
    .sort((a, b) => Number(pub.gone[a]) - Number(pub.gone[b]) || pub.completed[b]! - pub.completed[a]! || pub.refused[a]! - pub.refused[b]! || a - b);
  return h(
    'ol',
    { class: 'dod-results' },
    ...order.map((seat) => {
      const best = pub.best[seat] ?? null;
      const tag = sticker(seat, hon);
      const quote = h('p', { class: 'dod-r-text' });
      if (best) quote.append(...cardText(best, players, [], rules));
      else quote.textContent = 'Nothing pasted up.';
      const sips = pub.drinks[seat] ?? 0;
      return h(
        'li',
        { class: `dod-r k-${best?.kind ?? 'blank'}` },
        h('div', { class: 'dod-r-head' }, avatar(players[seat]!.name, seat, 'sm'), h('b', { text: players[seat]!.name })),
        tag ? h('span', { class: 'dod-r-tag', text: tag }) : null,
        h('span', { class: 'dod-r-kind', text: best ? `Boldest ${HEADS[best.kind].toLowerCase()}` : 'Blank poster' }),
        quote,
        h('div', { class: 'dod-r-foot' }, h('span', { text: `${pub.completed[seat]} done` }), h('span', { text: `${pub.refused[seat]} torn` }), h('span', { text: sips === 1 ? '1 sip' : `${sips} sips` })),
      );
    }),
  );
}

export const renderResults = (ctx: ResultsCtx<DoDPub>): HTMLElement => resultsWall(ctx.pub, ctx.players, parseSettings(ctx.settings).night);
