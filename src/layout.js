// Structure du serveur Neovv : rôles, catégories, salons, permissions.
// Rien ici ne dépend de Discord : /setup lit ce fichier et construit le serveur.

export const BRAND = 0x22d3ee; // cyan Neovv
export const SITE = 'https://neovvdev.github.io';
export const OWNER_TAG = 'y._.okoso';

// Permissions Discord (bits)
export const P = {
  CREATE_INVITE: 1n << 0n, KICK: 1n << 1n, BAN: 1n << 2n, ADMIN: 1n << 3n,
  MANAGE_CHANNELS: 1n << 4n, MANAGE_GUILD: 1n << 5n, ADD_REACTIONS: 1n << 6n,
  VIEW_AUDIT_LOG: 1n << 7n, STREAM: 1n << 9n, VIEW: 1n << 10n, SEND: 1n << 11n,
  MANAGE_MESSAGES: 1n << 13n, EMBED_LINKS: 1n << 14n, ATTACH: 1n << 15n,
  HISTORY: 1n << 16n, MENTION_EVERYONE: 1n << 17n, EXTERNAL_EMOJIS: 1n << 18n,
  CONNECT: 1n << 20n, SPEAK: 1n << 21n, MUTE: 1n << 22n, DEAFEN: 1n << 23n,
  MOVE: 1n << 24n, VAD: 1n << 25n, CHANGE_NICK: 1n << 26n, MANAGE_NICKS: 1n << 27n,
  MANAGE_ROLES: 1n << 28n, MANAGE_WEBHOOKS: 1n << 29n, USE_COMMANDS: 1n << 31n,
  MANAGE_THREADS: 1n << 34n, PUBLIC_THREADS: 1n << 35n, PRIVATE_THREADS: 1n << 36n,
  SEND_IN_THREADS: 1n << 38n, TIMEOUT: 1n << 40n, VOICE_MESSAGES: 1n << 46n,
};
const sum = (...a) => a.reduce((x, y) => x | y, 0n);

const MEMBER_BASE = sum(P.VIEW, P.SEND, P.HISTORY, P.ADD_REACTIONS, P.EMBED_LINKS, P.ATTACH,
  P.EXTERNAL_EMOJIS, P.USE_COMMANDS, P.SEND_IN_THREADS, P.CONNECT, P.SPEAK, P.VAD, P.STREAM,
  P.CHANGE_NICK, P.VOICE_MESSAGES);
const STAFF_PERMS = sum(MEMBER_BASE, P.KICK, P.TIMEOUT, P.MANAGE_MESSAGES, P.MANAGE_THREADS,
  P.MANAGE_NICKS, P.MUTE, P.DEAFEN, P.MOVE, P.VIEW_AUDIT_LOG, P.MENTION_EVERYONE, P.CREATE_INVITE);

