# Ludo Party

Classic Ludo in the browser: play bots, pass-and-play, or send a link to play online with friends. No sign-up.

**Play:** https://rajpootatif160-spec.github.io/ludo/

## Features
- Classic rules: 4 colours, 6 to leave base, extra turn on 6 (three 6s in a row forfeits), capture = back to base + extra turn, safe squares (starts + stars), home column, exact roll to finish, extra turn on reaching home, finishing order / rankings.
- Modes: vs bots (2-4 players, Easy/Smart AI), local pass-and-play (2-4, mix humans and bots), online with friends via PeerJS (`#room=<id>` link, host-authoritative, lobby, empty seats filled by bots, a dropped player is replaced by a bot and can reclaim the seat).
- Canvas board, hopping token animation, 3D CSS dice, glowing movable tokens, WebAudio sounds with mute, responsive/touch, win screen with confetti, on-device stats (localStorage).

## Dev
```bash
npm install
npm run dev
npm run build
npm run test:rules                       # engine rules tests
URL=http://localhost:4190/ node tests/e2e.mjs   # headless Playwright (serve dist on :4190)
```
`src/engine.js` is the pure rules/AI, `src/main.js` UI + networking.

## Credits
- Sound effects (token steps, dice clacks, capture, coin/home, match/bonus, UI click) are layered samples from Kenney's starter kits ([City Builder](https://github.com/KenneyNL/Starter-Kit-City-Builder), [3D Platformer](https://github.com/KenneyNL/Starter-Kit-3D-Platformer), [Match 3](https://github.com/KenneyNL/Starter-Kit-Match-3)). Kenney's sound effects are CC0 (public domain); the kit repositories are MIT licensed. Files live in `public/sfx/`. Dice shake, win fanfare and the optional ambient music are synthesized with WebAudio.
- Font: [Fredoka](https://fonts.google.com/specimen/Fredoka) via `@fontsource/fredoka` (SIL Open Font License), bundled locally.
