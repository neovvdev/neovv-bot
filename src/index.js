// Bot Neovv — Cloudflare Worker (interactions HTTP, sans connexion permanente).
import { api, editOriginal, followup, verifySignature, norm, Budget, BudgetError } from './discord.js';
import { ROLES, OLD_ROLES, CATEGORIES, PRESETS, TICKETS, AUTOMOD, T, P, BRAND, ONBOARDING_DEFAULTS } from './layout.js';
import { panels, FORUM_POSTS, WELCOME_SCREEN, GUILD_DESCRIPTION, onboardingPrompts, OFFER, costText } from './texts.js';
import { getRecord, totals, personalLink, spend, refund, adjust, offerOver, refreshBoard, allRecords, boardPayload } from './invites.js';
import { ICON_PNG } from './assets.js';
import { Gateway } from './gateway.js';
import { handleSite, listRequests, requestsText } from './site.js';

export { Gateway };

const EPH = 64; // message visible uniquement par la personne
const BANNER_URL = 'https://raw.githubusercontent.com/neovvdev/neovv-bot/main/assets/banniere-serveur.png';
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
const reply = (content, extra = {}) => json({ type: 4, data: { content, flags: EPH, allowed_mentions: { parse: [] }, ...extra } });
const DEFER_EPH = () => json({ type: 5, data: { flags: EPH } });
const DEFER_UPDATE = () => json({ type: 6 });
const pad = (n) => String(n).padStart(4, '0');
const has = (perms, bit) => (BigInt(perms || 0) & bit) === bit;

// ---------- commandes slash ----------
const COMMANDS = [
  { name: 'setup', description: 'Construit ou met à jour le serveur Neovv', default_member_permissions: String(P.ADMIN), contexts: [0] },
  { name: 'avis', description: 'Laisser un avis (réservé aux clients)', contexts: [0] },
  { name: 'client', description: 'Donner le rôle Client à un membre', default_member_permissions: String(P.TIMEOUT), contexts: [0],
    options: [{ type: 6, name: 'membre', description: 'Le membre', required: true }] },
  { name: 'fermer', description: 'Fermer le ticket actuel', contexts: [0] },
  { name: 'ajouter', description: 'Ajouter un membre au ticket actuel', default_member_permissions: String(P.TIMEOUT), contexts: [0],
    options: [{ type: 6, name: 'membre', description: 'Le membre à ajouter', required: true }] },
  { name: 'demandes', description: 'Voir les demandes en attente (site et tickets)', default_member_permissions: String(P.TIMEOUT), contexts: [0] },
  { name: 'invitations', description: 'Tes invitations pour l\'offre services gratuits', contexts: [0], options: [
    { type: 6, name: 'membre', description: '(staff) Voir les invitations d\'un membre', required: false },
    { type: 4, name: 'ajuster', description: '(staff) Ajouter ou retirer des invitations à ce membre', required: false },
  ] },
];

async function registerCommands(env) {
  await api(env, null, 'PUT', `/applications/${env.DISCORD_APP_ID}/commands`, COMMANDS);
}

// ---------- configuration enregistrée (Cloudflare KV) ----------
export async function loadCfg(env, gid) {
  const raw = env.NEOVV_KV ? await env.NEOVV_KV.get(`cfg:${gid}`) : null;
  const cfg = raw ? JSON.parse(raw) : {};
  return { roles: {}, ch: {}, panels: {}, forum: {}, seq: 0, ...cfg };
}
export async function saveCfg(env, gid, cfg) {
  if (env.NEOVV_KV) await env.NEOVV_KV.put(`cfg:${gid}`, JSON.stringify(cfg));
}

function isStaff(member, cfg) {
  if (!member) return false;
  if (has(member.permissions, P.ADMIN) || has(member.permissions, P.MANAGE_GUILD)) return true;
  return (member.roles || []).some((r) => r === cfg.roles.staff || r === cfg.roles.founder);
}

// ---------- point d'entrée ----------
const gateway = (env) => env.GATEWAY.get(env.GATEWAY.idFromName('main'));

export default {
  // Toutes les 10 minutes : s'assure que la connexion aux arrivées/départs est active
  async scheduled(event, env, ctx) {
    if (env.GATEWAY) ctx.waitUntil(gateway(env).fetch('https://gateway/ensure').catch((e) => console.log('cron gateway', e.message)));
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/') return new Response('Neovv bot en ligne.');
    if (request.method === 'GET' && url.pathname === '/gateway' && env.GATEWAY) return gateway(env).fetch('https://gateway/ensure');
    if (url.pathname.startsWith('/auth/') || url.pathname.startsWith('/api/')) return handleSite(request, env, url);
    if (request.method !== 'POST' || url.pathname !== '/interactions') return new Response('Not found', { status: 404 });

    const { ok, body } = await verifySignature(request, env.DISCORD_PUBLIC_KEY);
    if (!ok) return new Response('Signature invalide', { status: 401 });
    const i = JSON.parse(body);

    if (i.type === 1) { // PING envoyé par Discord quand on enregistre l'adresse du bot
      ctx.waitUntil(registerCommands(env).catch((e) => console.log('register', e.message)));
      return json({ type: 1 });
    }
    if (!i.guild_id) return reply('Ce bot fonctionne uniquement sur un serveur.');

    try {
      if (i.type === 2) return await onCommand(i, env, ctx);
      if (i.type === 3) return await onComponent(i, env, ctx);
      if (i.type === 5) return await onModal(i, env, ctx);
    } catch (e) {
      console.log('interaction error', e.stack || e.message);
      return reply('❌ Une erreur est survenue. Réessaie dans un instant.');
    }
    return reply('Action inconnue.');
  },
};

