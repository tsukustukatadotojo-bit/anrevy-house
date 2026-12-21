/* VAN · cảnh 3D bên trong chiếc xe van đêm mưa (three.js, tự dựng toàn bộ bằng code — không dùng ảnh hay model ngoài)
   Trục: x ngang xe (trái −, phải +), y lên, z dọc xe (đuôi xe/giường +z, cabin lái −z).
   Cảnh chỉ lo phần hình; mọi việc phát TV / radio / mở link do app.js xử lý qua sự kiện 'act'. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const W = 1.15, YW = 1.42, APEX = 2.04, ZR = 2.9, ZF = -2.6, ZC = -3.9;
const SAG = APEX - YW, R = (W * W + SAG * SAG) / (2 * SAG), CY = APEX - R, A0 = Math.asin(W / R);
const ceilY = x => CY + Math.sqrt(Math.max(0, R * R - x * x));
const TAU = Math.PI * 2;
// Card đồ hoạ yếu (Intel HD/UHD, điện thoại…): chế độ nhẹ — vật liệu đơn giản, không khử răng cưa, khoá 30 khung/giây
const GPU = (() => { try { const g = document.createElement('canvas').getContext('webgl'), e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : ''; } catch (x) { return ''; } })();
const WEAK = /Intel.*\b(U?HD) Graphics|Mali|Adreno \(TM\) [1-6]|PowerVR|SwiftShader|llvmpipe|Apple GPU/i.test(GPU) || (navigator.hardwareConcurrency || 4) <= 4 || Math.min(innerWidth, innerHeight) < 600;
const lowEnd = WEAK;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

let renderer, scene, camera, clock;
const listeners = {};
const emit = (ev, d) => (listeners[ev] || []).forEach(f => f(d));
const hits = [];                 // mesh bấm được
const glassMats = [];            // kính cửa sổ (shader mưa)
const anim = [];                 // hàm chạy mỗi khung hình
const S = { theme: 0, speed: 0, dist: 0, mood: 0, lamp: true, rain: 2, drive: false, wipe: 0, flash: 0, tvDown: 0, tvTarget: 0, curtain: 0, curtainT: 0, dim: 0, dimT: 0, tvPlaying: false, radioOn: false, wipers: 0 };

/* ======================= TEXTURE VẼ BẰNG CANVAS ======================= */
function cnv(w, h){ const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, rx = 1, ry = 1, srgb = true){ const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function wood(base = '#8a5530', planks = 6, w = 1024, h = 1024, seam = .28, grain = 1){
  // gỗ có vân rõ: mỗi tấm ván một sắc độ, vân chạy dọc theo chiều dài (trục x của ảnh), thỉnh thoảng có mắt gỗ
  const [c, g] = cnv(w, h); g.fillStyle = base; g.fillRect(0, 0, w, h);
  const ph = h / planks, col = new THREE.Color(base);
  for (let k = 0; k < planks; k++){
    const y0 = k * ph, tint = (rnd() - .5) * .12, cc = col.clone().offsetHSL(0, (rnd() - .5) * .05, tint);
    g.fillStyle = '#' + cc.getHexString(); g.fillRect(0, y0, w, ph);
    // dải vân lớn (cathedral) + vân mảnh
    const knots = rnd() < .5 ? [[rnd() * w, y0 + ph * (.3 + rnd() * .4)]] : [];
    for (let i = 0; i < 46 * grain; i++){
      const yy = y0 + rnd() * ph, amp = 2 + rnd() * 7, fr = .002 + rnd() * .004, phs = rnd() * 9;
      const dark = rnd() < .65; g.strokeStyle = dark ? `rgba(40,20,6,${.05 + rnd() * .12})` : `rgba(255,235,205,${.04 + rnd() * .07})`;
      g.lineWidth = .6 + rnd() * (dark ? 2.2 : 1.2); g.beginPath();
      for (let x = 0; x <= w; x += 24){
        let y = yy + Math.sin(x * fr + phs) * amp + Math.sin(x * fr * 3.1 + phs) * amp * .25;
        knots.forEach(([kx, ky]) => { const dx = x - kx, d = Math.exp(-dx * dx / 2600); y += (y > ky ? 1 : -1) * d * 16 * Math.max(0, 1 - Math.abs(yy - ky) / (ph * .6)); });
        x ? g.lineTo(x, Math.max(y0, Math.min(y0 + ph, y))) : g.moveTo(x, y);
      }
      g.stroke();
    }
    knots.forEach(([kx, ky]) => { for (let r = 12; r > 1; r -= 2.5){ g.strokeStyle = `rgba(45,22,8,${.25 - r * .012})`; g.lineWidth = 1.4; g.beginPath(); g.ellipse(kx, ky, r * 1.8, r * .7, 0, 0, TAU); g.stroke(); } });
    for (let i = 0; i < w * ph / 900; i++){ g.fillStyle = `rgba(30,15,5,${rnd() * .06})`; g.fillRect(rnd() * w, y0 + rnd() * ph, 4 + rnd() * 24, 1); }
    if (seam){ g.fillStyle = `rgba(25,12,4,${seam})`; g.fillRect(0, y0, w, 2); g.fillStyle = 'rgba(255,240,215,.08)'; g.fillRect(0, y0 + 2, w, 1); }
  }
  return c;
}
function fabric(base = '#efe2cc', w = 256){
  const [c, g] = cnv(w, w); g.fillStyle = base; g.fillRect(0, 0, w, w);
  for (let i = 0; i < w * w / 5; i++){ g.fillStyle = `rgba(${rnd() > .5 ? '90,70,50' : '255,250,240'},${rnd() * .07})`; g.fillRect(rnd() * w, rnd() * w, 1, 1); }
  return c;
}
function glowDot(){ const [c, g] = cnv(64, 64), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.3, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
function shadowDot(){ const [c, g] = cnv(64, 64), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }

const M = {};
function mats(){
  const P = THREE.MeshStandardMaterial, D = THREE.DoubleSide;
  M.wall = new P({ map: tex(fabric('#f5f1ea'), 6, 3), roughness: .92, side: D });                                   // trắng ngà, phẳng
  M.ceil = new P({ map: tex(wood('#c49464', 9, 1024, 1024, .22), 2.2, 1), roughness: .55, side: D });              // trần sồi sáng, vân rõ
  M.floor = new P({ map: tex(wood('#6b4428', 7, 1024, 1024, .35), 1, 2.2), roughness: .5 });                       // sàn óc chó
  M.wood = new P({ map: tex(wood('#8a5a34', 3, 512, 512), 1, 1), roughness: .42 });                                          // óc chó (mặt bàn, mặt bếp)
  M.woodDark = new P({ map: M.wood.map, color: '#8c7666', roughness: .48 });
  M.oak = new P({ map: tex(wood('#c79a6a', 4, 512, 512, .18), 1, 1), roughness: .5 });                          // sồi sáng (kệ, vách)
  M.frame = new P({ map: M.wood.map, color: '#e6d2bc', roughness: .45 });                             // nẹp khung cửa
  M.white = new P({ color: '#f7f4ef', roughness: .35 });                                                            // tủ trắng sơn mịn
  M.cream = new P({ color: '#efe8dc', roughness: .8 });
  M.metal = new P({ color: '#c9a46a', roughness: .28, metalness: .95 });                                            // đồng thau
  M.steel = new P({ color: '#c9ccd0', roughness: .25, metalness: .9 });
  M.black = new P({ color: '#221c18', roughness: .45 });
  M.leather = new P({ color: '#8a5634', roughness: .5 });                                                           // da bò màu cognac
  M.cushion = new P({ color: '#a8703f', roughness: .6 });
  M.linen = new P({ map: tex(fabric('#f8f5f0'), 3, 3), roughness: .95 });                                          // chăn ga trắng
  M.oat = new P({ map: tex(fabric('#e3d6c2'), 2, 2), roughness: .95 });                                            // vải yến mạch
  M.camel = new P({ map: tex(fabric('#b98a5e'), 2, 2), roughness: .95 });                                          // chăn gấp màu lạc đà
  M.curtain = new P({ map: tex(fabric('#efe6d8'), 2, 2), roughness: .95, side: D });                                // rèm linen trơn
  M.rug = new P({ map: tex(fabric('#e9e1d3'), 2, 4), roughness: 1 });
  M.plant = new P({ color: '#5f8a5a', roughness: .7 });
  M.pot = new P({ color: '#f2efe9', roughness: .6 });
}

/* ======================= SHADER KÍNH CỬA SỔ: phố đêm + giọt mưa chảy ======================= */
const GLASS_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`;
// ---- phần chung: hàm ngẫu nhiên, giọt mưa trên kính, bông tuyết, bầu trời theo cảnh ----
// uTheme: 0 phố đêm mưa · 1 biển hoàng hôn · 2 rừng sương · 3 phố tuyết
const FX_COMMON = `
precision highp float;
varying vec2 vUv;
uniform float uTime, uAspect, uSeed, uOff, uRain, uWipe, uTheme, uSpeed;
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
vec2 DropLayer(vec2 uv, float t){
  vec2 UV = uv; uv.y += t*.75;
  vec2 a = vec2(6.,1.), grid = a*2.;
  vec2 id = floor(uv*grid);
  uv.y += h21(vec2(id.x, 0.));
  id = floor(uv*grid);
  vec3 n = vec3(h21(id), h21(id+3.1), h21(id+7.7));
  vec2 st = fract(uv*grid) - vec2(.5,0.);
  float x = n.x - .5;
  float y = UV.y*20.;
  x += sin(y + sin(y))*(.5-abs(x))*(n.z-.5); x *= .7;
  float ti = fract(t + n.z);
  y = (smoothstep(0.,.85,ti)*smoothstep(1.,.85,ti) - .5)*.9 + .5;
  vec2 p = vec2(x, y);
  float d = length((st-p)*a.yx);
  float mainDrop = smoothstep(.4, 0., d);
  float r = sqrt(smoothstep(1., y, st.y));
  float cd = abs(st.x - x);
  float trail = smoothstep(.23*r, .15*r*r, cd);
  float trailFront = smoothstep(-.02, .02, st.y - y);
  trail *= trailFront*r*r;
  y = fract(UV.y*10.) + (st.y - .5);
  float droplets = smoothstep(.3, 0., length(st - vec2(x, y)));
  return vec2(mainDrop + droplets*r*trailFront, trail);
}
float StaticDrops(vec2 uv, float t){
  uv *= 40.; vec2 id = floor(uv); uv = fract(uv) - .5;
  vec3 n = vec3(h21(id), h21(id+1.7), h21(id+4.3));
  float d = length(uv - (n.xy - .5)*.7);
  float fade = smoothstep(0.,.025,fract(t+n.z))*smoothstep(1.,.025,fract(t+n.z));
  return smoothstep(.3, 0., d)*fract(n.z*10.)*fade;
}
vec2 Drops(vec2 uv, float t, float l0, float l1, float l2){
  float s = StaticDrops(uv, t)*l0;
  vec2 m1 = DropLayer(uv, t)*l1;
  vec2 m2 = DropLayer(uv*1.85, t)*l2;
  float c = smoothstep(.3, 1., s + m1.x + m2.x);
  return vec2(c, max(m1.y*l0, m2.y*l1));
}
float snow(vec2 uv, float t){
  float a = 0.;
  for (int L = 0; L < 3; L++){
    float fl = float(L), sc = 9. + fl*7.;
    vec2 p = vec2(uv.x*uAspect, uv.y)*sc; p.y += t*(1.1 + fl*.5); p.x += sin(t*.6 + fl*2. + p.y*.4)*.6 + uOff*(1.+fl);
    vec2 id = floor(p), f = fract(p) - .5;
    float r = h21(id + fl*11.);
    vec2 o = vec2(h21(id+2.3), h21(id+5.1)) - .5;
    a += smoothstep(.09 - fl*.02, 0., length(f - o*.6)) * step(.55, r) * (1. - fl*.25);
  }
  return a;
}
vec3 skyCol(float y){
  if (uTheme < .5) return mix(vec3(.035,.03,.075), vec3(.14,.07,.17), smoothstep(.1,1.,y));
  if (uTheme < 1.5) return mix(mix(vec3(1.,.62,.36), vec3(.96,.46,.5), smoothstep(.4,.62,y)), vec3(.3,.22,.48), smoothstep(.62,1.,y));
  if (uTheme < 2.5) return mix(vec3(.62,.7,.7), vec3(.82,.86,.86), smoothstep(.3,1.,y));
  return mix(vec3(.05,.07,.16), vec3(.12,.15,.28), y);
}
`;

// ---- cửa sổ hông: cảnh trôi ngang (lái xe thì trôi nhanh, nhiều lớp xa gần) ----
const SIDE_FS = FX_COMMON + `
vec3 view(vec2 uv, float blur){
  vec3 col = skyCol(uv.y);
  float x = uv.x*uAspect*2.2 + uOff*.25 + uSeed*13.;
  if (uTheme < .5 || uTheme > 2.5){
    bool sn = uTheme > 2.5;
    float id = floor(x);
    float b = h21(vec2(id, uSeed)) * (sn ? .22 : .42) + (sn ? .18 : .22);
    float bld = smoothstep(b+.006*(1.+blur*4.), b, uv.y);
    col = mix(col, sn ? vec3(.06,.07,.12) : vec3(.02,.02,.045), bld*.92);
    if (sn){ float roof = smoothstep(.02, 0., abs(uv.y - b + .01)) * step(uv.y, b + .012); col = mix(col, vec3(.85,.9,1.), roof*.8); }
    vec2 wg = vec2(fract(x)*6., uv.y*34.);
    float win = step(sn ? .7 : .62, h21(floor(wg)+id*3.1+uSeed)) * bld * smoothstep(.15,.3,fract(wg.x)) * smoothstep(.2,.35,fract(wg.y));
    col += win * mix(vec3(1.,.72,.38), vec3(.55,.8,1.), step(.8,h21(floor(wg)+5.))) * (.22 + .2*blur);
    for (int L = 0; L < 2; L++){
      float fl = float(L), sc = 2.6 + fl*2.6;
      vec2 p = vec2(uv.x*uAspect, uv.y)*sc; p.x += uOff*(.35+fl*.5) + uSeed*7.;
      vec2 cid = floor(p), f = fract(p) - .5;
      float r = h21(cid + fl*17. + uSeed);
      vec2 o = vec2(h21(cid+1.3), h21(cid+2.7)) - .5;
      float s = (.14 + .16*h21(cid+9.1)) * (1. + blur*.9);
      float a = smoothstep(s, s*(.55 - .4*blur), length(f - o*.55)) * step(.5, r) * smoothstep(.95, .25, uv.y);
      vec3 c = sn ? vec3(1.,.78,.5) : (r > .9 ? vec3(1.,.28,.55) : r > .8 ? vec3(.25,.85,1.) : r > .72 ? vec3(1.,.25,.2) : vec3(1.,.66,.3));
      col += c * a * (.5 - fl*.12);
    }
    col = sn ? mix(col, vec3(.8,.85,.95), smoothstep(.16,.1,uv.y)*.85) : col + vec3(1.,.55,.25) * pow(1.-uv.y, 5.) * .28;
  } else if (uTheme < 1.5){
    float hz = .4;
    float d = length(vec2((uv.x-.5)*uAspect*.5, uv.y-.5));
    col += vec3(1.,.86,.6) * smoothstep(.07+blur*.04, .05, d) + vec3(1.,.55,.35) * exp(-d*7.) * .45;
    if (uv.y < hz){
      col = mix(vec3(.12,.08,.2), vec3(.62,.36,.38), pow(uv.y/hz, 1.4));
      float w = sin(uv.y*260. - uTime*2.2 + sin(x*2.)*2.5 + uOff*3.);
      col += vec3(1.,.72,.45) * smoothstep(.93, 1., w) * smoothstep(.55, 0., abs((uv.x-.5)*uAspect*.5)) * (.35 + uv.y);
    }
    float px = x*.45; float tid = floor(px), tf = fract(px);
    float palm = step(.55, h21(vec2(tid, 4.)));
    float trunk = smoothstep(.025, .01, abs(tf - .5 - (uv.y-.2)*.12)) * step(uv.y, .78);
    float crown = smoothstep(.16, .12, length(vec2((tf-.5-.07)*1.6, (uv.y-.78)*3.)));
    col = mix(col, vec3(.06,.03,.07), max(trunk, crown) * palm * .95);
  } else {
    for (int L = 0; L < 3; L++){
      float fl = float(L), sc = .9 + fl*1.1;
      float xx = x*sc + fl*3.7 + uOff*(.15 + fl*.4);
      float id = floor(xx), f = fract(xx) - .5;
      float top = .38 + .32*h21(vec2(id, fl)) - fl*.07;
      float pine = step(uv.y, top - abs(f)*(.9 + .5*h21(vec2(id, fl+2.))) + .03*sin(uv.y*90.)) * step(abs(f), .42);
      vec3 c = mix(vec3(.08,.16,.14), vec3(.5,.58,.58), (2.-fl)/2.*.75);
      col = mix(col, c, pine);
    }
    col = mix(col, vec3(.8,.84,.84), smoothstep(.45,.05,uv.y)*.25);
  }
  return col;
}
void main(){
  vec2 uv = vUv;
  float t = uTime*.2 + uSeed*3.;
  vec2 auv = vec2(uv.x*uAspect, uv.y) * .55;
  float rain = uTheme > 2.5 ? 0. : uRain * (1. - uWipe);
  vec2 c = Drops(auv, t, smoothstep(-.5, 1., rain)*2., smoothstep(.25, .75, rain), smoothstep(0., .5, rain));
  vec2 n = vec2(dFdx(c.x), dFdy(c.x)) * 3.;
  float fog = clamp(uRain*.9, 0., 1.) * (1. - uWipe*.9) * (uTheme > 2.5 ? .4 : 1.);
  float wet = smoothstep(.1, .2, c.x + c.y);
  float blur = mix(fog, .05, wet);
  vec3 col = view(uv + n, blur);
  col = mix(col, vec3(.2,.17,.22), fog*.2*(1.-wet));
  if (uTheme > 2.5) col += vec3(.95,.97,1.) * snow(uv, uTime*.25) * .9;
  gl_FragColor = vec4(col, 1.);
}`;

// ---- kính lái: nhìn thẳng ra đường, xe chạy thì đèn đường, nhà, vạch kẻ lao về phía mình ----
const ROAD_FS = FX_COMMON + `
vec3 view(vec2 uv, float blur){
  float hz = .46, K = .32;
  vec3 col = skyCol(uv.y);
  float ax = (uv.x - .5) * uAspect;
  float sp = uOff;                           // quãng đường đã đi
  float sn = uTheme > 2.5 ? 1. : 0.;
  if (uTheme > .5 && uTheme < 1.5){          // mặt trời lặn cuối đường
    float d = length(vec2(ax*.9 + .25, uv.y - hz - .07));
    col += vec3(1.,.85,.6) * smoothstep(.06+blur*.03, .045, d) + vec3(1.,.5,.35) * exp(-d*6.) * .5;
  }
  if (uv.y >= hz){
    float h = uv.y - hz, side = sign(ax), aa = abs(ax);
    bool sea = uTheme > .5 && uTheme < 1.5 && ax < 0.;
    if (sea){
      if (h < .05){ col = mix(vec3(.55,.32,.36), vec3(.75,.45,.4), h/.05); col += vec3(1.,.7,.45)*smoothstep(.9,1.,sin(h*900. - uTime*2.))*.4; }
    } else if (aa > .02){
      float X = 3.4;                           // nhà / cây đứng cách tâm đường 3.4 đơn vị
      float z = X*K/aa;                         // độ xa của điểm ảnh này trên dãy nhà
      if (z < 1.4){ /* quá gần: vỉa hè trống */ } else {
      float id = floor(z*.35 + sp*.35 + (side > 0. ? 17. : 0.));
      float H = (uTheme > 1.5 && uTheme < 2.5) ? 4. + 4.*h21(vec2(id, 3.)) : (sn > .5 ? 2.4 + 1.6*h21(vec2(id, 3.)) : 3.5 + 9.*h21(vec2(id, 3.)));
      if (uTheme > .5 && uTheme < 1.5) H = 2.5 + 4.*step(.6, h21(vec2(id, 9.)));
      float top = H*K/z;
      float wy = h*z/K;                         // độ cao thật trên mặt tiền
      float fr = fract(z*.35 + sp*.35);
      if (uTheme > 1.5 && uTheme < 2.5){        // rừng thông: hình tam giác
        float pine = step(wy, H - abs(fr-.5)*H*1.6);
        col = mix(col, mix(vec3(.07,.14,.12), vec3(.48,.56,.56), smoothstep(1., 9., z)*.8), pine);
      } else if (h < top){
        col = sn > .5 ? vec3(.07,.08,.13) : vec3(.025,.022,.045);
        float lit = step(sn > .5 ? .65 : .55, h21(vec2(floor(fr*9.)+id*7., floor(wy*1.3)))) * smoothstep(.24, .34, fract(fr*9.)) * smoothstep(.97, .9, fract(fr*9.)) * smoothstep(.3, .4, fract(wy*1.3)) * smoothstep(.97, .9, fract(wy*1.3)) * step(.4, wy) * smoothstep(1.5, 3.2, z);
        col += lit * mix(vec3(1.,.7,.38), vec3(.55,.8,1.), step(.82, h21(vec2(id, floor(wy*1.3))))) * (.6/(1. + z*.06)) * (1. - blur*.4);
        col += vec3(1.,.3,.55) * step(.93, h21(vec2(id, 5.))) * smoothstep(.15, 0., abs(wy - 1.6)) * step(abs(fract(fr*2.)-.5), .3) * .5 * (1. - sn);   // biển hiệu neon
        if (sn > .5) col = mix(col, vec3(.85,.9,1.), smoothstep(.02, 0., top - h) * .8);
      }
      }
      col = mix(col, skyCol(uv.y), smoothstep(8., 40., z) * .85);
    }
    // đèn đường hai bên: đi qua từng cột
    if (!(uTheme > 1.5 && uTheme < 2.5)){
      for (int k = 0; k < 7; k++){
        float zk = float(k)*3. + 1.5 - fract(sp/3.)*3.;
        for (int s = 0; s < 2; s++){
          float sx = s == 0 ? -2.2 : 2.2;
          if (sea && sx < 0.) continue;
          vec2 lp = vec2(sx*K/zk, hz + 3.2*K/zk);
          float d = length(vec2(ax - lp.x, uv.y - lp.y));
          float rr = (.012 + blur*.02) * (1.2/zk + .3);
          col += vec3(1.,.72,.4) * (smoothstep(rr, rr*.3, d)*.9 + exp(-d/(rr*3.))*.25) * smoothstep(.1, 1.2, zk);
        }
      }
    }
    // xe phía trước: đèn hậu đỏ
    for (int k = 0; k < 3; k++){
      float zc = 3. + float(k)*4.5 + 2.*sin(uTime*.2 + float(k)*2.);
      float lane = (float(k) - 1.) * .9;
      for (int s = 0; s < 2; s++){
        vec2 lp = vec2((lane + (s == 0 ? -.2 : .2))*K/zc, hz + .3*K/zc);
        float d = length(vec2(ax - lp.x, uv.y - lp.y)), rr = (.008 + blur*.016) * (1.5/zc + .3);
        col += vec3(1.,.12,.1) * (smoothstep(rr, rr*.3, d) + exp(-d/(rr*4.))*.3) * .9;
      }
    }
  } else {
    float d = hz - uv.y;
    float z = .28*K/max(d, .0015);           // độ xa của mặt đường
    float X = ax*z/K;                          // vị trí ngang trên mặt đường
    vec3 road = sn > .5 ? vec3(.16,.17,.2) : vec3(.035,.035,.045);
    float dash = step(abs(X), .05) * step(.5, fract(z*.25 + sp*.25));
    float edge = smoothstep(.06, .03, abs(abs(X) - 1.85));
    road += vec3(.9,.85,.7) * (dash + edge*.7) * (1.1/(1. + z*.15));
    if (abs(X) > 1.95) road = sn > .5 ? vec3(.8,.84,.92) : ((uTheme > .5 && uTheme < 1.5 && X < 0.) ? vec3(.85,.62,.5) : vec3(.07,.065,.07));
    if (uTheme > .5 && uTheme < 1.5 && X < -2.6) road = mix(vec3(.3,.2,.3), vec3(.7,.45,.42), smoothstep(30., 2., z));
    // mặt đường ướt phản chiếu đèn
    float refl = (1. - sn) * (uTheme > 1.5 && uTheme < 2.5 ? .3 : 1.);
    for (int k = 0; k < 5; k++){
      float zk = float(k)*3. + 1.5 - fract(sp/3.)*3.;
      for (int s = 0; s < 2; s++){
        float lx = (s == 0 ? -2.2 : 2.2)*K/zk;
        road += vec3(1.,.66,.35) * exp(-abs(ax - lx)*70.) * exp(-abs(uv.y - (hz - 2.*K/zk))*9.) * .35 * refl;
      }
    }
    road = mix(road, skyCol(.5)*.5, smoothstep(6., 40., z));
    col = road;
  }
  return col;
}
void main(){
  vec2 uv = vUv;
  float t = uTime*.2 + 11.;
  vec2 auv = vec2(uv.x*uAspect, uv.y) * .55;
  float rain = uTheme > 2.5 ? 0. : uRain * (1. - uWipe);
  vec2 c = Drops(auv, t, smoothstep(-.5, 1., rain)*2., smoothstep(.25, .75, rain), smoothstep(0., .5, rain));
  vec2 n = vec2(dFdx(c.x), dFdy(c.x)) * 3.;
  float fog = clamp(uRain*.8, 0., 1.) * (1. - uWipe*.95) * (uTheme > 2.5 ? .35 : 1.);
  float wet = smoothstep(.1, .2, c.x + c.y);
  float blur = mix(fog, .05, wet);
  vec3 col = view(uv + n, blur);
  col = mix(col, vec3(.2,.17,.22), fog*.18*(1.-wet));
  if (uTheme > 2.5) col += vec3(.95,.97,1.) * snow(uv, uTime*.25) * .8;
  gl_FragColor = vec4(col, 1.);
}`;
// Mưa + phố đêm chỉ được vẽ vào 2 texture nhỏ (cửa hông + kính lái) ~30 lần/giây; các ô kính chỉ "dán" texture đó lên
// với vị trí khác nhau → nhẹ hơn rất nhiều so với tính shader mưa trên từng ô kính mỗi khung hình.
const RAIN = { side: null, front: null, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
function rainLayer(w, h, aspect, seed, fs){
  const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
  rt.texture.wrapS = THREE.RepeatWrapping; rt.texture.colorSpace = THREE.NoColorSpace;
  const mat = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: fs,
    uniforms: { uTime: { value: 0 }, uAspect: { value: aspect }, uSeed: { value: seed }, uOff: { value: 0 }, uRain: { value: .75 }, uWipe: { value: 0 }, uTheme: { value: 0 }, uSpeed: { value: 0 } } });
  const sc = new THREE.Scene(); sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  return { rt, mat, sc, aspect };
}
const SAMPLE_FS = `varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uScale, uOfs; uniform float uFlash, uDim;
void main(){ vec3 c = texture2D(uMap, vUv * uScale + uOfs).rgb; c += vec3(.75,.8,1.) * uFlash * .5; c *= 1. - uDim * .5; gl_FragColor = vec4(c, 1.); }`;
function glass(w, h, s, front){
  const L = front ? RAIN.front : RAIN.side;
  const m = new THREE.ShaderMaterial({ vertexShader: GLASS_VS, fragmentShader: SAMPLE_FS,
    uniforms: { uMap: { value: L.rt.texture }, uScale: { value: new THREE.Vector2(Math.min(1, (w / h) / L.aspect), 1) }, uOfs: { value: new THREE.Vector2((s * .37) % 1, 0) }, uFlash: { value: 0 }, uDim: { value: 0 } } });
  m.toneMapped = false; glassMats.push(m); return m;
}

/* ======================= HÌNH HỌC ======================= */
function rrect(x0, y0, x1, y1, r){ const s = new THREE.Shape(); s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r); s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1); s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0); return s; }
function rrPath(x0, y0, x1, y1, r){ const p = new THREE.Path(); p.moveTo(x0 + r, y0); p.lineTo(x1 - r, y0); p.quadraticCurveTo(x1, y0, x1, y0 + r); p.lineTo(x1, y1 - r); p.quadraticCurveTo(x1, y1, x1 - r, y1); p.lineTo(x0 + r, y1); p.quadraticCurveTo(x0, y1, x0, y1 - r); p.lineTo(x0, y0 + r); p.quadraticCurveTo(x0, y0, x0 + r, y0); return p; }
// shape vẽ trong mặt (u = z, v = y) → đặt lên vách hông x = side*W
function onSide(geo, side, inset = 0){ const p = geo.attributes.position; for (let i = 0; i < p.count; i++){ const u = p.getX(i), v = p.getY(i), d = p.getZ(i); p.setXYZ(i, side * (W - inset - d), v, u); } geo.computeVertexNormals(); return geo; }
// shape vẽ trong mặt (u = x, v = y) → đặt lên vách ngang z = z0
function onEnd(geo, z0, dir = 1){ const p = geo.attributes.position; for (let i = 0; i < p.count; i++){ const u = p.getX(i), v = p.getY(i), d = p.getZ(i); p.setXYZ(i, u, v, z0 + d * dir); } geo.computeVertexNormals(); return geo; }
function endShape(){ const s = new THREE.Shape(); s.moveTo(-W, 0); s.lineTo(W, 0); s.lineTo(W, YW); for (let k = 1; k <= 24; k++){ const a = A0 - (k / 24) * 2 * A0; s.lineTo(R * Math.sin(a), CY + R * Math.cos(a)); } s.lineTo(-W, 0); return s; }
function mesh(geo, mat, x = 0, y = 0, z = 0, parent){ const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); (parent || scene).add(m); return m; }
function box(w, h, d, mat, x, y, z, r = 0, parent){ return mesh(r ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent); }
function cyl(rt, rb, h, mat, x, y, z, seg = 20, parent){ return mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, parent); }
function blob(x, z, s = .5, y = .002, o = .7){ const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: SHADOW, transparent: true, opacity: o, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); scene.add(m); return m; }
let GLOW, SHADOW;

function hit(obj, act, label, data){ obj.traverse(o => { if (o.isMesh){ o.userData.root = obj; if (o.material && !Array.isArray(o.material) && !o.material.isShaderMaterial && !o.userData.keepMat){ o.material = o.material.clone(); o.userData.em = o.material.emissive ? o.material.emissive.clone() : null; } } }); obj.userData.act = act; obj.userData.label = label; obj.userData.data = data; hits.push(obj); return obj; }

/* ======================= DỰNG XE ======================= */
const WIN = { L: [[2.45, 1.15], [.6, -1.3]], R: [[2.45, 1.15], [-.35, -2.05]], y0: .86, y1: 1.37 };   // cửa sổ to, thoáng
const CABWIN = [-2.75, -3.6];
function shell(){
  // sàn + thảm
  const fl = mesh(new THREE.PlaneGeometry(W * 2, ZR - ZC), M.floor, 0, 0, (ZR + ZC) / 2); fl.rotation.x = -Math.PI / 2;
  const rug = mesh(new THREE.PlaneGeometry(.62, 2.1), M.rug, .08, .004, -1.25); rug.rotation.x = -Math.PI / 2;
  // trần cong ốp gỗ
  const pts = [], N = 28; for (let k = 0; k <= N; k++){ const a = -A0 + (k / N) * 2 * A0; pts.push([R * Math.sin(a), CY + R * Math.cos(a), k / N]); }
  const pos = [], uv = [], idx = [], L = ZR - ZC;
  pts.forEach(([x, y, u]) => { pos.push(x, y, ZR, x, y, ZC); uv.push(0, u, L / 1.6, u); });
  for (let k = 0; k < N; k++){ const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); cg.setIndex(idx); cg.computeVertexNormals();
  M.ceil.map.repeat.set(1, 1); mesh(cg, M.ceil);
  // gờ gỗ chạy dọc chỗ trần gặp vách
  [-1, 1].forEach(s => { box(.05, .05, ZR - ZC, M.oak, s * (W - .025), YW, (ZR + ZC) / 2); });
  // vách hông có lỗ cửa sổ
  [-1, 1].forEach(s => {
    const sh = new THREE.Shape(); sh.moveTo(ZC, 0); sh.lineTo(ZR, 0); sh.lineTo(ZR, YW); sh.lineTo(ZC, YW); sh.lineTo(ZC, 0);
    const wins = (s < 0 ? WIN.L : WIN.R).concat([CABWIN]);
    wins.forEach(([a, b], k) => { const cab = k === wins.length - 1, y0 = cab ? .86 : WIN.y0, y1 = cab ? 1.4 : WIN.y1; sh.holes.push(rrPath(Math.min(a, b), y0, Math.max(a, b), y1, .1)); });
    mesh(onSide(new THREE.ShapeGeometry(sh, 6), s), M.wall);
    // ván gỗ ốp chân tường
    box(.02, .42, ZR - ZC, M.oak, s * (W - .012), .21, (ZR + ZC) / 2);
    wins.forEach(([a, b], k) => {
      const cab = k === wins.length - 1, y0 = cab ? .86 : WIN.y0, y1 = cab ? 1.4 : WIN.y1, z0 = Math.min(a, b), z1 = Math.max(a, b), len = z1 - z0, h = y1 - y0;
      const ring = rrect(z0 - .05, y0 - .05, z1 + .05, y1 + .05, .14); ring.holes.push(rrPath(z0, y0, z1, y1, .1));
      mesh(onSide(new THREE.ExtrudeGeometry(ring, { depth: .05, bevelEnabled: true, bevelThickness: .012, bevelSize: .012, bevelSegments: 2, curveSegments: 6 }), s, -.02), M.frame);
      const gm = glass(len, h, s * 3.7 + k * 1.9), gl = mesh(new THREE.PlaneGeometry(len, h), gm, s * (W + .035), (y0 + y1) / 2, (z0 + z1) / 2); gl.rotation.y = -s * Math.PI / 2;
      hit(gl, 'window', 'Lau kính', { mat: gm });
      if (!cab){ const sill = box(.14, .025, len + .14, M.oak, s * (W - .07), y0 - .055, (z0 + z1) / 2); }
    });
  });
  // vách đuôi (sau giường) + vách ngăn cabin có cửa vòm
  mesh(onEnd(new THREE.ShapeGeometry(endShape(), 12), ZR), M.wall);
  const part = new THREE.Shape(); part.moveTo(-W, 0); part.lineTo(-.52, 0); part.lineTo(-.52, 1.5); part.quadraticCurveTo(-.52, 1.78, -.24, 1.78); part.lineTo(.24, 1.78); part.quadraticCurveTo(.52, 1.78, .52, 1.5); part.lineTo(.52, 0); part.lineTo(W, 0); part.lineTo(W, YW);
  for (let k = 1; k <= 24; k++){ const a = A0 - (k / 24) * 2 * A0; part.lineTo(R * Math.sin(a), CY + R * Math.cos(a)); } part.lineTo(-W, 0);
  mesh(onEnd(new THREE.ExtrudeGeometry(part, { depth: .06, bevelEnabled: false, curveSegments: 10 }), ZF, -1), M.oak);
  const arch = new THREE.Shape(); arch.moveTo(-.58, 0); arch.lineTo(-.58, 1.5); arch.quadraticCurveTo(-.58, 1.84, -.24, 1.84); arch.lineTo(.24, 1.84); arch.quadraticCurveTo(.58, 1.84, .58, 1.5); arch.lineTo(.58, 0); arch.lineTo(.52, 0); arch.lineTo(.52, 1.5); arch.quadraticCurveTo(.52, 1.78, .24, 1.78); arch.lineTo(-.24, 1.78); arch.quadraticCurveTo(-.52, 1.78, -.52, 1.5); arch.lineTo(-.52, 0); arch.lineTo(-.58, 0);
  mesh(onEnd(new THREE.ExtrudeGeometry(arch, { depth: .1, bevelEnabled: false, curveSegments: 10 }), ZF + .03, -1), M.frame);
  // hai đèn tường đồng thau hai bên vòm
  [-.8, .8].forEach(x => { cyl(.025, .025, .06, M.metal, x, 1.62, ZF + .03, 16).rotation.x = Math.PI / 2; const sh = mesh(new THREE.CylinderGeometry(.045, .065, .09, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#fff6e8', emissive: '#ffd9a8', emissiveIntensity: 1.2, side: THREE.DoubleSide }), x, 1.68, ZF + .08);  });
}

/* ---------- giường + mèo + len ---------- */
let cat, catBody, zzz;
function bed(){
  box(W * 2, .5, ZR - 1.0, M.oak, 0, .25, (ZR + 1.0) / 2);
  for (let k = 0; k < 3; k++){ box(.56, .3, .012, M.wood, -.62 + k * .62, .25, .994, .004); box(.14, .012, .014, M.metal, -.62 + k * .62, .3, .988); }
  const matt = box(W * 2 - .04, .26, ZR - 1.02, M.linen, 0, .63, (ZR + 1.02) / 2, .07);
  const pm = M.linen;
  const p1 = box(.56, .16, .32, pm, -.42, .85, ZR - .27, .07); p1.rotation.x = -.35;
  const p2 = box(.56, .16, .32, pm, .42, .85, ZR - .27, .07); p2.rotation.x = -.35;
  const p3 = box(.34, .28, .11, M.oat, .0, .9, ZR - .36, .05); p3.rotation.set(-.3, 0, .05);
  // chăn gấp
  box(W * 2 - .02, .06, .45, M.camel, 0, .79, 1.3, .03);
  // mèo cam nằm ngủ
  cat = new THREE.Group(); cat.position.set(-.5, .8, 1.3); cat.rotation.y = .5; cat.scale.setScalar(.75); scene.add(cat);
  const fur = new THREE.MeshStandardMaterial({ color: '#d9894a', roughness: .9 });
  const white = new THREE.MeshStandardMaterial({ color: '#f6efe4', roughness: .9 });
  catBody = mesh(new THREE.SphereGeometry(1, 32, 20), fur, 0, .13, 0, cat); catBody.scale.set(.31, .15, .2); catBody.userData.dyn = true;
  const furP = fur; const head = mesh(new THREE.SphereGeometry(.12, 28, 20), furP, .28, .14, .1, cat); head.scale.set(1, .9, 1);
  [-1, 1].forEach(s => { const e = mesh(new THREE.ConeGeometry(.045, .08, 4), furP, .3 + s * .0, .25, .1 + s * .07, cat); e.rotation.set(s * .35, 0, -.25); });
  [-1, 1].forEach(s => { const eye = mesh(new THREE.TorusGeometry(.018, .004, 6, 12, Math.PI), M.black, .38, .155, .1 + s * .045, cat); eye.rotation.set(0, Math.PI / 2, Math.PI); });
  mesh(new THREE.SphereGeometry(.012, 8, 8), new THREE.MeshStandardMaterial({ color: '#e7837f' }), .4, .12, .1, cat);
  mesh(new THREE.SphereGeometry(.05, 12, 10), white, .38, .1, .1, cat).scale.set(.6, .5, 1.2);
  [[.25, .02, .2], [.18, .02, .23], [-.2, .02, .18]].forEach(p => mesh(new THREE.SphereGeometry(.045, 12, 10), white, ...p, cat).scale.set(1.2, .6, 1));
  const tail = mesh(new THREE.TorusGeometry(.2, .035, 10, 24, Math.PI * 1.05), fur, -.02, .03, .02, cat); tail.rotation.set(Math.PI / 2, 0, .3);
  hit(cat, 'cat', 'Vuốt mèo');
  zzz = new THREE.Sprite(new THREE.SpriteMaterial({ map: textSprite('z z z', '#ffe9c8'), transparent: true, opacity: 0, depthWrite: false })); zzz.scale.set(.25, .07, 1); zzz.position.set(.3, .45, .1); cat.add(zzz);
  anim.push(t => { const b = 1 + Math.sin(t * 1.6) * .035; catBody.scale.y = .15 * b; zzz.material.opacity = Math.max(0, zzz.material.opacity - .004); zzz.position.y = .45 + (1 - zzz.material.opacity) * .15; });
  blob(-.5, 1.3, .7, .825, .3);
  // cuộn len
  const yarn = mesh(new THREE.SphereGeometry(.08, 24, 16), new THREE.MeshStandardMaterial({ color: '#e6d9c4', roughness: 1 }), .62, .84, 1.12);
  const yt = mesh(new THREE.TorusGeometry(.11, .005, 4, 30, 1.6), new THREE.MeshStandardMaterial({ color: '#d8c8b0' }), .59, .77, 1.02); yt.rotation.x = Math.PI / 2;
}
function textSprite(t, col, w = 256, h = 64, font = '600 40px Quicksand, sans-serif'){ const [c, g] = cnv(w, h); g.font = font; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, w / 2, h / 2); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx; }

/* ---------- bàn + đèn thả + cốc ---------- */
let lampLight, lampBulb, steam = [];
function table(){
  const top = box(.6, .045, 1.05, M.wood, -.78, .74, -.35, .015);
  cyl(.025, .025, .72, M.metal, -.62, .37, -.35);
  cyl(.17, .17, .015, M.metal, -.62, .008, -.35, 32);
  // cốc + hơi
  const mug = cyl(.04, .036, .09, new THREE.MeshStandardMaterial({ color: '#f7f4ef', roughness: .3 }), -.7, .81, -.12);
  const h = mesh(new THREE.TorusGeometry(.025, .007, 8, 16), mug.material, -.658, .81, -.12); h.rotation.y = 0;
  cyl(.034, .034, .005, new THREE.MeshStandardMaterial({ color: '#3a1d0e', roughness: .2 }), -.7, .85, -.12);
  for (let k = 0; k < 4; k++){ const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: '#ffffff', transparent: true, opacity: 0, depthWrite: false })); s.position.set(-.7, .9, -.12); scene.add(s); steam.push({ s, o: k / 4, x: -.7, z: -.12, y: .88 }); }
  // sách mở, xúc xắc
  const pg = new THREE.MeshStandardMaterial({ color: '#f8f4ec', roughness: .9 });
  const b1 = box(.15, .012, .21, pg, -.9, .77, -.5); b1.rotation.z = .08;
  const b2 = box(.15, .012, .21, pg, -.75, .77, -.5); b2.rotation.z = -.08;
  box(.32, .01, .23, new THREE.MeshStandardMaterial({ color: '#5b3a22' }), -.825, .763, -.5);
  const dm = new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: .4 });
  const d1 = box(.035, .035, .035, dm, -.9, .785, -.72, .006); d1.rotation.y = .5; const d2 = box(.035, .035, .035, dm, -.84, .785, -.78, .006); d2.rotation.y = 1.1;
  const dice = new THREE.Group(); scene.add(dice); dice.add(d1, d2); hit(dice, 'dice', 'Gieo xúc xắc');
  // đèn thả cầu
  const cord = cyl(.004, .004, .42, M.black, -.75, ceilY(-.75) - .21, -.35, 6);
  lampBulb = mesh(new THREE.SphereGeometry(.1, 28, 20), new THREE.MeshStandardMaterial({ color: '#fff3dd', emissive: '#ffd9a0', emissiveIntensity: 2.2, roughness: .3 }), -.75, ceilY(-.75) - .48, -.35);
  lampLight = new THREE.PointLight('#ffd6a6', 2.2, 3.5, 1.4); lampLight.position.copy(lampBulb.position).add(new THREE.Vector3(0, -.12, 0)); scene.add(lampLight);
  hit(lampBulb, 'lamp', 'Bật / tắt đèn'); lampBulb.userData.keepGlow = true;
  lampHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: '#ffd6a6', transparent: true, opacity: .7, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); lampHalo.scale.setScalar(.75); lampHalo.position.copy(lampBulb.position); scene.add(lampHalo);
  // ghế đẩu
  [[-.2, -.75], [-.2, -.2]].forEach(([x, z], k) => { cyl(.13, .13, .07, M.leather, x, .44, z, 24); cyl(.02, .02, .4, M.metal, x, .2, z, 8); cyl(.12, .12, .01, M.metal, x, .005, z, 16); blob(x, z, .5); });
  blob(-.78, -.35, 1.1, .002, .45);
}

/* ---------- bếp bên phải ---------- */
let kettle, steamK = [], whistle = 0;
function kitchen(){
  const z0 = -.4, z1 = -2.0, zc = (z0 + z1) / 2, len = z0 - z1, x = W - .29;
  const doors = new THREE.MeshStandardMaterial({ map: tex(doorsTex(), 1, 1), roughness: .6 });
  box(.56, .86, len, M.white, x, .43, zc);
  const fr = mesh(new THREE.PlaneGeometry(len, .78), doors, x - .285, .44, zc); fr.rotation.y = -Math.PI / 2;
  box(.62, .045, len + .04, M.wood, x - .02, .885, zc, .01);
  // bồn rửa + vòi
  box(.34, .01, .38, new THREE.MeshStandardMaterial({ color: '#f2efe9', roughness: .2 }), x, .912, -1.25);
  box(.28, .012, .32, new THREE.MeshStandardMaterial({ color: '#d8d3ca', roughness: .15 }), x, .915, -1.25);
  const fc = new THREE.CatmullRomCurve3([new THREE.Vector3(x + .18, .91, -1.25), new THREE.Vector3(x + .18, 1.12, -1.25), new THREE.Vector3(x + .1, 1.17, -1.25), new THREE.Vector3(x + .02, 1.08, -1.25)]);
  const tap = mesh(new THREE.TubeGeometry(fc, 20, .011, 8), M.metal); hit(tap, 'tap', 'Mở vòi nước');
  // ấm đỏ
  kettle = new THREE.Group(); kettle.position.set(x - .02, .91, -.7); scene.add(kettle);
  const red = new THREE.MeshStandardMaterial({ color: '#c08a5a', roughness: .22, metalness: .95 });
  const body = mesh(new THREE.SphereGeometry(.1, 28, 20), red, 0, .08, 0, kettle); body.scale.set(1, .82, 1);
  mesh(new THREE.CylinderGeometry(.04, .05, .03, 20), red, 0, .155, 0, kettle);
  mesh(new THREE.SphereGeometry(.018, 10, 8), M.black, 0, .18, 0, kettle);
  const sp = mesh(new THREE.CylinderGeometry(.012, .022, .12, 10), red, -.1, .1, 0, kettle); sp.rotation.z = .9;
  const hd = mesh(new THREE.TorusGeometry(.07, .01, 8, 20, Math.PI), M.wood, 0, .14, 0, kettle); hd.rotation.y = Math.PI / 2;
  hit(kettle, 'kettle', 'Đun nước');
  for (let k = 0; k < 6; k++){ const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, transparent: true, opacity: 0, depthWrite: false })); scene.add(s); steamK.push({ s, o: k / 6 }); }
  // cặp lồng, thớt, lọ gia vị, chậu cây
  const jar = new THREE.MeshStandardMaterial({ color: '#f6f1e6', transparent: true, opacity: .75, roughness: .08 });
  [0, 1, 2].forEach(k => { cyl(.03, .03, .1 - k * .015, jar, x + .14, .96 - k * .007, -1.82 + k * .07, 16); cyl(.031, .031, .014, M.wood, x + .14, 1.015 - k * .015, -1.82 + k * .07, 16); });
  box(.2, .02, .28, M.wood, x - .1, .917, -1.6, .006);
  plant(W - .09, WIN.y0 - .04, -1.9, 1.0); plant(-W + .09, WIN.y0 - .04, .45, .9); plant(-W + .09, WIN.y0 - .04, -1.15, .8);
  // tay nắm đồng thau trên cánh tủ
  for (let k = 0; k < 3; k++) box(.012, .012, .1, M.metal, x - .29, .74, z0 - .2 - k * len / 3, .004);
  blob(x - .2, zc, 1.8, .002, .4);
}
function doorsTex(){ const [c, g] = cnv(512, 256); g.fillStyle = '#f6f3ee'; g.fillRect(0, 0, 512, 256); for (let k = 0; k < 3; k++){ const x = 10 + k * 168; g.strokeStyle = 'rgba(80,60,40,.25)'; g.lineWidth = 3; g.strokeRect(x, 12, 156, 232); } return c; }
function plant(x, y, z, s = 1){ const gp = new THREE.Group(); gp.position.set(x, y, z); gp.scale.setScalar(s); scene.add(gp); cyl(.05, .04, .08, M.pot, 0, .04, 0, 16, gp); for (let k = 0; k < 9; k++){ const l = mesh(new THREE.SphereGeometry(.035, 8, 6), M.plant, Math.cos(k * 2.4) * .035, .1 + (k % 3) * .03, Math.sin(k * 2.4) * .035, gp); l.scale.set(.6, 1.6, .3); l.rotation.set(Math.sin(k) * .6, k * 2.4, Math.cos(k) * .6); } return gp; }

/* ---------- dây đèn fairy lights ---------- */
let bulbs, halos, bulbCols = [], stringLights = [], lampHalo;
const MOODS = [['#ffd9a8', '#ffcf94'], ['#ff8fb8', '#ffb3d0'], ['#7fd8ff', '#a8e6ff'], ['#ffc27a', '#ff8fb8', '#7fd8ff', '#b9f08a']];
function fairy(){
  const pts = [];
  [-1, 1].forEach(s => { const x = s * (W - .1); for (let z = ZR - .1; z > ZF + .1; z -= .07){ const f = ((ZR - z) % .7) / .7; pts.push(new THREE.Vector3(x, ceilY(x) - .02 - Math.sin(f * Math.PI) * .09, z)); } });
  for (let x = -W + .15; x < W - .15; x += .08){ const f = (x + W) / (2 * W); pts.push(new THREE.Vector3(x, ceilY(x) - .03 - Math.sin(f * Math.PI) * .12, ZR - .12)); }
  const n = pts.length; bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.014, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), n);
  const m4 = new THREE.Matrix4(); pts.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); bulbs.setMatrixAt(i, m4); bulbs.setColorAt(i, new THREE.Color('#ffd9a8')); bulbCols.push(i); });
  scene.add(bulbs);
  const hg = new THREE.BufferGeometry().setFromPoints(pts), hc = new Float32Array(pts.length * 3); hg.setAttribute('color', new THREE.BufferAttribute(hc, 3));
  halos = new THREE.Points(hg, new THREE.PointsMaterial({ map: GLOW, size: .11, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: .55 }));
  scene.add(halos);
  const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.filter((p, i) => i % 1 === 0)), new THREE.LineBasicMaterial({ color: '#2a1a10' })); // dây
  [-1, 1].forEach(s => { const ps = pts.filter(p => Math.abs(p.x - s * (W - .1)) < .01); scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ps), new THREE.LineBasicMaterial({ color: '#8a6a4a' }))); });
  const sl = new THREE.PointLight('#ffd2a0', 1.5, 6, 1.2); sl.position.set(0, 1.78, .2); scene.add(sl); stringLights.push(sl);
}

/* ---------- lịch tường, đồng hồ ---------- */
let clockH, clockM, calTex, calDay = -1;
function wallBits(){
  const [c] = cnv(256, 320); calTex = new THREE.CanvasTexture(c); calTex.colorSpace = THREE.SRGBColorSpace;
  const cal = mesh(new THREE.PlaneGeometry(.3, .375), new THREE.MeshStandardMaterial({ map: calTex, roughness: .9 }), -W + .012, 1.15, .88); cal.rotation.y = Math.PI / 2;
  drawCal(); hit(cal, 'calendar', 'Hôm nay');
  // đồng hồ trên vách ngăn
  const [cc, g] = cnv(256, 256); g.fillStyle = '#fbf8f3'; g.beginPath(); g.arc(128, 128, 124, 0, TAU); g.fill(); g.strokeStyle = '#c9a46a'; g.lineWidth = 8; g.stroke();
  g.fillStyle = '#3a2618'; for (let k = 0; k < 12; k++){ const a = k / 12 * TAU; g.save(); g.translate(128 + Math.sin(a) * 100, 128 - Math.cos(a) * 100); g.rotate(a); g.fillRect(-2, -10, 4, k % 3 ? 10 : 20); g.restore(); }
  const ct = new THREE.CanvasTexture(cc); ct.colorSpace = THREE.SRGBColorSpace;
  const cx = .82, cy = 1.5, cz = ZF + .005;
  cyl(.13, .13, .03, M.metal, cx, cy, cz + .015, 32).rotation.x = Math.PI / 2;
  mesh(new THREE.CircleGeometry(.115, 32), new THREE.MeshStandardMaterial({ map: ct, roughness: .6 }), cx, cy, cz + .032);
  clockH = new THREE.Group(); clockH.position.set(cx, cy, cz + .036); scene.add(clockH); box(.008, .06, .004, M.black, 0, .03, 0, 0, clockH);
  clockM = new THREE.Group(); clockM.position.set(cx, cy, cz + .04); scene.add(clockM); box(.005, .09, .004, M.black, 0, .045, 0, 0, clockM);
  // tranh phong cảnh trên vách phải
  const [pc, pg] = cnv(256, 340); pg.fillStyle = '#f3ede4'; pg.fillRect(0, 0, 256, 340);
  pg.fillStyle = '#c49464'; pg.beginPath(); pg.arc(150, 140, 62, 0, TAU); pg.fill();
  pg.fillStyle = '#5b3a22'; pg.beginPath(); pg.ellipse(105, 215, 70, 46, -.3, 0, TAU); pg.fill();
  pg.strokeStyle = '#2a1c14'; pg.lineWidth = 3; pg.beginPath(); pg.moveTo(40, 280); pg.bezierCurveTo(100, 230, 160, 300, 220, 250); pg.stroke();
  const ptx = new THREE.CanvasTexture(pc); ptx.colorSpace = THREE.SRGBColorSpace;
  box(.025, .5, .38, M.wood, W - .02, 1.12, .4);
  const poster = mesh(new THREE.PlaneGeometry(.33, .44), new THREE.MeshStandardMaterial({ map: ptx, roughness: .8 }), W - .036, 1.12, .4); poster.rotation.y = -Math.PI / 2;
  // kệ nhỏ trên vách ngăn bên trái: cây + đèn dầu
  box(.36, .025, .13, M.wood, -.82, 1.3, ZF + .07);
  plant(-.9, 1.315, ZF + .07, .85);
  const lan = mesh(new THREE.CylinderGeometry(.025, .03, .09, 16), new THREE.MeshStandardMaterial({ color: '#fff3e0', emissive: '#ffc880', emissiveIntensity: 1.2, transparent: true, opacity: .92 }), -.72, 1.36, ZF + .07);
}
function drawCal(){
  const d = new Date(); if (d.getDate() === calDay) return; calDay = d.getDate();
  const c = calTex.image, g = c.getContext('2d'), DOW = ['CHỦ NHẬT', 'THỨ HAI', 'THỨ BA', 'THỨ TƯ', 'THỨ NĂM', 'THỨ SÁU', 'THỨ BẢY'];
  g.fillStyle = '#fbf8f3'; g.fillRect(0, 0, 256, 320); g.fillStyle = '#5b3a22'; g.fillRect(0, 0, 256, 70);
  g.fillStyle = '#fff'; g.font = '700 25px Quicksand, sans-serif'; g.textAlign = 'center'; g.fillText('THÁNG ' + (d.getMonth() + 1) + ' · ' + d.getFullYear(), 128, 46);
  g.fillStyle = '#3a2618'; g.font = '600 150px Quicksand, sans-serif'; g.fillText(d.getDate(), 128, 220);
  g.fillStyle = '#3a2a1a'; g.font = '600 30px Quicksand, sans-serif'; g.fillText(DOW[d.getDay()], 128, 280);
  
  calTex.needsUpdate = true;
}

/* ---------- cabin lái: táp-lô, radio, vô-lăng, cần số, gạt mưa ---------- */
let radioTex, radioCtx, radioText = 'RADIO · OFF', radioScroll = 0, wiperL, wiperR, charm, gear;
function cab(){
  const fl = box(W * 2, .02, -ZF + ZC, M.black, 0, .01, (ZF + ZC) / 2);
  const dash = box(W * 2, .26, .55, M.wood, 0, .82, ZC + .3, .05);
  box(W * 2, .7, .12, M.black, 0, .35, ZC + .1);
  // kính lái (shader)
  const gm = glass(W * 2 - .06, .78, 0, true), ws = mesh(new THREE.PlaneGeometry(W * 2 - .02, .8), gm, 0, 1.33, ZC - .02); ws.rotation.x = -.28; hit(ws, 'wipers', 'Gạt mưa', { mat: gm });
  box(W * 2, .06, .06, M.black, 0, 1.75, ZC + .05); box(W * 2, .05, .06, M.black, 0, .95, ZC + .16);
  // gạt mưa
  [-.4, .3].forEach((x, k) => { const p = new THREE.Group(); p.position.set(x, .97, ZC + .12); p.rotation.x = -.28; scene.add(p); box(.012, .62, .012, M.black, 0, .31, 0, 0, p); p.rotation.z = 1.35; k ? (wiperR = p) : (wiperL = p); });
  // ghế
  const seat = M.leather;
  [-.43, .43].forEach(x => { box(.44, .14, .46, seat, x, .5, ZC + .66, .06); const bk = box(.44, .6, .12, seat, x, .86, ZC + .88, .06); bk.rotation.x = .1; box(.28, .14, .1, seat, x, 1.24, ZC + .9, .05); cyl(.08, .1, .42, M.black, x, .22, ZC + .66, 12); });
  // vô-lăng
  const wh = mesh(new THREE.TorusGeometry(.17, .02, 10, 32), M.leather, -.43, 1.05, ZC + .48); wh.rotation.x = -.5;
  box(.03, .3, .03, M.black, -.43, 1.0, ZC + .4).rotation.x = .8;
  // cần số
  gear = new THREE.Group(); gear.position.set(-.17, .5, ZC + .85); gear.scale.setScalar(.85); scene.add(gear);
  cyl(.012, .012, .35, M.metal, 0, .17, 0, 8, gear); mesh(new THREE.SphereGeometry(.04, 16, 12), new THREE.MeshStandardMaterial({ color: '#2a1a10', roughness: .3 }), 0, .36, 0, gear);
  box(.15, .1, .28, M.black, -.17, .45, ZC + .8);
  hit(gear, 'gear', 'Lái xe / đỗ xe');
  // còi
  const horn = mesh(new THREE.CylinderGeometry(.04, .04, .02, 16), M.metal, -.43, 1.05, ZC + .48); horn.rotation.x = Math.PI / 2 - .5; hit(horn, 'horn', 'Bấm còi');
  // radio trên táp-lô
  const [rc, rg] = cnv(512, 128); radioCtx = rg; radioTex = new THREE.CanvasTexture(rc); radioTex.colorSpace = THREE.SRGBColorSpace;
  const radio = new THREE.Group(); radio.position.set(.05, .84, ZC + .58); radio.rotation.x = -.15; scene.add(radio);
  box(.46, .15, .06, new THREE.MeshStandardMaterial({ color: '#f3efe8', roughness: .35 }), 0, 0, 0, .01, radio);
  const scr = mesh(new THREE.PlaneGeometry(.3, .075), new THREE.MeshBasicMaterial({ map: radioTex, toneMapped: false }), -.03, .015, .031, radio); scr.userData.keepMat = true;
  [-.19, .16].forEach(x => { const k = mesh(new THREE.CylinderGeometry(.022, .022, .02, 20), M.metal, x, .01, .04, radio); k.rotation.x = Math.PI / 2; });
  box(.24, .008, .01, M.black, -.03, -.045, .031, 0, radio);
  hit(radio, 'radio', 'Radio');
  
  // gương chiếu hậu + bùa treo
  box(.26, .07, .03, M.black, 0, 1.7, ZC + .2, .02);
  charm = new THREE.Group(); charm.position.set(0, 1.66, ZC + .2); scene.add(charm);
  cyl(.002, .002, .14, M.black, 0, -.07, 0, 4, charm); const ch = mesh(new THREE.OctahedronGeometry(.026), M.metal, 0, -.15, 0, charm);
  drawRadio();
}
function drawRadio(){
  const g = radioCtx; g.fillStyle = '#1a1410'; g.fillRect(0, 0, 512, 128);
  g.fillStyle = S.radioOn ? '#ffd9a8' : '#6a5440'; g.font = '700 52px "VT323", "Courier New", monospace'; g.textBaseline = 'middle';
  const t = radioText + '     ', w = g.measureText(t).width;
  if (w > 480 && S.radioOn){ const x = 16 - (radioScroll % w); g.fillText(t, x, 58); g.fillText(t, x + w, 58); } else g.fillText(radioText, 16, 58);
  if (S.radioOn){ for (let k = 0; k < 24; k++){ const h = 6 + Math.abs(Math.sin(performance.now() * .006 + k * 1.7)) * 16; g.fillStyle = 'rgba(255,217,168,.5)'; g.fillRect(16 + k * 20, 122 - h, 12, h); } }
  radioTex.needsUpdate = true;
}

/* ---------- tivi gập trên trần (kéo xuống) ---------- */
let tv, tvTex, tvCtx, tvTitle = '', tvLight;
function ceilingTV(){
  tv = new THREE.Group(); tv.position.set(0, 1.86, -2.05); scene.add(tv);
  box(.16, .04, .1, M.black, 0, .02, 0);
  const body = new THREE.Group(); body.position.y = -.01; tv.add(body);
  box(1.04, .47, .04, new THREE.MeshStandardMaterial({ color: '#1c1714', roughness: .35, metalness: .2 }), 0, -.26, 0, .02, body);
  box(1.06, .025, .045, M.wood, 0, -.5, 0, .008, body);
  const [c, g] = cnv(1024, 440); tvCtx = g; tvTex = new THREE.CanvasTexture(c); tvTex.colorSpace = THREE.SRGBColorSpace;
  const scr = mesh(new THREE.PlaneGeometry(.98, .42), new THREE.MeshBasicMaterial({ map: tvTex, toneMapped: false }), 0, -.26, .021, body); scr.userData.keepMat = true;
  tv.userData.body = body; hit(tv, 'tv', 'Kéo tivi xuống');
  tvLight = new THREE.PointLight('#9fc4ff', 0, 3.5, 1.6); tvLight.position.set(0, 1.55, -1.6); scene.add(tvLight);
}
function drawTV(t){
  const g = tvCtx, w = 1024, h = 440;
  if (S.tvPlaying){
    const gr = g.createLinearGradient(0, 0, w, h); const hue = (t * 20) % 360;
    gr.addColorStop(0, `hsl(${hue},60%,30%)`); gr.addColorStop(1, `hsl(${(hue + 80) % 360},60%,18%)`); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 6; k++){ g.fillStyle = `hsla(${(hue + k * 50) % 360},70%,60%,.12)`; g.beginPath(); g.arc((Math.sin(t * .3 + k) * .4 + .5) * w, (Math.cos(t * .4 + k * 2) * .3 + .5) * h, 90 + k * 20, 0, TAU); g.fill(); }
    g.fillStyle = '#fff'; g.font = '700 44px Quicksand, sans-serif'; g.textAlign = 'left'; g.fillText('▶  ĐANG CHIẾU', 50, 80);
    g.font = '600 36px Quicksand, sans-serif'; wrap(g, tvTitle || 'YouTube', 50, 150, w - 100, 46);
  } else {
    g.fillStyle = '#0c0a14'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4){ g.fillStyle = `rgba(255,255,255,${.02 + Math.random() * .03})`; g.fillRect(0, y, w, 1); }
    g.fillStyle = '#f3e6d6'; g.font = '700 64px Quicksand, sans-serif'; g.textAlign = 'center'; g.fillText('MUSIC VANS', w / 2, h / 2 - 10);
    g.fillStyle = 'rgba(255,220,200,.6)'; g.font = '500 30px Quicksand, sans-serif'; g.fillText('dán link YouTube để chiếu', w / 2, h / 2 + 46);
  }
  tvTex.needsUpdate = true;
}
function wrap(g, text, x, y, mw, lh){ const words = String(text).split(' '); let line = '', n = 0; for (const wd of words){ const t = line + wd + ' '; if (g.measureText(t).width > mw && line){ g.fillText(line, x, y + n * lh); line = wd + ' '; if (++n > 4) return; } else line = t; } g.fillText(line, x, y + n * lh); }

/* ---------- rèm cửa ---------- */
const curtains = [];
function curtainsBuild(){
  const all = [...WIN.L.map(w => [-1, w]), ...WIN.R.map(w => [1, w])];
  all.forEach(([s, [a, b]]) => {
    const z0 = Math.min(a, b), z1 = Math.max(a, b), half = (z1 - z0) / 2 + .06, x = s * (W - .07);
    box(.012, .012, z1 - z0 + .3, M.metal, x, WIN.y1 + .05, (z0 + z1) / 2);
    [[z0 - .1, 1], [z1 + .1, -1]].forEach(([anchor, dir]) => {
      const geo = new THREE.PlaneGeometry(1, .62, 28, 1), m = new THREE.Mesh(geo, M.curtain); m.frustumCulled = false; scene.add(m);
      const c = { m, geo, anchor, dir, x, half, s }; curtains.push(c); layCurtain(c, 0); hit(m, 'curtain', 'Kéo rèm');
      const tie = mesh(new THREE.TorusGeometry(.03, .008, 6, 14), M.metal, x, WIN.y0 + .18, anchor + dir * .09); tie.rotation.y = Math.PI / 2; tie.userData.dyn = true; c.tie = tie;
    });
  });
}
function layCurtain(c, k){
  const p = c.geo.attributes.position, L = .17 + (c.half - .07) * k, folds = 6, amp = .03 - .016 * k;
  for (let i = 0; i < p.count; i++){
    const col = i % 29, top = i < 29, t = col / 28;
    const pinch = top ? 1 : (1 - (1 - k) * .55);                       // buộc lại ở dưới khi mở
    const z = c.anchor + c.dir * t * L * pinch;
    const xo = Math.sin(t * folds * Math.PI) * amp;
    p.setXYZ(i, c.x - c.s * (xo + .02), top ? WIN.y1 + .04 : WIN.y1 - .58, z);
  }
  p.needsUpdate = true; c.geo.computeVertexNormals();
  if (c.tie) c.tie.visible = k < .3;
}

/* ---------- KỆ BĂNG ĐĨA (vách đuôi, trên đầu giường) ---------- */
const shelfItems = []; let shelfGroup;
function shelfBuild(){
  shelfGroup = new THREE.Group(); scene.add(shelfGroup);
  const zB = ZR - .005, depth = .2, zF = zB - depth;
  box(2.0, .62, .02, M.wood, 0, 1.27, zB - .01, 0, shelfGroup);
  box(1.2, .28, .02, M.wood, 0, 1.72, zB - .01, 0, shelfGroup);
  [[.98, 2.02], [1.27, 2.02], [1.56, 1.96]].forEach(([y, w]) => box(w, .025, depth + .02, M.oak, 0, y, zB - depth / 2, .004, shelfGroup));
  [-1.0, 1.0].forEach(x => box(.025, .62, depth + .02, M.oak, x, 1.27, zB - depth / 2, .004, shelfGroup));
  [1.125, 1.415].forEach(y => box(.02, .27, depth, M.oak, -.35, y, zB - depth / 2, 0, shelfGroup));
  // loa nhỏ + chậu cây trang trí trên tầng trên
  box(.12, .17, .12, M.wood, .52, 1.66, zB - .09, .012, shelfGroup);
  const cone = mesh(new THREE.CircleGeometry(.04, 24), M.black, .52, 1.68, zB - .151, shelfGroup); cone.rotation.y = Math.PI;
  plant(-.72, 1.575, zB - .1, .95);
}
const PAL = ['#f3eee6', '#5b3a22', '#c49464', '#2a2420', '#d9cbb5', '#8a5a34', '#e8e2d8', '#6b5a4a', '#b8a48a', '#3d342e'];
function spineTex(name, kind, k){
  const vert = kind !== 'music';
  const [c, g] = vert ? cnv(64, 512) : cnv(512, 80);
  const bg = PAL[k % PAL.length], fg = ['#f3eee6', '#d9cbb5', '#e8e2d8', '#c49464', '#b8a48a'].includes(bg) ? '#2a1c12' : '#fffaf0';
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  if (kind === 'music'){ g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(0, 14, 512, 52); g.fillStyle = '#2a2018'; g.font = '700 38px Kalam, Quicksand, sans-serif'; g.textBaseline = 'middle'; g.fillText(name.slice(0, 22), 14, 42); }
  else { g.save(); g.translate(32, 500); g.rotate(-Math.PI / 2); g.fillStyle = fg; g.font = (kind === 'tv' ? '700 34px' : '700 36px') + ' Quicksand, sans-serif'; g.textBaseline = 'middle'; g.fillText(name.slice(0, 24), 8, 0); g.restore(); if (kind === 'tv'){ g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, 64, 40); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return [t, bg];
}
export function setShelf(items){
  shelfItems.forEach(o => { (o.parent || shelfGroup).remove(o); const i = hits.indexOf(o); if (i >= 0) hits.splice(i, 1); }); shelfItems.length = 0;
  const zB = ZR - .025;
  // đĩa than (radio) dựng gáy ở ngăn trái tầng dưới; băng cassette xếp mặt trước trên 4 bậc; băng VHS ở tầng trên
  const vinyl = { y: .995, x: -.98, max: -.37 }, vhs = { y: 1.575, x: -.58, max: .44 };
  const tiers = [{ y: 1.285, z: zB - .1, x: -.94, max: .94 }, { y: 1.375, z: zB - .045, x: -.94, max: .94, riser: true }, { y: .995, z: zB - .1, x: -.31, max: .96 }, { y: 1.085, z: zB - .045, x: -.31, max: .96, riser: true }];
  const order = { radio: ['vinyl', 'cas', 'vhs'], music: ['cas', 'vhs', 'vinyl'], tv: ['vhs', 'cas', 'vinyl'] };
  items.forEach((it, k) => {
    const kind = it.kind || 'music';
    for (const slot of order[kind] || order.music){
      if (slot === 'cas'){
        const t = tiers.find(t => t.x + .105 <= t.max); if (!t) continue;
        const m = new THREE.Mesh(new THREE.BoxGeometry(.105, .068, .016), casMats(it.name, k));
        if (t.riser && !t.r){ t.r = box(t.max - t.x + .02, .078, .06, M.wood, (t.x + t.max) / 2, t.y - .04 + .0125, t.z, 0, shelfGroup); shelfItems.push(t.r); }
        m.position.set(t.x + .0525, t.y + .0125 + .034, t.z); m.rotation.x = -.18; m.rotation.z = Math.sin(k * 5.3) * .03; t.x += .117;
        place(m, it, k); return;
      }
      const row = slot === 'vinyl' ? vinyl : vhs, w = slot === 'vhs' ? .03 : .014;
      if (row.x + w > row.max) continue;
      const h = slot === 'vhs' ? .19 : .25, d = slot === 'vhs' ? .105 : .25, sk = slot === 'vhs' ? 'tv' : 'radio';
      const [tx, bg] = spineTex(it.name, sk, k), side = new THREE.MeshStandardMaterial({ color: bg, roughness: .7 });
      const art = sk === 'radio' ? new THREE.MeshStandardMaterial({ map: sleeveArt(it.name, k), roughness: .7 }) : side;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [art, art, side, side, side, new THREE.MeshStandardMaterial({ map: tx, roughness: .6 })]);
      m.position.set(row.x + w / 2, row.y + .0125 + h / 2, zB - d / 2 - .005); row.x += w + .003;
      place(m, it, k); return;
    }
  });
  function place(m, it, k){ m.userData.base = m.position.clone(); shelfGroup.add(m); hit(m, 'shelf', it.name, { idx: k }); shelfItems.push(m); }
}
function casMats(name, k){
  const [c, g] = cnv(256, 166), body = PAL[k % PAL.length], stripe = PAL[(k * 3 + 1) % PAL.length];
  g.fillStyle = body; g.fillRect(0, 0, 256, 166);
  g.fillStyle = '#fbf8f3'; g.fillRect(14, 12, 228, 92); g.fillStyle = stripe; g.fillRect(14, 96, 228, 8);
  g.fillStyle = '#2a2018'; g.font = '600 26px Quicksand, sans-serif'; g.textBaseline = 'middle';
  const t = name.length > 17 ? name.slice(0, 16) + '…' : name; g.fillText(t, 24, 54);
  g.fillStyle = '#1a1a1a'; g.beginPath(); g.roundRect(64, 116, 128, 36, 18); g.fill();
  g.fillStyle = '#ddd'; [92, 164].forEach(x => { g.beginPath(); g.arc(x, 134, 12, 0, TAU); g.fill(); });
  g.fillStyle = 'rgba(0,0,0,.25)'; [30, 226].forEach(x => { g.beginPath(); g.arc(x, 140, 6, 0, TAU); g.fill(); });
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
  const side = new THREE.MeshStandardMaterial({ color: body, roughness: .45 });
  return [side, side, side, side, side, new THREE.MeshStandardMaterial({ map: tx, roughness: .4 })];
}
function sleeveArt(name, k){
  const [c, g] = cnv(256, 256), a = PAL[k % PAL.length], b = PAL[(k + 3) % PAL.length];
  g.fillStyle = a; g.fillRect(0, 0, 256, 256); g.fillStyle = b; g.beginPath(); g.arc(128, 128, 90, 0, TAU); g.fill();
  g.fillStyle = '#111'; g.beginPath(); g.arc(128, 128, 60, 0, TAU); g.fill(); g.fillStyle = a; g.beginPath(); g.arc(128, 128, 16, 0, TAU); g.fill();
  g.fillStyle = '#fff'; g.font = '700 22px Quicksand, sans-serif'; g.fillText(name.slice(0, 18), 12, 240);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* ======================= CAMERA + ĐIỀU KHIỂN ======================= */
export const VIEWS = {
  bed:     { label: 'Giường',  pos: [0, 1.22, 2.45],  look: [0, 1.08, -2] },
  table:   { label: 'Bàn',     pos: [.3, 1.18, .75],  look: [-1.1, .82, -.75] },
  kitchen: { label: 'Bếp',     pos: [-.25, 1.3, .3],  look: [1.0, .92, -1.25] },
  tv:      { label: 'Tivi',    pos: [0, 1.2, .2],     look: [0, 1.6, -2.2] },
  cab:     { label: 'Ghế lái', pos: [-.42, 1.3, -3.14], look: [-.28, 1.0, -5] },
  shelf:   { label: 'Kệ băng đĩa', pos: [0, 1.3, 1.45], look: [0, 1.24, 2.9] }
};
const cam = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, tPos: new THREE.Vector3(), tYaw: 0, tPitch: 0, uYaw: 0, uPitch: 0, view: 'bed' };
function dirOf(v){ const p = new THREE.Vector3(...v.pos), l = new THREE.Vector3(...v.look).sub(p).normalize(); return { p, yaw: Math.atan2(-l.x, -l.z), pitch: Math.asin(l.y) }; }
export function setView(name){
  const v = VIEWS[name]; if (!v) return; cam.view = name; const d = dirOf(v);
  cam.tPos.copy(d.p);
  let dy = d.yaw - cam.yaw; while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU;
  cam.tYaw = cam.yaw + dy; cam.tPitch = d.pitch; cam.uYaw = 0; cam.uPitch = 0; lastInput = performance.now();
  emit('view', name);
}
export const currentView = () => cam.view;

/* ======================= TRẠNG THÁI TỪ APP ======================= */
export function setRadio(text, on){ radioText = text; S.radioOn = on; drawRadio(); }
export function setTV(down, playing, title){ S.tvTarget = down ? 1 : 0; S.tvPlaying = !!playing; if (title != null) tvTitle = title; }
export function setLamp(on){ S.lamp = on; }
export function cycleMood(){ S.mood = (S.mood + 1) % (MOODS.length + 1); return S.mood; }
export function setMood(m){ S.mood = m; }
export function setRain(level){ S.rain = level; }
export function setTheme(k){ S.theme = k; }
export function setDrive(on){ S.drive = on; }
export function setCurtains(closed){ S.curtain = closed ? 1 : 0; }
export function toggleCurtains(){ S.curtain = S.curtain ? 0 : 1; return S.curtain; }
export function setDim(on){ S.dimT = on ? 1 : 0; }
export function flash(){ S.flash = 1; }
export function wipe(){ S.wipe = 1; }
export function wipersOnce(){ S.wipers = 1; }
export function catPurr(){ zzz.material.opacity = 1; }
export function kettleBoil(){ whistle = 1; }
export function on(ev, f){ (listeners[ev] = listeners[ev] || []).push(f); }

/* ======================= KHỞI TẠO ======================= */
export function init(canvas){
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });   // luôn khử răng cưa cho hình mịn
  PR.max = Math.min(Math.max(devicePixelRatio || 1, 1), WEAK ? 1 : 2); PR.min = WEAK ? .9 : 1; PR.cur = PR.max; renderer.setPixelRatio(PR.cur);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  scene = new THREE.Scene(); scene.background = new THREE.Color('#141110');
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .18;
  camera = new THREE.PerspectiveCamera(innerWidth < innerHeight ? 82 : 66, innerWidth / innerHeight, .02, 60);
  clock = new THREE.Clock();
  GLOW = glowDot(); SHADOW = shadowDot(); mats();
  scene.add(new THREE.HemisphereLight('#fff3e6', '#5a4030', .95));
  const key = new THREE.DirectionalLight('#ffe6cc', .55); key.position.set(.3, 2, 1.5); key.target.position.set(0, .6, -1); scene.add(key, key.target);
  const cool = new THREE.DirectionalLight('#8a96ff', .22); cool.position.set(-1, 1, 0); scene.add(cool);
  RAIN.side = rainLayer(WEAK ? 640 : 960, WEAK ? 240 : 360, 8 / 3, 3.7, SIDE_FS);
  RAIN.front = rainLayer(WEAK ? 1024 : 1600, WEAK ? 400 : 625, 2.56, 11.3, ROAD_FS);
  flashLight = new THREE.AmbientLight('#c8d8ff', 0); scene.add(flashLight);
  shell(); bed(); table(); kitchen(); fairy(); wallBits(); cab(); ceilingTV(); curtainsBuild(); shelfBuild();
  const d = dirOf(VIEWS.bed); cam.pos.copy(d.p).add(new THREE.Vector3(0, .25, .25)); cam.yaw = d.yaw; cam.pitch = d.pitch - .2; setView('bed');
  input(canvas);
  addEventListener('resize', resize); resize();
  bake();
  renderer.compile(scene, camera);
  renderer.setAnimationLoop(frame);
}
let lastInput = 0; const poke = () => { lastInput = performance.now(); };
let flashLight; const PR = { max: 1, min: .75, cur: 1, acc: 0, n: 0, t0: 0 }; let lastDraw = 0;
function resize(){ const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 82 : 66; camera.updateProjectionMatrix(); }

/* ---------- chuột / chạm: kéo để nhìn quanh, bấm vào đồ vật ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let hov = null, down = null;
function pick(x, y){ ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); const r = ray.intersectObjects(hits, true)[0]; if (!r) return null; let o = r.object; while (o && !o.userData.act) o = o.userData.root && o.userData.root !== o ? o.userData.root : o.parent; return o && o.userData.act !== 'none' ? o : null; }
function highlight(o, onOff){ if (!o) return; o.traverse(m => { if (m.isMesh && m.material && m.material.emissive && m.userData.em && !m.userData.keepGlow){ m.material.emissive.copy(m.userData.em); if (onOff) m.material.emissive.add(new THREE.Color(.16, .1, .06)); } }); if (o.userData.act === 'shelf' && o.userData.base){ o.position.z = o.userData.base.z - (onOff ? .04 : 0); } }
function input(el){
  ['pointerdown', 'pointermove', 'wheel', 'keydown'].forEach(ev => addEventListener(ev, poke, { passive: true }));
  el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, yaw: cam.uYaw, pitch: cam.uPitch, moved: false, id: e.pointerId }; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => {
    if (down && down.id === e.pointerId){
      const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.abs(dx) + Math.abs(dy) > 5) down.moved = true;
      const k = (e.pointerType === 'touch' ? 2.6 : 2.0) / innerHeight;
      cam.uYaw = Math.max(-1.6, Math.min(1.6, down.yaw + dx * k)); cam.uPitch = Math.max(-.7, Math.min(.6, down.pitch + dy * k));
      if (down.moved){ el.style.cursor = 'grabbing'; emit('hover', null); }
      return;
    }
    const o = pick(e.clientX, e.clientY);
    if (o !== hov){ highlight(hov, false); hov = o; highlight(o, true); el.style.cursor = o ? 'pointer' : 'grab'; }
    emit('hover', o ? { label: o.userData.label, x: e.clientX, y: e.clientY } : null);
  });
  const up = e => { if (!down) return; const d = down; down = null; el.style.cursor = 'grab'; if (!d.moved){ const o = pick(e.clientX, e.clientY); if (o) emit('act', { act: o.userData.act, data: o.userData.data, label: o.userData.label }); } };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', () => { down = null; });
  el.addEventListener('pointerleave', () => { if (!down){ highlight(hov, false); hov = null; emit('hover', null); } });
  el.addEventListener('wheel', e => { cam.uPitch = Math.max(-.7, Math.min(.6, cam.uPitch + e.deltaY * .0008)); }, { passive: true });
}

/* ======================= MỖI KHUNG HÌNH ======================= */
let lastRadio = 0, offset = 0, wiperT = 0, frameN = 0;
const tmpC = new THREE.Color();
let watching = false, skip = 0;
// Gộp mọi đồ vật đứng yên dùng chung một vật liệu thành một khối → giảm số lần vẽ (draw call) từ ~200 xuống vài chục.
// Máy yếu: đổi vật liệu PBR sang Lambert (rẻ hơn nhiều, nhìn gần giống vì phòng chủ yếu là gỗ mờ và vải).
function bake(){
  // 1) vật liệu giống hệt nhau dùng chung một bản (đồ vật bấm được giữ bản riêng để còn sáng lên khi rê chuột)
  const shared = new Map();
  const sig = (m, root) => [m.type, m.color && m.color.getHex(), m.map && m.map.uuid, m.emissive && m.emissive.getHex(), m.emissiveIntensity, m.roughness, m.metalness, m.side, m.transparent, m.opacity, root || ''].join('|');
  const canon = (m, root) => {
    if (!m || Array.isArray(m) || m.isShaderMaterial || !(m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isMeshLambertMaterial)) return m;
    let out = m;
    if (WEAK && m.isMeshStandardMaterial) out = new THREE.MeshLambertMaterial({ color: m.color, map: m.map, emissive: m.emissive, emissiveIntensity: m.emissiveIntensity, side: m.side, transparent: m.transparent, opacity: m.opacity });
    const k = sig(out, root); if (!shared.has(k)) shared.set(k, out); return shared.get(k);
  };
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.keepMat || o.userData.keepGlow || Array.isArray(o.material)) return;
    const root = o.userData.root && o.userData.root !== o ? o.userData.root.uuid : (o.userData.root === o ? o.uuid : '');
    o.material = canon(o.material, root);
    if (o.userData.root && o.material.emissive) o.userData.em = o.material.emissive.clone();
  });
  if (WEAK) scene.environment = null;
  // 2) gộp các mảnh đứng yên có cùng vật liệu thành một khối (trong cả phòng và trong từng đồ vật bấm được)
  const mergeIn = (parent, ok) => {
    const groups = new Map();
    parent.children.slice().forEach(o => { if (o.isMesh && !o.isInstancedMesh && ok(o) && !o.userData.dyn && !o.userData.keepMat && !o.userData.keepGlow && !Array.isArray(o.material) && !o.material.isShaderMaterial && o.frustumCulled && !o.children.length){ const k = o.material.uuid; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); } });
    groups.forEach(list => {
      if (list.length < 2) return;
      const geos = list.map(o => { o.updateMatrix(); const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(o.matrix);
        Object.keys(g.attributes).forEach(a => { if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); });
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        if (!g.attributes.normal) g.computeVertexNormals(); g.clearGroups(); return g; });
      const merged = mergeGeometries(geos, false); geos.forEach(g => g.dispose()); if (!merged) return;
      list.forEach(o => parent.remove(o));
      const m = new THREE.Mesh(merged, list[0].material); Object.assign(m.userData, { root: list[0].userData.root, em: list[0].userData.em }); parent.add(m);
    });
  };
  mergeIn(scene, o => !o.userData.root);
  hits.forEach(h => { if (h.isGroup || (h.children && h.children.length)) mergeIn(h, () => true); });
  mergeIn(shelfGroup, o => !o.userData.root);
  scene.children.forEach(g => { if (g.isGroup && g !== shelfGroup && !g.userData.act) mergeIn(g, o => !o.userData.root); });
}
function frame(){
  // đang xem tivi toàn khung: cảnh phía sau gần như bị che → chỉ vẽ ~12 khung/giây cho nhẹ máy
  if (watching && (skip = (skip + 1) % 5)) return;
  // máy yếu: 30 khung/giây khi đang kéo nhìn, đổi chỗ hay lái xe; đứng yên thì 15 khung/giây (mưa vẫn chảy, máy đỡ nóng)
  const nowMs = performance.now(), busy = nowMs - lastInput < 2500 || S.speed > .02 || (S.tvDown > .02 && S.tvDown < .98);
  if (WEAK && nowMs - lastDraw < (busy ? 31 : 64)) return; lastDraw = nowMs;
  const raw = clock.getDelta(), dt = Math.min(raw, .05), t = clock.elapsedTime; frameN++;
  // tự hạ độ phân giải nếu máy không theo kịp (trung bình > 24 ms/khung), tăng lại khi dư sức
  if (!watching && document.visibilityState === 'visible'){ PR.acc += raw; PR.n++; if (PR.acc > 1.5){ const avg = PR.acc / PR.n, slow = WEAK ? .045 : .024, fast = WEAK ? .036 : .0145; PR.acc = 0; PR.n = 0;
    if (avg > slow && PR.cur > PR.min){ PR.cur = Math.max(PR.min, PR.cur - .1); renderer.setPixelRatio(PR.cur); }
    else if (avg < fast && PR.cur < PR.max){ PR.cur = Math.min(PR.max, PR.cur + .1); renderer.setPixelRatio(PR.cur); } } }
  // camera
  const k = 1 - Math.pow(.0025, dt);
  cam.pos.lerp(cam.tPos, k * .9); cam.yaw += (cam.tYaw + cam.uYaw - cam.yaw) * k; cam.pitch += (cam.tPitch + cam.uPitch - cam.pitch) * k;
  const bob = S.drive && !reduce ? Math.sin(t * 9) * .004 + Math.sin(t * 2.3) * .006 : Math.sin(t * .5) * .002;
  camera.position.copy(cam.pos); camera.position.y += bob;
  camera.rotation.set(0, 0, 0); camera.rotation.order = 'YXZ'; camera.rotation.y = cam.yaw; camera.rotation.x = cam.pitch; camera.rotation.z = S.drive ? Math.sin(t * 1.3) * .006 : 0;
  // mưa, sấm, lái xe
  const rainV = [0, .35, .75, 1.15, 1.5][S.rain] ?? .75;
  S.speed += ((S.drive ? 1 : 0) - S.speed) * (1 - Math.pow(.35, dt));      // tăng / giảm tốc êm
  offset += dt * (.03 + S.speed * 1.8); S.dist += dt * S.speed * 9;
  S.wipe = Math.max(0, S.wipe - dt * .12); S.flash = Math.max(0, S.flash - dt * 2.2);
  S.dim += (S.dimT - S.dim) * k * .6;
  if (S.rain >= 4 && (S.theme === 0 || S.theme === 2) && Math.random() < dt * .05) { S.flash = 1; emit('thunder'); }
  // gạt mưa kính lái
  if (S.drive || S.wipers > 0){ wiperT += dt * 2.6; const a = Math.abs(Math.sin(wiperT)); wiperL.rotation.z = 1.35 - a * 1.9; wiperR.rotation.z = 1.35 - a * 1.9; if (S.wipers > 0){ S.wipers -= dt * .5; if (S.wipers <= 0) wiperT = 0; } } else { wiperL.rotation.z += (1.35 - wiperL.rotation.z) * k; wiperR.rotation.z = wiperL.rotation.z; }
  const wsWipe = (S.drive || S.wipers > 0) ? .55 + .35 * Math.abs(Math.cos(wiperT)) : 0;
  glassMats.forEach(m => { m.uniforms.uFlash.value = S.flash; m.uniforms.uDim.value = S.dim; });
  if (frameN % (WEAK ? 3 : 2) === 0){
    [[RAIN.side, offset, S.wipe], [RAIN.front, S.dist, wsWipe]].forEach(([L, off, wp]) => { const u = L.mat.uniforms; u.uTime.value = t; u.uOff.value = off; u.uRain.value = rainV; u.uWipe.value = wp; u.uTheme.value = S.theme; u.uSpeed.value = S.speed; renderer.setRenderTarget(L.rt); renderer.render(L.sc, RAIN.cam); });
    renderer.setRenderTarget(null);
  }
  flashLight.intensity = S.flash * 2.2;
  // đèn
  const lampOn = S.lamp ? 1 : 0;
  lampLight.intensity += ((lampOn ? 2.2 : 0) * (1 - S.dim * .85) - lampLight.intensity) * k;
  lampBulb.material.emissiveIntensity = (lampOn ? 2.2 : .05) * (1 - S.dim * .7); lampHalo.material.opacity = lampOn ? .7 * (1 - S.dim * .6) : 0;
  const mood = S.mood, pal = mood < MOODS.length ? MOODS[mood] : null;
  if (frameN % 3 === 0){
    for (let i = 0; i < bulbCols.length; i++){
      if (!pal){ tmpC.setRGB(.05, .04, .03); }
      else { tmpC.set(pal[i % pal.length]); const tw = .65 + .35 * Math.sin(t * (1.2 + (i % 7) * .3) + i * 1.7); tmpC.multiplyScalar((mood === 3 ? 1.6 : 1.9) * tw * (1 - S.dim * .5)); }
      bulbs.setColorAt(i, tmpC); halos.geometry.attributes.color.setXYZ(i, tmpC.r * .5, tmpC.g * .5, tmpC.b * .5);
    }
    bulbs.instanceColor.needsUpdate = true; halos.geometry.attributes.color.needsUpdate = true;
  }
  stringLights.forEach(l => { const target = (pal ? 1.5 : .5) * (1 - S.dim * .7); l.intensity += (target - l.intensity) * k; if (pal) l.color.set(pal[0]); });
  // tivi
  S.tvDown += (S.tvTarget - S.tvDown) * (1 - Math.pow(.02, dt));
  tv.rotation.x = (1 - S.tvDown) * -Math.PI / 2 + S.tvDown * .12;
  tvLight.intensity += ((S.tvPlaying ? 1.4 + Math.sin(t * 3) * .3 : 0) * S.tvDown - tvLight.intensity) * k;
  if (S.tvPlaying) tvLight.color.setHSL(((t * 20) % 360) / 360, .5, .6);
  if (frameN % 4 === 0 && S.tvDown > .05) drawTV(t);
  // radio màn hình chạy chữ
  if (S.radioOn && t - lastRadio > .08){ lastRadio = t; radioScroll += 6; drawRadio(); }
  // hơi nước cốc + ấm
  steam.forEach(s => { const p = (t * .25 + s.o) % 1; s.s.position.set(s.x + Math.sin(t + s.o * 9) * .015, s.y + p * .22, s.z); s.s.scale.setScalar(.04 + p * .08); s.s.material.opacity = Math.sin(p * Math.PI) * .18; });
  if (whistle > 0) whistle = Math.max(0, whistle - dt * .12);
  steamK.forEach(s => { const p = (t * .6 + s.o) % 1; s.s.position.set(kettle.position.x - .17 - p * .12, kettle.position.y + .14 + p * .3, kettle.position.z + Math.sin(t * 2 + s.o * 9) * .02); s.s.scale.setScalar(.04 + p * .14); s.s.material.opacity = Math.sin(p * Math.PI) * .45 * whistle; s.s.visible = whistle > .01; });
  kettle.rotation.z = whistle > .5 ? Math.sin(t * 40) * .02 : 0;
  // rèm
  S.curtainT += (S.curtain - S.curtainT) * (1 - Math.pow(.05, dt));
  if (Math.abs(S.curtainT - (curtains._k ?? -1)) > .002){ curtains._k = S.curtainT; curtains.forEach(c => layCurtain(c, S.curtainT)); }
  // bùa treo đung đưa, đồng hồ
  charm.rotation.z = Math.sin(t * (S.drive ? 2.4 : .8)) * (S.drive ? .25 : .05);
  if (frameN % 30 === 0){ const d = new Date(), h = d.getHours() % 12 + d.getMinutes() / 60, m = d.getMinutes() + d.getSeconds() / 60; clockH.rotation.z = -h / 12 * TAU; clockM.rotation.z = -m / 60 * TAU; if (frameN % 1800 === 0) drawCal(); }
  anim.forEach(f => f(t, dt));
  renderer.render(scene, camera);
}
export function wipeWindow(){ S.wipe = 1; }
