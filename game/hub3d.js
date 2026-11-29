/* THE WIRED · sảnh 3D (thay cho hành lang 7 cửa)
   Đại sảnh tối, mưa rơi, quả cầu hạt tự xoay (khách không tương tác được), 7 hành tinh bay quanh —
   mỗi hành tinh là một phòng: bấm vào là phòng mở ra. Toàn bộ dựng bằng code, không dùng tài nguyên của trang khác. */
import * as THREE from 'three';

const ROOMS = (window.WIRED_ROOMS || []).slice(0, 9);
const $ = s => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(hover: none)').matches;
const lowEnd = (navigator.hardwareConcurrency || 4) <= 4 || innerWidth < 700;
const CENTER = new THREE.Vector3(0, 2.7, 0);

let renderer, scene, camera, clock, raf = 0, running = false, built = false;
let sphere, rain, planets = [], hits = [], hoverI = -1, selI = 0, lastAuto = 0, opening = null;
const mouse = { x: 0.5, y: 0.5, nx: 0, ny: 0, sx: 0, sy: 0 };
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();

/* ---------------- tiện ích ---------------- */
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
function canvasTex(w, h, draw, repeat){
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat){ t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 4; return t;
}
const rnd = (a, b) => a + Math.random() * (b - a);
function glowTex(){
  return canvasTex(128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
}

/* ---------------- dựng cảnh ---------------- */
function build(){
  const cv = $('#hub3d');
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: !lowEnd, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lowEnd ? 1.25 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#070a10');
  scene.fog = new THREE.FogExp2('#101826', 0.046);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
  clock = new THREE.Clock();

  // ánh sáng: lạnh từ trên, ấm ở chân cột
  scene.add(new THREE.HemisphereLight('#6d84a6', '#0b0d12', 0.8));
  const key = new THREE.DirectionalLight('#9fb6d8', 1.6); key.position.set(-3, 12, 6); scene.add(key);
  const top = new THREE.SpotLight('#b8cde8', 26, 14, 0.42, 0.7, 1.2); top.position.set(0, 7.6, 0.3); top.target.position.copy(CENTER); scene.add(top, top.target);

  // bê tông cho cột & tường
  const concrete = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#2a2e35'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++){ const v = Math.random() * 40 | 0; g.fillStyle = `rgba(${v},${v + 4},${v + 10},${Math.random() * .35})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    for (let i = 0; i < 70; i++){ g.fillStyle = `rgba(0,0,0,${Math.random() * .18})`; g.fillRect(Math.random() * w, 0, rnd(1, 6), h); }
    const gr = g.createLinearGradient(0, h, 0, h * .7); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  const matConcrete = new THREE.MeshStandardMaterial({ map: concrete, color: '#8c939e', roughness: .92, metalness: .05 });
  const matDark = new THREE.MeshStandardMaterial({ color: '#15191f', roughness: .85, metalness: .1 });
  const matStep = new THREE.MeshStandardMaterial({ map: concrete, color: '#4a505a', roughness: .95, metalness: .02 });

  // sàn ướt
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: '#0c1016', roughness: .32, metalness: .55 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  // bậc thềm trước hai bên
  [-1, 1].forEach(s => { for (let k = 0; k < 3; k++){ const st = new THREE.Mesh(new THREE.BoxGeometry(5.2 - k * .8, .22, 1.3 - k * .25), matStep); st.position.set(s * (6.4 + k * .35), .11 + k * .22, 1.6 - k * .2); scene.add(st); } });

  // hàng cột, chân cột có đèn ấm
  const glowT = glowTex();
  const pillarX = [-7.2, -3.6, 3.6, 7.2], pillarZ = [-3.2, -9.5];
  pillarZ.forEach((z, zi) => pillarX.forEach((x, xi) => {
    const w = zi ? 1.5 : 1.9, p = new THREE.Mesh(new THREE.BoxGeometry(w, 16, w), matConcrete); p.position.set(x, 8, z); scene.add(p);
    const warm = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: '#ff9a4a', transparent: true, opacity: zi ? .45 : .7, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }));
    warm.scale.set(w * 1.9, 1.1, 1); warm.position.set(x, .45, z + w / 2 + .05); scene.add(warm);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w * .9, .5), new THREE.MeshBasicMaterial({ color: '#ffb86b', transparent: true, opacity: zi ? .35 : .55, blending: THREE.AdditiveBlending, depthWrite: false }));
    strip.position.set(x, .3, z + w / 2 + .01); scene.add(strip);
    if (!zi && (xi === 1 || xi === 2)){ const pl = new THREE.PointLight('#ff9a52', 2.2, 4.5, 2); pl.position.set(x, .6, z + 1.4); scene.add(pl); }
  }));
  // tường sau + toà nhà có ô cửa sổ phía trên bên trái
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 30), matDark); wall.position.set(0, 15, -14); scene.add(wall);
  const facade = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#1b2230'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 14; y++) for (let x = 0; x < 9; x++){ const lit = Math.random(); g.fillStyle = lit > .8 ? 'rgba(150,180,215,.55)' : `rgba(70,95,125,${.2 + lit * .25})`; g.fillRect(14 + x * 55, 14 + y * 35, 44, 24); }
  });
  const fac = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshStandardMaterial({ map: facade, emissive: '#3b5272', emissiveMap: facade, emissiveIntensity: .45, roughness: .7 }));
  fac.position.set(-6.4, 10.5, -11.5); fac.rotation.y = .5; scene.add(fac);

  // khối trần treo phía trên quả cầu (lưới đục lỗ) + cột sáng mờ rọi xuống
  const grate = canvasTex(256, 256, (g, w) => { g.fillStyle = '#2a2a28'; g.fillRect(0, 0, w, w); g.fillStyle = '#0d0d0c'; for (let y = 4; y < w; y += 8) for (let x = 4 + (y / 8 % 2) * 4; x < w; x += 8){ g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); } }, [3, 3]);
  const block = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.6, 4.6), [matConcrete, matConcrete, matConcrete, new THREE.MeshStandardMaterial({ map: grate, color: '#a7a39a', roughness: .8, emissive: '#1d2430', emissiveIntensity: .6 }), matConcrete, matConcrete]);
  block.position.set(0, 7.4, 0); block.rotation.y = Math.PI / 4.6; scene.add(block);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2.4, 6.4, 40, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vN; void main(){ vUv=uv; vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform float uTime; varying vec2 vUv; varying vec3 vN; void main(){ float edge=pow(1.0-abs(vN.z),2.0); float a=(1.0-edge)*smoothstep(0.0,0.35,vUv.y)*smoothstep(1.0,0.6,vUv.y)*0.07*(0.85+0.15*sin(uTime*0.7+vUv.x*12.0)); gl_FragColor=vec4(0.55,0.68,0.85,a); }'
  }));
  shaft.position.set(0, 4.4, 0); scene.add(shaft); shaft.userData.u = shaft.material.uniforms;
  // các sợi dây mảnh treo từ trần
  const wireG = new THREE.BufferGeometry(), wv = [];
  for (let i = 0; i < 18; i++){ const a = rnd(0, 6.28), r = rnd(1.6, 3.4), x = Math.cos(a) * r, z = Math.sin(a) * r * .6 - .6; wv.push(x, 6.6, z, x, rnd(0, 1.2), z); }
  wireG.setAttribute('position', new THREE.Float32BufferAttribute(wv, 3));
  scene.add(new THREE.LineSegments(wireG, new THREE.LineBasicMaterial({ color: '#8fa3bd', transparent: true, opacity: .16, fog: true })));
  // hơi nước mờ dưới chân quả cầu
  const mist = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: '#5a7fae', transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false }));
  mist.scale.set(7, 2.2, 1); mist.position.set(0, .5, 0); scene.add(mist);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(2.4, 48), new THREE.MeshBasicMaterial({ map: glowT, color: '#4a6d9a', transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = .01; scene.add(pool);

  buildSphere(); buildRain(); buildPlanets(glowT);
  built = true;
}

/* ---------------- quả cầu hạt: tự xoay, dải hở chuyển động, hạt bong ra ---------------- */
function buildSphere(){
  const N = lowEnd ? 22000 : 42000, SHED = Math.floor(N * .07);
  const pos = new Float32Array(N * 3), seed = new Float32Array(N * 3), shed = new Float32Array(N);
  for (let i = 0; i < N; i++){
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    const r = i < SHED ? 1 : 1 - Math.pow(Math.random(), 4) * .1;   // phần lớn nằm sát bề mặt
    pos.set([s * Math.cos(a) * r, u * r, s * Math.sin(a) * r], i * 3);
    seed.set([Math.random(), Math.random(), Math.random()], i * 3);
    shed[i] = i < SHED ? 1 : 0;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
  g.setAttribute('aShed', new THREE.BufferAttribute(shed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uSize: { value: lowEnd ? 40 : 34 }, uPR: { value: renderer.getPixelRatio() }, uR: { value: 1.32 } },
    vertexShader: NOISE + `
      uniform float uTime, uSize, uPR, uR;
      attribute vec3 aSeed; attribute float aShed;
      varying vec3 vCol; varying float vA;
      void main(){
        vec3 dir = normalize(position);
        float n = snoise(dir * 2.1 + vec3(0.0, uTime * 0.07, uTime * 0.03));
        vec3 ax = normalize(vec3(0.42, 1.0, 0.18));
        float lat = asin(clamp(dot(dir, ax), -1.0, 1.0));
        float band = sin(lat * 8.5 + n * 2.6 + uTime * 0.32);
        float gap = smoothstep(0.45, 0.82, band);
        float depth = length(position);
        vec3 p = dir * uR * (depth + n * 0.05 + (aSeed.x - 0.5) * 0.025 - gap * 0.34);
        float alpha = mix(1.0, 0.12, gap);
        if (aShed > 0.5){
          float life = fract(uTime * 0.055 + aSeed.y);
          p = dir * uR * (1.0 + life * (0.4 + aSeed.z * 0.9)) + vec3(0.0, -1.6, 0.0) * life * life + (aSeed - 0.5) * life * 0.9;
          alpha = (1.0 - life) * 0.75 * smoothstep(0.0, 0.08, life);
        }
        vec3 wN = normalize(mat3(modelMatrix) * dir);
        float light = clamp(dot(wN, normalize(vec3(-0.25, 0.95, 0.45))) * 0.65 + 0.42, 0.0, 1.0);
        vec3 col = mix(vec3(0.05, 0.08, 0.15), vec3(0.74, 0.82, 0.94), light);
        if (aSeed.x > 0.962 && aShed < 0.5) col = vec3(0.95, 0.86, 0.66) * (0.55 + light * 0.7);
        vCol = col * mix(1.0, 0.35, gap);
        vA = alpha;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uSize * uPR * (0.55 + aSeed.z * 0.9) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vCol; varying float vA;
      void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; gl_FragColor = vec4(vCol, vA * smoothstep(0.5, 0.18, d)); }`
  });
  sphere = new THREE.Points(g, m); sphere.position.copy(CENTER); sphere.frustumCulled = false;
  scene.add(sphere);
}

/* ---------------- mưa rơi từ trên xuống ---------------- */
function buildRain(){
  const N = lowEnd ? 1400 : 2600, pos = new Float32Array(N * 6), off = new Float32Array(N * 6), end = new Float32Array(N * 2);
  for (let i = 0; i < N; i++){
    const x = rnd(-14, 14), y = rnd(0, 16), z = rnd(-12, 6), sp = rnd(.8, 1.2);
    for (let k = 0; k < 2; k++){ pos.set([x, y, z], (i * 2 + k) * 3); off.set([sp, Math.random(), 0], (i * 2 + k) * 3); end[i * 2 + k] = k; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aOff', new THREE.BufferAttribute(off, 3));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uSpeed: { value: reduce ? 3.0 : 11.0 } },
    vertexShader: `
      uniform float uTime, uSpeed; attribute vec3 aOff; attribute float aEnd; varying float vA;
      void main(){
        float H = 16.0, len = 0.42 * aOff.x;
        float y = mod(position.y - uTime * uSpeed * aOff.x, H);
        vec3 p = vec3(position.x + y * 0.04, y + aEnd * len, position.z);
        vA = (0.16 + aOff.y * 0.24) * (1.0 - aEnd * 0.85);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.72, 0.80, 0.92, vA); }'
  });
  rain = new THREE.LineSegments(g, m); rain.frustumCulled = false; scene.add(rain);
}

/* ---------------- 7 hành tinh = 7 phòng ---------------- */
function planetGeo(i){
  switch (i % 7){
    case 0: return new THREE.IcosahedronGeometry(.27, 0);                  // tinh thể nhiều mặt
    case 1: return new THREE.SphereGeometry(.24, 40, 24);                  // hành tinh có vành đai
    case 2: return new THREE.BoxGeometry(.34, .34, .34);                   // khối điểm ảnh
    case 3: return new THREE.TorusGeometry(.2, .085, 20, 48);              // vòng xuyến
    case 4: return new THREE.DodecahedronGeometry(.25, 0);                 // hạt mầm
    case 5: return new THREE.OctahedronGeometry(.29, 0);                   // pha lê nhọn
    default: return new THREE.SphereGeometry(.22, 14, 10);                 // mặt trăng đá
  }
}
function buildPlanets(glowT){
  const n = ROOMS.length;
  ROOMS.forEach((room, i) => {
    const col = new THREE.Color(room.col);
    const grp = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: .55, roughness: i % 7 === 6 ? .95 : .35, metalness: i % 7 === 2 ? .1 : .35, flatShading: i % 7 !== 1 && i % 7 !== 3 });
    const body = new THREE.Mesh(planetGeo(i), mat); grp.add(body);
    if (i % 7 === 1){ const ring = new THREE.Mesh(new THREE.RingGeometry(.34, .5, 64), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .55, side: THREE.DoubleSide })); ring.rotation.x = Math.PI / 2.4; grp.add(ring); }
    if (i % 7 === 6){ const pa = body.geometry.attributes.position; for (let k = 0; k < pa.count; k++){ const v = new THREE.Vector3().fromBufferAttribute(pa, k); v.multiplyScalar(1 + (Math.random() - .5) * .14); pa.setXYZ(k, v.x, v.y, v.z); } body.geometry.computeVertexNormals(); }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: col, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(1.25); grp.add(halo);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(.5, 10, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.userData.i = i; grp.add(hit); hits.push(hit);
    // quỹ đạo: bán kính, độ nghiêng, tốc độ khác nhau
    const orbit = { r: 2.7 + (i % 3) * .5 + (i / n) * .45, tilt: (-.5 + (i * 0.37) % 1) * .9, yaw: i * 1.7, speed: (.11 + ((i * 7) % 5) * .035) * (i % 2 ? -1 : 1), phase: (i / n) * Math.PI * 2, bob: rnd(.1, .25) };
    scene.add(grp);
    planets.push({ room, grp, body, halo, mat, orbit, spin: new THREE.Vector3(rnd(.2, .7), rnd(.3, .9), rnd(.1, .4)), k: 1 });
  });
}
function planetPos(p, t, out){
  const o = p.orbit, a = o.phase + t * o.speed * (reduce ? .3 : 1);
  out.set(Math.cos(a) * o.r, Math.sin(a * 2 + o.yaw) * o.bob, Math.sin(a) * o.r * .5);
  out.applyAxisAngle(new THREE.Vector3(1, 0, 0), o.tilt).applyAxisAngle(new THREE.Vector3(0, 1, 0), o.yaw * .2);
  return out.add(CENTER);
}

/* ---------------- HUD ---------------- */
const hud = {};
function buildHud(){
  hud.index = $('#h3Index'); hud.bars = $('#h3Bars'); hud.call = $('#h3Call'); hud.line = $('#h3Line'); hud.title = $('#h3Title'); hud.tag = $('#h3Tag'); hud.go = $('#h3Go');
  hud.xy = $('#h3XY'); hud.clock = $('#h3Clock');
  ROOMS.forEach((r, i) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button'; b.textContent = r.name; b.dataset.i = i; b.setAttribute('aria-label', 'Mở phòng ' + r.name);
    b.addEventListener('pointerenter', () => { hoverI = i; select(i); });
    b.addEventListener('pointerleave', () => { if (hoverI === i) hoverI = -1; });
    b.addEventListener('focus', () => { hoverI = i; select(i); }); b.addEventListener('blur', () => { if (hoverI === i) hoverI = -1; });
    b.addEventListener('click', () => openRoom(i));
    li.appendChild(b); hud.index.appendChild(li);
    const bar = document.createElement('i'); hud.bars.appendChild(bar);
  });
  hud.go.addEventListener('click', e => { e.preventDefault(); openRoom(selI); });
  select(0);
}
function select(i){
  selI = i; lastAuto = performance.now();
  const r = ROOMS[i];
  hud.title.textContent = r.name;
  hud.tag.textContent = r.tag || 'PHÒNG ' + String(i + 1).padStart(2, '0');
  hud.index.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i));
  hud.bars.querySelectorAll('i').forEach((b, k) => b.classList.toggle('on', k === i));
  hud.call.style.setProperty('--c', r.col);
  hud.call.classList.remove('in'); void hud.call.offsetWidth; hud.call.classList.add('in');
}
const tmp = new THREE.Vector3(), scr = new THREE.Vector3();
function updateCallout(){
  const p = planets[selI]; if (!p) return;
  scr.copy(p.grp.position).project(camera);
  const W = innerWidth, H = innerHeight, x = (scr.x * .5 + .5) * W, y = (-scr.y * .5 + .5) * H;
  const narrow = W < 700;
  // nhãn nằm ở cột bên phải quả cầu; hành tinh đang ở phía phải thì nhãn sang cột bên trái — không đè lên quả cầu
  const right = narrow ? true : x < W * .58;
  const bx = narrow ? W * .5 - 120 : (right ? Math.min(W - 290, Math.max(W * .66, x + 90)) : Math.max(24, Math.min(W * .2, x - 330)));
  const by = narrow ? H - 210 : Math.max(120, Math.min(H - 190, y - 70));
  hud.call.style.transform = `translate(${bx}px,${by}px)`;
  const ax = narrow ? bx + 120 : (right ? bx - 8 : bx + 238), ay = narrow ? by - 10 : by + 40;
  const kx = narrow ? x : ax + (right ? -46 : 46);
  hud.line.setAttribute('points', `${x.toFixed(1)},${y.toFixed(1)} ${kx.toFixed(1)},${ay.toFixed(1)} ${ax.toFixed(1)},${ay.toFixed(1)}`);
  hud.line.parentNode.style.opacity = scr.z < 1 ? 1 : 0;
}
function tickClock(){
  const d = new Date(), f = n => String(n).padStart(2, '0');
  hud.clock.textContent = `${f(d.getHours())}:${f(d.getMinutes())}:${f(d.getSeconds())}`;
}

/* ---------------- tương tác: chỉ với hành tinh (quả cầu không phản hồi) ---------------- */
function pick(cx, cy){
  ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const h = ray.intersectObjects(hits, false)[0];
  return h ? h.object.userData.i : -1;
}
function onMove(e){
  mouse.x = e.clientX / innerWidth; mouse.y = e.clientY / innerHeight;
  mouse.nx = mouse.x * 2 - 1; mouse.ny = mouse.y * 2 - 1;
  hud.xy.textContent = `X ${mouse.x.toFixed(3)} · Y ${mouse.y.toFixed(3)}`;
  if (touch || opening) return;
  const i = pick(e.clientX, e.clientY);
  if (i !== hoverI){ hoverI = i; if (i >= 0) select(i); }
  $('#hub3d').style.cursor = i >= 0 ? 'pointer' : 'default';
}
function onClick(e){
  if (opening) return;
  const i = pick(e.clientX, e.clientY);
  if (i >= 0) openRoom(i);
}

/* ---------------- mở phòng ---------------- */
function openRoom(i){
  if (opening || !ROOMS[i]) return;
  select(i);
  opening = { i, t0: performance.now(), from: camera.position.clone(), look: new THREE.Vector3(), to: new THREE.Vector3() };
  const f = $('#fade'); setTimeout(() => { f.style.background = ROOMS[i].col; f.classList.add('on'); }, reduce ? 0 : 750);
  setTimeout(() => { location.href = ROOMS[i].href; }, reduce ? 300 : 1400);
}

/* ---------------- vòng vẽ ---------------- */
function fitCamera(){
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 55 : 42;
  camera.updateProjectionMatrix();
  const need = 4.6, vfov = camera.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  camera.userData.dist = Math.max(8.2, need / Math.tan(Math.min(vfov, hf) / 2) * .95);
}
function frame(){
  if (!running) return;
  raf = requestAnimationFrame(frame);
  const t = clock.getElapsedTime(), now = performance.now();
  mouse.sx += (mouse.nx - mouse.sx) * .04; mouse.sy += (mouse.ny - mouse.sy) * .04;
  const d = camera.userData.dist || 8.2;
  const base = new THREE.Vector3(Math.sin(t * .07) * .35 + mouse.sx * .45, 2.25 + Math.sin(t * .11) * .08 - mouse.sy * .2, d);
  if (opening){
    const k = Math.min(1, (now - opening.t0) / 1300), e = k * k * (3 - 2 * k);
    planetPos(planets[opening.i], t, opening.to);
    const target = opening.to.clone().add(new THREE.Vector3(0, .05, 1.1));
    camera.position.lerpVectors(opening.from, target, e);
    opening.look.lerpVectors(CENTER, opening.to, e); camera.lookAt(opening.look);
  } else { camera.position.copy(base); camera.lookAt(CENTER.x, CENTER.y - .15, 0); }
  sphere.rotation.y = t * (reduce ? .03 : .12); sphere.rotation.x = Math.sin(t * .05) * .25;
  sphere.material.uniforms.uTime.value = t;
  rain.material.uniforms.uTime.value = t;
  scene.traverse(o => { if (o.userData.u) o.userData.u.uTime.value = t; });
  planets.forEach((p, i) => {
    planetPos(p, t, p.grp.position);
    p.body.rotation.x += p.spin.x * .01; p.body.rotation.y += p.spin.y * .01;
    const want = (i === selI ? 1.45 : 1) * (i === hoverI ? 1.15 : 1);
    p.k += (want - p.k) * .12; p.grp.scale.setScalar(p.k);
    p.mat.emissiveIntensity = i === selI ? .95 + Math.sin(t * 4) * .15 : .5;
    p.halo.material.opacity = i === selI ? .9 : .5;
  });
  // không rê chuột vào đâu thì tự chuyển sang phòng kế tiếp mỗi 6 giây (như mục lục tự chạy)
  if (hoverI < 0 && !opening && now - lastAuto > 6000) select((selI + 1) % ROOMS.length);
  updateCallout();
  renderer.render(scene, camera);
}

/* ---------------- công khai cho trang chính ---------------- */
function start(){
  if (!ROOMS.length) return;
  try {
    if (!built){ build(); buildHud(); addEventListener('resize', fitCamera); addEventListener('pointermove', onMove, { passive: true }); $('#hub3d').addEventListener('click', onClick); setInterval(tickClock, 1000); tickClock(); }
  } catch (err){
    document.body.classList.add('no3d'); console.warn('WebGL không chạy được:', err); if (!hud.index) buildHud(); return;
  }
  fitCamera(); opening = null; $('#fade').classList.remove('on');
  if (!running){ running = true; clock.start(); frame(); }
}
function stop(){ running = false; cancelAnimationFrame(raf); }
addEventListener('pageshow', e => { if (e.persisted && built){ opening = null; $('#fade').classList.remove('on'); } });
document.addEventListener('visibilitychange', () => { if (!built) return; if (document.hidden) stop(); else if (!$('#hub').hidden){ running = true; frame(); } });
window.__hub3d = { start, stop, openRoom, get selected(){ return selI; } };
window.dispatchEvent(new Event('hub3d-ready'));