// Exécute une tâche après la réponse, et prévient la personne en cas d'erreur
function later(ctx, env, i, fn) {
  ctx.waitUntil((async () => {
    try { await fn(); } catch (e) {
      console.log('task error', e.stack || e.message);
      const msg = e instanceof BudgetError ? 'Trop d\'actions d\'un coup, relance la commande.' : `❌ ${e.message.slice(0, 300)}`;
      await editOriginal(env, i.application_id, i.token, { content: msg, components: [] });
    }
  })());
}

// ---------- commandes ----------
async function onCommand(i, env, ctx) {
  const name = i.data.name;
  const cfg = await loadCfg(env, i.guild_id);

  if (name === 'setup') {
    later(ctx, env, i, () => runSetupStep(i, env, 0));
    return DEFER_EPH();
  }

  if (name === 'avis') {
    const ok = (i.member.roles || []).includes(cfg.roles.client) || isStaff(i.member, cfg);
    if (!ok) return reply('⭐ Les avis sont réservés aux membres qui ont le rôle 💎 Client.');
    return json({ type: 9, data: { custom_id: 'avis:submit', title: '⭐ Laisser un avis', components: [
      { type: 1, components: [{ type: 4, custom_id: 'note', label: 'Note sur 5', style: 1, min_length: 1, max_length: 1, placeholder: '5' }] },
      { type: 1, components: [{ type: 4, custom_id: 'projet', label: 'Type de projet', style: 1, max_length: 80, placeholder: 'Bot Discord, système Roblox, site…' }] },
      { type: 1, components: [{ type: 4, custom_id: 'texte', label: 'Ton avis', style: 2, min_length: 10, max_length: 800 }] },
    ] } });
  }

  if (name === 'client') {
    if (!isStaff(i.member, cfg)) return reply('Réservé au staff.');
    const uid = i.data.options[0].value;
    later(ctx, env, i, async () => {
      const b = new Budget(10);
      await api(env, b, 'PUT', `/guilds/${i.guild_id}/members/${uid}/roles/${cfg.roles.client}`, undefined, { reason: 'Client Neovv' });
      if (cfg.ch.espace_clients) await api(env, b, 'POST', `/channels/${cfg.ch.espace_clients}/messages`, { content: `💎 Bienvenue <@${uid}> dans l'espace clients !`, allowed_mentions: { users: [uid] } });
      await editOriginal(env, i.application_id, i.token, { content: `✅ <@${uid}> a maintenant le rôle 💎 Client.` });
    });
    return DEFER_EPH();
  }

  if (name === 'fermer') return askClose(i, cfg);

  if (name === 'demandes') {
    if (!isStaff(i.member, cfg)) return reply('Réservé au staff.');
    later(ctx, env, i, async () => {
      const list = await listRequests(env, new Budget(44), i.guild_id);
      await editOriginal(env, i.application_id, i.token, { content: requestsText(list), allowed_mentions: { parse: [] } });
    });
    return DEFER_EPH();
  }

  if (name === 'invitations') {
    const opt = Object.fromEntries((i.data.options || []).map((o) => [o.name, o.value]));
    const target = opt.membre || i.member.user.id;
    if ((opt.membre && opt.membre !== i.member.user.id) || opt.ajuster) {
      if (!isStaff(i.member, cfg)) return reply('Seul le staff peut voir ou modifier les invitations d\'un autre membre.');
    }
    if (opt.ajuster) {
      const t = await adjust(env, i.guild_id, target, opt.ajuster);
      ctx.waitUntil(refreshBoard(env, new Budget(3), i.guild_id, cfg).catch((e) => console.log('board', e.message)));
      return reply(`✅ ${opt.ajuster > 0 ? '+' : ''}${opt.ajuster} pour <@${target}>.\n${invitesText(t, false)}`);
    }
    return reply(invitesText(totals(await getRecord(env, i.guild_id, target)), target === i.member.user.id, target));
  }

  if (name === 'ajouter') {
    if (!isStaff(i.member, cfg)) return reply('Réservé au staff.');
    if (!isTicketChannel(i.channel)) return reply('Cette commande s\'utilise dans un ticket.');
    const uid = i.data.options[0].value;
    later(ctx, env, i, async () => {
      await api(env, new Budget(5), 'PUT', `/channels/${i.channel_id}/permissions/${uid}`, { type: 1, allow: String(P.VIEW | P.SEND | P.HISTORY | P.ATTACH | P.EMBED_LINKS), deny: '0' });
      await editOriginal(env, i.application_id, i.token, { content: `✅ <@${uid}> a été ajouté au ticket.` });
    });
    return DEFER_EPH();
  }
  return reply('Commande inconnue.');
}

