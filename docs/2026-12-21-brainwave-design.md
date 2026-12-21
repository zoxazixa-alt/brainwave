# Brainwave: party trivia design

## Intent
A general-knowledge quiz for groups of friends. Each person plays on their own
phone, in the same room or not. Anyone can join from a link with no account.
It should feel like a game: bright colors, motion and sound. It should also feel
polished, like a finished product and not a toy. Questions should not repeat.

## Goals
- Online play on separate phones: one person hosts, everyone else joins with a link and a short code
- Three difficulty levels: Easy, Medium and Hard
- A pool of questions large enough that a group never sees one twice
- A look that is bright and playful but refined

## Non-goals
- Accounts, saved profiles and global leaderboards
- Pass-and-play on one device. A host with no one else in the room can play solo, which covers practice.
- Running our own server

## Anti-goals (a failure even if it works)
- Questions repeating within a few games
- Garish, childish visuals, or a generic quiz-app template look
- A connection setup that needs fiddling before people can play

## Constraints
- Must open from a plain public link with no login, so it can't be a Claude page.
  Claude pages block outside connections and phone-to-phone links.
- No backend of our own. Everything runs in the browser.

## Approaches considered
1. **Claude page with live rooms and Claude-written questions.** Unlimited fresh
   questions, but every player needs a Claude account and an invitation. Rejected:
   the friends don't have accounts.
2. **Static website with a free phone-to-phone connection service and a free trivia
   API. Picked.** It works for anyone with a browser. It depends on free
   third-party services, and the game falls back to built-in questions if the
   question service is down.
3. Static website plus a hosted realtime database (for example Firebase). More robust
   connections, but the owner has to create and configure a cloud project. Rejected
   as too much setup.

## Decisions (mine, stated to the user)
- **Hosting:** a new public GitHub repository served by GitHub Pages
- **Connection:** PeerJS 1.5.4 (WebRTC data channels, with the free PeerJS
  signalling and relay servers). The host's browser holds the game state. Players
  connect to the host's id, `brainwave-v1-<CODE>`. The code is 4 letters from an
  unambiguous alphabet.
- **Questions:** The Trivia API v2 (`the-trivia-api.com/v2/questions`), multiple
  choice text questions only, filtered by difficulty and category. It has about
  15,000 reviewed questions and allows browser access. Its rate limit is 20 requests
  every 5 seconds. Questions are fetched 50 at a time.
  - **No repeats:** the host's browser remembers every question id it has used
    (localStorage) and skips seen questions.
  - **Fallback:** about 150 built-in questions (roughly 50 per difficulty), used
    when the API can't be reached
  - **Fun fact:** the `explanation` field, shown when present. Attribution in the footer.
- **Tech:** plain HTML, CSS and JS, no build step. Fonts are Unbounded (titles) and
  DM Sans (text). Sounds are made in the browser with WebAudio, and can be muted.
  QR code (qrcode-generator 1.4.4) on the lobby screen.

## How it plays
- **Home:** "Host a game" or "Join a game" (code plus name). A link like
  `…/#KQZP` opens the join screen with the code filled in.
- **Lobby (host):** shows the room code, a QR code and a copy-link button, and players
  appear as they join, each with a colored avatar. The host can remove a player.
  Settings:
  - Difficulty: Easy, Medium or Hard
  - Length: 10, 15 or 20 questions
  - Categories: the API's 10 categories as toggles, all on by default
  - "I'm playing too": on by default. Turn it off for a TV or laptop big screen.
- **Question:** a category chip, the question, four answer tiles (coral, teal,
  sunflower, violet, each with a shape for color-blind players) and a countdown
  ring. Time limits: Easy 20s, Medium 15s, Hard 12s. The question ends early once
  everyone has answered. Answer order is shuffled.
- **Scoring:** a correct answer earns 500 points plus up to 500 for speed (linear in
  time left), multiplied by 1 on Easy, 1.5 on Medium and 2 on Hard. A streak bonus
  adds 100 × (streak − 1), capped at 300. A wrong answer or no answer earns 0 and
  resets the streak.
- **Reveal:** the correct tile lights up, bars show how many people picked each
  answer, the fun fact appears, and each phone shows its result: right or wrong,
  points earned and current rank.
- **Leaderboard:** after each reveal, with animated rank changes, then the next
  question. Before the next question starts the host can tap Next, or let it move
  on by itself.
- **Final:** a podium for the top 3 with confetti and a full ranking. The host can
  pick "Play again" (same room, new questions) or "New settings".
- **Reconnects:** a player who reloads rejoins under the same player key (stored
  in localStorage) and keeps their score. Late joiners enter at 0.
- **Host leaves:** players see "Host disconnected" and can go back home.

## Look
- Deep midnight-indigo background (flat, no purple gradient) with faint floating
  shapes. Cards are slightly translucent with blurred backgrounds.
- Four answer colors, with a sharp accent for the timer and highlights
- Rounded and tactile without being bubbly. Big tap targets on phones. Motion is
  smooth and reduced when the device asks for reduced motion.

## Left to the builder
The exact layout, animation timing, the wording of messages, and the content of the built-in questions (facts that are accurate and won't go out of date).