// Rôles, du plus haut au plus bas
export const ROLES = [
  { key: 'founder', name: '👑 Fondateur', color: 0x22d3ee, hoist: true, perms: P.ADMIN },
  { key: 'staff', name: '🛡️ Staff', color: 0x60a5fa, hoist: true, perms: STAFF_PERMS },
  { key: 'partner', name: '🤝 Partenaire', color: 0xa78bfa, hoist: true, perms: MEMBER_BASE },
  { key: 'client', name: '💎 Client', color: 0x34d399, hoist: true, perms: MEMBER_BASE },
  { key: 'member', name: '✅ Membre', color: 0x9ca3af, hoist: false, perms: MEMBER_BASE },
  // Notifications (question « Prends tes notifs »)
  { key: 'n_annonces', name: '🔔 Annonces', group: 'notif', label: 'Annonces', desc: 'Les nouveautés importantes', emoji: '🔔', ch: 'annonces' },
  { key: 'n_maj', name: '🚧 Mises à jour', group: 'notif', label: 'Mises à jour', desc: 'Les changements du serveur et des services', emoji: '🚧', ch: 'maj' },
  { key: 'n_giveaway', name: '🎉 Giveaways', group: 'notif', label: 'Giveaways', desc: 'Les concours et cadeaux', emoji: '🎉', ch: 'giveaways' },
  { key: 'n_events', name: '🎮 Events', group: 'notif', label: 'Events', desc: 'Lives, concours de création, game jams', emoji: '🎮', ch: 'events' },
  { key: 'n_free', name: '🎁 Free', group: 'notif', label: 'Free Neovv', desc: 'Les nouveaux modèles gratuits', emoji: '🎁', ch: 'free' },
  { key: 'n_dispo', name: '📢 Dispos', group: 'notif', label: 'Disponibilités', desc: 'Quand des places de commande se libèrent', emoji: '📢', ch: 'commander' },
  // Métiers (question « Quel est ton métier ? »), chacun ouvre son salon
  { key: 'm_scripteur', name: '💻 Scripteur', group: 'metier', label: 'Scripteur', desc: 'Luau, systèmes de jeu', emoji: '💻', ch: 'j_scripteurs' },
  { key: 'm_builder', name: '🏗️ Builder', group: 'metier', label: 'Builder', desc: 'Maps et décors', emoji: '🏗️', ch: 'j_builders' },
  { key: 'm_modeleur', name: '🧊 Modeleur 3D', group: 'metier', label: 'Modeleur 3D', desc: 'Blender, meshes, props', emoji: '🧊', ch: 'j_modeleurs' },
  { key: 'm_ui', name: '🖼️ UI Designer', group: 'metier', label: 'UI Designer', desc: 'Interfaces et icônes', emoji: '🖼️', ch: 'j_ui' },
  { key: 'm_graphiste', name: '🎨 Graphiste', group: 'metier', label: 'Graphiste', desc: 'Logos, miniatures, bannières', emoji: '🎨', ch: 'j_graphistes' },
  { key: 'm_monteur', name: '🎬 Monteur', group: 'metier', label: 'Monteur / Motion', desc: 'Montage vidéo et motion design', emoji: '🎬', ch: 'j_monteurs' },
  { key: 'm_web', name: '🌐 Dev Web', group: 'metier', label: 'Développeur web', desc: 'Sites et applications', emoji: '🌐', ch: 'j_web' },
  { key: 'm_discord', name: '🤖 Dev Discord', group: 'metier', label: 'Développeur Discord', desc: 'Bots et serveurs', emoji: '🤖', ch: 'j_discord' },
];
// Anciens rôles supprimés par /setup s'ils existent encore
export const OLD_ROLES = ['i_roblox', 'i_discord', 'i_web', 'i_design'];

