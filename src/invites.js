// Offre de la semaine : services gratuits contre des invitations.
// - Chaque arrivée est attribuée à l'invitation utilisée (comparaison du nombre d'utilisations).
// - Une invitation compte si le compte invité a au moins OFFER.minAccountDays jours,
//   s'il n'avait jamais été compté avant, et tant qu'il reste sur le serveur.
import { api } from './discord.js';
import { OFFER } from './texts.js';

const DAY = 864e5;
const created = (id) => Number((BigInt(id) >> 22n) + 1420070400000n);
export const offerOpen = (t = Date.now()) => t >= Date.parse(OFFER.start) && t < Date.parse(OFFER.end);
export const offerOver = (t = Date.now()) => t >= Date.parse(OFFER.end);

const recKey = (gid, uid) => `inv:${gid}:${uid}`;
export async function getRecord(env, gid, uid) {
  const raw = await env.NEOVV_KV.get(recKey(gid, uid));
  return raw ? JSON.parse(raw) : { members: {}, spent: 0, bonus: 0, claims: [] };
}
const saveRecord = (env, gid, uid, rec) => env.NEOVV_KV.put(recKey(gid, uid), JSON.stringify(rec));

export function totals(rec) {
  const list = Object.values(rec.members || {});
  const valid = list.filter((m) => m.ok && !m.left).length + (rec.bonus || 0);
  return {
    valid, spent: rec.spent || 0, available: Math.max(0, valid - (rec.spent || 0)),
    left: list.filter((m) => m.ok && m.left).length,
    refused: list.filter((m) => !m.ok).length,
  };
}

// Photo des invitations du serveur (code → utilisations), gardée par la connexion Gateway
export async function snapshot(env, b, gid) {
  const list = await api(env, b, 'GET', `/guilds/${gid}/invites`);
  return Object.fromEntries(list.map((i) => [i.code, { uses: i.uses || 0, inviter: i.inviter?.id || null }]));
}

// Arrivée d'un membre : retrouve l'invitation utilisée et la compte pour son propriétaire
export async function onJoin(env, b, store, gid, user) {
  const before = await store.get(`invsnap:${gid}`);
  const now = await snapshot(env, b, gid);
  await store.put(`invsnap:${gid}`, now);
  if (!before) return { owner: null, why: 'photo des invitations pas encore prête' };
  const used = Object.entries(now).filter(([code, x]) => x.uses > (before[code]?.uses ?? 0));
  if (used.length !== 1) return { owner: null, why: used.length ? 'plusieurs arrivées en même temps' : 'lien introuvable (lien personnalisé ou expiré)' }; // ambigu : on ne devine pas
  const [code, inv] = used[0];
  const owner = (await env.NEOVV_KV.get(`invcode:${code}`)) || inv.inviter;
  if (!owner || owner === user.id || owner === env.DISCORD_APP_ID) return { owner: null, code, why: 'lien du serveur ou du portfolio' };

  const seenKey = `invby:${gid}:${user.id}`;
  const already = await env.NEOVV_KV.get(seenKey);
  const rec = await getRecord(env, gid, owner);
  const m = rec.members[user.id];
  let back = false, why = '';
  if (m) { m.left = 0; back = true; }          // il revient : on le recompte s'il comptait déjà
  else if (!already) {
    const age = (Date.now() - created(user.id)) / DAY;
    why = !offerOpen() ? 'hors période' : age < OFFER.minAccountDays ? 'compte trop récent' : '';
    rec.members[user.id] = { at: Date.now(), ok: why ? 0 : 1, left: 0, ...(why ? { why } : {}) };
    await env.NEOVV_KV.put(seenKey, owner);
  } else return { owner, counted: false, why: 'déjà venu sur le serveur' };
  await saveRecord(env, gid, owner, rec);
  return { owner, counted: !!rec.members[user.id].ok, back, why: rec.members[user.id].why || why, total: totals(rec).valid };
}

// Départ d'un membre : son invitation ne compte plus
export async function onLeave(env, gid, user) {
  const owner = await env.NEOVV_KV.get(`invby:${gid}:${user.id}`);
  if (!owner) return null;
  const rec = await getRecord(env, gid, owner);
  if (!rec.members[user.id] || rec.members[user.id].left) return null;
  rec.members[user.id].left = 1;
  await saveRecord(env, gid, owner, rec);
  return { owner, counted: !!rec.members[user.id].ok, total: totals(rec).valid };
}

// Lien d'invitation personnel (créé par le bot, attribué à la personne)
export async function personalLink(env, b, gid, channelId, uid) {
  const key = `invlink:${gid}:${uid}`;
  const code = await env.NEOVV_KV.get(key);
  if (code) {
    const ok = await api(env, b, 'GET', `/invites/${code}`, undefined, { allow: [404] });
    if (ok) return code;
  }
  const inv = await api(env, b, 'POST', `/channels/${channelId}/invites`, { max_age: 0, max_uses: 0, unique: true }, { reason: `Lien d'invitation de ${uid}` });
  await env.NEOVV_KV.put(key, inv.code);
  await env.NEOVV_KV.put(`invcode:${inv.code}`, uid);
  return inv.code;
}

