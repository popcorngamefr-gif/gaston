// Ce qui change entre Mac et Windows : où trouver les programmes, et quel système on pilote.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const WIN = process.platform === 'win32' || Boolean(process.env.DARON_FAKE_WIN);
const MAC = process.platform === 'darwin';
const LOCAL = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');

// Premier fichier qui existe parmi les candidats, puis dans le PATH.
function trouver(nom, candidats = []) {
  for (const c of candidats) if (c && fs.existsSync(c)) return c;
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', ''] : [''];
  for (const d of String(process.env.PATH || '').split(path.delimiter)) {
    for (const e of exts) {
      const f = path.join(d, nom + e);
      try { if (d && fs.statSync(f).isFile()) return f; } catch { /* absent */ }
    }
  }
  return null;
}

const ollama = () => trouver('ollama', WIN
  ? [path.join(LOCAL, 'Programs', 'Ollama', 'ollama.exe')]
  : ['/opt/homebrew/bin/ollama', '/usr/local/bin/ollama']);

const whisper = (home) => (WIN
  ? trouver('whisper-server', [path.join(home, 'whisper', 'whisper-server.exe'), path.join(home, 'whisper', 'Release', 'whisper-server.exe')])
  : trouver('whisper-server', ['/opt/homebrew/bin/whisper-server', '/usr/local/bin/whisper-server', '/opt/homebrew/bin/whisper-cpp-server']));

const ffmpeg = () => trouver('ffmpeg', WIN ? [path.join(LOCAL, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe')] : ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']) || 'ffmpeg';

// Python du moteur de voix (venv créé par l'installeur).
const pythonVenv = (venv) => (process.platform === 'win32' ? path.join(venv, 'Scripts', 'python.exe') : path.join(venv, 'bin', 'python'));

module.exports = { WIN, MAC, trouver, ollama, whisper, ffmpeg, pythonVenv, nom: WIN ? 'windows' : MAC ? 'mac' : 'linux' };
