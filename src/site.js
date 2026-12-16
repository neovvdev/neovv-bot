// Lien entre le portfolio (neovvdev.github.io) et le serveur Discord.
// - Connexion avec Discord : uniquement le pseudo (scope « identify ») et l'autorisation
//   de faire rejoindre le serveur (scope « guilds.join »). Aucun mot de passe, aucun accès
//   aux messages ni aux serveurs de la personne. Le jeton Discord est révoqué juste après.
// - Chaque client a un salon privé (ticket) dans la catégorie Tickets. Ses messages écrits
//   sur le site y arrivent par un webhook ; les réponses du staff s'affichent sur le site.
// - Le propriétaire du serveur voit toutes les demandes sur le site et peut y répondre.
import { api, apiBase, Budget } from './discord.js';
import { P, T } from './layout.js';
import { loadCfg, saveCfg, ticketButtons } from './index.js';
import { OFFER } from './texts.js';

const SESSION_DAYS = 30;
const CLIENT_TAG = ' · site'; // suffixe des messages envoyés par un client depuis le site
const SITE_COLOR = 0x22d3ee;
const enc = new TextEncoder();

// ---------- petits outils ----------
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const utf8b64u = (str) => b64u(enc.encode(str));
const utf8fromB64u = (s) => new TextDecoder().decode(fromB64u(s));

async function hmacKey(env) {
  const secret = env.SESSION_SECRET || env.DISCORD_CLIENT_SECRET;
  if (!secret) throw new Error('secret manquant');
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function sign(env, obj) {
  const body = utf8b64u(JSON.stringify(obj));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env), enc.encode(body));
  return `${body}.${b64u(sig)}`;
}
async function unsign(env, token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(env), fromB64u(sig), enc.encode(body));
    if (!ok) return null;
    const obj = JSON.parse(utf8fromB64u(body));
    if (obj.e && obj.e < Date.now()) return null;
    return obj;
  } catch { return null; }
}

const origins = (env) => (env.SITE_ORIGINS || 'https://neovvdev.github.io').split(',').map((s) => s.trim()).filter(Boolean);
function cors(env, request) {
  const o = request.headers.get('Origin');
  const allowed = origins(env);
  return {
    'Access-Control-Allow-Origin': allowed.includes(o) ? o : allowed[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
const out = (env, request, obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(env, request) } });
const okReturn = (env, url) => { try { const u = new URL(url); return origins(env).includes(u.origin) ? u : null; } catch { return null; } };
const avatarUrl = (u) => (u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(u.id) >> 22n) % 6n)}.png`);
const clean = (s, max) => String(s ?? '').replace(/\r/g, '').trim().slice(0, max);
const noMentions = (s) => s.replace(/@(everyone|here)/g, '@\u200b$1');

// Serveur principal (celui configuré par /setup)
let guildMemo = null;
async function guildId(env) {
  if (env.GUILD_ID) return env.GUILD_ID;
  if (guildMemo) return guildMemo;
  const list = await env.NEOVV_KV.list({ prefix: 'cfg:' });
  guildMemo = list.keys[0]?.name.slice(4) || null;
  return guildMemo;
}
let ownerMemo = null;
async function isAdmin(env, b, gid, uid) {
  if ((env.ADMIN_IDS || '').split(',').includes(uid)) return true;
  if (!ownerMemo) ownerMemo = (await api(env, b, 'GET', `/guilds/${gid}`)).owner_id;
  return uid === ownerMemo;
}

// Petite limite anti-spam (cache local du Worker, gratuit)
async function throttled(key, seconds) {
  if (typeof caches === 'undefined') return false;
  const req = new Request(`https://throttle.neovv/${key}`);
  if (await caches.default.match(req)) return true;
  await caches.default.put(req, new Response('1', { headers: { 'Cache-Control': `max-age=${seconds}` } }));
  return false;
}

// ---------- connexion avec Discord ----------
async function login(env, request, url) {
  const ret = okReturn(env, url.searchParams.get('return') || origins(env)[0]);
  if (!ret) return new Response('Adresse de retour non autorisée.', { status: 400 });
  const state = await sign(env, { r: ret.toString(), e: Date.now() + 10 * 60 * 1000, n: crypto.randomUUID() });
  const auth = new URL('https://discord.com/oauth2/authorize');
  auth.search = new URLSearchParams({
    client_id: env.DISCORD_APP_ID, response_type: 'code', redirect_uri: `${url.origin}/auth/callback`,
    scope: 'identify guilds.join', state, prompt: 'none',
  }).toString();
  return Response.redirect(auth.toString(), 302);
}

