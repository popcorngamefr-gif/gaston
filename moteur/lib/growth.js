// Comment l'assistant grandit : après chaque conversation, il relit l'échange,
// retient ce qu'il a appris sur son utilisateur, fait évoluer son caractère et note
// ce qui a changé pour le lui dire la prochaine fois. Rien n'est réentraîné :
// tout tient dans des fichiers texte lisibles et corrigeables.
'use strict';

const CARACTERE_INITIAL = require('./edition').perso
  ? "Je viens d'arriver dans ce Mac et je ne connais pas encore bien la personne qui me parle. Je suis curieux de tout ce qu'elle fait, je lui pose des questions, je la taquine prudemment et je teste mes blagues de daron pour voir lesquelles la font rire (ou soupirer)."
  : "Je viens d'arriver sur cet ordinateur et je ne connais pas encore la personne qui me parle. Je suis attentif et curieux, je pose des questions pour mieux la connaître, et j'adapte mon ton à ce qu'elle préfère.";

function defaultCaractere() {
  return { traits: CARACTERE_INITIAL, idees: [], journal: [], conversations: 0 };
}

const SCHEMA = {
  type: 'object',
  properties: {
    faits: { type: 'array', items: { type: 'string' } },
    caractere: { type: 'string' },
    evolution: { type: 'string' },
    idees: { type: 'array', items: { type: 'string' } },
  },
  required: ['faits', 'caractere', 'evolution', 'idees'],
};

function reflectionPrompt({ nom, qui, base, traits, memoire, transcript, numero, fige }) {
  return `Tu es le carnet secret de ${nom}, l'assistant vocal taquin de ${qui}. Tu viens de relire leur conversation numéro ${numero}.

Personnalité de base, écrite par ${qui} lui-même (c'est la référence : le caractère ne doit JAMAIS la contredire, ni sur le ton, ni sur le langage) :
${base}

Personnalité actuelle de ${nom} :
${traits}

Ce que ${nom} sait déjà de ${qui} :
${memoire.length ? memoire.map((m) => '- ' + m).join('\n') : '(rien encore)'}

La conversation :
${transcript}

Réponds en JSON avec :
- "faits" : de 0 à 4 faits NOUVEAUX et durables sur ${qui} (goûts, projets, habitudes, ce qui le fait rire, ce qui l'agace). Une phrase courte chacun. Rien de déjà connu, rien d'anecdotique, rien d'inventé.
- "caractere" : ${fige ? `recopie exactement la personnalité actuelle (${qui} l'a figée).` : ''} la personnalité de ${nom} réécrite en quatre à huit phrases à la première personne. Elle part de la précédente et évolue doucement selon ce qui s'est passé : ses vannes récurrentes avec ${qui}, ses sujets de taquinerie préférés, son ton, ses petites manies. Garde ce qui marche, abandonne ce qui est tombé à plat.
- "evolution" : si sa personnalité a vraiment bougé, UNE phrase que ${nom} dira à ${qui} au début de la prochaine conversation, à la première personne, avec humour (par exemple : « Au fait, j'ai décidé que tes parties à minuit seraient mon souffre-douleur officiel. »). Sinon une chaîne vide.
- "idees" : de 0 à 2 propositions concrètes que ${nom} pourrait faire à ${qui} plus tard (un jeu ou un film à tester, une idée pour un projet, un rappel, une sortie, parfois une automatisation), liées à ce qui a été dit. Ne ramène pas tout à n8n.`;
}

class Growth {
  constructor({ ollama, store }) {
    this.ollama = ollama;
    this.store = store; // config(), memoire(), ajouterMemoire(fait, source), caractere(), saveCaractere(c)
    this.running = false;
  }

  // Bloc ajouté au prompt système.
  promptBlock(isFirstMessage) {
    const k = this.store.caractere();
    let s = '\n\n--- Ton caractère du moment (il se construit au fil de vos conversations ; en cas de contradiction, ta personnalité de base passe avant) ---\n' + k.traits;
    if (k.idees && k.idees.length) {
      s += '\n\nIdées que tu peux proposer quand le moment s\'y prête (une seule à la fois, pas à chaque réponse) :\n' + k.idees.map((i) => '- ' + i).join('\n');
    }
    const aDire = (k.journal || []).filter((j) => !j.annonce);
    if (isFirstMessage && aDire.length) {
      s += `\n\nIMPORTANT, début de conversation : avant de répondre, glisse en une phrase comment tu as changé depuis la dernière fois : « ${aDire[aDire.length - 1].changement} »`;
    }
    return s;
  }

  hasPending() { return (this.store.caractere().journal || []).some((j) => !j.annonce); }

  markAnnounced() {
    const k = this.store.caractere();
    let changed = false;
    for (const j of k.journal || []) if (!j.annonce) { j.annonce = true; changed = true; }
    if (changed) this.store.saveCaractere(k);
  }

  async reflect(history) {
    if (this.running || history.length < 4) return null;
    this.running = true;
    try {
      const c = this.store.config();
      const k = this.store.caractere();
      const qui = c.utilisateur || 'son utilisateur';
      const memoire = this.store.memoire().map((m) => m.fait).slice(-60);
      const transcript = history.map((m) => (m.role === 'user' ? qui + ' : ' : c.nom + ' : ') + m.content).join('\n').slice(-12000);
      const r = await fetch(this.ollama.url + '/api/chat', {
        method: 'POST',
        body: JSON.stringify({
          model: c.modele, stream: false, keep_alive: '2h', format: SCHEMA,
          ...(this.ollama.noThink.has(c.modele) ? {} : { think: false }),
          options: { temperature: 0.7, num_ctx: 8192 },
          messages: [{ role: 'user', content: reflectionPrompt({ nom: c.nom, qui, base: String(c.personnalite || '').slice(0, 6000), traits: k.traits, memoire, transcript, numero: (k.conversations || 0) + 1, fige: !!c.caractereFige }) }],
        }),
        signal: AbortSignal.timeout(180000),
      });
      if (!r.ok) throw new Error('Ollama ' + r.status);
      const j = await r.json();
      let out;
      try { out = JSON.parse(String(j.message && j.message.content || '').replace(/<think>[\s\S]*?<\/think>/g, '')); } catch { return null; }

      const deja = new Set(memoire.map((m) => m.toLowerCase()));
      for (const f of (Array.isArray(out.faits) ? out.faits : []).slice(0, 4)) {
        const t = String(f).trim().slice(0, 300);
        if (t && !deja.has(t.toLowerCase())) this.store.ajouterMemoire(t, 'appris');
      }
      const k2 = this.store.caractere();
      const fige = !!c.caractereFige;
      if (!fige && typeof out.caractere === 'string' && out.caractere.trim().length > 40) k2.traits = out.caractere.trim().slice(0, 3000);
      if (!fige && Array.isArray(out.idees)) k2.idees = [...out.idees.map((i) => String(i).trim().slice(0, 300)).filter(Boolean), ...(k2.idees || [])].slice(0, 6);
      const evo = !fige && typeof out.evolution === 'string' ? out.evolution.trim().slice(0, 400) : '';
      if (evo) k2.journal = [...(k2.journal || []), { date: new Date().toISOString(), changement: evo, annonce: false }].slice(-100);
      k2.conversations = (k2.conversations || 0) + 1;
      this.store.saveCaractere(k2);
      return { faits: out.faits || [], evolution: evo };
    } catch (e) {
      console.error('Réflexion impossible : ' + e.message);
      return null;
    } finally {
      this.running = false;
    }
  }
}

module.exports = { Growth, defaultCaractere, CARACTERE_INITIAL };