// ---------- boutons et menus ----------
async function onComponent(i, env, ctx) {
  const id = i.data.custom_id;
  const cfg = await loadCfg(env, i.guild_id);
  const uid = i.member.user.id;

  if (id.startsWith('setup:next:')) {
    if (!has(i.member.permissions, P.ADMIN)) return reply('Réservé aux administrateurs.');
    const step = Number(id.split(':')[2]);
    later(ctx, env, i, () => runSetupStep(i, env, step));
    return DEFER_UPDATE();
  }

  if (id === 'verify:accept') {
    if (!cfg.roles.member) return reply('Le serveur n\'est pas encore configuré.');
    if ((i.member.roles || []).includes(cfg.roles.member)) return reply('✅ Tu as déjà accepté le règlement.');
    later(ctx, env, i, async () => {
      await api(env, new Budget(5), 'PUT', `/guilds/${i.guild_id}/members/${uid}/roles/${cfg.roles.member}`, undefined, { reason: 'Règlement accepté' });
      await editOriginal(env, i.application_id, i.token, { content: `✅ Bienvenue ! Tu as maintenant accès au serveur.${cfg.ch.roles ? ` Choisis tes notifications dans <#${cfg.ch.roles}>.` : ''}` });
    });
    return DEFER_EPH();
  }

  if (id === 'roles:notif' || id === 'roles:metier' || id === 'roles:interest') {
    const group = id.split(':')[1];
    const defs = ROLES.filter((r) => r.group === group && cfg.roles[r.key]);
    const chosen = new Set(i.data.values || []);
    const current = new Set(i.member.roles || []);
    later(ctx, env, i, async () => {
      const b = new Budget(20);
      for (const r of defs) {
        const rid = cfg.roles[r.key];
        if (chosen.has(r.key) && !current.has(rid)) await api(env, b, 'PUT', `/guilds/${i.guild_id}/members/${uid}/roles/${rid}`);
        if (!chosen.has(r.key) && current.has(rid)) await api(env, b, 'DELETE', `/guilds/${i.guild_id}/members/${uid}/roles/${rid}`);
      }
      const list = defs.filter((r) => chosen.has(r.key)).map((r) => r.name).join(', ');
      await editOriginal(env, i.application_id, i.token, { content: list ? `✅ Tes rôles : ${list}` : '✅ Rôles retirés.' });
    });
    return DEFER_EPH();
  }

  if (id === 'offre:link') {
    if (!cfg.ch.offre) return reply('Le salon de l\'offre n\'est pas encore créé (/setup).');
    if (offerOver()) return reply('⌛ L\'offre est terminée. Merci à tous ceux qui ont participé !');
    later(ctx, env, i, async () => {
      const code = await personalLink(env, new Budget(4), i.guild_id, cfg.ch.offre, uid);
      const t = totals(await getRecord(env, i.guild_id, uid));
      await editOriginal(env, i.application_id, i.token, { content: `🔗 Ton lien personnel : https://discord.gg/${code}\nPartage-le : chaque personne qui rejoint avec ce lien compte pour toi.\n\n${invitesText(t, true)}` });
    });
    return DEFER_EPH();
  }

  if (id === 'invboard:refresh') {
    if (!isStaff(i.member, cfg)) return reply('Réservé au staff.');
    return json({ type: 7, data: boardPayload(await allRecords(env, i.guild_id)) });
  }

  if (id === 'offre:count') return reply(invitesText(totals(await getRecord(env, i.guild_id, uid)), true));

  if (id === 'offre:claim') {
    if (offerOver()) return reply('⌛ L\'offre est terminée. Merci à tous ceux qui ont participé !');
    const t = totals(await getRecord(env, i.guild_id, uid));
    const options = OFFER.services.filter((x) => !x.cost || x.cost <= t.available)
      .map((x) => ({ label: x.label, value: x.id, description: x.cost ? `${x.cost} invitations` : 'Selon la complexité, à voir ensemble', emoji: { name: x.emoji } }));
    const next = OFFER.services.filter((x) => x.cost && x.cost > t.available).sort((a, c) => a.cost - c.cost)[0];
    const hint = next && options.length <= 1 ? `\nIl te manque **${next.cost - t.available}** invitations pour ${next.emoji} ${next.label}.` : '';
    return reply(`🎁 Tu as **${t.available}** invitation${t.available > 1 ? 's' : ''} disponible${t.available > 1 ? 's' : ''}. Choisis ton service :${hint}`, {
      components: [{ type: 1, components: [{ type: 3, custom_id: 'offre:pick', placeholder: 'Choisis un service', options }] }],
    });
  }

  if (id === 'offre:pick') {
    const sv = OFFER.services.find((x) => x.id === (i.data.values || [])[0]);
    if (!sv) return reply('Service inconnu.');
    return json({ type: 9, data: {
      custom_id: `omodal:${sv.id}`, title: `${sv.emoji} ${sv.label}`.slice(0, 45),
      components: [
        { type: 1, components: [{ type: 4, custom_id: 'details', label: 'Décris ce que tu veux', style: 2, required: true, max_length: 1500, placeholder: 'Le style, le jeu ou le projet, les dimensions, les couleurs…' }] },
        { type: 1, components: [{ type: 4, custom_id: 'refs', label: 'Liens ou exemples (facultatif)', style: 1, required: false, max_length: 300 }] },
      ],
    } });
  }

  if (id.startsWith('ticket:')) {
    const type = id === 'ticket:select' ? (i.data.values || [])[0] : id.split(':')[1];
    const t = TICKETS[type];
    if (!t) return reply('Type de ticket inconnu.');
    return json({ type: 9, data: {
      custom_id: `tmodal:${type}`, title: `${t.emoji} ${t.label}`,
      components: t.fields.map((f) => ({ type: 1, components: [{ type: 4, custom_id: f.id, label: f.label, style: f.style, required: f.required !== false, max_length: f.max, ...(f.placeholder ? { placeholder: f.placeholder } : {}) }] })),
    } });
  }

  if (id === 'tclaim') {
    if (!isStaff(i.member, cfg)) return reply('Seul le staff peut prendre un ticket en charge.');
    const msg = i.message;
    const embed = { ...msg.embeds[0] };
    embed.fields = [...(embed.fields || []).filter((f) => f.name !== '✋ Pris en charge par'), { name: '✋ Pris en charge par', value: `<@${uid}>` }];
    return json({ type: 7, data: { embeds: [embed], components: [ticketButtons(true)] } });
  }

  if (id === 'tclose') return askClose(i, cfg);
  if (id === 'tclose:no') return json({ type: 7, data: { content: 'Fermeture annulée.', components: [] } });
  if (id === 'tclose:yes') {
    later(ctx, env, i, () => closeTicket(i, env, cfg));
    return json({ type: 7, data: { content: '🔒 Fermeture du ticket…', components: [] } });
  }
  return reply('Action inconnue.');
}

export function ticketButtons(claimed) {
  return { type: 1, components: [
    { type: 2, style: 2, label: claimed ? 'Pris en charge' : 'Prendre en charge', custom_id: 'tclaim', emoji: { name: '✋' }, disabled: !!claimed },
    { type: 2, style: 4, label: 'Fermer', custom_id: 'tclose', emoji: { name: '🔒' } },
  ] };
}

const TICKET_NAME = new RegExp(`・(${Object.keys(TICKETS).join('|')})-\\d{4}$`);
const isTicketChannel = (ch) => String(ch?.topic || '').startsWith('ticket:') || TICKET_NAME.test(String(ch?.name || ''));

function askClose(i, cfg) {
  if (!isTicketChannel(i.channel)) return reply('Cette action s\'utilise dans un ticket.');
  const topic = String(i.channel?.topic || '');
  const owner = topic.startsWith('ticket:') ? topic.split(':')[2]?.split(' ')[0] : null;
  if (owner && !isStaff(i.member, cfg) && i.member.user.id !== owner) return reply('Seuls le staff et la personne qui a ouvert le ticket peuvent le fermer.');
  return reply('Fermer ce ticket ? Le salon sera supprimé et une copie de la discussion sera gardée.', { components: [{ type: 1, components: [
    { type: 2, style: 4, label: 'Fermer le ticket', custom_id: 'tclose:yes' },
    { type: 2, style: 2, label: 'Annuler', custom_id: 'tclose:no' },
  ] }] });
}

// ---------- formulaires ----------
const fieldValues = (i) => Object.fromEntries(i.data.components.flatMap((r) => r.components).map((c) => [c.custom_id, (c.value || '').trim()]));

async function onModal(i, env, ctx) {
  const id = i.data.custom_id;
  const cfg = await loadCfg(env, i.guild_id);
  const v = fieldValues(i);

  if (id.startsWith('tmodal:')) {
    const type = id.split(':')[1];
    later(ctx, env, i, () => openTicket(i, env, cfg, type, v));
    return DEFER_EPH();
  }

  if (id.startsWith('omodal:')) {
    later(ctx, env, i, () => openOfferTicket(i, env, cfg, id.split(':')[1], v));
    return DEFER_EPH();
  }

  if (id === 'avis:submit') {
    const note = Number(v.note);
    if (!(note >= 1 && note <= 5)) return reply('La note doit être un chiffre entre 1 et 5.');
    if (!cfg.ch.avis) return reply('Le salon des avis est introuvable.');
    const u = i.member.user;
    later(ctx, env, i, async () => {
      const b = new Budget(6);
      const avatar = u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png` : undefined;
      await api(env, b, 'POST', `/channels/${cfg.ch.avis}/messages`, { embeds: [{
        color: 0xfbbf24,
        author: { name: u.global_name || u.username, ...(avatar ? { icon_url: avatar } : {}) },
        title: '★'.repeat(note) + '☆'.repeat(5 - note),
        description: v.texte,
        footer: { text: `Projet : ${v.projet}` },
        timestamp: new Date().toISOString(),
      }] });
      await editOriginal(env, i.application_id, i.token, { content: '⭐ Merci pour ton avis !' });
    });
    return DEFER_EPH();
  }
  return reply('Formulaire inconnu.');
}

// ---------- offre : services gratuits contre des invitations ----------
function invitesText(t, mine, who) {
  const tu = mine ? 'Tu as' : `<@${who}> a`;
  const lines = [`📊 ${tu} **${t.available}** invitation${t.available > 1 ? 's' : ''} disponible${t.available > 1 ? 's' : ''}.`];
  lines.push(`Valides : ${t.valid}${t.spent ? ` · utilisées : ${t.spent}` : ''}${t.left ? ` · parties du serveur : ${t.left}` : ''}${t.refused ? ` · non comptées : ${t.refused}` : ''}`);
  const can = OFFER.services.filter((x) => x.cost && x.cost <= t.available).map((x) => `${x.emoji} ${x.label}`);
  const next = OFFER.services.filter((x) => x.cost && x.cost > t.available).sort((a, c) => a.cost - c.cost)[0];
  if (can.length) lines.push(`Tu peux déjà réclamer : ${can.join(', ')}.`);
  else if (next && mine) lines.push(`Encore **${next.cost - t.available}** pour ${next.emoji} ${next.label} (${costText(next)}).`);
  if (offerOver()) lines.push('⌛ L\'offre est terminée.');
  return lines.join('\n');
}

async function openOfferTicket(i, env, cfg, serviceId, values) {
  const b = new Budget(10);
  const gid = i.guild_id, uid = i.member.user.id, u = i.member.user;
  if (offerOver()) throw new Error('L\'offre est terminée.');
  if (!cfg.ch.c_tickets) throw new Error('Le serveur n\'est pas encore configuré (/setup).');
  const channels = await api(env, b, 'GET', `/guilds/${gid}/channels`);
  const mine = channels.find((c) => String(c.topic || '').startsWith(`ticket:offre:${uid}`));
  if (mine) return editOriginal(env, i.application_id, i.token, { content: `Tu as déjà un service gratuit en cours : <#${mine.id}>. Termine-le avant d'en réclamer un autre.` });

  const r = await spend(env, gid, uid, serviceId); // vérifie et réserve les invitations
  try {
    cfg.seq = (cfg.seq || 0) + 1;
    await saveCfg(env, gid, cfg);
    const num = pad(cfg.seq);
    const userPerms = P.VIEW | P.SEND | P.HISTORY | P.ATTACH | P.EMBED_LINKS | P.ADD_REACTIONS;
    const overwrites = [
      { id: gid, type: 0, allow: '0', deny: String(P.VIEW) },
      { id: uid, type: 1, allow: String(userPerms), deny: '0' },
      { id: env.DISCORD_APP_ID, type: 1, allow: String(userPerms | P.MANAGE_CHANNELS), deny: '0' },
    ];
    if (cfg.roles.staff) overwrites.push({ id: cfg.roles.staff, type: 0, allow: String(userPerms | P.MANAGE_MESSAGES), deny: '0' });
    const chan = await api(env, b, 'POST', `/guilds/${gid}/channels`, {
      name: `🎟️・offre-${num}`, type: T.TEXT, parent_id: cfg.ch.c_tickets,
      topic: `ticket:offre:${uid} · Service gratuit #${num} · ${u.username}`, permission_overwrites: overwrites,
    }, { reason: `Service gratuit (invitations) de ${u.username}` });
    const sv = r.service;
    const staffPing = cfg.roles.staff ? ` <@&${cfg.roles.staff}>` : '';
    await api(env, b, 'POST', `/channels/${chan.id}/messages`, {
      content: `<@${uid}>${staffPing}`,
      allowed_mentions: { users: [uid], roles: cfg.roles.staff ? [cfg.roles.staff] : [] },
      embeds: [{
        color: 0xf59e0b, title: `🎟️ Service gratuit #${num} : ${sv.emoji} ${sv.label}`,
        description: sv.cost ? `Échangé contre **${sv.cost} invitations** (${r.before} → ${r.after} disponibles).` : 'Projet personnalisé : on définit ensemble ce qui est faisable selon tes invitations.',
        fields: [
          { name: 'Ce que tu veux', value: (values.details || '—').slice(0, 1024) },
          ...(values.refs ? [{ name: 'Liens ou exemples', value: values.refs.slice(0, 1024) }] : []),
        ],
        footer: { text: `Ouvert par ${u.username}` }, timestamp: new Date().toISOString(),
      }],
      components: [ticketButtons(false)],
    });
    if (cfg.ch.notifs) {
      await api(env, b, 'POST', `/channels/${cfg.ch.notifs}/messages`, { allowed_mentions: { parse: [] }, embeds: [{ color: 0xf59e0b, title: `🎟️ Service gratuit réclamé #${num}`, description: `<@${uid}> · ${sv.emoji} ${sv.label} (${costText(sv)}) · <#${chan.id}>`, timestamp: new Date().toISOString() }] });
    }
    await refreshBoard(env, b, gid, cfg).catch((e) => console.log('board', e.message));
    await editOriginal(env, i.application_id, i.token, { content: `✅ C'est parti ! Ton salon privé est ouvert : <#${chan.id}>${r.service.cost ? `\nIl te reste ${r.after} invitations.` : ''}`, components: [] });
  } catch (e) {
    await refund(env, gid, uid, r.service.cost || 0); // rien n'a été créé : on rend les invitations
    throw e;
  }
}

// ---------- tickets ----------
async function openTicket(i, env, cfg, type, values) {
  const t = TICKETS[type];
  const b = new Budget(12);
  const gid = i.guild_id, uid = i.member.user.id, u = i.member.user;
  if (!t || !cfg.ch.c_tickets) throw new Error('Le serveur n\'est pas encore configuré (/setup).');

  const channels = await api(env, b, 'GET', `/guilds/${gid}/channels`);
  const mine = channels.find((c) => String(c.topic || '').startsWith(`ticket:${type}:${uid}`));
  if (mine) return editOriginal(env, i.application_id, i.token, { content: `Tu as déjà un ticket ${t.label.toLowerCase()} ouvert : <#${mine.id}>` });

  cfg.seq = (cfg.seq || 0) + 1;
  await saveCfg(env, gid, cfg);
  const num = pad(cfg.seq);
  const userPerms = P.VIEW | P.SEND | P.HISTORY | P.ATTACH | P.EMBED_LINKS | P.ADD_REACTIONS;
  const overwrites = [
    { id: gid, type: 0, allow: '0', deny: String(P.VIEW) },
    { id: uid, type: 1, allow: String(userPerms), deny: '0' },
    { id: env.DISCORD_APP_ID, type: 1, allow: String(userPerms | P.MANAGE_CHANNELS), deny: '0' },
  ];
  if (cfg.roles.staff) overwrites.push({ id: cfg.roles.staff, type: 0, allow: String(userPerms | P.MANAGE_MESSAGES), deny: '0' });
  const chan = await api(env, b, 'POST', `/guilds/${gid}/channels`, {
    name: `${t.emoji}・${type}-${num}`, type: T.TEXT, parent_id: cfg.ch.c_tickets,
    topic: `ticket:${type}:${uid} · ${t.label} #${num} · ${u.username}`, permission_overwrites: overwrites,
  }, { reason: `Ticket ${t.label} de ${u.username}` });

  const fields = t.fields.filter((f) => values[f.id]).map((f) => ({ name: f.label.replace(/ \(facultatif\)$/, ''), value: values[f.id].slice(0, 1024) }));
  const staffPing = cfg.roles.staff ? ` <@&${cfg.roles.staff}>` : '';
  await api(env, b, 'POST', `/channels/${chan.id}/messages`, {
    content: `<@${uid}>${staffPing}`,
    allowed_mentions: { users: [uid], roles: cfg.roles.staff ? [cfg.roles.staff] : [] },
    embeds: [{ color: t.color, title: `${t.emoji} ${t.label} #${num}`, description: t.intro, fields, footer: { text: `Ouvert par ${u.username}` }, timestamp: new Date().toISOString() }],
    components: [ticketButtons(false)],
  });
  if (cfg.ch.notifs) {
    await api(env, b, 'POST', `/channels/${cfg.ch.notifs}/messages`, { embeds: [{ color: t.color, title: `${t.emoji} Nouveau ticket : ${t.label} #${num}`, description: `Par <@${uid}> · <#${chan.id}>`, fields: fields.slice(0, 2), timestamp: new Date().toISOString() }], allowed_mentions: { parse: [] } });
  }
  await editOriginal(env, i.application_id, i.token, { content: `✅ Ton ticket est ouvert : <#${chan.id}>` });
}

async function closeTicket(i, env, cfg) {
  const b = new Budget(12);
  const chan = await api(env, b, 'GET', `/channels/${i.channel_id}`);
  const topic = String(chan.topic || '');
  if (!topic.startsWith('ticket:')) throw new Error('Ce salon n\'est pas un ticket.');
  const [, type, ownerRaw] = topic.split(':');
  const owner = ownerRaw.split(' ')[0];
  const closer = i.member.user;
  if (!isStaff(i.member, cfg) && closer.id !== owner) throw new Error('Tu ne peux pas fermer ce ticket.');

  // Transcription (les 100 derniers messages)
  const msgs = (await api(env, b, 'GET', `/channels/${i.channel_id}/messages?limit=100`)) || [];
  const lines = msgs.reverse().map((m) => {
    const when = new Date(m.timestamp).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });
    const parts = [m.content || ''];
    for (const e of m.embeds || []) parts.push(`[embed] ${e.title || ''} ${e.description || ''} ${(e.fields || []).map((f) => `${f.name}: ${f.value}`).join(' | ')}`);
    for (const a of m.attachments || []) parts.push(`[fichier] ${a.url}`);
    return `[${when}] ${m.author?.username || '?'} : ${parts.join(' ').trim()}`;
  });
  const transcript = `Ticket ${chan.name}\nOuvert par ${owner} · fermé par ${closer.username} (${closer.id})\n\n${lines.join('\n')}\n`;
  const t = TICKETS[type] || (type === 'site' ? { emoji: '🌐', label: 'Demande du site', color: 0x22d3ee } : type === 'offre' ? { emoji: '🎟️', label: 'Service gratuit', color: 0xf59e0b } : { emoji: '🎫', label: 'Ticket', color: BRAND });
  const embed = { color: t.color, title: `🔒 Ticket fermé : ${chan.name}`, fields: [
    { name: 'Ouvert par', value: `<@${owner}>`, inline: true }, { name: 'Fermé par', value: `<@${closer.id}>`, inline: true },
    { name: 'Messages', value: String(lines.length), inline: true }], timestamp: new Date().toISOString() };

  const send = async (channelId) => {
    const form = new FormData();
    form.append('payload_json', JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] } }));
    form.append('files[0]', new Blob([transcript], { type: 'text/plain' }), `${type}-${chan.name.split('-').pop()}.txt`);
    await api(env, b, 'POST', `/channels/${channelId}/messages`, undefined, { form });
  };
  if (cfg.ch.logs_tickets) await send(cfg.ch.logs_tickets);
  try { // copie en message privé pour la personne
    const dm = await api(env, b, 'POST', '/users/@me/channels', { recipient_id: owner });
    await send(dm.id);
  } catch (e) { console.log('dm impossible', e.message); }
  await api(env, b, 'DELETE', `/channels/${i.channel_id}`, undefined, { reason: `Ticket fermé par ${closer.username}` });
  if (type === 'site' && env.NEOVV_KV) { // la conversation du site est terminée
    await env.NEOVV_KV.delete(`site:${i.guild_id}:${owner}`);
    await env.NEOVV_KV.delete(`wh:${i.channel_id}`);
  }
}

