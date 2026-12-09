import { h } from '../ui/dom';
import { readStore, writeStore } from '../ui/storage';

const AGE_KEY = 'bu.age.v1';

export function needsAgeGate(): boolean {
  return readStore(AGE_KEY) !== '1';
}

export function renderAgeGate(mount: HTMLElement, onEnter: () => void): void {
  const enterBtn = h('button', {
    class: 'btn big primary',
    text: "I'm of legal drinking age — let's go",
    attrs: { type: 'button' },
    on: {
      click: () => {
        writeStore(AGE_KEY, '1');
        onEnter();
      },
    },
  });
  const leaveBtn = h('button', {
    class: 'btn ghost',
    text: 'Leave',
    attrs: { type: 'button' },
    on: {
      click: () => {
        location.href = 'about:blank';
      },
    },
  });

  const screen = h(
    'div',
    { class: 'screen gate' },
    h(
      'div',
      { class: 'gate-card panel' },
      h('div', { class: 'gate-badge', text: '🍻 18+ / 21+' }),
      h('h1', { class: 'logo gate-logo' }, h('span', { class: 'logo-a', text: 'Bottoms' }), ' ', h('span', { class: 'logo-b', text: 'Up' })),
      h('p', {
        class: 'gate-text',
        text: 'Bottoms Up is for adults of legal drinking age. Know your limits, look after your mates, and never drink and drive.',
      }),
      h('div', { class: 'gate-actions' }, enterBtn, leaveBtn),
    ),
  );
  mount.replaceChildren(screen);
  setTimeout(() => enterBtn.focus(), 20);
}
