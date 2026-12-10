/* =====================================================================
   VICE — scène 3D temps réel en WebGL2, sans aucune bibliothèque
   Plage de sable avec écume, océan et reflets, sillages de bateaux,
   front de mer art déco, tours de Miami (rondes, à balcons, en verre),
   palmiers, parasols, cabanes de maîtres-nageurs, passants animés,
   voitures, bateaux, mouettes, ombres du soleil, néons, halos, rayons
   de soleil et reflets sur l'objectif.
   API : World.init(canvas) · World.setNight(0..1, animé?) ·
         World.set({scroll, dim, dimColor, cam}) · World.shot({pos, tgt, fov, roll} | null) · World.info()
   Si WebGL2 n'est pas disponible, la version légère (world-lite.js) prend le relais.
   ===================================================================== */
(() => {
  "use strict";

  /* ---------------------------------------------------------------
     GLSL commun : bruit, plage, ciel, ombres, brouillard
     --------------------------------------------------------------- */
  const SAND = `
const float SHORE = -250.;
// hauteur du sable : quai à 0,6 m, pente douce vers l'eau, petite dune, rivage ondulé
float sandY(vec2 p){
  float d = p.y - SHORE;
  float w = (6. * sin(p.x * .0045) + 3.5 * sin(p.x * .013 + 1.3)) * smoothstep(0., 25., d);
  float dd = d + w;
  float k = (d - 10.) / 7.;
  return .6 - dd * .0075 - max(dd - 80., 0.) * .04 + .25 * exp(-k * k);
}`;

  const COMMON = `
precision highp float;
precision highp sampler2DShadow;
uniform float uTime, uNight, uDay, uDusk, uSunVis, uEnc, uShadowOn, uShTexel;
uniform vec3 uSunDir, uSunCol, uZen, uMid, uHor, uMoonDir, uCamPos, uFog;
uniform sampler2DShadow uShadow;
${SAND}
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hash1(float n){ return fract(sin(n) * 43758.5453123); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0., a = .5;
  for (int i = 0; i < 5; i++){ v += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= .5; }
  return v;
}
float shadowAt(vec4 sh){
  if (uShadowOn < .5) return 1.;
  vec3 s = sh.xyz / sh.w * .5 + .5;
  if (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1. || s.z > 1.) return 1.;
  float px = uShTexel, t = 0.;
  t += texture(uShadow, vec3(s.xy + vec2(-px, -px), s.z));
  t += texture(uShadow, vec3(s.xy + vec2( px, -px), s.z));
  t += texture(uShadow, vec3(s.xy + vec2(-px,  px), s.z));
  t += texture(uShadow, vec3(s.xy + vec2( px,  px), s.z));
  return t * .25;
}

vec3 skyColor(vec3 d, bool full){
  float e = d.y, eh = max(e, 0.);
  vec3 c = mix(uHor, uMid, smoothstep(0., .11, eh));
  c = mix(c, uZen, smoothstep(.03, .36, eh));
  float sd = max(dot(d, uSunDir), 0.);
  float glow = (1. - uNight * .75) * smoothstep(-.25, .05, uSunDir.y);
  c += uSunCol * (pow(sd, 5.) * .10 + pow(sd, 40.) * .22 + pow(sd, 500.) * .6) * glow;
  c += uHor * exp(-eh * 18.) * .22;
  if (e < 0.) c = mix(c, uFog, smoothstep(0., -.08, e));
  if (full && e > 0.){
    vec2 cp = d.xz / (e + .055) * .5 + vec2(uTime * .005, -uTime * .0018);
    vec2 w = vec2(fbm(cp * 1.2 + 3.1), fbm(cp * 1.2 + 7.7));
    float cl = fbm(cp * 1.6 + w * 1.3);
    float sh = fbm(cp * 1.6 + w * 1.3 + uSunDir.xz * .09);
    float dens = smoothstep(.50, .74, cl) * smoothstep(.0, .07, e) * (1. - .55 * smoothstep(.45, .95, e));
    float lit = clamp(.5 + (cl - sh) * 6., 0., 1.);
    vec3 base = mix(uMid * .6, uHor * .8, .4);
    vec3 cc = mix(base * .75, uSunCol * .8 + uHor * .3, (lit * .85 + .15) * uSunVis);
    cc = mix(cc, uMid * .9 + uFog * .45 * exp(-e * 5.), uNight * .85);
    cc += uSunCol * pow(sd, 10.) * .9 * uSunVis;
    c = mix(c, cc, dens * .92);
    vec2 sp = vec2(atan(d.x, -d.z), asin(e)) * 260.;
    float s = hash(floor(sp));
    float star = smoothstep(.35, .0, length(fract(sp) - .5)) * step(.9975, s);
    c += star * (.5 + .5 * sin(uTime * 2.1 + s * 80.)) * smoothstep(.04, .3, e) * smoothstep(.6, 1., uNight) * (1. - dens) * 1.6;
    float md = dot(d, uMoonDir);
    float mo = smoothstep(.99955, .99972, md);
    vec3 mcol = vec3(1., .96, .88) * (.75 + .25 * fbm(d.xy * 900.));
    c = mix(c, mcol * 1.6, mo * smoothstep(.6, 1., uNight));
    c += vec3(.55, .6, .85) * (pow(max(md, 0.), 400.) * .18 + pow(max(md, 0.), 40.) * .03) * smoothstep(.6, 1., uNight);
  }
  return c;
}

vec3 fogged(vec3 col, vec3 P){
  vec3 dv = P - uCamPos; float dist = length(dv); vec3 v = dv / dist;
  float f = 1. - exp(-dist * mix(mix(.00013, .00026, smoothstep(0., .5, uNight)), .00032, smoothstep(.5, 1., uNight)));
  f *= mix(.7, 1., exp(-max(P.y, 0.) * .006));
  vec3 fc = uFog + uSunCol * pow(max(dot(v, uSunDir), 0.), 14.) * .25 * uSunVis;
  return mix(col, fc, f);
}
`;

  /* ---------- ciel plein écran ---------- */
  const SKY_VS = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vNdc;
void main(){ vNdc = aPos; gl_Position = vec4(aPos, .99999, 1.); }`;
  const SKY_FS = `#version 300 es
${COMMON}
uniform mat4 uInvVP;
in vec2 vNdc; out vec4 o;
void main(){
  vec4 a = uInvVP * vec4(vNdc, 1., 1.);
  vec3 d = normalize(a.xyz / a.w - uCamPos);
  vec3 c = skyColor(d, true);
  float sd = dot(d, uSunDir);
  c = mix(c, uSunCol * 9. + vec3(1., .85, .6) * 2., smoothstep(.99975, .99986, sd) * uSunVis);
  o = vec4(c * uEnc, 1.);
}`;

  /* ---------- bâtiments (instanciés : pavés et tours rondes) ---------- */
  const BLD_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec4 aA;   // x, z, largeur, profondeur
layout(location=3) in vec4 aB;   // base, hauteur, graine, type
uniform mat4 uVP, uLightVP;
out vec3 vP; out vec3 vN; out vec3 vL; out vec4 vSh;
flat out vec4 vA; flat out vec4 vB;
void main(){
  vec3 p = vec3(aA.x + aPos.x * aA.z, aB.x + aPos.y * aB.y, aA.y + aPos.z * aA.w);
  vP = p; vN = aNor; vL = aPos; vA = aA; vB = aB;
  vSh = uLightVP * vec4(p + aNor * .5, 1.);
  gl_Position = uVP * vec4(p, 1.);
}`;
  // types : 0 verre · 1 art déco pastel · 2 béton · 3 sol/quai · 4 antenne · 5 flèche art déco à néon · 6 tour à balcons · 7 muret blanc
  const BLD_FS = `#version 300 es
${COMMON}
uniform float uClip, uCyl;
in vec3 vP; in vec3 vN; in vec3 vL; in vec4 vSh;
flat in vec4 vA; flat in vec4 vB;
out vec4 o;

vec3 pastel(float s){
  float k = floor(s * 7.);
  vec3 c = k < 1. ? vec3(.97,.70,.76) : k < 2. ? vec3(.62,.89,.83) : k < 3. ? vec3(.99,.90,.70)
         : k < 4. ? vec3(.74,.82,.96) : k < 5. ? vec3(.98,.98,.96) : k < 6. ? vec3(.99,.77,.58) : vec3(.84,.74,.95);
  return pow(c, vec3(2.2));
}
void main(){
  if (uClip > .5 && vP.y < 0.) discard;
  vec3 N = normalize(vN), P = vP;
  float base = vB.x, H = vB.y, seed = vB.z, type = vB.w;
  vec3 V = normalize(uCamPos - P);
  bool side = abs(N.y) < .5;
  float u = uCyl > .5 ? atan(vL.z, vL.x) * vA.z * .5 : (abs(N.x) > .5 ? P.z : P.x);
  float h = P.y - base;
  float top = base + H - P.y;

  vec3 alb; float glass = 0.;
  if (type < .5){ alb = mix(vec3(.008,.025,.05), vec3(.02,.06,.07), hash1(seed)); glass = 1.; }
  else if (type < 1.5 || (type > 4.5 && type < 5.5)) alb = pastel(hash1(seed * 1.7));
  else if (type < 2.5) alb = pow(mix(vec3(.46,.47,.50), vec3(.80,.76,.69), hash1(seed * 3.1)), vec3(2.2));
  else if (type < 3.5) alb = vec3(.035, .034, .038);
  else if (type < 4.5) alb = vec3(.06);
  else if (type < 6.5){ alb = vec3(.012,.04,.055); glass = 1.; }
  else alb = vec3(.8);

  // fenêtres : grille en coordonnées monde, adoucie avec la distance (pas de moiré)
  vec2 cs = glass > .5 ? vec2(1.5, 3.4) : type < 1.5 ? vec2(1.9, 3.3) : vec2(1.7, 3.2);
  vec2 g = vec2(u, h) / cs + vec2(hash1(seed) * 7., 0.);
  vec2 cell = floor(g), f = fract(g), aa = fwidth(g) * 1.5;
  float win;
  if (glass > .5) win = smoothstep(.05, .05 + aa.x, f.x) * smoothstep(.95, .95 - aa.x, f.x) * smoothstep(.10, .10 + aa.y, f.y) * smoothstep(.93, .93 - aa.y, f.y);
  else win = smoothstep(.16, .16 + aa.x, f.x) * smoothstep(.84, .84 - aa.x, f.x) * smoothstep(.24, .24 + aa.y, f.y) * smoothstep(.84, .84 - aa.y, f.y);
  float lod = smoothstep(.25, .85, max(aa.x, aa.y));
  float lodY = smoothstep(.35, .9, aa.y);
  win = mix(win, glass > .5 ? .78 : .42, lod);
  if (!side || (type > 2.5 && type < 4.5) || type > 6.5 || (type > 4.5 && type < 5.5) || h < 3.) win = 0.;

  float sh = shadowAt(vSh);
  float ndl = max(dot(N, uSunDir), 0.) * sh * uSunVis;
  vec3 amb = mix(uHor, uZen, N.y * .5 + .5) * .17 + uFog * .06;
  float ao = mix(.35, 1., smoothstep(0., 28., P.y)) * mix(.75, 1., smoothstep(0., 5., h));
  vec3 wall = alb * (uSunCol * ndl * 1.7 + amb) * ao;

  vec3 R = reflect(-V, N);
  float fr = .04 + .96 * pow(1. - max(dot(N, V), 0.), 5.);
  vec3 env = skyColor(normalize(vec3(R.x, max(R.y, .02), R.z)), false);
  vec3 spec = uSunCol * pow(max(dot(R, uSunDir), 0.), 220.) * 14. * sh * uSunVis;
  vec3 tint = type > 5.5 ? vec3(.38, .70, .78) : vec3(.42, .62, .85);
  vec3 glassCol = alb * amb * 1.2 + env * mix(.16, .8, fr) * mix(tint, vec3(1.), uNight) + spec;
  // détail de près : reflets variables par vitre, rideaux, meneau, salissures de façade
  float det = 1. - lod;
  float hv = hash(cell * 3.1 + seed);
  glassCol *= mix(1., .55 + .9 * hv, det);
  vec3 curtain = pow(vec3(.86, .80, .70), vec3(2.2)) * (amb * 1.6 + uSunCol * .05);
  float curt = step(.72, hv) * step(f.y, .45 + .4 * hash(cell + 7.)) * det * (1. - glass);
  glassCol = mix(glassCol, curtain, curt * .8);
  float mull = smoothstep(.06 + aa.x, .0, abs(f.x - .5)) * det * (1. - glass);
  if (glass < .5) wall *= .86 + .26 * noise(vec2(u * .08, P.y * .05) + seed);
  else if (side) glassCol *= .88 + .24 * step(.5, fract(cell.y * .25 + hash1(seed) * 4.));
  vec3 col = mix(wall, glassCol, glass > .5 ? mix(.55, 1., win) : win * .8 * (1. - mull * .8));

  if (type > 5.5 && type < 6.5 && side){
    // tour à balcons façon Miami : dalles blanches à chaque étage, ombre portée dessous
    float fl = fract(h / 3.2), ab = fwidth(h / 3.2) * 1.5;
    float slab = smoothstep(.0, ab, fl) * (1. - smoothstep(.24, .24 + ab, fl));
    float rail = (1. - smoothstep(.24, .24 + ab, fl)) * smoothstep(.20, .20 + ab, fl);
    vec3 white = pow(vec3(.92, .91, .88), vec3(2.2)) * (uSunCol * ndl * 1.7 + amb) * ao;
    col *= mix(.55, 1., smoothstep(.24, .5, fl));
    float far = smoothstep(.3, .9, ab);
    col = mix(col, white, mix(slab, .3, far));
    col = mix(col, white * .7, rail * .4 * (1. - far));
  }
  if (type > .5 && type < 1.5 && side){
    float band = smoothstep(.35, .15, abs(fract(h / 6.8) - .5) * 2. - .82);
    col = mix(col, col * 1.18, band * (1. - win));
    // auvent coloré au rez-de-chaussée
    float aw = smoothstep(.1, .0, abs(h - 3.4) - .35);
    col = mix(col, pastel(hash1(seed * 5.7)) * (uSunCol * ndl * 2. + amb) * 1.1, aw * .8);
  }

  float litFrac = mix(.0, .3, smoothstep(.45, .92, uNight)) + .015 * uDusk;
  float on = step(hash(cell + seed * 13.1), litFrac);
  vec3 wc = mix(vec3(1., .62, .32), vec3(.62, .78, 1.), step(.7, hash(cell + 3.7)));
  float br = .5 + .9 * hash(cell * 1.7 + seed);
  float bx = floor(g.x / 3.);
  float farOn = step(hash(vec2(bx * .73 + seed, cell.y * 1.37)), litFrac) * (.3 + .7 * hash(vec2(bx + cell.y * 3.1, seed * 1.9)));
  float far = mix(farOn * .3, litFrac * .12, lodY);
  col += wc * mix(on * br, far, lod) * win * 1.6;

  float nf = smoothstep(.35, .85, uNight) + .08 * uDusk;
  if (side && type < 2.5 && (type > .5 || hash1(seed * 5.3) > .72) && uCyl < .5){
    vec3 nc = hash1(seed * 9.7) > .5 ? vec3(1., .04, .42) : vec3(.0, .75, 1.);
    float band = smoothstep(.40, .12, abs(top - 1.));
    float cd = abs(N.x) > .5 ? (.5 - abs(vL.z)) * vA.w : (.5 - abs(vL.x)) * vA.z;
    float vert = smoothstep(.45, .12, cd) * step(.45, hash1(seed * 2.3)) * step(.5, type) * step(type, 1.5);
    col += nc * (band + vert * .7) * 7. * nf;
  }
  if (type > 4.5 && type < 5.5 && side){
    // flèche art déco : néon sur les arêtes et en bandes
    vec3 nc = hash1(seed * 3.3) > .5 ? vec3(1., .05, .5) : vec3(.05, .9, 1.);
    float cd = abs(N.x) > .5 ? (.5 - abs(vL.z)) * vA.w : (.5 - abs(vL.x)) * vA.z;
    float edge = smoothstep(.22, .06, cd) + smoothstep(.12, .03, abs(fract(h / 2.6) - .5) - .44);
    col += nc * edge * 7. * nf;
  }
  if ((type < .5 || (type > 5.5 && type < 6.5)) && side && H > 60.){
    // couronne lumineuse des grandes tours
    vec3 cc = hash1(seed * 4.1) > .6 ? vec3(.2, .85, 1.) : hash1(seed * 4.1) > .3 ? vec3(1., .3, .75) : vec3(1., .92, .8);
    col += cc * smoothstep(3.5, .3, top) * step(.35, hash1(seed * 7.7)) * 4. * nf;
  }
  if (type > 2.5 && type < 3.5){
    // sol : boulevard, promenade, rues de la ville
    vec2 q = P.xz;
    vec3 asphalt = vec3(.03, .03, .035), pave = pow(vec3(.62, .58, .54), vec3(2.2)), lotc = pow(vec3(.42, .40, .38), vec3(2.2));
    float road = 0.;
    vec3 gcol;
    if (q.y > -263. && q.y < -250.){
      bool isRoad = q.y < -254.5;
      gcol = isRoad ? asphalt : pave * (.85 + .15 * step(.5, fract(q.x * .5) + fract(q.y * .5) * .0));
      if (isRoad){
        float dash = step(.5, fract(q.x / 6.)) * smoothstep(.12, .0, abs(q.y + 258.6));
        gcol += vec3(.9, .7, .2) * .35 * dash;
      }
    } else {
      float sx = mod(q.x + 170., 48.), sz = mod(-q.y - 250., 48.);
      road = step(sx, 9.) + step(sz, 9.);
      gcol = road > .5 ? asphalt : lotc;
    }
    col = gcol * (uSunCol * ndl * 2.2 + amb) * ao;
    vec2 lq = q / 21.;
    float pool = smoothstep(.55, .0, length(fract(lq) - .5)) * smoothstep(.3, 1., uNight);
    col += vec3(1., .55, .25) * pool * .1 * step(.5, N.y);
    if (side) col = alb * 3. * (amb + uSunCol * ndl) + vec3(1., .5, .2) * .03 * uNight;
  }
  if (type > 6.5) col = pow(vec3(.92, .9, .86), vec3(2.2)) * (uSunCol * ndl * 1.7 + amb) * ao;
  if (!side && type < 2.5) col *= .75;
  if (type > 3.5 && type < 4.5) col = vec3(.03);

  col = fogged(col, P);
  o = vec4(col * uEnc, 1.);
}`;

  const DEPTH_FS = `#version 300 es
precision mediump float; out vec4 o; void main(){ o = vec4(1.); }`;

  /* ---------- objets fixes : palmiers, parasols, cabanes, serviettes ---------- */
  const MESH_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec4 aCol;  // couleur ; alpha 0..1 = vent / translucidité, 1..2 = brillance
uniform mat4 uVP, uLightVP; uniform float uTime;
out vec3 vP; out vec3 vN; out vec4 vC; out vec2 vMat; out vec4 vSh;
void main(){
  vec3 p = aPos;
  float w = aCol.a <= 1. ? aCol.a : 0.;
  p.x += sin(uTime * 1.2 + aPos.x * .05 + aPos.z * .03) * .45 * w;
  p.z += cos(uTime * 1.0 + aPos.x * .04) * .30 * w;
  p.y -= (.5 + .5 * sin(uTime * 1.6 + aPos.x * .1)) * .25 * w;
  vP = p; vN = aNor; vC = vec4(aCol.rgb, w); vMat = vec2(aCol.a > 1. ? aCol.a - 1. : 0., 0.);
  vSh = uLightVP * vec4(p + aNor * .2, 1.);
  gl_Position = uVP * vec4(p, 1.);
}`;
  const MESH_FS = `#version 300 es
${COMMON}
uniform float uClip;
in vec3 vP; in vec3 vN; in vec4 vC; in vec2 vMat; in vec4 vSh; out vec4 o;
void main(){
  if (uClip > .5 && vP.y < -.05) discard;
  vec3 V = normalize(uCamPos - vP);
  vec3 N = normalize(vN); if (dot(N, V) < 0.) N = -N;
  float sh = shadowAt(vSh);
  float ndl = max(dot(N, uSunDir), 0.) * sh * uSunVis;
  vec3 amb = mix(uHor, uZen, N.y * .5 + .5) * .2 + uFog * .06;
  vec3 alb = pow(clamp(vC.rgb, 0., 1.), vec3(2.2));
  vec3 col = alb * (uSunCol * ndl * 1.9 + amb);
  col += alb * uSunCol * pow(max(dot(-V, uSunDir), 0.), 5.) * uSunVis * vC.a * 2.2;
  if (vMat.x > 0.){
    vec3 R = reflect(-V, N);
    float fr = .04 + .96 * pow(1. - max(dot(N, V), 0.), 5.);
    col += skyColor(normalize(vec3(R.x, max(R.y, .02), R.z)), false) * mix(.04, .8, fr) * vMat.x;
    col += uSunCol * pow(max(dot(R, uSunDir), 0.), 300.) * 12. * sh * uSunVis * vMat.x;
  }
  col += alb * vMat.y * 6.;
  col += vec3(1., .5, .22) * .04 * uNight * exp(-max(vP.y - .6, 0.) * .25);
  vec3 fc = fogged(col, vP);
  if (any(isnan(fc)) || any(isinf(fc))) fc = vec3(0.);
  o = vec4(min(fc, vec3(40.)) * uEnc, 1.);
}`;

  /* ---------- voitures et bateaux (instanciés, en mouvement) ---------- */
  const MOVER_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec4 aCol;  // couleur + code matériau
layout(location=3) in vec4 aI0;   // x0, z, vitesse, échelle
layout(location=4) in vec4 aI1;   // couleur de carrosserie, genre (0 voiture, 1 bateau)
uniform mat4 uVP, uLightVP; uniform float uTime, uNight;
out vec3 vP; out vec3 vN; out vec4 vC; out vec2 vMat; out vec4 vSh;
void main(){
  float x = mod(aI0.x + aI0.z * uTime + 1700., 3400.) - 1700.;
  float dir = sign(aI0.z);
  vec3 p = aPos * aI0.w, n = aNor;
  if (dir < 0.){ p.xz = -p.xz; n.xz = -n.xz; }
  float y = .6;
  if (aI1.w > .5){
    y = sin(uTime * 1.3 + aI0.x) * .12 - .25;
    p.y += p.x * dir * .025 + sin(uTime * 1.1 + aI0.x * 3.) * .04 * p.z;
  }
  vec3 w = vec3(x, y, aI0.y) + p;
  vP = w; vN = n;
  float code = aCol.a;
  vec3 c = aCol.rgb; vec2 m = vec2(0.);
  if (code < .5){ c = aI1.rgb; m.x = .7; }
  else if (code < 1.5){ c = vec3(.05, .06, .08); m.x = 1.; }
  else if (code < 2.5){ c = vec3(.03); }
  else if (code < 3.5){ c = vec3(.92); m.x = .3; }
  else if (code < 4.5){ c = vec3(1., .95, .85); m.y = mix(.15, 1.2, uNight); }
  else { c = vec3(1., .05, .03); m.y = mix(.2, 1., uNight); }
  vC = vec4(c, 0.); vMat = m;
  vSh = uLightVP * vec4(w + n * .2, 1.);
  gl_Position = uVP * vec4(w, 1.);
}`;

  /* ---------- passants (instanciés, marche / course / repos / baignade) ---------- */
  const PEOPLE_VS = `#version 300 es
precision highp float;
${SAND}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in float aPart; // 0 torse, 1-2 jambes, 3-4 bras, 5 tête, 6 cheveux
layout(location=3) in vec4 aI0;    // x0, z, vitesse (ou orientation), phase
layout(location=4) in vec4 aI1;    // couleur haut, mode (0 marche, 1 course, 2 debout, 3 allongé, 4 nage)
layout(location=5) in vec4 aI2;    // couleur bas, teinte de peau
uniform mat4 uVP, uLightVP; uniform float uTime;
out vec3 vP; out vec3 vN; out vec4 vC; out vec2 vMat; out vec4 vSh;
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void main(){
  float mode = aI1.w, sp = aI0.z, ph = aI0.w;
  float sc = .9 + fract(ph * 7.31) * .18;
  vec3 p = aPos * sc, n = aNor;
  float freq = mode < .5 ? 5.4 : 9.;
  float amp = mode < .5 ? .42 : .75;
  float sw = sin(uTime * freq + ph * 6.283);
  if (mode < 1.5 && aPart > .5 && aPart < 2.5){
    float s = (aPart < 1.5 ? sw : -sw) * amp, hy = .92 * sc;
    vec2 q = rot(s) * vec2(p.x, p.y - hy); p.x = q.x; p.y = q.y + hy; n.xy = rot(s) * n.xy;
  }
  if (aPart > 2.5 && aPart < 4.5){
    float s = (aPart < 3.5 ? -sw : sw) * (mode < 1.5 ? amp * .8 : .04);
    if (mode > 3.5) s = sin(uTime * 2.2 + ph * 6.283 + (aPart < 3.5 ? 0. : 3.1416)) * 2.6;
    float sy = 1.42 * sc;
    vec2 q = rot(s) * vec2(p.x, p.y - sy); p.x = q.x; p.y = q.y + sy; n.xy = rot(s) * n.xy;
  }
  if (mode > 2.5 && mode < 3.5){
    vec2 q = rot(-1.5708) * p.xy; p.x = q.x; p.y = q.y + .14; n.xy = rot(-1.5708) * n.xy;
  }
  float head = mode < 1.5 ? (sp > 0. ? 0. : 3.1416) : sp;
  vec2 hq = rot(head) * p.xz; p.x = hq.x; p.z = hq.y; n.xz = rot(head) * n.xz;
  vec2 b = aI0.xy;
  if (mode < 1.5) b.x = mod(aI0.x + sp * uTime + 900., 2700.) - 900.;
  float gy = b.y > SHORE + .5 ? sandY(b) : .6;
  if (mode > 3.5) gy = -1.3 + .07 * sin(uTime * 1.8 + ph * 9.);
  if (mode > 1.5 && mode < 2.5) p.x += sin(uTime * .7 + ph * 5.) * .03;
  vec3 w = vec3(b.x, gy, b.y) + p;
  vP = w; vN = n;
  vec3 skin = mix(vec3(.97, .80, .66), vec3(.36, .22, .15), aI2.w);
  bool shorts = fract(ph * 3.7) > .35 || b.y > SHORE + 2.;
  vec3 c;
  if (aPart < .5) c = aI1.rgb;
  else if (aPart < 2.5) c = (shorts && aPos.y < .55) ? skin : aI2.rgb;
  else if (aPart < 4.5) c = aPos.y > 1.22 && b.y < SHORE + 2. ? aI1.rgb : skin;
  else if (aPart < 5.5) c = skin;
  else c = fract(ph * 5.1) > .7 ? vec3(.85, .7, .4) : vec3(.12, .08, .05);
  vC = vec4(c, 0.); vMat = vec2(.05, 0.);
  vSh = uLightVP * vec4(w, 1.);
  gl_Position = uVP * vec4(w, 1.);
}`;

  /* ---------- mouettes ---------- */
  const BIRD_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in float aWing;
layout(location=3) in vec4 aI0;  // centre x, centre z, rayon, altitude
layout(location=4) in vec4 aI1;  // vitesse angulaire, phase, échelle, teinte
uniform mat4 uVP, uLightVP; uniform float uTime;
out vec3 vP; out vec3 vN; out vec4 vC; out vec2 vMat; out vec4 vSh;
void main(){
  float a = uTime * aI1.x + aI1.y;
  vec3 c = vec3(aI0.x + cos(a) * aI0.z, aI0.w + sin(a * 2.3 + aI1.y) * 3., aI0.y + sin(a) * aI0.z);
  vec3 p = aPos * aI1.z;
  p.y += sin(uTime * 7. + aI1.y * 9.) * .55 * abs(aWing) * aI1.z;
  float hd = -a - 1.5708 * sign(aI1.x);
  float cs = cos(hd), sn = sin(hd);
  p.xz = vec2(cs * p.x - sn * p.z, sn * p.x + cs * p.z);
  vec3 w = c + p;
  vP = w; vN = vec3(0., 1., 0.);
  vC = vec4(vec3(.92, .92, .9) * aI1.w, 0.); vMat = vec2(0.);
  vSh = uLightVP * vec4(w, 1.);
  gl_Position = uVP * vec4(w, 1.);
}`;

  /* ---------- sable ---------- */
  const SAND_VS = `#version 300 es
precision highp float;
${SAND}
layout(location=0) in vec2 aPos;
uniform mat4 uVP, uLightVP;
out vec3 vP; out vec4 vSh;
void main(){
  vec3 p = vec3(aPos.x, sandY(aPos), aPos.y);
  vP = p; vSh = uLightVP * vec4(p + vec3(0., .15, 0.), 1.);
  gl_Position = uVP * vec4(p, 1.);
}`;
  const SAND_FS = `#version 300 es
${COMMON}
uniform float uClip;
in vec3 vP; in vec4 vSh; out vec4 o;
void main(){
  if (uClip > .5 && vP.y < -.02) discard;
  vec2 q = vP.xz;
  float e = .25;
  vec3 N = normalize(vec3(sandY(q - vec2(e, 0.)) - sandY(q + vec2(e, 0.)), 2. * e, sandY(q - vec2(0., e)) - sandY(q + vec2(0., e))));
  // rides du vent dans le sable
  float r = noise(q * vec2(.9, 2.6) + vec2(noise(q * .2) * 3., 0.));
  N = normalize(N + vec3(0., 0., (r - .5) * .18) * (1. - smoothstep(30., 140., length(uCamPos - vP))));
  float sh = shadowAt(vSh);
  float ndl = max(dot(N, uSunDir), 0.) * sh * uSunVis;
  vec3 amb = mix(uHor, uZen, .7) * .22 + uFog * .07;
  vec3 dry = pow(vec3(.90, .80, .64), vec3(2.2)), wet = pow(vec3(.56, .46, .35), vec3(2.2));
  float swash = .07 + .04 * sin(uTime * .55 + q.x * .02);
  float wetK = 1. - smoothstep(swash - .02, swash + .1, vP.y);
  float var = .85 + .3 * fbm(q * .08);
  vec3 alb = mix(dry * var, wet, wetK);
  vec3 col = alb * (uSunCol * ndl * 1.9 + amb);
  vec3 V = normalize(uCamPos - vP);
  vec3 Hh = normalize(uSunDir + V);
  col += uSunCol * pow(max(dot(N, Hh), 0.), 60.) * wetK * .5 * sh * uSunVis;
  col += uSunCol * step(.985, hash(floor(q * 9.))) * pow(max(dot(N, Hh), 0.), 20.) * .8 * sh * uSunVis * (1. - wetK);
  col += vec3(1., .55, .25) * .07 * smoothstep(.3, 1., uNight) * exp(-(q.y - SHORE) * .05);
  col += alb * vec3(.012, .016, .03) * smoothstep(.5, 1., uNight);
  o = vec4(fogged(col, vP) * uEnc, 1.);
}`;

  /* ---------- océan ---------- */
  const WATER_VS = `#version 300 es
layout(location=0) in vec2 aPos;
uniform mat4 uVP;
out vec3 vP;
void main(){ vP = vec3(aPos.x, 0., aPos.y); gl_Position = uVP * vec4(vP, 1.); }`;
  const WATER_FS = `#version 300 es
${COMMON}
uniform sampler2D uRefl;
uniform mat4 uReflVP;
uniform vec4 uBoats[8];
uniform int uBoatN;
in vec3 vP; out vec4 o;
vec2 waves(vec2 x, float dist){
  vec2 g = vec2(0.);
  const int N = 7;
  vec2 D[N] = vec2[N](vec2(.92,.38), vec2(-.55,.83), vec2(.21,-.98), vec2(.71,-.70), vec2(-.96,-.28), vec2(.35,.94), vec2(-.20,.98));
  float F[N] = float[N](.045, .07, .11, .17, .26, .41, .63);
  float A[N] = float[N](.70, .45, .28, .17, .10, .06, .035);
  for (int i = 0; i < N; i++){
    float fr = F[i];
    float att = exp(-dist * fr * .012);
    float ph = dot(D[i], x) * fr + uTime * sqrt(9.8 * fr) * .9 + float(i) * 1.7;
    g += D[i] * fr * A[i] * cos(ph) * att;
  }
  float e = .5, n0 = fbm(x * .35 + uTime * .12);
  vec2 m = vec2(fbm((x + vec2(e, 0.)) * .35 + uTime * .12) - n0, fbm((x + vec2(0., e)) * .35 + uTime * .12) - n0) / e;
  g += m * .55 * exp(-dist * .004);
  return g;
}
void main(){
  vec3 dv = vP - uCamPos; float dist = length(dv);
  vec3 V = -dv / dist;
  float depth = max(-sandY(vP.xz), 0.);
  float calm = smoothstep(0., 2.5, depth);
  vec2 g = waves(vP.xz, dist) * mix(.35, 1., calm);
  vec3 N = normalize(vec3(-g.x, 1., -g.y));
  float ndv = max(dot(N, V), 0.);
  float fres = .02 + .98 * pow(1. - ndv, 5.);
  vec4 c = uReflVP * vec4(vP, 1.);
  vec2 ruv = c.xy / c.w * .5 + .5;
  ruv += N.xz * vec2(.16, .10) / (1. + dist * .004);
  vec3 refl = texture(uRefl, clamp(ruv, vec2(.001), vec2(.999))).rgb / uEnc;
  vec3 deepDay = pow(vec3(.02, .22, .30), vec3(2.2)), deepDusk = pow(vec3(.12, .05, .14), vec3(2.2)), deepNight = vec3(.0008, .0010, .0035);
  vec3 deep = mix(mix(deepDay, deepDusk, smoothstep(.15, .5, uNight)), deepNight, smoothstep(.55, .95, uNight));
  deep += uSunCol * .012 * uSunVis * (1. - uNight);
  // eau peu profonde : turquoise puis sable visible au bord
  vec3 light = uSunCol * max(uSunDir.y, .05) * 1.4 * uSunVis + mix(uHor, uZen, .6) * .3;
  vec3 turq = pow(vec3(.10, .72, .70), vec3(2.2)) * light * .55;
  vec3 under = pow(vec3(.78, .68, .50), vec3(2.2)) * light * .7;
  vec3 shallow = mix(under, turq, smoothstep(0., 1.4, depth));
  deep = mix(shallow, deep, smoothstep(.5, 7., depth) * .85 + .15 * smoothstep(3., 12., depth));
  vec3 col = mix(deep, refl, clamp(fres * 1.05, 0., 1.) * mix(.55, 1., calm));
  vec3 Hs = normalize(uSunDir + V);
  float sp = pow(max(dot(N, Hs), 0.), 1200.) * 60. + pow(max(dot(N, Hs), 0.), 160.) * 1.6;
  col += uSunCol * sp * uSunVis;
  vec3 Hm = normalize(uMoonDir + V);
  col += vec3(.7, .78, 1.) * pow(max(dot(N, Hm), 0.), 2500.) * 4. * smoothstep(.6, 1., uNight);

  // écume : vague qui vient mourir sur le sable, rouleaux parallèles au rivage
  float n1 = fbm(vP.xz * .15 + vec2(uTime * .05, uTime * .02));
  float sd = depth / .045;
  float swash = 2. + 1.6 * sin(uTime * .55 + vP.x * .02);
  float edge = smoothstep(1.3, 0., abs(sd - swash)) * smoothstep(.35, .7, n1 + .1) + smoothstep(.6, 0., sd) * .35;
  float bands = smoothstep(.80, 1., sin(sd * .30 - uTime * 1.25 + n1 * 3.)) * exp(-sd * .04) * step(sd, 70.);
  float foam = clamp(edge * .95 + bands * .8, 0., 1.) * smoothstep(.22, .6, n1 + .22);
  // sillages des bateaux (vague en V + traînée)
  for (int i = 0; i < 8; i++){
    if (i >= uBoatN) break;
    vec4 b = uBoats[i];
    float along = (b.x - vP.x) * sign(b.z);
    float across = vP.z - b.y;
    if (along < -b.w || along > 260.) continue;
    float a = max(along, 0.);
    float kel = smoothstep(1.4 + a * .05, 0., abs(abs(across) - a * .36)) * exp(-a * .016) * step(0., along);
    float trail = smoothstep(2. + a * .045, 0., abs(across)) * exp(-a * .028) * step(0., along);
    float hull = smoothstep(b.w * .7, 0., length(vec2(along * .55, across * 1.2)));
    foam = max(foam, (kel * .85 + trail * .75 + hull * .7) * smoothstep(.15, .55, n1 + .25));
  }
  vec3 foamCol = uSunCol * max(uSunDir.y, .08) * 1.6 * uSunVis + mix(uHor, uZen, .5) * .45 + vec3(.01);
  col = mix(col, foamCol, foam * .92);
  col = fogged(col, vP);
  o = vec4(col * uEnc, 1.);
}`;

  /* ---------- lumières ponctuelles (lampadaires, phares, balises) ---------- */
  const PTS_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aCol;  // couleur, intensité (négative = visible aussi le jour)
layout(location=2) in vec4 aPar;  // taille, clignotement, phase, vitesse
uniform mat4 uVP; uniform vec3 uCamPos; uniform float uPx, uTime, uNight, uClip;
out vec3 vC;
void main(){
  vec3 p = aPos;
  if (aPar.w != 0.) p.x = mod(p.x + aPar.w * uTime + 1700., 3400.) - 1700.;
  float d = length(p - uCamPos);
  float k = aCol.a < 0. ? mix(.25, 1., uNight) * -aCol.a : smoothstep(.3, .85, uNight) * aCol.a;
  if (aPar.y > 0.) k *= step(.55, fract(uTime * aPar.y + aPar.z));
  k *= exp(-d * .0009);
  vC = aCol.rgb * k;
  gl_Position = uVP * vec4(p, 1.);
  gl_PointSize = clamp(aPar.x * uPx / d, 1.5, 64.);
  if (k < .002 || (uClip > .5 && p.y < 0.)) gl_Position = vec4(2., 2., 2., 1.);
}`;
  const PTS_FS = `#version 300 es
precision highp float;
uniform float uEnc;
in vec3 vC; out vec4 o;
void main(){
  vec2 q = gl_PointCoord * 2. - 1.;
  float r2 = dot(q, q);
  if (r2 > 1.) discard;
  float a = exp(-r2 * 4.) * .5 + exp(-r2 * 30.) * 4.;
  o = vec4(vC * a * uEnc, 1.);
}`;

  /* ---------- post-traitement ---------- */
  const FS_VS = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main(){ vUv = aPos * .5 + .5; gl_Position = vec4(aPos, 0., 1.); }`;
  const BRIGHT_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uEnc, uThr;
in vec2 vUv; out vec4 o;
void main(){
  vec3 c = vec3(0.);
  c += texture(uTex, vUv + uTexel * vec2(-.5, -.5)).rgb;
  c += texture(uTex, vUv + uTexel * vec2( .5, -.5)).rgb;
  c += texture(uTex, vUv + uTexel * vec2(-.5,  .5)).rgb;
  c += texture(uTex, vUv + uTexel * vec2( .5,  .5)).rgb;
  c = c * .25 / uEnc;
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0.);
  float l = max(c.r, max(c.g, c.b));
  float soft = clamp(l - uThr + .5, 0., 1.); soft = soft * soft * .5;
  float w = max(soft, l - uThr) / max(l, 1e-4);
  o = vec4(min(c * w, vec3(60.)) * uEnc, 1.);
}`;
  const DOWN_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uTexel;
in vec2 vUv; out vec4 o;
void main(){
  vec3 c = texture(uTex, vUv).rgb * 4.;
  c += texture(uTex, vUv + uTexel * vec2(-1., -1.)).rgb;
  c += texture(uTex, vUv + uTexel * vec2( 1., -1.)).rgb;
  c += texture(uTex, vUv + uTexel * vec2(-1.,  1.)).rgb;
  c += texture(uTex, vUv + uTexel * vec2( 1.,  1.)).rgb;
  o = vec4(c / 8., 1.);
}`;
  const UP_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uTexel;
in vec2 vUv; out vec4 o;
void main(){
  vec3 c = vec3(0.);
  c += texture(uTex, vUv + uTexel * vec2(-2., 0.)).rgb + texture(uTex, vUv + uTexel * vec2(2., 0.)).rgb;
  c += texture(uTex, vUv + uTexel * vec2(0., -2.)).rgb + texture(uTex, vUv + uTexel * vec2(0., 2.)).rgb;
  c += (texture(uTex, vUv + uTexel * vec2(-1., -1.)).rgb + texture(uTex, vUv + uTexel * vec2(1., -1.)).rgb
      + texture(uTex, vUv + uTexel * vec2(-1., 1.)).rgb + texture(uTex, vUv + uTexel * vec2(1., 1.)).rgb) * 2.;
  o = vec4(c / 12., 1.);
}`;
  // rayons de soleil : flou radial des zones lumineuses vers le soleil
  const RAYS_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSun; uniform float uEnc;
in vec2 vUv; out vec4 o;
void main(){
  vec2 d = (uSun - vUv) / 36.;
  vec2 uv = vUv; vec3 acc = vec3(0.); float k = 1.;
  for (int i = 0; i < 36; i++){ uv += d; acc += texture(uTex, uv).rgb * k; k *= .955; }
  o = vec4(acc / 36., 1.);
}`;
  const FINAL_FS = `#version 300 es
precision highp float;
uniform sampler2D uScene, uBloom, uRays;
uniform float uEnc, uExpo, uBloomK, uDim, uTime, uNight, uRaysK, uFlare, uAspect, uGrain;
uniform vec3 uDimCol, uSunTint;
uniform vec2 uRes, uSun;
in vec2 vUv; out vec4 o;
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec2 cc = vUv - .5;
  float ca = dot(cc, cc) * .0045;
  vec3 c;
  c.r = texture(uScene, vUv - cc * ca * 2.).r;
  c.g = texture(uScene, vUv).g;
  c.b = texture(uScene, vUv + cc * ca * 2.).b;
  c /= uEnc;
  c += texture(uBloom, vUv).rgb / uEnc * uBloomK;
  c += texture(uRays, vUv).rgb / uEnc * uRaysK * uSunTint;
  // reflets d'objectif : fantômes alignés sur le soleil, halo, traînée horizontale
  if (uFlare > .001){
    vec2 asp = vec2(uAspect, 1.);
    vec2 sv = uSun - .5;
    vec3 fl = vec3(0.);
    float K[5] = float[5](-.45, -.9, .32, -1.35, .65);
    float R[5] = float[5](.05, .11, .03, .17, .07);
    vec3 C[5] = vec3[5](vec3(1., .45, .2), vec3(.4, .2, 1.), vec3(1., .9, .5), vec3(.2, .8, 1.), vec3(1., .3, .6));
    for (int i = 0; i < 5; i++){
      vec2 gp = .5 + sv * K[i];
      float d = length((vUv - gp) * asp);
      fl += C[i] * smoothstep(R[i], R[i] * .55, d) * .07 + C[i] * exp(-d * d / (R[i] * R[i]) * 3.) * .05;
    }
    float ds = length((vUv - uSun) * asp);
    fl += uSunTint * smoothstep(.27, .24, abs(ds - .26)) * .035;
    fl += uSunTint * exp(-abs(vUv.y - uSun.y) * 220.) * exp(-abs(vUv.x - uSun.x) * 2.2) * .6;
    c += fl * uFlare;
  }
  c = aces(c * uExpo);
  c = pow(c, vec3(1. / 2.2));
  // étalonnage : ombres légèrement bleutées, lumières chaudes, saturation
  float l = dot(c, vec3(.2126, .7152, .0722));
  c += mix(vec3(-.008, .004, .018), vec3(.025, .008, -.02), smoothstep(.15, .8, l));
  c = mix(vec3(l), c, 1.14);
  c = mix(c, c * c * (3. - 2. * c), .18);
  float v = length(cc * vec2(1., .9));
  c *= 1. - .34 * smoothstep(.38, .95, v);
  c += (h(gl_FragCoord.xy + fract(uTime * 7.3) * 371.) - .5) * uGrain;
  c = mix(c, uDimCol, uDim);
  o = vec4(c, 1.);
}`;

  /* ---------------------------------------------------------------
     Mathématiques (matrices 4×4, colonnes)
     --------------------------------------------------------------- */
  const M = {
    persp(fy, a, n, f) {
      const t = 1 / Math.tan(fy / 2), nf = 1 / (n - f);
      return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0];
    },
    ortho(l, r, b, t, n, f) {
      return [2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0,
        -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1];
    },
    look(e, c, up) {
      let z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]]; z = M.norm(z);
      let x = M.norm(M.cross(up, z)); const y = M.cross(z, x);
      return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
        -M.dot(x, e), -M.dot(y, e), -M.dot(z, e), 1];
    },
    mul(a, b) {
      const o = new Array(16);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
        o[i * 4 + j] = s;
      }
      return o;
    },
    tx(m, v) {
      return [0, 1, 2, 3].map(j => m[j] * v[0] + m[4 + j] * v[1] + m[8 + j] * v[2] + m[12 + j] * v[3]);
    },
    inv(m) {
      const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10,
        b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12,
        b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30,
        b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
      return [
        (a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
        (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
        (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
        (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d];
    },
    norm(v) { const l = Math.hypot(...v) || 1; return v.map(x => x / l); },
    cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; },
    dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  };
  const mix = (a, b, t) => a + (b - a) * t;
  const mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lin = c => c.map(v => Math.pow(v, 2.2));
  const gmod = (x, m) => ((x % m) + m) % m;

  /* ---------------------------------------------------------------
     Génération de la ville (graine fixe : toujours la même skyline)
     --------------------------------------------------------------- */
  function rng(seed) {
    return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const SHORE = -250;
  const sandY = (x, z) => {
    const d = z - SHORE;
    const w = (6 * Math.sin(x * .0045) + 3.5 * Math.sin(x * .013 + 1.3)) * ss(0, 25, d);
    const dd = d + w;
    return .6 - dd * .0075 - Math.max(dd - 80, 0) * .04 + .25 * Math.exp(-(((d - 10) / 7) ** 2));
  };
  const VIVID = [[.95, .2, .45], [.1, .75, .85], [1, .78, .15], [.98, .45, .15], [.35, .85, .45], [.55, .35, .95], [.98, .98, .96], [.15, .35, .85], [.9, .1, .15]];

  function buildCity(light) {
    const R = rng(1986);
    const A = [], B = [], CA = [], CB = [], P = [];   // pavés, cylindres, lumières
    const add = (x, z, w, d, base, h, seed, type) => { A.push(x, z, w, d); B.push(base, h, seed, type); };
    const addCyl = (x, z, r, base, h, seed, type) => { CA.push(x, z, r * 2, r * 2); CB.push(base, h, seed, type); };
    const light3 = (x, y, z, col, k, size, blink = 0, phase = 0, speed = 0) => P.push(x, y, z, ...col, k, size, blink, phase, speed);
    const towers = [];

    add(900, SHORE - 1100, 4200, 2200, -3, 3.6, 0, 3);            // quai, boulevard et sol de la ville
    add(-2300, -3600, 2600, 600, -3, 3.4, 0, 3);                  // rive lointaine
    // muret blanc entre la promenade et la plage
    for (let x = -1500; x < 2300; x += 60) add(x + 29, SHORE + .25, 56, .5, .5, .55, 0, 7);

    // 1er rang : hôtels art déco d'Ocean Drive
    let x = -1150;
    while (x < 1700) {
      const w = 16 + R() * 22, d = 14 + R() * 10, h = 10 + R() * 18 + (R() < .22 ? 12 : 0), s = R() * 1000;
      const z = SHORE - 14 - d / 2;
      add(x + w / 2, z, w, d, .6, h, s, 1);
      const r = R();
      if (r < .35) add(x + w / 2 + (R() - .5) * w * .2, z - d * .1, w * (.3 + R() * .3), d * .5, .6 + h, 3 + R() * 6, s, 1);
      else if (r < .7) add(x + w / 2, z + d / 2 - .6, 2.2 + R() * 1.5, 1.2, .6 + h * .55, h * .45 + 5 + R() * 7, s, 5);   // flèche à néon
      x += w + 3 + R() * 7;
    }

    // îlots de la ville, deux quartiers d'affaires
    const dens = (x, z) => Math.max(
      Math.exp(-(((x - 360) / 190) ** 2 + ((z + 650) / 210) ** 2)),
      .75 * Math.exp(-(((x - 1000) / 170) ** 2 + ((z + 980) / 190) ** 2)),
      .35 * Math.exp(-(((x + 20) / 140) ** 2 + ((z + 520) / 140) ** 2)),
      .3 * Math.exp(-(((x + 700) / 260) ** 2 + ((z + 520) / 200) ** 2)));
    const step = 48;
    for (let bx = -1160; bx < 1800; bx += step) for (let bz = SHORE - 60; bz > -1800; bz -= step) {
      const dd = dens(bx + step / 2, bz - step / 2);
      if (light && dd < .08 && R() < .5) continue;
      const near = bz > SHORE - 160;                         // 2e et 3e rangs : tours de bord de mer
      const n = dd > .5 ? 1 + (R() * 2 | 0) : 1 + (R() * 3 | 0);
      const lot = step - 10;
      for (let i = 0; i < n; i++) {
        const w = n === 1 ? lot * (.65 + R() * .35) : lot / n * (.8 + R() * .2);
        const d = lot * (.55 + R() * .45);
        const cx = bx + 5 + (n === 1 ? lot / 2 : lot / n * (i + .5)), cz = bz - 5 - lot / 2 + (R() - .5) * (lot - d);
        let h = 9 + R() * 22 + dd * (40 + R() ** 1.6 * 230);
        if (near && R() < .45) h = Math.max(h, 45 + R() * 70);
        if (R() < .04 && dd > .3) h *= 1.35;
        const s = R() * 1000;
        let type = h > 70 ? (R() < .55 ? 0 : (R() < .6 ? 6 : 2)) : (R() < .45 ? 1 : 2);
        if (near && h > 40) type = R() < .7 ? 6 : 0;
        // tours rondes
        if (h > 60 && R() < .22) {
          const r = Math.min(w, d) * .5;
          addCyl(cx, cz, r, .6, h, s, type === 2 ? 6 : type);
          const top = .6 + h;
          if (R() < .6) addCyl(cx, cz, r * .7, top, h * .08, s, type === 2 ? 6 : type);
          towers.push([cx, top, cz, r]);
          continue;
        }
        add(cx, cz, w, d, .6, h, s, type);
        let top = .6 + h, ww = w, wd = d;
        if (h > 60) {
          const k = 1 + (R() * 2 | 0);
          for (let j = 0; j < k; j++) {
            ww *= .68 + R() * .18; wd *= .68 + R() * .18;
            const hh = h * (.08 + R() * .12);
            add(cx, cz, ww, wd, top, hh, s, type); top += hh;
          }
          towers.push([cx, top, cz, Math.max(w, d) / 2]);
        }
        if (h > 140) {
          const ah = 10 + R() * 25;
          add(cx, cz, 1.1, 1.1, top, ah, s, 4);
          light3(cx, top + ah, cz, [1, .08, .05], -3.2, 26, .7, R(), 0);
        } else if (h > 90) light3(cx, top + .5, cz, [1, .1, .06], -2.2, 20, .5, R(), 0);
      }
    }
    for (let i = 0; i < 60; i++) add(-3400 + i * 40 + R() * 20, -3550 - R() * 200, 20 + R() * 30, 30 + R() * 30, .4, 8 + R() * 40, R() * 1000, 2);

    // lampadaires
    for (let lx = -1150; lx < 1700; lx += 21) light3(lx, 7.5, SHORE - 3, [1, .62, .28], 2.2, 30);

    // voitures (mêmes paramètres pour la carrosserie et les phares)
    const cars = [];
    for (let i = 0; i < (light ? 45 : 90); i++) {
      const dir = i % 2 ? 1 : -1, x0 = -1700 + R() * 3400, sp = dir * (9 + R() * 7), z = dir > 0 ? SHORE - 8.2 : SHORE - 11.6;
      const col = VIVID[(R() * VIVID.length) | 0];
      cars.push([x0, z, sp, .95 + R() * .15, ...col, 0]);
      light3(x0 + dir * 2.3, 1.1, z, [1, .92, .78], .9, 8, 0, 0, sp);
      light3(x0 - dir * 2.3, 1.0, z, [1, .05, .03], .7, 6, 0, 0, sp);
    }
    // bateaux : hors-bords et yachts
    const boats = [];
    for (let i = 0; i < 8; i++) {
      const yacht = i < 2, dir = R() < .5 ? 1 : -1;
      const x0 = -1500 + R() * 3000, z = 60 - R() * 170 - (yacht ? -40 : 0), sp = dir * (yacht ? 3 + R() * 2 : 12 + R() * 9), sc = yacht ? 2.4 : 1 + R() * .3;
      boats.push([x0, z, sp, sc, ...(yacht ? [.95, .95, .95] : VIVID[(R() * VIVID.length) | 0]), 1]);
      light3(x0 + dir * 4 * sc, 2.2 * sc, z, [1, .95, .85], 1.1, 12, 0, 0, sp);
      light3(x0, 2.6 * sc, z, R() < .5 ? [.1, 1, .25] : [1, .1, .1], .9, 10, 0, 0, sp);
    }
    light3(-400, 170, -380, [1, .1, .08], -1.5, 18, 1.1, 0, 14);
    light3(-394, 170, -380, [1, 1, 1], -1.2, 14, .9, .4, 14);
    towers.sort((a, b) => b[1] - a[1]);
    return {
      A: new Float32Array(A), B: new Float32Array(B), CA: new Float32Array(CA), CB: new Float32Array(CB), P: new Float32Array(P),
      count: A.length / 4, cylCount: CA.length / 4, cars: new Float32Array(cars.flat()), boats: new Float32Array(boats.flat()), boatList: boats, towers
    };
  }

  // petite boîte colorée ajoutée à un maillage (x y z  nx ny nz  r g b a)
  function box(v, x0, y0, z0, x1, y1, z1, col, a = 0) {
    const F = [
      [[1, 0, 0], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]],
      [[-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]],
      [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]],
      [[0, 0, -1], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]],
      [[0, 1, 0], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]],
      [[0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]]
    ];
    for (const [n, q] of F) for (const i of [0, 1, 2, 0, 2, 3]) v.push(...q[i], ...n, ...col, a);
  }

  function buildStatic(light) {
    const R = rng(77);
    const v = [];
    const tri = (a, b, c, n, col, w) => { for (const p of [a, b, c]) v.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], p[3] ?? w); };
    const palm = (bx, by, bz, h) => {
      const lean = [(R() - .5) * .45, (R() - .5) * .3];
      const at = t => [bx + lean[0] * h * t * t, by + h * t, bz + lean[1] * h * t * t];
      const S = 9, K = 6;
      for (let i = 0; i < S; i++) {
        const t0 = i / S, t1 = (i + 1) / S, p0 = at(t0), p1 = at(t1), r0 = .38 * (1 - .35 * t0) + (i === 0 ? .12 : 0), r1 = .38 * (1 - .35 * t1);
        const tc = i % 2 ? [.50, .43, .33] : [.42, .36, .28];
        for (let k = 0; k < K; k++) {
          const a0 = k / K * Math.PI * 2, a1 = (k + 1) / K * Math.PI * 2;
          const q = (p, r, a) => [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r, 0];
          const n = [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)];
          tri(q(p0, r0, a0), q(p0, r0, a1), q(p1, r1, a1), n, tc, 0);
          tri(q(p0, r0, a0), q(p1, r1, a1), q(p1, r1, a0), n, tc, 0);
        }
      }
      const top = at(1);
      box(v, top[0] - .35, top[1] - .6, top[2] - .35, top[0] + .35, top[1] - .05, top[2] + .35, [.28, .22, .12]);
      const F = 12 + (R() * 4 | 0);
      for (let f = 0; f < F; f++) {
        const ang = f / F * Math.PI * 2 + R() * .35, L = 5.5 + R() * 3, up = .35 + R() * .75;
        const dir = [Math.cos(ang), 0, Math.sin(ang)], side = [-dir[2], 0, dir[0]];
        const base = [.08 + R() * .05, .26 + R() * .1, .10], tip = [.30, .44, .14];
        const seg = 8; let prev = null;
        for (let s = 0; s <= seg; s++) {
          const t = s / seg;
          const col = mix3(base, tip, t * t);
          const c = [top[0] + dir[0] * L * t, top[1] + (up * t - 1.9 * t * t) * L * .55, top[2] + dir[2] * L * t];
          const jag = s % 2 ? .65 : 1;
          const wd = (L * .2 * Math.pow(Math.sin(Math.PI * Math.min(t * 1.08, 1)), .6) + .05) * jag;
          const droop = .35 * wd;
          const l = [c[0] + side[0] * wd, c[1] - droop, c[2] + side[2] * wd, t], r = [c[0] - side[0] * wd, c[1] - droop, c[2] - side[2] * wd, t];
          const cc = [c[0], c[1] + .06, c[2], t];
          if (prev) {
            const nl = M.norm([side[0] * .4, 1, side[2] * .4]), nr = M.norm([-side[0] * .4, 1, -side[2] * .4]);
            tri(prev.l, prev.c, cc, nl, col); tri(prev.l, cc, l, nl, col);
            tri(prev.c, prev.r, r, nr, col); tri(prev.c, r, cc, nr, col);
          }
          prev = { l, r, c: cc };
        }
      }
    };
    // palmiers de la promenade, puis bosquets sur la plage
    for (let x = -1150; x < 1900; x += 15 + R() * 14) palm(x, .6, SHORE - 1.5 - R() * 3, 11 + R() * 8);
    for (let x = -1100; x < 1800; x += 60 + R() * 80) {
      const n = 1 + (R() * 3 | 0);
      for (let k = 0; k < n; k++) { const px = x + (R() - .5) * 10, pz = SHORE + 6 + R() * 14; palm(px, sandY(px, pz) - .1, pz, 9 + R() * 9); }
    }
    // cabanes de maîtres-nageurs (pilotis, cabine pastel, rampe)
    const TOWER = [[.98, .55, .65], [.35, .85, .80], [1, .82, .3], [.55, .65, .98], [.98, .55, .25]];
    for (let x = -1000; x < (1800); x += 150 + R() * 60) {
      const z = SHORE + 44 + R() * 4, y = sandY(x, z), c = TOWER[(R() * TOWER.length) | 0];
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(v, x + dx * 1.1 - .08, y - .2, z + dz * .9 - .08, x + dx * 1.1 + .08, y + 2.3, z + dz * .9 + .08, [.95, .95, .95]);
      box(v, x - 1.6, y + 2.2, z - 1.3, x + 1.6, y + 2.35, z + 1.3, [.9, .88, .82]);
      box(v, x - 1.25, y + 2.35, z - 1.05, x + 1.25, y + 4.1, z + 1.05, c);
      box(v, x - 1.27, y + 3.1, z + .9, x + 1.27, y + 3.7, z + 1.07, [.08, .12, .16], 1.8);
      box(v, x - 1.6, y + 4.1, z - 1.35, x + 1.6, y + 4.35, z + 1.35, [.96, .96, .94]);
      box(v, x - .05, y + 4.35, z - .05, x + .05, y + 6, z + .05, [.9, .9, .9]);
      box(v, x + .05, y + 5.3, z - .02, x + 1.1, y + 5.95, z + .02, [.95, .15, .15]);
      for (let s = 0; s < 6; s++) box(v, x - .5, y + .1 + s * .38, z - 1.1 - (6 - s) * .5, x + .5, y + .22 + s * .38, z - .7 - (6 - s) * .5, [.75, .6, .42]);
    }
    // parasols rayés et serviettes
    const umbrellas = [];
    for (let i = 0; i < (light ? 90 : 190); i++) {
      const x = -1000 + R() * 2800, z = SHORE + 10 + R() * 42, y = sandY(x, z);
      const c = VIVID[(R() * VIVID.length) | 0];
      box(v, x - .04, y - .3, z - .04, x + .04, y + 2.25, z + .04, [.9, .9, .9]);
      const seg = 10, rr = 1.25 + R() * .4, ap = [x, y + 2.55, z];
      for (let k = 0; k < seg; k++) {
        const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2;
        const p0 = [x + Math.cos(a0) * rr, y + 2.0, z + Math.sin(a0) * rr, 0], p1 = [x + Math.cos(a1) * rr, y + 2.0, z + Math.sin(a1) * rr, 0];
        const n = M.norm([Math.cos((a0 + a1) / 2) * .5, 1, Math.sin((a0 + a1) / 2) * .5]);
        tri([...ap, 0], p0, p1, n, k % 2 ? c : [.97, .97, .95], 0);
      }
      const tc = VIVID[(R() * VIVID.length) | 0];
      const tx = x + (R() - .5) * 2, tz = z + 1 + R();
      box(v, tx - .95, sandY(tx, tz) + .01, tz - .45, tx + .95, sandY(tx, tz) + .05, tz + .45, tc);
      umbrellas.push([tx, tz]);
    }
    return { mesh: new Float32Array(v), umbrellas };
  }

  function buildCar() {
    const v = [];
    box(v, -2.25, .32, -.92, 2.25, .95, .92, [1, 1, 1], 0);          // carrosserie
    box(v, -1.25, .95, -.82, .95, 1.42, .82, [1, 1, 1], 1);          // vitres
    box(v, -1.15, 1.42, -.78, .85, 1.48, .78, [1, 1, 1], 0);         // toit
    for (const [x, z] of [[-1.45, -.9], [1.45, -.9], [-1.45, .9], [1.45, .9]]) box(v, x - .36, 0, z - .14, x + .36, .62, z + .14, [1, 1, 1], 2);
    box(v, 2.2, .62, -.82, 2.3, .8, -.5, [1, 1, 1], 4); box(v, 2.2, .62, .5, 2.3, .8, .82, [1, 1, 1], 4);
    box(v, -2.3, .65, -.85, -2.2, .82, -.45, [1, 1, 1], 5); box(v, -2.3, .65, .45, -2.2, .82, .85, [1, 1, 1], 5);
    box(v, -2.32, .3, -.9, -2.2, .45, .9, [1, 1, 1], 3); box(v, 2.2, .3, -.9, 2.32, .45, .9, [1, 1, 1], 3);
    return new Float32Array(v);
  }
  function buildBoat() {
    const v = [];
    const poly = [[-4.8, -1.25], [2.4, -1.25], [5.4, 0], [2.4, 1.25], [-4.8, 1.25]];
    const y0 = -.45, y1 = .85, ym = .3;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const n = M.norm([b[1] - a[1], 0, -(b[0] - a[0])]);
      const q = (p, y, c) => [p[0], y, p[1], c];
      for (const [ya, yb, code] of [[y0, ym, 0], [ym, y1, 3]]) {
        const c = [1, 1, 1];
        const A_ = [a[0], ya, a[1]], B_ = [b[0], ya, b[1]], C_ = [b[0], yb, b[1]], D_ = [a[0], yb, a[1]];
        for (const p of [A_, B_, C_, A_, C_, D_]) v.push(...p, ...n, ...c, code);
      }
    }
    for (const [i, j, k] of [[0, 1, 4], [1, 3, 4], [1, 2, 3]]) for (const p of [poly[i], poly[j], poly[k]]) v.push(p[0], y1, p[1], 0, 1, 0, 1, 1, 1, 3);
    box(v, -2.2, y1, -.95, 1, y1 + .55, .95, [1, 1, 1], 3);
    box(v, -1.9, y1 + .55, -.9, .8, y1 + .95, .9, [1, 1, 1], 1);
    box(v, -2.1, y1 + .95, -1, .9, y1 + 1.05, 1, [1, 1, 1], 3);
    return new Float32Array(v);
  }
  function buildPerson() {
    const v = [];
    const P = (x0, y0, z0, x1, y1, z1, part) => box(v, x0, y0, z0, x1, y1, z1, [1, 1, 1], part);
    P(-.12, .9, -.19, .13, 1.47, .19, 0);
    P(-.09, .04, .02, .08, .95, .16, 1);
    P(-.09, .04, -.16, .08, .95, -.02, 2);
    P(-.06, .0, .02, .17, .06, .16, 1);
    P(-.06, .0, -.16, .17, .06, -.02, 2);
    P(-.06, .82, .2, .06, 1.45, .29, 3);
    P(-.06, .82, -.29, .06, 1.45, -.2, 4);
    P(-.03, 1.45, -.05, .05, 1.53, .05, 5);
    P(-.1, 1.52, -.09, .1, 1.74, .09, 5);
    P(-.11, 1.68, -.1, .09, 1.77, .1, 6);
    // conversion : (x y z nx ny nz r g b part) -> (x y z nx ny nz part)
    const o = [];
    for (let i = 0; i < v.length; i += 10) o.push(v[i], v[i + 1], v[i + 2], v[i + 3], v[i + 4], v[i + 5], v[i + 9]);
    return new Float32Array(o);
  }
  function buildPeople(light, umbrellas) {
    const R = rng(4242);
    const I = [];
    const SHIRT = [[.95, .95, .95], [.1, .1, .12], [.95, .3, .45], [.2, .6, .9], [1, .75, .2], [.3, .75, .5], [.85, .2, .2], [.6, .4, .9], [.98, .55, .2]];
    const PANTS = [[.15, .2, .35], [.85, .8, .7], [.1, .1, .1], [.3, .45, .6], [.95, .95, .92], [.55, .4, .3]];
    const add = (x, z, sp, mode) => {
      const s = SHIRT[(R() * SHIRT.length) | 0], p = PANTS[(R() * PANTS.length) | 0];
      I.push(x, z, sp, R(), ...s, mode, ...p, R());
    };
    const k = light ? .45 : 1;
    for (let i = 0; i < 170 * k; i++) add(-900 + R() * 2700, SHORE - 1 - R() * 3.2, (R() < .5 ? 1 : -1) * (1.1 + R() * .5), 0);   // promenade
    for (let i = 0; i < 90 * k; i++) { const z = SHORE + 70 + R() * 8; add(-900 + R() * 2700, z, (R() < .5 ? 1 : -1) * (1 + R() * .5), 0); } // bord de l'eau
    for (let i = 0; i < 26 * k; i++) add(-900 + R() * 2700, SHORE + 63 + R() * 6, (R() < .5 ? 1 : -1) * (2.8 + R()), 1);         // joggeurs
    for (let i = 0; i < 70 * k; i++) { const x = -1000 + R() * 2800, z = SHORE + 8 + R() * 55; add(x, z, R() * 6.28, 2); }          // debout
    umbrellas.forEach(([x, z], i) => { if ((i % 2 === 0 || !light)) add(x, z, R() < .5 ? 0 : 3.14, 3); });                         // allongés
    for (let i = 0; i < 40 * k; i++) { const x = -1000 + R() * 2800, z = SHORE + 88 + R() * 18; add(x, z, R() * 6.28, 4); }         // baigneurs
    return new Float32Array(I);
  }
  function buildBird() {
    const v = [];
    const T = (a, b, c, w) => { for (const p of [a, b, c]) v.push(p[0], p[1], p[2], 0, 1, 0, p[3] ?? w); };
    T([.35, 0, 0, 0], [-.3, .02, .06, 0], [-.3, .02, -.06, 0]);
    T([.1, 0, 0, 0], [-.1, 0, 0, 0], [0, .1, .75, 1]);
    T([.1, 0, 0, 0], [0, .1, .75, 1], [-.15, .05, .55, .7]);
    T([.1, 0, 0, 0], [-.1, 0, 0, 0], [0, .1, -.75, -1]);
    T([.1, 0, 0, 0], [0, .1, -.75, -1], [-.15, .05, -.55, -.7]);
    return new Float32Array(v);
  }

  /* ---------------------------------------------------------------
     État et WebGL
     --------------------------------------------------------------- */
  const S = {
    gl: null, canvas: null, lite: false,
    night: 1, from: 1, to: 1, t0: 0, dur: 2800,
    scroll: 0, dim: 0, dimTo: 0, dimCol: [0.047, 0.024, 0.078], dimColTo: [0.047, 0.024, 0.078],
    cam: [0, 0], camTo: [0, 0], scale: 1, frames: [], last: 0, still: false, running: false,
    shadowNight: -1, mobile: false, shot: null, time: 0
  };

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + "\n" + src.split("\n").slice(0, 3).join(" "));
    return s;
  }
  function program(gl, vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(p, info.name); }
    return { p, u };
  }
  function makeTex(gl, w, h, fmt, filter = gl.LINEAR) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function makeTarget(gl, w, h, fmt, depth) {
    const tex = makeTex(gl, w, h, fmt);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let rb = null;
    if (depth) {
      rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    return { tex, fb, rb, w, h };
  }
  function freeTarget(gl, t) {
    if (!t) return;
    t.tex && gl.deleteTexture(t.tex); t.fb && gl.deleteFramebuffer(t.fb); t.rb && gl.deleteRenderbuffer(t.rb);
    t.msfb && gl.deleteFramebuffer(t.msfb); t.mscol && gl.deleteRenderbuffer(t.mscol); t.msdep && gl.deleteRenderbuffer(t.msdep);
  }

  const G = {};

  function vao(gl, fn) { const a = gl.createVertexArray(); gl.bindVertexArray(a); fn(); gl.bindVertexArray(null); return a; }
  function buf(gl, data) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; }
  function attrs(gl, list, stride, div = 0) {
    let off = 0;
    for (const [loc, n] of list) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, off); if (div) gl.vertexAttribDivisor(loc, div); off += n * 4; }
  }

  function setup(gl) {
    const extF = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
    G.fmt = extF ? gl.RGBA16F : gl.RGBA8;
    G.enc = extF ? 1 : .25;
    gl.getExtension("OES_texture_float_linear");
    G.maxSamples = gl.getParameter(gl.MAX_SAMPLES) || 0;

    G.sky = program(gl, SKY_VS, SKY_FS);
    G.bld = program(gl, BLD_VS, BLD_FS);
    G.dep = program(gl, BLD_VS, DEPTH_FS);
    G.mesh = program(gl, MESH_VS, MESH_FS);
    G.meshDep = program(gl, MESH_VS, DEPTH_FS);
    G.mover = program(gl, MOVER_VS, MESH_FS);
    G.people = program(gl, PEOPLE_VS, MESH_FS);
    G.bird = program(gl, BIRD_VS, MESH_FS);
    G.sand = program(gl, SAND_VS, SAND_FS);
    G.water = program(gl, WATER_VS, WATER_FS);
    G.pts = program(gl, PTS_VS, PTS_FS);
    G.bright = program(gl, FS_VS, BRIGHT_FS);
    G.down = program(gl, FS_VS, DOWN_FS);
    G.up = program(gl, FS_VS, UP_FS);
    G.rays = program(gl, FS_VS, RAYS_FS);
    G.final = program(gl, FS_VS, FINAL_FS);

    G.fsVao = vao(gl, () => { buf(gl, new Float32Array([-1, -1, 3, -1, -1, 3])); attrs(gl, [[0, 2]], 0); });

    // pavé unité et cylindre unité (base au sol)
    const faces = [
      [[1, 0, 0], [[.5, 0, .5], [.5, 0, -.5], [.5, 1, -.5], [.5, 1, .5]]],
      [[-1, 0, 0], [[-.5, 0, -.5], [-.5, 0, .5], [-.5, 1, .5], [-.5, 1, -.5]]],
      [[0, 0, 1], [[-.5, 0, .5], [.5, 0, .5], [.5, 1, .5], [-.5, 1, .5]]],
      [[0, 0, -1], [[.5, 0, -.5], [-.5, 0, -.5], [-.5, 1, -.5], [.5, 1, -.5]]],
      [[0, 1, 0], [[-.5, 1, .5], [.5, 1, .5], [.5, 1, -.5], [-.5, 1, -.5]]]
    ];
    const cube = [];
    for (const [n, q] of faces) for (const i of [0, 1, 2, 0, 2, 3]) cube.push(...q[i], ...n);
    const cyl = [], SEG = 28;
    for (let i = 0; i < SEG; i++) {
      const a0 = i / SEG * Math.PI * 2, a1 = (i + 1) / SEG * Math.PI * 2;
      const p = a => [Math.cos(a) * .5, Math.sin(a) * .5];
      const [x0, z0] = p(a0), [x1, z1] = p(a1);
      const n0 = [Math.cos(a0), 0, Math.sin(a0)], n1 = [Math.cos(a1), 0, Math.sin(a1)];
      cyl.push(x0, 0, z0, ...n0, x1, 1, z1, ...n1, x1, 0, z1, ...n1, x0, 0, z0, ...n0, x0, 1, z0, ...n0, x1, 1, z1, ...n1);
      cyl.push(0, 1, 0, 0, 1, 0, x1, 1, z1, 0, 1, 0, x0, 1, z0, 0, 1, 0);
    }
    G.cylVerts = cyl.length / 6;

    const city = buildCity(S.mobile);
    G.city = city;
    G.bldCount = city.count; G.cylCount = city.cylCount;
    const cubeB = buf(gl, new Float32Array(cube)), cylB = buf(gl, new Float32Array(cyl));
    const iA = buf(gl, city.A), iB = buf(gl, city.B), cA = buf(gl, city.CA), cB = buf(gl, city.CB);
    G.bldVao = vao(gl, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, cubeB); attrs(gl, [[0, 3], [1, 3]], 24);
      gl.bindBuffer(gl.ARRAY_BUFFER, iA); attrs(gl, [[2, 4]], 0, 1);
      gl.bindBuffer(gl.ARRAY_BUFFER, iB); attrs(gl, [[3, 4]], 0, 1);
    });
    G.cylVao = vao(gl, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, cylB); attrs(gl, [[0, 3], [1, 3]], 24);
      gl.bindBuffer(gl.ARRAY_BUFFER, cA); attrs(gl, [[2, 4]], 0, 1);
      gl.bindBuffer(gl.ARRAY_BUFFER, cB); attrs(gl, [[3, 4]], 0, 1);
    });

    const st = buildStatic(S.mobile);
    G.meshCount = st.mesh.length / 10;
    G.meshVao = vao(gl, () => { buf(gl, st.mesh); attrs(gl, [[0, 3], [1, 3], [2, 4]], 40); });

    const car = buildCar(), boat = buildBoat();
    G.carVerts = car.length / 10; G.boatVerts = boat.length / 10;
    G.carCount = city.cars.length / 8; G.boatCount = city.boats.length / 8;
    G.carVao = vao(gl, () => { buf(gl, car); attrs(gl, [[0, 3], [1, 3], [2, 4]], 40); buf(gl, city.cars); attrs(gl, [[3, 4], [4, 4]], 32, 1); });
    G.boatVao = vao(gl, () => { buf(gl, boat); attrs(gl, [[0, 3], [1, 3], [2, 4]], 40); buf(gl, city.boats); attrs(gl, [[3, 4], [4, 4]], 32, 1); });

    const person = buildPerson(), people = buildPeople(S.mobile, st.umbrellas);
    G.personVerts = person.length / 7; G.peopleCount = people.length / 12;
    G.peopleVao = vao(gl, () => { buf(gl, person); attrs(gl, [[0, 3], [1, 3], [2, 1]], 28); buf(gl, people); attrs(gl, [[3, 4], [4, 4], [5, 4]], 48, 1); });

    const bird = buildBird(), BR = rng(9), birds = [];
    for (let i = 0; i < (S.mobile ? 14 : 30); i++) {
      const sp = (BR() < .5 ? 1 : -1) * (.05 + BR() * .07);
      birds.push(-300 + BR() * 1600, -200 + BR() * 80, 30 + BR() * 90, 14 + BR() * 40, sp, BR() * 6.28, 1 + BR() * .5, .7 + BR() * .3);
    }
    G.birdVerts = bird.length / 7; G.birdCount = birds.length / 8;
    G.birdVao = vao(gl, () => { buf(gl, bird); attrs(gl, [[0, 3], [1, 3], [2, 1]], 28); buf(gl, new Float32Array(birds)); attrs(gl, [[3, 4], [4, 4]], 32, 1); });

    // sable : grille, hauteur calculée dans le shader
    const sv = [], X0 = -1600, X1 = 2400, DX = S.mobile ? 12 : 7, Z0 = SHORE - .5, Z1 = SHORE + 160;
    const zs = []; for (let z = Z0; z <= Z1; z += z < SHORE + 110 ? 3 : 8) zs.push(z);
    for (let x = X0; x < X1; x += DX) for (let j = 0; j < zs.length - 1; j++) {
      const a = zs[j], b = zs[j + 1];
      sv.push(x, a, x + DX, a, x + DX, b, x, a, x + DX, b, x, b);
    }
    G.sandVerts = sv.length / 2;
    G.sandVao = vao(gl, () => { buf(gl, new Float32Array(sv)); attrs(gl, [[0, 2]], 0); });

    G.waterVao = vao(gl, () => {
      const X = 9000, Z0w = 600, Z1w = -9000;
      buf(gl, new Float32Array([-X, Z0w, X, Z0w, X, Z1w, -X, Z0w, X, Z1w, -X, Z1w])); attrs(gl, [[0, 2]], 0);
    });

    G.ptsCount = city.P.length / 11;
    G.ptsVao = vao(gl, () => { buf(gl, city.P); attrs(gl, [[0, 3], [1, 4], [2, 4]], 44); });

    // carte d'ombres
    const maxT = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    G.shSize = S.mobile ? 2048 : Math.min(4096, maxT);
    G.shTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, G.shTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, G.shSize, G.shSize);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    G.shFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.shFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, G.shTex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("ombres indisponibles");
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function allocTargets() {
    const gl = S.gl, c = S.canvas, w = c.width, h = c.height;
    [G.main, G.refl, G.raysT, ...(G.bloom || [])].forEach(t => freeTarget(gl, t));
    G.samples = Math.min(w * h > 2.6e6 ? 2 : 4, S.mobile ? 2 : 4, G.maxSamples);
    G.main = makeTarget(gl, w, h, G.fmt, false);
    if (G.samples > 1) {
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      const col = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, col);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, G.samples, G.fmt, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, col);
      const dep = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, dep);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, G.samples, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dep);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) Object.assign(G.main, { msfb: fb, mscol: col, msdep: dep });
      else { gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(col); gl.deleteRenderbuffer(dep); }
    }
    if (!G.main.msfb) {
      const dep = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, dep);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, G.main.fb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dep);
      G.main.rb = dep;
    }
    G.refl = makeTarget(gl, Math.max(2, w >> 1), Math.max(2, h >> 1), G.fmt, true);
    G.bloom = [];
    let bw = w >> 1, bh = h >> 1;
    for (let i = 0; i < 6 && bw > 4 && bh > 4; i++) { G.bloom.push(makeTarget(gl, bw, bh, G.fmt, false)); bw >>= 1; bh >>= 1; }
    G.raysT = makeTarget(gl, Math.max(2, w >> 2), Math.max(2, h >> 2), G.fmt, false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /* ---------------------------------------------------------------
     Ambiance selon l'heure : 0 = jour, 0.5 = coucher de soleil, 1 = nuit
     --------------------------------------------------------------- */
  function ambiance(n) {
    const a = ss(0, .5, n), b = ss(.5, 1, n);
    const T = [[.10, .34, .78], [.10, .07, .30], [.008, .007, .03]];
    const Mi = [[.42, .66, .93], [.66, .22, .46], [.05, .028, .12]];
    const H = [[.86, .90, .95], [1, .50, .24], [.30, .09, .24]];
    const Su = [[1, .95, .86], [1, .52, .22], [.9, .35, .3]];
    const pick = arr => lin(mix3(mix3(arr[0], arr[1], a), arr[2], b));
    const el = n < .5 ? mix(30, 3.5, ss(0, .5, n)) : mix(3.5, -14, ss(.5, .92, n));
    const az = (n < .5 ? mix(160, 106, ss(0, .5, n)) : mix(106, 112, b)) * Math.PI / 180, e = el * Math.PI / 180;
    const sun = [Math.sin(az) * Math.cos(e), Math.sin(e), -Math.cos(az) * Math.cos(e)];
    const sunVis = ss(-3, 1.5, el);
    const sunCol = pick(Su).map(v => v * mix(2.0, 1.55, a) * sunVis);
    const fogNight = lin([.24, .075, .20]);
    const fog = mix3(pick(H).map(v => v * mix(1, .9, a)), fogNight, b);
    return {
      zen: pick(T), mid: pick(Mi), hor: pick(H), sun, sunCol, sunVis, fog,
      moon: M.norm([-.30, .30, -1]),
      day: 1 - ss(0, .6, n), dusk: ss(.15, .5, n) * (1 - ss(.5, .85, n)),
      expo: mix(mix(.8, .92, a), 1.3, b), bloom: mix(mix(.25, .35, a), .55, b), thr: mix(mix(2.2, 2.4, a), 1.3, b),
      tint: lin(mix3([1, .92, .8], [1, .62, .3], a))
    };
  }

  function setCommon(prog, amb, camPos) {
    const gl = S.gl, u = prog.u;
    u.uTime && gl.uniform1f(u.uTime, S.time); u.uNight && gl.uniform1f(u.uNight, S.night);
    u.uDay && gl.uniform1f(u.uDay, amb.day); u.uDusk && gl.uniform1f(u.uDusk, amb.dusk);
    u.uSunVis && gl.uniform1f(u.uSunVis, amb.sunVis); u.uEnc && gl.uniform1f(u.uEnc, G.enc);
    u.uSunDir && gl.uniform3fv(u.uSunDir, amb.sun); u.uSunCol && gl.uniform3fv(u.uSunCol, amb.sunCol);
    u.uZen && gl.uniform3fv(u.uZen, amb.zen); u.uMid && gl.uniform3fv(u.uMid, amb.mid);
    u.uHor && gl.uniform3fv(u.uHor, amb.hor); u.uMoonDir && gl.uniform3fv(u.uMoonDir, amb.moon);
    u.uFog && gl.uniform3fv(u.uFog, amb.fog); u.uCamPos && gl.uniform3fv(u.uCamPos, camPos);
    u.uShadow && gl.uniform1i(u.uShadow, 0);
    u.uShadowOn && gl.uniform1f(u.uShadowOn, amb.sunVis > .01 ? 1 : 0);
    u.uShTexel && gl.uniform1f(u.uShTexel, 1 / G.shSize);
    u.uLightVP && gl.uniformMatrix4fv(u.uLightVP, false, G.lightVP);
  }

  // caméra du site (suit le défilement) ou plan imposé par le film
  function camera(aspect, mirror) {
    let pos, tgt, fov, roll = 0;
    const portrait = aspect < 1;
    if (S.shot) {
      pos = S.shot.pos; tgt = S.shot.tgt; fov = (S.shot.fov || 45) * (portrait ? 1.35 : 1); roll = S.shot.roll || 0;
    } else {
      const s = ss(0, 1, S.scroll);
      // vue le long de la plage, vers les tours, soleil couchant derrière la ville
      pos = [mix(-700, -420, s) + S.cam[0] * 4, mix(7, 38, s) - S.cam[1] * 1.5, mix(-150, -140, s)];
      tgt = [mix(200, 420, s) + S.cam[0] * 30, mix(34, 70, s) - S.cam[1] * 10, mix(portrait ? -420 : -360, -520, s)];
      fov = portrait ? 62 : 40;
    }
    const proj = M.persp(fov * Math.PI / 180, aspect, .5, 12000);
    const fwd = M.norm([tgt[0] - pos[0], tgt[1] - pos[1], tgt[2] - pos[2]]);
    const right = M.norm(M.cross(fwd, [0, 1, 0]));
    const up0 = M.cross(right, fwd);
    let up = [0, 1, 0];
    if (roll) up = M.norm(up0.map((v, i) => v * Math.cos(roll) + right[i] * Math.sin(roll)));
    const P = mirror ? [pos[0], -pos[1], pos[2]] : pos;
    const T = mirror ? [tgt[0], -tgt[1], tgt[2]] : tgt;
    const U = mirror ? [up[0], up[1], up[2]] : up;
    return { pos: P, vp: M.mul(proj, M.look(P, T, U)), fwd };
  }

  function drawScene(cam, amb, target, mirror) {
    const gl = S.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.msfb || target.fb);
    gl.viewport(0, 0, target.w, target.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.shTex);
    const clip = mirror ? 1 : 0;

    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND);
    gl.useProgram(G.sky.p); setCommon(G.sky, amb, cam.pos);
    gl.uniformMatrix4fv(G.sky.u.uInvVP, false, M.inv(cam.vp));
    gl.bindVertexArray(G.fsVao); gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.useProgram(G.bld.p); setCommon(G.bld, amb, cam.pos);
    gl.uniformMatrix4fv(G.bld.u.uVP, false, cam.vp);
    gl.uniform1f(G.bld.u.uClip, clip);
    gl.uniform1f(G.bld.u.uCyl, 0);
    gl.bindVertexArray(G.bldVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, G.bldCount);
    if (G.cylCount) { gl.uniform1f(G.bld.u.uCyl, 1); gl.bindVertexArray(G.cylVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, G.cylVerts, G.cylCount); }
    gl.disable(gl.CULL_FACE);

    gl.useProgram(G.sand.p); setCommon(G.sand, amb, cam.pos);
    gl.uniformMatrix4fv(G.sand.u.uVP, false, cam.vp); gl.uniform1f(G.sand.u.uClip, clip);
    gl.bindVertexArray(G.sandVao); gl.drawArrays(gl.TRIANGLES, 0, G.sandVerts);

    for (const [prog, va, n, inst] of [[G.mesh, G.meshVao, G.meshCount, 0], [G.mover, G.carVao, G.carVerts, G.carCount], [G.mover, G.boatVao, G.boatVerts, G.boatCount],
      [G.people, G.peopleVao, G.personVerts, G.peopleCount], [G.bird, G.birdVao, G.birdVerts, G.birdCount]]) {
      if (mirror && (prog === G.people || prog === G.bird)) continue;     // reflets inutiles pour les petits éléments
      gl.useProgram(prog.p); setCommon(prog, amb, cam.pos);
      gl.uniformMatrix4fv(prog.u.uVP, false, cam.vp); gl.uniform1f(prog.u.uClip, clip);
      gl.bindVertexArray(va);
      if (inst) gl.drawArraysInstanced(gl.TRIANGLES, 0, n, inst); else gl.drawArrays(gl.TRIANGLES, 0, n);
    }

    if (!mirror) {
      gl.useProgram(G.water.p); setCommon(G.water, amb, cam.pos);
      gl.uniformMatrix4fv(G.water.u.uVP, false, cam.vp);
      gl.uniformMatrix4fv(G.water.u.uReflVP, false, G.reflVP);
      gl.uniform4fv(G.water.u.uBoats, G.boatU); gl.uniform1i(G.water.u.uBoatN, G.boatCount);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.refl.tex); gl.uniform1i(G.water.u.uRefl, 1);
      gl.bindVertexArray(G.waterVao); gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(G.pts.p);
    gl.uniformMatrix4fv(G.pts.u.uVP, false, cam.vp); gl.uniform3fv(G.pts.u.uCamPos, cam.pos);
    gl.uniform1f(G.pts.u.uPx, target.h / 900 * 60); gl.uniform1f(G.pts.u.uTime, S.time);
    gl.uniform1f(G.pts.u.uNight, S.night); gl.uniform1f(G.pts.u.uEnc, G.enc); gl.uniform1f(G.pts.u.uClip, clip);
    gl.bindVertexArray(G.ptsVao); gl.drawArrays(gl.POINTS, 0, G.ptsCount);
    gl.disable(gl.BLEND); gl.depthMask(true);

    if (target.msfb) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target.msfb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.fb);
      gl.blitFramebuffer(0, 0, target.w, target.h, 0, 0, target.w, target.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
  }

  function drawShadows(amb) {
    const gl = S.gl;
    const L = amb.sun[1] < .07 ? M.norm([amb.sun[0], .07, amb.sun[2]]) : amb.sun;
    const c = [650, 0, -900];
    const eye = [c[0] + L[0] * 3000, c[1] + L[1] * 3000, c[2] + L[2] * 3000];
    const view = M.look(eye, c, Math.abs(L[1]) > .98 ? [0, 0, 1] : [0, 1, 0]);
    // cadrage serré sur la ville et la plage
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (const x of [-700, 2000]) for (const y of [-2, 330]) for (const z of [-1900, -120]) {
      const p = M.tx(view, [x, y, z, 1]);
      for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p[i]); mx[i] = Math.max(mx[i], p[i]); }
    }
    G.lightVP = M.mul(M.ortho(mn[0], mx[0], mn[1], mx[1], -mx[2] - 50, -mn[2] + 50), view);
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.shFb);
    gl.viewport(0, 0, G.shSize, G.shSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
    gl.useProgram(G.dep.p);
    gl.uniformMatrix4fv(G.dep.u.uVP, false, G.lightVP);
    gl.uniformMatrix4fv(G.dep.u.uLightVP, false, G.lightVP);
    gl.bindVertexArray(G.bldVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, G.bldCount);
    if (G.cylCount) { gl.bindVertexArray(G.cylVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, G.cylVerts, G.cylCount); }
    gl.useProgram(G.meshDep.p);
    gl.uniformMatrix4fv(G.meshDep.u.uVP, false, G.lightVP);
    G.meshDep.u.uTime && gl.uniform1f(G.meshDep.u.uTime, S.time);
    gl.bindVertexArray(G.meshVao); gl.drawArrays(gl.TRIANGLES, 0, G.meshCount);
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  function pass(prog, src, dst, setU) {
    const gl = S.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : null);
    gl.viewport(0, 0, dst ? dst.w : S.canvas.width, dst ? dst.h : S.canvas.height);
    gl.useProgram(prog.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex); gl.uniform1i(prog.u.uTex ?? prog.u.uScene, 0);
    prog.u.uTexel && gl.uniform2f(prog.u.uTexel, 1 / src.w, 1 / src.h);
    setU && setU(prog.u);
    gl.bindVertexArray(G.fsVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function render() {
    const gl = S.gl, c = S.canvas, aspect = c.width / c.height;
    const amb = ambiance(S.night);
    if (Math.abs(S.night - S.shadowNight) > .004 || !G.lightVP) { drawShadows(amb); S.shadowNight = S.night; }

    // positions des bateaux pour les sillages (même formule que dans le shader)
    G.boatU = G.boatU || new Float32Array(32);
    const bl = G.city.boatList;
    for (let i = 0; i < bl.length && i < 8; i++) {
      const [x0, z, sp, sc] = bl[i];
      G.boatU.set([gmod(x0 + sp * S.time + 1700, 3400) - 1700 + Math.sign(sp) * 4 * sc, z, sp, 6 * sc], i * 4);
    }

    const refl = camera(aspect, true), main = camera(aspect, false);
    G.reflVP = refl.vp;
    drawScene(refl, amb, G.refl, true);
    drawScene(main, amb, G.main, false);

    gl.disable(gl.DEPTH_TEST);
    pass(G.bright, G.main, G.bloom[0], u => { gl.uniform1f(u.uEnc, G.enc); gl.uniform1f(u.uThr, amb.thr); });
    // soleil à l'écran ?
    const sp = M.tx(main.vp, [main.pos[0] + amb.sun[0] * 5000, main.pos[1] + amb.sun[1] * 5000, main.pos[2] + amb.sun[2] * 5000, 1]);
    let sun = [.5, 2], flare = 0;
    if (sp[3] > 0) {
      sun = [sp[0] / sp[3] * .5 + .5, sp[1] / sp[3] * .5 + .5];
      const edge = Math.min(sun[0], 1 - sun[0], sun[1], 1 - sun[1]);
      flare = amb.sunVis * ss(-.15, .12, edge) * (1 - S.night * .9) * (1 - S.dim);
    }
    if (flare > .001) pass(G.rays, G.bloom[0], G.raysT, u => { gl.uniform2f(u.uSun, sun[0], sun[1]); gl.uniform1f(u.uEnc, G.enc); });
    for (let i = 1; i < G.bloom.length; i++) pass(G.down, G.bloom[i - 1], G.bloom[i]);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = G.bloom.length - 1; i > 0; i--) pass(G.up, G.bloom[i], G.bloom[i - 1]);
    gl.disable(gl.BLEND);

    gl.useProgram(G.final.p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.bloom[0].tex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, G.raysT.tex);
    pass(G.final, G.main, null, u => {
      gl.uniform1i(u.uBloom, 1); gl.uniform1i(u.uRays, 2); gl.uniform1f(u.uEnc, G.enc); gl.uniform1f(u.uExpo, amb.expo);
      gl.uniform1f(u.uBloomK, amb.bloom); gl.uniform1f(u.uDim, S.dim); gl.uniform1f(u.uTime, S.time);
      gl.uniform1f(u.uNight, S.night); gl.uniform3fv(u.uDimCol, S.dimCol); gl.uniform2f(u.uRes, c.width, c.height);
      gl.uniform2f(u.uSun, sun[0], sun[1]); gl.uniform1f(u.uRaysK, flare * .55); gl.uniform1f(u.uFlare, flare);
      gl.uniform3fv(u.uSunTint, amb.tint); gl.uniform1f(u.uAspect, aspect); gl.uniform1f(u.uGrain, S.shot ? .018 : .01);
    });
  }

  /* ---------------------------------------------------------------
     Boucle, redimensionnement, API publique
     --------------------------------------------------------------- */
  function resize() {
    const c = S.canvas, w = innerWidth, h = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, S.mobile ? 1.6 : 2);
    const cap = Math.min(1, Math.sqrt((S.mobile ? 1.6e6 : 3.6e6) / (w * h * dpr * dpr)));
    const k = dpr * cap * S.scale;
    const W = Math.max(64, Math.round(w * k)), H = Math.max(64, Math.round(h * k));
    if (c.width === W && c.height === H && G.main) return;
    c.width = W; c.height = H;
    allocTargets();
  }

  function frame(now) {
    if (!S.running) return;
    requestAnimationFrame(frame);
    if (S.dim > .6 && !S.shot && now - S.last < 32) return;
    const dt = now - S.last; S.last = now;
    const k = Math.min(1, (now - S.t0) / S.dur);
    const e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    S.night = S.from + (S.to - S.from) * e;
    const f = 1 - Math.exp(-Math.min(dt || 16, 64) / 120);
    S.dim += (S.dimTo - S.dim) * f;
    for (let i = 0; i < 3; i++) S.dimCol[i] += (S.dimColTo[i] - S.dimCol[i]) * f;
    S.cam[0] += (S.camTo[0] - S.cam[0]) * f * .6;
    S.cam[1] += (S.camTo[1] - S.cam[1]) * f * .6;
    S.time = S.still ? 20 : now / 1000;
    render();
    if (dt > 0 && dt < 250 && S.dim < .6) {
      S.frames.push(dt);
      if (S.frames.length >= 40) {
        const avg = S.frames.reduce((a, b) => a + b) / S.frames.length;
        S.frames = [];
        const prev = S.scale;
        if (avg > 21 && S.scale > .55) S.scale = Math.max(.55, S.scale - .1);
        else if (avg < 13.5 && S.scale < 1) S.scale = Math.min(1, S.scale + .05);
        if (prev !== S.scale) resize();
      }
    }
  }

  function init(canvas, opts = {}) {
    S.mobile = matchMedia("(hover: none), (max-width: 760px)").matches;
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: !!opts.preserve });
    const fallback = () => {
      if (!window.WorldLite) return false;
      S.lite = true;
      const fresh = canvas.cloneNode(); canvas.replaceWith(fresh);
      return WorldLite.init(fresh, opts);
    };
    if (!gl) return fallback();
    try {
      Object.assign(S, { gl, canvas, still: !!opts.still });
      setup(gl);
      S.night = S.from = S.to = opts.night ?? 1;
      resize();
      S.time = 0; render();
      const err = gl.getError();
      if (err) throw new Error("erreur WebGL " + err);
    } catch (e) {
      console.warn("Scène 3D indisponible, version légère :", e.message);
      return fallback();
    }
    addEventListener("resize", resize);
    canvas.addEventListener("webglcontextlost", ev => { ev.preventDefault(); S.running = false; });
    S.running = true;
    requestAnimationFrame(frame);
    return true;
  }

  window.World = {
    init,
    setNight(v, animate = true) {
      if (S.lite) return WorldLite.setNight(v, animate);
      S.from = S.night; S.to = v; S.t0 = performance.now(); S.dur = animate ? 2800 : 1;
      if (!animate) S.night = S.from = v;
    },
    set(o) {
      if (S.lite) return WorldLite.set(o);
      if ("scroll" in o) S.scroll = o.scroll;
      if ("dim" in o) S.dimTo = o.dim;
      if ("dimColor" in o) S.dimColTo = o.dimColor.slice();
      if ("cam" in o) S.camTo = o.cam.slice();
    },
    snapDim() {
      if (S.lite) return WorldLite.snapDim();
      S.dim = S.dimTo; S.dimCol = S.dimColTo.slice();
    },
    // plan de caméra imposé (film d'intro) ; null rend la main au site
    shot(s) { if (!S.lite) S.shot = s; },
    lite: () => S.lite,
    info() {
      if (S.lite || !G.city) return null;
      return { towers: G.city.towers.slice(0, 12), shore: SHORE, sandY };
    }
  };
})();
