# Gaston : un assistant vocal 100 % local pour Mac

Gaston est un assistant vocal qui tourne entièrement sur ton Mac : il t'écoute, réfléchit et te répond avec la voix de ton choix (même la tienne). Rien ne part sur Internet. Il démarre poli et chaleureux, puis son caractère s'adapte au fil de vos conversations. Tu peux lui donner la personnalité que tu veux.

**Il te faut :** un Mac à puce Apple (M1 à M4), macOS 12 ou plus récent, et de 10 à 35 Go libres selon la puissance de ton Mac.

## 1. Installer (une seule fois, 20 à 40 minutes selon ta connexion)

> **Ne double-clique pas sur Gaston.app directement.** L'app n'est pas signée par un développeur Apple : ouverte telle quelle, macOS dit « Gaston est endommagé ». Elle n'est pas abîmée, c'est l'installeur qui la signe pour ton Mac.
>
> Si tu as déjà eu ce message, ouvre le Terminal et colle ces deux lignes :
> ```
> xattr -cr /Applications/Gaston.app
> codesign --force --deep --sign - /Applications/Gaston.app
> ```

1. Dézippe le fichier téléchargé. Tu obtiens un dossier `Gaston` avec `Gaston.app`, `installer-gaston.sh` et ce fichier.
2. Ouvre le Terminal (Cmd + Espace, tape « Terminal »).
3. Tape `bash ` (avec l'espace), glisse le fichier `installer-gaston.sh` dans la fenêtre, puis appuie sur Entrée.
4. Réponds `o` aux questions. Rien n'est installé sans ton accord. Le script :
   - regarde la mémoire de ton Mac et choisit le cerveau qui lui va (voir le tableau plus bas) ;
   - installe Homebrew et Ollama s'ils manquent, puis télécharge le cerveau ;
   - installe Whisper (les oreilles) et son modèle français ;
   - copie Gaston dans Applications et le signe pour ton Mac ;
   - te propose d'installer tout de suite le moteur de voix (4 Go).
5. Gaston s'ouvre et te demande **ton prénom**, **le nom que tu veux lui donner** (Gaston par défaut), comment il doit te parler (poli, familier ou fleuri) et sa puissance. Autorise ensuite le micro quand macOS le demande.

| Mémoire de ton Mac | Profil choisi | Cerveau | Taille |
|---|---|---|---|
| 8 à 15 Go | Éclair | qwen3:4b | 3 Go |
| 16 à 35 Go | Réactif | qwen3:8b | 5 Go |
| 36 à 63 Go | Costaud | qwen3:30b-a3b | 19 Go |
| 64 Go et plus | Monstre | qwen3:32b | 20 Go |

Avec 20 Go ou plus, tu peux aussi passer au profil **Malin** (qwen3:14b) dans l'onglet Cerveau : un peu plus lent, plus fin.

## 2. Lui donner une voix

Réglages (la roue dentée), onglet **Voix** :
1. Clique sur **Installer la voix** si ce n'est pas déjà fait (une dizaine de minutes).
2. Glisse un fichier audio de 10 à 15 secondes (quelqu'un qui parle, sans musique ni bruit), ou clique sur **Enregistrer au micro** et lis le texte affiché.
3. Donne-lui un nom, attends quelques secondes, puis clique sur **Tester**.

**Ne clone que ta propre voix, ou celle de quelqu'un qui est d'accord.** En attendant, il parle avec une voix du Mac.

## 3. Son caractère

Onglet **Caractère** : ton prénom, le sien, son niveau de langage, et sa **personnalité de base**, un simple texte que tu peux réécrire entièrement (aussi dans TextEdit). Après chaque conversation, il relit l'échange, retient des choses sur toi et fait évoluer son caractère du moment. Tu peux tout lire, corriger, ou figer son caractère. **Voir le prompt complet** montre exactement ce que le cerveau reçoit.

## 4. Au quotidien

- Clique sur l'orbe, ou **maintiens la barre espace**, et parle.
- **Option + Espace** depuis n'importe quelle app le fait venir et l'écoute.
- **Mains libres** : dis son nom, puis ta demande.
- Tu peux lui couper la parole : il s'arrête et t'écoute.
- Ce qu'il sait faire sur le Mac : ouvrir une app, régler le volume, piloter la musique, créer un rappel, lancer un Raccourci Apple (toujours après un oui de ta part).

## 5. En option

- **Ton visage en 3D** (onglet Visage) : scanne ta tête avec une app gratuite comme Scaniverse sur iPhone (caméra arrière, quelqu'un tourne lentement autour de toi), exporte en FBX ou GLB, glisse le fichier. Il remplace l'orbe, en écran cathodique bleu, et sa bouche bouge quand il parle.
- **n8n** (onglet n8n) : si tu as un serveur n8n, colle l'adresse et le jeton MCP. Il pourra te dire si tes workflows ont planté et lancer ceux que tu autorises, toujours après confirmation. Sans n8n, tout le reste marche.

## 6. Si ça coince

| Problème | Que faire |
|---|---|
| Pastille « Cerveau » rouge | Ouvre Ollama, ou lance `brew services restart ollama` dans le Terminal. |
| Pastille « Oreilles » rouge | Relance `installer-gaston.sh` : il reprend là où il s'était arrêté. |
| La voix ne vient pas | Onglet Voix : lis le message sous « Atelier voix ». Il parle avec la voix du Mac en attendant. |
| Il n'entend rien, ou réagit au moindre bruit | Réglages Système, Confidentialité, Micro : coche Gaston. Puis onglet Voix, règle la sensibilité. |
| Il répond lentement | Onglet Cerveau : choisis un profil plus léger. |
| Il ne pilote pas la musique ni les rappels | Réglages Système, Confidentialité, Automatisation : autorise Gaston. |

## À savoir

- Tout reste sur ton Mac : tes conversations, ses souvenirs et tes voix sont dans le dossier `~/.assistant-daron/`. Pour tout effacer, supprime ce dossier et l'app.
- Version bêta, faite par un passionné : elle n'a pas été testée sur tous les Mac.
- Les logiciels utilisés sont libres (Ollama, Qwen3, whisper.cpp, Electron, three.js). Le modèle de voix (OmniVoice) est sous licence **non commerciale** : usage personnel uniquement.
