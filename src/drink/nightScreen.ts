import { cleanText } from '../games/util';
import { avatar } from '../party/avatar';
import { seatColor } from '../party/colors';
import { confirmDialog } from '../ui/dialog';
import { h } from '../ui/dom';
import { segmented, toggle } from '../ui/widgets';
import {
  LEVEL_LIST,
  LEVELS,
  loadNight,
  PACE_LIST,
  PACES,
  saveNight,
  TAGS,
  type Level,
  type Night,
  type Pace,
  type Tag,
} from './night';
import { leaderboard, resetTally } from './tally';

export interface NightScreenOpts {
  onDone: (night: Night) => void;
  focus?: 'setup' | 'tally';
}

/** The "Tonight" screen: crew order, rules, nope categories, and the live drink tally leaderboard. */
export function renderNightScreen(mount: HTMLElement, opts: NightScreenOpts): void {
  let night = loadNight();

  const persist = () => {
    saveNight(night);
  };

  // ---- Crew (0..16 names, seating order) ---------------------------------------------------
  const crewInput = h('input', {
    class: 'name-input',
    attrs: {
      type: 'text',
      maxlength: '16',
      placeholder: 'Add mate (max 16)',
      'aria-label': 'Add crew member name',
      enterkeyhint: 'done',
    },
  });
  const crewErr = h('p', { class: 'error', attrs: { hidden: '', role: 'alert' } });
  const crewList = h('div', { class: 'dk-crew-list' });
  const crewAddBtn = h('button', { class: 'btn small primary', text: '+ Add', attrs: { type: 'submit' } });

  const renderCrew = () => {
    crewAddBtn.disabled = night.crew.length >= 16;
    if (night.crew.length === 0) {
      crewList.replaceChildren(h('p', { class: 'dim dk-crew-empty', text: 'No crew saved yet — add people in seating order around the table.' }));
      return;
    }
    crewList.replaceChildren(
      ...night.crew.map((name, i) => {
        const up = h('button', {
          class: 'btn tiny',
          text: '↑',
          attrs: { type: 'button', 'aria-label': `Move ${name} up` },
          on: {
            click: () => {
              if (i <= 0) return;
              const next = night.crew.slice();
              [next[i - 1], next[i]] = [next[i]!, next[i - 1]!];
              night = { ...night, crew: next };
              persist();
              renderCrew();
            },
          },
        });
        up.disabled = i === 0;
        const down = h('button', {
          class: 'btn tiny',
          text: '↓',
          attrs: { type: 'button', 'aria-label': `Move ${name} down` },
          on: {
            click: () => {
              if (i >= night.crew.length - 1) return;
              const next = night.crew.slice();
              [next[i + 1], next[i]] = [next[i]!, next[i + 1]!];
              night = { ...night, crew: next };
              persist();
              renderCrew();
            },
          },
        });
        down.disabled = i === night.crew.length - 1;
        const del = h('button', {
          class: 'btn tiny danger',
          text: '✕',
          attrs: { type: 'button', 'aria-label': `Remove ${name}` },
          on: {
            click: () => {
              night = { ...night, crew: night.crew.filter((_, idx) => idx !== i) };
              persist();
              renderCrew();
            },
          },
        });
        const row = h(
          'div',
          { class: 'dk-crew-row' },
          avatar(name, i, 'sm'),
          h('span', { class: 'dk-crew-name', text: name }),
          h('div', { class: 'dk-crew-ctl' }, up, down, del),
        );
        row.style.setProperty('--ink', seatColor(i));
        return row;
      }),
    );
  };

  const addCrewMember = () => {
    crewErr.hidden = true;
    if (night.crew.length >= 16) return;
    const cleaned = cleanText(crewInput.value, 16);
    if (!cleaned) return;
    if (night.crew.includes(cleaned)) {
      crewErr.textContent = `${cleaned} is already in the crew.`;
      crewErr.hidden = false;
      return;
    }
    night = { ...night, crew: [...night.crew, cleaned] };
    crewInput.value = '';
    persist();
    renderCrew();
  };

  const crewForm = h(
    'form',
    {
      class: 'dk-crew-form',
      on: {
        submit: (e) => {
          e.preventDefault();
          addCrewMember();
        },
      },
    },
    crewInput,
    crewAddBtn,
  );
  renderCrew();

  // ---- Max level (4 big options) ------------------------------------------------------------
  const levelGroup = h('div', { class: 'dk-levels', attrs: { role: 'radiogroup', 'aria-label': 'Max level' } });
  const dirtyNote = h('p', { class: 'dk-dirty-note', text: '⚠️ Dirty level includes sexual questions, kissing, and stripping dares.' });
  const renderLevels = () => {
    dirtyNote.hidden = night.level < 4;
    levelGroup.replaceChildren(
      ...LEVEL_LIST.map((lvl) => {
        const meta = LEVELS[lvl];
        const on = night.level === lvl;
        const btn = h(
          'button',
          {
            class: `dk-level-opt${on ? ' on' : ''}`,
            attrs: { type: 'button', role: 'radio', 'aria-checked': String(on) },
            on: {
              click: () => {
                night = { ...night, level: lvl as Level };
                persist();
                renderLevels();
              },
            },
          },
          h('span', { class: 'dk-level-emoji', text: meta.emoji }),
          h('span', { class: 'dk-level-body' }, h('span', { class: 'dk-level-title', text: meta.label }), h('span', { class: 'dk-level-desc', text: meta.desc })),
        );
        btn.style.setProperty('--lvl', meta.color);
        return btn;
      }),
    );
  };
  renderLevels();

  // ---- Pace / Shots / Water -----------------------------------------------------------------
  const paceSeg = segmented<Pace>(
    'Pace',
    PACE_LIST.map((p) => ({ value: p, text: PACES[p].label, sub: PACES[p].desc })),
    () => night.pace,
    (v) => {
      night = { ...night, pace: v };
      persist();
    },
  );

  const shotsToggle = toggle(
    'Shots & finishes',
    () => night.shots,
    (v) => {
      night = { ...night, shots: v };
      persist();
    },
    { hint: 'Off swaps shots and finish-your-drink cards for sips' },
  );

  const waterToggle = toggle(
    'Water breaks',
    () => night.water,
    (v) => {
      night = { ...night, water: v };
      persist();
    },
    { hint: 'Mixes occasional water-break cards into card games' },
  );

  // ---- Nope tags ----------------------------------------------------------------------------
  const nopeBox = h('div', { class: 'dk-chips', attrs: { role: 'group', 'aria-label': 'Not tonight filters' } });
  const renderNope = () => {
    nopeBox.replaceChildren(
      ...TAGS.map((item) => {
        const on = night.nope.includes(item.id);
        return h(
          'button',
          {
            class: `dk-chip${on ? ' on' : ''}`,
            attrs: { type: 'button', 'aria-pressed': String(on), title: item.desc },
            on: {
              click: () => {
                const next: Tag[] = on ? night.nope.filter((t) => t !== item.id) : [...night.nope, item.id];
                night = { ...night, nope: next };
                persist();
                renderNope();
              },
            },
          },
          h('span', { class: 'dk-chip-main', text: `${item.emoji} ${item.label}` }),
          h('span', { class: 'dk-chip-desc', text: item.desc }),
        );
      }),
    );
  };
  renderNope();

  // ---- Night tally leaderboard --------------------------------------------------------------
  const tallyBody = h('div', { class: 'dk-tally-list' });
  const resetBtn = h('button', {
    class: 'btn small danger',
    text: 'Reset night',
    attrs: { type: 'button' },
    on: {
      click: () =>
        void confirmDialog({
          title: 'Reset tonight’s tally?',
          text: 'Clears everyone’s drink count, shots, and ranks for tonight.',
          ok: 'Reset night',
          cancel: 'Keep',
          danger: true,
        }).then((yes) => {
          if (!yes) return;
          resetTally();
          renderTally();
        }),
    },
  });

  const renderTally = () => {
    const rows = leaderboard();
    resetBtn.disabled = rows.length === 0;
    if (rows.length === 0) {
      tallyBody.replaceChildren(h('p', { class: 'dim', text: 'No drinks logged tonight yet. Play a game to start the board!' }));
      return;
    }
    tallyBody.replaceChildren(
      h(
        'ol',
        { class: 'dk-tally-ol' },
        ...rows.map((row, idx) =>
          h(
            'li',
            { class: `dk-tally-row${idx === 0 && row.units > 0 ? ' top' : ''}` },
            h('span', { class: 'dk-tally-rank', text: String(idx + 1) }),
            avatar(row.name, idx, 'sm'),
            h(
              'span',
              { class: 'dk-tally-who' },
              h('span', { class: 'dk-tally-name', text: row.name }),
              h('span', { class: 'dk-tally-title', text: row.title }),
            ),
            h(
              'span',
              { class: 'dk-tally-stats' },
              h('span', { class: 'dk-tally-units', text: `${row.units} u` }),
              row.shots > 0 ? h('span', { class: 'dk-tally-shots', text: `${row.shots} 🥃` }) : null,
            ),
          ),
        ),
      ),
    );
  };
  renderTally();

  const tallySection = h(
    'section',
    { class: 'panel dk-tally-panel' },
    h('div', { class: 'dk-tally-head' }, h('h3', { class: 'sub', text: '🏆 Night tally' }), resetBtn),
    tallyBody,
  );

  const done = () => {
    persist();
    opts.onDone(night);
  };

  const screen = h(
    'div',
    { class: 'screen dk-night-screen' },
    h(
      'header',
      { class: 'mbar' },
      h('button', { class: 'icon-btn', text: '←', attrs: { type: 'button', 'aria-label': 'Back' }, on: { click: done } }),
      h('div', { class: 'mbar-title' }, h('h2', { text: '🍻 Tonight' }), h('div', { class: 'mbar-status', text: 'Crew, limits & drink tally' })),
    ),
    h(
      'div',
      { class: 'dk-night-body' },
      h(
        'section',
        { class: 'panel' },
        h('h3', { class: 'sub', text: 'Crew (seating order)' }),
        crewForm,
        crewErr,
        crewList,
      ),
      h('section', { class: 'panel' }, h('h3', { class: 'sub', text: 'Max level' }), levelGroup, dirtyNote, paceSeg, shotsToggle, waterToggle),
      h('section', { class: 'panel' }, h('h3', { class: 'sub', text: 'Not tonight — never shown' }), nopeBox),
      tallySection,
      h('button', { class: 'btn big primary', text: 'Done', attrs: { type: 'button' }, on: { click: done } }),
    ),
  );

  mount.replaceChildren(screen);
  if (opts.focus === 'tally') {
    requestAnimationFrame(() => {
      try {
        tallySection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch {
        /* ignore in jsdom/test environments */
      }
    });
  }
}
