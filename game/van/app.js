/* VAN · phần điều khiển: tivi YouTube siêu rộng, radio toàn cầu, kệ băng đĩa, âm thanh mưa.
   Lưu trên máy (localStorage): đài yêu thích, đài tự thêm, link đã dán, vị trí đang xem dở, âm lượng, đĩa tự thêm. */
import * as V from './scene.js?v=261221105107';
import { STATIONS_VAN, COUNTRIES, SHELF_EXTRA, STREAM_MAP, MUSIC_WORDS, NOT_MUSIC } from './data.js?v=261221105107';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
let toastT; function toast(t, ms = 2600){ const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms); }

/* ======================= DỮ LIỆU LINK ======================= */
const ROOM_NAMES = {};
let FILMS = [], SHELF = [];
const ytId = u => { const m = String(u).match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([\w-]{11})/); return m ? m[1] : ''; };
async function loadLinks(){
  let d = { links: [], rooms: {} };
  try { d = await (await fetch('../links.json', { cache: 'no-cache' })).json(); } catch (e) {}
  Object.assign(ROOM_NAMES, d.rooms || {});
  const seen = new Set();
  (d.links || []).forEach(L => {
    if (!L.url) return;
    const id = ytId(L.url), h = host(L.url);
    if (L.room === 'van'){
      if (id){ FILMS.push({ id, name: L.name || '', desc: L.desc || '', url: L.url }); return; }
      if (Object.keys(STREAM_MAP).some(k => h.endsWith(k))) return;          // đã có trên radio
      const txt = norm(L.name + ' ' + (L.desc || ''));
      SHELF.push({ name: L.name || h, desc: L.desc || '', url: L.url, kind: /\btv\b|phim|truyen hinh/.test(txt) ? 'tv' : /radio|\bfm\b|dai /.test(txt) ? 'radio' : 'music', from: 'Cassette Wall' });
      seen.add(L.url); return;
    }
    const txt = ' ' + (L.name + ' ' + (L.desc || '')).toLowerCase();
    if (!id && MUSIC_WORDS.some(w => txt.includes(w)) && !NOT_MUSIC.some(n => h.endsWith(n)) && !seen.has(L.url)){ seen.add(L.url); SHELF.push({ name: L.name || h, desc: L.desc || '', url: L.url, kind: /radio|\bfm\b/.test(txt) ? 'radio' : 'music', from: ROOM_NAMES[L.room] || L.room }); }
  });
  SHELF_EXTRA.forEach(x => { if (!seen.has(x.url)){ seen.add(x.url); SHELF.push({ ...x, from: 'Radio thế giới' }); } });
  load('van-shelf-own', []).forEach(x => SHELF.push({ ...x, own: true, from: 'Bạn tự thêm' }));
  // phim chưa có tên: lấy tên video
  await Promise.race([Promise.all(FILMS.filter(f => !f.name).map(f => fetch('https://noembed.com/embed?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + f.id)).then(r => r.json()).then(j => { if (j.title) f.name = j.title; if (j.author_name && !f.desc) f.desc = j.author_name; }).catch(() => {}))), new Promise(r => setTimeout(r, 3500))]);
  FILMS.forEach((f, k) => { if (!f.name) f.name = 'Video ' + (k + 1); });
}

/* ======================= ÂM THANH (Web Audio, tự tạo) ======================= */
let AC, master, rainGain, rainLP, dropsOn = true, rainSound = load('van-rainsnd', true);
function noiseBuf(sec = 3, brown = false){ const b = AC.createBuffer(1, AC.sampleRate * sec, AC.sampleRate), d = b.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++){ const w = Math.random() * 2 - 1; if (brown){ last = (last + .02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; } return b; }
function audioStart(){
  if (AC) return; try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  master = AC.createGain(); master.gain.value = .9; master.connect(AC.destination);
  const src = AC.createBufferSource(); src.buffer = noiseBuf(4, true); src.loop = true;
  const src2 = AC.createBufferSource(); src2.buffer = noiseBuf(3); src2.loop = true;
  rainLP = AC.createBiquadFilter(); rainLP.type = 'lowpass'; rainLP.frequency.value = 1400;
  const hp = AC.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000; const g2 = AC.createGain(); g2.gain.value = .05;
  rainGain = AC.createGain(); rainGain.gain.value = 0;
  src.connect(rainLP).connect(rainGain); src2.connect(hp).connect(g2).connect(rainGain); rainGain.connect(master);
  src.start(); src2.start(); applyRain();
  // tiếng giọt mưa gõ lên mái tôn
  const tick = () => { if (AC.state === 'running' && rainSound && rain > 0){ const n = AC.createBufferSource(); n.buffer = noiseBuf(.05); const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500 + Math.random() * 3500; bp.Q.value = 6; const g = AC.createGain(), t = AC.currentTime; g.gain.setValueAtTime(.04 + Math.random() * .08 * rain / 2, t); g.gain.exponentialRampToValueAtTime(.0001, t + .05); n.connect(bp).connect(g).connect(master); n.start(); } setTimeout(tick, (rain >= 3 ? 25 : rain === 2 ? 60 : 160) + Math.random() * 120); };
  tick();
  document.addEventListener('visibilitychange', () => { if (document.hidden) AC.suspend(); else AC.resume(); });
}
function applyRain(){ if (!AC) return; const lv = [0, .18, .32, .48, .62][rain]; rainGain.gain.setTargetAtTime(rainSound ? lv * (tvOpen && !tvMini ? .45 : 1) : 0, AC.currentTime, .6); rainLP.frequency.setTargetAtTime([600, 900, 1400, 2000, 2600][rain], AC.currentTime, .5); }
function sfx(kind){
  if (!AC) return; const t = AC.currentTime, o = (type, f) => { const x = AC.createOscillator(); x.type = type; x.frequency.value = f; return x; }, g = v => { const x = AC.createGain(); x.gain.value = v; return x; };
  if (kind === 'purr'){ const n = AC.createBufferSource(); n.buffer = noiseBuf(2.4, true); const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; const am = g(0), lfo = o('sine', 24), la = g(.45); lfo.connect(la).connect(am.gain); const env = g(0); env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(.9, t + .3); env.gain.linearRampToValueAtTime(0, t + 2.3); n.connect(lp).connect(am).connect(env).connect(master); lfo.start(); n.start(); lfo.stop(t + 2.4); }
  if (kind === 'whistle'){ const x = o('sine', 1850), v = o('sine', 6), va = g(35); v.connect(va).connect(x.frequency); const e = g(0); e.gain.setValueAtTime(0, t + 1.2); e.gain.linearRampToValueAtTime(.06, t + 2.4); e.gain.linearRampToValueAtTime(.05, t + 5); e.gain.linearRampToValueAtTime(0, t + 7); x.connect(e).connect(master); x.start(); v.start(); x.stop(t + 7.2); v.stop(t + 7.2); }
  if (kind === 'horn'){ [392, 494].forEach(f => { const x = o('sawtooth', f), lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1200; const e = g(0); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(.08, t + .02); e.gain.setValueAtTime(.08, t + .45); e.gain.linearRampToValueAtTime(0, t + .55); x.connect(lp).connect(e).connect(master); x.start(); x.stop(t + .6); }); }
  if (kind === 'click' || kind === 'dice'){ for (let k = 0; k < (kind === 'dice' ? 5 : 1); k++){ const n = AC.createBufferSource(); n.buffer = noiseBuf(.04); const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = kind === 'dice' ? 2500 : 3200; const e = g(0), s = t + k * (.06 + Math.random() * .08); e.gain.setValueAtTime(.25 / (k + 1), s); e.gain.exponentialRampToValueAtTime(.001, s + .04); n.connect(bp).connect(e).connect(master); n.start(s); } }
  if (kind === 'water'){ const n = AC.createBufferSource(); n.buffer = noiseBuf(2.5); const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = .8; const e = g(0); e.gain.linearRampToValueAtTime(.18, t + .2); e.gain.setValueAtTime(.18, t + 2); e.gain.linearRampToValueAtTime(0, t + 2.5); n.connect(bp).connect(e).connect(master); n.start(); }
  if (kind === 'thunder'){ const n = AC.createBufferSource(); n.buffer = noiseBuf(5, true); const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180; const e = g(0), s = t + .4 + Math.random() * 1.2; e.gain.setValueAtTime(0, s); e.gain.linearRampToValueAtTime(1.4, s + .25); e.gain.exponentialRampToValueAtTime(.01, s + 4.5); n.connect(lp).connect(e).connect(master); n.start(s); }
  if (kind === 'squeak'){ const x = o('triangle', 1400); x.frequency.setValueAtTime(1400, t); x.frequency.linearRampToValueAtTime(900, t + .25); const e = g(0); e.gain.setValueAtTime(.03, t); e.gain.linearRampToValueAtTime(0, t + .3); x.connect(e).connect(master); x.start(); x.stop(t + .35); }
}

/* ======================= YOUTUBE API ======================= */
let ytReadyP;
function ytAPI(){ if (ytReadyP) return ytReadyP; ytReadyP = new Promise(res => { if (window.YT && YT.Player) return res(); window.onYouTubeIframeAPIReady = res; const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s); }); return ytReadyP; }

/* ======================= TIVI ======================= */
let tvOpen = false, tvMini = false, player, playerReady = false, cur = null, queue = [], pasted = load('van-pasted', []), loop = false, fit = load('van-fit', 'fit'), ratio = load('van-ratio', '21'), dimOn = load('van-dim', true), libTab = 'films', posTimer = 0;
const tvw = $('#tvw');
function parseT(v){ if (!v) return 0; if (/^\d+$/.test(v)) return +v; const m = String(v).match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; }
function parseYT(s){
  s = String(s || '').trim(); if (!s) return null;
  if (/^[\w-]{11}$/.test(s)) return { id: s };
  try {
    const u = new URL(/^https?:/i.test(s) ? s : 'https://' + s), h = u.hostname.replace(/^(www|m|music)\./, '');
    let id = null;
    if (h === 'youtu.be') id = u.pathname.slice(1, 12);
    else if (/youtube(-nocookie)?\.com$/.test(h)){ id = u.searchParams.get('v'); const m = u.pathname.match(/\/(embed|shorts|live|v)\/([\w-]{11})/); if (m) id = m[2]; }
    else return null;
    const list = u.searchParams.get('list'), t = parseT(u.searchParams.get('t') || u.searchParams.get('start'));
    if ((id && /^[\w-]{11}$/.test(id)) || list) return { id: id || null, list: list || null, t };
  } catch (e) {}
  return null;
}
function sizeYT(){
  const sc = $('#scr'), W = sc.clientWidth, H = sc.clientHeight, box = $('#ytBox'); let w, h;
  if (fit === 'fill'){ w = W; h = W * 9 / 16; if (h < H){ h = H; w = H * 16 / 9; } }
  else { h = H; w = H * 16 / 9; if (w > W){ w = W; h = W * 9 / 16; } }
  box.style.width = w + 'px'; box.style.height = h + 'px';
}
async function ensurePlayer(){
  if (player) return; await ytAPI();
  await new Promise(res => {
    player = new YT.Player('ytTV', { width: '100%', height: '100%', host: 'https://www.youtube-nocookie.com',
      playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, iv_load_policy: 3, origin: location.origin },
      events: {
        onReady: () => { playerReady = true; res(); },
        onStateChange: e => onTVState(e.data),
        onError: e => { const blocked = e.data === 101 || e.data === 150; tvMsg(blocked ? 'Chủ kênh không cho phát nhúng video này — bấm ↗ để xem trên YouTube' : 'Video không phát được (lỗi ' + e.data + ')', 6000); if (cur) showOpenLink(); if (queue.length) setTimeout(next, 2500); }
      } });
  });
  sizeYT();
}
function showOpenLink(){ const u = cur && (cur.id ? 'https://www.youtube.com/watch?v=' + cur.id : 'https://www.youtube.com/playlist?list=' + cur.list); $('#idle').hidden = false; $('#idle').innerHTML = `<h3>Video này chỉ xem được trên YouTube</h3><p>Chủ kênh đã tắt phát nhúng.</p><a class="ib pri" style="display:grid;place-items:center;height:44px;padding:0 22px;text-decoration:none" href="${esc(u)}" target="_blank" rel="noopener">Mở trên YouTube ↗</a><button class="ib" id="idleBack">← Dán link khác</button>`; $('#idleBack').onclick = resetIdle; }
function resetIdle(){ $('#idle').innerHTML = idleHTML; bindPaste($('#pasteBig')); }
let idleHTML;
function tvMsg(t, ms = 2400){ const m = $('#tvMsg'); m.textContent = t; m.classList.add('on'); clearTimeout(m._t); m._t = setTimeout(() => m.classList.remove('on'), ms); }
function onTVState(s){
  const playing = s === 1;
  if (s === 1){ $('#idle').hidden = true; const d = player.getVideoData ? player.getVideoData() : null; if (d && d.title && cur){ cur.title = d.title; if (d.video_id) cur.id = d.video_id; rememberTitle(cur); } V.setTV(true, true, cur ? cur.title : ''); if (radio.on && radioAutoPause){ radioPause(true); } renderLib(); }
  if (s === 2) V.setTV(true, false);
  if (s === 0){ savePos(true); if (loop){ player.seekTo(0); player.playVideo(); } else if (queue.length) next(); else V.setTV(tvOpen, false); }
}
async function playVideo(item, opts = {}){
  if (!item) return;
  cur = { id: item.id || null, list: item.list || null, t: item.t || 0, title: item.title || item.name || '' };
  openTV(); libClose(); await ensurePlayer(); resetIdle(); $('#idle').hidden = true;
  if (cur.list && !cur.id) player.loadPlaylist({ list: cur.list, listType: 'playlist', index: 0 });
  else if (cur.list) player.loadPlaylist({ list: cur.list, listType: 'playlist', index: 0, startSeconds: cur.t || 0 });
  else {
    let start = cur.t || 0; const p = load('van-pos', {})[cur.id];
    if (!start && p && p.t > 30 && (!p.d || p.t < p.d - 20)){ start = p.t; tvMsg('Xem tiếp từ ' + fmt(p.t) + ' · bấm ⏮ để xem lại từ đầu', 4000); }
    player.loadVideoById({ videoId: cur.id, startSeconds: start });
  }
  player.setPlaybackRate(+$('#bSpeed').value || 1);
  if (opts.remember !== false && item.fromPaste) rememberPaste(cur);
  V.setTV(true, true, cur.title);
  renderLib();
}
function rememberPaste(c){ pasted = pasted.filter(p => !(p.id === c.id && p.list === c.list)); pasted.unshift({ id: c.id, list: c.list, title: c.title || '', ts: Date.now() }); pasted = pasted.slice(0, 60); save('van-pasted', pasted); }
function rememberTitle(c){ let ch = false; pasted.forEach(p => { if (p.id === c.id && !p.title && c.title){ p.title = c.title; ch = true; } }); if (ch) save('van-pasted', pasted); }
function savePos(end){ if (!playerReady || !cur || !cur.id || !player.getCurrentTime) return; const t = player.getCurrentTime(), d = player.getDuration(); if (!(d > 120)) return; const all = load('van-pos', {}); if (end || t > d - 20) delete all[cur.id]; else all[cur.id] = { t: Math.floor(t), d: Math.floor(d) }; const keys = Object.keys(all); if (keys.length > 200) delete all[keys[0]]; save('van-pos', all); }
function next(){ if (!queue.length){ tvMsg('Hàng chờ trống'); return; } playVideo(queue.shift()); renderLib(); }
function openTV(){
  if (tvOpen && !tvMini) return;
  closeSheets(); tvOpen = true; tvMini = false; tvw.classList.remove('minim'); tvw.classList.add('on');
  $('#shade').classList.toggle('on', dimOn); V.setDim(dimOn); V.setTV(true, cur && playerReady && player.getPlayerState && player.getPlayerState() === 1); V.setView('tv'); applyRain(); sfx('squeak');
  setTimeout(sizeYT, 50); setTimeout(sizeYT, 1200);
  clearTimeout(openTV.t); openTV.t = setTimeout(() => V.setWatching(tvOpen && !tvMini), 1400);
}
function closeTV(){
  clearTimeout(openTV.t); V.setWatching(false); savePos(); tvOpen = false; tvMini = false; tvw.classList.remove('on', 'minim'); $('#shade').classList.remove('on'); V.setDim(false);
  if (playerReady) player.pauseVideo(); V.setTV(false, false); applyRain(); sfx('squeak');
  if (radio.wasPlaying){ radio.wasPlaying = false; radioPlay(radio.cur); }
  if (V.currentView() === 'tv') V.setView('bed');
}
function miniTV(on){ tvMini = on; clearTimeout(openTV.t); V.setWatching(false); if (!on) openTV.t = setTimeout(() => V.setWatching(tvOpen && !tvMini), 1400); tvw.classList.toggle('minim', on); $('#shade').classList.toggle('on', !on && dimOn); V.setDim(!on && dimOn); applyRain(); setTimeout(sizeYT, 60); if (on && V.currentView() === 'tv') V.setView('bed'); if (!on) V.setView('tv'); }
function bindPaste(form, queueIt){
  if (!form) return;
  form.onsubmit = e => { e.preventDefault(); const inp = form.querySelector('input'), r = parseYT(inp.value); if (!r){ toast('Link chưa đúng — cần link YouTube (watch, youtu.be, shorts, live, playlist)'); return; } inp.value = ''; inp.blur(); playVideo({ ...r, fromPaste: true }); };
  const inp = form.querySelector('input'); inp.addEventListener('paste', () => setTimeout(() => { if (parseYT(inp.value)) form.requestSubmit(); }, 30));
}
function renderLib(){
  const st = $('#lStrip'); let items = [];
  if (libTab === 'films') items = FILMS.map(f => ({ id: f.id, title: f.name, sub: f.desc || 'Film Editing Bench' }));
  if (libTab === 'pasted') items = pasted.map((p, i) => ({ id: p.id, list: p.list, title: p.title || (p.list && !p.id ? 'Playlist' : 'Video đã dán'), sub: new Date(p.ts).toLocaleDateString('vi-VN'), del: i }));
  if (libTab === 'queue') items = queue.map((q, i) => ({ ...q, title: q.title || q.name || 'Video', sub: 'Thứ ' + (i + 1) + ' trong hàng chờ', qi: i }));
  const pos = load('van-pos', {});
  st.innerHTML = items.length ? items.map((it, k) => `<button class="vc${cur && it.id && cur.id === it.id ? ' now' : ''}" data-k="${k}"><div class="th" style="background-image:url(${it.id ? `https://i.ytimg.com/vi/${it.id}/mqdefault.jpg` : ''})">${pos[it.id] ? `<em>${fmt(pos[it.id].t)}</em>` : it.list ? '<em>playlist</em>' : ''}</div><span class="mini">${libTab !== 'queue' ? '<span data-q title="Thêm vào hàng chờ">＋</span>' : ''}${libTab === 'pasted' ? '<span data-d title="Xoá">✕</span>' : ''}${libTab === 'queue' ? '<span data-d title="Bỏ khỏi hàng chờ">✕</span>' : ''}<span data-o title="Mở trên YouTube">↗</span></span><b>${esc(it.title)}</b><small>${esc(it.sub || '')}</small></button>`).join('')
    : `<div class="empty">${libTab === 'pasted' ? 'Chưa dán link nào. Dán link ở thanh bên trên.' : libTab === 'queue' ? 'Hàng chờ trống. Bấm ＋ trên một phim để xếp hàng.' : 'Chưa có phim nào.'}</div>`;
  st.onclick = e => {
    const b = e.target.closest('.vc'); if (!b) return; const it = items[+b.dataset.k];
    if (e.target.closest('[data-q]')){ queue.push({ id: it.id, list: it.list, title: it.title }); toast('Đã thêm vào hàng chờ (' + queue.length + ')'); return; }
    if (e.target.closest('[data-o]')){ window.open(it.id ? 'https://www.youtube.com/watch?v=' + it.id : 'https://www.youtube.com/playlist?list=' + it.list, '_blank', 'noopener'); return; }
    if (e.target.closest('[data-d]')){ if (libTab === 'pasted'){ pasted.splice(it.del, 1); save('van-pasted', pasted); } else queue.splice(it.qi, 1); renderLib(); return; }
    if (libTab === 'queue') queue.splice(it.qi, 1);
    playVideo({ id: it.id, list: it.list, title: it.title });
  };
}
function tvUI(){
  idleHTML = $('#idle').innerHTML;
  bindPaste($('#pasteBig')); bindPaste($('#pasteBar'));
  $('#qAdd').onclick = () => { const inp = $('#pasteBar input'), r = parseYT(inp.value); if (!r){ toast('Dán link YouTube vào ô trước đã'); return; } queue.push({ ...r }); inp.value = ''; toast('Đã thêm vào hàng chờ (' + queue.length + ')'); libTab = 'queue'; setLibTab(); };
  $('#bPlay').onclick = () => { if (!playerReady) return; player.getPlayerState() === 1 ? player.pauseVideo() : player.playVideo(); };
  $('#bBack').onclick = () => playerReady && player.seekTo(Math.max(0, player.getCurrentTime() - 10), true);
  $('#bFwd').onclick = () => playerReady && player.seekTo(player.getCurrentTime() + 10, true);
  $('#bNext').onclick = () => { if (cur && cur.list && playerReady && !queue.length) player.nextVideo(); else next(); };
  $('#bPrev').onclick = () => { if (!playerReady) return; if (cur && cur.list) player.previousVideo(); else player.seekTo(0, true); };
  $('#bSpeed').onchange = e => playerReady && player.setPlaybackRate(+e.target.value);
  const fitL = () => { $('#bFit').textContent = fit === 'fill' ? 'Lấp đầy' : 'Vừa khung'; $('#bFit').classList.toggle('on', fit === 'fill'); };
  $('#bFit').onclick = () => { fit = fit === 'fill' ? 'fit' : 'fill'; save('van-fit', fit); fitL(); sizeYT(); tvMsg(fit === 'fill' ? 'Lấp đầy màn siêu rộng (cắt nhẹ trên/dưới)' : 'Vừa khung (giữ nguyên hình)'); }; fitL();
  const ratioL = () => { tvw.classList.toggle('r169', ratio === '16'); $('#bRatio').textContent = ratio === '16' ? '16:9' : '21:9'; setTimeout(sizeYT, 30); };
  $('#bRatio').onclick = () => { ratio = ratio === '16' ? '21' : '16'; save('van-ratio', ratio); ratioL(); }; ratioL();
  $('#bLoop').onclick = () => { loop = !loop; $('#bLoop').classList.toggle('on', loop); tvMsg(loop ? 'Lặp lại video này' : 'Tắt lặp lại'); };
  $('#bDim').classList.toggle('on', dimOn);
  $('#bDim').onclick = () => { dimOn = !dimOn; save('van-dim', dimOn); $('#bDim').classList.toggle('on', dimOn); $('#shade').classList.toggle('on', dimOn && !tvMini); V.setDim(dimOn && !tvMini); };
  $('#bLib').onclick = () => { const o = $('#lib').classList.toggle('on'); $('#bLib').classList.toggle('on', o); tvw.classList.toggle('libon', o); setTimeout(sizeYT, 500); renderLib(); };
  $('#bMin').onclick = () => miniTV(true); $('#tvGrow').onclick = () => miniTV(false);
  $('#bFull').onclick = () => { const s = $('#scr'); document.fullscreenElement ? document.exitFullscreen() : (s.requestFullscreen || s.webkitRequestFullscreen).call(s); };
  document.addEventListener('fullscreenchange', () => setTimeout(sizeYT, 80));
  $('#bUp').onclick = closeTV; $('#shade').onclick = closeTV;
  $$('#lTabs button').forEach(b => b.onclick = () => { libTab = b.dataset.t; setLibTab(); });
  addEventListener('resize', () => tvOpen && sizeYT());
  setInterval(() => { if (playerReady && tvOpen){ const t = player.getCurrentTime(), d = player.getDuration(); $('#bTime').textContent = fmt(t) + ' / ' + fmt(d); if (++posTimer % 5 === 0) savePos(); } }, 1000);
  addEventListener('beforeunload', () => savePos());
}
function setLibTab(){ $$('#lTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === libTab)); libOpen(); renderLib(); }
function libClose(){ $('#lib').classList.remove('on'); $('#bLib').classList.remove('on'); tvw.classList.remove('libon'); setTimeout(sizeYT, 500); }
function libOpen(){ $('#lib').classList.add('on'); $('#bLib').classList.add('on'); tvw.classList.add('libon'); setTimeout(sizeYT, 500); }

/* ======================= RADIO ======================= */
const audio = new Audio(); audio.preload = 'none';
let hls = null, radioYT = null, radioYTReady = null, radioAutoPause = true;
const radio = { on: false, cur: null, list: [], tab: load('van-rtab', 'van'), vol: load('van-vol', 80), fav: load('van-fav', []), custom: load('van-custom', []), bad: new Set(), wasPlaying: false, lastErrSkip: 0 };
const RB = ['https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info', 'https://fi1.api.radio-browser.info', 'https://nl1.api.radio-browser.info', 'https://all.api.radio-browser.info'];
async function rb(path){
  for (const s of RB){ try { const c = new AbortController(), to = setTimeout(() => c.abort(), 7000); const r = await fetch(s + path, { signal: c.signal }); clearTimeout(to); if (r.ok) return await r.json(); } catch (e) {} }
  return null;
}
const fromRB = x => ({ name: (x.name || '').trim() || 'Không tên', url: x.url_resolved || x.url, tags: (x.tags || '').split(',').slice(0, 3).join(' · '), country: x.country || x.countrycode, favicon: x.favicon, uuid: x.stationuuid, hls: !!x.hls, br: x.bitrate });
const okHttps = x => /^https:\/\//i.test(x.url_resolved || '') && !/\.pls($|\?)|\.m3u($|\?)|\.asx/i.test(x.url_resolved || '');
async function countryList(code){
  const ck = 'van-rb-' + code, c = load(ck, null);
  if (c && Date.now() - c.t < 12 * 3600e3 && c.l.length) return c.l;
  const d = await rb(`/json/stations/search?countrycode=${code}&hidebroken=true&order=votes&reverse=true&limit=220`);
  if (!d) return c ? c.l : [];
  const seen = new Set(), l = d.filter(okHttps).map(fromRB).filter(s => { const k = norm(s.name); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 120);
  save(ck, { t: Date.now(), l }); return l;
}
async function searchRB(q){
  const e = encodeURIComponent(q.trim());
  const [a, b] = await Promise.all([rb(`/json/stations/search?name=${e}&hidebroken=true&order=votes&reverse=true&limit=60`), rb(`/json/stations/search?tag=${e}&hidebroken=true&order=votes&reverse=true&limit=60`)]);
  const seen = new Set(); return [...(a || []), ...(b || [])].filter(okHttps).map(fromRB).filter(s => !seen.has(s.url) && seen.add(s.url));
}
function radioTabs(){
  const T = [['fav', '★ Yêu thích'], ['van', '🚐 Trong xe'], ...COUNTRIES.map(c => [c.code, c.label]), ['search', '🌍 Tìm toàn cầu'], ['add', '＋ Thêm đài']];
  $('#rTabs').innerHTML = T.map(([k, l]) => `<button data-t="${k}" class="${k === radio.tab ? 'on' : ''}">${l}</button>`).join('');
  $('#rTabs').onclick = e => { const b = e.target.closest('button'); if (b) radioTab(b.dataset.t); };
}
async function radioTab(t){
  radio.tab = t; save('van-rtab', t);
  $$('#rTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  const on = $(`#rTabs button[data-t="${t}"]`); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  $('#rSearch').hidden = t !== 'search'; $('#rAdd').hidden = t !== 'add'; $('#rList').hidden = t === 'add';
  if (t === 'add') return;
  if (t === 'fav'){ radio.list = radio.fav.slice(); return renderStations(radio.fav.length ? '' : 'Chưa có đài yêu thích. Bấm ♡ cạnh một đài để lưu vào đây.'); }
  if (t === 'van'){ radio.list = [...radio.custom, ...STATIONS_VAN]; return renderStations(); }
  if (t === 'search'){ radio.list = radio.searchRes || []; renderStations(radio.list.length ? '' : 'Gõ tên đài hoặc thể loại rồi bấm Tìm — tìm trong hơn 50.000 đài trên Radio Browser.'); setTimeout(() => $('#rQ').focus(), 50); return; }
  $('#rList').innerHTML = '<div class="empty">Đang dò sóng…</div>';
  const l = await countryList(t); if (radio.tab !== t) return;
  radio.list = l; renderStations(l.length ? '' : 'Không bắt được sóng lúc này — thử lại sau ít phút.');
}
const isFav = s => radio.fav.some(f => f.url === s.url && f.yt === s.yt);
function renderStations(emptyMsg){
  const L = radio.list;
  $('#rList').innerHTML = L.length ? L.map((s, i) => `<button class="st${radio.cur && radio.cur.url === s.url && radio.cur.yt === s.yt ? ' on' : ''}${radio.bad.has(s.url || s.yt) ? ' bad' : ''}" data-i="${i}">${s.favicon ? `<img src="${esc(s.favicon)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph',textContent:'📻'}))">` : `<span class="ph">${s.yt ? '▶' : '📻'}</span>`}<span class="tx"><b>${esc(s.name)}</b><small>${esc([s.tags, s.country, s.br ? s.br + 'kbps' : ''].filter(Boolean).join(' · '))}</small></span><span class="fav${isFav(s) ? ' y' : ''}" data-f title="Yêu thích">${isFav(s) ? '♥' : '♡'}</span>${s.own ? '<span class="fav" data-del title="Xoá đài">✕</span>' : ''}</button>`).join('')
    : `<div class="empty">${esc(emptyMsg || 'Trống')}</div>`;
}
$('#rList').addEventListener('click', e => {
  const b = e.target.closest('.st'); if (!b) return; const s = radio.list[+b.dataset.i];
  if (e.target.closest('[data-f]')){ if (isFav(s)) radio.fav = radio.fav.filter(f => !(f.url === s.url && f.yt === s.yt)); else radio.fav.push(s); save('van-fav', radio.fav); renderStations(); return; }
  if (e.target.closest('[data-del]')){ radio.custom = radio.custom.filter(c => c !== s && !(c.url === s.url && c.yt === s.yt)); save('van-custom', radio.custom); radioTab('van'); return; }
  radioPlay(s);
});
async function radioYTPlayer(){
  if (radioYTReady) return radioYTReady;
  radioYTReady = (async () => { await ytAPI(); const d = document.createElement('div'); d.id = 'radioYT'; Object.assign(d.style, { position: 'fixed', width: '2px', height: '2px', left: '-10px', bottom: '0', opacity: '0', pointerEvents: 'none' }); document.body.appendChild(d);
    await new Promise(res => { radioYT = new YT.Player('radioYT', { width: 2, height: 2, playerVars: { autoplay: 1, playsinline: 1, controls: 0 }, events: { onReady: res, onStateChange: e => { if (e.data === 1){ radioState(true); } }, onError: () => radioFail() } }); }); })();
  return radioYTReady;
}
async function radioPlay(s){
  if (!s) return; audioStart();
  radioStop(true); radio.cur = s; radio.on = true; radio.wasPlaying = false;
  save('van-last', s); radioState(false, 'Đang dò sóng…'); renderStations();
  if (tvOpen && playerReady && player.getPlayerState && player.getPlayerState() === 1){ player.pauseVideo(); }
  if (s.yt){ await radioYTPlayer(); radioYT.loadVideoById(s.yt); radioYT.setVolume(radio.vol); return; }
  const isH = s.hls || /\.m3u8($|\?)/i.test(s.url);
  if (isH && !audio.canPlayType('application/vnd.apple.mpegurl')){
    try { if (!window.Hls) await new Promise((r, j) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js'; sc.onload = r; sc.onerror = j; document.head.appendChild(sc); });
      hls = new Hls(); hls.loadSource(s.url); hls.attachMedia(audio); hls.on(Hls.Events.ERROR, (e, d) => { if (d.fatal) radioFail(); });
    } catch (e) { return radioFail(); }
  } else audio.src = s.url;
  audio.volume = radio.vol / 100;
  audio.play().catch(() => {});
  clearTimeout(radio.to); radio.to = setTimeout(() => { if (radio.on && audio.paused && radio.cur === s && !s.yt) radioFail(); }, 14000);
}
function radioFail(){
  const s = radio.cur; if (!s) return; radio.bad.add(s.url || s.yt); renderStations();
  toast('“' + s.name + '” đang tắt sóng — chuyển đài khác');
  if (Date.now() - radio.lastErrSkip > 4000){ radio.lastErrSkip = Date.now(); radioStep(1); } else { radioStop(); }
}
function radioStop(keepCur){ clearTimeout(radio.to); audio.pause(); audio.removeAttribute('src'); audio.load(); if (hls){ hls.destroy(); hls = null; } if (radioYT && radioYT.stopVideo) radioYT.stopVideo(); radio.on = false; if (!keepCur) radioState(false); }
function radioPause(fromTV){ if (!radio.on) return; radio.wasPlaying = !!fromTV; radioStop(true); radioState(false, 'Tạm dừng'); }
function radioState(playing, note){
  const s = radio.cur;
  $('#np').hidden = !s; $('#npName').textContent = s ? s.name : '—'; $('#npEq').style.visibility = playing ? 'visible' : 'hidden';
  $('#rNow').innerHTML = s ? `${playing ? '▶ Đang phát' : esc(note || 'Đã tắt')}: <b>${esc(s.name)}</b>${s.country ? ' · ' + esc(s.country) : ''}` : 'Chưa bật đài nào';
  V.setRadio(s ? (playing ? '♪ ' : '') + s.name.toUpperCase() : 'RADIO · OFF', playing);
  $('#dock [data-a="radio"]').classList.toggle('on', playing);
}
audio.addEventListener('playing', () => { clearTimeout(radio.to); radioState(true); });
audio.addEventListener('error', () => { if (radio.on && audio.getAttribute('src')) radioFail(); });
function radioToggle(){ if (radio.on) { radioStop(true); radioState(false, 'Đã tắt'); } else radioPlay(radio.cur || load('van-last', null) || STATIONS_VAN[0]); }
function radioStep(d){
  const L = radio.list.length ? radio.list : STATIONS_VAN; let i = L.findIndex(s => radio.cur && s.url === radio.cur.url && s.yt === radio.cur.yt);
  for (let k = 0; k < L.length; k++){ i = (i + d + L.length) % L.length; if (!radio.bad.has(L[i].url || L[i].yt)) return radioPlay(L[i]); }
}
function radioUI(){
  radioTabs();
  $('#rVol').value = radio.vol; $('#rVolL').textContent = radio.vol + '%';
  $('#rVol').oninput = e => { radio.vol = +e.target.value; $('#rVolL').textContent = radio.vol + '%'; audio.volume = radio.vol / 100; if (radioYT && radioYT.setVolume) radioYT.setVolume(radio.vol); save('van-vol', radio.vol); };
  $('#rPlay').onclick = radioToggle; $('#npPlay').onclick = radioToggle;
  $('#rNext').onclick = () => radioStep(1); $('#npNext').onclick = () => radioStep(1); $('#rPrev').onclick = () => radioStep(-1);
  const go = async () => { const q = $('#rQ').value.trim(); if (!q) return; $('#rList').innerHTML = '<div class="empty">Đang dò khắp thế giới…</div>'; const r = await searchRB(q); radio.searchRes = r; radio.list = r; renderStations(r.length ? '' : 'Không tìm thấy đài phát HTTPS nào khớp “' + q + '”.'); };
  $('#rGo').onclick = go; $('#rQ').onkeydown = e => { if (e.key === 'Enter') go(); };
  $('#aSave').onclick = () => {
    const name = $('#aName').value.trim(), url = $('#aUrl').value.trim(); const y = parseYT(url);
    if (!url){ toast('Cần link luồng phát'); return; }
    if (!y && !/^https:\/\//i.test(url)){ toast('Trang chạy HTTPS nên chỉ phát được luồng https://'); return; }
    const s = y && y.id ? { name: name || 'YouTube live', yt: y.id, tags: 'tự thêm', own: true } : { name: name || host(url), url, tags: 'tự thêm', own: true, hls: /\.m3u8/i.test(url) };
    radio.custom.unshift(s); save('van-custom', radio.custom); $('#aName').value = $('#aUrl').value = ''; radioTab('van'); radioPlay(s);
  };
  radioTab(radio.tab);
}

/* ======================= KỆ BĂNG ĐĨA ======================= */
let sTab = 'all';
const KIND = { radio: ['💿', 'Đĩa than · Radio'], music: ['📼', 'Băng · Nghe nhạc'], tv: ['📹', 'Băng VHS · Truyền hình'] };
const COLORS = ['#e07a3a', '#3f9a8f', '#d84b3a', '#f2c14e', '#7aa6c2', '#9bbf6a', '#c77dba', '#f1e2c0', '#8a8a8a', '#5b6ee1'];
function shelfUI(){
  const tabs = [['all', 'Tất cả'], ['radio', '💿 Radio'], ['music', '📼 Nghe nhạc'], ['tv', '📹 Truyền hình']];
  $('#sTabs').innerHTML = tabs.map(([k, l]) => `<button data-t="${k}" class="${k === sTab ? 'on' : ''}">${l}</button>`).join('');
  $('#sTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; sTab = b.dataset.t; $$('#sTabs button').forEach(x => x.classList.toggle('on', x === b)); renderShelf(); };
  $('#sQ').oninput = renderShelf;
  $('#sAdd').onclick = () => { $('#sAddBox').hidden = !$('#sAddBox').hidden; };
  $('#sSave').onclick = () => { const name = $('#sName').value.trim(), url = $('#sUrl').value.trim(); if (!/^https?:\/\//i.test(url)){ toast('Cần link bắt đầu bằng https://'); return; } const it = { name: name || host(url), url, desc: 'Bạn tự thêm', kind: /radio|fm/i.test(name + url) ? 'radio' : 'music' }; const own = load('van-shelf-own', []); own.push(it); save('van-shelf-own', own); SHELF.push({ ...it, own: true, from: 'Bạn tự thêm' }); $('#sName').value = $('#sUrl').value = ''; $('#sAddBox').hidden = true; renderShelf(); V.setShelf(SHELF); toast('Đã cất lên kệ'); };
  $('#sView').onclick = () => { closeSheets(); V.setView('shelf'); };
  renderShelf();
}
function renderShelf(){
  const q = norm($('#sQ').value.trim());
  const items = SHELF.map((s, i) => ({ ...s, i })).filter(s => (sTab === 'all' || s.kind === sTab) && (!q || norm(s.name + ' ' + s.desc + ' ' + s.from + ' ' + host(s.url)).includes(q)));
  $('#sGrid').innerHTML = items.length ? items.map(s => `<a class="tape" href="${esc(s.url)}" target="_blank" rel="noopener" style="--c:${COLORS[s.i % COLORS.length]}"><span class="k">${KIND[s.kind][0]} ${esc(KIND[s.kind][1])}</span><b>${esc(s.name)}</b><small>${esc(s.desc || host(s.url))}</small><small>↳ ${esc(s.from || '')}</small></a>`).join('') : '<div class="empty">Không thấy đĩa nào.</div>';
}
function shelfCard(i){
  const s = SHELF[i]; if (!s) return;
  $('#cardBody').innerHTML = `<div style="font-size:12px;color:var(--acc);font-weight:700;letter-spacing:.06em">${KIND[s.kind][0]} ${esc(KIND[s.kind][1]).toUpperCase()}</div><h3>${esc(s.name)}</h3><p>${esc(s.desc || '')}<br><span style="opacity:.7">${esc(host(s.url))} · từ ${esc(s.from || '')}</span></p><div class="acts"><a class="btn" href="${esc(s.url)}" target="_blank" rel="noopener">Mở trang ↗</a>${s.own ? '<button class="btn alt" id="cDel">Bỏ khỏi kệ</button>' : ''}</div>`;
  const del = $('#cDel'); if (del) del.onclick = () => { save('van-shelf-own', load('van-shelf-own', []).filter(x => x.url !== s.url)); SHELF.splice(i, 1); V.setShelf(SHELF); renderShelf(); $('#card').classList.remove('on'); };
  $('#card').classList.add('on');
}

/* ======================= DOCK, GÓC NHÌN, SỰ KIỆN CẢNH ======================= */
const ORDER = ['bed', 'table', 'kitchen', 'tv', 'cab', 'shelf'];
let theme = load('van-theme', 0), rain = load('van-rain', 2), mood = load('van-mood', 0), lamp = load('van-lamp', true), curtainsClosed = false, drive = false;
const RAIN_L = ['Tạnh', 'Mưa phùn', 'Mưa vừa', 'Mưa to', 'Bão'];
const THEME_L = ['Phố đêm', 'Biển chiều', 'Rừng sương', 'Phố tuyết'];
function closeSheets(){ $$('.sheet,.card').forEach(s => s.classList.remove('on')); }
function sheet(id){ const s = $(id), was = s.classList.contains('on'); closeSheets(); if (!was) s.classList.add('on'); }
function stepView(d){ const i = ORDER.indexOf(V.currentView()); V.setView(ORDER[(i + d + ORDER.length) % ORDER.length]); }
V.on('view', v => {
  const rs = $('#radioSheet');
  if (v === 'cab'){ if (!rs.classList.contains('on')){ closeSheets(); rs.classList.add('on'); rs.dataset.auto = '1'; } rs.classList.add('dash'); }
  else { rs.classList.remove('dash'); if (rs.dataset.auto){ rs.classList.remove('on'); delete rs.dataset.auto; } }
  const i = ORDER.indexOf(v); $('#where').textContent = V.VIEWS[v].label;
  $('#navLl').textContent = V.VIEWS[ORDER[(i - 1 + ORDER.length) % ORDER.length]].label; $('#navRl').textContent = V.VIEWS[ORDER[(i + 1) % ORDER.length]].label;
});
function dockSync(){
  $('#rainL').textContent = theme === 3 ? 'Tuyết' : RAIN_L[rain]; $('#themeL').textContent = THEME_L[theme]; $('#sndI').textContent = rainSound ? '🔊' : '🔇';
  $('#dock [data-a="lamp"]').classList.toggle('on', lamp); $('#dock [data-a="drive"]').classList.toggle('hot', drive); $('#dock [data-a="curtain"]').classList.toggle('on', curtainsClosed);
  $('#dock [data-a="mood"]').classList.toggle('on', mood < 4);
}
function act(a, data){
  audioStart();
  switch (a){
    case 'tv': if (tvOpen && !tvMini) closeTV(); else if (tvMini) miniTV(false); else { openTV(); if (!cur){ libOpen(); renderLib(); setTimeout(() => $('#pasteBig input') && $('#pasteBig input').focus(), 900); } } break;
    case 'radio': if (V.currentView() !== 'cab' && !tvOpen) V.setView('cab'); else sheet('#radioSheet'); break;
    case 'shelf': sheet('#shelfSheet'); break;
    case 'theme': theme = (theme + 1) % 4; save('van-theme', theme); V.setTheme(theme); toast('🌆 Ngoài cửa xe: ' + ['Phố đêm mưa', 'Đường biển lúc hoàng hôn', 'Đường rừng sương sớm', 'Phố nhỏ đêm tuyết'][theme]); break;
    case 'rain': rain = (rain + 1) % 5; save('van-rain', rain); V.setRain(rain); applyRain(); toast('🌧 ' + RAIN_L[rain]); break;
    case 'rainsnd': rainSound = !rainSound; save('van-rainsnd', rainSound); applyRain(); break;
    case 'lamp': lamp = !lamp; save('van-lamp', lamp); V.setLamp(lamp); sfx('click'); break;
    case 'mood': mood = (mood + 1) % 5; save('van-mood', mood); V.setMood(mood); sfx('click'); toast('✨ ' + ['Vàng ấm', 'Hồng', 'Xanh băng', 'Nhiều màu', 'Tắt dây đèn'][mood]); break;
    case 'curtain': curtainsClosed = !!V.toggleCurtains(); sfx('squeak'); break;
    case 'drive': case 'gear': drive = !drive; V.setDrive(drive); if (drive && V.currentView() !== 'cab') V.setView('cab'); toast(drive ? '🚐 Xe lăn bánh — nhìn qua kính lái để xem đường phố' : '🅿️ Đã đỗ xe'); sfx('click'); break;
    case 'cat': V.catPurr(); sfx('purr'); toast('🐈 grừ… grừ…', 1600); break;
    case 'kettle': V.kettleBoil(); sfx('whistle'); toast('🫖 Nước đang sôi…', 2000); break;
    case 'tap': sfx('water'); break;
    case 'dice': sfx('dice'); toast('🎲 ' + (1 + Math.floor(Math.random() * 6)) + ' và ' + (1 + Math.floor(Math.random() * 6)), 1800); break;
    case 'horn': sfx('horn'); break;
    case 'window': V.wipeWindow(); sfx('squeak'); break;
    case 'wipers': V.wipersOnce(); break;
    case 'calendar': toast('📅 Hôm nay ' + new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })); break;
    case 'shelf3d': break;
  }
  dockSync();
}
V.on('act', e => { if (e.act === 'shelf') return shelfCard(e.data.idx); if (e.act === 'radio'){ if (V.currentView() !== 'cab') V.setView('cab'); else sheet('#radioSheet'); return; } act(e.act, e.data); });
V.on('hover', h => { const t = $('#tip'); if (!h){ t.hidden = true; return; } t.hidden = false; t.textContent = h.label; t.style.left = h.x + 'px'; t.style.top = h.y + 'px'; });
V.on('thunder', () => sfx('thunder'));

function keys(e){
  if (e.target.matches('input,select,textarea')) return;
  if (tvOpen && !tvMini && playerReady){
    const k = e.key.toLowerCase();
    if (k === ' ' || k === 'k'){ e.preventDefault(); $('#bPlay').click(); return; }
    if (k === 'arrowleft' || k === 'j'){ $('#bBack').click(); return; }
    if (k === 'arrowright' || k === 'l'){ $('#bFwd').click(); return; }
    if (k === 'f'){ $('#bFull').click(); return; }
    if (k === 'n'){ $('#bNext').click(); return; }
    if (k === 'm'){ player.isMuted() ? player.unMute() : player.mute(); return; }
    if (/^[0-9]$/.test(k)){ player.seekTo(player.getDuration() * (+k / 10), true); return; }
  }
  if (e.key === 'Escape'){ if (document.fullscreenElement) return; if ($$('.sheet.on,.card.on').length) closeSheets(); else if (tvOpen && !tvMini) closeTV(); return; }
  if (e.key === 'ArrowLeft') stepView(-1);
  if (e.key === 'ArrowRight') stepView(1);
}

/* ======================= KHỞI ĐỘNG ======================= */
(async () => {
  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
  V.init($('#c'));
  V.setRain(rain); V.setMood(mood); V.setLamp(lamp); V.setTheme(theme);
  $('#navL').onclick = () => stepView(-1); $('#navR').onclick = () => stepView(1);
  $('#dock').onclick = e => { const b = e.target.closest('button'); if (b) act(b.dataset.a); };
  $$('[data-close]').forEach(b => b.onclick = () => b.closest('.sheet,.card').classList.remove('on'));
  addEventListener('keydown', keys);
  tvUI(); radioUI(); dockSync();
  const last = load('van-last', null); if (last){ radio.cur = last; radioState(false, 'Đài nghe lần trước'); }
  await loadLinks(); V.setShelf(SHELF); shelfUI(); renderLib();
  const go = $('#go'); go.disabled = false; go.textContent = 'Lên xe';
  go.onclick = () => { audioStart(); applyRain(); $('#intro').classList.add('off'); sfx('click'); setTimeout(() => toast('Kéo để nhìn quanh · bấm tivi trên trần để kéo xuống · bấm radio trên táp-lô', 5000), 1200); };
  // mở thẳng tivi bằng ?v=link
  const qv = new URLSearchParams(location.search).get('v'); if (qv){ const r = parseYT(qv); if (r) go.addEventListener('click', () => playVideo({ ...r, fromPaste: true }), { once: true }); }
})();
