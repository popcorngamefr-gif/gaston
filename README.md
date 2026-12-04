**English** · [Français](README.fr.md)

# Gaston

**A voice assistant that lives on your computer. It listens, thinks and answers you, without sending anything to the Internet.**

Mac (Apple silicon) and Windows (beta).

[**Download the latest version**](https://github.com/popcorngamefr-gif/gaston/releases/latest) · [How it works](#how-it-works) · [Privacy](PRIVACY.md) · [Contributing](CONTRIBUTING.md)

## The idea

Running an AI on your own computer is still a tinkerer's hobby. Gaston wants to change that: **give everyone a simple way to install a local AI, and to reach the open source tools that come with it**, in a way that is as:

- **transparent** as possible: all the code is here, and the app shows what the AI receives, what it remembers and what it does;
- **simple** as possible: one zip and an installer that explains every step, with nothing to configure by hand;
- **controlled** as possible: nothing leaves your machine, and no action happens without your yes;
- **adaptable** as possible: pick the brain that fits your machine, rewrite its personality, change its voice, change the code.

Gaston invents nothing proprietary. It puts together well-known open source building blocks ([Ollama](https://ollama.com), [Qwen3](https://ollama.com/library/qwen3), [whisper.cpp](https://github.com/ggerganov/whisper.cpp), [Electron](https://www.electronjs.org)…) and makes them approachable. As a character, it starts out polite and friendly, then adapts to you as you talk. Its personality is plain text: make it a butler, a coach or a buddy who cracks jokes.

> **Language:** Gaston currently speaks and understands **French**. The app, the installers and the user guides are in French. Other languages are welcome contributions.

---

## What you need

| | Mac | Windows (beta) |
| --- | --- | --- |
| Machine | Apple silicon (M1 to M4) | 64-bit PC, NVIDIA GPU recommended for the voice |
| System | macOS 12 or later | Windows 10 (1809+) or 11 |
| Memory | 8 GB minimum | 8 GB minimum |
| Free space | 10 to 35 GB | 10 to 30 GB |

The first install takes 20 to 40 minutes, mostly to download the brain. Linux is not supported yet.

## Install on Mac, step by step

1. On the [releases page](https://github.com/popcorngamefr-gif/gaston/releases/latest), download **Gaston-…-mac.zip**.
2. Unzip it. You get a `Gaston` folder with `Gaston.app`, `installer-gaston.sh` and `LISEZMOI.md`.
3. Open **Terminal** (Cmd + Space, type "Terminal").
4. Type `bash ` (with the space), **drag `installer-gaston.sh`** into the window, then press Enter.
5. Answer `o` (oui, yes) to the questions. Nothing is installed without your consent.
6. Gaston opens and asks for your first name, the name you want to give it, and how it should talk to you. Allow the microphone when macOS asks.

> **Why go through Terminal?**
> Gaston is not signed with an Apple developer account. If you double-click `Gaston.app` directly, macOS says "Gaston is damaged". It is not: the installer signs it for your Mac. If you already got that message, paste these two lines in Terminal:
> ```
> xattr -cr /Applications/Gaston.app
> codesign --force --deep --sign - /Applications/Gaston.app
> ```

The full user guide (voice, personality, shortcuts) is in [installation/LISEZMOI.md](installation/LISEZMOI.md) (French).

## Install on Windows (beta), step by step

> **Beta:** the Windows version has not been tried on a real PC yet. If something goes wrong, [open an issue](../../issues/new/choose) with what the status dots at the top of the window say.

1. On the [releases page](https://github.com/popcorngamefr-gif/gaston/releases/latest), download **Gaston-…-windows.zip**.
2. Right-click the zip, then **Extract All**.
3. In the extracted folder, double-click **Installer Gaston.cmd**.
4. If Windows says "Windows protected your PC": click **More info**, then **Run anyway**. The app is not signed by a paid publisher, this is expected.
5. Answer `o` to the questions. The installer gets Ollama and ffmpeg through winget, then whisper.cpp (GPU-accelerated if you have an NVIDIA card).
6. Gaston opens and asks its first questions.

On Windows the shortcut is **Ctrl + Alt + Space**. Gaston can open an app, set the volume and control music. Reminders and Apple Shortcuts are Mac only. The full guide is in [installation/windows/LISEZMOI.md](installation/windows/LISEZMOI.md) (French).

### Which brain for your machine?

The installer looks at your machine's memory and picks for you. You can switch later in the Brain (Cerveau) tab.

| Memory | Profile | Brain | Download |
| --- | --- | --- | --- |
| 8 to 15 GB | Éclair | qwen3:4b | 2.6 GB |
| 16 to 35 GB | Réactif | qwen3:8b | 5 GB |
| 20 GB and more (optional) | Malin | qwen3:14b | 9 GB |
| 36 to 63 GB | Costaud | qwen3:30b-a3b | 19 GB |
| 64 GB and more | Monstre | qwen3:32b | 20 GB |

## How it works

Gaston combines four open source parts. All of them run on your machine and only talk to each other on `127.0.0.1` (your computer, not the network).

```
  your voice ──▶ Ears ──▶ Brain ──▶ Voice ──▶ speaker
             whisper.cpp  Ollama   local voice engine
                :41761   :11434        :41762
                            ▲
                            │
                  Gaston engine (:41760)
          memory, personality, actions on your machine
```

1. **Ears**: [whisper.cpp](https://github.com/ggerganov/whisper.cpp) turns what you say into text.
2. **Brain**: [Ollama](https://ollama.com) runs a [Qwen3](https://ollama.com/library/qwen3) model that writes the answer.
3. **Voice**: a local speech engine reads the answer with the voice you chose. As a fallback, it uses a system voice.
4. **The Gaston engine** ([`moteur/`](moteur/)) ties it all together: it keeps the memory, evolves the personality and runs actions on your machine.

The app you install ([`coquille/`](coquille/), "the shell") is a plain [Electron](https://www.electronjs.org) window that shows the engine, adds an icon near the clock and a global keyboard shortcut.

### Everything is visible

- **Voir le prompt complet** (Personality tab) shows exactly what the brain receives, in order.
- Its **base personality** is a text file, `~/.assistant-daron/personnalite.md`. You can rewrite it.
- What it **remembers about you** and its **current mood** can be read and edited in the app. You can freeze its personality.
- All its data lives in `~/.assistant-daron/`. Deleting that folder erases everything.

### What it does on your machine

Open an app, set the volume, control music. On Mac it also creates reminders and runs Apple Shortcuts. On Windows, actions go through PowerShell, and what you say is never pasted into a script. **Always after your yes.** Optionally, it can read and run your [n8n](https://n8n.io) workflows.

## Going further

Change the brain (any Ollama model), rewrite the personality, manage its memory, add voices and a 3D face, connect hundreds of services through [n8n](https://n8n.io), tune ports and paths: everything is in [docs/ALLER-PLUS-LOIN.md](docs/ALLER-PLUS-LOIN.md#english).

## The repository

```
moteur/         the engine: local server, brain, memory and interface
  lib/          one building block per file (brain, services, Mac and Windows actions, n8n…)
  public/       the interface shown in the window
  voix/         the voice engine (Python), installed on demand
  test/         automated tests
coquille/       the app (Electron): window, tray icon, shortcut, updates
installation/   installers and user guides (Mac, and windows/)
scripts/        builds the apps and checks for personal data
.github/        automated builds (GitHub Actions)
docs/           going further: models, personality, n8n, settings
```

The code and its comments are in French. That is on purpose: Gaston is also meant to be read and learned from by French speakers.

## How the apps are built

The files you download are not built on someone's laptop: **GitHub builds them from this code**, in the open.

- On every change, the [Tests](.github/workflows/tests.yml) workflow checks that no personal data entered the code and runs the tests.
- When the version number changes in `moteur/package.json`, the [Version](.github/workflows/version.yml) workflow builds the Mac and Windows apps on a GitHub server, then tags it and publishes both zips, the `.gaston` update file and their `SHA256SUMS.txt` fingerprints.

Check a download: `shasum -a 256 -c SHA256SUMS.txt` (Mac) or `Get-FileHash` (Windows).

You can also build it yourself:

```bash
git clone https://github.com/popcorngamefr-gif/gaston.git
cd gaston
cd moteur && npm test && cd ..       # tests (Node 18 or later)
bash scripts/fabriquer.sh            # Mac and Windows apps, in dist/
```

You need `bash`, `node`, `python3`, `curl`, `unzip` and `zip`, on Mac or Linux. The script downloads Electron from its official releases.

### Run the engine without the app

```bash
cd moteur && npm start
```

Then open http://127.0.0.1:41760 in your browser. You need Ollama and whisper.cpp installed (the installer does it for you).

## Licenses

Gaston's code is under the [Apache 2.0 license](LICENSE). The parts it uses have their own licenses, listed in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md). Important: as far as we know, the voice engine's weights are for **non-commercial use only**. They are not in this repository; the installer downloads them from their source.

**Only clone your own voice, or the voice of someone who agreed to it.**

## Security

Found a vulnerability? Read [SECURITY.md](SECURITY.md) before opening a public issue.
