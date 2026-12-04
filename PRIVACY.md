# Privacy / Vie privée

[English](#english) · [Français](#français)

## English

**Gaston has no server.** This project collects nothing, measures nothing and receives nothing from you.

### What stays on your machine

| What | Where |
| --- | --- |
| What you say (the sound) | Transcribed by whisper.cpp on your machine, never saved to disk |
| Conversations, what it remembers about you, its personality | `~/.assistant-daron/` |
| Your base personality | `~/.assistant-daron/personnalite.md` |
| Voices you add | `~/.assistant-daron/voix/` |
| A 3D face you import (optional) | `~/.assistant-daron/visage/` |

Deleting `~/.assistant-daron/` (on Windows: `%USERPROFILE%\.assistant-daron`) erases everything.

### The only Internet connections

- **During install**: Homebrew or winget, Ollama, whisper.cpp, the brain, the voice engine and Electron are downloaded from their official sources.
- **When you switch brains**: Ollama downloads the new model.
- **If you connect n8n**: Gaston talks to the n8n address you entered, and only to it.

Everything else goes through `127.0.0.1`: your computer talking to itself. The Gaston engine only accepts connections from your own machine.

### Check it yourself

- The **Voir le prompt complet** button shows what the brain receives, word for word.
- The code making each network call is in [`moteur/lib/services.js`](moteur/lib/services.js) and [`moteur/lib/n8n.js`](moteur/lib/n8n.js).
- A tool like [Little Snitch](https://www.obdev.at/products/littlesnitch/) or [LuLu](https://objective-see.org/products/lulu.html) (free and open source) shows every outgoing connection.

## Français

**Gaston n'a pas de serveur.** Ce projet ne collecte rien, ne mesure rien et ne reçoit rien de toi.

### Ce qui reste sur ta machine

| Quoi | Où |
| --- | --- |
| Ce que tu dis (le son) | Transcrit par whisper.cpp sur ta machine, jamais enregistré sur disque |
| Les conversations, ce qu'il retient de toi, son caractère | `~/.assistant-daron/` |
| Ta personnalité de base | `~/.assistant-daron/personnalite.md` |
| Les voix que tu ajoutes | `~/.assistant-daron/voix/` |
| Le visage 3D que tu importes (option) | `~/.assistant-daron/visage/` |

Supprimer le dossier `~/.assistant-daron/` (sur Windows : `%USERPROFILE%\.assistant-daron`) efface tout.

### Les seules connexions à Internet

- **Pendant l'installation** : Homebrew, Ollama, whisper.cpp, le cerveau, le moteur de voix et Electron sont téléchargés depuis leurs sources officielles.
- **Quand tu changes de cerveau** : Ollama télécharge le nouveau modèle.
- **Si tu branches n8n** : Gaston parle à l'adresse n8n que tu as indiquée, et seulement à elle.

En dehors de ça, tout passe par `127.0.0.1` : ton ordinateur se parle à lui-même. Le moteur de Gaston n'accepte que les connexions venant de ta machine.

### Vérifier par toi-même

- Le bouton **Voir le prompt complet** montre ce que le cerveau reçoit, mot pour mot.
- Le code qui fait chaque appel réseau est dans [`moteur/lib/services.js`](moteur/lib/services.js) et [`moteur/lib/n8n.js`](moteur/lib/n8n.js).
- Une app comme [Little Snitch](https://www.obdev.at/products/littlesnitch/) ou [LuLu](https://objective-see.org/products/lulu.html) (gratuite et libre) te montre chaque connexion sortante.
