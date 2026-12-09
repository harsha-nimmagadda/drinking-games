import { bool, clampInt, cleanText, isObj, pick } from '../games/util';
import { readStore, writeStore } from '../ui/storage';

export type Level = 1 | 2 | 3 | 4;
export type Pace = 'light' | 'normal' | 'heavy';
export type Tag =
  | 'sexual'
  | 'kissing'
  | 'touching'
  | 'stripping'
  | 'gross'
  | 'outside'
  | 'phone'
  | 'messy'
  | 'physical'
  | 'call';

export interface NightRules {
  /** Max level for the night; games may ramp up to it. */
  level: Level;
  pace: Pace;
  /** False: shots / finish-your-drink become sips. */
  shots: boolean;
  /** Prompts with any of these tags never appear. */
  nope: Tag[];
  /** Occasional water-break cards in games that draw cards. */
  water: boolean;
}

export interface Night extends NightRules {
  /** 0..16 names, the default pass & play seating order around the table. */
  crew: string[];
}

export interface LevelMeta {
  level: Level;
  label: string;
  color: string;
  emoji: string;
  desc: string;
}

export const LEVELS: Record<Level, LevelMeta> = {
  1: { level: 1, label: 'Chill', color: '#4fd1c5', emoji: '🍻', desc: 'Easy social fun' },
  2: { level: 2, label: 'Rowdy', color: '#ffb627', emoji: '😜', desc: 'Embarrassing, crude, roasting' },
  3: { level: 3, label: 'Wasted', color: '#ff5a36', emoji: '🥃', desc: 'Heavy drinking, shots, messy challenges' },
  4: { level: 4, label: 'Dirty', color: '#ff2e93', emoji: '🔥', desc: 'Sexual questions, kissing, stripping' },
};

export const LEVEL_LIST: readonly Level[] = [1, 2, 3, 4];

export interface TagMeta {
  id: Tag;
  label: string;
  emoji: string;
  desc: string;
}

export const TAGS: readonly TagMeta[] = [
  { id: 'sexual', label: 'Sexual', emoji: '🔞', desc: 'Explicit sexual questions or dares' },
  { id: 'kissing', label: 'Kissing', emoji: '💋', desc: 'Dares that involve kissing someone' },
  { id: 'touching', label: 'Touching', emoji: '🫶', desc: 'Hands-on dares like massages or lap dances' },
  { id: 'stripping', label: 'Stripping', emoji: '👕', desc: 'Taking off an item of clothing' },
  { id: 'gross', label: 'Gross', emoji: '🤢', desc: 'Gross-out dares or weird drink mixes' },
  { id: 'outside', label: 'Outside', emoji: '🚪', desc: 'Going outside or talking to strangers' },
  { id: 'phone', label: 'Phone', emoji: '📱', desc: 'Showing texts, photos, or search history' },
  { id: 'messy', label: 'Messy', emoji: '💦', desc: 'Dares that could spill or get messy' },
  { id: 'physical', label: 'Physical', emoji: '🤸', desc: 'Standing up, balancing, or active stunts' },
  { id: 'call', label: 'Call / text', emoji: '📞', desc: 'Calling or texting someone not here' },
];

export interface PaceMeta {
  pace: Pace;
  label: string;
  mult: number;
  desc: string;
}

export const PACES: Record<Pace, PaceMeta> = {
  light: { pace: 'light', label: 'Light', mult: 0.5, desc: 'Half sips (min 1)' },
  normal: { pace: 'normal', label: 'Normal', mult: 1, desc: 'Standard sips' },
  heavy: { pace: 'heavy', label: 'Heavy', mult: 2, desc: 'Double sips' },
};

export const PACE_LIST: readonly Pace[] = ['light', 'normal', 'heavy'];

const TAG_SET = new Set<string>(TAGS.map((t) => t.id));

export const DEFAULT_RULES: NightRules = {
  level: 2,
  pace: 'normal',
  shots: true,
  nope: [],
  water: true,
};

export const DEFAULT_NIGHT: Night = {
  ...DEFAULT_RULES,
  crew: [],
};

const STORAGE_KEY = 'bu.night.v1';

function dedupeTags(x: unknown): Tag[] {
  if (!Array.isArray(x)) return [];
  const seen = new Set<Tag>();
  const out: Tag[] = [];
  for (const item of x) {
    if (typeof item === 'string' && TAG_SET.has(item) && !seen.has(item as Tag)) {
      seen.add(item as Tag);
      out.push(item as Tag);
    }
  }
  return out;
}

function parseCrew(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of x) {
    const cleaned = cleanText(item, 16);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 16) break;
  }
  return out;
}

/** Validate and clamp untrusted night rules. Never throws. */
export function parseRules(x: unknown): NightRules {
  const o = isObj(x) ? x : {};
  return {
    level: clampInt(o.level, 1, 4, DEFAULT_RULES.level) as Level,
    pace: pick(o.pace, PACE_LIST, DEFAULT_RULES.pace),
    shots: bool(o.shots, DEFAULT_RULES.shots),
    nope: dedupeTags(o.nope),
    water: bool(o.water, DEFAULT_RULES.water),
  };
}

/** Validate and clamp untrusted night setup (rules + crew). Never throws. */
export function parseNight(x: unknown): Night {
  const o = isObj(x) ? x : {};
  return {
    ...parseRules(o),
    crew: parseCrew(o.crew),
  };
}

export function loadNight(): Night {
  try {
    const raw = readStore(STORAGE_KEY);
    if (!raw) return parseNight(DEFAULT_NIGHT);
    return parseNight(JSON.parse(raw));
  } catch {
    return parseNight(DEFAULT_NIGHT);
  }
}

export function saveNight(night: Night): void {
  writeStore(STORAGE_KEY, JSON.stringify(parseNight(night)));
}

/** Short one-line summary of the rules for lobbies and home screen. */
export function nightSummary(rules: NightRules): string {
  const r = parseRules(rules);
  const parts = [
    LEVELS[r.level].label,
    `${r.pace} pace`,
    r.shots ? 'shots on' : 'no shots',
  ];
  if (r.nope.length > 0) parts.push(`${r.nope.length} nope`);
  return parts.join(' · ');
}
