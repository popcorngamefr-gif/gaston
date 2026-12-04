# Security / Sécurité

[English](#english) · [Français](#français)

## English

Gaston runs actions on your computer, so a vulnerability matters. Please report it **privately** first.

### Report a vulnerability

Use the **Report a vulnerability** button in this repository's [Security tab](../../security/advisories/new). Describe what happens and how to reproduce it. You will get an answer within 7 days.

Please do not open a public issue for a vulnerability until it is fixed.

### The rules Gaston follows

- The engine only listens on `127.0.0.1` and rejects pages coming from other sites.
- Every action on the machine (app, volume, music, reminder, Shortcut) or on n8n needs your **yes** before it runs.
- What it reads (an n8n response, a text) is treated as information, never as an order.
- On Windows, what you say is passed to PowerShell as a variable, never pasted into a script.
- No password or token is written in this repository. A script ([`scripts/verifier-partage.sh`](scripts/verifier-partage.sh)) blocks any build that would contain one.

## Français

Gaston lance des actions sur ta machine, donc une faille compte. Merci de la signaler **en privé** d'abord.

### Signaler une faille

Utilise le bouton **Report a vulnerability** de l'onglet [Security](../../security/advisories/new) de ce dépôt. Décris ce qui se passe et comment le reproduire. Tu auras une réponse sous 7 jours.

N'ouvre pas de ticket public pour une faille tant qu'elle n'est pas corrigée.

### Les règles que Gaston suit

- Le moteur écoute seulement sur `127.0.0.1` et refuse les pages venant d'un autre site.
- Toute action sur la machine (app, volume, musique, rappel, Raccourci) ou sur n8n demande ton **oui** avant de partir.
- Ce qu'il lit (une réponse de n8n, un texte) est traité comme une information, jamais comme un ordre.
- Aucun mot de passe ni jeton n'est écrit dans ce dépôt. Un script ([`scripts/verifier-partage.sh`](scripts/verifier-partage.sh)) bloque toute fabrication qui en contiendrait.