async function callback(env, request, url) {
  const st = await unsign(env, url.searchParams.get('state'));
  const ret = st && okReturn(env, st.r);
  if (!ret) return new Response('Lien de connexion expiré. Recommence depuis le site.', { status: 400 });
  const back = (frag) => { ret.hash = frag; return Response.redirect(ret.toString(), 302); };
  if (url.searchParams.get('error') || !url.searchParams.get('code')) return back('neovv_auth=denied');

  const tokRes = await fetch(`${apiBase(env)}/oauth2/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.DISCORD_APP_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code: url.searchParams.get('code'), redirect_uri: `${url.origin}/auth/callback` }),
  });
  if (!tokRes.ok) { console.log('oauth token', tokRes.status, await tokRes.text()); return back('neovv_auth=error'); }
  const tok = await tokRes.json();
  const meRes = await fetch(`${apiBase(env)}/users/@me`, { headers: { Authorization: `Bearer ${tok.access_token}` } });
  if (!meRes.ok) return back('neovv_auth=error');
  const me = await meRes.json();

  // Fait rejoindre le serveur (si la personne n'y est pas déjà), puis oublie le jeton Discord
  const b = new Budget(6);
  const gid = await guildId(env);
  let joined = false;
  if (gid) {
    try { await api(env, b, 'PUT', `/guilds/${gid}/members/${me.id}`, { access_token: tok.access_token }); joined = true; }
    catch (e) { console.log('join', e.message); }
  }
  await fetch(`${apiBase(env)}/oauth2/token/revoke`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.DISCORD_APP_ID, client_secret: env.DISCORD_CLIENT_SECRET, token: tok.access_token, token_type_hint: 'access_token' }),
  }).catch(() => {});

  const session = await sign(env, { u: me.id, n: me.global_name || me.username, h: me.username, a: me.avatar || '', j: joined ? 1 : 0, e: Date.now() + SESSION_DAYS * 864e5 });
  return back(`neovv_session=${session}`);
}

// ---------- messages ----------
function simplify(m, owner, appId) {
  const hook = !!m.webhook_id;
  const uname = m.author?.username || '';
  const fromClient = m.author?.id === owner || (hook && uname.endsWith(CLIENT_TAG));
  const kind = fromClient ? 'client' : (m.author?.id === appId && !hook) ? 'system' : 'staff';
  const name = hook ? uname.replace(CLIENT_TAG, '') : (m.author?.global_name || uname || '?');
  const names = Object.fromEntries((m.mentions || []).map((u) => [u.id, u.global_name || u.username]));
  const text = String(m.content || '')
    .replace(/<@!?(\d+)>/g, (_, id) => `@${names[id] || 'membre'}`)
    .replace(/<@&\d+>/g, '@staff').replace(/<#\d+>/g, '#salon')
    .replace(/<a?:(\w+):\d+>/g, ':$1:').replace(/<t:(\d+)(?::\w)?>/g, (_, t) => new Date(Number(t) * 1000).toLocaleString('fr-FR'));
  return {
    id: m.id, kind, name,
    avatar: hook ? (m.author?.avatar ? `https://cdn.discordapp.com/avatars/${m.author.id}/${m.author.avatar}.png?size=64` : null) : (m.author ? avatarUrl(m.author) : null),
    text,
    embeds: (m.embeds || []).filter((e) => e.title || e.description || e.fields?.length).map((e) => ({ title: e.title || '', text: e.description || '', fields: (e.fields || []).map((f) => [f.name, f.value]) })),
    files: (m.attachments || []).map((a) => ({ name: a.filename, url: a.url, image: /^image\//.test(a.content_type || '') })),
    ts: m.timestamp,
  };
}
const ownerOf = (ch) => String(ch?.topic || '').split(':')[2]?.split(' ')[0] || null;
const pendingOf = (last) => !last || last.kind !== 'staff';

async function readMessages(env, b, chId, owner, after) {
  const q = after ? `?limit=50&after=${after}` : '?limit=50';
  const list = await api(env, b, 'GET', `/channels/${chId}/messages${q}`);
  return (list || []).reverse().map((m) => simplify(m, owner, env.DISCORD_APP_ID));
}

async function ensureWebhook(env, b, chId) {
  const key = `wh:${chId}`;
  const saved = await env.NEOVV_KV.get(key);
  if (saved) return JSON.parse(saved);
  const wh = await api(env, b, 'POST', `/channels/${chId}/webhooks`, { name: 'Neovv · site' });
  const rec = { id: wh.id, token: wh.token };
  await env.NEOVV_KV.put(key, JSON.stringify(rec));
  return rec;
}

async function postAs(env, b, chId, payload) {
  const wh = await ensureWebhook(env, b, chId);
  b.take();
  const res = await fetch(`${apiBase(env)}/webhooks/${wh.id}/${wh.token}?wait=true`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ allowed_mentions: { parse: [] }, ...payload }),
  });
  if (res.status === 404) { await env.NEOVV_KV.delete(`wh:${chId}`); throw Object.assign(new Error('webhook'), { status: 404 }); }
  if (!res.ok) throw new Error(`webhook ${res.status} ${await res.text()}`);
  return res.json();
}