// Préréglages de permissions par salon. "everyone" = @everyone.
// allow/deny en BigInt ; résolus en ids au moment du /setup.
const RO = sum(P.SEND, P.PUBLIC_THREADS, P.PRIVATE_THREADS);
export const PRESETS = {
  // visible par tous, même avant d'accepter le règlement
  public_ro: [
    { who: 'everyone', allow: sum(P.VIEW, P.HISTORY), deny: sum(RO, P.ADD_REACTIONS) },
    { who: 'staff', allow: sum(P.SEND, P.MANAGE_MESSAGES) },
  ],
  public_react: [
    { who: 'everyone', allow: sum(P.VIEW, P.HISTORY, P.ADD_REACTIONS), deny: RO },
    { who: 'staff', allow: sum(P.SEND, P.MANAGE_MESSAGES) },
  ],
  // salons ouverts à tous (l'écran d'accueil de Discord l'exige)
  members: [
    { who: 'everyone', allow: sum(P.VIEW, P.SEND, P.HISTORY, P.ADD_REACTIONS, P.ATTACH, P.EMBED_LINKS, P.SEND_IN_THREADS) },
    { who: 'staff', allow: sum(P.VIEW, P.SEND, P.MANAGE_MESSAGES) },
  ],
  members_ro: [
    { who: 'everyone', allow: sum(P.VIEW, P.HISTORY, P.ADD_REACTIONS), deny: RO },
    { who: 'staff', allow: sum(P.VIEW, P.SEND, P.MANAGE_MESSAGES) },
  ],
  // forum : seul le staff crée des posts, les membres peuvent répondre dedans
  forum_reply: [
    { who: 'everyone', allow: sum(P.VIEW, P.HISTORY, P.ADD_REACTIONS, P.SEND_IN_THREADS), deny: P.SEND },
    { who: 'staff', allow: sum(P.VIEW, P.SEND, P.SEND_IN_THREADS, P.MANAGE_THREADS, P.MANAGE_MESSAGES) },
  ],
  forum_ro: [
    { who: 'everyone', allow: sum(P.VIEW, P.HISTORY, P.ADD_REACTIONS), deny: sum(P.SEND, P.SEND_IN_THREADS) },
    { who: 'staff', allow: sum(P.VIEW, P.SEND, P.SEND_IN_THREADS, P.MANAGE_THREADS, P.MANAGE_MESSAGES) },
  ],
  // forum ouvert : tout le monde peut créer un post et répondre
  forum_open: [
    { who: 'everyone', allow: sum(P.VIEW, P.SEND, P.SEND_IN_THREADS, P.HISTORY, P.ADD_REACTIONS, P.ATTACH, P.EMBED_LINKS) },
    { who: 'staff', allow: sum(P.VIEW, P.SEND, P.SEND_IN_THREADS, P.MANAGE_THREADS, P.MANAGE_MESSAGES) },
  ],
  members_voice: [
    { who: 'everyone', allow: sum(P.VIEW, P.CONNECT, P.SPEAK, P.STREAM, P.VAD) },
    { who: 'staff', allow: sum(P.VIEW, P.CONNECT, P.SPEAK, P.MUTE, P.MOVE) },
  ],
  clients: [
    { who: 'everyone', deny: P.VIEW },
    { who: 'client', allow: sum(P.VIEW, P.SEND, P.HISTORY, P.ADD_REACTIONS, P.ATTACH, P.EMBED_LINKS) },
    { who: 'staff', allow: sum(P.VIEW, P.SEND, P.MANAGE_MESSAGES) },
  ],
  clients_voice: [
    { who: 'everyone', deny: P.VIEW },
    { who: 'client', allow: sum(P.VIEW, P.CONNECT, P.SPEAK, P.STREAM, P.VAD) },
    { who: 'staff', allow: sum(P.VIEW, P.CONNECT, P.SPEAK, P.MOVE) },
  ],
  staff: [
    { who: 'everyone', deny: P.VIEW },
    { who: 'staff', allow: sum(P.VIEW, P.SEND, P.HISTORY, P.ATTACH, P.EMBED_LINKS, P.CONNECT, P.SPEAK) },
  ],
  hidden: [
    { who: 'everyone', deny: P.VIEW },
    { who: 'staff', allow: sum(P.VIEW, P.SEND, P.HISTORY, P.ATTACH, P.MANAGE_MESSAGES) },
  ],
};

// Types de salons Discord
export const T = { TEXT: 0, VOICE: 2, CATEGORY: 4, ANNOUNCE: 5, FORUM: 15 };

