// Every piece of interface text, in English and French.
// Screen language is chosen per phone; the room's question language is a game setting.

export const LANGS = ['en', 'fr'];
// Language names are always written in their own language.
export const LANG_NAMES = { en: 'English', fr: 'Français' };

const EN = {
  'meta.title': 'Brainwave · Party trivia',
  'meta.description': "Party trivia for everyone's phone. One person hosts, friends join with a 4-letter code. Three difficulty levels, thousands of questions.",
  'nav.home': 'Brainwave home',
  'nav.mute': 'Mute sounds',
  'nav.unmute': 'Unmute sounds',

  'home.title': "Party trivia for\neveryone's phone",
  'home.lede': 'One screen hosts. Friends join from their phones with a four-letter code. The fastest right answer wins.',
  'home.host': 'Host a game',
  'home.join': 'Join a game',
  'home.demo.q': 'Which strait separates Spain from Morocco?',
  'home.demo.a0': 'Strait of Gibraltar',
  'home.demo.a1': 'Bosporus',
  'home.demo.a2': 'Strait of Messina',
  'home.demo.a3': 'Dardanelles',
  'home.step1.b': 'Host',
  'home.step1': 'opens a room on a laptop, TV or phone.',
  'home.step2.b': 'Friends join',
  'home.step2': 'with the code or by scanning the QR.',
  'home.step3.b': 'Answer fast.',
  'home.step3': 'Speed and streaks earn bonus points.',
  'home.removed': 'The host removed you from that game.',

  'join.code': 'Room code',
  'join.name': 'Your name',
  'join.namePh': 'e.g. Sam',
  'join.go': 'Join',
  'join.going': 'Joining…',
  'join.err.notFound': "No game found with that code. Check the code and that the host's screen is still open.",
  'join.err.noLink': "Found the game, but couldn't connect to the host's screen. Tap Join to try again.",
  'join.err.full': 'That game is full.',
  'join.err.removed': 'The host removed you from this game.',
  'join.err.offline': "Couldn't reach the game. Check your connection and try again.",
  'join.err.code': 'Room codes are 4 letters.',
  'join.err.name': 'Pick a name so others know who you are.',

  'net.reconnecting': 'Connection dropped. Reconnecting…',
  'net.back': 'Back in the game',
  'closed.lostTitle': 'Lost connection to the game',
  'closed.lostText': 'Check your connection, then try rejoining. Your score is kept while the game is running.',
  'closed.endTitle': 'The host ended the game',
  'closed.endText': 'Thanks for playing!',
  'closed.rejoin': 'Rejoin',
  'closed.home': 'Back to start',

  'lobby.qr': 'QR code to join',
  'lobby.copy': 'Copy invite link',
  'lobby.opening': 'Opening your room…',
  'lobby.ready': 'Friends open the link or scan the code to join.',
  'lobby.openFail': "Couldn't open a room. Check your connection.",
  'lobby.retry': 'Try again',
  'lobby.settings': 'Game settings',
  'lobby.difficulty': 'Difficulty',
  'lobby.length': 'Questions',
  'lobby.categories': 'Categories',
  'lobby.qlang': 'Question language',
  'lobby.plays': "I'm playing too",
  'lobby.players': 'Players',
  'lobby.empty': 'Players appear here as they join.',
  'lobby.start': 'Start game',
  'lobby.startSolo': 'Start solo',
  'lobby.keepCat': 'Keep at least one category.',
  'lobby.copied': 'Invite link copied',
  'lobby.copyFail': 'Copy failed. Share the code instead: {code}',
  'lobby.remove': 'Remove {name}',
  'lobby.you': 'You',
  'lobby.away': 'away',

  'diff.easy': 'Easy',
  'diff.medium': 'Medium',
  'diff.hard': 'Hard',
  'diff.easy.note': '20s',
  'diff.medium.note': '15s',
  'diff.hard.note': '12s ×2 pts',

  'cat.general_knowledge': 'General Knowledge',
  'cat.history': 'History',
  'cat.geography': 'Geography',
  'cat.science': 'Science',
  'cat.arts_and_literature': 'Arts & Literature',
  'cat.film_and_tv': 'Film & TV',
  'cat.music': 'Music',
  'cat.sport_and_leisure': 'Sport & Leisure',
  'cat.food_and_drink': 'Food & Drink',
  'cat.society_and_culture': 'Society & Culture',

  'host.defaultName': 'Host',
  'host.joined': '{name} joined',
  'host.signalOk': 'Game server reconnected',
  'host.signalLost': "Lost the game server. Players already in can keep playing; new players can join once it's back.",
  'host.hiccup': 'Connection hiccup. Players can keep playing.',
  'host.leaveWarn': 'Leaving will end the game for everyone.',
  'host.bankToast': 'The question service is busy, so this round uses built-in questions.',
  'confirm.endHost': 'End this game for everyone?',
  'confirm.leave': 'Leave this game?',

  'wait.titleShort': "You're in!",
  'wait.title': "You're in, {name}!",
  'wait.textShort': 'Waiting for the host to start the game.',
  'wait.text': 'Waiting for the host to start · {difficulty} · {n} questions',
  'wait.qlang.en': 'Questions in English',
  'wait.qlang.fr': 'Questions in French',

  'start.ready': 'Get ready',
  'start.loading': 'Loading questions',
  'start.meta': '{difficulty} · {n} questions',

  'play.timeLeft': 'Time left',
  'play.answered_one': '{count} of {total} answered',
  'play.answered_other': '{count} of {total} answered',
  'play.revealNow': 'Reveal now',
  'play.toBoard': 'Leaderboard',
  'play.next': 'Next',
  'play.waitingAnswers': 'Waiting for answers…',
  'play.locked': 'Locked in. Waiting for the others…',
  'play.tap': 'Tap your answer',
  'play.announceQ': 'Question {index}: {text}',
  'play.tile': '{letter}: {text}',
  'play.tileCount': '{letter}: {text}, picked by {count}',

  'reveal.correct': 'Correct!',
  'reveal.timeUp': "Time's up!",
  'reveal.wrong': 'Not quite',
  'reveal.streak': 'Streak ×{n}',
  'reveal.rank': "You're {rank} of {total}",
  'reveal.answer': 'The answer',
  'reveal.gotIt_one': '{count} of {total} got it right',
  'reveal.gotIt_other': '{count} of {total} got it right',
  'reveal.fact': 'Did you know?',
  'reveal.sayCorrect': 'Correct',
  'reveal.sayWrong': 'Wrong answer',

  'board.title': 'Leaderboard',
  'board.you': "You're {rank}",
  'board.after': 'After question {index} of {total}',
  'board.nextIn': 'Next question in {n}…',
  'board.here': 'Here it comes…',
  'board.next': 'Next question',

  'final.title': 'Final scores',
  'final.win': 'You win!',
  'final.place': 'You finished {rank}',
  'final.pts': '{n} pts',
  'final.again': 'Play again',
  'final.settings': 'New settings',
  'final.wait': 'Waiting for the host to start another round…',

  'foot.from': 'Questions from',
  'foot.and': 'and',
  'foot.fr': '(French)',
  'foot.en': '(English)',
  'foot.backupOne': "· Built-in questions if it's offline",
  'foot.backupAll': "· Built-in questions if they're offline",
};

