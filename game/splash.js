/* Thác nước xả thẳng vào màn hình khi vào sảnh (lấy từ phòng The Cure, bản dày hơn):
   ảnh sảnh được khúc xạ qua một mảng nước dày đổ từ trên xuống, phủ mờ cả màn hình,
   ~1 giây sau nước rút, để lại giọt bám trên kính chảy xuống rồi khô dần.
   window.__hubSplash(img, onDrained) → Promise (xong hẳn). Máy không có WebGL: gọi onDrained ngay. */
(() => {
  const VS = 'attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}';
  const FS = `#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec2 v;
uniform sampler2D uBg, uDrop;
uniform vec2 uRes, uDT;
uniform float uT, uFront, uTop, uSheet, uSpread, uFoam, uDropA, uK;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * noise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= .5; } return s; }
float sheet(vec2 p, out float foam){
  foam = 0.;
  if (uSheet <= 0.) return 0.;
  float jets = noise(vec2(p.x * 5., 1.3));
  float front = uFront - .45 * jets;
  float cover = 1. - smoothstep(front - .07, front + .005, p.y);
  float jet = smoothstep(.55 - uSpread, .78 - uSpread, noise(vec2(p.x * 8., 7.)) * .7 + .3 * noise(vec2(p.x * 21., 3.)));
  float keepTop = smoothstep(uTop - .02, uTop + .08 + .12 * noise(vec2(p.x * 7., 2.)), p.y);
  float fl = p.y * 1.15 - uT * 6.5;
  float thick = fbm(vec2(p.x * 3.5, fl * .7));
  float r1 = sin(p.x * 24. + 6.2831 * 2.2 * fbm(vec2(p.x * 2.4, fl)));
  float r2 = sin(p.x * 52. + 6.2831 * 1.3 * noise(vec2(p.x * 6., fl * 1.4)));
  float h = cover * keepTop * jet * (.7 + .5 * thick + .14 * r1 + .04 * r2);
  foam = cover * keepTop * jet * smoothstep(.6, .95, thick * .55 + .45 * (r1 * .5 + .5)) * .4 * uFoam + exp(-pow((p.y - front) / .05, 2.)) * cover * jet * .9;
  return h;
}
void main(){
  vec2 uv = vec2(v.x, 1. - v.y);
  vec2 p = vec2(uv.x * uRes.x / uRes.y, uv.y);
  float foam; float hs = sheet(p, foam) * uSheet;
  float hd = texture2D(uDrop, uv).r * uDropA;
  vec2 gs = vec2(dFdx(hs), -dFdy(hs)) * uK;
  float hx = texture2D(uDrop, uv + vec2(uDT.x, 0.)).r - texture2D(uDrop, uv - vec2(uDT.x, 0.)).r;
  float hy = texture2D(uDrop, uv + vec2(0., uDT.y)).r - texture2D(uDrop, uv - vec2(0., uDT.y)).r;
  vec2 gd = vec2(hx, -hy) * 2.6 * uDropA;
  vec3 ns = normalize(vec3(-gs, 1.)), nd = normalize(vec3(-gd, 1.)), n = normalize(vec3(-(gs + gd), 1.));
  float dropM = smoothstep(.03, .2, hd), sheetM = smoothstep(0., .05, hs);
  vec2 off = vec2(ns.x, -ns.y) * (.09 * min(hs, 1.3)) - vec2(nd.x, -nd.y) * .16 * dropM;
  vec2 su = clamp(uv + off, .001, .999);
  vec3 bg = texture2D(uBg, su).rgb;
  float bl = clamp(hs, 0., 1.) * .04;                       // nước dày: mờ cả màn hình
  if (bl > .0005){
    vec3 acc = bg * 2.;
    for (int k = 0; k < 8; k++){ float a = float(k) * .785398; acc += texture2D(uBg, clamp(su + vec2(cos(a), sin(a)) * bl, .001, .999)).rgb + texture2D(uBg, clamp(su + vec2(cos(a + .39), sin(a + .39)) * bl * .5, .001, .999)).rgb; }
    bg = acc / 18.;
  }
  vec3 col = bg * mix(vec3(1.), vec3(.8, .92, 1.), clamp(hs, 0., 1.) * .6) + vec3(.05, .07, .09) * sheetM;
  float rim = 1. - nd.z;
  col *= 1. - clamp(rim * 1.1, 0., .42) * dropM;
  col += vec3(.07, .1, .11) * dropM * nd.z;
  vec3 L = normalize(vec3(-.42, .58, .7));
  float spec = pow(max(dot(n, L), 0.), 38.);
  float glint = pow(max(dot(nd, normalize(vec3(.25, -.6, .75))), 0.), 22.) * dropM;
  col += spec * (.6 * sheetM + 1.1 * dropM) + glint * .35;
  col = mix(col, vec3(.95, .99, 1.), clamp(foam, 0., 1.) * .7);
  float a = clamp(sheetM + dropM, 0., 1.);
  gl_FragColor = vec4(col * a, a);
}`;
  let GLX = null;
  function glInit(){
    if (GLX !== null) return GLX;
    GLX = false;
    try {
      const cv = document.createElement('canvas'); cv.className = 'h3-water'; cv.setAttribute('aria-hidden', 'true');
      const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
      if (!gl || !gl.getExtension('OES_standard_derivatives')) return GLX;
      const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      gl.useProgram(pr);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const al = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
      const U = {}; ['uBg', 'uDrop', 'uRes', 'uDT', 'uT', 'uFront', 'uTop', 'uSheet', 'uSpread', 'uFoam', 'uDropA', 'uK'].forEach(k => { U[k] = gl.getUniformLocation(pr, k); });
      const tex = unit => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
        [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v)); return t; };
      const tBg = tex(0), tDrop = tex(1);
      gl.uniform1i(U.uBg, 0); gl.uniform1i(U.uDrop, 1);
      GLX = { gl, cv, U, tBg, tDrop };
    } catch (e) { GLX = false; }
    return GLX;
  }
  // chụp ảnh sảnh đúng như đang thấy (object-fit: cover)
  function snap(img, RW, RH){
    const k = Math.min(1, 1100 / Math.max(RW, RH)), c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(RW * k)); c.height = Math.max(2, Math.round(RH * k));
    const g = c.getContext('2d'); g.fillStyle = '#070a10'; g.fillRect(0, 0, c.width, c.height);
    const iw = img.naturalWidth || 1672, ih = img.naturalHeight || 941, s = Math.max(c.width / iw, c.height / ih);
    try { g.drawImage(img, (c.width - iw * s) / 2, (c.height - ih * s) / 2, iw * s, ih * s); } catch (e) {}
    return c;
  }
  const DROP = (() => { const n = 64, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++){ const dx = (x + .5) / n * 2 - 1, dy = (y + .5) / n * 2 - 1, d = dx * dx + dy * dy, v = d < 1 ? Math.sqrt(1 - d) : 0, i = (y * n + x) * 4;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = Math.round(v * 255); im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0); return c; })();
  const easeIn = k => k * k, c01 = k => Math.max(0, Math.min(1, k));

  window.__hubSplash = function (img, host, onDrained){
    const X = glInit();
    if (!X){ onDrained && onDrained(); return Promise.resolve(); }
    const { gl, cv, U } = X, RW = innerWidth, RH = innerHeight;
    const pr = Math.min(Math.min(Math.max(devicePixelRatio || 1, 1), 2) * .55, 1200 / Math.max(RW, RH));   // giới hạn độ phân giải để chạy đều
    cv.width = Math.round(RW * pr); cv.height = Math.round(RH * pr); host.appendChild(cv); cv.style.display = 'block';
    gl.viewport(0, 0, cv.width, cv.height);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, X.tBg); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, snap(img, RW, RH));
    const DS = .5, dc = document.createElement('canvas'); dc.width = Math.max(2, Math.round(RW * DS)); dc.height = Math.max(2, Math.round(RH * DS));
    const dg = dc.getContext('2d'), tc = document.createElement('canvas'); tc.width = dc.width; tc.height = dc.height; const tg = tc.getContext('2d');
    gl.uniform2f(U.uRes, RW, RH); gl.uniform2f(U.uDT, 1 / dc.width, 1 / dc.height); gl.uniform1f(U.uK, cv.height * .55);
    const drops = [], maxDrops = Math.min(600, Math.round(RW * RH / 1100)), density = maxDrops / (RW * RH);
    const newDrop = (x, y, r) => ({ x, y, r, vy: 0, slide: false, seed: Math.random() * 6.28 });
    function spawnBand(y0, y1){
      if (y1 <= y0) return;
      const n = Math.round(RW * (y1 - y0) * density * (1 + Math.random() * .3));
      for (let i = 0; i < n && drops.length < maxDrops + 80; i++) drops.push(newDrop(Math.random() * RW, y0 + Math.random() * (y1 - y0), 1.1 + Math.pow(Math.random(), 3.2) * 13));
    }
    // mốc thời gian (giây): đổ ập 0 → .5, phủ kín, rút trong 1 giây (1.5 → 2.5), giọt khô dần tới 5.2
    const W = { rise: [0, .5], drain: [1.5, 2.5], end: 5.2 };
    let prevEdge = -1, t0 = performance.now(), last = t0, drained = false;
    return new Promise(res => {
      function frame(){
        const now = performance.now(), t = (now - t0) / 1000, dt = Math.min(.05, (now - last) / 1000); last = now;
        const front = easeIn(c01((t - W.rise[0]) / (W.rise[1] - W.rise[0]))) * 2.1;
        const spread = c01((t - .05) / .6) * .85;
        const top = -.3 + easeIn(c01((t - W.drain[0]) / (W.drain[1] - W.drain[0]))) * 1.75;
        const foam = 1 - c01((t - .8) / 1.4) * .5;
        const sheet = t > W.drain[1] + .3 ? 0 : 1;
        if (!drained && t >= W.drain[0] + .35){ drained = true; onDrained && onDrained(); }
        const edgePx = Math.min(RH, Math.max(0, top * RH));
        if (top > -.05){ spawnBand(Math.max(0, prevEdge), edgePx); prevEdge = Math.max(prevEdge, edgePx); }
        const endFade = c01((t - (W.end - 1.4)) / 1.4);
        tg.globalCompositeOperation = 'destination-out'; tg.fillStyle = `rgba(0,0,0,${(1.6 * dt).toFixed(3)})`; tg.fillRect(0, 0, tc.width, tc.height);
        tg.globalCompositeOperation = 'source-over';
        for (let i = drops.length - 1; i >= 0; i--){
          const d = drops[i];
          if (!d.slide && d.r > 5 && Math.random() < dt * (.25 + d.r * .05)) d.slide = true;
          if (d.slide){
            d.vy = Math.min(30 + d.r * 26, d.vy + (140 + d.r * 30) * dt * (Math.random() < .08 ? 0 : 1));
            const oy = d.y; d.y += d.vy * dt; d.x += Math.sin(d.y * .045 + d.seed) * .35;
            tg.globalAlpha = .22; tg.drawImage(DROP, (d.x - d.r * .32) * DS, oy * DS, d.r * .64 * DS, (d.y - oy + d.r * .5) * DS + 1);
            for (let j = drops.length - 1; j >= 0; j--){
              const o = drops[j]; if (o === d || o.y < d.y - d.r * .3) continue;
              const dx = o.x - d.x, dy = o.y - d.y, rr = (o.r + d.r) * .72;
              if (dx * dx + dy * dy < rr * rr){ d.r = Math.min(18, Math.sqrt(d.r * d.r + o.r * o.r)); if (o.slide) d.vy = Math.max(d.vy, o.vy); drops.splice(j, 1); if (j < i) i--; }
            }
            if (d.y - d.r * 2 > RH){ drops.splice(i, 1); continue; }
          }
          if (endFade > 0) d.r *= 1 - dt * .5 * endFade;
        }
        dg.globalCompositeOperation = 'source-over'; dg.fillStyle = '#000'; dg.fillRect(0, 0, dc.width, dc.height);
        dg.globalCompositeOperation = 'lighter'; dg.globalAlpha = .5; dg.drawImage(tc, 0, 0);
        drops.forEach(d => { const a = Math.min(1, .38 + d.r / 11), w = d.r * 2 * DS, h = d.r * 2 * DS * (d.slide ? 1.28 : 1);
          dg.globalAlpha = a; dg.drawImage(DROP, d.x * DS - w / 2, d.y * DS - h * (d.slide ? .62 : .5), w, h); });
        dg.globalAlpha = 1;
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, X.tDrop);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, dc);
        gl.uniform1f(U.uT, t); gl.uniform1f(U.uFront, front); gl.uniform1f(U.uTop, top); gl.uniform1f(U.uSheet, sheet);
        gl.uniform1f(U.uSpread, spread); gl.uniform1f(U.uFoam, foam); gl.uniform1f(U.uDropA, 1 - endFade);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (t < W.end) requestAnimationFrame(frame);
        else { gl.clear(gl.COLOR_BUFFER_BIT); cv.remove(); res(); }
      }
      requestAnimationFrame(frame);
    });
  };
  window.__hubSplash.prep = glInit;   // biên dịch shader sẵn trước khi nước đổ
})();