// "community: true" = nécessite le mode Communauté (créé après son activation)
export const CATEGORIES = [
  { key: 'c_infos', name: '➜ Infos', preset: 'public_ro', channels: [
    { key: 'bienvenue', name: '👋・bienvenue', preset: 'public_react', topic: 'Les nouveaux arrivants.' },
    { key: 'au_revoir', name: '🚪・au-revoir', preset: 'public_react', topic: 'Les membres qui quittent le serveur.' },
    { key: 'reglement', name: '📖・règlement', preset: 'public_ro', topic: 'Les règles du serveur.' },
    { key: 'infos', name: 'ℹ️・infos', preset: 'public_ro', topic: 'Qui je suis, ce que je fais, les liens utiles.' },
    { key: 'roles', name: '🎭・rôles', preset: 'public_ro', topic: 'Choisis tes notifications et ton métier.' },
  ] },
  { key: 'c_annonces', name: '➜ Annonces', preset: 'public_ro', channels: [
    { key: 'annonces', name: '📢・annonces', type: T.ANNOUNCE, community: true, preset: 'public_react', topic: 'Les annonces officielles de Neovv.' },
    { key: 'offre', name: '🎟️・services-contre-invitations', preset: 'public_ro', topic: 'Offre de la semaine : invite des personnes et échange tes invitations contre un service gratuit.' },
    { key: 'maj', name: '🚧・mises-à-jour', type: T.ANNOUNCE, community: true, preset: 'public_react', topic: 'Les changements du serveur, des services et des modèles.' },
    { key: 'giveaways', name: '🎉・giveaways', preset: 'public_react', topic: 'Les concours et cadeaux.' },
    { key: 'events', name: '🎮・events', preset: 'public_react', topic: 'Lives, concours de création, game jams.' },
  ] },
  { key: 'c_services', name: '➜ Services', preset: 'members_ro', channels: [
    { key: 'services', name: '💼・services', preset: 'members_ro', topic: 'Ce que je propose, les tarifs et le déroulement.' },
    { key: 'realisations', name: '🖼️・réalisations', type: T.FORUM, community: true, preset: 'forum_ro', topic: 'Mes projets terminés.', tags: ['Roblox', 'Discord', 'Web', 'Graphisme', 'Portfolio'] },
    { key: 'avis', name: '⭐・avis', preset: 'members_ro', topic: 'Les avis des clients. Clients : utilisez /avis.' },
    { key: 'faq', name: '❓・faq', preset: 'members_ro', topic: 'Les questions les plus fréquentes.' },
  ] },
  { key: 'c_commandes', name: '➜ Commandes', preset: 'members_ro', channels: [
    { key: 'commander', name: '🛒・commander', preset: 'members_ro', topic: 'Passer commande ou demander un devis gratuit.' },
    { key: 'portfolio', name: '🌐・création-portfolio', preset: 'members_ro', topic: 'Je crée ton portfolio en ligne.' },
    { key: 'espace_clients', name: '💎・espace-clients', preset: 'clients', topic: 'Espace réservé aux clients.' },
    { key: 'reunion', name: '🔊 Réunion client', type: T.VOICE, preset: 'clients_voice' },
  ] },
  { key: 'c_free', name: '➜ Free Neovv', preset: 'members_ro', channels: [
    { key: 'free', name: '🎁・free-neovv', type: T.FORUM, community: true, preset: 'forum_reply', topic: 'Des modèles gratuits à utiliser librement. Lis les conditions dans le post épinglé.', tags: ['GUI', 'Script', 'Bot Discord', 'Site web', 'Graphisme'] },
    { key: 'demandes_free', name: '🙋・demandes-free', preset: 'members', slowmode: 3600, topic: 'Une idée de modèle gratuit ? Propose-la ici (1 message par heure).' },
  ] },
  { key: 'c_forums', name: '➜ Forums', preset: 'members', channels: [
    { key: 'collabs', name: '🤝・collabs', type: T.FORUM, community: true, preset: 'forum_open', topic: 'Trouve des partenaires pour tes projets ou propose les tiens. Lis le post épinglé avant de publier.', tags: ['Je cherche', 'Je propose', 'Rémunéré', 'Bénévole', 'Roblox', 'Discord', 'Web'] },
    { key: 'cours', name: '📚・cours', type: T.FORUM, community: true, preset: 'forum_open', topic: 'Tutoriels, astuces et ressources pour progresser.', tags: ['Luau', 'Discord.js', 'Web', 'Blender', 'Graphisme', 'Débutant', 'Avancé'] },
    { key: 'creations', name: '🎨・créations', type: T.FORUM, community: true, preset: 'forum_open', topic: 'Montre ce que tu fais et reçois des retours.', tags: ['Roblox', 'GUI', '3D', 'Script', 'Graphisme', 'Web', 'Montage'] },
    { key: 'entraide', name: '🆘・entraide', type: T.FORUM, community: true, preset: 'forum_open', topic: 'Une question, un bug ? La communauté t\'aide.', tags: ['Luau', 'Discord', 'Web', '3D', 'Graphisme', 'Résolu'] },
    { key: 'offres', name: '💼・offres', type: T.FORUM, community: true, preset: 'forum_open', topic: 'Offres de missions et recherches de travail. Paiements à tes risques : vérifie toujours avant.', tags: ['Recrutement', 'Je cherche du travail', 'Rémunéré', 'Robux', 'Euros'] },
  ] },
  { key: 'c_metiers', name: '➜ Métiers', preset: 'members', channels: [
    { key: 'j_scripteurs', name: '💻・scripteurs', preset: 'members', topic: 'Luau, systèmes de jeu, optimisation.' },
    { key: 'j_builders', name: '🏗️・builders', preset: 'members', topic: 'Maps, décors, level design.' },
    { key: 'j_modeleurs', name: '🧊・modeleurs-3d', preset: 'members', topic: 'Blender, meshes, props, rigging.' },
    { key: 'j_ui', name: '🖼️・ui-designers', preset: 'members', topic: 'Interfaces, icônes, UX.' },
    { key: 'j_graphistes', name: '🎨・graphistes', preset: 'members', topic: 'Logos, miniatures, bannières.' },
    { key: 'j_monteurs', name: '🎬・monteurs', preset: 'members', topic: 'Montage vidéo et motion design.' },
    { key: 'j_web', name: '🌐・dev-web', preset: 'members', topic: 'Sites, front, back.' },
    { key: 'j_discord', name: '🤖・dev-discord', preset: 'members', topic: 'Bots et serveurs Discord.' },
  ] },
  { key: 'c_communaute', name: '➜ Communauté', preset: 'members', channels: [
    { key: 'general', name: '💬・général', preset: 'members', topic: 'Discussion générale.' },
    { key: 'presentations', name: '🙌・présentations', preset: 'members', slowmode: 300, topic: 'Présente-toi : ton pseudo, ce que tu fais, ce que tu cherches.' },
    { key: 'bots', name: '🤖・commandes-bots', preset: 'members', topic: 'Les commandes des bots, c\'est ici.' },
    { key: 'suggestions', name: '💡・suggestions', preset: 'members', slowmode: 60, topic: 'Une idée pour le serveur ou les services ? Dis-le ici.' },
    { key: 'vocal', name: '🔊 Vocal', type: T.VOICE, preset: 'members_voice' },
    { key: 'chill', name: '🎧 Chill', type: T.VOICE, preset: 'members_voice' },
  ] },
  { key: 'c_support', name: '➜ Support', preset: 'members_ro', channels: [
    { key: 'support', name: '🎫・support', preset: 'members_ro', topic: 'Une question, un problème, un partenariat ? Ouvre un ticket.' },
  ] },
  { key: 'c_tickets', name: '➜ Tickets', preset: 'hidden', channels: [] },
  { key: 'c_staff', name: '➜ Staff', preset: 'staff', channels: [
    { key: 'notifs', name: '🔔・notifications', preset: 'staff', topic: 'Nouvelles commandes, demandes du site et tickets.' },
    { key: 'suivi_inv', name: '📊・suivi-invitations', preset: 'staff', topic: 'Qui a fait venir qui : classement et détail de chaque arrivée et départ (offre services contre invitations).' },
    { key: 'logs_tickets', name: '📋・logs-tickets', preset: 'staff', topic: 'Ouvertures, fermetures et transcriptions des tickets.' },
    { key: 'logs_mod', name: '🛡️・logs-modération', preset: 'staff', topic: 'Alertes AutoMod et bots de sécurité.' },
    { key: 'staff_chat', name: '💬・staff', preset: 'staff', topic: 'Discussion du staff.' },
    { key: 'staff_vocal', name: '🔊 Réunion staff', type: T.VOICE, preset: 'staff' },
  ] },
];

