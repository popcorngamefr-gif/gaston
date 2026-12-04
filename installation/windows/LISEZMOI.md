# Gaston pour Windows (bêta)

Gaston est un assistant vocal qui tourne entièrement sur ton PC : il t'écoute, réfléchit et te répond avec la voix de ton choix. Rien ne part sur Internet.

**Version bêta :** elle n'a pas encore été essayée sur un vrai PC. Si quelque chose coince, le journal de l'onglet Voix et les pastilles en haut de la fenêtre disent souvent pourquoi.

**Il te faut :** Windows 10 (1809 ou plus récent) ou Windows 11, 64 bits, au moins 8 Go de mémoire et de 10 à 30 Go libres. Une carte graphique **NVIDIA** est fortement conseillée pour la voix clonée.

## 1. Installer

1. Fais un clic droit sur le zip téléchargé, puis **Extraire tout**.
2. Dans le dossier extrait, double-clique sur **Installer Gaston.cmd**.
   - Si Windows affiche « Windows a protégé votre ordinateur » : clique sur **Informations complémentaires**, puis **Exécuter quand même**. L'app n'est pas signée par un éditeur payant, c'est normal.
3. Réponds `o` aux questions. Rien n'est installé sans ton accord. Le script :
   - regarde la mémoire et la carte graphique de ton PC et choisit le cerveau qui lui va ;
   - installe Ollama (le cerveau) avec winget et télécharge le cerveau ;
   - installe whisper.cpp (les oreilles) et son modèle français, en version accélérée si tu as une carte NVIDIA ;
   - installe ffmpeg (pour importer un extrait de voix) ;
   - copie Gaston dans ton dossier utilisateur et ajoute des raccourcis au menu Démarrer et sur le Bureau ;
   - te propose d'installer tout de suite le moteur de voix clonée.
4. Gaston s'ouvre et te demande ton prénom, le nom de ton assistant, comment il doit te parler et sa puissance.

| Mémoire du PC | Profil | Cerveau | Taille |
|---|---|---|---|
| 8 à 15 Go | Éclair | qwen3:4b | 3 Go |
| 16 à 35 Go | Réactif | qwen3:8b | 5 Go |
| 36 à 63 Go | Costaud | qwen3:30b-a3b | 19 Go |
| 64 Go et plus | Monstre | qwen3:32b | 20 Go |

Sans carte NVIDIA, le cerveau tourne sur le processeur : si les réponses tardent, choisis le profil **Éclair** dans l'onglet Cerveau.

## 2. Au quotidien

- Clique sur l'orbe, ou maintiens la barre espace dans la fenêtre, et parle.
- **Ctrl + Alt + Espace** depuis n'importe quelle app le fait venir et l'écoute.
- **Mains libres** : dis son nom, puis ta demande.
- L'icône près de l'horloge montre Gaston (clic gauche) ou ouvre son menu (clic droit). Fermer la fenêtre ne le quitte pas.
- Sur Windows, il sait ouvrir une app, régler le volume et piloter la musique (lecture, pause, morceau suivant). Les rappels et les Raccourcis Apple n'existent que sur Mac.

## 3. Sa voix

Réglages (roue dentée), onglet **Voix** : installe le moteur si ce n'est pas fait, puis glisse un extrait de 10 à 15 secondes ou enregistre-toi. **Ne clone que ta propre voix, ou celle de quelqu'un qui est d'accord.** En attendant, ou si la voix clonée est trop lente sans carte NVIDIA, il parle avec une voix française de Windows (Hortense, Julie ou Paul selon ton PC).

## 4. Si ça coince

| Problème | Que faire |
|---|---|
| Il n'entend rien | Paramètres Windows, Confidentialité, Microphone : active « Autoriser les applications de bureau à accéder au micro ». |
| Pastille « Cerveau » rouge | Lance « Ollama » depuis le menu Démarrer. |
| Pastille « Oreilles » rouge | Relance **Installer Gaston.cmd** : il reprend là où il s'était arrêté. |
| La voix ne vient pas | Onglet Voix : lis le message sous « Atelier voix ». |
| Pas de voix française de Windows | Paramètres, Heure et langue, Voix : ajoute une voix française. |

## À savoir

- Tes conversations, ses souvenirs et tes voix sont dans `%USERPROFILE%\.assistant-daron`. L'app est dans `%LOCALAPPDATA%\Programs\Gaston`.
- Les logiciels utilisés sont libres (Ollama, Qwen3, whisper.cpp, Electron, three.js, ffmpeg). Le modèle de voix (OmniVoice) est sous licence **non commerciale** : usage personnel uniquement.
