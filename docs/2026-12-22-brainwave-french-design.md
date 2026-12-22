# Brainwave in French: design

## Intent
Let French speakers play Brainwave entirely in French: every screen and every question. Asked for by the owner so French-speaking friends can play in their own language. English stays exactly as it is.

## Goals
- Every screen, button, message and spoken announcement available in English and French.
- French rooms ask questions written in French, with the same "no repeats" memory as English rooms.
- Free and keyless, like the rest of the game: still a static page on GitHub Pages.

## Non-goals
- Showing one question in two languages at once (a mixed room plays one question language).
- Other languages.
- Paid translated questions from The Trivia API.

## Anti-goals (a failure even if it technically works)
- English text appearing in a French game: a stray button label, error, toast or backup question.
- A French room silently falling back to English questions.

## Approaches
1. **Free French question set (chosen).** QuizzAPI (`https://quizzapi.jomoreschi.fr/api/v2/quiz`) is free, keyless and open to any website (CORS `*`): about 1,177 questions written in French (260 facile, 581 normal, 336 difficile), 11 categories, random order, no fun facts. Backed by the 159 built-in questions translated into French. Costs nothing; fewer questions than English (about 26 Easy games of 10 before repeats); no "Did you know?" on online French questions.
2. **Paid translations.** The Trivia API serves its 15,000 questions in French on its paid "Complete" plan (price behind sign-in). The same question ids in both languages would let each phone read a question in its own language. Needs a paid account and a small server to keep the API key out of the page. Rejected: cost and a server for a free party game.

No published licence or terms were found for QuizzAPI; the game credits it in the footer.

## How it works (as approved)
- **Screen language, per phone.** Each device starts in its system language (French if it starts with `fr`, otherwise English) and has an **EN / FR** switch in the top bar. The choice is remembered on that device. Switching is instant, mid-game included.
- **Question language, per room.** The host picks **Question language: English / Français** in the lobby. It defaults to the host's screen language and is remembered with the other settings. Phones see it on the waiting screen ("Questions en français" / "Questions in English").
- **French questions.** A French room fetches the whole French list for the chosen difficulty (one request), keeps the chosen categories, skips questions this host has already asked, and shuffles. If the service is down or runs short, the French built-in questions fill in. A French room never gets English questions.
- **Categories.** The same 10 chips, translated. They map onto QuizzAPI's categories: General knowledge → culture_generale, History → histoire, Geography → geographie, Science → science, Arts & Literature → art_litterature, Film & TV → tv_cinema, Music → musique, Sport & Leisure → sport + jeux_videos, Food & Drink → gastronomie, Society & Culture → actu_politique (shown in French as "Actualité & politique").
- **Fun facts.** "Did you know?" appears whenever a question has a fact (English questions, built-in questions in both languages) and is hidden otherwise.
- **Credits.** The footer credits the question source(s) for the room's language.

## Left to the builder
Exact French wording, string keys, how translations are stored, French number and ordinal formats (1er, 2e), and the French built-in translations themselves.
