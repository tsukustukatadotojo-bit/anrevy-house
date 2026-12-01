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
        <h1 class="lh-title">${esc(cfg.title)}</h1>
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
  window.LH = {
    esc, host, ytId, touch, reduce, scatter, area,
    async start(cfg){
      document.body.classList.add('lh', 'lh-' + cfg.id);
      chrome(cfg);
      let links = [];
      try {
        const d = await (await fetch('../links.json', { cache: 'no-cache' })).json();
        links = (d.links || []).filter(x => x.room === cfg.id && x.url).map((x, i) => ({ ...x, i, host: host(x.url), yt: ytId(x.url) }));
      } catch (e) { links = []; }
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
          if (!touch && i >= 0 && sel < 0) api.preview(i);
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
      if (innerWidth < 760) panel.classList.add('fold');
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
