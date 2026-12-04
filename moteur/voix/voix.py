#!/usr/bin/env python3
"""Moteur de voix intégré de Gaston (OmniVoice, 100 % local).

Petit serveur HTTP local (sans dépendance web) piloté par l'app :
  GET  /sante                 -> {"pret": bool, "appareil": "cuda"|"mps"|"cpu", "erreur": str}
  POST /preparer  (JSON)      -> {"id": ..., "duree": s}   fabrique une voix à partir d'un échantillon
       {"id": "ma-voix", "audio": "/chemin/echantillon.wav", "texte": "transcription"}
  POST /dire      (JSON)      -> audio/wav (16 bits, 24 kHz)
       {"texte": "...", "voix": "ma-voix", "vitesse": 1.0, "etapes": 16}

Le modèle (k2-fsa/OmniVoice) est celui qu'utilise VoiceStudio. Ses poids sont sous
licence non commerciale : usage perso uniquement.
"""
import argparse
import io
import json
import os
import re
import sys
import threading
import traceback
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ETAT = {"pret": False, "appareil": None, "erreur": "", "modele": None}
VERROU = threading.Lock()  # une génération à la fois (le GPU n'aime pas partager)
VOIX = {}  # cache des voix chargées
ID_OK = re.compile(r"^[a-z0-9][a-z0-9_-]{0,40}$")
MAX_ECHANTILLON_S = 15.0


def log(*a):
    print("[voix]", *a, file=sys.stderr, flush=True)


def charger(args):
    """Charge le modèle une fois pour toutes (quelques secondes, le premier coup plus)."""
    try:
        import torch  # noqa: F401
        from omnivoice import OmniVoice

        appareil = args.appareil
        if appareil == "auto":
            appareil = "cuda" if getattr(torch, "cuda", None) is not None and torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
        dtype = torch.float16 if appareil in ("mps", "cuda") else torch.float32
        log("chargement du modèle sur", appareil)
        modele = OmniVoice.from_pretrained(args.modele, device_map=appareil, dtype=dtype)
        ETAT.update(modele=modele, appareil=appareil)
        # Échauffement : la première génération est toujours plus lente.
        try:
            with VERROU:
                modele.generate(text="Bonjour.", language="fr")
        except Exception as e:  # noqa: BLE001
            if appareil in ("mps", "cuda"):
                log("échec sur la puce graphique, repli sur le processeur :", e)
                modele = OmniVoice.from_pretrained(args.modele, device_map="cpu", dtype=torch.float32)
                ETAT.update(modele=modele, appareil="cpu")
            else:
                raise
        ETAT["pret"] = True
        log("prêt sur", ETAT["appareil"])
    except Exception as e:  # noqa: BLE001
        ETAT["erreur"] = f"{type(e).__name__}: {e}"
        log("impossible de charger le modèle :", traceback.format_exc())


def charger_voix(dossier, vid):
    from omnivoice import VoiceClonePrompt

    if vid not in VOIX:
        chemin = os.path.join(dossier, vid + ".pt")
        if not os.path.exists(chemin):
            raise FileNotFoundError(f"voix « {vid} » introuvable")
        VOIX[vid] = VoiceClonePrompt.load(chemin)
    return VOIX[vid]


def en_wav(echantillons, taux):
    import numpy as np

    a = np.clip(np.asarray(echantillons, dtype="float32"), -1.0, 1.0)
    pcm = (a * 32767.0).astype("<i2").tobytes()
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(int(taux))
        w.writeframes(pcm)
    return buf.getvalue()


