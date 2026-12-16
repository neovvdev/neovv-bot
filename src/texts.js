// Messages fixes postés par /setup (règlement, infos, panneaux…)
import { BRAND, SITE, OWNER_TAG, ROLES, TICKETS } from './layout.js';

const FOOT = { text: 'Neovv · neovvdev.github.io' };
const ch = (id) => (id ? `<#${id}>` : '#salon');
const link = (label, url, emoji) => ({ type: 2, style: 5, label, url, ...(emoji ? { emoji: { name: emoji } } : {}) });
const row = (...components) => ({ type: 1, components });

// ---------- Offre de la semaine : services gratuits contre des invitations ----------
// Dates en UTC : du 16 décembre 2026 au 23 décembre 2026 à 23 h 59 (heure de Paris)
export const OFFER = {
  start: '2026-12-15T23:00:00Z',
  end: '2026-12-23T22:59:00Z',
  minAccountDays: 7,
  services: [
    { id: 'modele3d', label: 'Modélisation 3D', emoji: '🧊', cost: 30 },
    { id: 'vfx', label: 'VFX', emoji: '✨', cost: 15 },
    { id: 'sfx', label: 'SFX', emoji: '🔊', cost: 10 },
    { id: 'anim', label: 'Animations', emoji: '🎞️', cost: 20 },
    { id: 'uiux', label: 'UI/UX Design', emoji: '📱', cost: 25 },
    { id: 'logo', label: 'Logo', emoji: '🎨', cost: 15 },
    { id: 'icone', label: 'Icône Roblox', emoji: '🔷', cost: 10 },
    { id: 'miniature', label: 'Miniature Roblox', emoji: '🖼️', cost: 15 },
    { id: 'build', label: 'Building / Mapping', emoji: '🏗️', cost: 40 },
    { id: 'texture', label: 'Texturing', emoji: '🧱', cost: 10 },
    { id: 'assets', label: "Création d'assets", emoji: '📦', cost: 20 },
    { id: 'perso', label: 'Projet personnalisé', emoji: '🛠️', cost: null },
  ],
};
const unix = (iso) => Math.floor(Date.parse(iso) / 1000);
export const costText = (s) => (s.cost ? `${s.cost} invitations` : 'selon la complexité');

