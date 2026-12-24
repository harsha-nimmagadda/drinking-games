/**
 * Auto-discovers every game folder. `meta.ts` (name, rules, icon) is bundled with the shell; the game itself
 * (`index.ts`: engine, UI, theme, content) is its own chunk, loaded when the game is first opened.
 */
import type { GameDef, GameMeta } from './types';

const metas = import.meta.glob<{ default: GameMeta }>('./*/meta.ts', { eager: true });
const loaders = import.meta.glob<{ default: GameDef }>('./*/index.ts');

export const GAMES: GameMeta[] = Object.values(metas)
  .map((m) => m.default)
  .filter((g): g is GameMeta => !!g && typeof g.id === 'string')
  .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

const loaded = new Map<string, GameDef>();
const loading = new Map<string, Promise<GameDef>>();

export function getMeta(id: string): GameMeta | undefined {
  return GAMES.find((g) => g.id === id);
}

/** The full game if it has been loaded already. */
export function getGame(id: string): GameDef | undefined {
  return loaded.get(id);
}

/** Load a game's chunk (cached). Rejects if it is unknown or the download failed; a later call tries again. */
export function loadGame(id: string): Promise<GameDef> {
  const have = loaded.get(id);
  if (have) return Promise.resolve(have);
  const busy = loading.get(id);
  if (busy) return busy;
  const load = loaders[`./${id}/index.ts`];
  if (!load || !getMeta(id)) return Promise.reject(new Error(`Unknown game: ${id}`));
  const p = load()
    .then((m) => {
      loaded.set(id, m.default);
      return m.default;
    })
    .finally(() => loading.delete(id));
  loading.set(id, p);
  return p;
}