def nettoyer(data, sr):
    """Prépare l'échantillon pour le clonage : grondements filtrés, silences du début et de la fin
    coupés, 15 s au plus (coupées dans un blanc), volume égalisé. Renvoie (audio, coupe_au_milieu)."""
    import numpy as np

    x = np.asarray(data, dtype="float32")
    if x.size == 0:
        return x, False
    x = x - float(x.mean())
    # Passe-haut simple vers 70 Hz (souffle de clim, vibrations du bureau).
    try:
        import torch
        import torchaudio.functional as AF

        x = AF.highpass_biquad(torch.from_numpy(x).unsqueeze(0), sr, 70.0).squeeze(0).numpy()
    except Exception:  # noqa: BLE001  (pas de torchaudio : on garde le signal tel quel)
        pass
    trame = max(1, int(sr * 0.02))
    n = len(x) // trame
    if n == 0:
        return x, False
    rms = np.sqrt(np.mean(x[: n * trame].reshape(n, trame) ** 2, axis=1) + 1e-12)
    seuil = max(float(rms.max()) * 0.06, 1e-4)
    voix = np.where(rms > seuil)[0]
    if voix.size:
        marge = int(0.15 / 0.02)
        debut = max(0, int(voix[0]) - marge)
        fin = min(n, int(voix[-1]) + marge + 1)
        x, rms = x[debut * trame: fin * trame], rms[debut:fin]
    coupe = False
    if len(x) > MAX_ECHANTILLON_S * sr:
        # Couper dans le blanc le plus calme entre 11 et 15 s, pas au milieu d'un mot.
        a, b = int(11 / 0.02), min(len(rms), int(MAX_ECHANTILLON_S / 0.02))
        i = a + int(np.argmin(rms[a:b])) if b > a else b
        x = x[: i * trame]
        coupe = True
    voisees = rms[: len(x) // trame]
    voisees = voisees[voisees > seuil]
    niveau = float(np.sqrt(np.mean(voisees ** 2))) if voisees.size else float(np.sqrt(np.mean(x ** 2)) + 1e-9)
    gain = 0.1 / max(niveau, 1e-6)  # environ -20 dBFS sur la voix
    crete = float(np.abs(x).max()) * gain
    if crete > 0.95:
        gain *= 0.95 / crete
    return (x * gain).astype("float32"), coupe


def couper(chemin):
    """Lit l'échantillon et le nettoie. Renvoie ((tenseur, taux), durée, coupé_au_milieu)."""
    import soundfile as sf

    data, sr = sf.read(chemin, dtype="float32", always_2d=False)
    if getattr(data, "ndim", 1) > 1:
        data = data.mean(axis=1)
    data, coupe = nettoyer(data, sr)
    import torch

    return (torch.from_numpy(data).unsqueeze(0), sr), len(data) / sr, coupe


class Handler(BaseHTTPRequestHandler):
    dossier = "."

    def log_message(self, *a):  # silence
        pass

    def _json(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def _lire(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 1_000_000:
            raise ValueError("requête trop grosse")
        return json.loads(self.rfile.read(n) or b"{}")

    def do_GET(self):
        if self.path == "/sante":
            return self._json(200, {"pret": ETAT["pret"], "appareil": ETAT["appareil"], "erreur": ETAT["erreur"]})
        self._json(404, {"erreur": "introuvable"})

    def do_POST(self):
        # Seule l'app (même machine, sans navigateur) parle à ce serveur.
        if self.headers.get("Origin"):
            return self._json(403, {"erreur": "refusé"})
        try:
            corps = self._lire()
        except Exception as e:  # noqa: BLE001
            return self._json(400, {"erreur": str(e)})
        if not ETAT["pret"]:
            return self._json(503, {"erreur": ETAT["erreur"] or "le moteur de voix démarre encore"})
        modele = ETAT["modele"]
        try:
            if self.path == "/preparer":
                vid = str(corps.get("id", ""))
                if not ID_OK.match(vid):
                    return self._json(400, {"erreur": "nom de voix invalide"})
                audio, duree, coupe = couper(str(corps["audio"]))
                texte = (corps.get("texte") or "").strip() or None
                if coupe:
                    texte = None  # le texte complet ne colle plus à l'extrait raccourci : le moteur le retranscrit
                with VERROU:
                    if texte is None:
                        modele.load_asr_model()
                    prompt = modele.create_voice_clone_prompt(ref_audio=audio, ref_text=texte)
                prompt.save(os.path.join(self.dossier, vid + ".pt"))
                VOIX.pop(vid, None)
                return self._json(200, {"id": vid, "duree": round(duree, 1), "texte": prompt.ref_text})

            if self.path == "/dire":
                from omnivoice import OmniVoiceGenerationConfig

                texte = str(corps.get("texte", "")).strip()[:1000]
                if not texte:
                    return self._json(400, {"erreur": "texte vide"})
                vid = corps.get("voix")
                vitesse = float(corps.get("vitesse") or 1.0)
                etapes = int(corps.get("etapes") or 16)
                conf = OmniVoiceGenerationConfig(num_step=max(4, min(32, etapes)))
                kw = {"text": texte, "language": "fr", "speed": max(0.7, min(1.5, vitesse)), "generation_config": conf}
                if vid:
                    kw["voice_clone_prompt"] = charger_voix(self.dossier, str(vid))
                with VERROU:
                    audios = modele.generate(**kw)
                b = en_wav(audios[0], modele.sampling_rate)
                self.send_response(200)
                self.send_header("Content-Type", "audio/wav")
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)
                return None
        except FileNotFoundError as e:
            return self._json(404, {"erreur": str(e)})
        except Exception as e:  # noqa: BLE001
            log(traceback.format_exc())
            return self._json(500, {"erreur": f"{type(e).__name__}: {e}"})
        return self._json(404, {"erreur": "introuvable"})


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=41762)
    p.add_argument("--dossier", default=os.path.expanduser("~/.assistant-daron/voix/voix"))
    p.add_argument("--modele", default=os.environ.get("GASTON_VOIX_MODELE", "k2-fsa/OmniVoice"))
    p.add_argument("--appareil", default="auto", choices=["auto", "cuda", "mps", "cpu"])
    p.add_argument("--telecharger", action="store_true", help="télécharge le modèle puis quitte")
    args = p.parse_args()
    os.makedirs(args.dossier, exist_ok=True)
    if args.telecharger:
        charger(args)
        sys.exit(0 if ETAT["pret"] else 1)
    Handler.dossier = args.dossier
    srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    threading.Thread(target=charger, args=(args,), daemon=True).start()
    log("écoute sur le port", args.port)
    srv.serve_forever()


if __name__ == "__main__":
    main()
