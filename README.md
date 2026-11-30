# Bot Neovv

Bot Discord du serveur Neovv. Il tourne gratuitement sur Cloudflare Workers, sans serveur à garder allumé.

## Ce qu'il fait

- **/setup** : construit tout le serveur en 4 étapes (rôles, salons, mode communauté, forums, AutoMod, écran d'accueil, icône, messages). Tu peux le relancer à tout moment : il met à jour sans rien dupliquer.
- **Règlement** : bouton « J'accepte » qui donne le rôle ✅ Membre et ouvre le serveur.
- **Rôles** : menus pour les notifications (Annonces, Free, Dispos) et les centres d'intérêt.
- **Tickets** : Commande, Devis, Portfolio, Question, Problème, Partenariat, Signalement. Chaque ticket ouvre un salon privé avec le brief du client, un bouton « Prendre en charge » et un bouton « Fermer ». À la fermeture, une copie de la discussion part dans 📋・logs-tickets et en message privé au client.
- **/client @membre** : donne le rôle 💎 Client (staff).
- **/avis** : les clients laissent une note et un avis, publié dans ⭐・avis.
- **/fermer** et **/ajouter @membre** dans un ticket.

## Structure du serveur

| Catégorie | Salons |
|---|---|
| ➜ Infos | 📢 annonces, 👋 bienvenue, 📖 règlement, ℹ️ infos, 🎭 rôles |
| ➜ Services | 💼 services, 🖼️ réalisations (forum), ⭐ avis, ❓ faq |
| ➜ Commandes | 🛒 commander, 🌐 création-portfolio, 💎 espace-clients, 🔊 Réunion client |
| ➜ Free Neovv | 🎁 free-neovv (forum), 🙋 demandes-free |
| ➜ Communauté | 💬 général, 🎨 vos-créations, 🤖 commandes-bots, 🔊 Vocal, 🎧 Chill |
| ➜ Support | 🎫 support |
| ➜ Tickets | (salons privés créés par le bot) |
| ➜ Staff | 🔔 notifications, 📋 logs-tickets, 🛡️ logs-modération, 💬 staff, 🔊 Réunion staff |

Rôles : 👑 Fondateur, 🛡️ Staff, 🤝 Partenaire, 💎 Client, ✅ Membre, 🔔 Annonces, 🎁 Free, 📢 Dispos, 🎮 Roblox, 🤖 Discord, 🌐 Web, 🎨 Graphisme.

Avant d'accepter le règlement, un nouveau venu ne voit que la catégorie Infos.

## Mise en ligne

1. Créer l'application sur https://discord.com/developers/applications (nom « Neovv »).
2. Déployer ce dépôt sur Cloudflare Workers (Workers & Pages → Créer → Importer un dépôt GitHub).
3. Dans Cloudflare, onglet Paramètres → Variables :
   - `DISCORD_APP_ID` : l'Application ID
   - `DISCORD_PUBLIC_KEY` : la Public Key
   - `DISCORD_TOKEN` : le token du bot, **en secret** (à coller soi-même, ne jamais le partager)
4. Dans le portail Discord, « Interactions Endpoint URL » : `https://neovv-bot.<ton-sous-domaine>.workers.dev/interactions`
5. Inviter le bot avec la permission Administrateur, puis taper **/setup** sur le serveur.

## Bots complémentaires conseillés

- **Wick** : anti-raid et anti-nuke. Place son rôle tout en haut, juste sous le tien.
- **Beemo** : détection légère des raids de comptes automatiques, en plus de Wick.
- **Carl-bot** (facultatif) : journaux des messages supprimés ou modifiés, rappels.

L'AutoMod de Discord (mots interdits, mentions de masse, spam, invitations) est déjà configuré par /setup.

## Tests

`npm test` lance une simulation complète sur une fausse API Discord.