// ---------- demandes (tickets) ----------
const siteKey = (gid, uid) => `site:${gid}:${uid}`;

async function getTicket(env, b, gid, uid) {
  const raw = await env.NEOVV_KV.get(siteKey(gid, uid));
  if (!raw) return null;
  const rec = JSON.parse(raw);
  const ch = await api(env, b, 'GET', `/channels/${rec.ch}`, undefined, { allow: [403, 404] });
  if (!ch) { await env.NEOVV_KV.delete(siteKey(gid, uid)); return null; }
  return { ...rec, channel: ch };
}

function briefEmbed(s, data, lang) {
  const L = lang === 'en';
  const fields = [
    [L ? 'Project type' : 'Type de projet', data.type], ['Budget', data.budget], [L ? 'Deadline' : 'Délai', data.delai],
  ].filter(([, v]) => v).map(([name, value]) => ({ name, value: clean(value, 200), inline: true }));
  return {
    color: SITE_COLOR, title: '🌐 Demande envoyée depuis le portfolio',
    description: clean(noMentions(data.msg), 3500), fields,
    footer: { text: `${s.n} (@${s.h}) · ${L ? 'site en anglais' : 'site en français'}` }, timestamp: new Date().toISOString(),
  };
}

async function createTicket(env, b, gid, s, data, lang) {
  const cfg = await loadCfg(env, gid);
  if (!cfg.ch.c_tickets) throw new Error('Le serveur n\'est pas encore configuré (/setup).');
  cfg.seq = (cfg.seq || 0) + 1;
  await saveCfg(env, gid, cfg);
  const num = String(cfg.seq).padStart(4, '0');
  const userPerms = P.VIEW | P.SEND | P.HISTORY | P.ATTACH | P.EMBED_LINKS | P.ADD_REACTIONS;
  const base = [
    { id: gid, type: 0, allow: '0', deny: String(P.VIEW) },
    { id: env.DISCORD_APP_ID, type: 1, allow: String(userPerms | P.MANAGE_CHANNELS | P.MANAGE_WEBHOOKS), deny: '0' },
  ];
  if (cfg.roles.staff) base.push({ id: cfg.roles.staff, type: 0, allow: String(userPerms | P.MANAGE_MESSAGES), deny: '0' });
  const body = { name: `🌐・site-${num}`, type: T.TEXT, parent_id: cfg.ch.c_tickets, topic: `ticket:site:${s.u} · Demande du site #${num} · ${s.h}` };
  let chan;
  try { chan = await api(env, b, 'POST', `/guilds/${gid}/channels`, { ...body, permission_overwrites: [...base, { id: s.u, type: 1, allow: String(userPerms), deny: '0' }] }, { reason: `Demande du site de ${s.h}` }); }
  catch (e) { chan = await api(env, b, 'POST', `/guilds/${gid}/channels`, { ...body, permission_overwrites: base }, { reason: `Demande du site de ${s.h}` }); }

  const staffPing = cfg.roles.staff ? ` <@&${cfg.roles.staff}>` : '';
  await api(env, b, 'POST', `/channels/${chan.id}/messages`, {
    content: `<@${s.u}>${staffPing}`,
    allowed_mentions: { users: [s.u], roles: cfg.roles.staff ? [cfg.roles.staff] : [] },
    embeds: [briefEmbed(s, data, lang)], components: [ticketButtons(false)],
  });
  if (cfg.ch.notifs) {
    await api(env, b, 'POST', `/channels/${cfg.ch.notifs}/messages`, { allowed_mentions: { parse: [] }, embeds: [{ color: SITE_COLOR, title: `🌐 Nouvelle demande du site #${num}`, description: `Par <@${s.u}> · <#${chan.id}>\n${clean(data.type, 80)}`, timestamp: new Date().toISOString() }] });
  }
  const rec = { ch: chan.id, num };
  await env.NEOVV_KV.put(siteKey(gid, s.u), JSON.stringify(rec));
  return rec;
}

