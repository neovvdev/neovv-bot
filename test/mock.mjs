// Test complet du bot sur une fausse API Discord (aucun appel réseau réel)
import worker from '../src/index.js';
import { webcrypto as wc } from 'node:crypto';

const APP = '900000000000000001', GUILD = '800000000000000001', OWNER = '700000000000000001', USER = '700000000000000002';
let idc = 1000n; const nid = () => String(++idc);
const kv = new Map();
const env = { DISCORD_TOKEN: 'x', DISCORD_APP_ID: APP, DISCORD_API: 'https://mock/api', NEOVV_KV: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => kv.set(k, v) } };

// ----- état du faux serveur -----
const S = {
  guild: { id: GUILD, name: 'Test', features: [], verification_level: 0, icon: null },
  roles: [{ id: GUILD, name: '@everyone', position: 0, permissions: '0', color: 0, hoist: false }, { id: nid(), name: 'Neovv', position: 1, permissions: '8', color: 0, hoist: false, managed: true, tags: { bot_id: APP } }],
  channels: [], messages: {}, automod: [], members: { [OWNER]: new Set(), [USER]: new Set() }, commands: null, edits: [], calls: 0, dms: 0,
};
const cat = nid(); S.channels.push({ id: cat, name: 'Salons textuels', type: 4 }, { id: nid(), name: 'général', type: 0, parent_id: cat }, { id: nid(), name: 'Salons vocaux', type: 4 });
S.channels.push({ id: nid(), name: 'Général', type: 2, parent_id: S.channels[2].id });

const J = (o, s = 200) => new Response(o === null ? null : JSON.stringify(o), { status: o === null ? 204 : s, headers: { 'Content-Type': 'application/json' } });
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const m = (init.method || 'GET').toUpperCase();
  const path = url.replace('https://mock/api', '');
  let body = null;
  if (init.body && typeof init.body === 'string') body = JSON.parse(init.body);
  if (init.body instanceof FormData) body = JSON.parse(init.body.get('payload_json')), body.__file = await init.body.get('files[0]').text();
  if (path.startsWith('/webhooks/')) { S.edits.push({ m, body }); return J({}); }
  S.calls++;
  let r;
  if ((r = path.match(/^\/applications\/\d+\/commands$/)) && m === 'PUT') { S.commands = body; return J(body); }
  if (path === `/guilds/${GUILD}` && m === 'GET') return J(S.guild);
  if (path === `/guilds/${GUILD}` && m === 'PATCH') {
    if (body.features?.includes('COMMUNITY') && (!body.rules_channel_id || !body.public_updates_channel_id)) return J({ message: 'need channels' }, 400);
    Object.assign(S.guild, body); return J(S.guild);
  }
  if (path === `/guilds/${GUILD}/roles` && m === 'GET') return J(S.roles);
  if (path === `/guilds/${GUILD}/roles` && m === 'POST') { const role = { id: nid(), position: 1, ...body }; S.roles.forEach((x) => { if (x.position >= 1) x.position++; }); S.roles.push(role); return J(role); }
  if (path === `/guilds/${GUILD}/roles` && m === 'PATCH') { for (const o of body) { const x = S.roles.find((y) => y.id === o.id); if (x) x.position = o.position; } return J(S.roles); }
  if ((r = path.match(/^\/guilds\/\d+\/roles\/(\d+)$/)) && m === 'PATCH') { const x = S.roles.find((y) => y.id === r[1]); Object.assign(x, body); return J(x); }
  if ((r = path.match(/^\/guilds\/\d+\/members\/(\d+)\/roles\/(\d+)$/))) { (S.members[r[1]] ||= new Set())[m === 'PUT' ? 'add' : 'delete'](r[2]); return J(null); }
  if (path === `/guilds/${GUILD}/channels` && m === 'GET') return J(S.channels);
  if (path === `/guilds/${GUILD}/channels` && m === 'POST') {
    if ([5, 15].includes(body.type) && !S.guild.features.includes('COMMUNITY')) return J({ message: 'community required' }, 400);
    const c = { id: nid(), ...body }; S.channels.push(c); return J(c);
  }
  if (path === `/guilds/${GUILD}/channels` && m === 'PATCH') { for (const o of body) Object.assign(S.channels.find((y) => y.id === o.id) || {}, o); return J(null); }
  if (path === `/guilds/${GUILD}/welcome-screen`) { S.welcome = body; return J(body); }
  if (path === `/guilds/${GUILD}/auto-moderation/rules` && m === 'GET') return J(S.automod);
  if (path === `/guilds/${GUILD}/auto-moderation/rules` && m === 'POST') { const a = { id: nid(), ...body }; S.automod.push(a); return J(a); }
  if ((r = path.match(/^\/channels\/(\d+)$/))) {
    const c = S.channels.find((y) => y.id === r[1]);
    if (!c) return J({ message: 'Unknown Channel' }, 404);
    if (m === 'GET') return J(c);
    if (m === 'PATCH') { Object.assign(c, body); return J(c); }
    if (m === 'DELETE') { S.channels = S.channels.filter((y) => y.id !== r[1]); return J(c); }
  }
  if ((r = path.match(/^\/channels\/(\d+)\/messages(\?.*)?$/))) {
    if (m === 'GET') return J([...(S.messages[r[1]] || [])].reverse());
    const msg = { id: nid(), channel_id: r[1], author: { username: 'Neovv' }, timestamp: new Date().toISOString(), embeds: [], ...body };
    (S.messages[r[1]] ||= []).push(msg); return J(msg);
  }
  if ((r = path.match(/^\/channels\/(\d+)\/messages\/(\d+)$/)) && m === 'PATCH') { const x = (S.messages[r[1]] || []).find((y) => y.id === r[2]); if (!x) return J({ message: 'Unknown Message' }, 404); Object.assign(x, body); return J(x); }
  if ((r = path.match(/^\/channels\/(\d+)\/threads$/))) { const t = { id: nid(), name: body.name, type: 11, parent_id: r[1] }; S.channels.push(t); (S.messages[t.id] ||= []).push({ id: nid(), ...body.message }); return J(t); }
  if ((r = path.match(/^\/channels\/(\d+)\/permissions\/(\d+)$/))) { const c = S.channels.find((y) => y.id === r[1]); c.permission_overwrites = [...(c.permission_overwrites || []), { id: r[2], ...body }]; return J(null); }
  if (path === '/users/@me/channels') { const c = { id: nid(), type: 1 }; S.dmChan = c.id; return J(c); }
  return J({ message: `mock: route inconnue ${m} ${path}` }, 404);
};

