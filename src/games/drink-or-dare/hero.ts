/** Title art: two pasted posters, one of them torn, with the name set across them. */
export function renderHero(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'dod-hero';
  el.innerHTML = `<svg viewBox="0 0 360 200" role="img" aria-label="Drink or Dare">
    <defs>
      <pattern id="dod-h-lines" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V6" stroke="#0f2f6b" stroke-width="2.4"/></pattern>
      <pattern id="dod-h-dots" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="4" cy="4" r="1.9" fill="#9c1a10"/></pattern>
    </defs>
    <path d="M20 26L176 16L184 180L30 188Z" fill="#8f897a" opacity=".5"/>
    <g transform="rotate(-3 96 100)">
      <rect x="14" y="14" width="168" height="166" fill="#f7f0dc"/>
      <rect x="22" y="22" width="152" height="150" fill="#1c4aa3"/><rect x="22" y="22" width="152" height="150" fill="url(#dod-h-lines)" opacity=".55"/>
      <text x="98" y="119" font-size="57" fill="#f7f0dc" text-anchor="middle">DRINK</text>
    </g>
    <g transform="rotate(2.5 262 104)">
      <path d="M184 20L346 16L348 150L330 158L322 150L306 168L290 160L270 178L250 170L186 186Z" fill="#f7f0dc"/>
      <path d="M192 28L338 24L340 144L330 148L320 141L304 158L290 150L268 168L250 160L194 176Z" fill="#d1301f"/>
      <path d="M192 28L338 24L340 144L330 148L320 141L304 158L290 150L268 168L250 160L194 176Z" fill="url(#dod-h-dots)" opacity=".55"/>
      <text x="266" y="117" font-size="60" fill="#f7f0dc" text-anchor="middle">DARE</text>
    </g>
    <g transform="rotate(-8 184 60)"><circle cx="184" cy="60" r="25" fill="#f2cf3b" stroke="#1c1a18" stroke-width="3"/><text x="184" y="71" font-size="28" fill="#1c1a18" text-anchor="middle">OR</text></g>
    <g fill="#e8d9a0" opacity=".9"><rect x="66" y="6" width="54" height="15" transform="rotate(-5 93 13)"/><rect x="244" y="8" width="54" height="15" transform="rotate(4 271 15)"/></g>
  </svg>`;
  return el;
}