// Toutes les demandes ouvertes (tickets du site et tickets Discord), avec celles en attente de réponse
export async function listRequests(env, b, gid) {
  const channels = await api(env, b, 'GET', `/guilds/${gid}/channels`);
  const tickets = channels.filter((c) => String(c.topic || '').startsWith('ticket:')).slice(0, 35);
  const out = [];
  for (const ch of tickets) {
    const owner = ownerOf(ch);
    const type = String(ch.topic).split(':')[1];
    let last = null;
    const msgs = await api(env, b, 'GET', `/channels/${ch.id}/messages?limit=1`, undefined, { allow: [403, 404] });
    if (msgs?.[0]) last = simplify(msgs[0], owner, env.DISCORD_APP_ID);
    const label = String(ch.topic).split(' · ').slice(1).join(' · ');
    out.push({
      ch: ch.id, name: ch.name, type, site: type === 'site', owner, label,
      who: label.split(' · ').pop() || '', pending: pendingOf(last),
      last: last ? { kind: last.kind, name: last.name, text: (last.text || last.embeds[0]?.title || (last.files.length ? '📎' : '')).slice(0, 140), ts: last.ts } : null,
    });
  }
  out.sort((x, y) => (y.pending - x.pending) || String(y.last?.ts || '').localeCompare(String(x.last?.ts || '')));
  return out;
}

// Offre de la semaine : dates, services et lien vers le salon (public)
let offerMemo = null;
async function offerInfo(env) {
  const base = { start: OFFER.start, end: OFFER.end, services: OFFER.services.map(({ id, label, cost }) => ({ id, label, cost })), invite: null };
  if (offerMemo && offerMemo.t > Date.now() - 3600e3) return { ...base, invite: offerMemo.invite };
  const gid = await guildId(env);
  if (!gid) return base;
  let invite = await env.NEOVV_KV.get(`offer:invite:${gid}`);
  if (!invite) {
    const cfg = await loadCfg(env, gid);
    if (cfg.ch.offre) {
      const inv = await api(env, new Budget(2), 'POST', `/channels/${cfg.ch.offre}/invites`, { max_age: 0, max_uses: 0, unique: false }, { reason: 'Lien de l\'offre sur le portfolio' });
      invite = `https://discord.gg/${inv.code}`;
      await env.NEOVV_KV.put(`offer:invite:${gid}`, invite);
    }
  }
  if (invite) offerMemo = { t: Date.now(), invite };
  return { ...base, invite };
}

// ---------- API pour le site ----------
async function session(env, request) {
  const h = request.headers.get('Authorization') || '';
  return h.startsWith('Bearer ') ? unsign(env, h.slice(7)) : null;
}
async function readJson(request) { try { return await request.json(); } catch { return {}; } }

