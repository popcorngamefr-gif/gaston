// Profils de puissance : Gaston s'adapte au Mac. Plus il y a de mémoire, plus le cerveau peut être gros.
// Le profil règle le cerveau, la qualité de la voix et le temps de silence avant qu'il réponde.
'use strict';
const os = require('os');
const { execFileSync } = require('child_process');

const PROFILS = [
  { id: 'eclair', nom: 'Éclair', modele: 'qwen3:4b', taille: '2,6 Go', qualite: 8, silence: 450, ramMin: 8, info: 'Répond du tac au tac, mais il est un peu court. Pour les Mac de 8 à 16 Go.' },
  { id: 'reactif', nom: 'Réactif', modele: 'qwen3:8b', taille: '5 Go', qualite: 10, silence: 500, ramMin: 16, info: 'Le bon compromis pour discuter vite. Idéal de 16 à 32 Go.' },
  { id: 'malin', nom: 'Malin', modele: 'qwen3:14b', taille: '9 Go', qualite: 16, silence: 600, ramMin: 20, info: 'Plus fin et plus drôle, mais il met une seconde de plus à démarrer.' },
  { id: 'costaud', nom: 'Costaud', modele: 'qwen3:30b-a3b', taille: '19 Go', qualite: 16, silence: 500, ramMin: 36, info: 'Gros cerveau mais rapide (il n\'en réveille qu\'une partie à la fois). À partir de 36 Go.' },
  { id: 'monstre', nom: 'Monstre', modele: 'qwen3:32b', taille: '20 Go', qualite: 24, silence: 550, ramMin: 64, info: 'Le plus malin, voix la plus soignée. Pour les Mac de 64 Go et plus.' },
];

let cache = null;
function machine() {
  if (cache) return cache;
  const ramGo = Math.round(os.totalmem() / 1073741824);
  let puce = (os.cpus()[0] || {}).model || '';
  if (process.platform === 'darwin') {
    try { puce = execFileSync('/usr/sbin/sysctl', ['-n', 'machdep.cpu.brand_string'], { encoding: 'utf8', timeout: 2000 }).trim() || puce; } catch { /* rien */ }
  }
  cache = { ramGo, puce, coeurs: os.cpus().length };
  return cache;
}

function recommande(ramGo = machine().ramGo) {
  if (ramGo >= 64) return 'monstre';
  if (ramGo >= 36) return 'costaud';
  if (ramGo >= 16) return 'reactif';
  return 'eclair';
}

const profil = (id) => PROFILS.find((p) => p.id === id) || null;

module.exports = { PROFILS, machine, recommande, profil };
