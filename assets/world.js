/* =====================================================================
   VICE — scène 3D temps réel en WebGL2, sans aucune bibliothèque
   Ville en 3D (front de mer art déco, gratte-ciel), palmiers, océan avec
   vrais reflets, ciel et nuages, ombres du soleil, néons, halos (bloom).
   API : World.init(canvas) · World.setNight(0..1, animé?) · World.set({scroll, dim, dimColor, cam})
   Si WebGL2 n'est pas disponible, la version légère (world-lite.js) prend le relais.
   ===================================================================== */
(() => {
  "use strict";

  /* ---------------------------------------------------------------
     GLSL commun : bruit, ciel, brouillard
     --------------------------------------------------------------- */
  const COMMON = `
precision highp float;
precision highp sampler2DShadow;
uniform float uTime, uNight, uDay, uDusk, uSunVis, uEnc;
uniform vec3 uSunDir, uSunCol, uZen, uMid, uHor, uMoonDir, uCamPos, uFog;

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
    // nuages : couche déformée, éclairée par le soleil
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
    // étoiles
    vec2 sp = vec2(atan(d.x, -d.z), asin(e)) * 260.;
    float s = hash(floor(sp));
    float star = smoothstep(.35, .0, length(fract(sp) - .5)) * step(.9975, s);
    c += star * (.5 + .5 * sin(uTime * 2.1 + s * 80.)) * smoothstep(.04, .3, e) * smoothstep(.6, 1., uNight) * (1. - dens) * 1.6;
    // lune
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
  float f = 1. - exp(-dist * mix(mix(.00013, .00028, smoothstep(0., .5, uNight)), .00034, smoothstep(.5, 1., uNight)));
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

  /* ---------- bâtiments (instanciés) ---------- */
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
  vSh = uLightVP * vec4(p + aNor * .6, 1.);
  gl_Position = uVP * vec4(p, 1.);
}`;
  const BLD_FS = `#version 300 es
${COMMON}
uniform sampler2DShadow uShadow;
uniform float uShadowOn, uClip;
in vec3 vP; in vec3 vN; in vec3 vL; in vec4 vSh;
flat in vec4 vA; flat in vec4 vB;
out vec4 o;

vec3 pastel(float s){
  float k = floor(s * 6.);
  vec3 c = k < 1. ? vec3(.96,.74,.78) : k < 2. ? vec3(.70,.90,.84) : k < 3. ? vec3(.98,.91,.76)
         : k < 4. ? vec3(.78,.84,.94) : k < 5. ? vec3(.97,.97,.95) : vec3(.98,.80,.62);
  return pow(c, vec3(2.2));
}
float shadowAt(){
  if (uShadowOn < .5) return 1.;
  vec3 s = vSh.xyz / vSh.w * .5 + .5;
  if (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1.) return 1.;
  float t = 0., px = 1. / 2048.;
  t += texture(uShadow, vec3(s.xy + vec2(-px, -px), s.z));
  t += texture(uShadow, vec3(s.xy + vec2( px, -px), s.z));
  t += texture(uShadow, vec3(s.xy + vec2(-px,  px), s.z));
  t += texture(uShadow, vec3(s.xy + vec2( px,  px), s.z));
  return t * .25;
}
void main(){
  if (uClip > .5 && vP.y < 0.) discard;
  vec3 N = normalize(vN), P = vP;
  float base = vB.x, H = vB.y, seed = vB.z, type = vB.w;
  vec3 V = normalize(uCamPos - P);
  bool side = abs(N.y) < .5;
  float u = abs(N.x) > .5 ? P.z : P.x;
  float h = P.y - base;

  vec3 alb; float glass = 0.;
  if (type < .5){ alb = mix(vec3(.008,.025,.05), vec3(.02,.05,.08), hash1(seed)); glass = 1.; }
  else if (type < 1.5) alb = pastel(hash1(seed * 1.7));
  else if (type < 2.5) alb = pow(mix(vec3(.40,.42,.46), vec3(.72,.69,.63), hash1(seed * 3.1)), vec3(2.2));
  else if (type < 3.5) alb = vec3(.035, .034, .038);
  else alb = vec3(.06);

  // fenêtres : grille en coordonnées monde, adoucie selon la distance (pas de moiré)
  vec2 cs = glass > .5 ? vec2(1.5, 3.6) : type < 1.5 ? vec2(3.2, 3.4) : vec2(2.6, 3.3);
  vec2 g = vec2(u, h) / cs + vec2(hash1(seed) * 7., 0.);
  vec2 cell = floor(g), f = fract(g), aa = fwidth(g) * 1.5;
  float win;
  if (glass > .5) win = smoothstep(.05, .05 + aa.x, f.x) * smoothstep(.95, .95 - aa.x, f.x) * smoothstep(.10, .10 + aa.y, f.y) * smoothstep(.93, .93 - aa.y, f.y);
  else win = smoothstep(.16, .16 + aa.x, f.x) * smoothstep(.84, .84 - aa.x, f.x) * smoothstep(.24, .24 + aa.y, f.y) * smoothstep(.84, .84 - aa.y, f.y);
  float lod = smoothstep(.25, .85, max(aa.x, aa.y));
  float lodY = smoothstep(.35, .9, aa.y);
  win = mix(win, glass > .5 ? .78 : .42, lod);
  if (!side || type > 2.5 || h < 3.) win = 0.;

  float sh = shadowAt();
  float ndl = max(dot(N, uSunDir), 0.) * sh * uSunVis;
  vec3 amb = mix(uHor, uZen, N.y * .5 + .5) * .16 + uFog * .06;
  float ao = mix(.35, 1., smoothstep(0., 28., P.y)) * mix(.8, 1., smoothstep(0., 6., h));
  vec3 wall = alb * (uSunCol * ndl * 2.4 + amb) * ao;

  vec3 R = reflect(-V, N);
  float fr = .04 + .96 * pow(1. - max(dot(N, V), 0.), 5.);
  vec3 env = skyColor(normalize(vec3(R.x, max(R.y, .02), R.z)), false);
  vec3 spec = uSunCol * pow(max(dot(R, uSunDir), 0.), 220.) * 14. * sh * uSunVis;
  vec3 glassCol = alb * amb * 1.2 + env * mix(.16, .8, fr) * mix(vec3(.42, .62, .85), vec3(1.), uNight) + spec;
  vec3 col = mix(wall, glassCol, glass > .5 ? mix(.55, 1., win) : win * .8);
  if (type > .5 && type < 1.5 && side){
    // corniches horizontales art déco
    float band = smoothstep(.35, .15, abs(fract(h / 6.8) - .5) * 2. - .82);
    col = mix(col, col * 1.18, band * (1. - win));
  }

  // éclairage intérieur, de plus en plus présent en soirée
  float litFrac = mix(.0, .4, smoothstep(.3, .9, uNight)) + .03 * uDusk;
  float on = step(hash(cell + seed * 13.1), litFrac);
  vec3 wc = mix(vec3(1., .62, .32), vec3(.62, .78, 1.), step(.7, hash(cell + 3.7)));
  float br = .5 + .9 * hash(cell * 1.7 + seed);
  // de loin : on garde des étages allumés ou éteints plutôt qu'une façade uniforme
  float bx = floor(g.x / 3.);
  float farOn = step(hash(vec2(bx * .73 + seed, cell.y * 1.37)), litFrac) * (.3 + .7 * hash(vec2(bx + cell.y * 3.1, seed * 1.9)));
  float far = mix(farOn * .3, litFrac * .12, lodY);
  float emis = mix(on * br, far, lod) * win;
  col += wc * emis * 2.;

  // néons : liseré sous le toit, arêtes verticales sur l'art déco
  if (side && (type > .5 && type < 1.5 || hash1(seed * 5.3) > .72) && type < 2.5){
    vec3 nc = hash1(seed * 9.7) > .5 ? vec3(1., .04, .42) : vec3(.0, .75, 1.);
    float top = base + H - P.y;
    float band = smoothstep(.40, .12, abs(top - 1.)) ;
    float cd = abs(N.x) > .5 ? (.5 - abs(vL.z)) * vA.w : (.5 - abs(vL.x)) * vA.z;
    float vert = smoothstep(.45, .12, cd) * step(.45, hash1(seed * 2.3)) * step(.5, type) * step(type, 1.5);
    float nf = smoothstep(.35, .85, uNight) + .08 * uDusk;
    col += nc * (band + vert * .7) * 7. * nf;
  }
  if (type > 2.5 && type < 3.5){
    // quai et rues : petites flaques de lumière la nuit
    vec2 q = P.xz / 24.;
    float pool = smoothstep(.5, .0, length(fract(q) - .5)) * smoothstep(.3, 1., uNight);
    col += vec3(1., .55, .25) * pool * .08 * step(.5, N.y);
    if (side) col = alb * 3. * (amb + uSunCol * ndl) + vec3(1., .5, .2) * .03 * uNight;
  }
  if (!side && type < 2.5) col *= .75;
  if (type > 3.5) col = vec3(.03);

  col = fogged(col, P);
  o = vec4(col * uEnc, 1.);
}`;

  const DEPTH_FS = `#version 300 es
precision mediump float; out vec4 o; void main(){ o = vec4(1.); }`;

  /* ---------- palmiers (maillage) ---------- */
  const MESH_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec4 aCol;  // couleur + poids du vent
uniform mat4 uVP; uniform float uTime;
out vec3 vP; out vec3 vN; out vec4 vC;
void main(){
  vec3 p = aPos;
  float w = aCol.a;
  p.x += sin(uTime * 1.2 + aPos.x * .05 + aPos.z * .03) * .45 * w;
  p.z += cos(uTime * 1.0 + aPos.x * .04) * .30 * w;
  p.y -= (.5 + .5 * sin(uTime * 1.6 + aPos.x * .1)) * .25 * w;
  vP = p; vN = aNor; vC = aCol;
  gl_Position = uVP * vec4(p, 1.);
}`;
  const MESH_FS = `#version 300 es
${COMMON}
uniform float uClip;
in vec3 vP; in vec3 vN; in vec4 vC; out vec4 o;
void main(){
  if (uClip > .5 && vP.y < 0.) discard;
  vec3 V = normalize(uCamPos - vP);
  vec3 N = normalize(vN); if (dot(N, V) < 0.) N = -N;
  float ndl = max(dot(N, uSunDir), 0.) * uSunVis;
  vec3 amb = mix(uHor, uZen, N.y * .5 + .5) * .16 + uFog * .05;
  vec3 alb = pow(vC.rgb, vec3(2.2));
  vec3 col = alb * (uSunCol * ndl * 2.2 + amb);
  float trans = pow(max(dot(-V, uSunDir), 0.), 5.) * uSunVis * vC.a;
  col += alb * uSunCol * trans * 2.2;
  col += vec3(1., .5, .22) * .05 * uNight * exp(-(vP.y - .6) * .25);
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
  // micro-rides animées
  float e = .5, n0 = fbm(x * .35 + uTime * .12);
  vec2 m = vec2(fbm((x + vec2(e, 0.)) * .35 + uTime * .12) - n0, fbm((x + vec2(0., e)) * .35 + uTime * .12) - n0) / e;
  g += m * .55 * exp(-dist * .004);
  return g;
}
void main(){
  vec3 dv = vP - uCamPos; float dist = length(dv);
  vec3 V = -dv / dist;
  vec2 g = waves(vP.xz, dist);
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
  vec3 col = mix(deep, refl, clamp(fres * 1.05, 0., 1.));
  vec3 Hs = normalize(uSunDir + V);
  float sp = pow(max(dot(N, Hs), 0.), 1200.) * 60. + pow(max(dot(N, Hs), 0.), 160.) * 1.6;
  col += uSunCol * sp * uSunVis;
  vec3 Hm = normalize(uMoonDir + V);
  col += vec3(.7, .78, 1.) * pow(max(dot(N, Hm), 0.), 2500.) * 4. * smoothstep(.6, 1., uNight);
  col = fogged(col, vP);
  o = vec4(col * uEnc, 1.);
}`;

  /* ---------- lumières ponctuelles (lampadaires, voitures, balises) ---------- */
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
  k *= exp(-d * .00035);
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
  float l = max(c.r, max(c.g, c.b));
  float soft = clamp(l - uThr + .5, 0., 1.); soft = soft * soft * .5;
  float w = max(soft, l - uThr) / max(l, 1e-4);
  o = vec4(c * w * uEnc, 1.);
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
  const FINAL_FS = `#version 300 es
precision highp float;
uniform sampler2D uScene, uBloom;
uniform float uEnc, uExpo, uBloomK, uDim, uTime, uNight;
uniform vec3 uDimCol;
uniform vec2 uRes;
in vec2 vUv; out vec4 o;
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec3 c = texture(uScene, vUv).rgb / uEnc;
  vec3 b = texture(uBloom, vUv).rgb / uEnc;
  c += b * uBloomK;
  c = aces(c * uExpo);
  c = pow(c, vec3(1. / 2.2));
  float l = dot(c, vec3(.2126, .7152, .0722));
  c = mix(vec3(l), c, 1.1);
  c = mix(c, c * vec3(1.03, .98, 1.05), smoothstep(.4, 1., uNight) * .5);
  float v = length((vUv - .5) * vec2(1., .9));
  c *= 1. - .38 * smoothstep(.38, .95, v);
  c += (h(gl_FragCoord.xy + fract(uTime * 7.3) * 371.) - .5) * .028;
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

  /* ---------------------------------------------------------------
     Génération de la ville (graine fixe : toujours la même skyline)
     --------------------------------------------------------------- */
  function rng(seed) {
    return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const SHORE = -250;

  function buildCity(light) {
    const R = rng(1986);
    const A = [], B = [], P = [];   // instances + lumières
    const add = (x, z, w, d, base, h, seed, type) => { A.push(x, z, w, d); B.push(base, h, seed, type); };
    const light3 = (x, y, z, col, k, size, blink = 0, phase = 0, speed = 0) => P.push(x, y, z, ...col, k, size, blink, phase, speed);

    add(900, SHORE - 1100, 4200, 2200, -3, 3.6, 0, 3);            // quai et sol de la ville (dessus à y = 0.6)
    add(-2300, -3600, 2600, 600, -3, 3.4, 0, 3);                  // rive lointaine à gauche

    // 1er rang : front de mer art déco (façon Ocean Drive)
    let x = -150;
    while (x < 1700) {
      const w = 16 + R() * 22, d = 14 + R() * 10, h = 10 + R() * 18 + (R() < .22 ? 12 : 0), s = R() * 1000;
      const z = SHORE - 14 - d / 2;
      add(x + w / 2, z, w, d, .6, h, s, 1);
      if (R() < .5) add(x + w / 2 + (R() - .5) * w * .2, z - d * .1, w * (.3 + R() * .3), d * .5, .6 + h, 3 + R() * 6, s, 1);
      x += w + 3 + R() * 7;
    }

    // îlots de la ville, deux quartiers d'affaires
    const dens = (x, z) => Math.max(
      Math.exp(-(((x - 360) / 190) ** 2 + ((z + 650) / 210) ** 2)),
      .75 * Math.exp(-(((x - 1000) / 170) ** 2 + ((z + 980) / 190) ** 2)),
      .35 * Math.exp(-(((x + 20) / 140) ** 2 + ((z + 520) / 140) ** 2)));
    const step = 48;
    for (let bx = -170; bx < 1800; bx += step) for (let bz = SHORE - 60; bz > -1800; bz -= step) {
      const dd = dens(bx + step / 2, bz - step / 2);
      if (light && dd < .08 && R() < .5) continue;
      const n = dd > .5 ? 1 + (R() * 2 | 0) : 1 + (R() * 3 | 0);
      const lot = step - 10;
      for (let i = 0; i < n; i++) {
        const w = n === 1 ? lot * (.65 + R() * .35) : lot / n * (.8 + R() * .2);
        const d = lot * (.55 + R() * .45);
        const cx = bx + 5 + (n === 1 ? lot / 2 : lot / n * (i + .5)), cz = bz - 5 - lot / 2 + (R() - .5) * (lot - d);
        let h = 9 + R() * 22 + dd * (40 + R() ** 1.6 * 230);
        if (R() < .04 && dd > .3) h *= 1.35;
        const s = R() * 1000;
        const type = h > 70 ? (R() < .6 ? 0 : 2) : (R() < .45 ? 1 : 2);
        add(cx, cz, w, d, .6, h, s, type);
        let top = .6 + h, ww = w, wd = d;
        if (h > 60) {                                            // retraits successifs en haut des tours
          const k = 1 + (R() * 2 | 0);
          for (let j = 0; j < k; j++) {
            ww *= .68 + R() * .18; wd *= .68 + R() * .18;
            const hh = h * (.08 + R() * .12);
            add(cx, cz, ww, wd, top, hh, s, type); top += hh;
          }
        }
        if (h > 140) {
          const ah = 10 + R() * 25;
          add(cx, cz, 1.1, 1.1, top, ah, s, 4);
          light3(cx, top + ah, cz, [1, .08, .05], -3.2, 26, .7, R(), 0);
        } else if (h > 90) light3(cx, top + .5, cz, [1, .1, .06], -2.2, 20, .5, R(), 0);
      }
    }

    // rive lointaine : silhouettes basses dans la brume
    for (let i = 0; i < 60; i++) add(-3400 + i * 40 + R() * 20, -3550 - R() * 200, 20 + R() * 30, 30 + R() * 30, .4, 8 + R() * 40, R() * 1000, 2);

    // lampadaires du front de mer
    for (let lx = -150; lx < 1700; lx += 21) light3(lx, 7.5, SHORE - 3, [1, .62, .28], 2.2, 30);
    // voitures sur le boulevard (phares blancs dans un sens, feux rouges dans l'autre)
    for (let i = 0; i < (light ? 40 : 80); i++) {
      light3(-1700 + R() * 3400, 1.4, SHORE - 7, [1, .92, .78], 2.6, 22, 0, 0, 10 + R() * 6);
      light3(-1700 + R() * 3400, 1.4, SHORE - 10, [1, .05, .03], 2.0, 18, 0, 0, -(9 + R() * 6));
    }
    // bateaux au large
    for (let i = 0; i < 9; i++) {
      const bx = -900 + R() * 1800, bz = -60 - R() * 170, sp = (R() - .5) * 4;
      light3(bx, 3, bz, [1, .95, .85], 2.2, 22, 0, 0, sp);
      light3(bx + 4, 2, bz, R() < .5 ? [.1, 1, .25] : [1, .1, .1], 1.6, 16, 0, 0, sp);
    }
    // hélicoptère
    light3(-400, 170, -380, [1, .1, .08], -4, 30, 1.1, 0, 14);
    light3(-394, 170, -380, [1, 1, 1], -4, 26, .9, .4, 14);
    return { A: new Float32Array(A), B: new Float32Array(B), P: new Float32Array(P), count: A.length / 4 };
  }

  function buildPalms() {
    const R = rng(77);
    const v = [];   // x y z  nx ny nz  r g b w
    const tri = (a, b, c, n, col, w) => { for (const p of [a, b, c]) v.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], p[3] ?? w); };
    for (let x = -140; x < 1700; x += 17 + R() * 16) {
      const bx = x, bz = SHORE - 1.5 - R() * 3, h = 10 + R() * 7;
      const lean = [(R() - .5) * .35, (R() - .5) * .2];
      const at = t => [bx + lean[0] * h * t * t, .6 + h * t, bz + lean[1] * h * t * t];
      const trunk = [.44, .38, .3];
      const S = 6, K = 5;
      for (let i = 0; i < S; i++) {
        const t0 = i / S, t1 = (i + 1) / S, p0 = at(t0), p1 = at(t1), r0 = .42 * (1 - .4 * t0), r1 = .42 * (1 - .4 * t1);
        for (let k = 0; k < K; k++) {
          const a0 = k / K * Math.PI * 2, a1 = (k + 1) / K * Math.PI * 2;
          const q = (p, r, a) => [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r, 0];
          const n = [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)];
          tri(q(p0, r0, a0), q(p0, r0, a1), q(p1, r1, a1), n, trunk, 0);
          tri(q(p0, r0, a0), q(p1, r1, a1), q(p1, r1, a0), n, trunk, 0);
        }
      }
      const top = at(1);
      const F = 9 + (R() * 3 | 0);
      for (let f = 0; f < F; f++) {
        const ang = f / F * Math.PI * 2 + R() * .4, L = 5.5 + R() * 2.5, up = .5 + R() * .6;
        const dir = [Math.cos(ang), 0, Math.sin(ang)], side = [-dir[2], 0, dir[0]];
        const col = [.14 + R() * .05, .26 + R() * .08, .12];
        const seg = 6; let prev = null;
        for (let s = 0; s <= seg; s++) {
          const t = s / seg;
          const c = [top[0] + dir[0] * L * t, top[1] + (up * t - 1.9 * t * t) * L * .55, top[2] + dir[2] * L * t];
          const wd = L * .17 * Math.pow(Math.sin(Math.PI * Math.min(t * 1.1, 1)), .7) + .05;
          const l = [c[0] + side[0] * wd, c[1] - .15 * wd, c[2] + side[2] * wd, t], r = [c[0] - side[0] * wd, c[1] - .15 * wd, c[2] - side[2] * wd, t];
          const cc = [c[0], c[1] + .08, c[2], t];
          if (prev) {
            const n = [0, 1, 0];
            tri(prev.l, prev.c, cc, n, col); tri(prev.l, cc, l, n, col);
            tri(prev.c, prev.r, r, n, col); tri(prev.c, r, cc, n, col);
          }
          prev = { l, r, c: cc };
        }
      }
    }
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
    shadowNight: -1, mobile: false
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

  const G = {};   // ressources GPU

  function setup(gl) {
    const extF = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
    G.fmt = extF ? gl.RGBA16F : gl.RGBA8;
    G.enc = extF ? 1 : .25;
    gl.getExtension("OES_texture_float_linear");
    G.samples = Math.min(S.mobile ? 2 : 4, gl.getParameter(gl.MAX_SAMPLES) || 0);

    G.sky = program(gl, SKY_VS, SKY_FS);
    G.bld = program(gl, BLD_VS, BLD_FS);
    G.dep = program(gl, BLD_VS, DEPTH_FS);
    G.mesh = program(gl, MESH_VS, MESH_FS);
    G.water = program(gl, WATER_VS, WATER_FS);
    G.pts = program(gl, PTS_VS, PTS_FS);
    G.bright = program(gl, FS_VS, BRIGHT_FS);
    G.down = program(gl, FS_VS, DOWN_FS);
    G.up = program(gl, FS_VS, UP_FS);
    G.final = program(gl, FS_VS, FINAL_FS);

    // triangle plein écran
    G.fsVao = gl.createVertexArray(); gl.bindVertexArray(G.fsVao);
    const fsb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, fsb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // cube unité (base au sol) pour les bâtiments
    const faces = [
      [[1, 0, 0], [[.5, 0, .5], [.5, 0, -.5], [.5, 1, -.5], [.5, 1, .5]]],
      [[-1, 0, 0], [[-.5, 0, -.5], [-.5, 0, .5], [-.5, 1, .5], [-.5, 1, -.5]]],
      [[0, 0, 1], [[-.5, 0, .5], [.5, 0, .5], [.5, 1, .5], [-.5, 1, .5]]],
      [[0, 0, -1], [[.5, 0, -.5], [-.5, 0, -.5], [-.5, 1, -.5], [.5, 1, -.5]]],
      [[0, 1, 0], [[-.5, 1, .5], [.5, 1, .5], [.5, 1, -.5], [-.5, 1, -.5]]]
    ];
    const cv = [];
    for (const [n, q] of faces) for (const i of [0, 1, 2, 0, 2, 3]) cv.push(...q[i], ...n);
    const city = buildCity(S.mobile);
    G.bldCount = city.count;
    G.bldVao = gl.createVertexArray(); gl.bindVertexArray(G.bldVao);
    const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cv), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    const ia = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ia); gl.bufferData(gl.ARRAY_BUFFER, city.A, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(2, 1);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, city.B, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(3, 1);

    // palmiers
    const palms = buildPalms();
    G.meshCount = palms.length / 10;
    G.meshVao = gl.createVertexArray(); gl.bindVertexArray(G.meshVao);
    const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, palms, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);

    // océan : grand plan jusqu'à l'horizon
    G.waterVao = gl.createVertexArray(); gl.bindVertexArray(G.waterVao);
    const wb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, wb);
    const X = 9000, Z0 = 400, Z1 = -9000;
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-X, Z0, X, Z0, X, Z1, -X, Z0, X, Z1, -X, Z1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // lumières
    G.ptsCount = city.P.length / 11;
    G.ptsVao = gl.createVertexArray(); gl.bindVertexArray(G.ptsVao);
    const lb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.bufferData(gl.ARRAY_BUFFER, city.P, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 44, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 44, 28);
    gl.bindVertexArray(null);

    // carte d'ombres du soleil (recalculée seulement quand le soleil bouge)
    G.shSize = S.mobile ? 1024 : 2048;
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
    [G.main, G.refl, ...(G.bloom || [])].forEach(t => freeTarget(gl, t));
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
      else { gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(col); gl.deleteRenderbuffer(dep); G.samples = 0; }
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
    const Su = [[1, .96, .88], [1, .52, .22], [.9, .35, .3]];
    const pick = arr => lin(mix3(mix3(arr[0], arr[1], a), arr[2], b));
    const el = n < .5 ? mix(30, 3.5, ss(0, .5, n)) : mix(3.5, -14, ss(.5, .92, n));
    const az = (n < .5 ? mix(128, -14, ss(0, .5, n)) : mix(-14, -17, b)) * Math.PI / 180, e = el * Math.PI / 180;
    const sun = [Math.sin(az) * Math.cos(e), Math.sin(e), -Math.cos(az) * Math.cos(e)];
    const sunVis = ss(-3, 1.5, el);
    const sunCol = pick(Su).map(v => v * mix(1.9, 2.1, a) * sunVis);
    const fogNight = lin([.24, .075, .20]);
    const fog = mix3(pick(H).map(v => v * mix(1, .9, a)), fogNight, b);
    return {
      zen: pick(T), mid: pick(Mi), hor: pick(H), sun, sunCol, sunVis, fog,
      moon: M.norm([-.30, .30, -1]),
      day: 1 - ss(0, .6, n), dusk: ss(.15, .5, n) * (1 - ss(.5, .85, n)),
      expo: mix(mix(.82, .85, a), 1.5, b), bloom: mix(mix(.3, .42, a), .8, b), thr: mix(mix(1.8, 1.7, a), .85, b)
    };
  }

  function setCommon(prog, amb, camPos) {
    const gl = S.gl, u = prog.u;
    gl.uniform1f(u.uTime, S.time); gl.uniform1f(u.uNight, S.night);
    u.uDay && gl.uniform1f(u.uDay, amb.day); u.uDusk && gl.uniform1f(u.uDusk, amb.dusk);
    u.uSunVis && gl.uniform1f(u.uSunVis, amb.sunVis); gl.uniform1f(u.uEnc, G.enc);
    u.uSunDir && gl.uniform3fv(u.uSunDir, amb.sun); u.uSunCol && gl.uniform3fv(u.uSunCol, amb.sunCol);
    u.uZen && gl.uniform3fv(u.uZen, amb.zen); u.uMid && gl.uniform3fv(u.uMid, amb.mid);
    u.uHor && gl.uniform3fv(u.uHor, amb.hor); u.uMoonDir && gl.uniform3fv(u.uMoonDir, amb.moon);
    u.uFog && gl.uniform3fv(u.uFog, amb.fog); u.uCamPos && gl.uniform3fv(u.uCamPos, camPos);
  }

  function camera(aspect, mirror) {
    const s = ss(0, 1, S.scroll);
    const portrait = aspect < 1;
    const pos = [mix(-20, 20, s) + S.cam[0] * 6, mix(11, 46, s) - S.cam[1] * 3, mix(330, 120, s)];
    const tgt = [mix(portrait ? 20 : 95, 160, s) + S.cam[0] * 18, mix(34, 60, s) - S.cam[1] * 10, -420];
    const fov = (portrait ? 58 : 42) * Math.PI / 180;
    const proj = M.persp(fov, aspect, 1, 12000);
    const view = mirror ? M.look([pos[0], -pos[1], pos[2]], [tgt[0], -tgt[1], tgt[2]], [0, 1, 0]) : M.look(pos, tgt, [0, 1, 0]);
    return { pos: mirror ? [pos[0], -pos[1], pos[2]] : pos, vp: M.mul(proj, view) };
  }

  function drawScene(cam, amb, target, mirror) {
    const gl = S.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.msfb || target.fb);
    gl.viewport(0, 0, target.w, target.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // ciel
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND);
    gl.useProgram(G.sky.p); setCommon(G.sky, amb, cam.pos);
    gl.uniformMatrix4fv(G.sky.u.uInvVP, false, M.inv(cam.vp));
    gl.bindVertexArray(G.fsVao); gl.drawArrays(gl.TRIANGLES, 0, 3);

    // bâtiments
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.useProgram(G.bld.p); setCommon(G.bld, amb, cam.pos);
    gl.uniformMatrix4fv(G.bld.u.uVP, false, cam.vp);
    gl.uniformMatrix4fv(G.bld.u.uLightVP, false, G.lightVP);
    gl.uniform1f(G.bld.u.uShadowOn, amb.sunVis > .01 ? 1 : 0);
    gl.uniform1f(G.bld.u.uClip, mirror ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.shTex); gl.uniform1i(G.bld.u.uShadow, 0);
    gl.bindVertexArray(G.bldVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, G.bldCount);
    gl.disable(gl.CULL_FACE);

    // palmiers
    gl.useProgram(G.mesh.p); setCommon(G.mesh, amb, cam.pos);
    gl.uniformMatrix4fv(G.mesh.u.uVP, false, cam.vp); gl.uniform1f(G.mesh.u.uClip, mirror ? 1 : 0);
    gl.bindVertexArray(G.meshVao); gl.drawArrays(gl.TRIANGLES, 0, G.meshCount);

    // océan (seulement dans la vue principale)
    if (!mirror) {
      gl.useProgram(G.water.p); setCommon(G.water, amb, cam.pos);
      gl.uniformMatrix4fv(G.water.u.uVP, false, cam.vp);
      gl.uniformMatrix4fv(G.water.u.uReflVP, false, G.reflVP);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.refl.tex); gl.uniform1i(G.water.u.uRefl, 1);
      gl.bindVertexArray(G.waterVao); gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // lumières additives
    gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(G.pts.p);
    gl.uniformMatrix4fv(G.pts.u.uVP, false, cam.vp); gl.uniform3fv(G.pts.u.uCamPos, cam.pos);
    gl.uniform1f(G.pts.u.uPx, target.h / 900 * 60); gl.uniform1f(G.pts.u.uTime, S.time);
    gl.uniform1f(G.pts.u.uNight, S.night); gl.uniform1f(G.pts.u.uEnc, G.enc); gl.uniform1f(G.pts.u.uClip, mirror ? 1 : 0);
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
    G.lightVP = M.mul(M.ortho(-1500, 1500, -700, 700, 100, 6500), M.look(eye, c, [0, 1, 0]));
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.shFb);
    gl.viewport(0, 0, G.shSize, G.shSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
    gl.useProgram(G.dep.p);
    gl.uniformMatrix4fv(G.dep.u.uVP, false, G.lightVP);
    gl.uniformMatrix4fv(G.dep.u.uLightVP, false, G.lightVP);
    gl.bindVertexArray(G.bldVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, G.bldCount);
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

    const refl = camera(aspect, true), main = camera(aspect, false);
    G.reflVP = refl.vp;
    drawScene(refl, amb, G.refl, true);
    drawScene(main, amb, G.main, false);

    gl.disable(gl.DEPTH_TEST);
    // halos lumineux (bloom) : seuil, réductions successives, puis remontée additive
    pass(G.bright, G.main, G.bloom[0], u => { gl.uniform1f(u.uEnc, G.enc); gl.uniform1f(u.uThr, amb.thr); });
    for (let i = 1; i < G.bloom.length; i++) pass(G.down, G.bloom[i - 1], G.bloom[i]);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = G.bloom.length - 1; i > 0; i--) pass(G.up, G.bloom[i], G.bloom[i - 1]);
    gl.disable(gl.BLEND);

    gl.useProgram(G.final.p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.bloom[0].tex);
    pass(G.final, G.main, null, u => {
      gl.uniform1i(u.uBloom, 1); gl.uniform1f(u.uEnc, G.enc); gl.uniform1f(u.uExpo, amb.expo);
      gl.uniform1f(u.uBloomK, amb.bloom); gl.uniform1f(u.uDim, S.dim); gl.uniform1f(u.uTime, S.time);
      gl.uniform1f(u.uNight, S.night); gl.uniform3fv(u.uDimCol, S.dimCol); gl.uniform2f(u.uRes, c.width, c.height);
    });
  }

  /* ---------------------------------------------------------------
     Boucle, redimensionnement, API publique
     --------------------------------------------------------------- */
  function resize() {
    const c = S.canvas, w = innerWidth, h = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, S.mobile ? 1.25 : 1.5);
    const cap = Math.min(1, Math.sqrt((S.mobile ? 1.1e6 : 2.4e6) / (w * h * dpr * dpr)));
    const k = dpr * cap * S.scale;
    const W = Math.max(64, Math.round(w * k)), H = Math.max(64, Math.round(h * k));
    if (c.width === W && c.height === H && G.main) return;
    c.width = W; c.height = H;
    allocTargets();
  }

  function frame(now) {
    if (!S.running) return;
    requestAnimationFrame(frame);
    if (S.dim > .6 && now - S.last < 32) return;          // scène très atténuée : 30 i/s suffisent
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

    // résolution adaptative selon la fluidité réelle
    if (dt > 0 && dt < 250 && S.dim < .6) {
      S.frames.push(dt);
      if (S.frames.length >= 45) {
        const avg = S.frames.reduce((a, b) => a + b) / S.frames.length;
        S.frames = [];
        const prev = S.scale;
        if (avg > 22 && S.scale > .5) S.scale = Math.max(.5, S.scale - .1);
        else if (avg < 13 && S.scale < 1) S.scale = Math.min(1, S.scale + .05);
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
    }
  };
})();
