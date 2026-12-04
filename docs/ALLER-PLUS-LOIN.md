# Aller plus loin / Going further

[Français](#français) · [English](#english)

## Français

Gaston démarre simple. Tout ce qui suit est **optionnel** : c'est pour celles et ceux qui veulent en faire un assistant sur mesure.

### 1. Changer de cerveau

Réglages, onglet **Cerveau**.

- **Profils** : Éclair, Réactif, Malin, Costaud, Monstre. Chacun règle le modèle, la qualité de la voix et le temps d'écoute selon ta machine.
- **N'importe quel modèle Ollama** : champ « Ou un autre modèle Ollama ». Tape son nom exact (par exemple `mistral-small3.2`, `gemma3:12b`, `llama3.1:8b`), clique sur **Télécharger**, puis **Utiliser**. La liste complète est sur [ollama.com/library](https://ollama.com/library).
- Pour les actions (n8n, Mac, Windows), prends un modèle qui gère bien les **outils** (tool calling). Les modèles Qwen3 le font très bien.
- Un seul modèle tourne à la fois. Compte environ la taille du modèle en mémoire vive, plus 4 Go pour la voix.

### 2. Réécrire sa personnalité

Réglages, onglet **Caractère**.

- **Personnalité de base** : un simple texte, relu à chaque message. Fais-en un majordome, un prof patient, un coach sportif, un pote qui chambre. Tu peux aussi l'éditer dans le fichier `~/.assistant-daron/personnalite.md`.
- Deux mots sont remplacés automatiquement : `{nom}` (son nom) et `{utilisateur}` (ton prénom). `{langage}` insère le niveau de langage choisi.
- **Niveau de langage** : Poli (par défaut), Familier, ou Fleuri (gros mots autorisés).
- **Caractère du moment** : il évolue après chaque conversation. Tu peux le lire, le corriger, le remettre à zéro ou le **figer**.
- **Voir le prompt complet** : montre exactement ce que le cerveau reçoit. C'est le meilleur outil pour comprendre et régler son comportement.

### 3. Sa mémoire

Onglet **Mémoire** : tout ce qu'il a retenu sur toi, une ligne par fait. Tu peux supprimer chaque ligne. Dis-lui « retiens que… » pour ajouter un fait.

### 4. Sa voix

Onglet **Voix**.

- Importe 10 à 15 secondes d'audio propre (m4a, mp3, wav), ou enregistre-toi au micro. Garde plusieurs voix et change quand tu veux.
- **Qualité** de 8 (rapide) à 24 (soignée).
- **Voix du système** en secours, instantanée.
- Ne clone que ta propre voix, ou celle de quelqu'un qui est d'accord.

### 5. Son visage

Onglet **Visage** : importe un modèle 3D (GLB, FBX, OBJ ou PLY) pour remplacer l'orbe. Un scan fait avec une app gratuite comme Scaniverse marche bien. Règle l'orientation et la hauteur de la bouche.

### 6. L'écoute

- **Bouton** : clique ou maintiens la barre espace.
- **Mains libres** : il t'écoute quand tu dis son nom (le « mot de réveil », réglable dans Caractère).
- **Raccourci global** : Option + Espace (Mac), Ctrl + Alt + Espace (Windows).
- Tu peux lui couper la parole. Règle la **sensibilité** du micro avec le vumètre si ta pièce est bruyante.

### 7. Les actions sur la machine

| Action | Mac | Windows |
| --- | --- | --- |
| Ouvrir une app | oui | oui |
| Régler le volume | oui | oui |
| Piloter la musique (Music, Spotify) | oui | oui (touches multimédia) |
| Créer un rappel | oui (app Rappels) | non |
| Lancer un Raccourci Apple | oui, après ton oui | non |

Les actions sont en **liste fermée** : Gaston ne peut rien faire d'autre (pas de fichiers, pas de mails, pas de clics). Pour aller au-delà, passe par n8n.

### 8. Le brancher à tout le reste avec n8n

[n8n](https://n8n.io) est un outil d'automatisation open source, que tu peux héberger toi-même. C'est la porte ouverte vers des centaines de services : mail, agenda, domotique, fichiers, notes…

1. Dans n8n, active le **serveur MCP** de ton instance et crée un jeton d'accès.
2. Dans Gaston, onglet **n8n** : colle l'adresse de ton instance et le jeton.
3. Choisis les workflows qu'il a le droit de **lancer**. Les autres, il peut seulement dire s'ils ont tourné ou planté.
4. Chaque lancement demande ton **oui** de vive voix.

Le jeton est stocké dans `~/.assistant-daron/config.json`, lisible par toi seul (droits 600), et n'est jamais renvoyé à l'interface.

### 9. Réglages pour bidouilleurs (variables d'environnement)

À définir avant de lancer le moteur (`cd moteur && npm start`).

| Variable | Par défaut | Rôle |
| --- | --- | --- |
| `DARON_HOME` | `~/.assistant-daron` | Dossier des données (conversations, mémoire, voix, réglages) |
| `DARON_PORT` | `41760` | Port de l'interface et de l'API du moteur |
| `DARON_WHISPER_PORT` | `41761` | Port de whisper.cpp |
| `DARON_VOIX_PORT` | `41762` | Port du moteur de voix |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Adresse d'Ollama |
| `WHISPER_URL` | `http://127.0.0.1:41761` | Un serveur whisper.cpp déjà lancé |
| `GASTON_VOIX_URL` | | Un moteur de voix déjà lancé |
| `GASTON_VOIX_PYTHON` | | Le Python à utiliser pour la voix |

Le moteur n'écoute que sur `127.0.0.1`. Si tu pointes `OLLAMA_URL` vers une autre machine de ton réseau, tes conversations passent par ce réseau : c'est ton choix, mais ce n'est plus 100 % local.

### 10. Modifier le code

- `moteur/lib/` : une brique par fichier. `brain.js` (le cerveau et ses outils), `defaults.js` (personnalité et réglages par défaut), `mac.js` et `windows.js` (les actions), `n8n.js`, `services.js` (Whisper, Ollama, voix), `growth.js` (l'évolution du caractère).
- Pour ajouter un outil : déclare-le dans `brain.js`, ajoute son action dans `mac.js` ou `windows.js`, et demande une confirmation s'il agit sur quelque chose.
- Tests : `cd moteur && npm test`. Fabrication : `bash scripts/fabriquer.sh`. Voir [CONTRIBUTING.md](../CONTRIBUTING.md).

## English

Gaston starts simple. Everything below is **optional**: it is for people who want a tailor-made assistant. The app is in French; tab names are given as they appear.

### 1. Switch brains

Settings, **Cerveau** (Brain) tab.

- **Profiles**: Éclair, Réactif, Malin, Costaud, Monstre. Each sets the model, voice quality and listening delay for your machine.
- **Any Ollama model**: field "Ou un autre modèle Ollama". Type its exact name (e.g. `mistral-small3.2`, `gemma3:12b`, `llama3.1:8b`), click **Télécharger** (download), then **Utiliser** (use). Full list at [ollama.com/library](https://ollama.com/library).
- For actions (n8n, Mac, Windows), pick a model that handles **tool calling** well. Qwen3 models do.
- One model runs at a time. Plan for about the model's size in RAM, plus 4 GB for the voice.

### 2. Rewrite its personality

**Caractère** tab.

- **Base personality**: plain text, re-read on every message. Make it a butler, a patient teacher, a coach, a teasing buddy. You can also edit `~/.assistant-daron/personnalite.md`.
- `{nom}` (its name) and `{utilisateur}` (your first name) are filled in automatically. `{langage}` inserts the chosen language level.
- **Language level**: Poli (polite, default), Familier (casual), Fleuri (swearing allowed).
- **Current mood**: evolves after each conversation. Read it, edit it, reset it or **freeze** it.
- **Voir le prompt complet** shows exactly what the brain receives. Best tool to understand and tune its behavior.

### 3. Memory

**Mémoire** tab: everything it remembers about you, one line per fact. Delete any line. Say "retiens que…" ("remember that…") to add one.

### 4. Voice

**Voix** tab. Import 10 to 15 seconds of clean audio, or record yourself. Quality from 8 (fast) to 24 (polished). The system voice is an instant fallback. Only clone your own voice, or one you have consent for.

### 5. Face

**Visage** tab: import a 3D model (GLB, FBX, OBJ or PLY) to replace the orb.

### 6. Listening

Click or hold Space, or hands-free with its name as wake word. Global shortcut: Option + Space (Mac), Ctrl + Alt + Space (Windows). You can interrupt it. Tune mic sensitivity in noisy rooms.

### 7. Actions on your machine

Open an app, set the volume, control music (Mac and Windows). Create reminders and run Apple Shortcuts (Mac only, Shortcuts after your yes). Actions are a **closed list**: no files, no email, no clicks. Go further with n8n.

### 8. Connect everything else with n8n

[n8n](https://n8n.io) is an open source, self-hostable automation tool: the door to hundreds of services. Enable your instance's **MCP server**, create a token, paste the URL and token in the **n8n** tab, then choose which workflows Gaston may **run**. Every run asks for your spoken yes. The token is stored in `~/.assistant-daron/config.json` (mode 600) and never sent back to the interface.

### 9. Tinkerer settings (environment variables)

See the table in the French section: `DARON_HOME`, `DARON_PORT`, `DARON_WHISPER_PORT`, `DARON_VOIX_PORT`, `OLLAMA_URL`, `WHISPER_URL`, `GASTON_VOIX_URL`, `GASTON_VOIX_PYTHON`. The engine only listens on `127.0.0.1`. Pointing `OLLAMA_URL` to another machine sends your conversations over your network: your call, but no longer 100 % local.

### 10. Change the code

`moteur/lib/` holds one building block per file: `brain.js` (brain and tools), `defaults.js` (default personality and settings), `mac.js` / `windows.js` (actions), `n8n.js`, `services.js` (Whisper, Ollama, voice), `growth.js` (personality growth). To add a tool, declare it in `brain.js`, implement it in `mac.js` or `windows.js`, and ask for confirmation if it changes anything. Tests: `cd moteur && npm test`. Build: `bash scripts/fabriquer.sh`. See [CONTRIBUTING.md](../CONTRIBUTING.md).