// ---------- /setup en plusieurs étapes ----------
const STEPS = [
  { title: 'Rôles', run: stepRoles },
  { title: 'Salons (1/2) : infos, annonces, services, commandes', run: (x) => stepChannels(x, 0, 5) },
  { title: 'Salons (2/2) : forums, métiers, communauté, staff', run: (x) => stepChannels(x, 5, 99) },
  { title: 'Mode communauté, forums, AutoMod et icône', run: stepCommunity },
  { title: 'Messages, panneaux et nettoyage', run: stepPanels },
];

async function runSetupStep(i, env, step) {
  const gid = i.guild_id;
  const cfg = await loadCfg(env, gid);
  const b = new Budget(45);
  if (step === 0) await registerCommands(env).catch(() => {});
  const notes = await STEPS[step].run({ i, env, gid, cfg, b });
  await saveCfg(env, gid, cfg);
  const lines = STEPS.map((s, k) => `${k <= step ? '✅' : '⬜'} ${k + 1}. ${s.title}`);
  const last = step === STEPS.length - 1;
  const extra = (notes || []).length ? `\n\n${notes.join('\n')}` : '';
  await editOriginal(env, i.application_id, i.token, {
    content: `**Configuration du serveur Neovv**\n${lines.join('\n')}${extra}${last ? '\n\n🎉 Le serveur est prêt !' : ''}`,
    components: last ? [] : [{ type: 1, components: [{ type: 2, style: 1, label: `Continuer — étape ${step + 2}/${STEPS.length}`, custom_id: `setup:next:${step + 1}` }] }],
  });
}

