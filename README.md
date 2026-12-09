# Bottoms Up

Drinking games for the whole crew (2–16 players), built for adults of legal drinking age. Know your limits, look after your mates, and never drink and drive.

Play in either mode:

- **One phone on the table** (`pass`): pass it round or put it in the middle of the table. Most games use a shared screen with big, table-readable cards; secret votes use a pass-the-phone curtain.
- **Everyone's phone** (`online`): peer-to-peer room via PeerJS (6-letter room code or invite link), with text chat and voice.

## Games

All names, rule wording, and content are original.

- **Drink or Dare**: Truth or dare; refuse and drink the card's penalty.
- **Never Have I Ever**: Prompt around the circle; everyone who has done it drinks.
- **Most Likely To**: Secret vote on who's most likely to…; most votes drinks.
- **Ring of Rules**: Draw from a virtual deck around the circle; every rank is a rule; last king finishes the cup.
- **Bus Ride**: Four guessing rounds, then a pyramid where you hand out drinks; most cards left rides the bus.
- **Spin & Sip**: Spin a wheel, bottle, or shot-glass roulette that decides who drinks what.
- **Sip Dice**: Roll two dice; combos give or hand out drinks while a Boss role passes around.
- **Power Hour**: A sip every minute for an hour (or 30 / 100) with chimes and twist cards.
- **Quick Fire**: Hot-potato bomb, buzz counting, categories, and reflex mini-games; loser drinks.

Filter the night by level (**Chill**, **Rowdy**, **Wasted**, **Dirty**), pace (**light**, **normal**, **heavy**), shots on/off, water breaks, and custom **nope** categories. Every drink prompt lets you swap for water.

Installable as an app (PWA) and works offline after the first visit (pass & play).

Built with Vite + TypeScript (no framework), Web Audio, and PeerJS. See [PLAN.md](PLAN.md) for the architecture, the drink kit, and the game contract.

## Run locally

```bash
npm install
npm run dev      # dev server on port 5230 (also on your LAN, for phones)
npm test         # unit tests (Vitest)
npm run build    # type-check + static build into dist/
```

Deploys to GitHub Pages from `main` via `.github/workflows/deploy.yml`.
