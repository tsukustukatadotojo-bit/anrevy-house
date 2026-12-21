/* =====================================================================
   LOUNGE MEDIA — thiết bị nghe nhìn trong Lounge Map (chạy sau map-engine.js)
   · Màn chiếu: bấm TV ở Phòng giải trí / Phòng sinh hoạt chung → màn chiếu lớn gần kín màn hình,
     chọn phim ngay bên dưới hoặc dán link YouTube; ai mở màn chiếu của phòng đó cũng xem cùng một chỗ.
   · Radio: Phòng làm việc, Thư viện (phòng khách), Phòng Du hành — đài dùng chung cả phòng, người trong phòng cùng nghe.
   · Máy hát ở Phòng nhạc: bấm = phát jazz bar/pub trực tiếp (bấm lần nữa = đổi đĩa), bấm đúp = tắt.
   Trạng thái dùng chung đi qua K.setExtras (MQTT giữ lại), âm thanh to nhỏ theo khoảng cách như tiếng người.
   Phim lấy từ game/links.json (room "lounge"); thêm đài: sửa STATIONS hoặc bấm "＋ Thêm đài" ngay trong radio.
   ===================================================================== */
(() => {
  'use strict';
  const K = window.__loungeK; if (!K || !K.MAP) return;
  const MAP = K.MAP;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const load = (k, d) => { try { const v = localStorage.getItem('lounge-' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem('lounge-' + k, JSON.stringify(v)); } catch (e) {} };
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ex = k => K.extras[k] || null;
  const put = (k, v) => K.setExtras({ [k]: v });
  const zoneId = () => K.self ? (MAP.ZONES[K.self.zs] || {}).id : '';

  /* ======================= DỮ LIỆU ======================= */
  // đài chọn lọc (luồng mp3/aac/hls trực tiếp hoặc YouTube live) — giữ toàn bộ đài của Music Vans cũ
  const STATIONS = [
    { n: 'Lofi Girl · beats to relax', y: 'jfKfPfyJRdk', c: 'YouTube live · lofi' },
    { n: 'Lofi Girl · synthwave', y: '4xDzrJKXOOY', c: 'YouTube live · synthwave' },
    { n: 'Nightwave Plaza', u: 'https://radio.plaza.one/mp3', c: 'vaporwave · future funk' },
    { n: 'Nightride FM', u: 'https://stream.nightride.fm/nightride.mp3', c: 'synthwave 24/7' },
    { n: 'Chillsynth FM', u: 'https://stream.nightride.fm/chillsynth.mp3', c: 'chill synth' },
    { n: 'Datawave FM', u: 'https://stream.nightride.fm/datawave.mp3', c: 'ambient synth' },
    { n: 'Rekt Network', u: 'https://stream.nightride.fm/rekt.mp3', c: 'cyberpunk · darksynth' },
    { n: 'SomaFM · Groove Salad', u: 'https://ice2.somafm.com/groovesalad-128-mp3', c: 'ambient · downtempo' },
    { n: 'SomaFM · Drone Zone', u: 'https://ice2.somafm.com/dronezone-128-mp3', c: 'ambient không lời' },
    { n: 'SomaFM · Lush', u: 'https://ice2.somafm.com/lush-128-mp3', c: 'giọng nữ · electronica' },
    { n: 'SomaFM · Secret Agent', u: 'https://ice2.somafm.com/secretagent-128-mp3', c: 'lounge · spy jazz' },
    { n: 'SomaFM · Deep Space One', u: 'https://ice2.somafm.com/deepspaceone-128-mp3', c: 'space ambient' },
    { n: 'SomaFM · Fluid', u: 'https://ice2.somafm.com/fluid-128-mp3', c: 'instrumental hiphop' },
    { n: 'SomaFM · Vaporwaves', u: 'https://ice2.somafm.com/vaporwaves-128-mp3', c: 'vaporwave' },
    { n: 'SomaFM · Bossa Beyond', u: 'https://ice2.somafm.com/bossa-128-mp3', c: 'bossa nova' },
    { n: 'SomaFM · Underground 80s', u: 'https://ice2.somafm.com/u80s-128-mp3', c: 'new wave · synthpop' },
    { n: 'SomaFM · Indie Pop Rocks', u: 'https://ice2.somafm.com/indiepop-128-mp3', c: 'indie pop' },
    { n: 'SomaFM · DEF CON', u: 'https://ice2.somafm.com/defcon-128-mp3', c: 'electronic' },
    { n: 'FIP', u: 'https://icecast.radiofrance.fr/fip-hifi.aac', c: 'eclectic · Pháp' },
    { n: 'Radio Paradise', u: 'https://stream.radioparadise.com/aac-128', c: 'eclectic · không quảng cáo · Mỹ' },
    { n: 'KEXP 90.3 Seattle', u: 'https://kexp.streamguys1.com/kexp160.aac', c: 'indie · alternative · Mỹ' },
    { n: 'NTS 1', u: 'https://stream-relay-geo.ntslive.net/stream', c: 'underground · London' },
    { n: 'NTS 2', u: 'https://stream-relay-geo.ntslive.net/stream2', c: 'underground · London' }
  ];
  // đĩa của máy hát: jazz bar / pub phát trực tiếp (mỗi lần bấm bốc ngẫu nhiên một đĩa)
  const JAZZ = [
    { n: 'TSF Jazz · Paris', u: 'https://tsfjazz.ice.infomaniak.ch/tsfjazz-high.mp3' },
    { n: 'Jazz Radio · Lyon', u: 'https://jazzradio.ice.infomaniak.ch/jazzradio-high.mp3' },
    { n: 'Jazz Radio · Jazz & Classique', u: 'https://jazz-wr17.ice.infomaniak.ch/jazz-wr17-128.mp3' },
    { n: 'Radio Swiss Jazz', u: 'https://stream.srg-ssr.ch/m/rsj/mp3_128' },
    { n: 'FIP Jazz · Paris', u: 'https://icecast.radiofrance.fr/fipjazz-hifi.aac' },
    { n: '181.FM · Fusion Jazz', u: 'https://listen.181fm.com/181-fusionjazz_128k.mp3' },
    { n: 'SmoothJazz.com', u: 'https://smoothjazz.cdnstream1.com/2585_128.mp3' },
    { n: 'Smooth Jazz Lounge', u: 'https://radio4.vip-radios.fm:18060/stream-128kmp3-SmoothJazzLounge' },
    { n: 'Costa Del Mar · Smooth Jazz', u: 'https://radio4.cdm-radio.com:18024/stream-mp3-Smooth' },
    { n: 'Instrumental Jazz', u: 'https://jfm1.hostingradio.ru:14536/ijstream.mp3' },
    { n: 'Classic Vinyl HD', u: 'https://icecast.walmradio.com:8443/classic' }
  ];
  const COUNTRIES = [['VN', '🇻🇳 Việt Nam'], ['CN', '🇨🇳 中国'], ['TW', '🇹🇼 台灣'], ['HK', '🇭🇰 香港'], ['JP', '🇯🇵 日本'], ['KR', '🇰🇷 한국'], ['US', '🇺🇸 USA'], ['GB', '🇬🇧 UK'], ['AU', '🇦🇺 Australia'], ['CA', '🇨🇦 Canada'], ['IE', '🇮🇪 Ireland'], ['NZ', '🇳🇿 New Zealand'], ['RU', '🇷🇺 Россия'], ['IT', '🇮🇹 Italia'], ['FR', '🇫🇷 France'], ['DE', '🇩🇪 Deutschland'], ['MY', '🇲🇾 Malaysia']];
  // trang nghe radio/nhạc không nhúng phát được → kệ đĩa (bấm là mở trang)
  const SHELF_EXTRA = [
    ['BBC Sounds', 'Toàn bộ đài BBC (Anh): Radio 1–6, World Service', 'https://www.bbc.co.uk/sounds'],
    ['NHK らじる★らじる', 'Radio NHK Nhật Bản: R1, R2, FM', 'https://www.nhk.or.jp/radio/'],
    ['radiko', 'Nghe radio thương mại Nhật Bản', 'https://radiko.jp/'],
    ['KBS 콩', 'Radio KBS Hàn Quốc: Cool FM, Classic FM…', 'https://kong.kbs.co.kr/'],
    ['云听 · 中国广播', 'Đài phát thanh quốc gia Trung Quốc', 'https://www.radio.cn/'],
    ['蜻蜓FM', 'Hàng nghìn đài FM Trung Quốc', 'https://www.qingting.fm/'],
    ['VOV Live', 'Đài Tiếng nói Việt Nam: VOV1–VOV6, VOV Giao thông', 'https://vovlive.vn/'],
    ['Radio France', 'France Inter, France Culture, FIP, Mouv…', 'https://www.radiofrance.fr/'],
    ['ARD Audiothek', 'Radio & podcast công cộng Đức', 'https://www.ardaudiothek.de/'],
    ['RaiPlay Sound', 'Radio Rai 1, 2, 3 của Ý', 'https://www.raiplaysound.it/'],
    ['101.ru', 'Hàng trăm kênh radio online của Nga', 'https://101.ru/'],
    ['ABC listen', 'Radio công cộng Úc', 'https://www.abc.net.au/listen'],
    ['CBC Listen', 'Radio công cộng Canada', 'https://www.cbc.ca/listen'],
    ['TuneIn', 'Kho radio toàn cầu', 'https://tunein.com/'],
    ['NTS Radio', 'Lịch phát, kho mix của NTS (London)', 'https://www.nts.live/']
  ].map(([name, desc, url]) => ({ name, desc, url, kind: 'radio', from: 'Radio thế giới' }));
  const STREAM_HOSTS = ['plaza.one', 'nightride.fm', 'rekt.network', 'somafm.com'];   // đã có sẵn trong Đài chọn lọc
  const NOT_MUSIC = ['teachablemachine.withgoogle.com', 'fauux.neocities.org'];
  const MUSIC_WORDS = ['radio', ' fm', 'nhạc', 'music', 'lofi', 'âm thanh', 'sound', 'tiếng mưa', 'beat', 'opera', 'piano', 'playlist', 'giai điệu', 'mix'];
  const CLOCKS = [['Hà Nội', 'Asia/Ho_Chi_Minh'], ['Bắc Kinh', 'Asia/Shanghai'], ['Seoul', 'Asia/Seoul'], ['Tokyo', 'Asia/Tokyo'], ['Moskva', 'Europe/Moscow'], ['Rome', 'Europe/Rome'], ['Paris', 'Europe/Paris'], ['Berlin', 'Europe/Berlin'], ['London', 'Europe/London'], ['New York', 'America/New_York'], ['Sydney', 'Australia/Sydney']];

  /* ----- link trong game/links.json ----- */
  const ytId = u => { const m = String(u).match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([\w-]{11})/); return m ? m[1] : ''; };
  let FILMS = [], SHELF = [], linksP = null;
  function loadLinks(){
    if (linksP) return linksP;
    linksP = (async () => {
      let d = { links: [], rooms: {} };
      try { d = await (await fetch('../game/links.json', { cache: 'no-cache' })).json(); } catch (e) {}
      const seen = new Set(), titles = load('film-titles', {});
      (d.links || []).forEach(L => {
        if (!L || !L.url) return;
        const id = ytId(L.url), h = host(L.url);
        if (L.room === 'lounge'){
          if (id){ FILMS.push({ id, name: L.name || titles[id] || '', desc: L.desc || '' }); return; }
          if (STREAM_HOSTS.some(k => h.endsWith(k))) return;
          const txt = norm(L.name + ' ' + (L.desc || ''));
          seen.add(L.url); SHELF.push({ name: L.name || h, desc: L.desc || '', url: L.url, kind: /\btv\b|phim|truyen hinh/.test(txt) ? 'tv' : /radio|\bfm\b|dai /.test(txt) ? 'radio' : 'music', from: 'Kệ đĩa' });
          return;
        }
        const txt = ' ' + (L.name + ' ' + (L.desc || '')).toLowerCase();
        if (!id && MUSIC_WORDS.some(w => txt.includes(w)) && !NOT_MUSIC.some(n => h.endsWith(n)) && !seen.has(L.url)){ seen.add(L.url); SHELF.push({ name: L.name || h, desc: L.desc || '', url: L.url, kind: /radio|\bfm\b/.test(txt) ? 'radio' : 'music', from: (d.rooms || {})[L.room] || L.room }); }
      });
      SHELF_EXTRA.forEach(x => { if (!seen.has(x.url)){ seen.add(x.url); SHELF.push(x); } });
      // phim chưa có tên: hỏi tên video (lưu lại trên máy)
      const miss = FILMS.filter(f => !f.name);
      if (miss.length){
        await Promise.race([Promise.all(miss.map(f => ytTitle(f.id).then(t => { if (t){ f.name = t; titles[f.id] = t; } }))), new Promise(r => setTimeout(r, 3500))]);
        save('film-titles', titles);
      }
      FILMS.forEach((f, k) => { if (!f.name) f.name = 'Video ' + (k + 1); });
    })();
    return linksP;
  }
  const ytTitle = id => fetch('https://noembed.com/embed?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id)).then(r => r.json()).then(j => j && j.title ? String(j.title).slice(0, 120) : '').catch(() => '');
  function parseT(v){ if (!v) return 0; if (/^\d+$/.test(v)) return +v; const m = String(v).match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; }
  function parseYT(s){
    s = String(s || '').trim(); if (!s) return null;
    if (/^[\w-]{11}$/.test(s)) return { id: s, t: 0 };
    try {
      const u = new URL(/^https?:/i.test(s) ? s : 'https://' + s), h = u.hostname.replace(/^(www|m|music)\./, '');
      let id = null;
      if (h === 'youtu.be') id = u.pathname.slice(1, 12);
      else if (/youtube(-nocookie)?\.com$/.test(h)){ id = u.searchParams.get('v'); const m = u.pathname.match(/\/(embed|shorts|live|v)\/([\w-]{11})/); if (m) id = m[2]; }
      else return null;
      const list = u.searchParams.get('list'), t = parseT(u.searchParams.get('t') || u.searchParams.get('start'));
      if ((id && /^[\w-]{11}$/.test(id)) || list) return { id: id && /^[\w-]{11}$/.test(id) ? id : null, list: list || null, t };
    } catch (e) {}
    return null;
  }

  /* ----- Radio Browser (radio-browser.info: kho đài miễn phí, cộng đồng cập nhật) ----- */
  const RB = ['https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info', 'https://fi1.api.radio-browser.info', 'https://nl1.api.radio-browser.info', 'https://all.api.radio-browser.info'];
  async function rb(path){
    for (const s of RB){ try { const c = new AbortController(), to = setTimeout(() => c.abort(), 7000); const r = await fetch(s + path, { signal: c.signal }); clearTimeout(to); if (r.ok) return await r.json(); } catch (e) {} }
    return null;
  }
  const okHttps = x => /^https:\/\//i.test(x.url_resolved || '') && !/\.pls($|\?)|\.m3u($|\?)|\.asx/i.test(x.url_resolved || '');
  const fromRB = x => ({ n: (x.name || '').trim().slice(0, 80) || 'Không tên', u: x.url_resolved, c: [(x.tags || '').split(',').slice(0, 3).join(' · '), x.country || x.countrycode, x.bitrate ? x.bitrate + 'kbps' : ''].filter(Boolean).join(' · '), f: /^https:/.test(x.favicon || '') ? x.favicon : '' });
  function dedupe(l){ const seen = new Set(); return l.filter(s => { const k = norm(s.n); if (seen.has(k) || seen.has(s.u)) return false; seen.add(k); seen.add(s.u); return true; }); }
  async function rbCached(key, path, max){
    const c = load('rb-' + key, null);
    if (c && Date.now() - c.t < 12 * 3600e3 && c.l.length) return c.l;
    const d = await rb(path);
    if (!d) return c ? c.l : [];
    const l = dedupe(d.filter(okHttps).map(fromRB)).slice(0, max);
    save('rb-' + key, { t: Date.now(), l }); return l;
  }
  const countryList = code => rbCached(code, `/json/stations/search?countrycode=${code}&hidebroken=true&order=votes&reverse=true&limit=220`, 120);
  const jazzList = () => rbCached('jazz', '/json/stations/search?tag=jazz&hidebroken=true&order=votes&reverse=true&limit=150', 80);
  async function searchRB(q){
    const e = encodeURIComponent(q.trim());
    const [a, b] = await Promise.all([rb(`/json/stations/search?name=${e}&hidebroken=true&order=votes&reverse=true&limit=60`), rb(`/json/stations/search?tag=${e}&hidebroken=true&order=votes&reverse=true&limit=60`)]);
    return dedupe([...(a || []), ...(b || [])].filter(okHttps).map(fromRB));
  }

  /* ======================= GIAO DIỆN ======================= */
  if (!document.querySelector('link[href^="media.css"]')){ const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'media.css'; document.head.appendChild(l); }
  document.body.insertAdjacentHTML('beforeend', `
  <div class="cin" id="lmCin" role="dialog" aria-modal="true" aria-labelledby="lmCinT" tabindex="-1">
    <div class="cin-top"><h2 id="lmCinT">MÀN CHIẾU</h2><span class="who" id="lmCinWho"></span><button class="cin-x" id="lmCinX" type="button" aria-label="Đóng màn chiếu">✕</button></div>
    <div class="cin-stage" id="lmStage"><div class="cin-screen" id="lmScreen"><div id="lmCinYT"></div>
      <div class="cin-empty" id="lmCinEmpty"><b>MÀN CHIẾU</b><span>Chọn một phim ngay bên dưới hoặc dán link YouTube rồi bấm “Chiếu”. Ai trong nhà mở màn chiếu của phòng này đều xem cùng một cảnh.</span></div>
      <div class="cin-err" id="lmCinErr" hidden></div></div></div>
    <form class="cin-bar" id="lmCinForm" autocomplete="off"><input id="lmCinUrl" type="text" inputmode="url" placeholder="Dán link YouTube: video, live, shorts hoặc playlist…" aria-label="Link YouTube" enterkeyhint="go"><button class="mbtn gold" type="submit">▶ Chiếu</button><button class="mbtn" type="button" id="lmLibBtn" aria-expanded="true">🎬 Danh sách phim</button><button class="mbtn red" type="button" id="lmCinOff">⏻ Tắt máy chiếu</button></form>
    <div class="cin-lib" id="lmLib"><div class="tabs" id="lmCinTabs" role="tablist"></div><div class="films" id="lmFilms"></div></div>
  </div>
  <div class="rad" id="lmRad" role="dialog" aria-labelledby="lmRadT" tabindex="-1">
    <div class="rad-h"><h2 id="lmRadT">RADIO</h2><button class="cin-x" id="lmRadX" type="button" aria-label="Đóng radio">✕</button></div>
    <div class="clocks" id="lmClocks" hidden></div>
    <div class="rad-now off" id="lmNow" role="status"><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span><span class="tx" id="lmNowT">Chưa bật đài</span></div>
    <div class="rad-ctl"><span aria-hidden="true">🔈</span><input type="range" id="lmVol" min="0" max="100" aria-label="Âm lượng radio trên máy bạn"><button class="mbtn red" type="button" id="lmOff">⏻ Tắt đài</button></div>
    <div class="tabs" id="lmTabs" role="tablist"></div>
    <div class="rad-search" id="lmSearch" hidden><form id="lmSForm" autocomplete="off"><input type="search" id="lmQ" placeholder="Tên đài hoặc thể loại: jazz, kpop, news…" aria-label="Tìm đài"><button class="mbtn gold" type="submit">Tìm</button></form></div>
    <div class="rad-add" id="lmAdd" hidden><input type="text" id="lmAName" placeholder="Tên đài (không bắt buộc)" aria-label="Tên đài"><input type="text" inputmode="url" id="lmAUrl" placeholder="Link luồng phát https (mp3, aac, m3u8) hoặc YouTube live" aria-label="Link đài"><button class="mbtn gold" type="button" id="lmABtn">＋ Thêm & phát</button><p>Đài tự thêm được lưu trên máy này và hiện đầu mục “Đài chọn lọc”. Trang nghe nhạc thường (không phải link luồng phát) sẽ được cất lên Kệ đĩa.</p></div>
    <div class="rad-list" id="lmList"></div>
  </div>`);
  // phím bấm trong bảng không làm nhân vật đi lại; Esc để đóng
  ['lmCin', 'lmRad'].forEach(id => $('#' + id).addEventListener('keydown', e => { if (e.key === 'Escape'){ e.preventDefault(); id === 'lmCin' ? closeCinema() : closeRadio(); } e.stopPropagation(); }));

  /* ======================= ÂM THANH DÙNG CHUNG (radio + máy hát) ======================= */
  const KEYS = ['rad_study', 'rad_living', 'rad_trip', 'jazz'];
  const SRC = {};
  let vol = load('radio-vol', 80), hlsP = null, needTapNote = 0;
  const isHls = u => /\.m3u8($|\?)/i.test(u || '');
  const loadHls = () => hlsP || (hlsP = new Promise((res, rej) => { if (window.Hls) return res(); const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js'; sc.onload = res; sc.onerror = () => { hlsP = null; rej(); }; document.head.appendChild(sc); }));
  function srcFor(key){
    let s = SRC[key]; if (s) return s;
    const el = document.createElement('audio'); el.preload = 'none'; el.setAttribute('playsinline', ''); el.hidden = true; document.body.appendChild(el);
    s = SRC[key] = { key, el, url: '', hls: null, on: false, ok: false, startT: 0, quiet: 0, v: 0, bad: new Set(), alt: 0 };
    el.addEventListener('playing', () => { s.ok = true; });
    el.addEventListener('error', () => { if (s.on && el.getAttribute('src')) fail(s); });
    el.addEventListener('ended', () => { if (s.on){ const u = s.url; stop(s); start(s, u); } });
    return s;
  }
  function start(s, url){
    stop(s); s.url = url; s.on = true; s.ok = false; s.startT = Date.now(); s.el.volume = 0; s.v = 0;
    if (isHls(url) && !s.el.canPlayType('application/vnd.apple.mpegurl')){
      loadHls().then(() => { if (s.url !== url || !s.on) return; s.hls = new window.Hls(); s.hls.loadSource(url); s.hls.attachMedia(s.el); s.hls.on(window.Hls.Events.ERROR, (e, d) => { if (d && d.fatal) fail(s); }); s.el.play().catch(playErr); }).catch(() => fail(s));
    } else { s.el.src = url; s.el.play().catch(playErr); }
  }
  function playErr(e){ if (e && e.name === 'NotAllowedError' && Date.now() - needTapNote > 20000){ needTapNote = Date.now(); K.toast('🔊 Chạm vào màn hình một lần để nghe nhạc trong phòng'); } }
  function stop(s){ if (s.hls){ try { s.hls.destroy(); } catch (e) {} s.hls = null; } s.el.pause(); if (s.el.getAttribute('src')){ s.el.removeAttribute('src'); try { s.el.load(); } catch (e) {} } s.on = false; s.ok = false; s.url = ''; }
  function fail(s){
    const u = s.url; if (!u) return; s.bad.add(u); stop(s);
    if (s.key === 'jazz'){
      const st = ex('jazz'); if (!st) return;
      if (st.by === K.me && Date.now() - (st.at || 0) < 60000){
        s.skips = Date.now() - (s.skipT || 0) < 90000 ? (s.skips || 0) + 1 : 1; s.skipT = Date.now();
        if (s.skips > 3){ s.giveUp = true; s.skips = 0; K.toast('💿 Máy hát chưa bắt được đĩa nào — kiểm tra mạng rồi bấm máy hát lần nữa nhé', true); return; }
        const n = pickJazz(st.u, s.bad); if (n){ put('jazz', Object.assign({}, n, { by: K.me, at: Date.now() })); if (s.skips === 1) K.toast('💿 Đĩa “' + st.n + '” bị xước — đổi sang đĩa khác'); } return; }
      s.alt++; return;   // máy người khác: tự thử đĩa kế tiếp trên máy mình
    }
    const st = ex(s.key); if (st && st.u === u) K.toast('📻 “' + st.n + '” đang tắt sóng trên máy bạn — chọn đài khác nhé', true);
    if (radio.open) renderList();
  }
  // đĩa jazz đang phát trên máy này (nếu đĩa chung bị lỗi riêng ở máy mình thì thử đĩa khác)
  function jazzUrl(st, s){ if (!s.bad.has(st.u)) return st.u; const pool = JAZZ.concat(jazzPool).filter(j => !s.bad.has(j.u)); return pool.length ? pool[(s.alt + JAZZ.findIndex(j => j.u === st.u) + 1 + pool.length) % pool.length].u : ''; }
  // YouTube live trong radio: một trình phát ẩn dùng chung
  let rYT = null, rYTReady = false, rYTid = '';
  function ensureRYT(){
    if (rYT || !window.YT || !window.YT.Player) return;
    const d = document.createElement('div'); d.id = 'lmRadioYT'; Object.assign(d.style, { position: 'fixed', width: '2px', height: '2px', left: '-20px', bottom: '0', opacity: '0', pointerEvents: 'none' }); document.body.appendChild(d);
    rYT = new window.YT.Player('lmRadioYT', { width: 2, height: 2, playerVars: { autoplay: 1, playsinline: 1, controls: 0 }, events: { onReady: () => { rYTReady = true; }, onError: () => { const k = KEYS.find(k => (ex(k) || {}).y === rYTid); if (k) K.toast('📺 Kênh YouTube “' + ex(k).n + '” không phát được lúc này', true); } } });
  }

  let loudAt = 0;
  function audioTick(){
    const now = Date.now(), inside = K.inside && K.self;
    let loud = 0, ytBest = null, ytV = 0;
    for (const key of KEYS){
      const st = ex(key), spot = key === 'jazz' ? MAP.JAZZ_AT : MAP.SPOTS && MAP.SPOTS[key];
      const v = st && inside && spot ? clamp(K.hear(spot.x, spot.y), 0, 1) : 0;
      if (st && st.y && !st.u){ if (v > ytV){ ytV = v; ytBest = st; } if (SRC[key] && SRC[key].on) stop(SRC[key]); continue; }
      if (!st && !SRC[key]) continue;
      const s = srcFor(key);
      if (key === 'jazz' && st && s.lastJ !== st.u){ s.lastJ = st.u; s.alt = 0; s.bad.delete(st.u); s.giveUp = false; }
      const url = st && st.u ? (key === 'jazz' ? (s.giveUp ? '' : jazzUrl(st, s)) : (s.bad.has(st.u) ? '' : st.u)) : '';
      let target = 0;
      if (url && v > .01){
        if (s.url !== url || !s.on) start(s, url);
        s.quiet = 0; target = v * (vol / 100) * (cin.open ? .12 : 1) * (key === 'jazz' ? .95 : .85);
        loud = Math.max(loud, v);
      } else if (s.on){ if (!s.quiet) s.quiet = now; if (!url || now - s.quiet > 5000) stop(s); }
      s.v += (target - s.v) * .3; if (s.on) s.el.volume = clamp(s.v, 0, 1);
      if (s.on && !s.ok && now - s.startT > 16000) fail(s);
      if (s.on && s.ok && s.el.paused && target > .01) s.el.play().catch(() => {});
    }
    // YouTube live của radio
    if (ytBest && ytV > .01){ ensureRYT(); if (rYTReady){ if (rYTid !== ytBest.y){ rYTid = ytBest.y; rYT.loadVideoById(ytBest.y); } rYT.setVolume(Math.round(ytV * vol * (cin.open ? .12 : 1))); loud = Math.max(loud, ytV); } }
    else if (rYTReady && rYTid){ rYTid = ''; rYT.stopVideo(); }
    // nhạc nền lounge.fm nhỏ lại khi đang nghe radio / jazz, tắt hẳn khi đang xem màn chiếu
    if (loud > .05) loudAt = now;
    K.duck(cin.open ? 0 : loud > .05 ? clamp(1 - loud * .85, .1, 1) : (now - loudAt < 1500 ? .3 : 1));
  }
  // trình duyệt chặn tự phát: chạm một lần là phát lại
  document.addEventListener('pointerdown', () => { Object.values(SRC).forEach(s => { if (s.on && s.el.paused) s.el.play().catch(() => {}); }); }, true);

  /* ======================= MÁY HÁT (Phòng nhạc) ======================= */
  let jazzPool = [], jazzPoolP = null, ttTimer = null;
  function pickJazz(curU, bad){
    const pool = JAZZ.concat(Math.random() < .35 ? jazzPool : []).filter(j => j.u !== curU && !(bad && bad.has(j.u)));
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
  }
  function turntable(){
    if (!jazzPoolP) jazzPoolP = jazzList().then(l => { jazzPool = l.map(x => ({ n: x.n, u: x.u })); }).catch(() => {});
    if (ttTimer){ clearTimeout(ttTimer); ttTimer = null; if (ex('jazz')){ put('jazz', null); K.toast('⏹ Đã tắt máy hát — các nhạc cụ chơi được rồi'); } return; }
    ttTimer = setTimeout(() => {
      ttTimer = null;
      const cur = ex('jazz'), n = pickJazz(cur && cur.u);
      if (!n) return;
      put('jazz', { n: n.n, u: n.u, by: K.me, at: Date.now() });
      K.toast(cur ? '💿 Đổi đĩa: ' + n.n : '🎷 Máy hát đang phát: ' + n.n + ' · bấm đúp để tắt');
    }, 340);
  }

  /* ======================= RADIO ======================= */
  const radio = { open: false, room: '', name: '', mode: '', tab: '', list: [], fav: load('radio-fav', []), custom: load('radio-custom', []), shelfOwn: load('radio-shelf', []), res: [] };
  const rKey = () => 'rad_' + radio.room;
  const ROOMZONE = { study: 'study', living: 'living', trip: 'trip' };
  function openRadio(room, rname, mode){
    if (cin.open) closeCinema();
    radio.open = true; radio.room = room; radio.name = rname; radio.mode = mode || '';
    $('#lmRadT').textContent = '📻 ' + (mode === 'world' ? 'Radio thế giới' : 'Radio · ' + rname);
    $('#lmClocks').hidden = mode !== 'world'; clocks();
    $('#lmVol').value = vol;
    const last = load('radio-tab-' + room, mode === 'world' ? 'VN' : 'pick');
    tabs(); radioTab(last);
    $('#lmRad').classList.add('open'); nowLine();
    loadLinks();
    setTimeout(() => $('#lmRad').focus({ preventScroll: true }), 30);
  }
  function closeRadio(){ radio.open = false; $('#lmRad').classList.remove('open'); const c = $('#room'); if (c) c.focus({ preventScroll: true }); }
  function tabs(){
    const C = COUNTRIES.map(([k, l]) => [k, l]);
    const T = radio.mode === 'world' ? [...C, ['fav', '★ Yêu thích'], ['pick', '🎧 Đài chọn lọc'], ['jazz', '🎷 Jazz'], ['search', '🌍 Tìm'], ['shelf', '📀 Kệ đĩa'], ['add', '＋ Thêm đài']]
      : [['fav', '★ Yêu thích'], ['pick', '🎧 Đài chọn lọc'], ['jazz', '🎷 Jazz'], ...C, ['search', '🌍 Tìm'], ['shelf', '📀 Kệ đĩa'], ['add', '＋ Thêm đài']];
    $('#lmTabs').innerHTML = T.map(([k, l]) => `<button type="button" role="tab" data-t="${k}">${l}</button>`).join('');
  }
  $('#lmTabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) radioTab(b.dataset.t); });
  async function radioTab(t){
    if (!$(`#lmTabs button[data-t="${t}"]`)) t = 'pick';
    radio.tab = t; save('radio-tab-' + radio.room, t);
    document.querySelectorAll('#lmTabs button').forEach(b => { const on = b.dataset.t === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); if (on) b.scrollIntoView({ block: 'nearest', inline: 'center' }); });
    $('#lmSearch').hidden = t !== 'search'; $('#lmAdd').hidden = t !== 'add'; $('#lmList').hidden = t === 'add';
    if (t === 'add') return;
    if (t === 'fav'){ radio.list = radio.fav.slice(); return renderList('Chưa có đài yêu thích. Bấm ♡ cạnh một đài để lưu vào đây.'); }
    if (t === 'pick'){ radio.list = [...radio.custom, ...STATIONS]; return renderList(); }
    if (t === 'shelf'){ await loadLinks(); if (radio.tab !== 'shelf') return; radio.list = []; return renderShelf(); }
    if (t === 'search'){ radio.list = radio.res; renderList(radio.res.length ? '' : 'Gõ tên đài hoặc thể loại rồi bấm Tìm — tìm trong hơn 50.000 đài trên Radio Browser.'); setTimeout(() => $('#lmQ').focus(), 50); return; }
    $('#lmList').innerHTML = '<div class="empty">📡 Đang dò sóng…</div>';
    const l = t === 'jazz' ? [...JAZZ.map(j => ({ n: j.n, u: j.u, c: 'jazz · máy hát' })), ...(await jazzList())] : await countryList(t);
    if (radio.tab !== t) return;
    radio.list = t === 'jazz' ? dedupe(l) : l; renderList(l.length ? '' : 'Không bắt được sóng lúc này — thử lại sau ít phút.');
  }
  const same = (a, b) => !!a && !!b && (a.u || '') === (b.u || '') && (a.y || '') === (b.y || '');
  const isFav = s => radio.fav.some(f => same(f, s));
  function renderList(emptyMsg){
    const L = radio.list, cur = ex(rKey()), s = SRC[rKey()];
    $('#lmList').innerHTML = L.length ? L.map((x, i) => `<button type="button" class="st${same(cur, x) ? ' on' : ''}${s && x.u && s.bad.has(x.u) ? ' bad' : ''}" data-i="${i}">${x.f ? `<img src="${esc(x.f)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='<span class=ph>📻</span>'">` : `<span class="ph">${x.y ? '▶' : '📻'}</span>`}<span class="tx"><b>${esc(x.n)}</b><small>${esc(x.c || '')}</small></span><span class="fav" data-f title="Yêu thích" aria-label="Yêu thích">${isFav(x) ? '♥' : '♡'}</span>${x.own ? '<span class="fav" data-del title="Xoá đài" aria-label="Xoá đài">✕</span>' : ''}</button>`).join('')
      : `<div class="empty">${esc(emptyMsg || 'Trống')}</div>`;
  }
  function renderShelf(){
    const all = [...radio.shelfOwn.map(x => Object.assign({}, x, { from: 'Bạn tự thêm' })), ...SHELF];
    const groups = {}; all.forEach((x, i) => { (groups[x.from] = groups[x.from] || []).push([x, i]); });
    radio.shelf = all;
    $('#lmList').innerHTML = all.length ? `<div class="empty" style="padding:6px 10px 2px;text-align:left">Những trang này không phát nhúng được — bấm để mở trong thẻ mới.</div>` + Object.keys(groups).map(g => `<div class="grp">${esc(g)}</div>` + groups[g].map(([x, i]) => `<button type="button" class="st disc" data-s="${i}"><span class="ph${x.kind === 'radio' ? '' : ' tape'}"></span><span class="tx"><b>${esc(x.name)}</b><small>${esc(x.desc || host(x.url))}</small></span><span class="fav" aria-hidden="true">↗</span></button>`).join('')).join('') : '<div class="empty">Kệ trống</div>';
  }
  $('#lmList').addEventListener('click', e => {
    const sh = e.target.closest('[data-s]'); if (sh){ const x = radio.shelf[+sh.dataset.s]; if (x) window.open(x.url, '_blank', 'noopener'); return; }
    const b = e.target.closest('.st'); if (!b) return; const x = radio.list[+b.dataset.i]; if (!x) return;
    if (e.target.closest('[data-f]')){ if (isFav(x)) radio.fav = radio.fav.filter(f => !same(f, x)); else radio.fav.push({ n: x.n, u: x.u, y: x.y, c: x.c, f: x.f }); save('radio-fav', radio.fav); if (radio.tab === 'fav') radio.list = radio.fav.slice(); renderList(); return; }
    if (e.target.closest('[data-del]')){ radio.custom = radio.custom.filter(c => !same(c, x)); save('radio-custom', radio.custom); radioTab('pick'); return; }
    tune(x);
  });
  function tune(x){
    const s = SRC[rKey()]; if (s && x.u) s.bad.delete(x.u);
    put(rKey(), { n: x.n, u: x.u || '', y: x.y || '', c: x.c || '', by: K.me, at: Date.now() });
    K.toast('📻 ' + radio.name + ': ' + x.n + ' — cả phòng cùng nghe');
    renderList(); nowLine();
  }
  $('#lmOff').addEventListener('click', () => { if (ex(rKey())){ put(rKey(), null); K.toast('📻 Đã tắt radio ' + radio.name); } nowLine(); renderList(); });
  $('#lmRadX').addEventListener('click', closeRadio);
  $('#lmVol').addEventListener('input', e => { vol = +e.target.value; save('radio-vol', vol); });
  $('#lmSForm').addEventListener('submit', async e => { e.preventDefault(); const q = $('#lmQ').value.trim(); if (!q) return; $('#lmList').innerHTML = '<div class="empty">📡 Đang tìm…</div>'; radio.res = await searchRB(q); if (radio.tab !== 'search') return; radio.list = radio.res; renderList('Không thấy đài nào khớp “' + q + '”.'); });
  $('#lmABtn').addEventListener('click', () => {
    const url = $('#lmAUrl').value.trim(), name = $('#lmAName').value.trim(); if (!url) return;
    const y = parseYT(url);
    if (y && y.id){ const st = { n: name || 'YouTube live', y: y.id, c: 'tự thêm', own: true }; radio.custom.unshift(st); save('radio-custom', radio.custom); $('#lmAUrl').value = $('#lmAName').value = ''; radioTab('pick'); tune(st); return; }
    if (!/^https:\/\//i.test(url)){ K.toast('Link cần bắt đầu bằng https://', true); return; }
    if (/\.(mp3|aac|m3u8|ogg|opus)($|\?)|\/stream|icecast|shoutcast|:\d{4}\//i.test(url)){ const st = { n: name || host(url), u: url, c: 'tự thêm', own: true }; radio.custom.unshift(st); save('radio-custom', radio.custom); $('#lmAUrl').value = $('#lmAName').value = ''; radioTab('pick'); tune(st); return; }
    radio.shelfOwn.unshift({ name: name || host(url), desc: host(url), url, kind: 'music' }); save('radio-shelf', radio.shelfOwn); $('#lmAUrl').value = $('#lmAName').value = ''; K.toast('📀 Trang này không phải luồng phát — đã cất lên Kệ đĩa'); radioTab('shelf');
  });
  function nowLine(){
    if (!radio.open) return;
    const st = ex(rKey()), s = SRC[rKey()], playing = !!st && (st.y ? rYTid === st.y : !!(s && s.on && s.ok));
    $('#lmNow').classList.toggle('off', !playing);
    $('#lmNowT').innerHTML = st ? `${playing ? '▶ Đang phát' : '📡 Đang dò sóng'}: <b>${esc(st.n)}</b>${st.c ? ' · ' + esc(st.c) : ''}` : 'Chưa bật đài — chọn một đài bên dưới, cả phòng sẽ cùng nghe';
  }
  const TZF = CLOCKS.map(([, tz]) => { try { return new Intl.DateTimeFormat('vi-VN', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); } catch (e) { return null; } });
  function clocks(){ if (radio.mode !== 'world') return; const n = new Date(); $('#lmClocks').innerHTML = CLOCKS.map(([c], i) => `<span>${esc(c)} <b>${TZF[i] ? TZF[i].format(n) : ''}</b></span>`).join(''); }

  /* ======================= MÀN CHIẾU ======================= */
  const cin = { open: false, room: '', name: '', player: null, ready: false, loaded: '', loading: false, apply: 0, pzT: 0, tab: 'films', recent: load('cin-recent', []), lib: true };
  const cKey = () => 'cin_' + cin.room;
  function ytReady(){ return new Promise(res => { const t0 = Date.now(); (function w(){ if (window.YT && window.YT.Player) return res(true); if (Date.now() - t0 > 12000) return res(false); setTimeout(w, 150); })(); }); }
  async function makePlayer(){
    if (cin.player) return true;
    if (!(await ytReady())) return false;
    await new Promise(res => {
      cin.player = new window.YT.Player('lmCinYT', { width: '100%', height: '100%', playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, iv_load_policy: 3, fs: 1, origin: location.origin },
        events: { onReady: () => { cin.ready = true; res(); }, onStateChange: onCinState, onError: onCinErr } });
    });
    return true;
  }
  async function openCinema(room, rname){
    if (radio.open) closeRadio();
    cin.open = true; cin.room = room; cin.name = rname; cin.loaded = '';
    $('#lmCinT').textContent = '📽 Màn chiếu · ' + rname;
    $('#lmCinErr').hidden = true;
    const playing = !!(ex(cKey()) && (ex(cKey()).v || ex(cKey()).l));
    cin.lib = !(playing && innerHeight < 560); libUI();
    $('#lmCin').classList.add('open'); fit(); who();
    setTimeout(() => $('#lmCin').focus({ preventScroll: true }), 30);
    cinTabs(); renderFilms();
    loadLinks().then(() => { if (cin.open) renderFilms(); });
    if (!(await makePlayer())){ cinErr('Không tải được YouTube — kiểm tra mạng rồi mở lại màn chiếu.'); return; }
    cinSync(true);
  }
  function closeCinema(){
    cin.open = false; $('#lmCin').classList.remove('open');
    if (cin.ready){ try { cin.player.stopVideo(); } catch (e) {} } cin.loaded = '';
    const c = $('#room'); if (c) c.focus({ preventScroll: true });
  }
  function fit(){ if (!cin.open) return; const st = $('#lmStage').getBoundingClientRect(), w = Math.max(160, Math.min(st.width - 18, (st.height - 18) * 16 / 9)); const sc = $('#lmScreen'); sc.style.width = w + 'px'; sc.style.height = (w * 9 / 16) + 'px'; }
  addEventListener('resize', fit);
  if (window.ResizeObserver) new ResizeObserver(() => fit()).observe($('#lmStage'));
  function libUI(){ $('#lmLib').hidden = !cin.lib; $('#lmLibBtn').setAttribute('aria-expanded', cin.lib); $('#lmLibBtn').textContent = cin.lib ? '🎬 Ẩn danh sách' : '🎬 Danh sách phim'; requestAnimationFrame(fit); }
  $('#lmLibBtn').addEventListener('click', () => { cin.lib = !cin.lib; libUI(); });
  function cinTabs(){
    const T = [['films', '🎬 Phim có sẵn'], ['recent', '🕘 Vừa dán']];
    $('#lmCinTabs').innerHTML = T.map(([k, l]) => `<button type="button" role="tab" data-t="${k}" class="${k === cin.tab ? 'on' : ''}" aria-selected="${k === cin.tab}">${l}</button>`).join('');
  }
  $('#lmCinTabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; cin.tab = b.dataset.t; cinTabs(); renderFilms(); });
  function renderFilms(){
    const st = ex(cKey()), L = cin.tab === 'recent' ? cin.recent : FILMS;
    $('#lmFilms').innerHTML = L.length ? L.map((f, i) => `<button type="button" class="film${st && st.v === f.id ? ' on' : ''}" data-i="${i}" title="${esc(f.name)}"><img src="https://i.ytimg.com/vi/${esc(f.id)}/mqdefault.jpg" alt="" loading="lazy"><span>${cin.tab === 'recent' ? '<i class="del" data-del title="Xoá khỏi danh sách">✕</i>' : ''}${esc(f.name || 'Đang lấy tên…')}<small>${esc(f.desc || '')}</small></span></button>`).join('')
      : `<div class="empty">${cin.tab === 'recent' ? 'Chưa dán link nào. Dán link YouTube ở ô phía trên rồi bấm “Chiếu”.' : 'Đang tải danh sách phim…'}</div>`;
  }
  $('#lmFilms').addEventListener('click', e => {
    const b = e.target.closest('.film'); if (!b) return; const L = cin.tab === 'recent' ? cin.recent : FILMS, f = L[+b.dataset.i]; if (!f) return;
    if (e.target.closest('[data-del]')){ cin.recent.splice(+b.dataset.i, 1); save('cin-recent', cin.recent); renderFilms(); return; }
    show({ id: f.id, t: 0 }, f.name);
  });
  $('#lmCinForm').addEventListener('submit', e => {
    e.preventDefault(); const raw = $('#lmCinUrl').value, y = parseYT(raw);
    if (!y){ cinErr('Link chưa đúng — hãy dán link YouTube (youtube.com/watch?v=…, youtu.be/…, shorts, live hoặc playlist).'); return; }
    $('#lmCinUrl').value = ''; show(y, '');
  });
  $('#lmCinOff').addEventListener('click', () => { if (ex(cKey())){ put(cKey(), null); K.toast('⏻ Đã tắt máy chiếu ' + cin.name); } cinSync(true); });
  $('#lmCinX').addEventListener('click', closeCinema);
  function show(y, name){
    $('#lmCinErr').hidden = true;
    const st = { v: y.id || '', l: y.list && !y.id ? y.list : '', i: 0, n: name || (y.id ? '' : 'Playlist YouTube'), p: y.t || 0, t: Date.now(), pz: false, by: K.me };
    put(cKey(), st); cinSync(true); renderFilms();
    if (y.id){
      const known = FILMS.find(f => f.id === y.id) || cin.recent.find(f => f.id === y.id);
      const add = n => { cin.recent = [{ id: y.id, name: n || 'YouTube', desc: 'Đã dán' }, ...cin.recent.filter(f => f.id !== y.id)].slice(0, 30); save('cin-recent', cin.recent); if (cin.tab === 'recent') renderFilms(); };
      if (known && known.name){ const cur = ex(cKey()); if (cur && cur.v === y.id && !cur.n) put(cKey(), Object.assign({}, cur, { n: known.name })); if (!FILMS.includes(known)) add(known.name); }
      else ytTitle(y.id).then(t => { add(t); const cur = ex(cKey()); if (t && cur && cur.v === y.id && !cur.n) put(cKey(), Object.assign({}, cur, { n: t })); });
    }
    if (innerHeight < 560){ cin.lib = false; libUI(); }
  }
  // chỉ gửi “tua / dừng / phát” cho mọi người khi chính người này vừa bấm vào màn chiếu (quảng cáo YouTube tự hết thì không kéo cả phòng theo)
  const touched = () => Date.now() - (cin.touchT || 0) < 8000;
  addEventListener('blur', () => { if (!cin.open) return; const f = $('#lmScreen iframe'); setTimeout(() => { if (f && document.activeElement === f){ cin.touchT = Date.now(); setTimeout(() => { if (document.activeElement === f) $('#lmCin').focus({ preventScroll: true }); }, 1500); } }, 0); });
  const pub = patch => { const st = ex(cKey()); if (!st) return; put(cKey(), Object.assign({}, st, patch, { by: K.me })); };
  const expPos = (st, now) => st.pz ? st.p : st.p + (now - st.t) / 1000;
  function onCinState(e){
    if (!cin.open) return;
    const st = ex(cKey()), P = cin.player, now = Date.now(); if (!st) return;
    if (e.data === 1){ $('#lmCinErr').hidden = true; if (cin.loading){ cin.loading = false; cin.apply = now + 1200; return; } }
    if (now < cin.apply) return;
    const cur = P.getCurrentTime ? P.getCurrentTime() || 0 : 0;
    if (e.data === 1){
      if (st.l && P.getPlaylistIndex){ const i = P.getPlaylistIndex(); if (i >= 0 && i !== (st.i || 0)){ pub({ i, p: cur, t: now, pz: false }); cin.loaded = keyOf(Object.assign({}, st, { i })); return; } }
      if (touched() && (st.pz || Math.abs(cur - expPos(st, now)) > 2.5)) pub({ p: cur, t: now, pz: false });
    }
    if (e.data === 2){ clearTimeout(cin.pzT); cin.pzT = setTimeout(() => { const s2 = ex(cKey()); if (cin.open && touched() && s2 && !s2.pz && Date.now() >= cin.apply && P.getPlayerState() === 2) pub({ p: P.getCurrentTime() || 0, t: Date.now(), pz: true }); }, 700); }
  }
  function onCinErr(e){
    const st = ex(cKey()), code = e && e.data, link = st && st.v ? `<a href="https://www.youtube.com/watch?v=${esc(st.v)}" target="_blank" rel="noopener">mở trên YouTube ↗</a>` : '';
    cinErr((code === 101 || code === 150 ? 'Chủ video không cho phát nhúng ngoài YouTube — chọn phim khác hoặc ' : code === 100 ? 'Video đã bị xoá hoặc để riêng tư. ' : code === 2 ? 'Link video không hợp lệ. ' : 'Video không phát được lúc này. ') + link, true);
  }
  function cinErr(msg, html){ const el = $('#lmCinErr'); el.hidden = false; if (html) el.innerHTML = msg; else el.textContent = msg; }
  const keyOf = st => (st.v || '') + '|' + (st.l || '') + '|' + (st.l ? st.i || 0 : '');
  function cinSync(force){
    if (!cin.open) return;
    const st = ex(cKey()), P = cin.player, has = !!(st && (st.v || st.l));
    $('#lmCinEmpty').hidden = has;
    if (!cin.ready) return;
    const now = Date.now();
    if (!has){ if (cin.loaded){ cin.loaded = ''; try { P.stopVideo(); } catch (e) {} renderFilms(); } return; }
    const k = keyOf(st), exp = Math.max(0, expPos(st, now));
    if (cin.loaded !== k){
      cin.loaded = k; cin.loading = true; cin.apply = now + 8000; $('#lmCinErr').hidden = true;
      if (st.l && !st.v) P.loadPlaylist({ list: st.l, listType: 'playlist', index: st.i || 0, startSeconds: exp });
      else P.loadVideoById({ videoId: st.v, startSeconds: exp });
      renderFilms(); return;
    }
    if (now < cin.apply && !force) return;
    const ps = P.getPlayerState ? P.getPlayerState() : -1, cur = P.getCurrentTime ? P.getCurrentTime() || 0 : 0, dur = P.getDuration ? P.getDuration() || 0 : 0;
    if (st.pz){ if (ps === 1 || ps === 3){ cin.apply = now + 1200; P.pauseVideo(); } if (Math.abs(cur - exp) > 2){ cin.apply = now + 1200; P.seekTo(exp, true); } return; }
    if (dur && exp >= dur - 1) return;                       // phim đã hết
    if (ps === 2 || ps === 5 || ps === -1){ cin.apply = now + 1500; P.seekTo(exp, true); P.playVideo(); }
    else if ((ps === 1) && Math.abs(cur - exp) > 2.5){ cin.apply = now + 1500; P.seekTo(exp, true); }
  }
  function who(){
    if (!cin.open) return;
    const L = window.__lounge, n = 1 + (L ? [...L.peers.values()].filter(p => Date.now() - p.seen < 45000 && (MAP.ZONES[p.zs] || {}).id === cin.room).length : 0);
    const st = ex(cKey());
    $('#lmCinWho').textContent = `👥 ${n} người trong phòng` + (st && (st.v || st.l) ? ` · ${st.pz ? '⏸ tạm dừng' : '▶ đang chiếu'}: ${st.n || 'YouTube'}` : ' · chưa chiếu phim nào');
  }

  /* ======================= KỶ VẬT (phòng Du hành) ======================= */
  // bấm đồ vật trên bàn → ảnh phóng to; bấm đúp vào ảnh để lật mặt sau đọc ghi chú
  const KEEP = {
    letter: { t: 'Lá thư mới tới', src: 'img/trip/thu-goc.png', w: 706, h: 1568, note: 'Đó là lúc câu chuyện vài tháng kết thúc.' },
    frame: { t: 'Khung ảnh viền đen', src: 'img/trip/portrait.jpg', w: 1058, h: 1400, note: 'Đứa trẻ khát vọng ấy, sẽ thực hiện ước mơ thay tôi.', framed: true },
    sketch: { t: 'Tờ giấy A4', src: 'img/trip/sketch.jpg', w: 1078, h: 1066, note: "Làn da sẽ thổn thức, thoi thóp một tiếng 'tủi' rồi lụi tàn." },
    skates: { t: 'Đôi giày patin', src: 'img/trip/skates.jpg', w: 1260, h: 1083, note: 'Người chữa lành những vết thương tưởng đã khoét sâu vào xương tủy, cho em tiền tài, danh vọng, sự nuông chiều. Đến trọn vẹn và để em đi.' }
  };
  document.body.insertAdjacentHTML('beforeend', `<div class="kp" id="lmKp" role="dialog" aria-modal="true" aria-label="Kỷ vật" tabindex="-1"><button class="cin-x kp-x" id="lmKpX" type="button" aria-label="Đóng">✕</button>
    <div class="kp-card" id="lmKpCard"><div class="kp-in"><div class="kp-f" id="lmKpF"><img id="lmKpImg" alt="" draggable="false"></div><div class="kp-b"><p id="lmKpNote"></p></div></div></div>
    <div class="kp-hint" id="lmKpHint">Bấm 2 lần vào ảnh để lật mặt sau</div></div>`);
  const kp = { id: '', lastTap: 0 };
  function openKeep(id){
    const k = KEEP[id]; if (!k) return;
    if (!document.querySelector('link[href*="Dancing+Script"]')){ const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Dancing+Script:wght@500;700&display=swap'; document.head.appendChild(l); }
    if (cin.open) closeCinema(); if (radio.open) closeRadio();
    kp.id = id; $('#lmKpImg').src = k.src; $('#lmKpImg').alt = k.t; $('#lmKpNote').textContent = k.note;
    $('#lmKpF').classList.toggle('framed', !!k.framed); $('#lmKpCard').classList.remove('flip'); $('#lmKpHint').textContent = 'Bấm 2 lần vào ảnh để lật mặt sau';
    $('#lmKp').classList.add('open'); kpFit(); setTimeout(() => $('#lmKp').focus({ preventScroll: true }), 30);
    if (id === 'letter') try { localStorage.setItem('lounge-kp-letter', '1'); } catch (e) {}
  }
  function closeKeep(){ $('#lmKp').classList.remove('open'); kp.id = ''; const c = $('#room'); if (c) c.focus({ preventScroll: true }); }
  function kpFit(){ if (!kp.id) return; const k = KEEP[kp.id], mw = innerWidth * .9, mh = innerHeight * .78, r = k.w / k.h; let h = mh, w = h * r; if (w > mw){ w = mw; h = w / r; } const c = $('#lmKpCard'); c.style.width = Math.round(w) + 'px'; c.style.height = Math.round(h) + 'px'; c.style.setProperty('--note', Math.max(15, Math.min(32, Math.sqrt(w * h) / 16)) + 'px'); }
  addEventListener('resize', kpFit);
  function kpFlip(){ const c = $('#lmKpCard'); c.classList.toggle('flip'); $('#lmKpHint').textContent = c.classList.contains('flip') ? 'Bấm 2 lần để lật lại mặt trước' : 'Bấm 2 lần vào ảnh để lật mặt sau'; }
  // bấm đúp: chuột dùng dblclick; màn hình cảm ứng tự đếm hai lần chạm
  $('#lmKpCard').addEventListener('dblclick', e => { e.preventDefault(); kpFlip(); });
  $('#lmKpCard').addEventListener('pointerup', e => { if (e.pointerType !== 'touch') return; const n = Date.now(); if (n - kp.lastTap < 350){ kp.lastTap = 0; kpFlip(); } else kp.lastTap = n; });
  $('#lmKp').addEventListener('click', e => { if (e.target.id === 'lmKp') closeKeep(); });
  $('#lmKpX').addEventListener('click', closeKeep);
  $('#lmKp').addEventListener('keydown', e => { if (e.key === 'Escape'){ e.preventDefault(); closeKeep(); } else if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); kpFlip(); } e.stopPropagation(); });

  /* ======================= VÒNG LẶP ======================= */
  let tickN = 0;
  setInterval(() => {
    tickN++;
    try { audioTick(); } catch (e) {}
    if (cin.open){ try { cinSync(false); } catch (e) {} if (tickN % 4 === 0) who(); }
    if (radio.open){
      if (tickN % 2 === 0) nowLine();
      if (tickN % 20 === 0) clocks();
      if (K.self && ROOMZONE[radio.room] && zoneId() !== ROOMZONE[radio.room] && zoneId() !== '') closeRadio();   // đi ra khỏi phòng thì gập radio lại
    }
    if (cin.open && !K.inside) closeCinema();
    if (kp.id && !K.inside) closeKeep();
  }, 250);

  window.LoungeMedia = { openCinema, closeCinema, openRadio, closeRadio, turntable, openKeep, closeKeep, get state(){ return { cin: Object.assign({}, cin, { player: !!cin.player, ps: cin.ready ? cin.player.getPlayerState() : null, cur: cin.ready ? cin.player.getCurrentTime() : null }), radio: { open: radio.open, room: radio.room, tab: radio.tab }, src: Object.fromEntries(Object.entries(SRC).map(([k, s]) => [k, { url: s.url, on: s.on, ok: s.ok, v: +s.v.toFixed(2), bad: [...s.bad] }])) }; } };
})();
