/* =====================================================================
   Carte des missions façon GTA : géographie stylisée (tracés approximatifs),
   marqueurs cliquables, itinéraire animé, visite automatique.
   Les étapes se modifient dans le tableau MISSIONS ci-dessous.
   ===================================================================== */
(() => {
  "use strict";

  /* ---------- mes étapes (lat, lon approximatives) ---------- */
  const MISSIONS = [
    {
      id: "base", icon: "home", color: "#ffcb57", lat: 48.9705, lon: 2.3105,
      zone: "Enghien-les-Bains", tag: "Point de départ", status: "base",
      title: "Base : Enghien-les-Bains",
      text: "C'est d'ici que je pars chaque jour vers l'école ou l'entreprise. Avant le BTS SIO, je travaillais dans la finance : j'ai choisi de me reconvertir vers l'informatique et l'administration des systèmes et réseaux.",
      list: ["Reconversion depuis la finance", "BTS SIO option SISR en alternance", "Objectif ensuite : licence puis master MIAGE"]
    },
    {
      id: "ecole", icon: "cap", color: "#ff5c9d", lat: 48.8665, lon: 2.3415,
      zone: "Paris", tag: "Formation", status: "en cours",
      title: "ESTIAM Paris",
      text: "2e année de BTS SIO, option SISR (solutions d'infrastructure, systèmes et réseaux). Les travaux pratiques se font sur le Proxmox de l'école.",
      list: ["Réseaux, systèmes Windows et Linux", "Virtualisation (Proxmox)", "Cybersécurité et veille"]
    },
    {
      id: "alternance", icon: "case", color: "#2ee6d6", lat: 48.8855, lon: 2.2635,
      zone: "Neuilly-sur-Seine", tag: "Alternance", status: "en cours",
      title: "Alternance chez Tenexa",
      text: "Technicien et administrateur en alternance depuis septembre 2025 : je gère le parc et les comptes au quotidien.",
      list: ["Gestion de flotte : téléphones, tablettes, PC", "Active Directory et comptes utilisateurs", "Mise en place de la MFA", "Masterisation et déploiement de postes"],
      link: { href: "#projets", label: "Voir mes projets" }
    },
    {
      id: "mission1", icon: "server", color: "#b48cff", lat: 48.856, lon: 2.3735,
      zone: "Lab ESTIAM · Proxmox", tag: "Épreuve E6 · infrastructure", status: "terminée",
      title: "Mission 1 : AD DS, DNS, DHCP, WDS et GPO",
      text: "Domaine kevin.lan monté de bout en bout sur le Proxmox de l'école : pare-feu pfSense, contrôleur de domaine, déploiement de Windows par le réseau (PXE/WDS), stratégies de groupe et baselines de sécurité Microsoft.",
      list: ["pfSense, VLAN 210", "AD DS, DNS, DHCP", "WDS : déploiement PXE", "GPO et baselines Windows Server 2022"],
      link: { href: "assets/docs/Mission%201.pdf", label: "Lire la documentation (PDF)", ext: true }
    },
    {
      id: "reseau", icon: "net", color: "#8a8fa8", lat: 48.8405, lon: 2.3535,
      zone: "Lab ESTIAM", tag: "Épreuve E6 · réseau", status: "à venir",
      title: "Projet réseau",
      text: "Mon deuxième projet pour l'épreuve E6, côté réseau. Le marqueur se débloquera quand il sera terminé.",
      list: ["En préparation"]
    },
    {
      id: "veille", icon: "radar", color: "#ff8a3d", lat: 48.9615, lon: 2.3405,
      zone: "Veille quotidienne", tag: "Veille technologique", status: "en continu",
      title: "Veille cybersécurité",
      text: "Chaque matin, un script récupère automatiquement les nouveaux bulletins du CERT-FR et de la CISA et les publie sur mon site.",
      list: ["Automatisée avec GitHub Actions", "Sources : CERT-FR et CISA", "Articles lisibles en entier sur le site"],
      link: { href: "#veille", label: "Ouvrir la veille" }
    }
  ];

  /* ---------- projection : nord-ouest de Paris et sud du Val-d'Oise ---------- */
  const W = 1000, H = 780;
  const LON0 = 2.10, LON1 = 2.55, LAT0 = 49.02, LAT1 = 48.79;
  const P = (lat, lon) => [(lon - LON0) / (LON1 - LON0) * W, (lat - LAT0) / (LAT1 - LAT0) * H];

  // courbe lissée (Catmull-Rom → Bézier)
  function smooth(pts, closed = false) {
    const p = pts.map(([la, lo]) => P(la, lo));
    if (closed) p.push(p[0], p[1], p[2]);
    let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
    const n = closed ? p.length - 2 : p.length - 1;
    for (let i = 0; i < n; i++) {
      const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
      const c1 = [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], c2 = [c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6];
      d += `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${c[0].toFixed(1)},${c[1].toFixed(1)}`;
    }
    return d + (closed ? "Z" : "");
  }

  const SEINE = [[48.79, 2.425], [48.812, 2.408], [48.826, 2.392], [48.838, 2.373], [48.848, 2.357], [48.853, 2.347], [48.857, 2.335], [48.862, 2.318], [48.861, 2.302], [48.855, 2.290], [48.847, 2.278], [48.838, 2.266], [48.828, 2.255], [48.824, 2.243], [48.830, 2.232], [48.843, 2.224], [48.858, 2.224], [48.872, 2.232], [48.884, 2.248], [48.895, 2.268], [48.905, 2.288], [48.913, 2.305], [48.920, 2.325], [48.928, 2.338], [48.938, 2.345], [48.947, 2.335], [48.951, 2.318], [48.947, 2.298], [48.940, 2.282], [48.936, 2.262], [48.940, 2.240], [48.946, 2.220], [48.946, 2.198], [48.935, 2.175], [48.918, 2.160], [48.900, 2.148], [48.890, 2.120], [48.895, 2.095]];
  const MARNE = [[48.818, 2.41], [48.815, 2.43], [48.822, 2.455], [48.835, 2.48], [48.842, 2.51], [48.85, 2.56]];
  const CANAL = [[48.886, 2.37], [48.9, 2.369], [48.915, 2.364], [48.93, 2.357], [48.945, 2.348]];
  const PERIPH = [[48.878, 2.283], [48.888, 2.300], [48.894, 2.315], [48.898, 2.340], [48.898, 2.359], [48.894, 2.383], [48.880, 2.398], [48.864, 2.409], [48.847, 2.413], [48.831, 2.397], [48.822, 2.372], [48.820, 2.346], [48.823, 2.325], [48.828, 2.300], [48.836, 2.278], [48.848, 2.258], [48.862, 2.266], [48.871, 2.274]];
  const ROADS = {
    hw: [
      [[48.898, 2.359], [48.915, 2.362], [48.930, 2.360], [48.948, 2.372], [48.972, 2.400], [49.000, 2.430], [49.030, 2.460]],
      [[48.895, 2.20], [48.905, 2.235], [48.918, 2.27], [48.925, 2.30], [48.930, 2.335], [48.928, 2.37], [48.915, 2.41], [48.900, 2.44], [48.880, 2.47], [48.862, 2.49], [48.835, 2.50], [48.80, 2.49]],
      [[48.925, 2.29], [48.940, 2.27], [48.955, 2.255], [48.975, 2.235], [49.000, 2.212], [49.030, 2.19]],
      [[48.848, 2.258], [48.845, 2.24], [48.843, 2.22], [48.838, 2.19], [48.840, 2.15], [48.850, 2.10]],
      [[48.836, 2.390], [48.828, 2.42], [48.822, 2.45], [48.820, 2.49], [48.815, 2.56]],
      [[48.823, 2.325], [48.805, 2.33], [48.790, 2.34], [48.770, 2.355]],
      [[48.878, 2.283], [48.887, 2.255], [48.893, 2.225], [48.900, 2.17], [48.905, 2.10]]
    ],
    local: [
      [[48.938, 2.345], [48.950, 2.327], [48.962, 2.316], [48.971, 2.312], [48.985, 2.302], [49.010, 2.29], [49.030, 2.28]],
      [[48.971, 2.312], [48.968, 2.335], [48.962, 2.36], [48.955, 2.39]],
      [[48.960, 2.25], [48.966, 2.28], [48.971, 2.312]],
      [[48.884, 2.248], [48.892, 2.21], [48.91, 2.18]],
      [[48.864, 2.409], [48.87, 2.44], [48.875, 2.48], [48.88, 2.53]],
      [[48.820, 2.346], [48.80, 2.35], [48.78, 2.36]],
      [[48.894, 2.315], [48.91, 2.312], [48.925, 2.30]]
    ],
    rail: [[48.881, 2.355], [48.900, 2.357], [48.920, 2.352], [48.935, 2.344], [48.948, 2.330], [48.958, 2.318], [48.968, 2.306], [48.985, 2.298], [49.030, 2.278]]
  };
  const PARKS = [
    [[48.878, 2.255], [48.873, 2.275], [48.860, 2.278], [48.845, 2.262], [48.848, 2.245], [48.862, 2.238], [48.875, 2.243]],
    [[48.840, 2.415], [48.838, 2.448], [48.830, 2.470], [48.820, 2.460], [48.822, 2.430], [48.830, 2.415]],
    [[49.040, 2.290], [49.010, 2.305], [49.004, 2.335], [49.012, 2.370], [49.040, 2.385]],
    [[48.846, 2.203], [48.840, 2.222], [48.826, 2.218], [48.828, 2.198]],
    [[48.942, 2.408], [48.937, 2.432], [48.925, 2.428], [48.928, 2.405]],
    [[48.932, 2.120], [48.918, 2.148], [48.900, 2.138], [48.910, 2.105]]
  ];
  const LABELS = [
    ["PARIS", 48.8355, 2.292, "big"], ["SAINT-DENIS", 48.937, 2.372, ""], ["ENGHIEN-LES-BAINS", 48.9865, 2.322, ""],
    ["NEUILLY-SUR-SEINE", 48.877, 2.255, "sm"], ["LA DÉFENSE", 48.899, 2.225, "sm"], ["ARGENTEUIL", 48.957, 2.235, ""],
    ["BOULOGNE", 48.832, 2.243, "sm"], ["MONTREUIL", 48.858, 2.455, "sm"], ["BOIS DE BOULOGNE", 48.861, 2.258, "park"],
    ["FORÊT DE MONTMORENCY", 49.016, 2.34, "park"], ["Seine", 48.907, 2.282, "river"], ["Lac", 48.966, 2.300, "river"]
  ];

  const ICONS = {
    home: '<path d="M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z"/>',
    cap: '<path d="M2 9.5 12 5l10 4.5-10 4.5zM6 12v4c0 1.5 3 3 6 3s6-1.5 6-3v-4l-6 2.7z"/>',
    case: '<path d="M9 5h6a1 1 0 0 1 1 1v2h4a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1h4V6a1 1 0 0 1 1-1zm1 3h4V7h-4z"/>',
    server: '<path d="M4 4h16v6H4zm0 8h16v6H4zm3-6.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zm0 8a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z"/>',
    net: '<path d="M10 3h4v4h-1v3h6v4h1v4h-4v-4h1v-2h-10v2h1v4H4v-4h1v-4h6V7h-1z"/>',
    radar: '<path d="M12 3a9 9 0 1 0 9 9h-2a7 7 0 1 1-7-7zm0 4a5 5 0 1 0 5 5h-2a3 3 0 1 1-3-3zm0 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM13 3.1V11h7.9A9 9 0 0 0 13 3.1z"/>'
  };

  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function draw(svg) {
    const parks = PARKS.map(p => `<path class="m-park" d="${smooth(p, true)}"/>`).join("");
    const [lx, ly] = P(48.9725, 2.3065);
    const rx = .0062 / (LON1 - LON0) * W, ry = .0026 / (LAT0 - LAT1) * H;
    const hw = ROADS.hw.map(r => `<path class="m-hw" d="${smooth(r)}"/>`).join("");
    const local = ROADS.local.map(r => `<path class="m-rd" d="${smooth(r)}"/>`).join("");
    const labels = LABELS.map(([t, la, lo, k]) => { const [x, y] = P(la, lo); return `<text class="m-lbl ${k}" x="${x.toFixed(0)}" y="${y.toFixed(0)}">${t}</text>`; }).join("");
    const [px, py] = P(48.859, 2.343);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("preserveAspectRatio", "xMidYMid slice");
    svg.innerHTML = `
      <defs>
        <pattern id="m-grid" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
          <path d="M0 0H14M0 0V14" class="m-gridline"/>
        </pattern>
        <pattern id="m-grid2" width="7" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-14)">
          <path d="M0 0H7M0 0V9" class="m-gridline dense"/>
        </pattern>
        <radialGradient id="m-city" cx="${(px / W * 100).toFixed(1)}%" cy="${(py / H * 100).toFixed(1)}%" r="26%">
          <stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
        </radialGradient>
        <mask id="m-cmask"><rect width="${W}" height="${H}" fill="url(#m-city)"/></mask>
        <filter id="m-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.5"/></filter>
        <linearGradient id="m-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffcb57"/><stop offset=".5" stop-color="#ff5c9d"/><stop offset="1" stop-color="#b48cff"/></linearGradient>
      </defs>
      <g class="m-world" id="m-world">
        <rect class="m-land" x="-400" y="-400" width="${W + 800}" height="${H + 800}"/>
        <rect x="-400" y="-400" width="${W + 800}" height="${H + 800}" fill="url(#m-grid)"/>
        <rect x="0" y="0" width="${W}" height="${H}" fill="url(#m-grid2)" mask="url(#m-cmask)"/>
        ${parks}
        <g class="m-water">
          <path class="m-river glow" d="${smooth(SEINE)}" filter="url(#m-glow)"/>
          <path class="m-river" d="${smooth(SEINE)}"/>
          <path class="m-river thin" d="${smooth(MARNE)}"/>
          <path class="m-canal" d="${smooth(CANAL)}"/>
          <ellipse class="m-lake" cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}"/>
        </g>
        ${local}
        <path class="m-rail" d="${smooth(ROADS.rail)}"/>
        <path class="m-hw glow" d="${ROADS.hw.map(r => smooth(r)).join("")}" filter="url(#m-glow)"/>
        ${hw}
        <path class="m-periph glow" d="${smooth(PERIPH, true)}" filter="url(#m-glow)"/>
        <path class="m-periph" d="${smooth(PERIPH, true)}"/>
        ${labels}
        <path class="m-route glow" id="m-route-glow" filter="url(#m-glow)"/>
        <path class="m-route" id="m-route"/>
      </g>`;
  }

  function init() {
    const root = $("#gmap"), svg = $("#gmap-svg"), blipsEl = $("#gmap-blips"), card = $("#gmap-card");
    if (!root || !svg) return;
    draw(svg);
    const world = $("#m-world"), route = $("#m-route"), routeGlow = $("#m-route-glow");
    const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;

    // marqueurs (boutons HTML positionnés au-dessus de la carte, accessibles au clavier)
    MISSIONS.forEach((m, i) => {
      const [x, y] = P(m.lat, m.lon);
      m.x = x; m.y = y;
      const b = document.createElement("button");
      b.type = "button"; b.className = "blip" + (m.status === "à venir" ? " locked" : "");
      b.style.setProperty("--c", m.color);
      b.dataset.id = m.id;
      b.setAttribute("aria-label", `${m.title} (${m.tag})`);
      b.innerHTML = `<span class="blip-ring"></span><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[m.icon]}</svg><span class="blip-tip">${esc(m.zone)}</span>`;
      blipsEl.appendChild(b);
      m.el = b;
    });
    const legend = $("#gmap-legend");
    legend.innerHTML = MISSIONS.map(m => `<li><button type="button" data-id="${m.id}" style="--c:${m.color}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[m.icon]}</svg>${esc(m.tag)}</button></li>`).join("");

    // la carte remplit son cadre (comme preserveAspectRatio "slice") : on recalcule la position des marqueurs
    let view = { s: 1, ox: 0, oy: 0 };
    let zoom = { k: 1, cx: W / 2, cy: H / 2 };
    function layout() {
      // tailles de mise en page (insensibles aux animations d'apparition en transform)
      const r = { width: svg.clientWidth || svg.parentNode.clientWidth, height: svg.clientHeight || svg.parentNode.clientHeight };
      const s = Math.max(r.width / W, r.height / H);
      view = { s, ox: (r.width - W * s) / 2, oy: (r.height - H * s) / 2 };
      place();
    }
    function place() {
      const { s, ox, oy } = view;
      MISSIONS.forEach(m => {
        const x = ox + ((m.x - zoom.cx) * zoom.k + W / 2) * s, y = oy + ((m.y - zoom.cy) * zoom.k + H / 2) * s;
        m.el.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
      });
    }
    // zoom doux vers la mission choisie (lissage exponentiel, sans rebond)
    let target = { k: 1, cx: W / 2, cy: H / 2 }, raf = 0, last = 0;
    function animate(now) {
      const dt = Math.min(now - (last || now - 16), 64); last = now;
      const f = RM ? 1 : 1 - Math.exp(-dt / 380);
      zoom.k += (target.k - zoom.k) * f; zoom.cx += (target.cx - zoom.cx) * f; zoom.cy += (target.cy - zoom.cy) * f;
      world.setAttribute("transform", `translate(${W / 2} ${H / 2}) scale(${zoom.k.toFixed(4)}) translate(${(-zoom.cx).toFixed(2)} ${(-zoom.cy).toFixed(2)})`);
      place();
      const done = Math.abs(target.k - zoom.k) < .001 && Math.abs(target.cx - zoom.cx) < .1 && Math.abs(target.cy - zoom.cy) < .1;
      raf = done ? (last = 0) : requestAnimationFrame(animate);
    }
    const go = () => { if (!raf) raf = requestAnimationFrame(animate); };

    let current = null;
    function select(id, fromUser) {
      const m = MISSIONS.find(x => x.id === id);
      if (!m) return;
      current = m;
      MISSIONS.forEach(x => x.el.classList.toggle("on", x === m));
      legend.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.id === id));
      // itinéraire depuis la base, en arc
      const base = MISSIONS[0];
      if (m !== base) {
        const mx = (base.x + m.x) / 2, my = (base.y + m.y) / 2, dx = m.x - base.x, dy = m.y - base.y;
        const d = `M${base.x.toFixed(1)},${base.y.toFixed(1)} Q${(mx - dy * .28).toFixed(1)},${(my + dx * .28).toFixed(1)} ${m.x.toFixed(1)},${m.y.toFixed(1)}`;
        route.setAttribute("d", d); routeGlow.setAttribute("d", d);
        root.classList.add("has-route");
        const len = route.getTotalLength();
        [route, routeGlow].forEach(p => {
          p.style.strokeDasharray = `${len}`;
          p.style.strokeDashoffset = `${len}`;
          if (!RM) p.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 1100, easing: "cubic-bezier(.22,1,.36,1)", fill: "forwards" });
          else p.style.strokeDashoffset = "0";
        });
        // cadrage : les deux points tiennent dans la partie visible de la carte
        const vw = svg.parentNode.clientWidth / view.s, vh = svg.parentNode.clientHeight / view.s;
        const k = Math.min(1.6, .62 * vw / Math.max(Math.abs(dx), 1), .6 * vh / Math.max(Math.abs(dy), 1));
        target = { k: Math.max(.8, k), cx: mx, cy: my };
      } else {
        root.classList.remove("has-route");
        target = { k: 1.45, cx: m.x, cy: m.y };
      }
      go();
      $("#gmap .hud-zone").textContent = m.zone;
      card.style.setProperty("--c", m.color);
      card.innerHTML = `
        <p class="gc-tag"><span class="gc-dot"></span>${esc(m.tag)}</p>
        <h3 class="gc-title">${esc(m.title)}</h3>
        <p class="gc-status s-${m.status.replace(/\s/g, "-").normalize("NFD").replace(/[̀-ͯ]/g, "")}">${esc(m.status)}</p>
        <p class="gc-text">${esc(m.text)}</p>
        <ul class="gc-list">${m.list.map(l => `<li>${esc(l)}</li>`).join("")}</ul>
        ${m.link ? `<a class="btn gc-btn" href="${m.link.href}"${m.link.ext ? ' target="_blank" rel="noopener"' : ""}>${esc(m.link.label)} <span aria-hidden="true">→</span></a>` : ""}`;
      if (!RM && fromUser !== "init") card.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 450, easing: "cubic-bezier(.22,1,.36,1)" });
      if (fromUser === true) stopTour();
    }

    // visite automatique tant que personne n'a interagi
    let tour = 0, tourIdx = 0, visible = false, stopped = false;
    const ORDER = ["base", "ecole", "alternance", "mission1", "veille", "reseau"];
    function startTour() {
      if (tour || RM || stopped) return;
      tour = setInterval(() => { if (!visible) return; tourIdx = (tourIdx + 1) % ORDER.length; select(ORDER[tourIdx], false); }, 5200);
    }
    function stopTour() { stopped = true; clearInterval(tour); tour = 0; }
    new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) startTour(); }, { threshold: .35 }).observe(root);

    const pick = e => { const b = e.target.closest("button[data-id]"); if (b) select(b.dataset.id, true); };
    blipsEl.addEventListener("click", pick);
    legend.addEventListener("click", pick);
    blipsEl.addEventListener("focusin", pick);
    root.addEventListener("pointerdown", stopTour, { once: true });

    // horloge façon HUD
    const clock = $("#gmap-time");
    const tick = () => { const d = new Date(); clock.textContent = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); };
    tick(); setInterval(tick, 15000);

    addEventListener("resize", layout);
    new ResizeObserver(layout).observe(svg);
    layout();
    select("base", "init");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
