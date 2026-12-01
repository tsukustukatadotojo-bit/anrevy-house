/* THE WIRED · sảnh (ảnh nền đại sảnh do Vy chọn: media/hall.jpg)
   Trên ảnh: quả cầu hạt tự chuyển động liên tục (khách không tương tác được), mưa chảy xuống từ khối trần giữa,
   7 hành tinh hình cầu phát sáng bay quanh — mỗi hành tinh là một phòng, bấm vào là phòng mở ra.
   Tên phòng chỉ hiện ở danh sách góc trái. Sàn để trống, không thêm gì.
   Mọi toạ độ tính theo pixel của ảnh gốc 1672×941 nên luôn khớp với ảnh dù màn hình to nhỏ thế nào. */
import * as THREE from 'three';

const IW = 1672, IH = 941;
const SPHERE = { x: 836, y: 498, r: 116 };                 // quả cầu treo dưới khối trần
const BLOCK = { top: [836, 40], left: [610, 196], right: [1062, 206], bottom: [838, 298] };   // mặt lưới dưới khối trần (hình thoi)
const FLOOR_Y = [742, 800];                                // mưa chạm sàn trong khoảng này (theo độ xa gần)

const ROOMS = (window.WIRED_ROOMS || []).slice(0, 10);
const $ = s => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(hover: none)').matches;
const lowEnd = (navigator.hardwareConcurrency || 4) <= 4 || innerWidth < 700;

let renderer, scene, camera, clock, raf = 0, running = false, built = false;
const view = { s: 1, ox: 0, oy: 0, orbit: 1 };
let sphere, glow, rain, planets = [], hits = [], hoverI = -1, opening = null;
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const W2 = (x, y, z = 0) => new THREE.Vector3(x, -y, z);    // ảnh (y xuống) → thế giới (y lên)
const rnd = (a, b) => a + Math.random() * (b - a);