// ----- signatures -----
const kp = await wc.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
env.DISCORD_PUBLIC_KEY = Buffer.from(await wc.subtle.exportKey('raw', kp.publicKey)).toString('hex');
async function send(payload, { badSig = false } = {}) {
  const body = JSON.stringify({ application_id: APP, token: 'tok', guild_id: GUILD, ...payload });
  const ts = String(Date.now());
  const sig = Buffer.from(await wc.subtle.sign('Ed25519', kp.privateKey, new TextEncoder().encode(ts + body))).toString('hex');
  const req = new Request('https://bot/interactions', { method: 'POST', body, headers: { 'X-Signature-Ed25519': badSig ? '00'.repeat(64) : sig, 'X-Signature-Timestamp': ts } });
  const tasks = [];
  const res = await worker.fetch(req, env, { waitUntil: (p) => tasks.push(p) });
  await Promise.all(tasks);
  return { status: res.status, json: res.status === 200 ? await res.json() : null };
}
const member = (uid, extra = {}) => ({ user: { id: uid, username: uid === OWNER ? 'neovv' : 'client1' }, roles: [...(S.members[uid] || [])], permissions: uid === OWNER ? '8' : '0', ...extra });
const lastEdit = () => S.edits.at(-1)?.body;
const ok = (cond, label) => { console.log(cond ? '✅' : '❌', label); if (!cond) process.exitCode = 1; };
const cfg = () => JSON.parse(kv.get(`cfg:${GUILD}`));

// ----- scénario -----
ok((await send({ type: 1 }, { badSig: true })).status === 401, 'signature invalide refusée');
ok((await send({ type: 1 })).json.type === 1 && S.commands?.length === 5, 'PING + 5 commandes enregistrées');

