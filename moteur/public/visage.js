// Le visage 3D (un scan de tête), affiché comme sur un vieil écran cathodique monochrome :
// sa vraie texture en niveaux de lumière bleue, lignes de balayage, grain, bande qui défile.
// Il bouge la tête, écoute, réfléchit, et sa mâchoire s'ouvre avec sa voix. Même interface que l'orbe.
import * as THREE from 'three';
import { GLTFLoader } from './vendor/three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from './vendor/three/addons/loaders/OBJLoader.js';
import { PLYLoader } from './vendor/three/addons/loaders/PLYLoader.js';
import { USDZLoader } from './vendor/three/addons/loaders/USDZLoader.js';
import { FBXLoader } from './vendor/three/addons/loaders/FBXLoader.js';

const VERT = `
  uniform float uNiveau;
  uniform float uBouche;
  varying vec3 vNormale;
  varying vec3 vPos;
  varying vec2 vUv;
  void main() {
    vec3 p = position;
    // Mâchoire : sous la ligne des lèvres, le bas du visage pivote autour d'un axe près des oreilles.
    float w = smoothstep(uBouche, uBouche - 0.09, p.y) * smoothstep(-0.55, -0.1, p.z + 0.4);
    float a = uNiveau * 0.2 * w;
    vec2 pivot = vec2(uBouche + 0.12, -0.45);
    vec2 yz = p.yz - pivot;
    p.yz = pivot + vec2(yz.x * cos(a) - yz.y * sin(a), yz.x * sin(a) + yz.y * cos(a));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vNormale = normalize(normalMatrix * normal);
    vPos = position;
    vUv = uv;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAG = `
  uniform sampler2D uCarte;
  uniform float uAvecCarte;
  uniform float uTemps;
  uniform float uEclat;
  uniform float uNiveau;
  uniform float uBouche;
  uniform vec2 uEcran;
  uniform vec3 uSombre;
  uniform vec3 uClair;
  varying vec3 vNormale;
  varying vec3 vPos;
  varying vec2 vUv;
  float hasard(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec3 n = normalize(vNormale);
    float lumiere = clamp(dot(n, normalize(vec3(0.3, 0.5, 1.0))), 0.0, 1.0);
    float l = lumiere;
    if (uAvecCarte > 0.5) {
      float t = dot(texture2D(uCarte, vUv).rgb, vec3(0.299, 0.587, 0.114));
      l = t * (0.75 + 0.45 * lumiere);
    }
    l = smoothstep(0.04, 0.72, l);                       // contraste de tube cathodique
    float y = gl_FragCoord.y / uEcran.y;
    float lignes = 0.72 + 0.28 * step(0.5, fract(gl_FragCoord.y / 3.0));
    float bande = 0.12 * smoothstep(0.06, 0.0, abs(fract(y * 0.5 - uTemps * 0.12) - 0.5));
    float grain = (hasard(gl_FragCoord.xy + fract(uTemps) * 100.0) - 0.5) * 0.08;
    float scint = 0.97 + 0.03 * sin(uTemps * 60.0);
    float i = clamp((l + bande + grain) * lignes * scint + uEclat, 0.0, 1.3);
    // Bords du scan fondus dans le noir (le scan est un masque, pas une tête entière).
    float r = length(vec2(vPos.x / 0.78, (vPos.y - 0.05) / 1.02));
    float bord = 1.0 - smoothstep(0.72, 1.0, r);
    // Bouche ouverte : un creux sombre sur la ligne des lèvres, qui s'élargit avec sa voix.
    float creux = uNiveau * smoothstep(0.015 + 0.045 * uNiveau, 0.0, abs(vPos.y - uBouche + 0.015)) * smoothstep(0.24, 0.07, abs(vPos.x));
    i *= 1.0 - 0.9 * creux;
    vec3 c = uClair * pow(i, 1.15) + uSombre * i * (1.0 - i) * 1.6;
    gl_FragColor = vec4(c, bord);
  }`;

function charger(url, ext) {
  const l = { glb: new GLTFLoader(), gltf: new GLTFLoader(), obj: new OBJLoader(), ply: new PLYLoader(), usdz: new USDZLoader(), fbx: new FBXLoader() }[ext];
  if (!l) return Promise.reject(new Error('format non pris en charge : ' + ext));
  return l.loadAsync(url).then(async (r) => {
    if (r && r.isBufferGeometry) return { geometries: [r], carte: null };
    const racine = r.scene || r;
    racine.updateMatrixWorld(true);
    const geometries = [];
    let carte = null;
    racine.traverse((o) => {
      if (o.isMesh && o.geometry) {
        const g = o.geometry.clone();
        g.applyMatrix4(o.matrixWorld);
        geometries.push(g);
        const m = [].concat(o.material)[0];
        if (!carte && m && m.map) carte = m.map;
      }
    });
    if (!geometries.length) throw new Error('aucune forme 3D dans ce fichier');
    // La texture intégrée au FBX arrive un peu après le maillage.
    if (carte && !carte.image) await new Promise((ok) => { const t0 = performance.now(); (function att() { if (carte.image || performance.now() - t0 > 8000) ok(); else setTimeout(att, 50); })(); });
    return { geometries, carte: carte && carte.image ? carte : null };
  });
}

// Recentre sur le visage, oriente, met à l'échelle (le visage fait 2 de haut) et trouve la bouche.
function preparer(geometries, reglages) {
  const rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(
    THREE.MathUtils.degToRad(reglages.rotX || 0), THREE.MathUtils.degToRad(reglages.rotY || 0), THREE.MathUtils.degToRad(reglages.rotZ || 0), 'YXZ'));
  const boite = new THREE.Box3();
  const sorties = geometries.map((g0) => {
    const g = g0.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(rot);
    g.computeBoundingBox();
    boite.union(g.boundingBox);
    return g;
  });
  // Le bout du nez = le point le plus en avant près de l'axe : il sert de repère pour cadrer et placer la bouche.
  const centre = boite.getCenter(new THREE.Vector3());
  const taille = boite.getSize(new THREE.Vector3());
  let nez = null;
  for (const g of sorties) {
    const a = g.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) {
      if (Math.abs(a[i] - centre.x) > taille.x * 0.15) continue;
      if (!nez || a[i + 2] > nez.z) nez = new THREE.Vector3(a[i], a[i + 1], a[i + 2]);
    }
  }
  const k = 2 / Math.max(taille.y, taille.x * 1.1, 1e-6);
  // Centre vertical : un peu au-dessus du nez (les yeux), pour ne pas cadrer le cou.
  const cy = nez ? Math.min(centre.y + taille.y * 0.1, nez.y + taille.y * 0.06) : centre.y;
  for (const g of sorties) {
    g.translate(-centre.x, -cy, -centre.z);
    g.scale(k, k, k);
    if (!g.attributes.normal) g.computeVertexNormals();
  }
  // Ligne des lèvres : environ 4 cm sous le bout du nez sur un visage adulte (hauteur du visage ~ 22 cm).
  const nezY = nez ? (nez.y - cy) * k : 0;
  const bouche = reglages.bouche == null ? nezY - 0.095 * taille.y * k : -1 + 2 * reglages.bouche;
  return { geometries: sorties, bouche, nezY };
}

export async function create(canvas, url, ext, reglages = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  camera.position.set(0, 0, 5.4);
  const tete = new THREE.Group();
  scene.add(tete);

  const brut = await charger(url, ext);
  if (brut.carte) { brut.carte.colorSpace = THREE.NoColorSpace; brut.carte.anisotropy = 4; brut.carte.needsUpdate = true; } // valeurs brutes : le shader fait sa propre lumière
  const uniforms = {
    uTemps: { value: 0 }, uNiveau: { value: 0 }, uBouche: { value: 0 }, uEclat: { value: 0 },
    uCarte: { value: brut.carte }, uAvecCarte: { value: brut.carte ? 1 : 0 }, uEcran: { value: new THREE.Vector2(300, 300) },
    uSombre: { value: new THREE.Color(0x0b2a66) }, uClair: { value: new THREE.Color(0xd8ecff) },
  };
  const matiere = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, side: THREE.FrontSide });

  let objets = [];
  function construire(r) {
    for (const o of objets) { tete.remove(o); o.geometry.dispose(); }
    const p = preparer(brut.geometries, r);
    uniforms.uBouche.value = p.bouche;
    objets = p.geometries.map((g) => new THREE.Mesh(g, matiere));
    for (const o of objets) tete.add(o);
  }
  construire(reglages);

  const st = { state: 'repos', level: 0, mic: 0, t: 0, eclat: 0, rot: { x: 0, y: 0, z: 0 } };
  function resize() {
    const w = canvas.clientWidth || 300;
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    renderer.setSize(w, w, false);
    uniforms.uEcran.value.set(w * renderer.getPixelRatio(), w * renderer.getPixelRatio());
  }
  resize();
  window.addEventListener('resize', resize);

  let last = performance.now();
  let actif = true;
  function frame(now) {
    if (!actif) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    st.t += dt;
    uniforms.uTemps.value = st.t;
    const parle = st.state === 'parle';
    uniforms.uNiveau.value += ((parle ? Math.min(1, st.level * 1.4) : 0) - uniforms.uNiveau.value) * 0.5;
    st.eclat = Math.max(0, st.eclat - dt * 0.8);
    uniforms.uEclat.value = st.eclat + (st.state === 'ecoute' ? 0.06 + Math.min(0.25, st.mic * 3) : 0);
    const cible = { x: Math.sin(st.t * 0.7) * 0.03, y: Math.sin(st.t * 0.4) * 0.08, z: 0 };
    if (st.state === 'ecoute') { cible.z = 0.1; cible.y *= 0.3; }
    if (st.state === 'reflexion') { cible.x = -0.14; cible.y = Math.sin(st.t * 1.2) * 0.2; }
    if (parle) { cible.x += uniforms.uNiveau.value * 0.05; cible.y *= 0.5; }
    for (const k of ['x', 'y', 'z']) st.rot[k] += (cible[k] - st.rot[k]) * Math.min(1, dt * 3);
    tete.rotation.set(st.rot.x, st.rot.y, st.rot.z);
    tete.position.y = Math.sin(st.t * 1.4) * 0.015;
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  return {
    setState(s) { st.state = s; },
    setLevel(v) { st.level = st.level * 0.4 + v * 0.6; },
    setMic(v) { st.mic = st.mic * 0.5 + v * 0.5; },
    wink() { st.eclat = Math.max(st.eclat, 0.2); },
    sparkle() { st.eclat = 0.6; },
    regler(r) { construire(r); },
    infos() { return { bouche: uniforms.uBouche.value }; },
    detruire() { actif = false; window.removeEventListener('resize', resize); renderer.dispose(); },
  };
}

window.Visage = { create };
window.dispatchEvent(new Event('visage-pret'));
