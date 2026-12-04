# Third-party licenses / Licences tierces

[English](#english) · [Français](#français)

## English

Gaston's code is under the [Apache 2.0 license](LICENSE). It relies on these parts, each with its own license.

| Part | Role | License | In this repository? |
| --- | --- | --- | --- |
| [Electron](https://www.electronjs.org) 38.2.0 | The app window (Mac and Windows) | MIT | No, downloaded when building the app |
| [three.js](https://threejs.org) | 3D face display | MIT | Yes, `moteur/public/vendor/three/` (license included) |
| [Ollama](https://ollama.com) | Runs the brain | MIT | No, installed by the installer |
| [Qwen3](https://ollama.com/library/qwen3) | The brain | Apache 2.0 | No, downloaded by Ollama |
| [whisper.cpp](https://github.com/ggerganov/whisper.cpp) and its models | The ears | MIT | No, installed by the installer |
| [OmniVoice](https://huggingface.co/k2-fsa/OmniVoice) | The voice | See the model card | No, installed on demand |
| [PyTorch](https://pytorch.org) | Runs the voice | BSD | No, installed on demand |
| [uv](https://github.com/astral-sh/uv) | Sets up the voice's Python environment | MIT / Apache 2.0 | No, installed on demand |
| [Homebrew](https://brew.sh) | Installs Ollama and whisper.cpp on Mac | BSD 2 | No, installed if missing |
| [ffmpeg](https://ffmpeg.org) | Imports voice samples on Windows | LGPL / GPL | No, installed with winget |

### About the voice

As far as we know, the OmniVoice voice weights are for **non-commercial use only**. That is why they are never copied into this repository or the app: the installer downloads them from their official source, on your machine. Read the [model card](https://huggingface.co/k2-fsa/OmniVoice) before any commercial use.

### On Windows

The Windows installer adds Ollama and ffmpeg with winget (Windows' package manager), and whisper.cpp v1.8.2 from its official releases. With an NVIDIA card, the voice engine uses the CUDA build of PyTorch.

## Français

Le code de Gaston est sous [licence Apache 2.0](LICENSE). Il s'appuie sur ces briques, chacune avec sa licence.

| Brique | Rôle | Licence | Dans ce dépôt ? |
| --- | --- | --- | --- |
| [Electron](https://www.electronjs.org) 38.2.0 | La fenêtre de l'app (Mac et Windows) | MIT | Non, téléchargé au moment de fabriquer l'app |
| [three.js](https://threejs.org) | Affichage du visage en 3D | MIT | Oui, `moteur/public/vendor/three/` (licence jointe) |
| [Ollama](https://ollama.com) | Fait tourner le cerveau | MIT | Non, installé par l'installeur |
| [Qwen3](https://ollama.com/library/qwen3) | Le cerveau | Apache 2.0 | Non, téléchargé par Ollama |
| [whisper.cpp](https://github.com/ggerganov/whisper.cpp) et ses modèles | Les oreilles | MIT | Non, installé par l'installeur |
| [OmniVoice](https://huggingface.co/k2-fsa/OmniVoice) | La voix | Voir la fiche du modèle | Non, installé à la demande |
| [PyTorch](https://pytorch.org) | Fait tourner la voix | BSD | Non, installé à la demande |
| [uv](https://github.com/astral-sh/uv) | Installe l'environnement Python de la voix | MIT / Apache 2.0 | Non, installé à la demande |
| [Homebrew](https://brew.sh) | Installe Ollama et whisper.cpp | BSD 2 | Non, installé si absent |

### À savoir sur la voix

Les poids du moteur de voix OmniVoice sont, à notre connaissance, réservés à un **usage non commercial**. C'est pour ça qu'ils ne sont jamais copiés dans ce dépôt ni dans l'app : l'installeur les télécharge depuis leur source officielle, sur ta machine. Lis la [fiche du modèle](https://huggingface.co/k2-fsa/OmniVoice) avant tout usage commercial.


### Sur Windows

L'installeur Windows ajoute [Ollama](https://ollama.com) et [ffmpeg](https://ffmpeg.org) (LGPL/GPL) avec winget, le gestionnaire de paquets de Windows, et [whisper.cpp](https://github.com/ggerganov/whisper.cpp) v1.8.2 depuis sa page officielle. Avec une carte NVIDIA, le moteur de voix utilise la version CUDA de PyTorch.
