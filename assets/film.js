/* =====================================================================
   Film d'intro : plusieurs plans de caméra dans la scène 3D, coupes,
   titres de chapitre et carton final. Passable avec Échap ou le bouton.
   Film.play({ trailer, night, onEnd }) — les plans se règlent dans SHOTS.
   ===================================================================== */
(() => {
  "use strict";

  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerp3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  // tremblement léger « caméra à l'épaule »
  const shake = (t, k) => [Math.sin(t * 1.7) * .6 + Math.sin(t * 3.1) * .3, Math.sin(t * 2.3 + 1) * .4 + Math.sin(t * 4.7) * .15, Math.sin(t * 1.3 + 2) * .5].map(v => v * k);

  function shots(info, finalNight) {
    const tw = (info && info.towers && info.towers[0]) || [360, 260, -650, 20];
    const [tx, top, tz, tr] = tw;
    return [
      // 1. le drone arrive de la mer vers la côte, soleil couchant
      { d: 5200, n: [.47, .5], fov: 38, roll: [.05, -.02],
        pos: [[900, 170, 650], [420, 85, 130]], tgt: [[150, 40, -500], [200, 50, -560]], cap: null, kicker: "Un portfolio de Kevin Haroutunian" },
      // 2. au ras du sable, entre les passants et les palmiers
      { d: 4300, n: [.42, .44], fov: 46, shake: .05,
        pos: [[-420, 3.2, -196], [-325, 3.4, -199]], tgt: [[-330, 7, -250], [-235, 8, -252]], cap: "Systèmes" },
      // 3. Ocean Drive : façades art déco, voitures, néons qui s'allument
      { d: 4300, n: [.56, .68], fov: 48, shake: .04,
        pos: [[440, 5, -244], [350, 5.4, -244.5]], tgt: [[250, 13, -284], [160, 15, -286]], cap: "Réseaux" },
      // 4. grue le long de la plus haute tour
      { d: 4600, n: [.8, .9], fov: 42, roll: [0, .04],
        pos: [[tx - 200, 110, tz + 390], [tx - 120, top + 35, tz + 230]], tgt: [[tx, top * .5, tz], [tx + 40, top * .7, tz - 40]], cap: "Sécurité" },
      // 5. survol de la baie de nuit, bateaux et reflets
      { d: 4600, n: [1, 1], fov: 40, roll: [-.06, .03],
        pos: [[950, 28, 280], [520, 14, 10]], tgt: [[300, 55, -500], [180, 50, -620]], cap: null },
      // 6. retour sur la plage : carton final, puis le site prend le relais
      { d: 5200, n: [finalNight > .5 ? 1 : .46, finalNight], fov: 40,
        pos: [[-1050, 70, -60], [-700, 7, -150]], tgt: [[250, 30, -330], [200, 34, -360]], cap: null, logo: true }
    ];
  }

  function build(trailer) {
    trailer.classList.add("film");
    const el = document.createElement("div");
    el.className = "fm";
    el.innerHTML = `
      <div class="fm-bar fm-top"></div><div class="fm-bar fm-bot"></div>
      <p class="fm-kicker"></p>
      <p class="fm-cap"></p>
      <div class="fm-logo"><span class="fm-l1">Kevin</span><span class="fm-l2">Haroutunian</span><span class="fm-l3">Portfolio · BTS SIO · option SISR</span></div>
      <div class="fm-black"></div>`;
    trailer.appendChild(el);
    return {
      root: el, kicker: el.querySelector(".fm-kicker"), cap: el.querySelector(".fm-cap"),
      logo: el.querySelector(".fm-logo"), black: el.querySelector(".fm-black")
    };
  }

  function play({ trailer, night = 1, onEnd }) {
    if (!window.World || World.lite() || !World.info()) return false;
    const ui = build(trailer);
    const list = shots(World.info(), night);
    const total = list.reduce((a, s) => a + s.d, 0);
    const flash = trailer.querySelector(".tr-flash"), bar = trailer.querySelector(".tr-progress i");
    document.documentElement.classList.add("filming");
    trailer.hidden = false;
    document.body.style.overflow = "hidden";
    World.set({ dim: 0, scroll: 0 }); World.snapDim();
    bar.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: total, easing: "linear", fill: "forwards" });

    let idx = -1, t0 = performance.now(), raf = 0, done = false;
    const starts = []; list.reduce((a, s) => (starts.push(a), a + s.d), 0);

    function enter(i) {
      const s = list[i];
      // coupe : une image noire très brève, ou un flash au milieu du film
      ui.black.animate([{ opacity: 1 }, { opacity: 0 }], { duration: i === 0 ? 900 : 260, easing: "ease-out" });
      if (i === 3) flash.animate([{ opacity: .55 }, { opacity: 0 }], { duration: 380, easing: "ease-out" });
      ui.cap.textContent = s.cap || "";
      if (s.cap) ui.cap.animate([
        { opacity: 0, transform: "translateY(10px) scale(1.08)", filter: "blur(10px)", letterSpacing: ".6em" },
        { opacity: 1, transform: "none", filter: "blur(0)", letterSpacing: ".28em", offset: .25 },
        { opacity: 1, transform: "none", filter: "blur(0)", letterSpacing: ".3em", offset: .8 },
        { opacity: 0, transform: "translateY(-6px)", filter: "blur(6px)", letterSpacing: ".34em" }
      ], { duration: s.d - 300, delay: 250, easing: "cubic-bezier(.2,.8,.2,1)", fill: "both" });
      if (s.kicker) {
        ui.kicker.textContent = s.kicker;
        ui.kicker.animate([{ opacity: 0, letterSpacing: ".7em" }, { opacity: .95, letterSpacing: ".34em", offset: .3 }, { opacity: .95, offset: .8 }, { opacity: 0 }],
          { duration: s.d, easing: "ease-out", fill: "both" });
      }
      if (s.logo) {
        ui.logo.style.display = "flex";
        [...ui.logo.children].forEach((c, k) => c.animate(
          [{ opacity: 0, transform: "translateY(24px) scale(1.15)", filter: "blur(14px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }],
          { duration: 1300, delay: 900 + k * 380, easing: "cubic-bezier(.16,1,.3,1)", fill: "both" }));
      }
    }

    function frame(now) {
      if (done) return;
      const el = Math.max(0, now - t0);
      let i = starts.findIndex((s, k) => el >= s && el < s + list[k].d);
      if (i < 0) { finish(false); return; }
      if (i !== idx) { idx = i; enter(i); }
      const s = list[i], k = (el - starts[i]) / s.d, e = ease(k);
      let pos = lerp3(s.pos[0], s.pos[1], e), tgt = lerp3(s.tgt[0], s.tgt[1], e);
      if (s.shake) { const sh = shake(el / 1000, s.shake * 10); pos = pos.map((v, j) => v + sh[j] * .08); tgt = tgt.map((v, j) => v + sh[j] * .5); }
      const roll = s.roll ? lerp(s.roll[0], s.roll[1], e) : 0;
      World.shot({ pos, tgt, fov: s.fov, roll });
      World.setNight(lerp(s.n[0], s.n[1], s.logo ? easeOut(k) : e), false);
      raf = requestAnimationFrame(frame);
    }

    async function finish(fast) {
      if (done) return; done = true;
      cancelAnimationFrame(raf);
      removeEventListener("keydown", onKey);
      await ui.black.animate([{ opacity: 0 }, { opacity: 1 }], { duration: fast ? 300 : 700, easing: "ease-in", fill: "forwards" }).finished;
      World.shot(null);
      World.setNight(night, false);
      document.documentElement.classList.remove("filming");
      await trailer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fast ? 400 : 900, easing: "ease-out", fill: "forwards" }).finished;
      trailer.hidden = true;
      trailer.classList.remove("film");
      ui.root.remove();
      document.body.style.overflow = "";
      onEnd && onEnd();
    }
    const onKey = e => { if (e.key === "Escape") finish(true); };
    addEventListener("keydown", onKey);
    trailer.querySelector(".tr-skip").onclick = () => finish(true);
    raf = requestAnimationFrame(frame);
    return true;
  }

  // pour vérifier un plan sans lancer le film : Film.pose(numéro, avancement 0..1)
  function pose(i, k) {
    const s = shots(World.info(), 1)[i], e = ease(k);
    World.shot({ pos: lerp3(s.pos[0], s.pos[1], e), tgt: lerp3(s.tgt[0], s.tgt[1], e), fov: s.fov, roll: s.roll ? lerp(s.roll[0], s.roll[1], e) : 0 });
    World.setNight(lerp(s.n[0], s.n[1], e), false);
  }

  window.Film = { play, pose };
})();
