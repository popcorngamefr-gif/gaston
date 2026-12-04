// Actions sur un PC Windows (bêta), en liste fermée comme sur Mac :
// ouvrir une app, régler le volume, piloter la musique. Pas de rappels ni de Raccourcis Apple.
// Tout passe par PowerShell ; les textes venus de la conversation sont transmis en variables
// d'environnement, jamais collés dans le script.
'use strict';

const { execFile } = require('child_process');

// Touches multimédia du clavier (volume, lecture, piste suivante) envoyées par user32.dll.
const TOUCHES = `Add-Type -Namespace G -Name K -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte v, byte s, uint f, System.UIntPtr e);'
function T([byte]$v, [int]$n = 1) { for ($i = 0; $i -lt $n; $i++) { [G.K]::keybd_event($v, 0, 0, [UIntPtr]::Zero); [G.K]::keybd_event($v, 0, 2, [UIntPtr]::Zero) } }`;

function ps(script, env = {}, timeout = 20000) {
  return new Promise((resolve, reject) => {
    if (process.env.DARON_FAKE_WIN) { (global.__winCalls = global.__winCalls || []).push({ script, env }); return resolve(''); }
    if (process.platform !== 'win32') return reject(new Error('Disponible seulement sur Windows.'));
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { timeout, windowsHide: true, env: { ...process.env, ...env } },
      (err, stdout, stderr) => (err ? reject(new Error((stderr || err.message).trim().slice(0, 200))) : resolve(String(stdout))));
  });
}

const Windows = {
  async ouvrirApp(nom) {
    const n = String(nom || '').trim();
    if (!/^[\p{L}\p{N} .'+-]{1,60}$/u.test(n)) return `Nom d'app bizarre : « ${n} ».`;
    // Cherche d'abord l'app dans le menu Démarrer (Get-StartApps), sinon laisse Windows la trouver.
    const script = `$n = $env:GASTON_APP
$a = Get-StartApps | Where-Object { $_.Name -like "*$n*" } | Select-Object -First 1
if ($a) { Start-Process ("shell:AppsFolder\\" + $a.AppID) } else { Start-Process -FilePath $n }`;
    try { await ps(script, { GASTON_APP: n }); return `${n} est ouvert.`; } catch { return `Je ne trouve pas d'app « ${n} » sur ce PC.`; }
  },

  async volume(niveau) {
    // Windows n'a pas de commande pour fixer le volume : on descend à zéro puis on remonte par crans de 2 %.
    if (niveau === 'muet') { await ps(`${TOUCHES}\nT 0xAD`); return 'Son coupé.'; }
    if (niveau === 'plus' || niveau === 'moins') { await ps(`${TOUCHES}\nT ${niveau === 'plus' ? '0xAF' : '0xAE'} 8`); return niveau === 'plus' ? 'Volume monté.' : 'Volume baissé.'; }
    const v = Math.max(0, Math.min(100, Math.round(Number(niveau))));
    if (!Number.isFinite(v)) return 'Niveau de volume incompris.';
    await ps(`${TOUCHES}\nT 0xAE 50\nT 0xAF ${Math.round(v / 2)}`);
    return `Volume à ${v} pour cent.`;
  },

  async musique(action) {
    const touche = { lecture: '0xB3', pause: '0xB3', suivant: '0xB0', precedent: '0xB1' }[action];
    if (!touche) return 'Action musique inconnue.';
    await ps(`${TOUCHES}\nT ${touche}`);
    return { lecture: 'Lecture lancée.', pause: 'Musique en pause.', suivant: 'Morceau suivant.', precedent: 'Morceau précédent.' }[action];
  },

  async rappel() { return "Les rappels ne marchent pas encore sur Windows. Dis-le simplement, sans inventer."; },
  async raccourcis() { return []; },
  async lancerRaccourci() { throw new Error('Les Raccourcis Apple n\'existent pas sur Windows.'); },
};

// Voix de secours de Windows (SAPI) : instantanée, toujours là, mais pas ta voix.
function parlerSapi(texte, { voix, vitesse, sortie }) {
  const script = `Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$fr = $s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'fr*' }
$v = $fr | Where-Object { $_.VoiceInfo.Name -like ('*' + $env:GASTON_VOIX + '*') } | Select-Object -First 1
if (-not $v) { $v = $fr | Select-Object -First 1 }
if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }
$s.Rate = [int]$env:GASTON_VITESSE
$f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile($env:GASTON_SORTIE, $f)
$s.Speak($env:GASTON_TEXTE)
$s.Dispose()`;
  const rate = String(Math.max(-10, Math.min(10, Math.round(((vitesse || 1) - 1) * 10))));
  return ps(script, { GASTON_TEXTE: texte, GASTON_VOIX: voix || 'Hortense', GASTON_VITESSE: rate, GASTON_SORTIE: sortie }, 30000);
}

module.exports = { Windows, parlerSapi };