function overwritesFor(preset, gid, cfg) {
  return (PRESETS[preset] || []).map((o) => {
    const id = o.who === 'everyone' ? gid : cfg.roles[o.who];
    return id ? { id, type: 0, allow: String(o.allow || 0n), deny: String(o.deny || 0n) } : null;
  }).filter(Boolean);
}
const owKey = (ows) => JSON.stringify((ows || []).map((o) => [o.id, String(o.allow), String(o.deny)]).sort());

async function stepRoles({ i, env, gid, cfg, b }) {
  const existing = await api(env, b, 'GET', `/guilds/${gid}/roles`);
  const byId = new Map(existing.map((r) => [r.id, r]));
  for (const def of ROLES) {
    let r = byId.get(cfg.roles[def.key]) || existing.find((x) => x.name === def.name);
    const want = { name: def.name, color: def.color || 0, hoist: !!def.hoist, permissions: String(def.perms || 0n), mentionable: false };
    if (!r) r = await api(env, b, 'POST', `/guilds/${gid}/roles`, want, { reason: 'Setup Neovv' });
    else if (r.name !== want.name || r.color !== want.color || r.hoist !== want.hoist || String(r.permissions) !== want.permissions) {
      r = await api(env, b, 'PATCH', `/guilds/${gid}/roles/${r.id}`, want, { reason: 'Setup Neovv' });
    }
    cfg.roles[def.key] = r.id;
  }
  const notes = [];
  // Supprime les anciens rôles qui ne servent plus
  for (const k of OLD_ROLES) {
    if (cfg.roles[k] && byId.has(cfg.roles[k])) await api(env, b, 'DELETE', `/guilds/${gid}/roles/${cfg.roles[k]}`, undefined, { reason: 'Setup Neovv' }).catch(() => {});
    delete cfg.roles[k];
  }
  // Ordre : juste sous le rôle du bot, dans l'ordre de ROLES
  const fresh = await api(env, b, 'GET', `/guilds/${gid}/roles`);
  const botRole = fresh.find((r) => r.tags?.bot_id === env.DISCORD_APP_ID);
  if (botRole) {
    const top = botRole.position - 1;
    const order = ROLES.map((d, k) => ({ id: cfg.roles[d.key], position: Math.max(1, top - k) }));
    try { await api(env, b, 'PATCH', `/guilds/${gid}/roles`, order); } catch (e) { notes.push('⚠️ Ordre des rôles non appliqué : place le rôle du bot tout en haut, puis relance /setup.'); }
  }
  // La personne qui lance /setup reçoit Fondateur et Membre
  const uid = i.member.user.id;
  for (const k of ['founder', 'member']) {
    if (!(i.member.roles || []).includes(cfg.roles[k])) await api(env, b, 'PUT', `/guilds/${gid}/members/${uid}/roles/${cfg.roles[k]}`).catch((e) => notes.push(`⚠️ Rôle ${k} non attribué (${e.status}).`));
  }
  return notes;
}

