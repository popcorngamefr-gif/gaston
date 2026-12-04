[English](README.md) · **Français**

# Gaston

**Un assistant vocal qui vit sur ton ordinateur. Il t'écoute, réfléchit et te répond, sans rien envoyer sur Internet.**

Mac (puce Apple) et Windows (bêta).

[**Télécharger la dernière version**](https://github.com/popcorngamefr-gif/gaston/releases/latest) · [Comment il marche](#comment-il-marche) · [Vie privée](PRIVACY.md#français) · [Contribuer](CONTRIBUTING.md#français)

## L'idée

Installer une IA sur son propre ordinateur, c'est encore réservé aux bidouilleurs. Gaston veut changer ça : **offrir à tout le monde un moyen simple d'installer une IA locale, et d'accéder aux outils open source qui vont avec**, de la façon la plus :

- **transparente** : tout le code est ici, et l'app montre ce que l'IA reçoit, ce qu'elle retient et ce qu'elle fait ;
- **simple** : un zip et un installeur qui explique chaque étape, sans rien à configurer à la main ;
- **contrôlée** : rien ne quitte ta machine, et aucune action ne part sans ton oui ;
- **adaptable** : tu choisis le cerveau selon ta machine, tu réécris sa personnalité, tu changes sa voix, tu modifies le code.

Gaston n'invente rien de propriétaire. Il assemble des briques libres reconnues ([Ollama](https://ollama.com), [Qwen3](https://ollama.com/library/qwen3), [whisper.cpp](https://github.com/ggerganov/whisper.cpp), [Electron](https://www.electronjs.org)…) et les rend accessibles. Côté personnage, il démarre poli et chaleureux, puis s'adapte à toi au fil des conversations. Sa personnalité est un simple texte : tu peux en faire un majordome, un coach ou un pote qui balance des blagues.

---

## Ce qu'il te faut

| | Mac | Windows (bêta) |
| --- | --- | --- |
| Machine | Puce Apple (M1 à M4) | PC 64 bits, carte NVIDIA conseillée pour la voix |
| Système | macOS 12 ou plus | Windows 10 (1809+) ou 11 |
| Mémoire | 8 Go minimum | 8 Go minimum |
| Place libre | 10 à 35 Go | 10 à 30 Go |

Compte 20 à 40 minutes pour la première installation : le cerveau se télécharge. Linux n'est pas encore pris en charge.

## Installer sur Mac, pas à pas

1. Va sur la [page des versions](https://github.com/popcorngamefr-gif/gaston/releases/latest) et télécharge **Gaston-…-mac.zip**.
2. Dézippe-le. Tu obtiens un dossier `Gaston` avec `Gaston.app`, `installer-gaston.sh` et `LISEZMOI.md`.
3. Ouvre le **Terminal** (Cmd + Espace, tape « Terminal »).
4. Tape `bash ` (avec l'espace), **glisse le fichier `installer-gaston.sh`** dans la fenêtre, puis appuie sur Entrée.
5. Réponds `o` aux questions. Rien n'est installé sans ton accord.
6. Gaston s'ouvre et te demande ton prénom, le nom que tu veux lui donner, et comment il doit te parler. Autorise le micro quand macOS le demande.

> **Pourquoi passer par le Terminal ?**
> Gaston n'est pas signé avec un compte développeur Apple. Si tu double-cliques directement sur `Gaston.app`, macOS affiche « Gaston est endommagé ». L'app n'est pas abîmée : l'installeur la signe pour ton Mac. Si tu as déjà eu ce message, colle ces deux lignes dans le Terminal :
> ```
> xattr -cr /Applications/Gaston.app
> codesign --force --deep --sign - /Applications/Gaston.app
> ```

Le mode d'emploi complet (voix, caractère, raccourcis) est dans [installation/LISEZMOI.md](installation/LISEZMOI.md).

## Installer sur Windows (bêta), pas à pas

> **Bêta :** la version Windows n'a pas encore été essayée sur un vrai PC. Si quelque chose coince, [ouvre un ticket](../../issues/new) avec ce qu'affichent les pastilles en haut de la fenêtre.

1. Sur la [page des versions](https://github.com/popcorngamefr-gif/gaston/releases/latest), télécharge **Gaston-…-windows.zip**.
2. Clic droit sur le zip, puis **Extraire tout**.
3. Dans le dossier extrait, double-clique sur **Installer Gaston.cmd**.
4. Si Windows affiche « Windows a protégé votre ordinateur » : **Informations complémentaires**, puis **Exécuter quand même**. L'app n'est pas signée par un éditeur payant, c'est normal.
5. Réponds `o` aux questions. L'installeur prend Ollama et ffmpeg avec winget, puis whisper.cpp (version accélérée si tu as une carte NVIDIA).
6. Gaston s'ouvre et te pose ses questions de départ.

Sur Windows, le raccourci est **Ctrl + Alt + Espace**. Il sait ouvrir une app, régler le volume et piloter la musique. Les rappels et les Raccourcis Apple n'existent que sur Mac. Le mode d'emploi complet est dans [installation/windows/LISEZMOI.md](installation/windows/LISEZMOI.md).

### Quel cerveau pour ta machine ?

L'installeur regarde la mémoire de ta machine et choisit tout seul. Tu peux changer ensuite dans l'onglet Cerveau.

| Mémoire | Profil | Cerveau | Téléchargement |
| --- | --- | --- | --- |
| 8 à 15 Go | Éclair | qwen3:4b | 2,6 Go |
| 16 à 35 Go | Réactif | qwen3:8b | 5 Go |
| 20 Go et plus (au choix) | Malin | qwen3:14b | 9 Go |
| 36 à 63 Go | Costaud | qwen3:30b-a3b | 19 Go |
| 64 Go et plus | Monstre | qwen3:32b | 20 Go |

## Comment il marche

Gaston assemble quatre briques libres. Toutes tournent sur ta machine et ne parlent qu'entre elles, sur `127.0.0.1` (ton ordinateur, pas le réseau).

```
  ta voix ──▶ Oreilles ──▶ Cerveau ──▶ Voix ──▶ haut-parleur
              whisper.cpp   Ollama      moteur de voix local
                 :41761    :11434          :41762
                              ▲
                              │
                    Moteur de Gaston (:41760)
              mémoire, caractère, actions sur ta machine
```

1. **Les oreilles** : [whisper.cpp](https://github.com/ggerganov/whisper.cpp) transforme ce que tu dis en texte.
2. **Le cerveau** : [Ollama](https://ollama.com) fait tourner un modèle [Qwen3](https://ollama.com/library/qwen3) qui écrit la réponse.
3. **La voix** : un moteur de synthèse local lit la réponse, avec la voix que tu as choisie. En secours, il utilise une voix du système.
4. **Le moteur de Gaston** (dossier [`moteur/`](moteur/)) relie le tout : il garde la mémoire, fait évoluer le caractère et lance les actions sur ta machine.

L'app que tu installes (dossier [`coquille/`](coquille/)) est une simple fenêtre [Electron](https://www.electronjs.org) qui affiche le moteur, ajoute une icône près de l'horloge et un raccourci clavier global.

### Tout est visible

- **Voir le prompt complet** (onglet Caractère) montre exactement ce que le cerveau reçoit, dans l'ordre.
- Sa **personnalité de base** est un fichier texte : `~/.assistant-daron/personnalite.md`. Tu peux la réécrire.
- Ce qu'il **retient de toi** et son **caractère du moment** sont lisibles et modifiables dans l'app. Tu peux figer son caractère.
- Toutes ses données sont dans le dossier `~/.assistant-daron/`. Le supprimer efface tout.

### Ce qu'il fait sur ta machine

Ouvrir une app, régler le volume, piloter la musique. Sur Mac, il crée aussi des rappels et lance des Raccourcis Apple. Sur Windows, ses actions passent par PowerShell, et ce que tu dis n'est jamais collé dans un script. **Toujours après un oui de ta part.** En option, il peut lire et lancer tes workflows [n8n](https://n8n.io).

## Aller plus loin

Changer de cerveau (n'importe quel modèle Ollama), réécrire sa personnalité, gérer sa mémoire, ajouter des voix et un visage 3D, le brancher à des centaines de services avec [n8n](https://n8n.io), régler ports et dossiers : tout est dans [docs/ALLER-PLUS-LOIN.md](docs/ALLER-PLUS-LOIN.md#français).

## Le dépôt

```
moteur/         le serveur local, le cerveau, la mémoire et l'interface
  lib/          une brique par fichier (cerveau, services, actions Mac et Windows, n8n…)
  public/       l'interface affichée dans la fenêtre
  voix/         le moteur de voix (Python), installé à la demande
  test/         les tests automatiques
coquille/       l'app (Electron) : fenêtre, icône, raccourci, mises à jour
installation/   les installeurs et modes d'emploi (Mac, et windows/)
scripts/        fabrication de l'app et vérification des données perso
.github/        les fabrications automatiques (GitHub Actions)
docs/           aller plus loin : modèles, personnalité, n8n, réglages
```

## Comment l'app est fabriquée

Les fichiers que tu télécharges ne sont pas fabriqués sur l'ordinateur de quelqu'un : **GitHub les fabrique à partir de ce code**, de façon visible.

- À chaque modification, l'action [Tests](.github/workflows/tests.yml) vérifie qu'aucune donnée perso n'est entrée dans le code et lance les tests.
- Quand le numéro de version change dans `moteur/package.json`, l'action [Version](.github/workflows/version.yml) fabrique les apps Mac et Windows sur un serveur de GitHub, puis crée le tag et publie les deux zips, la mise à jour `.gaston` et leurs empreintes `SHA256SUMS.txt`.

Tu peux aussi la fabriquer toi-même :

```bash
git clone https://github.com/popcorngamefr-gif/gaston.git
cd gaston
cd moteur && npm test && cd ..       # les tests (Node 18 ou plus)
bash scripts/fabriquer.sh            # les apps Mac et Windows, dans dist/
```

Il faut `bash`, `node`, `python3`, `curl`, `unzip` et `zip`, sur Mac ou Linux. Le script télécharge Electron depuis sa page officielle.

### Lancer le moteur sans l'app

```bash
cd moteur && npm start
```

Puis ouvre http://127.0.0.1:41760 dans ton navigateur. Il te faut Ollama et whisper.cpp installés (l'installeur le fait pour toi).

## Licences

Le code de Gaston est sous [licence Apache 2.0](LICENSE). Les briques qu'il utilise ont leurs propres licences, listées dans [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md#français). Point important : les poids du moteur de voix sont, à notre connaissance, réservés à un **usage non commercial**. Ils ne sont pas dans ce dépôt, l'installeur les télécharge depuis leur source.

**Ne clone que ta propre voix, ou celle de quelqu'un qui est d'accord.**

## Sécurité

Tu as trouvé une faille ? Lis [SECURITY.md](SECURITY.md#français) avant d'ouvrir un ticket public.
