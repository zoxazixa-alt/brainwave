# Questions in a file, fewer repeats (2.2)

**Why.** The group found that questions came back often, and wanted to update the questions without editing the game. They also asked to drop the random 5-second "lightning round" and keep the Blitz ("Éclair") mode.

**Decisions (agreed in conversation, 28 Dec 2026)**
- The built-in questions live in `questions.csv` in the GitHub repository (Google Sheets was the other option; the owner chose GitHub). One row per question, French column names, comma separated; semicolon, tab, Windows-1252 and UTF-16 files are read too, so a file saved from a French spreadsheet works.
- A row the game cannot use is skipped and named (line and reason) in the host's settings. Without the file, games use online questions only, and the next game tries again.
- A question's identity is its language, type, wording and answers: editing a question makes it new.
- Repeats: special-format questions are only played while new ones remain; played questions come back only to fill a game, the longest ago first; one-category packs top up with new online questions of that category; phones remember their questions and send them to the host when they join (the last 1,500).
- The packs' former "final questions" are now ordinary hard rows of their pack; versus finals use the pack's hard questions.
- 30 new "put in order" and "estimate" questions in each language.

**Left as is.** The 2.1 sources (`css/`, `js/`) and their tests were removed: the page has been a single file since 2.2. Their network tests (dropped signalling, reconnection) were not ported to 2.2's screens.

## Logic & Puzzles category (28 Dec 2026)

**Asked for:** a category of logic questions: maths, pictures of triangles to count, "logic in general".

- Category key `logic`, shown as "Logic & Puzzles" / « Logique ». No online service has it (`online: false`), so its questions come only from `questions.csv`.
- Each game keeps file-only categories their share of questions (at least one per game when chosen, more in longer games), the online services are never asked for them, and the order/estimate mix keeps them first.
- Pictures: an optional `Image` column names a file in `images/`. The game checks each picture exists when it loads the file (and so caches it); a bad name or a missing file skips the row and names it. Same wording with different pictures = different questions.
- The counting pictures were drawn by a script that also counts their triangles, squares or rectangles by brute force; every answer matched the known formula.
- Settings saved before the category existed get it switched on (unless a pack was chosen).
