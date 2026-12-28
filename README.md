# Brainwave 2.2: party trivia

A general-knowledge quiz that a group plays on their own phones. One person hosts on a laptop, TV or phone. Everyone else opens the link, enters the 4-letter code (or scans the QR) and plays. No accounts and no app to install.

**Play now: https://zoxazixa-alt.github.io/brainwave/**

## Modifier les questions

Toutes les questions intégrées au jeu sont dans **[`questions.csv`](questions.csv)**, une question par ligne. Les questions en ligne s'y ajoutent toutes seules : The Trivia API en anglais, QuizzAPI en français.

**Sur GitHub :** ouvre `questions.csv`, touche le crayon (*Edit*), modifie ou ajoute des lignes, puis *Commit changes*. Le site est à jour environ une minute après.

**Avec un tableur** (Excel, Numbers, Google Sheets) : télécharge le fichier, modifie-le, enregistre-le au format CSV (UTF-8 si on te le propose), puis sur GitHub fais *Add file › Upload files* avec le même nom, `questions.csv`.

| Colonne | Ce qu'on y met |
| --- | --- |
| Langue | `fr` ou `en` |
| Niveau | `facile`, `moyen` ou `difficile` |
| Catégorie | Culture générale, Histoire, Géographie, Sciences, Arts & littérature, Cinéma & télé, Musique, Sport & loisirs, Gastronomie, Société & actualité, Logique |
| Pack | vide pour le quiz général, sinon : Légendes de la musique, Cinéma et télévision, France et Maroc, Années 90 et 2000, Exploration du monde, Science et inventions, Gastronomie |
| Type | `choix`, `ordre` ou `estimation` |
| Question | le texte de la question |
| Réponse 1 à 4 | **choix** : Réponse 1 est la bonne, 2 à 4 les mauvaises (ou une seule mauvaise, pour une question à 2 réponses). **ordre** : les 4 éléments dans le bon ordre, le jeu les mélange. **estimation** : Réponse 1 est le nombre exact. |
| Marge | **estimation** seulement : l'écart accepté en solo (par exemple `5`). À plusieurs, c'est le plus proche qui gagne. |
| Explication | facultatif : affichée après la réponse |
| Image | facultatif : le nom d'une image du dossier [`images`](images) (par exemple `triangles-1.svg`), affichée au-dessus de la question, sur l'écran de l'hôte et sur les téléphones |

Exemples :

```
fr,facile,Géographie,,choix,Quelle est la capitale de l'Italie ?,Rome,Milan,Naples,Turin,,
fr,moyen,Histoire,,ordre,Classe ces dirigeants du plus ancien au plus récent.,Clovis,Charlemagne,Louis XIV,Napoléon III,,
fr,moyen,Sciences,,estimation,Combien d'os compte le squelette d'un adulte ?,206,,,,10,Les bébés en ont environ 300 : certains se soudent en grandissant.
fr,facile,Logique,,choix,Combien de triangles comptes-tu dans cette image ?,3,2,4,5,,2 petits triangles + le grand : 3.,triangles-1.svg
```

À savoir :
- Si un texte contient une virgule, mets-le entre guillemets : `"Paris, Lyon ou Marseille ?"`. Un tableur le fait tout seul.
- Un nombre s'écrit sans séparateur de milliers (`1440`), avec une virgule ou un point pour les décimales (`1,5`).
- Une ligne mal remplie est ignorée et le reste fonctionne. Dans les réglages de la partie, l'écran de l'hôte indique combien de questions sont chargées et quelles lignes ont été ignorées, avec la raison.
- Si tu changes le texte ou les réponses d'une question, le jeu la considère comme nouvelle : elle peut être reposée.
- **Ajouter une image :** sur GitHub, ouvre le dossier `images`, fais *Add file › Upload files*, puis écris le nom du fichier dans la colonne Image. Formats : `.svg`, `.png`, `.jpg`, `.webp` ou `.gif`, sans espace ni accent dans le nom. Si l'image est introuvable, la ligne est ignorée et l'hôte le voit dans les réglages.
- **La catégorie Logique** n'existe pas en ligne : toutes ses questions viennent de ce fichier, et chaque partie lui garde sa part de questions. Plus tu en ajoutes, moins elles se répètent.

## How to play
1. Open the site and tap **Host a game**, or **Play solo**.
2. Pick the game mode, the question language (English or French), a difficulty, the number of questions (10, 15 or 20), a question pack and the categories.
3. Friends join from the invite link, the QR code or the room code.
4. Answer fast: points for a right answer, more for speed and streaks. On Medium points are ×1.5, on Hard ×2.

Modes: Classic, Team Battle, Survival, Sudden Death, Blitz (5 seconds a question), High Stakes (bet points before each question), Rival and Versus. Options: power-ups, special rounds (double points, comeback round, mystery category), a grand finale, category votes and "put in order" / "estimate" questions.

Every screen comes in English or French: the **EN / FR** button switches it on each phone. The question language is chosen once for the whole room.

## Where the questions come from
- English: [The Trivia API](https://the-trivia-api.com), about 15,000 reviewed questions.
- French: [QuizzAPI](https://quizzapi.jomoreschi.fr), about 1,150 questions.
- `questions.csv`: the built-in questions (general quiz, the themed packs, "put in order" and "estimate" questions, and the Logic & Puzzles category with its counting pictures in `images/`). They are used when an online service can't be reached, and they're the only source for packs, special formats and Logic & Puzzles. Each game keeps Logic & Puzzles its share of questions, since no online service has it.

**No repeats.** The host's browser remembers every question it has asked, and each phone remembers the questions it was asked and tells the host when it joins. New questions always come first. Questions already played come back only when nothing new is left, the longest ago first. A pack about a single category (music, cinema, world, science, food) tops up with new online questions of that category once its own run out.

## How it works
It's a static site with no server of its own. The host's browser runs the game and talks to each phone directly over WebRTC, using [PeerJS](https://peerjs.com).

```
index.html      the whole game: screens, look, rules, connections
images/         pictures for questions.csv (counting puzzles)
questions.csv   the built-in questions, one per row
tests/          browser tests
```

**Phones that can't join (often Android):** PeerJS's free relay server was shut down in 2024. Some phones need a relay (TURN) to reach the host. At the top of `index.html` there's a `RELAY SETTINGS` block to fill in with an account from a relay provider (for example Metered or ExpressTURN).

## Run it locally
```bash
npx http-server -c-1 .     # any static server; questions.csv must be served next to index.html
npm install                # test tools only
npm run e2e                # games in several browsers against a local PeerJS server
npm run smoke              # one game against the real PeerJS cloud and question services
```
