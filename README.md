# Brainwave: party trivia

A general-knowledge quiz that a group plays on their own phones. One person hosts on a laptop, TV or phone. Everyone else opens the link, enters the 4-letter code (or scans the QR) and plays. No accounts and no app to install.

**Play now: https://zoxazixa-alt.github.io/brainwave/**

## How to play
1. Open the site and tap **Host a game**.
2. Pick a difficulty, the number of questions (10, 15 or 20) and the categories.
3. Friends join from the invite link, the QR code or the room code.
4. Answer fast. A right answer earns 500 points, plus up to 500 more for speed and a streak bonus. On Medium, points are multiplied by 1.5. On Hard they are doubled.

| Difficulty | Time per question | Points |
| --- | --- | --- |
| Easy | 20 s | ×1 |
| Medium | 15 s | ×1.5 |
| Hard | 12 s | ×2 |

Turn off **I'm playing too** to use the host screen as a big scoreboard on a TV.

## Where the questions come from
Questions come from [The Trivia API](https://the-trivia-api.com), which has about 15,000 reviewed questions sorted by difficulty and category. The host's browser remembers every question it has asked and skips them in later games. If the API can't be reached, the game uses about 160 built-in questions.

## How it works
It's a static site with no server of its own. The host's browser runs the game and talks to each phone directly over WebRTC, using [PeerJS](https://peerjs.com) and its free connection and relay servers.

```
index.html       screens
css/style.css    look
js/game.js       rules and scoring (no DOM)
js/questions.js  Trivia API, no-repeat memory, fallback
js/bank.js       built-in questions
js/net.js        host and phone connections (PeerJS)
js/app.js        screen logic
js/sound.js      sound effects
```

## Run it locally
```bash
npx http-server -c-1 .     # any static server works
npm install                # test tools only
npm test                   # unit tests
npm run e2e                # multi-browser games against a local PeerJS server, incl. network trouble
npm run smoke              # one game against the real PeerJS cloud and Trivia API
```