let calls0 = S.calls;
let r = await send({ type: 2, data: { name: 'setup' }, member: member(OWNER), channel_id: '1' });
ok(r.json.type === 5, '/setup répond en différé');
console.log('   étape 1 :', S.calls - calls0, 'appels'); ok(S.calls - calls0 <= 46, 'étape 1 sous la limite');
ok(lastEdit().components?.[0]?.components?.[0]?.custom_id === 'setup:next:1', 'bouton étape 2');
for (let step = 1; step <= 3; step++) {
  calls0 = S.calls;
  r = await send({ type: 3, data: { custom_id: `setup:next:${step}` }, member: member(OWNER), message: {} });
  console.log(`   étape ${step + 1} :`, S.calls - calls0, 'appels'); ok(S.calls - calls0 <= 46, `étape ${step + 1} sous la limite`);
}
console.log('   message final :', lastEdit().content.split('\n').slice(0, 7).join(' | '));
const roles = S.roles.filter((x) => x.name !== '@everyone' && !x.managed);
ok(roles.length === 12, `12 rôles créés (${roles.length})`);
const cats = S.channels.filter((c) => c.type === 4);
ok(cats.length === 8, `8 catégories (${cats.map((c) => c.name).join(', ')})`);
ok(S.guild.features.includes('COMMUNITY') && S.guild.rules_channel_id === cfg().ch.reglement, 'mode communauté + salon règlement');
ok(S.channels.some((c) => c.type === 5) && S.channels.filter((c) => c.type === 15).length === 2, 'salon annonces + 2 forums');
ok(S.automod.length === 4, '4 règles AutoMod');
ok(!!S.guild.icon, 'icône du serveur posée');
ok(S.welcome?.welcome_channels?.length === 4, 'écran d\'accueil');
ok(!S.channels.some((c) => ['général', 'Général', 'Salons textuels', 'Salons vocaux'].includes(c.name)), 'salons par défaut supprimés');
ok(Object.keys(cfg().panels).length === 11, `11 panneaux postés (${Object.keys(cfg().panels).length})`);
ok(S.members[OWNER].has(cfg().roles.founder), 'Fondateur donné au propriétaire');
const order = cats.sort((a, c) => a.position - c.position).map((c) => c.name);
ok(order[0] === '➜ Infos' && order.at(-1) === '➜ Staff', 'ordre des catégories');
const nonCat = S.channels.filter((c) => c.type !== 4 && c.type !== 11);
console.log('   salons :', nonCat.length);

// deuxième passage : rien ne doit être dupliqué
const before = { r: S.roles.length, c: S.channels.length, a: S.automod.length, m: Object.values(S.messages).flat().length };
calls0 = S.calls;
await send({ type: 2, data: { name: 'setup' }, member: member(OWNER), channel_id: '1' });
for (let step = 1; step <= 3; step++) await send({ type: 3, data: { custom_id: `setup:next:${step}` }, member: member(OWNER), message: {} });
ok(S.roles.length === before.r && S.channels.length === before.c && S.automod.length === before.a, 'relancer /setup ne duplique rien');
ok(Object.values(S.messages).flat().length === before.m, 'panneaux modifiés, pas reproduits');
console.log('   relance complète :', S.calls - calls0, 'appels');

// règlement + rôles
r = await send({ type: 3, data: { custom_id: 'verify:accept' }, member: member(USER) });
ok(r.json.type === 5 && S.members[USER].has(cfg().roles.member), 'bouton règlement → rôle Membre');
r = await send({ type: 3, data: { custom_id: 'roles:notif', values: ['n_free', 'n_annonces'] }, member: member(USER) });
ok(S.members[USER].has(cfg().roles.n_free) && S.members[USER].has(cfg().roles.n_annonces), 'menu rôles : ajout');
await send({ type: 3, data: { custom_id: 'roles:notif', values: ['n_free'] }, member: member(USER) });
ok(!S.members[USER].has(cfg().roles.n_annonces), 'menu rôles : retrait');

// ticket
r = await send({ type: 3, data: { custom_id: 'ticket:commande' }, member: member(USER) });
ok(r.json.type === 9 && r.json.data.components.length === 5, 'bouton commande → formulaire 5 champs');
const modal = { type: 5, member: member(USER), data: { custom_id: 'tmodal:commande', components: [
  { components: [{ custom_id: 'type', value: 'Bot Discord' }] }, { components: [{ custom_id: 'desc', value: 'Un bot de tickets' }] },
  { components: [{ custom_id: 'budget', value: '60 €' }] }, { components: [{ custom_id: 'delai', value: '2 semaines' }] }, { components: [{ custom_id: 'refs', value: '' }] }] } };