// Types de tickets : emoji du salon, libellé, champs du formulaire (5 max)
export const TICKETS = {
  commande: { emoji: '🛒', label: 'Commande', color: 0x22d3ee, intro: 'Merci pour ta commande ! Je relis ton brief et je reviens vers toi avec un prix et un délai. Le travail démarre après l\'acompte de 40 %.', fields: [
    { id: 'type', label: 'Type de projet', style: 1, placeholder: 'Système Roblox, bot Discord, site web, logo…', max: 80 },
    { id: 'desc', label: 'Description du projet', style: 2, placeholder: 'Explique ce que tu veux, le plus précisément possible.', max: 1500 },
    { id: 'budget', label: 'Budget', style: 1, placeholder: 'Ex : 60 €, 3 000 Robux…', max: 60 },
    { id: 'delai', label: 'Délai souhaité', style: 1, placeholder: 'Ex : 2 semaines, flexible…', max: 60 },
    { id: 'refs', label: 'Références ou liens (facultatif)', style: 2, required: false, placeholder: 'Images, exemples, jeux, sites…', max: 800 },
  ] },
  devis: { emoji: '💬', label: 'Devis', color: 0x60a5fa, intro: 'Merci ! Je regarde ta demande et je te réponds avec un devis gratuit et sans engagement.', fields: [
    { id: 'type', label: 'Type de projet', style: 1, placeholder: 'Système Roblox, bot Discord, site web, logo…', max: 80 },
    { id: 'desc', label: 'Ce que tu veux faire', style: 2, max: 1500 },
    { id: 'budget', label: 'Budget estimé (facultatif)', style: 1, required: false, max: 60 },
    { id: 'delai', label: 'Délai (facultatif)', style: 1, required: false, max: 60 },
  ] },
  portfolio: { emoji: '🌐', label: 'Portfolio', color: 0xa78bfa, intro: 'Merci ! Je regarde ce que tu veux mettre en avant et je te propose une maquette et un prix.', fields: [
    { id: 'who', label: 'Ton pseudo et ton activité', style: 1, placeholder: 'Ex : Nova, scripteur Roblox', max: 100 },
    { id: 'content', label: 'Ce que tu veux montrer', style: 2, placeholder: 'Projets, compétences, services, contact…', max: 1200 },
    { id: 'style', label: 'Style souhaité (facultatif)', style: 2, required: false, placeholder: 'Sombre, coloré, minimaliste, exemples de sites…', max: 600 },
    { id: 'links', label: 'Liens (facultatif)', style: 2, required: false, placeholder: 'Tes réseaux, tes projets…', max: 600 },
    { id: 'budget', label: 'Budget (facultatif)', style: 1, required: false, max: 60 },
  ] },
  question: { emoji: '❓', label: 'Question', color: 0x9ca3af, intro: 'Merci, je te réponds dès que possible.', fields: [
    { id: 'sujet', label: 'Sujet', style: 1, max: 100 },
    { id: 'desc', label: 'Ta question', style: 2, max: 1500 },
  ] },
  probleme: { emoji: '🛠️', label: 'Problème', color: 0xf87171, intro: 'Merci, je regarde le problème au plus vite.', fields: [
    { id: 'produit', label: 'Concerne quoi ?', style: 1, placeholder: 'Une commande, un modèle gratuit, le serveur…', max: 100 },
    { id: 'desc', label: 'Décris le problème', style: 2, max: 1500 },
  ] },
  partenariat: { emoji: '🤝', label: 'Partenariat', color: 0xa78bfa, intro: 'Merci pour ta proposition, je l\'étudie et je te réponds ici.', fields: [
    { id: 'projet', label: 'Ton serveur ou projet', style: 1, max: 100 },
    { id: 'lien', label: 'Lien d\'invitation ou site', style: 1, max: 200 },
    { id: 'desc', label: 'Ta proposition', style: 2, max: 1200 },
  ] },
  signalement: { emoji: '🚨', label: 'Signalement', color: 0xf59e0b, intro: 'Merci pour ton signalement. Il reste confidentiel.', fields: [
    { id: 'qui', label: 'Membre concerné', style: 1, placeholder: 'Pseudo ou identifiant', max: 100 },
    { id: 'desc', label: 'Ce qui s\'est passé', style: 2, max: 1500 },
    { id: 'preuves', label: 'Preuves (facultatif)', style: 2, required: false, placeholder: 'Liens vers des captures, messages…', max: 600 },
  ] },
};

