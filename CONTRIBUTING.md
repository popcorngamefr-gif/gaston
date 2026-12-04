# Contributing / Contribuer

[English](#english) · [Français](#français)

## English

Thanks for wanting to help Gaston. A few simple rules.

### Before you start

1. Open an issue to say what you want to change, unless it is a small fix.
2. Create a branch from `main`.

### While you work

- **Everything stays local.** A new feature must never send data to a service the user did not set up themselves.
- **Every action needs a yes.** If Gaston acts on the machine or elsewhere, the user confirms first.
- **Explain.** Gaston aims to teach: a comment that says *why*, in plain words, beats clever code. The code is written in French; contributions in French or English are both welcome.
- **No npm dependency** in the engine without discussing it first: it runs on plain Node today.
- **No personal data**: no voice, no face, no first name, no token.

### Check

```bash
bash scripts/verifier-partage.sh   # no personal data
cd moteur && npm test              # tests
bash scripts/fabriquer.sh          # full apps, in dist/
```

The same checks run automatically on every pull request.

### Publishing a version (maintainers)

1. Bump the version in `moteur/package.json`.
2. Add the changes to `nouveautes.json` (shown in the app after the update).
3. Push a tag with the same number: `git tag v2.6.1 && git push origin v2.6.1`.
4. GitHub builds the apps and publishes the release.

## Français

Merci de vouloir aider Gaston. Quelques règles simples.

### Avant de commencer

1. Ouvre un ticket pour dire ce que tu veux changer, sauf pour une petite correction.
2. Fais une branche depuis `main`.

### Pendant

- **Tout reste local.** Une nouvelle fonction ne doit jamais envoyer de données vers un service que l'utilisateur n'a pas configuré lui-même.
- **Toute action demande un oui.** Si Gaston agit sur la machine ou ailleurs, l'utilisateur confirme d'abord.
- **Explique.** Gaston se veut pédagogique : un commentaire qui dit *pourquoi*, en français simple, vaut mieux qu'un code astucieux.
- **Pas de dépendance npm** dans le moteur sans en discuter : il tourne aujourd'hui avec Node seul.
- **Aucune donnée perso** : pas de voix, pas de visage, pas de prénom, pas de jeton.

### Vérifier

```bash
bash scripts/verifier-partage.sh   # aucune donnée perso
cd moteur && npm test              # les tests
bash scripts/fabriquer.sh          # les apps complètes, dans dist/
```

Les mêmes vérifications tournent automatiquement sur chaque demande de modification.

### Publier une version (mainteneurs)

1. Change la version dans `moteur/package.json`.
2. Ajoute les nouveautés dans `nouveautes.json` (elles s'affichent dans l'app après la mise à jour).
3. Pousse un tag du même numéro : `git tag v2.6.1 && git push origin v2.6.1`.
4. GitHub fabrique l'app et publie la version tout seul.