// Written with an ordinary space before ? ! : ; and inside « »; frenchSpacing() makes those
// spaces no-break so the punctuation never wraps onto a line of its own.
const FR = {
  'meta.title': 'Brainwave · Quiz entre amis',
  'meta.description': 'Un quiz de culture générale sur le téléphone de chacun. Une personne organise, les amis rejoignent avec un code de 4 lettres. Trois niveaux de difficulté, des milliers de questions.',
  'nav.home': 'Accueil Brainwave',
  'nav.mute': 'Couper le son',
  'nav.unmute': 'Réactiver le son',

  'home.title': 'Quiz en bande\nsur ton mobile',
  'home.lede': 'Un écran organise. Les amis rejoignent depuis leur téléphone avec un code de quatre lettres. La bonne réponse la plus rapide l\'emporte.',
  'home.host': 'Organiser une partie',
  'home.join': 'Rejoindre une partie',
  'home.demo.q': 'Quel détroit sépare l\'Espagne du Maroc ?',
  'home.demo.a0': 'Détroit de Gibraltar',
  'home.demo.a1': 'Bosphore',
  'home.demo.a2': 'Détroit de Messine',
  'home.demo.a3': 'Dardanelles',
  'home.step1.b': 'L\'hôte',
  'home.step1': 'ouvre une salle sur un ordinateur, une télé ou un téléphone.',
  'home.step2.b': 'Les amis rejoignent',
  'home.step2': 'avec le code ou en scannant le QR code.',
  'home.step3.b': 'Réponds vite.',
  'home.step3': 'La rapidité et les séries rapportent des points bonus.',
  'home.removed': 'L\'hôte t\'a retiré de cette partie.',

  'join.code': 'Code de la salle',
  'join.name': 'Ton nom',
  'join.namePh': 'ex. Sam',
  'join.go': 'Rejoindre',
  'join.going': 'Connexion…',
  'join.err.notFound': 'Aucune partie avec ce code. Vérifie le code et que l\'écran de l\'hôte est toujours ouvert.',
  'join.err.noLink': 'Partie trouvée, mais impossible de se connecter à l\'écran de l\'hôte. Touche Rejoindre pour réessayer.',
  'join.err.full': 'Cette partie est complète.',
  'join.err.removed': 'L\'hôte t\'a retiré de cette partie.',
  'join.err.offline': 'Impossible de joindre la partie. Vérifie ta connexion et réessaie.',
  'join.err.code': 'Le code de la salle fait 4 lettres.',
  'join.err.name': 'Choisis un nom pour que les autres te reconnaissent.',

  'net.reconnecting': 'Connexion perdue. Reconnexion…',
  'net.back': 'De retour dans la partie',
  'closed.lostTitle': 'Connexion à la partie perdue',
  'closed.lostText': 'Vérifie ta connexion, puis essaie de revenir. Ton score est conservé tant que la partie continue.',
  'closed.endTitle': 'L\'hôte a mis fin à la partie',
  'closed.endText': 'Merci d\'avoir joué !',
  'closed.rejoin': 'Revenir dans la partie',
  'closed.home': 'Retour à l\'accueil',

  'lobby.qr': 'QR code pour rejoindre',
  'lobby.copy': 'Copier le lien d\'invitation',
  'lobby.opening': 'Ouverture de ta salle…',
  'lobby.ready': 'Les amis ouvrent le lien ou scannent le code pour rejoindre.',
  'lobby.openFail': 'Impossible d\'ouvrir une salle. Vérifie ta connexion.',
  'lobby.retry': 'Réessayer',
  'lobby.settings': 'Réglages de la partie',
  'lobby.difficulty': 'Difficulté',
  'lobby.length': 'Questions',
  'lobby.categories': 'Catégories',
  'lobby.qlang': 'Langue des questions',
  'lobby.plays': 'Je joue aussi',
  'lobby.players': 'Joueurs',
  'lobby.empty': 'Les joueurs apparaissent ici quand ils rejoignent.',
  'lobby.start': 'Lancer la partie',
  'lobby.startSolo': 'Jouer en solo',
  'lobby.keepCat': 'Garde au moins une catégorie.',
  'lobby.copied': 'Lien d\'invitation copié',
  'lobby.copyFail': 'La copie a échoué. Partage plutôt le code : {code}',
  'lobby.remove': 'Retirer {name}',
  'lobby.you': 'Toi',
  'lobby.away': 'absent',

  'diff.easy': 'Facile',
  'diff.medium': 'Moyen',
  'diff.hard': 'Difficile',
  'diff.easy.note': '20 s',
  'diff.medium.note': '15 s',
  'diff.hard.note': '12 s ×2 pts',

  'cat.general_knowledge': 'Culture générale',
  'cat.history': 'Histoire',
  'cat.geography': 'Géographie',
  'cat.science': 'Sciences',
  'cat.arts_and_literature': 'Arts & littérature',
  'cat.film_and_tv': 'Cinéma & télé',
  'cat.music': 'Musique',
  'cat.sport_and_leisure': 'Sport & loisirs',
  'cat.food_and_drink': 'Gastronomie',
  'cat.society_and_culture': 'Société & actualité',

  'host.defaultName': 'Hôte',
  'host.joined': '{name} a rejoint la partie',
  'host.signalOk': 'Serveur de jeu reconnecté',
  'host.signalLost': 'Serveur de jeu perdu. Les joueurs déjà là peuvent continuer ; les nouveaux pourront rejoindre dès son retour.',
  'host.hiccup': 'Petit souci de connexion. Les joueurs peuvent continuer.',
  'host.leaveWarn': 'Quitter mettra fin à la partie pour tout le monde.',
  'host.bankToast': 'Le service de questions est indisponible, cette manche utilise les questions intégrées.',
  'confirm.endHost': 'Mettre fin à la partie pour tout le monde ?',
  'confirm.leave': 'Quitter la partie ?',

  'wait.titleShort': 'Tu es dans la partie !',
  'wait.title': 'Tu es dans la partie, {name} !',
  'wait.textShort': 'En attente du lancement par l\'hôte.',
  'wait.text': 'En attente de l\'hôte · {difficulty} · {n} questions',
  'wait.qlang.en': 'Questions en anglais',
  'wait.qlang.fr': 'Questions en français',

  'start.ready': 'Prépare-toi',
  'start.loading': 'Chargement des questions',
  'start.meta': '{difficulty} · {n} questions',

  'play.timeLeft': 'Temps restant',
  'play.answered_one': '{count} sur {total} a répondu',
  'play.answered_other': '{count} sur {total} ont répondu',
  'play.revealNow': 'Révéler',
  'play.toBoard': 'Classement',
  'play.next': 'Suivant',
  'play.waitingAnswers': 'En attente des réponses…',
  'play.locked': 'Réponse validée. On attend les autres…',
  'play.tap': 'Touche ta réponse',
  'play.announceQ': 'Question {index} : {text}',
  'play.tile': '{letter} : {text}',
  'play.tileCount': '{letter} : {text}, choisie par {count}',

  'reveal.correct': 'Bonne réponse !',
  'reveal.timeUp': 'Temps écoulé !',
  'reveal.wrong': 'Raté',
  'reveal.streak': 'Série ×{n}',
  'reveal.rank': 'Tu es {rank} sur {total}',
  'reveal.answer': 'La réponse',
  'reveal.gotIt_one': '{count} sur {total} a trouvé la bonne réponse',
  'reveal.gotIt_other': '{count} sur {total} ont trouvé la bonne réponse',
  'reveal.fact': 'Le savais-tu ?',
  'reveal.sayCorrect': 'Bonne réponse',
  'reveal.sayWrong': 'Mauvaise réponse',

  'board.title': 'Classement',
  'board.you': 'Tu es {rank}',
  'board.after': 'Après la question {index} sur {total}',
  'board.nextIn': 'Question suivante dans {n}…',
  'board.here': 'C\'est parti…',
  'board.next': 'Question suivante',

  'final.title': 'Scores finaux',
  'final.win': 'Tu as gagné !',
  'final.place': 'Tu termines {rank}',
  'final.pts': '{n} pts',
  'final.again': 'Rejouer',
  'final.settings': 'Nouveaux réglages',
  'final.wait': 'En attente d\'une nouvelle manche…',

  'foot.from': 'Questions :',
  'foot.and': 'et',
  'foot.fr': '(en français)',
  'foot.en': '(en anglais)',
  'foot.backupOne': '· questions intégrées en secours',
  'foot.backupAll': '· questions intégrées en secours',
};

// French typography: the space before ? ! : ; % » and after « never breaks a line.
export function frenchPunctuation(s) {
  return s.replace(/ ([?!:;%»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
}

export const STRINGS = { en: EN, fr: Object.fromEntries(Object.entries(FR).map(([k, v]) => [k, frenchPunctuation(v)])) };

export function pickLang(tag) {
  return String(tag || '').toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

// t(lang, key, vars): fills {placeholders}. With a numeric vars.count it uses key_one or
// key_other when they exist (French counts 0 and 1 as singular).
export function t(lang, key, vars = {}) {
  const table = STRINGS[lang] || STRINGS.en;
  let k = key;
  if (typeof vars.count === 'number') {
    const one = lang === 'fr' ? vars.count < 2 : vars.count === 1;
    if ((key + (one ? '_one' : '_other')) in table) k = key + (one ? '_one' : '_other');
  }
  const s = table[k];
  if (s == null) return key;
  return s.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
}

export function ordinal(lang, n) {
  if (lang === 'fr') return n === 1 ? '1er' : n + 'e';
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function fmt(lang, n) {
  return Number(n || 0).toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US');
}