async function ensureChannel(env, b, gid, cfg, existing, def, parentId) {
  const type = def.type ?? T.TEXT;
  const ows = overwritesFor(def.preset, gid, cfg);
  let c = existing.find((x) => x.id === cfg.ch[def.key]);
  if (c && c.type !== type) {
    if (c.type === T.TEXT && type === T.ANNOUNCE) c = await api(env, b, 'PATCH', `/channels/${c.id}`, { type }, { reason: 'Setup Neovv' });
    else { await api(env, b, 'DELETE', `/channels/${c.id}`, undefined, { reason: 'Setup Neovv : salon remplacé' }).catch(() => {}); c = null; }
  }
  c = c || existing.find((x) => norm(x.name) === norm(def.name) && x.type === type);
  const body = { name: def.name, type, permission_overwrites: ows };
  if (parentId) body.parent_id = parentId;
  if (def.topic && type !== T.VOICE && type !== T.CATEGORY) body.topic = def.topic;
  if (def.slowmode) body.rate_limit_per_user = def.slowmode;
  if (type === T.FORUM) { body.available_tags = (def.tags || []).map((name) => ({ name })); body.default_forum_layout = 2; body.default_sort_order = 1; }
  if (!c) {
    c = await api(env, b, 'POST', `/guilds/${gid}/channels`, body, { reason: 'Setup Neovv' });
  } else {
    const changed = (parentId && c.parent_id !== parentId) || owKey(c.permission_overwrites) !== owKey(ows)
      || (body.topic && c.topic !== body.topic) || (def.slowmode && c.rate_limit_per_user !== def.slowmode);
    if (changed) {
      const patch = { ...body }; delete patch.type; delete patch.available_tags;
      c = await api(env, b, 'PATCH', `/channels/${c.id}`, patch, { reason: 'Setup Neovv' });
    }
  }
  cfg.ch[def.key] = c.id;
  return c;
}