// Règles AutoMod natives de Discord, créées par /setup
export const AUTOMOD = [
  { name: 'Neovv · Mots interdits', trigger_type: 4, trigger_metadata: { presets: [1, 2, 3] }, actions: ['block'] },
  { name: 'Neovv · Mentions de masse', trigger_type: 5, trigger_metadata: { mention_total_limit: 5, mention_raid_protection_enabled: true }, actions: ['block', 'alert', 'timeout'] },
  { name: 'Neovv · Spam', trigger_type: 3, trigger_metadata: {}, actions: ['block', 'alert'] },
  { name: 'Neovv · Pub et invitations', trigger_type: 1, trigger_metadata: { keyword_filter: ['*discord.gg/*', '*discord.com/invite/*', '*discordapp.com/invite/*'] }, actions: ['block', 'alert'] },
];

// Écran d'accueil de Discord (Onboarding) : salons affichés à tous par défaut.
// Les salons métiers s'ajoutent selon les réponses à la question « Quel est ton métier ? »
export const ONBOARDING_DEFAULTS = ['bienvenue', 'reglement', 'infos', 'roles', 'annonces', 'offre', 'maj', 'giveaways', 'events',
  'services', 'realisations', 'avis', 'faq', 'commander', 'portfolio', 'free', 'demandes_free',
  'collabs', 'cours', 'creations', 'entraide', 'offres', 'general', 'presentations', 'bots', 'suggestions', 'support', 'vocal', 'chill'];