const NOISE = `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+10.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.5-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 105.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;
function glowTex(){
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.22, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}

/* ---------------- dựng ---------------- */
function build(){
  renderer = new THREE.WebGLRenderer({ canvas: $('#hub3d'), antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lowEnd ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(0, IW, 0, -IH, 1, 4000);
  camera.position.z = 2000;
  clock = new THREE.Clock();
  // ánh sáng khớp ảnh: lạnh từ giếng trời bên trái, ấm từ đèn chân cột
  scene.add(new THREE.AmbientLight('#6a7c96', 1.1));
  const sky = new THREE.DirectionalLight('#bcd2f0', 2.2); sky.position.set(-600, 900, 800); scene.add(sky);
  const warm = new THREE.DirectionalLight('#ffb070', 1.2); warm.position.set(500, -700, 600); scene.add(warm);
  const tex = glowTex();
  buildSphere(tex); buildRain(); buildPlanets(tex);
  built = true;
}

/* ---------------- quả cầu hạt: xoay nhanh liên tục, dải hở chạy, hạt bong ra quẩn quanh ---------------- */
function buildSphere(tex){
  const N = lowEnd ? 26000 : 46000, SHED = Math.floor(N * .09);
  const pos = new Float32Array(N * 3), seed = new Float32Array(N * 3), shed = new Float32Array(N);
  for (let i = 0; i < N; i++){
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    const r = i < SHED ? 1 : 1 - Math.pow(Math.random(), 4) * .09;
    pos.set([s * Math.cos(a) * r, u * r, s * Math.sin(a) * r], i * 3);
    seed.set([Math.random(), Math.random(), Math.random()], i * 3);
    shed[i] = i < SHED ? 1 : 0;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
  g.setAttribute('aShed', new THREE.BufferAttribute(shed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: true,
    uniforms: { uTime: { value: 0 }, uSize: { value: 3.4 }, uScale: { value: 1 }, uR: { value: SPHERE.r }, uSpin: { value: 0 }, uGrow: { value: 1 } },
    vertexShader: NOISE + `
      uniform float uTime, uSize, uScale, uR, uSpin, uGrow;
      attribute vec3 aSeed; attribute float aShed;
      varying vec3 vCol; varying float vA;
      mat3 rotY(float a){ float c=cos(a), s=sin(a); return mat3(c,0.0,-s, 0.0,1.0,0.0, s,0.0,c); }
      mat3 rotX(float a){ float c=cos(a), s=sin(a); return mat3(1.0,0.0,0.0, 0.0,c,s, 0.0,-s,c); }
      void main(){
        vec3 dir = normalize(position);
        float n = snoise(dir * 2.2 + vec3(uTime * 0.35, uTime * 0.22, -uTime * 0.18));
        float sw2 = snoise(dir * 1.3 - vec3(uTime * 0.25)) * 0.55;
        dir = normalize(dir + cross(vec3(0.0, 1.0, 0.0), dir) * sw2 * 0.35);
        vec3 ax = normalize(vec3(0.45, 1.0, 0.2));
        float lat = asin(clamp(dot(dir, ax), -1.0, 1.0));
        float band = sin(lat * 8.0 + n * 2.8 + uTime * 1.6);
        float gap = smoothstep(0.42, 0.8, band);
        float breathe = 1.0 + sin(uTime * 2.1) * 0.025 + n * 0.07;
        vec3 p = dir * (length(position) * breathe + (aSeed.x - 0.5) * 0.02 - gap * 0.32);
        float alpha = mix(1.0, 0.0, gap);
        if (aShed > 0.5){
          float life = fract(uTime * 0.22 + aSeed.y);
          float sw = uTime * 1.4 + aSeed.z * 6.28;
          p = dir * (1.0 + life * (0.35 + aSeed.z * 0.8)) + vec3(cos(sw), -1.3 * life, sin(sw)) * life * 0.35;
          alpha = (1.0 - life) * 0.85 * smoothstep(0.0, 0.06, life);
        }
        // xuất hiện: các hạt từ xa bay tụ lại thành quả cầu
        float g = smoothstep(aSeed.y * 0.45, aSeed.y * 0.45 + 0.55, uGrow);
        p = mix(p * (2.6 + aSeed.z * 3.0) + vec3(0.0, 1.4 * (aSeed.x - 0.5), 0.0), p, g);
        alpha *= g;
        mat3 R = rotY(uSpin) * rotX(sin(uTime * 0.6) * 0.35);
        vec3 wp = R * p;
        vec3 wN = R * dir;
        float light = clamp(dot(wN, normalize(vec3(-0.45, 0.75, 0.5))) * 0.6 + 0.42, 0.0, 1.0);
        float rim = pow(1.0 - abs(wN.z), 2.0);
        vec3 col = mix(vec3(0.06, 0.09, 0.15), vec3(0.76, 0.84, 0.96), light) + vec3(0.25, 0.32, 0.45) * rim * 0.5;
        if (aSeed.x > 0.955 && aShed < 0.5) col = vec3(1.0, 0.82, 0.55) * (0.65 + light * 0.6);   // đốm ấm như đèn chân cột
        if (aShed > 0.5) col = mix(col, vec3(0.85, 0.9, 1.0), 0.5);
        vCol = col; vA = alpha;
        vec4 mv = modelViewMatrix * vec4(wp * uR, 1.0);
        gl_PointSize = uSize * uScale * (0.6 + aSeed.z * 0.9);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vCol; varying float vA;
      void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5 || vA < 0.2) discard; gl_FragColor = vec4(vCol, vA * smoothstep(0.5, 0.15, d)); }`
  });
  sphere = new THREE.Points(g, m); sphere.position.copy(W2(SPHERE.x, SPHERE.y)); sphere.frustumCulled = false; scene.add(sphere);
  glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: '#6f93c4', transparent: true, opacity: .32, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
  glow.scale.set(SPHERE.r * 4.2, SPHERE.r * 4.2, 1); glow.position.copy(W2(SPHERE.x, SPHERE.y, -400)); glow.renderOrder = -1; scene.add(glow);
}

/* ---------------- mưa chảy xuống từ mặt lưới của khối trần ---------------- */
function inBlock(){
  const { top, left, right, bottom } = BLOCK;
  let u = Math.random(), v = Math.random(); if (u + v > 1){ u = 1 - u; v = 1 - v; }
  const [a, b, c] = Math.random() < .5 ? [left, top, right] : [left, bottom, right];
  return [a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v];
}
function buildRain(){
  const N = lowEnd ? 700 : 1300, a0 = new Float32Array(N * 6), a1 = new Float32Array(N * 6), end = new Float32Array(N * 2);
  for (let i = 0; i < N; i++){
    const [x, y] = inBlock(), depth = (y - BLOCK.top[1]) / (BLOCK.bottom[1] - BLOCK.top[1]);   // gần mép dưới hình thoi = gần người xem
    const fy = FLOOR_Y[0] + (FLOOR_Y[1] - FLOOR_Y[0]) * depth + (Math.random() - .5) * 14;
    const z = (depth - .5) * 2 * SPHERE.r * 1.6;
    for (let k = 0; k < 2; k++){ a0.set([x, y, z], (i * 2 + k) * 3); a1.set([fy, rnd(.85, 1.25), Math.random()], (i * 2 + k) * 3); end[i * 2 + k] = k; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a0, 3));
  g.setAttribute('aFall', new THREE.BufferAttribute(a1, 3));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uSpeed: { value: reduce ? 220 : 760 }, uOn: { value: 1 } },
    vertexShader: `
      uniform float uTime, uSpeed, uOn; attribute vec3 aFall; attribute float aEnd; varying float vA;
      void main(){
        float L = aFall.x - position.y, len = 22.0 * aFall.y;
        float d = mod(uTime * uSpeed * aFall.y + aFall.z * L, L + len);
        float y0 = position.y + d - len;
        float y = clamp(y0 + aEnd * len, position.y, aFall.x);
        float fadeTop = smoothstep(0.0, 40.0, y - position.y), fadeBot = 1.0 - smoothstep(aFall.x - 30.0, aFall.x, y);
        vA = (0.12 + aFall.z * 0.24) * uOn * fadeTop * fadeBot * (1.0 - aEnd * 0.7);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x + (y - position.y) * 0.012, -y, position.z, 1.0);
      }`,
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.80, 0.87, 0.97, vA); }'
  });
  rain = new THREE.LineSegments(g, m); rain.frustumCulled = false; scene.add(rain);
}

/* ---------------- hành tinh: chỉ là cầu màu phát sáng ---------------- */
function buildPlanets(tex){
  const n = ROOMS.length, geo = new THREE.SphereGeometry(1, 48, 32);
  ROOMS.forEach((room, i) => {
    const col = new THREE.Color(room.col);
    const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: .45, roughness: .35, metalness: .15 });
    const body = new THREE.Mesh(geo, mat);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: col, transparent: true, opacity: .6, blending: THREE.AdditiveBlending, depthWrite: false }));
    const hit = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.userData.i = i;
    scene.add(body, halo, hit); hits.push(hit);
    planets.push({ room, body, halo, hit, mat, size: 17 + (i * 5) % 9,
      orbit: { r: 225 + (i % 3) * 62 + (i / n) * 50, sq: .2 + ((i * 3) % 4) * .05, tilt: (((i * 7) % 5) - 2) * .07, speed: (.32 + ((i * 5) % 4) * .09) * (i % 2 ? -1 : 1), phase: (i / n) * Math.PI * 2 },
      k: 1 });
  });
}
const tmp = new THREE.Vector3();
function planetAt(p, t, out){
  const o = p.orbit, a = o.phase + t * o.speed * (reduce ? .3 : 1), R = o.r * view.orbit;
  const x = Math.cos(a) * R, z = Math.sin(a) * R, y = z * o.sq + x * o.tilt;   // quỹ đạo nghiêng, nhìn hơi từ trên xuống
  return out.set(SPHERE.x + x, SPHERE.y - 40 * view.orbit + y, z);
}

/* ---------------- danh sách tên phòng (góc trái) ---------------- */
function buildHud(){
  const ul = $('#h3Index');
  ROOMS.forEach((r, i) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button'; b.textContent = r.name; b.style.setProperty('--c', r.col); b.setAttribute('aria-label', 'Mở phòng ' + r.name);
    b.addEventListener('pointerenter', () => setHover(i)); b.addEventListener('pointerleave', () => setHover(-1));
    b.addEventListener('focus', () => setHover(i)); b.addEventListener('blur', () => setHover(-1));
    b.addEventListener('click', () => openRoom(i));
    li.appendChild(b); ul.appendChild(li);
  });
}
function setHover(i){
  hoverI = i;
  document.querySelectorAll('#h3Index button').forEach((b, k) => b.classList.toggle('on', k === i));
  $('#hub3d').style.cursor = i >= 0 ? 'pointer' : 'default';
}

/* ---------------- chuột: chỉ hành tinh phản hồi ---------------- */
function pick(cx, cy){
  const r = $('#hub3d').getBoundingClientRect();
  ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const h = ray.intersectObjects(hits, false)[0];
  return h ? h.object.userData.i : -1;
}
function onMove(e){ if (touch || opening) return; const i = pick(e.clientX, e.clientY); if (i !== hoverI) setHover(i); }
function onClick(e){ if (opening) return; const i = pick(e.clientX, e.clientY); if (i >= 0) openRoom(i); }

function openRoom(i){
  if (opening || !ROOMS[i]) return;
  setHover(i); opening = { i, t0: performance.now() };
  const f = $('#fade'); setTimeout(() => { f.style.background = ROOMS[i].col; f.classList.add('on'); }, reduce ? 0 : 650);
  setTimeout(() => { location.href = ROOMS[i].href; }, reduce ? 300 : 1300);
}

/* ---------------- khớp với ảnh nền (object-fit: cover) ---------------- */
function fit(){
  const el = $('#hub3d'), W = el.clientWidth || innerWidth, H = el.clientHeight || innerHeight;
  renderer.setSize(W, H, false);
  const s = Math.max(W / IW, H / IH), ox = (W - IW * s) / 2, oy = (H - IH * s) / 2;
  view.s = s; view.ox = ox; view.oy = oy;
  camera.left = -ox / s; camera.right = (W - ox) / s; camera.top = oy / s; camera.bottom = -(H - oy) / s;
  camera.updateProjectionMatrix();
  // màn hình dọc: ảnh bị cắt hai bên → thu quỹ đạo lại cho hành tinh không bay ra ngoài
  const halfVis = (W / s) / 2;
  view.orbit = Math.min(1, (halfVis - 30) / 400);
  sphere.material.uniforms.uScale.value = s * renderer.getPixelRatio();
}

/* ---------------- vòng vẽ ---------------- */
function frame(){
  if (!running) return;
  raf = requestAnimationFrame(frame);
  const t = clock.getElapsedTime(), now = performance.now();
  const ap = appear ? Math.max(0, Math.min(1, (now - appear) / 2600)) : 1;          // sau màn thác nước: cầu tụ lại, mưa rơi, hành tinh nở ra
  const u = sphere.material.uniforms; u.uTime.value = t; u.uGrow.value = ap; u.uSpin.value = t * (reduce ? .15 : .9);
  rain.material.uniforms.uTime.value = t; rain.material.uniforms.uOn.value = Math.min(1, Math.max(0, (ap - .25) / .5));
  glow.material.opacity = (.28 + Math.sin(t * 2.1) * .06) * ap;
  planets.forEach((p, i) => {
    planetAt(p, t, tmp);
    const near = 1 + tmp.z / (SPHERE.r * 9);                                  // gần thì to hơn một chút
    let want = (i === hoverI ? 1.6 : 1) * near;
    if (opening && opening.i === i) want = 1 + Math.min(1, (now - opening.t0) / 900) * 6;
    want *= Math.min(1, Math.max(0, (ap - .45 - i * .05) / .25));
    p.k += (want - p.k) * .14;
    const r = p.size * p.k * Math.max(.75, view.orbit);
    const pos = W2(tmp.x, tmp.y, tmp.z);
    p.body.position.copy(pos); p.body.scale.setScalar(r); p.body.rotation.y = t * .8 + i;
    p.halo.position.copy(pos); p.halo.scale.setScalar(r * (i === hoverI ? 6 : 4.4));
    p.halo.material.opacity = (i === hoverI ? .95 : .55) * (.85 + Math.sin(t * 3 + i) * .15);
    p.mat.emissiveIntensity = i === hoverI ? 1.1 : .45 + Math.sin(t * 2 + i * 1.3) * .1;
    p.hit.position.copy(pos); p.hit.scale.setScalar(Math.max(r * 1.8, 22));
  });
  if (ap > 0 || !drawn){ renderer.render(scene, camera); drawn = true; }   // ẩn chờ thác nước: vẽ 1 lần (biên dịch shader) rồi nghỉ
}

let appear = 0, drawn = false;
function start(intro){
  if (!ROOMS.length) return;
  try {
    if (!built){ build(); buildHud(); addEventListener('resize', fit); addEventListener('pointermove', onMove, { passive: true }); $('#hub3d').addEventListener('click', onClick); }
  } catch (err){
    document.body.classList.add('no3d'); console.warn('WebGL không chạy được:', err); if (!$('#h3Index').children.length) buildHud(); return;
  }
  appear = intro && !reduce ? Infinity : 0; drawn = false;   // intro: ẩn hết, chờ reveal()
  if (appear) planets.forEach(p => { p.k = 0; });
  fit(); opening = null; $('#fade').classList.remove('on'); setHover(-1);
  if (!running){ running = true; clock.start(); frame(); }
}
function stop(){ running = false; cancelAnimationFrame(raf); }
addEventListener('pageshow', e => { if (e.persisted && built){ opening = null; $('#fade').classList.remove('on'); planets.forEach(p => { p.k = 1; }); } });
document.addEventListener('visibilitychange', () => { if (!built) return; if (document.hidden) stop(); else if (!$('#hub').hidden && !running){ running = true; frame(); } });
function reveal(){ if (appear) appear = performance.now(); }
window.__hub3d = { start, stop, openRoom, reveal };
window.dispatchEvent(new Event('hub3d-ready'));