// ctx = { guildId, ch: {key: id}, roles: {key: id} }
export function panels(ctx) {
  const c = ctx.ch;
  const go = (key) => `https://discord.com/channels/${ctx.guildId}/${c[key]}`;
  const opts = (group) => ROLES.filter((r) => r.group === group).map((r) => ({ label: r.label, value: r.key, description: r.desc, emoji: { name: r.emoji } }));

  return {
    reglement: {
      embeds: [{
        color: BRAND,
        title: '📖 Règlement du serveur',
        description: [
          'Bienvenue sur le serveur de **Neovv**. Pour garder un endroit agréable et professionnel, merci de respecter ces règles.',
          '',
          '**1. Respect** — Pas d\'insultes, de harcèlement, de discrimination ni de propos haineux.',
          '**2. Pas de spam** — Pas de flood, de messages répétés ni de mentions abusives.',
          '**3. Pas de pub** — Aucune publicité ni invitation vers d\'autres serveurs sans accord (voir les partenariats dans ' + ch(c.support) + ').',
          '**4. Contenu correct** — Aucun contenu choquant, NSFW, illégal ou piraté.',
          '**5. Les bons salons** — Chaque salon a son rôle : commandes dans ' + ch(c.commander) + ', aide dans ' + ch(c.support) + '.',
          '**6. Pas de MP non sollicités** — Ne démarche pas les membres en privé.',
          '**7. Arnaques** — Les paiements se font uniquement avec Neovv, dans un ticket. Neovv ne te demandera jamais tes identifiants.',
          '**8. Discord** — Les [Conditions d\'utilisation](https://discord.com/terms) et les [Règles de la communauté](https://discord.com/guidelines) de Discord s\'appliquent.',
          '',
          'Le staff peut avertir, rendre muet, exclure ou bannir en cas de non-respect.',
          '',
          'En rejoignant le serveur, tu as accepté ce règlement.',
        ].join('\n'),
        footer: FOOT,
      }],
      components: [],
    },

    infos: {
      embeds: [{
        color: BRAND,
        title: 'ℹ️ Neovv',
        description: [
          'Développeur freelance : **Roblox**, **Discord**, **sites web** et **graphisme**.',
          '',
          '🎮 Scripts et systèmes Roblox (Luau), interfaces, maps',
          '🤖 Bots et serveurs Discord sur mesure',
          '🌐 Sites vitrines et portfolios',
          '🎨 Logos, bannières, motion design et montage',
          '',
          '**Par où commencer ?**',
          `• Les services et le déroulement : ${ch(c.services)}`,
          `• Passer commande ou demander un devis : ${ch(c.commander)}`,
          `• Faire créer ton portfolio : ${ch(c.portfolio)}`,
          `• Les modèles gratuits : ${ch(c.free)}`,
          `• Trouver des collabs, des cours ou de l'aide : ${ch(c.collabs)} ${ch(c.cours)} ${ch(c.entraide)}`,
          `• Une question : ${ch(c.support)}`,
          '',
          `Discord : **${OWNER_TAG}**`,
        ].join('\n'),
        image: { url: 'https://raw.githubusercontent.com/neovvdev/neovv-bot/main/assets/banniere-serveur.png' },
        footer: FOOT,
      }],
      components: [row(link('Portfolio', SITE, '🌐'), link('Commander', go('commander'), '🛒'))],
    },

    roles: {
      embeds: [{
        color: BRAND,
        title: '🎭 Tes rôles',
        description: 'Choisis les notifications que tu veux recevoir et ton métier. Ton métier t\'ouvre son salon dans la catégorie Métiers. Tu peux changer quand tu veux : sélectionne ou désélectionne, puis valide.',
        footer: FOOT,
      }],
      components: [
        row({ type: 3, custom_id: 'roles:notif', placeholder: '🔔 Mes notifications', min_values: 0, max_values: opts('notif').length, options: opts('notif') }),
        row({ type: 3, custom_id: 'roles:metier', placeholder: '🧰 Mon métier', min_values: 0, max_values: opts('metier').length, options: opts('metier') }),
      ],
    },

    services: {
      embeds: [{
        color: BRAND,
        title: '💼 Services',
        description: [
          '**🎮 Roblox** — systèmes en Luau (combat, inventaire, boutique, sauvegardes…), interfaces PC et mobile, maps.',
          '**🤖 Discord** — bots sur mesure (tickets, modération, économie, commandes slash…) et serveurs complets.',
          '**🌐 Web** — sites vitrines et portfolios rapides, adaptés au mobile.',
          '**🎨 Graphisme** — logos, bannières, miniatures, intros animées, montage vidéo.',
        ].join('\n'),
        fields: [
          { name: '💰 Tarifs', value: 'Sur devis, selon la taille du projet. Le devis est **gratuit** et sans engagement.' },
          { name: '💳 Paiement', value: '**40 % d\'acompte** au démarrage, le reste à la livraison.' },
          { name: '📦 Déroulement', value: `1. Tu envoies ta demande dans ${ch(c.commander)}\n2. Je te réponds avec un prix et un délai\n3. Acompte, puis je commence\n4. Livraison, paiement du reste, et le rôle 💎 Client` },
        ],
        footer: FOOT,
      }],
      components: [row(link('Commander', go('commander'), '🛒'), link('Voir le portfolio', SITE, '🌐'))],
    },

    avis: {
      embeds: [{
        color: BRAND,
        title: '⭐ Avis clients',
        description: 'Tu as travaillé avec Neovv ? Laisse ton avis avec la commande **/avis**. Elle est réservée aux membres qui ont le rôle 💎 Client.',
        footer: FOOT,
      }],
    },

    faq: {
      embeds: [{
        color: BRAND,
        title: '❓ Questions fréquentes',
        fields: [
          { name: 'Combien ça coûte ?', value: 'Chaque projet est sur devis. Demande-le gratuitement dans ' + ch(c.commander) + '.' },
          { name: 'Comment je paie ?', value: '40 % d\'acompte au démarrage, le reste à la livraison. Le moyen de paiement se voit dans ton ticket.' },
          { name: 'Combien de temps ça prend ?', value: 'Ça dépend du projet. Le délai est annoncé avant de commencer.' },
          { name: 'Je peux demander des modifications ?', value: 'Oui, on en parle dans ton ticket pendant le projet.' },
          { name: 'Les modèles gratuits, je peux les utiliser comment ?', value: 'Librement dans tes projets, sans les revendre. Les conditions sont dans ' + ch(c.free) + '.' },
          { name: 'Tu parles anglais ?', value: 'Oui, français et anglais.' },
        ],
        footer: FOOT,
      }],
    },

    commander: {
      embeds: [{
        color: BRAND,
        title: '🛒 Commander',
        description: [
          'Choisis ce que tu veux faire. Un salon privé s\'ouvre entre toi et Neovv.',
          '',
          '🛒 **Passer commande** — ton projet est prêt, tu veux le lancer.',
          '💬 **Demander un devis** — tu veux d\'abord connaître le prix, gratuitement.',
          '',
          'Paiement : 40 % d\'acompte au démarrage, le reste à la livraison.',
        ].join('\n'),
        footer: FOOT,
      }],
      components: [row(
        { type: 2, style: 1, label: 'Passer commande', custom_id: 'ticket:commande', emoji: { name: '🛒' } },
        { type: 2, style: 2, label: 'Demander un devis', custom_id: 'ticket:devis', emoji: { name: '💬' } },
      )],
    },

    portfolio: {
      embeds: [{
        color: BRAND,
        title: '🌐 Création de portfolio',
        description: [
          'Tu veux un portfolio en ligne pour montrer ton travail ? Je le crée pour toi : design sur mesure, adapté au mobile, mis en ligne gratuitement sur GitHub Pages.',
          '',
          '**Inclus**',
          '• tes projets avec images et vidéos',
          '• tes compétences, tes services et un moyen de te contacter',
          '• un site rapide, à ton image',
          '',
          `Exemple : [neovvdev.github.io](${SITE})`,
          '',
          'Clique sur le bouton pour faire ta demande.',
        ].join('\n'),
        footer: FOOT,
      }],
      components: [row({ type: 2, style: 1, label: 'Demander mon portfolio', custom_id: 'ticket:portfolio', emoji: { name: '🌐' } }, link('Voir l\'exemple', SITE))],
    },

    espace_clients: {
      embeds: [{
        color: BRAND,
        title: '💎 Espace clients',
        description: 'Merci pour ta confiance ! Cet espace est réservé aux clients. Tu peux y discuter avec les autres clients, et laisser ton avis avec **/avis**.',
        footer: FOOT,
      }],
    },

    offre: {
      embeds: [{
        color: 0xf59e0b,
        title: '🎟️ Services gratuits contre des invitations',
        description: [
          `Jusqu'au <t:${unix(OFFER.end)}:F> (<t:${unix(OFFER.end)}:R>), invite des personnes sur le serveur et échange tes invitations contre un service **gratuit**.`,
          '',
          '**Comment ça marche**',
          '1️⃣ Clique sur **Mon lien d\'invitation** : le bot te donne ton lien personnel.',
          '2️⃣ Partage-le. Chaque personne qui rejoint avec ton lien compte pour toi.',
          '3️⃣ Quand tu as assez d\'invitations, clique sur **Réclamer un service** : un salon privé s\'ouvre avec moi.',
        ].join('\n'),
        fields: [
          { name: '🎁 Les services', value: OFFER.services.map((s) => `${s.emoji} **${s.label}** · ${costText(s)}`).join('\n') },
          { name: '📏 Les règles', value: [
            `• Une invitation compte si le compte a plus de ${OFFER.minAccountDays} jours et reste sur le serveur.`,
            '• Une personne qui avait déjà rejoint ne compte pas une 2e fois.',
            '• Si quelqu\'un quitte le serveur, son invitation est retirée.',
            '• Faux comptes ou échanges d\'invitations : offre annulée.',
            '• Un service à la fois. Le projet personnalisé se discute en salon privé.',
          ].join('\n') },
        ],
        footer: FOOT,
      }],
      components: [row(
        { type: 2, style: 1, label: 'Mon lien d\'invitation', custom_id: 'offre:link', emoji: { name: '🔗' } },
        { type: 2, style: 2, label: 'Mes invitations', custom_id: 'offre:count', emoji: { name: '📊' } },
        { type: 2, style: 3, label: 'Réclamer un service', custom_id: 'offre:claim', emoji: { name: '🎁' } },
      )],
    },

    demandes_free: {
      embeds: [{
        color: BRAND,
        title: '🙋 Demandes de modèles gratuits',
        description: `Propose ici une idée de modèle gratuit (GUI, script, bot, template…). Les idées les plus demandées seront publiées dans ${ch(c.free)}. Un message par heure.`,
        footer: FOOT,
      }],
    },

    giveaways: {
      embeds: [{
        color: BRAND,
        title: '🎉 Giveaways',
        description: `Les concours de Neovv sont publiés ici : modèles, commandes offertes, Robux… Pour être prévenu, prends le rôle 🎉 Giveaways dans ${ch(c.roles)}.\n\nUn seul compte par personne, les gagnants sont contactés uniquement ici ou en ticket.`,
        footer: FOOT,
      }],
    },

    events: {
      embeds: [{
        color: BRAND,
        title: '🎮 Events',
        description: `Lives, concours de création, game jams et sessions de questions-réponses. Les events apparaissent aussi en haut de la liste des salons, dans « Événements ». Pour être prévenu, prends le rôle 🎮 Events dans ${ch(c.roles)}.`,
        footer: FOOT,
      }],
    },

    presentations: {
      embeds: [{
        color: BRAND,
        title: '🙌 Présente-toi',
        description: 'Un message par personne, par exemple :\n\n**Pseudo :**\n**Ce que je fais :** scripteur, builder, graphiste…\n**Mes projets :**\n**Ce que je cherche :** une collab, apprendre, un client…\n**Liens :** portfolio, réseaux',
        footer: FOOT,
      }],
    },

    support: {
      embeds: [{
        color: BRAND,
        title: '🎫 Support',
        description: [
          'Choisis le type de demande dans le menu. Un salon privé s\'ouvre avec le staff.',
          '',
          '❓ **Question** — une question avant ou pendant un projet',
          '🛠️ **Problème** — un souci avec une commande ou un modèle',
          '🤝 **Partenariat** — proposer un partenariat',
          '🚨 **Signalement** — signaler un membre, en toute confidentialité',
          '',
          `Pour commander, c'est dans ${ch(c.commander)}.`,
        ].join('\n'),
        footer: FOOT,
      }],
      components: [row({ type: 3, custom_id: 'ticket:select', placeholder: 'Choisis le type de demande', options: ['question', 'probleme', 'partenariat', 'signalement'].map((k) => ({ label: TICKETS[k].label, value: k, emoji: { name: TICKETS[k].emoji } })) })],
    },
  };
}

