/* ===== LINKHUB: phần chung cho 10 phòng =====
   Mỗi phòng khai báo:
     LH.start({ id, title, sub, mount(links, api), filter?(set), select?(i), hover?(i) })
   - links lấy từ game/links.json (trường room = id phòng). Thêm/bớt link chỉ cần sửa file đó.
   - mount vẽ cảnh; phần tử nào có data-i="số" tự nhận rê chuột / bấm / làm mờ khi tìm kiếm.
   - Phòng vẽ bằng canvas/3D tự gọi api.select(i), api.hover(i).
   Bấm một đồ vật: hiện thẻ thông tin bên cạnh; nút "MỞ TRANG ↗" mở link ở tab mới. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  const ytId = u => { const m = String(u).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/); return m ? m[1] : ''; };
  const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  const touch = matchMedia('(hover: none)').matches;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function chrome(cfg){
    document.body.insertAdjacentHTML('afterbegin', `
      <header class="lh-top">
        <a class="lh-back" href="../?hub" aria-label="Về sảnh">← SẢNH</a>
        <h1 class="lh-title">${esc(cfg.title || '')}</h1>
        ${cfg.sound ? '<button class="lh-snd" id="lhSnd" aria-label="Bật / tắt âm thanh">♪ ÂM THANH</button>' : ''}
        <label class="lh-search"><span aria-hidden="true">⌕</span><input id="lhQ" type="search" placeholder="Tìm link…" autocomplete="off"></label>
        <span class="lh-count" id="lhCount"></span>
      </header>
      <aside class="lh-panel" id="lhPanel" aria-live="polite">
        <div class="lh-card" id="lhCard">
          <div class="lh-k">${esc(cfg.cardTitle || 'THÔNG TIN')}</div>
          <div class="lh-empty">${esc(cfg.hint || (touch ? 'Chạm vào một đồ vật để xem link' : 'Rê chuột hoặc bấm vào một đồ vật để xem link'))}</div>
        </div>
        <div class="lh-list"><div class="lh-k">${esc(cfg.listTitle || 'DANH SÁCH')}<button class="lh-fold" id="lhFold" aria-label="Thu gọn danh sách">▾</button></div><ol id="lhList"></ol></div>
      </aside>`);
  }

  // rải n điểm trong khung {x,y,w,h} theo lưới có xê dịch (không chồng lên nhau), giữ cố định theo seed
  function scatter(n, r, seed = 7){
    let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const ar = r.w / r.h, cols = Math.max(1, Math.round(Math.sqrt(n * ar))), rows = Math.ceil(n / cols), cw = r.w / cols, ch = r.h / rows, out = [];
    for (let k = 0; k < rows * cols && out.length < n; k++){
      const c = k % cols, rr = Math.floor(k / cols), off = rr % 2 ? cw * .25 : -cw * .1;
      out.push({ x: r.x + (c + .5) * cw + off + (rnd() - .5) * cw * .45, y: r.y + (rr + .5) * ch + (rnd() - .5) * ch * .4 });
    }
    return out;
  }
  // vùng trống để bày đồ vật (trừ thanh trên và bảng bên)
  function area(pad = 24){
    const W = innerWidth, H = innerHeight, mob = W < 760, side = mob ? 0 : Math.min(290, W * .28) + 32, right = document.body.classList.contains('right');
    const top = mob ? 104 : 78, bottom = mob ? 70 : 20;
    return { x: (right || mob ? 0 : side) + pad, y: top + pad, w: W - side - pad * 2, h: H - top - bottom - pad * 2, mob };
  }
  // âm thanh nền tự tạo bằng Web Audio (không cần tệp). Bật ở lần chạm/bấm đầu tiên, nhớ lựa chọn tắt/bật.
  let AC = null, OUT = null, sndOn = true;
  try { sndOn = localStorage.getItem('lh-sound') !== 'off'; } catch (e) {}
  function sound(build){
    const btn = $('#lhSnd'), show = () => btn.classList.toggle('off', !sndOn);
    const go = () => {
      if (!AC){ AC = new (window.AudioContext || window.webkitAudioContext)(); OUT = AC.createGain(); OUT.gain.value = 0; OUT.connect(AC.destination); build(AC, OUT); }
      AC.resume(); OUT.gain.setTargetAtTime(sndOn ? 1 : 0, AC.currentTime, .6);
    };
    show();
    btn.onclick = e => { e.stopPropagation(); sndOn = !sndOn; try { localStorage.setItem('lh-sound', sndOn ? 'on' : 'off'); } catch (er) {} show(); go(); };
    const first = () => { if (sndOn) go(); removeEventListener('pointerdown', first, true); removeEventListener('keydown', first, true); };
    addEventListener('pointerdown', first, true); addEventListener('keydown', first, true);
    document.addEventListener('visibilitychange', () => { if (AC) document.hidden ? AC.suspend() : (sndOn && AC.resume()); });
  }
  // nhiễu trắng dùng chung cho các âm thanh
  function noise(ac, sec = 2){ const b = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = ac.createBufferSource(); s.buffer = b; s.loop = true; return s; }
  // ảnh nền phủ kín màn hình (object-fit: cover): đổi toạ độ trong ảnh → toạ độ màn hình
  function cover(iw, ih){ const W = innerWidth, H = innerHeight, k = Math.max(W / iw, H / ih), ox = (W - iw * k) / 2, oy = (H - ih * k) / 2; return { k, map: (x, y) => [ox + x * k, oy + y * k] }; }
  // "thế giới" theo ảnh nền: phủ kín màn hình; điện thoại dọc thì vuốt ngang để xem cả ảnh
  function world(iw, ih){
    const st = $('.stage'), w = $('.world'), W = innerWidth, H = innerHeight, k = Math.max(W / iw, H / ih), ww = iw * k, wh = ih * k, pan = W < H;
    Object.assign(w.style, { width: ww + 'px', height: wh + 'px', left: (pan ? 0 : (W - ww) / 2) + 'px', top: (pan ? 0 : (H - wh) / 2) + 'px' });
    st.classList.toggle('pan', pan);
    if (pan && !st.dataset.c){ st.scrollLeft = (ww - W) / 2; st.dataset.c = 1;
      const h = document.createElement('div'); h.className = 'lh-swipe'; h.textContent = '← vuốt ngang để xem →'; document.body.appendChild(h); setTimeout(() => h.remove(), 4200); }
    return { k, w: ww, h: wh };
  }
  window.LH = {
    noise, cover, world, get audio(){ return AC; }, get out(){ return OUT; }, get soundOn(){ return sndOn; },
    esc, host, ytId, touch, reduce, scatter, area,
    async start(cfg){
      document.body.classList.add('lh', 'lh-' + cfg.id);
      chrome(cfg);
      let links = [];
      try {
        const d = await (await fetch('../links.json', { cache: 'no-cache' })).json();
        links = (d.links || []).filter(x => x.room === cfg.id && x.url).map((x, i) => ({ ...x, i, host: host(x.url), yt: ytId(x.url) }));
      } catch (e) { links = []; }
      // link YouTube chưa có tên: tự lấy tên video (tối đa 3 giây)
      await Promise.race([Promise.all(links.filter(L => !L.name && L.yt).map(L => fetch('https://noembed.com/embed?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + L.yt)).then(r => r.json()).then(j => { if (j.title) L.name = j.title; if (j.author_name && !L.desc) L.desc = j.author_name; }).catch(() => {}))), new Promise(r => setTimeout(r, 3000))]);
      links.forEach((L, k) => { if (!L.name) L.name = L.yt ? 'Video ' + (k + 1) : L.host; });
      if (cfg.sound) sound(cfg.sound);
      const card = $('#lhCard'), list = $('#lhList'), panel = $('#lhPanel');
      let sel = -1, hov = -1, matches = null;
      const els = () => document.querySelectorAll('[data-i]');
      const api = {
        links,
        select(i, from){
          sel = i; const L = links[i];
          els().forEach(e => e.classList.toggle('sel', +e.dataset.i === i));
          list.querySelectorAll('li').forEach(li => li.classList.toggle('on', +li.dataset.n === i));
          if (!L){ return; }
          card.innerHTML = `<div class="lh-k">${esc(cfg.cardTitle || 'THÔNG TIN')}</div>
            ${cfg.cardArt ? cfg.cardArt(L) : ''}
            <h2 class="lh-name">${esc(L.name)}</h2>
            <p class="lh-desc">${esc(L.desc || '')}</p>
            <div class="lh-host">${esc(L.host)}</div>
            <div class="lh-btns">${L.yt && cfg.play ? `<button class="lh-go" id="lhPlay">▶ XEM NGAY</button>` : ''}<a class="lh-go${L.yt && cfg.play ? ' alt' : ''}" href="${esc(L.url)}" target="_blank" rel="noopener">MỞ TRANG ↗</a></div>`;
          const pb = $('#lhPlay'); if (pb) pb.onclick = () => cfg.play(L);
          panel.classList.add('has');
          if (cfg.select) cfg.select(i, from);
        },
        hover(i){
          if (i === hov) return; hov = i;
          els().forEach(e => e.classList.toggle('hov', +e.dataset.i === i));
          if (cfg.hover) cfg.hover(i);
          if (!touch && !cfg.hidden && i >= 0 && sel < 0) api.preview(i);
        },
        preview(i){ const L = links[i]; if (!L) return; card.innerHTML = `<div class="lh-k">${esc(cfg.cardTitle || 'THÔNG TIN')}</div>${cfg.cardArt ? cfg.cardArt(L) : ''}<h2 class="lh-name">${esc(L.name)}</h2><p class="lh-desc">${esc(L.desc || '')}</p><div class="lh-host">${esc(L.host)} · bấm để chọn</div>`; },
        open(i){ const L = links[i]; if (L) window.open(L.url, '_blank', 'noopener'); },
        isMatch: i => !matches || matches.has(i),
        get selected(){ return sel; }
      };
      // danh sách
      list.innerHTML = links.map(L => `<li data-n="${L.i}"><button>${esc(L.name)}</button></li>`).join('');
      list.addEventListener('click', e => { const li = e.target.closest('li'); if (li) api.select(+li.dataset.n, 'list'); });
      $('#lhFold').onclick = () => panel.classList.toggle('fold');
      if (innerWidth < 760 || cfg.hidden) panel.classList.add('fold');
      // tìm kiếm
      const q = $('#lhQ'), count = $('#lhCount');
      const runQ = () => {
        const v = norm(q.value.trim());
        matches = v ? new Set(links.filter(L => norm(L.name + ' ' + (L.desc || '') + ' ' + L.host).includes(v)).map(L => L.i)) : null;
        els().forEach(e => e.classList.toggle('dim', !!matches && !matches.has(+e.dataset.i)));
        list.querySelectorAll('li').forEach(li => { li.hidden = !!matches && !matches.has(+li.dataset.n); });
        count.textContent = (matches ? matches.size + ' / ' : '') + links.length + ' LINK';
        if (cfg.filter) cfg.filter(matches);
      };
      q.addEventListener('input', runQ);
      // vẽ cảnh
      await cfg.mount(links, api);
      runQ();
      // đồ vật DOM: rê / bấm
      document.addEventListener('pointerover', e => { const t = e.target.closest && e.target.closest('[data-i]'); if (t && !touch) api.hover(+t.dataset.i); });
      document.addEventListener('pointerout', e => { const t = e.target.closest && e.target.closest('[data-i]'); if (t && !touch && !(e.relatedTarget && t.contains(e.relatedTarget))) api.hover(-1); });
      document.addEventListener('click', e => {
        const t = e.target.closest && e.target.closest('[data-i]');
        if (t){ e.preventDefault(); const i = +t.dataset.i; if (i === sel && e.detail > 1) api.open(i); else api.select(i, 'scene'); }
      });
      document.addEventListener('keydown', e => {
        const t = e.target.closest && e.target.closest('[data-i]');
        if (t && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); api.select(+t.dataset.i, 'scene'); }
        if (e.key === 'Escape' && cfg.escape) cfg.escape();
      });
      els().forEach(e => { if (!e.hasAttribute('tabindex') && e.tagName !== 'A' && e.tagName !== 'BUTTON') e.tabIndex = 0; const L = links[+e.dataset.i]; if (L && !e.getAttribute('aria-label')) e.setAttribute('aria-label', L.name); });
      document.body.classList.add('lh-ready');
      return api;
    }
  };
})();
