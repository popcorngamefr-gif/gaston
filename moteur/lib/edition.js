// Deux éditions du même moteur, choisies à la fabrication (edition.json, écrit par build.sh) :
// « perso » = celle de l'auteur (son visage, ses workflows n8n) ; « partage » = la version à donner,
// sans aucune donnée personnelle, qui demande le prénom et le nom de l'assistant au premier lancement.
'use strict';
let e = {};
try { e = require('../edition.json'); } catch { /* pas de fichier : édition à partager */ }
const choix = process.env.GASTON_EDITION || (e.perso ? 'perso' : 'partage');
module.exports = { perso: choix === 'perso', nom: choix === 'perso' ? 'perso' : 'partage' };