// Premiers posts des forums (épinglés)
const pin = (title, lines) => ({ embeds: [{ color: BRAND, title, description: lines.join('\n'), footer: FOOT }] });
export const FORUM_POSTS = {
  free: { name: '📌 Conditions d\'utilisation des Free Neovv', message: pin('📌 Conditions d\'utilisation', [
    'Les modèles publiés ici sont **gratuits**. Tu peux :',
    '✅ les utiliser dans tes projets, même commerciaux',
    '✅ les modifier comme tu veux',
    '',
    'Tu ne peux pas :',
    '❌ les revendre ou les redistribuer tels quels',
    '❌ dire que tu les as créés',
    '',
    'Un crédit « Neovv » est apprécié mais pas obligatoire. Pour une version sur mesure, passe par le salon des commandes.',
  ]) },
  collabs: { name: '📌 Comment proposer une collab', message: pin('📌 Proposer une collab', [
    'Un post par projet. Mets le bon tag (**Je cherche** ou **Je propose**, **Rémunéré** ou **Bénévole**).',
    '',
    '**Modèle**',
    '**Projet :** de quoi il s\'agit',
    '**Je cherche :** scripteur, builder, graphiste…',
    '**Rémunération :** € / Robux / pourcentage / bénévole',
    '**Avancement :** idée, en cours, presque fini',
    '**Contact :** réponds au post ou en MP',
    '',
    'Pas d\'arnaque : rien n\'est payé d\'avance sans garantie. Un doute ? Ouvre un ticket signalement.',
  ]) },
  cours: { name: '📌 Partager un cours', message: pin('📌 Partager un cours', [
    'Un tutoriel, une astuce, une ressource utile ? Crée un post avec le bon tag (langage et niveau).',
    '',
    '• explique clairement, avec des exemples ou des captures',
    '• cite tes sources si ce n\'est pas de toi',
    '• pas de pub déguisée ni de contenu piraté',
  ]) },
  creations: { name: '📌 Partage tes créations', message: pin('📌 Partager tes créations', [
    'Montre ce que tu fais : maps, GUI, scripts, modèles 3D, logos, montages…',
    '',
    '• un post par création, avec des images ou une vidéo',
    '• dis ce que tu veux comme retour',
    '• les retours restent constructifs et respectueux',
  ]) },
  entraide: { name: '📌 Bien poser sa question', message: pin('📌 Bien poser sa question', [
    '1. Un titre clair : « Mon DataStore ne sauvegarde pas » plutôt que « aide svp »',
    '2. Ce que tu veux faire et ce qui se passe à la place',
    '3. Le code ou une capture de l\'erreur',
    '4. Ce que tu as déjà essayé',
    '',
    'Quand c\'est réglé, ajoute le tag **Résolu**.',
  ]) },
  offres: { name: '📌 Règles des offres', message: pin('📌 Règles des offres', [
    'Un post par offre, avec le bon tag (**Recrutement** ou **Je cherche du travail**).',
    '',
    '**Modèle**',
    '**Poste / compétences :**',
    '**Projet :**',
    '**Rémunération :** € ou Robux, montant ou fourchette',
    '**Délai :**',
    '**Contact :**',
    '',
    'Neovv n\'intervient pas dans les accords entre membres. Pour travailler avec Neovv, passe par le salon des commandes.',
  ]) },
};

