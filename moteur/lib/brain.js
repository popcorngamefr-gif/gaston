// Le « cerveau » : construit le prompt, gère la conversation, les outils
// (n8n, mémoire) et découpe la réponse en phrases pour que la voix démarre vite.
'use strict';

const { N8nMcp, norm } = require('./n8n');
const plateforme = require('./plateforme');
const Mac = plateforme.WIN ? require('./windows').Windows : require('./mac').Mac; // mêmes actions, deux systèmes
const { LANGAGE } = require('./defaults');

// ── Découpage en phrases ────────────────────────────────────────────────────
// La première phrase part dès qu'elle est complète (ou dès une virgule après
// ~40 caractères) : c'est ce qui rend l'assistant réactif.
class Splitter {
  constructor(onSentence) { this.buf = ''; this.first = true; this.onSentence = onSentence; }
  push(text) {
    this.buf += text;
    for (;;) {
      const m = this.buf.match(/^([\s\S]*?[.!?…]+["»)]?)(\s+)/);
      let cut = m ? m[1].length + m[2].length : -1;
      if (cut < 0) {
        const limit = this.first ? 40 : 160;
        if (this.buf.length > limit) {
          const c = this.buf.lastIndexOf(', ');
          if (c > 20) cut = c + 2;
        }
      }
      if (cut < 0) break;
      this.emit(this.buf.slice(0, cut));
      this.buf = this.buf.slice(cut);
    }
  }
  flush() { this.emit(this.buf); this.buf = ''; }
  emit(s) {
    const t = toSpeech(s);
    if (t) { this.first = false; this.onSentence(t); }
  }
}

// Retire ce qui ne se prononce pas (markdown, émojis, balises).
function toSpeech(s) {
  return String(s)
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/https?:\/\/\S+/g, 'le lien')
    .replace(/[*_#`>|~]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ── Outils proposés au modèle ───────────────────────────────────────────────
const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'n8n_etat',
      description: "Donne l'état réel des workflows n8n sur les dernières 24 heures : réussites, plantages, dernier lancement. À utiliser dès qu'il demande si un workflow a tourné, planté, ou comment va son n8n.",
      parameters: { type: 'object', properties: { workflow: { type: 'string', description: 'Nom approximatif du workflow. Vide pour tous.' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'n8n_lancer',
      description: "Prépare le lancement immédiat d'un workflow n8n. Il faudra une confirmation de vive voix avant le lancement.",
      parameters: { type: 'object', properties: { workflow: { type: 'string', description: 'Nom approximatif du workflow à lancer.' } }, required: ['workflow'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'retenir',
      description: "Enregistre durablement un fait sur ton utilisateur ou ses habitudes quand il demande de s'en souvenir.",
      parameters: { type: 'object', properties: { fait: { type: 'string', description: 'Le fait, en une phrase courte.' } }, required: ['fait'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mac_ouvrir_app',
      description: plateforme.WIN ? "Ouvre une application sur le PC (Spotify, Discord, Edge, Bloc-notes...)." : 'Ouvre une application sur le Mac (Safari, Notes, Spotify, Calendrier, Discord...).',
      parameters: { type: 'object', properties: { app: { type: 'string', description: "Nom exact de l'app, en général en anglais ou tel qu'il apparaît dans Applications." } }, required: ['app'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mac_volume',
      description: "Règle le volume de l'ordinateur.",
      parameters: { type: 'object', properties: { niveau: { type: 'string', description: 'Un nombre de 0 à 100, ou "plus", "moins", "muet".' } }, required: ['niveau'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mac_musique',
      description: 'Pilote la musique (Apple Music par défaut, ou Spotify).',
      parameters: { type: 'object', properties: { action: { type: 'string', enum: ['lecture', 'pause', 'suivant', 'precedent'] }, app: { type: 'string', enum: ['Music', 'Spotify'] } }, required: ['action'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mac_rappel',
      description: "Crée un rappel dans l'app Rappels (synchronisé sur son iPhone).",
      parameters: { type: 'object', properties: { texte: { type: 'string' }, quand: { type: 'string', description: 'Date et heure locales au format 2026-12-02T09:00, si une heure est donnée.' } }, required: ['texte'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mac_raccourci',
      description: 'Prépare le lancement d\'un Raccourci Apple (app Raccourcis). Il faudra confirmer de vive voix.',
      parameters: { type: 'object', properties: { nom: { type: 'string', description: 'Nom approximatif du raccourci.' } }, required: ['nom'] },
    },
  },
];

const OUI = /^(oui|ouais|ouep|yes|vas[- ]?y|go|ok|okay|d'accord|c'est bon|confirme|lance[- ]le|fais[- ]le|carrément|bien sûr)\b/i;
const NON = /^(non|nan|annule|laisse tomber|stop|pas maintenant|attends)\b/i;

function frenchNow() {
  const d = new Date();
  return d.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

class Brain {
  constructor({ ollama, n8n, store, growth }) {
    this.ollama = ollama;
    this.n8n = n8n;
    this.store = store; // { config(), memoire(), ajouterMemoire(fait) }
    this.growth = growth;
    this.history = [];
    this.pending = null; // action en attente de confirmation
    this.lastActivity = Date.now();
    this.briefing = { at: 0, text: '' };
  }

  // Fin de conversation : il relit l'échange pour apprendre, puis repart à zéro.
  endConversation() {
    const h = this.history;
    this.history = [];
    this.pending = null;
    return this.growth ? this.growth.reflect(h) : Promise.resolve(null);
  }
  reset() { return this.endConversation(); }
  // Repart de zéro sans relecture (ex. : la personnalité vient de changer).
  nouvelleConversation() { this.history = []; this.pending = null; }

  // Appelé chaque minute : 4 minutes de silence = la conversation est finie.
  tick(idleMs = 4 * 60 * 1000) {
    if (this.history.length >= 4 && Date.now() - this.lastActivity > idleMs) return this.endConversation();
    if (this.history.length && Date.now() - this.lastActivity > 30 * 60 * 1000) this.history = [];
    return null;
  }

  // Infos fraîches pour qu'il soit force de proposition (rafraîchies en tâche de fond).
  async refreshBriefing() {
    if (!this.n8n.configured() || Date.now() - this.briefing.at < 10 * 60 * 1000) return;
    this.briefing.at = Date.now();
    try { this.briefing.text = await this.n8n.plantages(); } catch { this.briefing.text = ''; }
  }

  systemPrompt() {
    const c = this.store.config();
    const mem = this.store.memoire();
    const qui = c.utilisateur || 'ton utilisateur';
    let s = `--- Ta personnalité de base, écrite par ${qui} (elle passe avant tout le reste) ---\n`;
    s += c.personnalite.replace(/\{langage\}/g, LANGAGE[c.langage] || LANGAGE.familier);
    if (!c.personnalite.includes('{langage}')) s += '\n\n' + (LANGAGE[c.langage] || LANGAGE.familier);
    s = s.replace(/\{nom\}/g, c.nom).replace(/\{utilisateur\}/g, qui);
    if (c.utilisateur) s += `\n\nLa personne qui te parle s'appelle ${c.utilisateur}.`;
    if (plateforme.WIN) s += "\n\nTu tournes sur un PC Windows, pas sur un Mac : tu peux ouvrir une app, régler le volume et piloter la musique, mais pas créer de rappel ni lancer de Raccourci Apple. Si on te le demande, dis que ça viendra plus tard.";
    if (String(c.habitudes || '').trim()) s += `\n\n--- Ce que tu sais de ${qui} (pour répondre quand il en parle, pas pour tout y ramener) ---\n` + c.habitudes;
    if (this.n8n.configured()) {
      const autorises = (c.n8n.autorises || []).map((w) => w.nom);
      s += '\n\nWorkflows n8n que tu as le droit de lancer : ' + (autorises.length ? autorises.join(' ; ') : 'aucun') + '. Pour les autres, explique gentiment que ce n\'est pas autorisé depuis la voix.';
    } else s += "\n\nn8n n'est pas relié : tu n'as pas d'outils n8n. Si on t'en parle, dis simplement que ça se branche dans les réglages (onglet n8n).";
    const demandes = mem.filter((m) => m.source !== 'appris').slice(-40);
    const appris = mem.filter((m) => m.source === 'appris').slice(-40);
    if (demandes.length) s += `\n\n--- Ce que ${qui} t'a demandé de retenir ---\n` + demandes.map((m) => '- ' + m.fait).join('\n');
    if (appris.length) s += '\n\n--- Ce que tu as appris sur lui en discutant ---\n' + appris.map((m) => '- ' + m.fait).join('\n');
    if (this.growth) s += this.growth.promptBlock(this.history.length === 0);
    if (this.history.length === 0 && this.briefing.text) {
      s += `\n\nInfo fraîche sur n8n (n'en parle QUE si ${qui} parle de n8n ou de ses automatisations, sinon ignore-la) : ` + this.briefing.text;
    }
    return s;
  }

  // Exécute un outil et renvoie le texte donné au modèle.
  async runTool(name, args, emit) {
    const c = this.store.config();
    try {
      if (name === 'n8n_etat') {
        emit({ t: 'outil', label: 'Je regarde dans n8n…' });
        return await this.n8n.etat(args.workflow);
      }
      if (name === 'n8n_lancer') {
        const autorises = c.n8n.autorises || [];
        const w = N8nMcp.match(autorises, args.workflow || '');
        if (!w) return `Lancement refusé : « ${args.workflow} » ne fait pas partie des workflows autorisés (${autorises.map((a) => a.nom).join(' ; ') || 'aucun'}).`;
        if (!this.n8n.configured()) return "Impossible : n8n n'est pas relié dans les réglages.";
        this.pending = { type: 'n8n', id: w.id, nom: w.nom, at: Date.now() };
        emit({ t: 'confirmer', quoi: 'le workflow « ' + w.nom + ' »' });
        return `En attente : demande à ${c.utilisateur || 'ton utilisateur'} de confirmer le lancement de « ${w.nom} » (il doit répondre oui ou non). Ne dis pas que c'est lancé.`;
      }
      if (name === 'retenir') {
        const fait = String(args.fait || '').trim().slice(0, 300);
        if (!fait) return 'Rien à retenir.';
        this.store.ajouterMemoire(fait);
        emit({ t: 'outil', label: 'Noté : ' + fait });
        return 'C\'est enregistré.';
      }
      if (name === 'mac_ouvrir_app') { emit({ t: 'outil', label: 'Ouverture de ' + args.app }); return await Mac.ouvrirApp(args.app); }
      if (name === 'mac_volume') return await Mac.volume(String(args.niveau ?? ''));
      if (name === 'mac_musique') return await Mac.musique(args.action, args.app);
      if (name === 'mac_rappel') { emit({ t: 'outil', label: 'Rappel : ' + args.texte }); return await Mac.rappel(args.texte, args.quand); }
      if (name === 'mac_raccourci') {
        const liste = (await Mac.raccourcis()).map((n) => ({ id: n, nom: n }));
        const r = N8nMcp.match(liste, args.nom || '');
        if (!r) return `Aucun raccourci ne ressemble à « ${args.nom} ». Ses raccourcis : ${liste.map((x) => x.nom).slice(0, 30).join(' ; ') || 'aucun'}.`;
        this.pending = { type: 'raccourci', id: r.nom, nom: r.nom, at: Date.now() };
        emit({ t: 'confirmer', quoi: 'le raccourci « ' + r.nom + ' »' });
        return `En attente : demande à ${c.utilisateur || 'ton utilisateur'} de confirmer le lancement du raccourci « ${r.nom} ». Ne dis pas que c'est lancé.`;
      }
      return 'Outil inconnu.';
    } catch (e) {
      return 'Erreur : ' + e.message;
    }
  }

  // Réponse à une confirmation orale, sans passer par le modèle (instantané).
  async handleConfirmation(text, say, emit) {
    const p = this.pending;
    if (!p || Date.now() - p.at > 2 * 60 * 1000) { this.pending = null; return false; }
    const t = norm(text).replace(/^(gaston|euh|ben|bah)\s+/, '');
    const raw = text.trim().toLowerCase();
    if (OUI.test(raw) || OUI.test(t)) {
      this.pending = null;
      emit({ t: 'outil', label: 'Lancement de « ' + p.nom + ' »…' });
      let msg;
      if (p.type === 'raccourci') {
        try { await Mac.lancerRaccourci(p.nom); msg = `C'est fait, raccourci ${p.nom} lancé.`; } catch (e) { msg = 'Le raccourci a échoué : ' + e.message; }
      } else {
        try {
          const r = await this.n8n.lancer(p.id);
          msg = r.ok ? `C'est parti, ${p.nom.split(/[→:]/)[0].trim()} est lancé.` : r.message;
        } catch (e) { msg = 'Raté, n8n a refusé : ' + e.message; }
      }
      this.remember(text, msg);
      say(msg);
      return true;
    }
    if (NON.test(raw) || NON.test(t)) {
      this.pending = null;
      const msg = "D'accord, je ne touche à rien.";
      this.remember(text, msg);
      say(msg);
      return true;
    }
    this.pending = null; // il parle d'autre chose : on oublie la demande
    return false;
  }

  remember(user, assistant) {
    this.lastActivity = Date.now();
    this.history.push({ role: 'user', content: user }, { role: 'assistant', content: assistant });
    if (this.history.length > 24) this.history = this.history.slice(-24);
  }

  // Traite une phrase de l'utilisateur. emit(évènement) envoie au navigateur.
  async reply(text, emit, signal) {
    const splitter = new Splitter((s) => emit({ t: 'dire', text: s }));
    const say = (s) => { emit({ t: 'texte', text: s }); splitter.push(s); splitter.flush(); };
    if (await this.handleConfirmation(text, say, emit)) return;

    this.lastActivity = Date.now();
    this.refreshBriefing();
    const first = this.history.length === 0;
    if (first && this.growth && this.growth.hasPending()) emit({ t: 'evolue' });
    const c = this.store.config();
    const messages = [
      { role: 'system', content: this.systemPrompt() },
      ...this.history,
      // L'heure à la fin : le début du prompt reste identique et Ollama le garde en cache.
      { role: 'system', content: 'Nous sommes le ' + frenchNow() + '.' },
      { role: 'user', content: text },
    ];
    let final = '';
    for (let round = 0; round < 4; round++) {
      const { content, toolCalls } = await this.ollama.chat({
        model: c.modele, messages, tools: TOOLS.filter((t) => (this.n8n.configured() || !t.function.name.startsWith('n8n_')) && !(plateforme.WIN && ['mac_rappel', 'mac_raccourci'].includes(t.function.name))), signal,
        onDelta: (d) => { emit({ t: 'texte', text: d }); splitter.push(d); },
      });
      final += content;
      if (!toolCalls.length) break;
      messages.push({ role: 'assistant', content, tool_calls: toolCalls });
      for (const call of toolCalls) {
        const fn = call.function || {};
        let args = fn.arguments || {};
        if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = {}; } }
        const result = await this.runTool(fn.name, args, emit);
        messages.push({ role: 'tool', content: String(result).slice(0, 4000), tool_name: fn.name });
      }
    }
    splitter.flush();
    if (first && this.growth) this.growth.markAnnounced();
    this.remember(text, toSpeech(final) || '…');
  }
}

module.exports = { Brain, Splitter, toSpeech, TOOLS };