await send(modal);
const tk = S.channels.find((c) => String(c.topic || '').startsWith(`ticket:commande:${USER}`));
ok(!!tk && tk.name === '🛒・commande-0001' && tk.parent_id === cfg().ch.c_tickets, `ticket créé (${tk?.name})`);
ok(S.messages[tk.id]?.[0]?.embeds?.[0]?.fields?.length === 4, 'brief dans le ticket (champ vide ignoré)');
ok((S.messages[cfg().ch.notifs] || []).length === 1, 'notification staff');
await send(modal);
ok(lastEdit().content.includes('déjà'), 'pas de 2e ticket du même type');
r = await send({ type: 3, data: { custom_id: 'tclaim' }, member: member(USER), message: S.messages[tk.id][0], channel: tk, channel_id: tk.id });
ok(r.json.data.content?.includes('staff'), 'client ne peut pas prendre en charge');
r = await send({ type: 3, data: { custom_id: 'tclaim' }, member: member(OWNER), message: S.messages[tk.id][0], channel: tk, channel_id: tk.id });
ok(r.json.type === 7 && r.json.data.embeds[0].fields.at(-1).value === `<@${OWNER}>`, 'staff prend en charge');
r = await send({ type: 3, data: { custom_id: 'support:x' }, member: member(USER) });
r = await send({ type: 3, data: { custom_id: 'tclose' }, member: member(USER), channel: { id: tk.id, name: tk.name }, channel_id: tk.id });
ok(r.json.data.components?.[0]?.components?.[0]?.custom_id === 'tclose:yes', 'demande de confirmation (sans topic)');
(S.messages[tk.id] ||= []).push({ id: nid(), author: { username: 'client1' }, content: 'Merci !', timestamp: new Date().toISOString() });
await send({ type: 3, data: { custom_id: 'tclose:yes' }, member: member(USER), channel: tk, channel_id: tk.id });
ok(!S.channels.some((c) => c.id === tk.id), 'ticket supprimé');
const log = (S.messages[cfg().ch.logs_tickets] || [])[0];
ok(log?.__file?.includes('Merci !'), 'transcription envoyée dans les logs');
ok((S.messages[S.dmChan] || []).length === 1, 'copie envoyée en MP');

// support (menu) et avis
r = await send({ type: 3, data: { custom_id: 'ticket:select', values: ['partenariat'] }, member: member(USER) });
ok(r.json.type === 9 && r.json.data.custom_id === 'tmodal:partenariat', 'menu support → formulaire partenariat');
r = await send({ type: 2, data: { name: 'avis' }, member: member(USER) });
ok(r.json.data.content?.includes('Client'), '/avis refusé sans rôle Client');
await send({ type: 2, data: { name: 'client', options: [{ value: USER }] }, member: member(OWNER) });
ok(S.members[USER].has(cfg().roles.client), '/client donne le rôle');
r = await send({ type: 2, data: { name: 'avis' }, member: member(USER) });
ok(r.json.type === 9, '/avis ouvre le formulaire pour un client');
await send({ type: 5, member: member(USER), data: { custom_id: 'avis:submit', components: [{ components: [{ custom_id: 'note', value: '5' }] }, { components: [{ custom_id: 'projet', value: 'Bot Discord' }] }, { components: [{ custom_id: 'texte', value: 'Rapide et propre, je recommande.' }] }] } });
const av = (S.messages[cfg().ch.avis] || []).at(-1);
ok(av?.embeds?.[0]?.title === '★★★★★', 'avis publié');
r = await send({ type: 5, member: member(USER), data: { custom_id: 'avis:submit', components: [{ components: [{ custom_id: 'note', value: '9' }] }, { components: [{ custom_id: 'projet', value: 'x' }] }, { components: [{ custom_id: 'texte', value: 'xxxxxxxxxxxx' }] }] } });
ok(r.json.data.content?.includes('entre 1 et 5'), 'note invalide refusée');
console.log('\nTerminé.');