// Réserve les invitations pour un service ; renvoie le service ou une erreur lisible
export async function spend(env, gid, uid, serviceId) {
  const s = OFFER.services.find((x) => x.id === serviceId);
  if (!s) throw new Error('Service inconnu.');
  const rec = await getRecord(env, gid, uid);
  const t = totals(rec);
  const cost = s.cost || 0;
  if (t.available < cost) throw new Error(`Il te faut ${cost} invitations pour ${s.label}, tu en as ${t.available}.`);
  rec.spent = (rec.spent || 0) + cost;
  rec.claims = [...(rec.claims || []), { id: s.id, cost, at: Date.now() }];
  await saveRecord(env, gid, uid, rec);
  return { service: s, before: t.available, after: t.available - cost };
}

export async function refund(env, gid, uid, cost) {
  const rec = await getRecord(env, gid, uid);
  rec.spent = Math.max(0, (rec.spent || 0) - cost);
  await saveRecord(env, gid, uid, rec);
}

export async function adjust(env, gid, uid, delta) {
  const rec = await getRecord(env, gid, uid);
  rec.bonus = (rec.bonus || 0) + delta;
  await saveRecord(env, gid, uid, rec);
  return totals(rec);
}

// ---------- suivi staff : classement de toutes les invitations ----------
export async function allRecords(env, gid) {
  const rows = [];
  let cursor;
  do {
    const l = await env.NEOVV_KV.list({ prefix: `inv:${gid}:`, cursor });
    for (const k of l.keys) {
      const raw = await env.NEOVV_KV.get(k.name);
      if (raw) rows.push({ uid: k.name.split(':')[2], t: totals(JSON.parse(raw)) });
    }
    cursor = l.list_complete === false ? l.cursor : null;
  } while (cursor);
  return rows;
}

const s = (n, one, many) => `${n} ${n > 1 ? many : one}`;
export function boardPayload(rows) {
  const list = rows.filter((r) => r.t.valid || r.t.left || r.t.refused || r.t.spent)
    .sort((a, c) => c.t.valid - a.t.valid || c.t.available - a.t.available);
  const lines = list.slice(0, 40).map((r, k) => {
    const extra = [
      r.t.left ? s(r.t.left, 'partie', 'parties') : '',
      r.t.refused ? s(r.t.refused, 'non comptée', 'non comptées') : '',
      r.t.spent ? s(r.t.spent, 'utilisée', 'utilisées') : '',
    ].filter(Boolean).join(' · ');
    const medal = ['🥇', '🥈', '🥉'][k] || `**${k + 1}.**`;
    return `${medal} <@${r.uid}> · **${s(r.t.valid, 'invitation', 'invitations')}**${extra ? ` (${extra})` : ''} → ${r.t.available} dispo`;
  });
  if (list.length > 40) lines.push(`… et ${list.length - 40} autres.`);
  const valid = list.reduce((n, r) => n + r.t.valid, 0);
  return {
    allowed_mentions: { parse: [] },
    embeds: [{
      color: 0xf59e0b,
      title: '📊 Classement des invitations',
      description: lines.length ? lines.join('\n') : 'Personne n\'a encore fait venir quelqu\'un.',
      fields: [
        { name: 'Total', value: `${s(valid, 'invitation valide', 'invitations valides')} pour ${s(list.length, 'membre', 'membres')}.`, inline: false },
        { name: 'À savoir', value: '« dispo » = invitations valides − utilisées. Chaque arrivée et chaque départ est détaillé en dessous.\nCorriger un compteur : `/invitations membre:@x ajuster:5` (ou -5).' },
      ],
      footer: { text: 'Mis à jour automatiquement' },
      timestamp: new Date().toISOString(),
    }],
    components: [{ type: 1, components: [{ type: 2, style: 2, label: 'Actualiser', custom_id: 'invboard:refresh', emoji: { name: '🔄' } }] }],
  };
}

// Met à jour (ou crée) le message du classement dans le salon staff
export async function refreshBoard(env, b, gid, cfg) {
  if (!cfg) { const raw = await env.NEOVV_KV.get(`cfg:${gid}`); cfg = raw ? JSON.parse(raw) : null; }
  const cid = cfg?.ch?.suivi_inv;
  if (!cid) return;
  const payload = boardPayload(await allRecords(env, gid));
  const key = `invboard:${gid}:${cid}`;
  const mid = await env.NEOVV_KV.get(key);
  let m = mid ? await api(env, b, 'PATCH', `/channels/${cid}/messages/${mid}`, payload, { allow: [404] }) : null;
  if (!m) {
    m = await api(env, b, 'POST', `/channels/${cid}/messages`, payload);
    await env.NEOVV_KV.put(key, m.id);
    await api(env, b, 'PUT', `/channels/${cid}/pins/${m.id}`, undefined, { allow: [403, 404] }).catch(() => {});
  }
}

// Ligne de suivi pour une arrivée ou un départ
export function trackLine(join, user, res) {
  const who = `<@${user.id}> (${user.username})`;
  if (!join) return `➖ ${who} est parti · −1 pour <@${res.owner}> (${s(res.total, 'invitation valide', 'invitations valides')})`;
  if (!res?.owner) return `❔ ${who} a rejoint · pas attribué : ${res?.why || 'lien inconnu'}`;
  const st = res.counted ? `✅ comptée${res.back ? ' (de retour)' : ''}` : `❌ non comptée : ${res.why}`;
  return `➕ ${who} a rejoint avec le lien de <@${res.owner}> · ${st}${res.counted ? ` · total ${res.total}` : ''}`;
}
