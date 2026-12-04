// Gaston 2.2 : un orbe de lumière bleue, avec deux yeux, qui réagit à ta voix et à la sienne.
// Même interface que l'ancien avatar : setState, setLevel, setMic, wink, sparkle.
'use strict';

(function () {
  function create(canvas) {
    const g = canvas.getContext('2d');
    const st = {
      state: 'repos', level: 0, mic: 0, t: 0, blinkAt: 2 + Math.random() * 3, blink: 0, wink: 0, sparkle: 0,
      look: { x: 0, y: 0 }, lookTarget: { x: 0, y: 0 }, nextLook: 1, energie: 0, particules: [],
    };
    let W = 300, dpr = 1;
    const reduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function resize() {
      dpr = window.devicePixelRatio || 1;
      W = canvas.clientWidth || 300;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(W * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // Anneau ondulé : rayon de base + vagues qui tournent.
    function anneau(cx, cy, r, amp, phase, alpha, largeur) {
      g.beginPath();
      const n = 160;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const d = r + amp * (Math.sin(a * 3 + phase) * 0.55 + Math.sin(a * 5 - phase * 1.3) * 0.3 + Math.sin(a * 8 + phase * 0.7) * 0.15);
        const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.closePath();
      g.strokeStyle = `rgba(214, 232, 255, ${alpha})`;
      g.lineWidth = largeur;
      g.stroke();
    }

    function oeil(x, y, w, h, ferme, clin) {
      g.fillStyle = '#f3f7ff';
      if (clin) { // ^ rieur
        g.beginPath(); g.lineWidth = w * 0.42; g.lineCap = 'round'; g.strokeStyle = '#f3f7ff';
        g.moveTo(x - w * 0.9, y + h * 0.1); g.lineTo(x, y - h * 0.25); g.lineTo(x + w * 0.9, y + h * 0.1); g.stroke();
        return;
      }
      const hh = ferme ? Math.max(2, h * 0.12) : h;
      const r = Math.min(w, hh) / 2;
      g.beginPath();
      g.roundRect ? g.roundRect(x - w / 2, y - hh / 2, w, hh, r) : g.rect(x - w / 2, y - hh / 2, w, hh);
      g.fill();
    }

    function draw() {
      const cx = W / 2, cy = W / 2;
      const R = W * 0.3;
      g.clearRect(0, 0, W, W);
      const parle = st.state === 'parle', ecoute = st.state === 'ecoute', pense = st.state === 'reflexion';
      const cible = parle ? st.level : ecoute ? Math.min(1, st.mic * 9) : 0;
      st.energie += (cible - st.energie) * 0.25;
      const souffle = Math.sin(st.t * 1.4) * 0.5 + 0.5;

      // Halo extérieur.
      const halo = g.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 1.9);
      const fort = 0.22 + st.energie * 0.35 + (ecoute ? 0.12 : 0) + souffle * 0.05;
      halo.addColorStop(0, `rgba(61, 139, 255, ${fort})`);
      halo.addColorStop(1, 'rgba(61, 139, 255, 0)');
      g.fillStyle = halo; g.fillRect(0, 0, W, W);

      // La sphère : verre sombre éclairé par le bas.
      const corps = g.createRadialGradient(cx - R * 0.25, cy - R * 0.35, R * 0.1, cx, cy, R * 1.05);
      corps.addColorStop(0, '#16233b');
      corps.addColorStop(0.65, '#070b14');
      corps.addColorStop(1, '#03050a');
      g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = corps; g.fill();

      // Anneaux de lumière.
      g.save();
      g.shadowColor = 'rgba(61, 139, 255, .9)'; g.shadowBlur = 18 + st.energie * 22;
      const vitesse = parle ? 3.2 : ecoute ? 2.2 : pense ? 1.6 : 0.6;
      const amp = R * (0.02 + st.energie * 0.16 + (ecoute ? 0.03 : 0));
      anneau(cx, cy, R, amp, st.t * vitesse, 0.95, 2);
      anneau(cx, cy, R * 1.08, amp * 0.7, -st.t * vitesse * 0.8 + 1, 0.35, 1.2);
      anneau(cx, cy, R * 1.17, amp * 0.5, st.t * vitesse * 0.6 + 2, 0.15, 1);
      // Il réfléchit : un arc qui tourne.
      if (pense) {
        g.beginPath(); g.lineWidth = 3; g.lineCap = 'round'; g.strokeStyle = 'rgba(140, 192, 255, .95)';
        const a = st.t * 4;
        g.arc(cx, cy, R * 1.28, a, a + 1.1); g.stroke();
      }
      g.restore();

      // Les yeux.
      const ew = R * 0.13, eh = R * 0.3, ecart = R * 0.26;
      const lx = st.look.x * R * 0.1, ly = st.look.y * R * 0.1 - R * 0.04;
      const plisse = parle ? 0.85 - st.energie * 0.2 : 1;
      g.save(); g.shadowColor = 'rgba(140, 192, 255, .9)'; g.shadowBlur = 14;
      oeil(cx - ecart + lx, cy + ly, ew, eh * plisse, st.blink > 0, false);
      oeil(cx + ecart + lx, cy + ly, ew, eh * plisse, st.blink > 0, st.wink > 0);
      g.restore();

      // Étincelles quand son caractère évolue.
      if (st.sparkle > 0 && Math.random() < 0.5) {
        const a = Math.random() * Math.PI * 2;
        st.particules.push({ x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, vx: Math.cos(a) * 1.4, vy: Math.sin(a) * 1.4, vie: 1 });
      }
      st.particules = st.particules.filter((p) => (p.vie -= 0.02) > 0);
      for (const p of st.particules) {
        p.x += p.vx; p.y += p.vy;
        g.fillStyle = `rgba(200, 225, 255, ${p.vie})`;
        g.beginPath(); g.arc(p.x, p.y, 1.6, 0, Math.PI * 2); g.fill();
      }
    }

    let last = performance.now();
    function frame(now) {
      if (canvas.hidden) { last = now; requestAnimationFrame(frame); return; } // le visage 3D a pris sa place
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      st.t += reduit ? dt * 0.3 : dt;
      st.blinkAt -= dt;
      if (st.blinkAt <= 0) { st.blink = 0.12; st.blinkAt = 2.5 + Math.random() * 4; }
      if (st.blink > 0) st.blink -= dt;
      if (st.wink > 0) st.wink -= dt;
      if (st.sparkle > 0) st.sparkle -= dt;
      st.nextLook -= dt;
      if (st.state === 'reflexion') st.lookTarget = { x: Math.sin(st.t * 2) * 0.8, y: -0.8 };
      else if (st.state === 'ecoute' || st.state === 'parle') st.lookTarget = { x: 0, y: 0 };
      else if (st.nextLook <= 0) {
        st.lookTarget = Math.random() < 0.5 ? { x: 0, y: 0 } : { x: Math.random() < 0.5 ? -1 : 1, y: Math.random() * 0.6 - 0.3 };
        st.nextLook = 1.5 + Math.random() * 3;
      }
      st.look.x += (st.lookTarget.x - st.look.x) * Math.min(1, dt * 7);
      st.look.y += (st.lookTarget.y - st.look.y) * Math.min(1, dt * 7);
      if (st.state !== 'ecoute') st.mic *= 0.9;
      draw();
      requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener('resize', resize);
    requestAnimationFrame(frame);

    return {
      setState(s) { st.state = s; },
      setLevel(v) { st.level = st.level * 0.4 + v * 0.6; },
      setMic(v) { st.mic = st.mic * 0.5 + v * 0.5; },
      wink() { st.wink = 0.9; },
      sparkle(sec = 3) { st.sparkle = sec; },
    };
  }

  window.Gaston = { create };
})();