export const WELCOME_SCREEN = (c) => ({
  enabled: true,
  description: 'Développement Roblox, Discord, web et graphisme.',
  welcome_channels: [
    { channel_id: c.reglement, description: 'Lis et accepte le règlement', emoji_name: '📖' },
    { channel_id: c.infos, description: 'Découvre Neovv', emoji_name: 'ℹ️' },
    { channel_id: c.commander, description: 'Passe commande ou demande un devis', emoji_name: '🛒' },
    { channel_id: c.free, description: 'Les modèles gratuits', emoji_name: '🎁' },
  ].filter((x) => x.channel_id),
});

// Animation des messages d'arrivée et de départ (hébergée sur le dépôt GitHub du bot)
export const WELCOME_GIF = 'https://raw.githubusercontent.com/neovvdev/neovv-bot/main/assets/bienvenue.gif';
const avatarOf = (u) => (u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=256` : `https://cdn.discordapp.com/embed/avatars/${(BigInt(u.id) >> 22n) % 6n}.png`);
const nth = (n) => (n === 1 ? '1ᵉʳ' : `${n}ᵉ`);

export function welcomeMessage(u, count, c, inviter) {
  return {
    content: `Bienvenue <@${u.id}> ! 👋`,
    allowed_mentions: { users: [u.id] },
    embeds: [{
      color: BRAND,
      author: { name: u.global_name || u.username, icon_url: avatarOf(u) },
      title: 'Bienvenue sur le serveur de Neovv !',
      description: [
        count ? `Tu es notre **${nth(count)} membre**, merci d'être là.` : 'Merci d\'être là.',
        '',
        `📖 Le règlement : ${ch(c.reglement)}`,
        `🎭 Tes notifs et ton métier : ${ch(c.roles)}`,
        `🙌 Présente-toi : ${ch(c.presentations)}`,
        `🛒 Commander : ${ch(c.commander)}`,
        ...(inviter ? ['', `🎟️ Invité par <@${inviter}>`] : []),
      ].join('\n'),
      thumbnail: { url: avatarOf(u) },
      image: { url: WELCOME_GIF },
      footer: FOOT,
      timestamp: new Date().toISOString(),
    }],
  };
}

export function goodbyeMessage(u, count) {
  return {
    allowed_mentions: { parse: [] },
    embeds: [{
      color: 0x6b7280,
      author: { name: u.global_name || u.username, icon_url: avatarOf(u) },
      title: 'Au revoir 👋',
      description: `**${u.global_name || u.username}** a quitté le serveur.${count ? ` Nous sommes maintenant **${count}**.` : ''}\nÀ bientôt peut-être !`,
      thumbnail: { url: avatarOf(u) },
      image: { url: WELCOME_GIF },
      footer: FOOT,
      timestamp: new Date().toISOString(),
    }],
  };
}

export const GUILD_DESCRIPTION = 'Développement Roblox, Discord, web et graphisme par Neovv.';

// Questions de l'écran d'accueil. ctx.roles = ids des rôles, ctx.ch = ids des salons
export function onboardingPrompts(ctx) {
  const r = ctx.roles, c = ctx.ch;
  const opt = (d) => ({ title: d.label, description: d.desc, emoji_name: d.emoji, role_ids: [r[d.key]].filter(Boolean), channel_ids: [c[d.ch]].filter(Boolean) });
  const group = (g) => ROLES.filter((d) => d.group === g).map(opt);
  return [
    { type: 0, title: 'Prends tes notifs', single_select: false, required: false, in_onboarding: true, options: group('notif') },
    { type: 0, title: 'Quel est ton métier ?', single_select: false, required: false, in_onboarding: true, options: group('metier') },
    { type: 0, title: '📖 Règlement', single_select: true, required: true, in_onboarding: true, options: [
      { title: 'J\'ai lu et j\'accepte le règlement', description: 'Obligatoire pour rejoindre le serveur', emoji_name: '✅', role_ids: [r.member].filter(Boolean), channel_ids: [c.reglement].filter(Boolean) },
    ] },
  ];
}
