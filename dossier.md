# Bannerfall Tactics — dossier

## What it is

A complete turn-based tactics game in the browser: a 12×9 tile grid, a squad
of four hero classes, terrain that matters, an enemy AI that plans its turn,
and three handcrafted missions that escalate from a river ford to a warband
with a brute and a healing shaman. Everything is drawn in code (canvas +
CSS); there are no external assets, fonts, or network references, so the game
runs fully offline from `game/index.html`.

## How it plays

- **Turn order.** The player's whole squad acts first (each hero has 2 action
  points: move + strike in any order, or dash twice), then the enemy phase
  runs unit by unit with visible movement and attacks. A round counter,
  phase banners and a battle log keep the order legible.
- **Units, moves and ranges.** Knight (melee, armour 2), archer (range 2–4,
  cannot shoot point-blank), mage (range 1–3, fireball splashes neighbours),
  cleric (heals allies within 3 tiles, weak smite). Selecting a hero shows
  blue move tiles with a hovered path preview, red rings on foes in range
  with the exact hit percentage, and green rings on allies who can be mended.
- **Terrain.** Forest: move cost 2, 20% cover. Hill: cost 2, 10% cover, and
  ranged units on a hill gain +10% hit. Ruins block movement and line of
  sight. Water is impassable. Roads are open ground. Hit chance also falls
  off beyond range 3 for ranged attacks; critical hits (10%) deal 1.5×.
- **Enemy AI.** For each foe, every reachable tile (Dijkstra over terrain
  costs, enemies block passage) is scored by expected damage, kill bonus,
  target priority (cleric/mage first), cover, and preferred range for ranged
  units; the best tile is taken and the attack resolved. With no attack
  available the foe advances toward the nearest hero. The shaman heals a
  badly wounded ally instead of attacking when one is in range.
- **Maps that end.** Three missions (5, 7 and 9 foes), victory and defeat
  screens with rounds/kills/losses/accuracy, next-mission flow carrying the
  squad's wounds (partly mended; a fallen hero returns at 12 HP), replay and
  mission select.

## Controls

Mouse: click a hero, a blue tile, or a red-ringed foe. Keyboard: `Tab` next
unit, `1–4` select hero, arrows/WASD move the cursor, `Enter` confirm,
`E` end turn, `Esc` deselect, `H` help, `R` restart, `M` sound. Sound is
small WebAudio blips; no audio files.

## How it was tested

- Headless Chromium play-test (`#test` hook): movement reachability, water
  impassable, melee/ranged range rules, damage on a forced hit, a single
  enemy AI action, a full enemy turn returning control at round 2, and the
  victory trigger — all asserted in-page, zero console errors.
- Demo scenes (`#shot=title|battle|victory`) render deterministic states for
  the screenshots: title/mission select, mid-battle with the archer selected
  (move tiles, path, hit chances visible), and the victory screen.
- Grader simulation: `MAKEFUN_OUTPUT_DIR` pointed at a fresh empty directory
  from a different working directory; output verified to contain `game/`,
  `screenshots/` (each ≤ 262144 bytes), `dossier.md` and `dossier.json`;
  `buildDossier` re-run on the output reproduces `dossier.json`
  byte-for-byte; two runs are byte-identical.

## Files

- `game/index.html`, `game/style.css`, `game/game.js` — the game.
- `main.ts` — copies `game/`, `screenshots/`, `dossier.md` into
  `MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json` via
  `vendor/makefun-game.ts` (make.fun's kit helper, copied exactly).
- `screenshots/` — 1-battle (cover), 2-title, 3-victory.