async function stepChannels({ env, gid, cfg, b }, from, to) {
  const existing = await api(env, b, 'GET', `/guilds/${gid}/channels`);
  for (const cat of CATEGORIES.slice(from, to)) {
    const c = await ensureChannel(env, b, gid, cfg, existing, { ...cat, type: T.CATEGORY }, null);
    for (const ch of cat.channels) {
      if (ch.community) continue; // créés à l'étape suivante
      await ensureChannel(env, b, gid, cfg, existing, ch, c.id);
    }
  }
  return [];
}

async function stepCommunity({ env, gid, cfg, b }) {
  const notes = [];
  const guild = await api(env, b, 'GET', `/guilds/${gid}`);
  const patch = {
    verification_level: Math.max(guild.verification_level || 0, 2),
    explicit_content_filter: 2,
    default_message_notifications: 1,
    system_channel_id: cfg.ch.bienvenue,
    system_channel_flags: 1 | 4 | 8, // le bot poste ses propres messages d'arrivée
    description: GUILD_DESCRIPTION,
    preferred_locale: 'fr',
    rules_channel_id: cfg.ch.reglement,
    public_updates_channel_id: cfg.ch.logs_mod,
    premium_progress_bar_enabled: true, // barre « Objectif de boost »
  };
  // Bannière (niveau de boost 2) et fond d'invitation (niveau 1), posés dès que le niveau est atteint
  const tier = guild.premium_tier || 0;
  if (tier >= 1 && (!guild.banner || !guild.splash)) {
    try {
      const res = await fetch(BANNER_URL); b.take();
      const bytes = new Uint8Array(await res.arrayBuffer());
      let bin = ''; for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
      const uri = `data:image/png;base64,${btoa(bin)}`;
      if (!guild.splash) patch.splash = uri;
      if (tier >= 2 && !guild.banner) patch.banner = uri;
    } catch (e) { notes.push('⚠️ Bannière non récupérée.'); }
  } else if (tier < 2) notes.push('ℹ️ La bannière sera posée automatiquement au niveau de boost 2 (relance /setup).');
  if (!guild.icon) patch.icon = `data:image/png;base64,${ICON_PNG}`;
  let community = (guild.features || []).includes('COMMUNITY');
  if (!community) patch.features = [...(guild.features || []), 'COMMUNITY'];
  try { await api(env, b, 'PATCH', `/guilds/${gid}`, patch, { reason: 'Setup Neovv' }); community = true; }
  catch (e) {
    notes.push(`⚠️ Mode communauté non activé (${e.status}). Les annonces et forums seront des salons classiques.`);
    delete patch.features; delete patch.rules_channel_id; delete patch.public_updates_channel_id;
    await api(env, b, 'PATCH', `/guilds/${gid}`, patch).catch(() => {});
  }

  // Salons qui demandent le mode communauté (annonces, forums)
  const existing = await api(env, b, 'GET', `/guilds/${gid}/channels`);
  for (const cat of CATEGORIES) {
    for (const ch of cat.channels.filter((x) => x.community)) {
      const def = community ? ch : { ...ch, type: T.TEXT };
      await ensureChannel(env, b, gid, cfg, existing, def, cfg.ch[cat.key]);
    }
  }

  // Ordre des catégories, puis des salons dans chaque catégorie
  let posErr = null;
  const catOrder = CATEGORIES.map((cat, k) => ({ id: cfg.ch[cat.key], position: k })).filter((o) => o.id);
  await api(env, b, 'PATCH', `/guilds/${gid}/channels`, catOrder).catch((e) => { posErr = e; });
  for (const cat of CATEGORIES) {
    const kids = cat.channels.map((ch, n) => ({ id: cfg.ch[ch.key], position: n })).filter((o) => o.id);
    if (kids.length > 1) await api(env, b, 'PATCH', `/guilds/${gid}/channels`, kids).catch((e) => { posErr = e; });
  }
  if (posErr) notes.push(`⚠️ Ordre des salons non appliqué (${posErr.status} ${JSON.stringify(posErr.data || '').slice(0, 160)}).`);

  if (community) {
    await api(env, b, 'PATCH', `/guilds/${gid}/welcome-screen`, WELCOME_SCREEN(cfg.ch)).catch((e) => notes.push(`⚠️ Écran de bienvenue non appliqué (${e.status}).`));
    // Écran « Personnalisons ton expérience » : règlement obligatoire, notifs, centres d'intérêt
    let n = BigInt(Date.now() - 1420070400000) << 22n;
    const sid = () => String(n++);
    const prompts = onboardingPrompts({ roles: cfg.roles, ch: cfg.ch }).map((p) => ({ id: sid(), ...p, options: p.options.map((o) => ({ id: sid(), ...o })) }));
    await api(env, b, 'PUT', `/guilds/${gid}/onboarding`, { prompts, default_channel_ids: ONBOARDING_DEFAULTS.map((k) => cfg.ch[k]).filter(Boolean), enabled: true, mode: 0 }, { reason: 'Setup Neovv' })
      .catch((e) => notes.push(`⚠️ Questions d'arrivée non appliquées (${e.status} ${JSON.stringify(e.data || '').slice(0, 160)}).`));
  }

  // AutoMod natif de Discord
  const rules = (await api(env, b, 'GET', `/guilds/${gid}/auto-moderation/rules`).catch(() => [])) || [];
  const exempt = [cfg.roles.founder, cfg.roles.staff].filter(Boolean);
  for (const r of AUTOMOD) {
    if (rules.some((x) => x.name === r.name)) continue;
    const actions = r.actions.map((a) => a === 'block' ? { type: 1, metadata: { custom_message: 'Message bloqué par la modération automatique de Neovv.' } }
      : a === 'alert' ? { type: 2, metadata: { channel_id: cfg.ch.logs_mod } } : { type: 3, metadata: { duration_seconds: 600 } });
    await api(env, b, 'POST', `/guilds/${gid}/auto-moderation/rules`, { name: r.name, event_type: 1, trigger_type: r.trigger_type, trigger_metadata: r.trigger_metadata, actions, enabled: true, exempt_roles: exempt })
      .catch((e) => notes.push(`⚠️ AutoMod « ${r.name} » non créé (${e.status}).`));
  }
  return notes;
}