export async function handleSite(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env, request) });
  const path = url.pathname;
  try {
    if (path === '/auth/ready') return out(env, request, { ready: !!env.DISCORD_CLIENT_SECRET });
    if (path === '/auth/login') return await login(env, request, url);
    if (path === '/auth/callback') return await callback(env, request, url);

    if (path === '/api/offer') return out(env, request, await offerInfo(env));

    const s = await session(env, request);
    if (!s) return out(env, request, { error: 'auth' }, 401);
    const gid = await guildId(env);
    if (!gid) return out(env, request, { error: 'setup' }, 503);
    const b = new Budget(44);

    if (path === '/api/me' && request.method === 'GET') {
      const admin = await isAdmin(env, b, gid, s.u);
      const t = await getTicket(env, b, gid, s.u);
      return out(env, request, { user: { id: s.u, name: s.n, handle: s.h, avatar: avatarUrl({ id: s.u, avatar: s.a }), joined: !!s.j }, admin, guild: gid, ticket: t ? { num: t.num, ch: t.ch } : null });
    }

    if (path === '/api/brief' && request.method === 'POST') {
      if (await throttled(`brief-${s.u}`, 20)) return out(env, request, { error: 'slow' }, 429);
      const d = await readJson(request);
      const data = { type: clean(d.type, 80), budget: clean(d.budget, 60), delai: clean(d.delai, 60), msg: clean(d.msg, 3000) };
      if (data.msg.length < 5) return out(env, request, { error: 'empty' }, 400);
      const lang = d.lang === 'en' ? 'en' : 'fr';
      const t = await getTicket(env, b, gid, s.u);
      if (t) {
        await postAs(env, b, t.ch, { username: `${s.n}${CLIENT_TAG}`.slice(0, 80), avatar_url: avatarUrl({ id: s.u, avatar: s.a }), embeds: [briefEmbed(s, data, lang)] });
        return out(env, request, { ok: true, ticket: { num: t.num, ch: t.ch }, created: false });
      }
      const rec = await createTicket(env, b, gid, s, data, lang);
      return out(env, request, { ok: true, ticket: { num: rec.num, ch: rec.ch }, created: true });
    }

    if (path === '/api/chat') {
      const t = await getTicket(env, b, gid, s.u);
      if (!t) return out(env, request, { ticket: null, messages: [] });
      if (request.method === 'GET') {
        const messages = await readMessages(env, b, t.ch, s.u, url.searchParams.get('after'));
        return out(env, request, { ticket: { num: t.num, ch: t.ch }, guild: gid, messages });
      }
      if (request.method === 'POST') {
        if (await throttled(`msg-${s.u}`, 2)) return out(env, request, { error: 'slow' }, 429);
        const d = await readJson(request);
        const content = noMentions(clean(d.text, 1900));
        if (!content) return out(env, request, { error: 'empty' }, 400);
        const m = await postAs(env, b, t.ch, { content, username: `${s.n}${CLIENT_TAG}`.slice(0, 80), avatar_url: avatarUrl({ id: s.u, avatar: s.a }) });
        return out(env, request, { ok: true, message: simplify(m, s.u, env.DISCORD_APP_ID) });
      }
    }

    if (path.startsWith('/api/admin/')) {
      if (!(await isAdmin(env, b, gid, s.u))) return out(env, request, { error: 'forbidden' }, 403);
      if (path === '/api/admin/requests') {
        const list = await listRequests(env, b, gid);
        return out(env, request, { guild: gid, requests: list, pending: list.filter((x) => x.pending).length });
      }
      const chId = url.searchParams.get('ch') || '';
      if (!/^\d{1,25}$/.test(chId)) return out(env, request, { error: 'ch' }, 400);
      const ch = await api(env, b, 'GET', `/channels/${chId}`, undefined, { allow: [403, 404] });
      if (!ch || !String(ch.topic || '').startsWith('ticket:') || ch.guild_id && ch.guild_id !== gid) return out(env, request, { error: 'gone' }, 404);
      if (path === '/api/admin/chat' && request.method === 'GET') {
        return out(env, request, { messages: await readMessages(env, b, chId, ownerOf(ch), url.searchParams.get('after')) });
      }
      if (path === '/api/admin/chat' && request.method === 'POST') {
        const d = await readJson(request);
        const content = clean(d.text, 1900);
        if (!content) return out(env, request, { error: 'empty' }, 400);
        const m = await postAs(env, b, chId, { content, username: s.n.slice(0, 80), avatar_url: avatarUrl({ id: s.u, avatar: s.a }) });
        return out(env, request, { ok: true, message: simplify(m, ownerOf(ch), env.DISCORD_APP_ID) });
      }
    }
    return out(env, request, { error: 'not_found' }, 404);
  } catch (e) {
    console.log('site error', e.stack || e.message);
    if (e.status === 404) return out(env, request, { error: 'gone' }, 404);
    return out(env, request, { error: 'server' }, 500);
  }
}

// Texte de la commande /demandes (Discord)
export function requestsText(list) {
  const pending = list.filter((x) => x.pending);
  if (!list.length) return '📭 Aucune demande ouverte pour le moment.';
  const line = (x) => `${x.pending ? '🟠' : '🟢'} <#${x.ch}> · ${x.who || '?'}${x.last ? ` — ${x.last.kind === 'staff' ? 'toi' : x.last.name} : ${x.last.text.slice(0, 60)}` : ''}`;
  return [`📥 **${pending.length} demande${pending.length > 1 ? 's' : ''} en attente** sur ${list.length} ouverte${list.length > 1 ? 's' : ''}`, '', ...list.slice(0, 20).map(line), '', '🟠 = le client attend ta réponse · 🟢 = tu as répondu en dernier'].join('\n');
}