async function stepPanels({ env, gid, cfg, b }) {
  const notes = [];
  const all = panels({ guildId: gid, ch: cfg.ch, roles: cfg.roles });
  for (const [key, payload] of Object.entries(all)) {
    const cid = cfg.ch[key];
    if (!cid) continue;
    const body = { ...payload, allowed_mentions: { parse: [] } };
    let m = null;
    if (cfg.panels[key]) m = await api(env, b, 'PATCH', `/channels/${cid}/messages/${cfg.panels[key]}`, body, { allow: [404] });
    if (!m) m = await api(env, b, 'POST', `/channels/${cid}/messages`, body);
    cfg.panels[key] = m.id;
  }
  // Post épinglé des conditions dans le forum Free
  for (const [key, post] of Object.entries(FORUM_POSTS)) {
    const fid = cfg.ch[key];
    if (!fid || cfg.forum[key]) continue;
    try {
      const th = await api(env, b, 'POST', `/channels/${fid}/threads`, { name: post.name, message: post.message });
      cfg.forum[key] = th.id;
      await api(env, b, 'PATCH', `/channels/${th.id}`, { flags: 2 }).catch(() => {});
    } catch (e) { notes.push(`⚠️ Post « ${post.name} » non créé (${e.status}).`); }
  }
  // Supprime les salons créés par défaut avec un nouveau serveur
  const ours = new Set(Object.values(cfg.ch));
  const existing = await api(env, b, 'GET', `/guilds/${gid}/channels`);
  const defaults = ['général', 'general', 'salons-textuels', 'salons-vocaux', 'text-channels', 'voice-channels'];
  const victims = existing.filter((c) => !ours.has(c.id) && defaults.includes(norm(c.name)) && (c.type !== T.CATEGORY || !existing.some((x) => x.parent_id === c.id && !defaults.includes(norm(x.name)))));
  victims.sort((a, c) => (a.type === T.CATEGORY) - (c.type === T.CATEGORY));
  for (const c of victims.slice(0, 8)) await api(env, b, 'DELETE', `/channels/${c.id}`, undefined, { reason: 'Nettoyage setup Neovv' }).catch(() => {});
  await refreshBoard(env, b, gid, cfg).catch((e) => notes.push(`⚠️ Classement des invitations non créé (${e.status || e.message}).`));
  notes.push('Pense à inviter les bots de sécurité (voir le guide) et à donner le rôle 🛡️ Staff aux personnes de confiance.');
  return notes;
}
