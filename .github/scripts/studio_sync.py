"""Studio: dữ liệu cho trang studio/ (chạy định kỳ trên GitHub Actions, chỉ commit khi có thay đổi).

1. Letterboxd: nhật ký phim (RSS công khai) của haanvie → studio/data/letterboxd.json
   (Letterboxd không cho hiển thị trang của họ trong khung, nên trang Studio đọc file này.)
   + phim đã xem (trang /films/, xếp theo phim mới) và Watchlist (mọi trang) — phát hiện phim mới đánh dấu đã xem.
2. Nhạc mới: RSS của 16 trang tin nhạc + Hype Machine (bài hot) + Bandcamp (nhạc mới) → studio/data/music.json
   (AOTY, Rate Your Music, Paste chặn cả khung lẫn máy đọc tự động.)
3. Bảng xếp hạng: Spotify US/UK hằng ngày, Apple Music Nga/Trung Quốc (kworb.net) → studio/data/charts.json
4. Album phát hành quanh hôm nay (Wikipedia "List of 2026 albums") → studio/data/releases.json

Chạy theo lịch và mỗi lần có commit mới: Letterboxd (RSS + phim đã xem) mỗi lần; Watchlist, nhạc mới, bảng xếp hạng khi lần trước đã quá ~2 giờ.

Chạy thử: python3 studio_sync.py --dry
"""
import html, io, json, os, random, re, subprocess, sys, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

LB_USER = 'haanvie'
LB_OUT = 'studio/data/letterboxd.json'
MUSIC_OUT = 'studio/data/music.json'
CHARTS_OUT = 'studio/data/charts.json'
def _stale(path, minutes):
    """File chưa có, hoặc mốc 'updated' cũ hơn số phút cho trước."""
    try:
        u = json.load(open(path, encoding='utf-8')).get('updated', '')
        return (datetime.now(timezone.utc) - datetime.strptime(u, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)).total_seconds() > minutes * 60
    except Exception:
        return True
# Nhạc mới, bảng xếp hạng, album phát hành: làm lại khi lần cập nhật trước đã quá ~2 giờ.
# (Trước đây dựa vào giờ chẵn và phút < 30, nhưng GitHub hay chạy lịch trễ hàng giờ nên điều kiện đó gần như không bao giờ đúng.)
HEAVY = '--all' in sys.argv or os.environ.get('GITHUB_EVENT_NAME') == 'workflow_dispatch' or _stale('studio/data/music.json', 110)
MAX_ITEMS = 40
DRY = '--dry' in sys.argv
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
BOT_UA = 'AnrevyHouseStudioBot/1.1 (https://github.com/tsukustukatadotojo-bit/anrevy-house; personal non-commercial site)'
def ua_for(url): return BOT_UA if re.search(r'wiki(pedia|media|data)\.org', url) else UA
changed = []

def fetch(url, accept='application/rss+xml,application/xml,*/*', tries=3):
    for i in range(tries):
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': ua_for(url), 'Accept': accept, 'Accept-Language': 'en-US,en;q=0.9'}), timeout=30)
            return r.read()
        except Exception as e:
            print('lỗi tải', url, repr(e)[:200])
            if '429' in repr(e) or '403' in repr(e): break        # bị chặn: thử lại cũng vô ích
            time.sleep(3 + i * 4)
    return None

def local(tag): return tag.rsplit('}', 1)[-1]

def load(path):
    try: return json.load(open(path, encoding='utf-8'))
    except Exception: return None

def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as fh: json.dump(data, fh, ensure_ascii=False, indent=1)
    changed.append(path)

def now_iso(): return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

def iso(d):
    try: return parsedate_to_datetime(d).astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    except Exception: return ''

def plain(s, n=None):
    s = re.sub(r'<br\s*/?>', '\n', s or '')
    s = re.sub(r'<[^>]+>', ' ', s)
    s = re.sub(r'[ \t\r\f\v]+', ' ', html.unescape(s)).strip()
    return s[:n] if n else s

# ---------------------------------------------------------------- Letterboxd
def lb_text(desc):
    poster = ''
    m = re.search(r'<img[^>]+src="([^"]+)"', desc or '')
    if m: poster = html.unescape(m.group(1))
    paras = [p for p in re.findall(r'<p>(.*?)</p>', desc or '', re.S) if '<img' not in p]
    out = []
    for p in paras:
        p = re.sub(r'<br\s*/?>', '\n', p)
        p = re.sub(r'<[^>]+>', '', p)
        p = html.unescape(p).strip()
        if p: out.append(p)
    review = '\n\n'.join(out)
    if re.fullmatch(r'(Watched|Rewatched|Added) on .*', review or ''): review = ''
    return poster, review

def letterboxd():
    raw = fetch(f'https://letterboxd.com/{LB_USER}/rss/')
    if not raw: print('Letterboxd: không tải được RSS, giữ dữ liệu cũ'); return
    ch = ET.fromstring(raw).find('channel')
    items, name = [], ''
    for it in ch.findall('item'):
        f = {local(c.tag): (c.text or '').strip() for c in it}
        if not f.get('filmTitle'): continue                # bỏ các danh sách (list), chỉ giữ phim
        poster, review = lb_text(f.get('description', ''))
        name = name or f.get('creator', '')
        rating = f.get('memberRating')
        items.append({
            'title': f['filmTitle'], 'year': f.get('filmYear', ''), 'rating': float(rating) if rating else None,
            'liked': f.get('memberLike') == 'Yes', 'rewatch': f.get('rewatch') == 'Yes',
            'watched': f.get('watchedDate', ''), 'published': iso(f.get('pubDate')),
            'poster': poster, 'review': review[:6000], 'link': f.get('link', ''), 'tmdb': f.get('movieId', ''),
        })
        if len(items) >= MAX_ITEMS: break
    old = load(LB_OUT) or {}
    data = {'user': LB_USER, 'name': name, 'profile': f'https://letterboxd.com/{LB_USER}/', 'items': items}
    # phim đã xem: trang /films/ (Letterboxd chỉ cho máy đọc trang đầu, xếp theo phim mới phát hành)
    seen = dict(old.get('seen') or {})
    films = old.get('films')
    page = lb_page(f'https://letterboxd.com/{LB_USER}/films/')
    if page:
        grid, total = page[0], page[1]
        if grid:
            base = not seen
            stamp = now_iso()
            for it in grid:
                if it['s'] not in seen: seen[it['s']] = '' if base else stamp     # lần đầu: chưa biết ngày xem
                if seen.get(it['s']): it['seen'] = seen[it['s']]
            fix_posters(grid, (films or {}).get('items'))
            films = {'total': total or (films or {}).get('total') or len(grid), 'items': grid}
            new = [it['t'] for it in grid if it.get('seen') == stamp]
            if new: print('Phim mới đánh dấu đã xem:', new)
    if films: data['films'] = films
    data['seen'] = seen
    # Watchlist: đọc đủ mọi trang, nếu một trang lỗi thì giữ dữ liệu cũ
    wl = old.get('watchlist')
    if HEAVY or not wl:
        got = lb_watchlist()
        if got is not None: wl = got
    if wl: data['watchlist'] = wl
    cmp = lambda d: {k: v for k, v in (d or {}).items() if k != 'updated'}
    if cmp(old) == cmp(data):
        print('Letterboxd không đổi', len(items), 'nhật ký,', len((films or {}).get('items', [])), 'phim đã xem,', len((wl or {}).get('items', [])), 'watchlist'); return
    data['updated'] = now_iso()
    save(LB_OUT, data)
    print('Letterboxd cập nhật', len(items), 'nhật ký,', len((films or {}).get('items', [])), 'phim đã xem,', len((wl or {}).get('items', [])), 'watchlist')

def lb_html(url):
    raw = fetch(url, 'text/html,application/xhtml+xml', tries=2)
    return raw.decode('utf-8', 'ignore') if raw else None

def lb_page(url):
    """Đọc lưới poster của một trang Letterboxd → ([phim], tổng số phim)."""
    b = lb_html(url)
    if not b or 'data-item-slug' not in b: return None
    out = []
    for m in re.finditer(r'<li class="griditem[^"]*">(.*?)</li>', b, re.S):
        blk = m.group(1)
        nm, sl = re.search(r'data-item-name="([^"]+)"', blk), re.search(r'data-item-slug="([^"]+)"', blk)
        if not nm or not sl: continue
        n = html.unescape(nm.group(1)); my = re.match(r'(.*) \((\d{4})\)$', n)
        it = {'t': my.group(1) if my else n, 'y': my.group(2) if my else '', 's': sl.group(1)}
        try:
            pid = json.loads(html.unescape(re.search(r"data-postered-identifier='([^']+)'", blk).group(1)))
            it['f'] = pid['uid'].split(':')[1]
            rp = json.loads(html.unescape(re.search(r"data-resolvable-poster-path='([^']+)'", blk).group(1)))
            it['k'] = rp.get('cacheBustingKey', '')
        except Exception: pass
        r = re.search(r'rated-(\d+)', blk)
        if r: it['r'] = int(r.group(1)) / 2
        if 'icon-liked' in blk: it['l'] = 1
        out.append(it)
    tot = re.search(r'([\d,]+)&nbsp;films', b)
    pages = [int(x) for x in re.findall(r'/page/(\d+)/', b)]
    return out, (int(tot.group(1).replace(',', '')) if tot else 0), (max(pages) if pages else 1)

def lb_poster_url(it):
    f = it.get('f', '')
    return f"https://a.ltrbxd.com/resized/film-poster/{'/'.join(f)}/{f}-{it['s']}-0-150-0-225-crop.jpg?v={it.get('k', '')}" if f else ''

def head_ok(url):
    try:
        r = urllib.request.urlopen(urllib.request.Request(url, method='HEAD', headers={'User-Agent': UA, 'Referer': 'https://letterboxd.com/'}), timeout=15)
        return r.status == 200 and 'image' in (r.headers.get('Content-Type') or '')
    except Exception: return False

def imdb_poster(title, year):
    q = re.sub(r'[^a-z0-9 ]+', ' ', title.lower()).strip()
    raw = fetch('https://v3.sg.media-imdb.com/suggestion/x/' + urllib.parse.quote(q or title) + '.json', 'application/json', tries=1)
    if not raw: return ''
    try: d = [x for x in json.loads(raw).get('d', []) if str(x.get('id', '')).startswith('tt') and x.get('i')]
    except ValueError: return ''
    pick = next((x for x in d if str(x.get('y', '')) == str(year)), None) or (d[0] if d and not year else None)
    u = pick and pick['i'].get('imageUrl')
    return re.sub(r'\._V1_.*?\.jpg$', '._V1_QL75_UX150_.jpg', u) if u else ''

def fix_posters(items, old_items, budget=650):
    """Kiểm tra poster dựng từ mã phim (một lần, nhớ lại); poster hỏng thì lấy poster IMDb."""
    cache = {o['s']: o for o in (old_items or []) if o.get('pc')}
    for it in items:
        o = cache.get(it['s'])
        if o and o.get('k') == it.get('k'):
            it['pc'] = 1
            if o.get('p'): it['p'] = o['p']
            continue
        if budget <= 0: continue
        budget -= 1
        if not head_ok(lb_poster_url(it)):
            alt = imdb_poster(it['t'], it['y'])
            if alt: it['p'] = alt
            print('poster thay thế:', it['t'], it['y'], '→', 'IMDb' if alt else 'không có')
        it['pc'] = 1
    return budget

def lb_watchlist():
    first = lb_page(f'https://letterboxd.com/{LB_USER}/watchlist/')
    if not first: print('Watchlist: không đọc được, giữ dữ liệu cũ'); return None
    items, _, last = first[0], first[1], first[2]
    for p in range(2, min(last, 60) + 1):
        time.sleep(.6)
        pg = lb_page(f'https://letterboxd.com/{LB_USER}/watchlist/page/{p}/')
        if not pg: print('Watchlist: trang', p, 'lỗi, giữ dữ liệu cũ'); return None
        items += pg[0]
    seen, uniq = set(), []
    for it in items:
        if it['s'] in seen: continue
        seen.add(it['s']); uniq.append(it)
    fix_posters(uniq, ((load(LB_OUT) or {}).get('watchlist') or {}).get('items'))
    print('Watchlist', len(uniq), 'phim')
    return {'total': len(uniq), 'items': uniq}

# ---------------------------------------------------------------- Nhạc mới
FEEDS = [
    ('pitchfork', 'album', 'https://pitchfork.com/feed/feed-album-reviews/rss'),
    ('pitchfork', 'song', 'https://pitchfork.com/feed/feed-track-reviews/rss'),
    ('stereogum', '', 'https://www.stereogum.com/feed/'),
    ('nme', 'album', 'https://www.nme.com/reviews/album/feed'),
    ('consequence', 'news', 'https://consequence.net/feed/'),
    ('npr', 'news', 'https://feeds.npr.org/1039/rss.xml'),
    ('bandcamp', 'news', 'https://daily.bandcamp.com/feed'),
    ('pitchfork', 'news', 'https://pitchfork.com/feed/feed-news/rss'),
    ('nme', 'news', 'https://www.nme.com/news/music/feed'),
    ('guardian', 'news', 'https://www.theguardian.com/music/rss'),
    ('rollingstone', 'news', 'https://www.rollingstone.com/music/music-news/feed/'),
    ('billboard', 'news', 'https://www.billboard.com/c/music/music-news/feed/'),
    ('clash', 'news', 'https://www.clashmusic.com/feed/'),
    ('quietus', 'news', 'https://thequietus.com/feed'),
    ('diy', 'news', 'https://diymag.com/feed'),
    ('spin', 'news', 'https://www.spin.com/feed/'),
    ('soompi', 'news', 'https://www.soompi.com/feed'),
]
NEWS_MIN, NEWS_MAX = 3, 12        # tin nhạc: mỗi nguồn có ít nhất 3 tin mới nhất (nguồn ít đăng như NPR không bị lấn), tối đa 12
RELEASE_DAYS = (-7, 10)          # album phát hành: 7 ngày trước → 10 ngày tới
RELEASES_OUT = 'studio/data/releases.json'
# tiêu đề kiểu "Artist Shares New Single ‘Song’" → bài / album mới
VERB = r'(?:(?:Unveil|Share|Drop|Release|Surprise-Release|Debut|Premiere|Unleash|Deliver|Announce|Tease|Unwrap|Preview)(?:s|es)?|Returns? With|(?:Is|Are) Back With|Celebrates? .{1,40}? on)'
HEAD_RE = re.compile(r'^(.{2,60}?)\s+' + VERB + r'\s+(?:[\w-]+\s+){0,3}?(Album|LP|EP|Single|Song|Track|Mixtape)\s+[‘\'"“](.+?)[’\'"”]', re.I)
Q = '“”"‘’\''

def rss_items(raw):
    try:
        ch = ET.fromstring(raw).find('channel')
        return [it for it in ch.findall('item')]
    except Exception as e:
        # một số trang dùng tiền tố XML chưa khai báo (vd. DIY): bỏ tiền tố rồi đọc lại
        try:
            t = raw.decode('utf-8', 'ignore')
            t = re.sub(r'<(/?)([A-Za-z][\w.-]*):', r'<\1\2_', t)
            t = re.sub(r'\s([A-Za-z][\w.-]*):([A-Za-z][\w.-]*)=', r' \1_\2=', t)
            ch = ET.fromstring(t.encode('utf-8')).find('channel')
            return [it for it in ch.findall('item')]
        except Exception as e2:
            print('RSS lỗi', repr(e)[:120], repr(e2)[:80]); return []

def fields(it):
    f, cats, img = {}, [], ''
    for c in it:
        t = local(c.tag)
        if '_' in t and t.split('_', 1)[0] in ('media', 'content', 'dc', 'atom', 'slash', 'wfw', 'sy'): t = t.split('_', 1)[1]
        if t == 'category': cats.append((c.text or '').strip())
        elif t in ('thumbnail', 'content') and c.get('url') and not img: img = c.get('url')
        elif t == 'encoded': f['encoded'] = c.text or ''
        else: f.setdefault(t, (c.text or '').strip())
    blob = f.get('description', '') + f.get('encoded', '')
    if not img:
        m = re.search(r'<img[^>]+src=["\']([^"\']+)', blob)
        if m and 'tracking' not in m.group(1) and 'pixel' not in m.group(1): img = html.unescape(m.group(1))
    return f, cats, small_img(img, blob)

def small_img(img, blob=''):
    """Ảnh nhỏ cho danh sách (ảnh gốc của các trang rất lớn)."""
    if not img: return ''
    if 'media.pitchfork.com/photos/' in img: return img.replace('/master/pass/', '/master/w_200,c_limit/')
    if 'stereogum.com' in img: return re.sub(r'\?w=\d+', '', img) + '?w=200'
    m = re.search(r'(https://[^\s"\']+-(?:400|300|320|360)x\d+\.(?:jpe?g|png|webp))\s+\d+w', blob)
    if m: return html.unescape(m.group(1))
    return img

def pitchfork_page(link):
    raw = fetch(link, 'text/html,*/*', tries=2)
    if not raw: return '', None, False
    b = raw.decode('utf-8', 'ignore')
    t = re.search(r'<title[^>]*>(.*?)</title>', b, re.S)
    artist = ''
    if t:
        tt = html.unescape(t.group(1)).strip()
        m = re.match(r'(.+?):\s', tt)
        if m: artist = m.group(1).strip()
    sc, bnm = None, False
    # điểm của bài nằm ở "musicRating":{"isBestNewMusic":false,...,"score":7.4} (mục đầu tiên trong trang)
    for m in re.finditer(r'"musicRating"\s*:\s*(\{[^{}]*\})', b):
        try: rv = json.loads(m.group(1))
        except ValueError: continue
        v = rv.get('score')
        if isinstance(v, (int, float)) and 1 <= v <= 10:
            sc, bnm = float(v), bool(rv.get('isBestNewMusic') or rv.get('isBestNewReissue')); break
    return artist, sc, bnm

def music():
    old = load(MUSIC_OUT) or {}
    cache = {it['u']: it for it in old.get('items', []) if it.get('u')}
    items, fetched = [], 0
    for src, kind, url in FEEDS:
        raw = fetch(url)
        if not raw:
            items += [it for it in old.get('items', []) if it.get('s') == src and it.get('f') == url]; continue
        n = 0
        for it in rss_items(raw)[:30]:
            f, cats, img = fields(it)
            title = plain(f.get('title', ''))
            link = (f.get('link') or '').strip()
            if not title or not link: continue
            link = re.sub(r'\?utm_[^#]*', '', link)
            k, artist, work, sc = kind or 'news', '', '', None
            desc = plain(f.get('description') or f.get('encoded') or '', 400)
            desc = re.sub(r'\s*(The post .* appeared first on .*|Read full story on the Bandcamp Daily\.?)$', '', desc).strip()
            if src == 'pitchfork' and k in ('album', 'song'):
                work = title.strip(Q + ' ')
                c = cache.get(link)
                bnm = False
                if c and c.get('a') and c.get('v') == 3: artist, sc, bnm = c['a'], c.get('sc'), c.get('bnm', False)
                elif fetched < 70:
                    artist, sc, bnm = pitchfork_page(link); fetched += 1; time.sleep(.4)
                if k == 'song': title = f'{artist} – “{work}”' if artist else title
                else: title = f'{artist} – {work}' if artist else title
            elif src == 'stereogum':
                m = re.match(r'(.+?)\s+[–—-]\s+[“"](.+?)[”"]\s*$', title)
                if m and 'New Music' in cats: k, artist, work = 'song', m.group(1).strip(), m.group(2).strip()
                else:
                    m = re.match(r'Album Of The Week:\s*(.+)$', title)
                    k = 'album' if m else 'news'
            elif src == 'nme':
                m = re.match(r'(.+?)\s+[–—-]\s+[‘\'“"](.+?)[’\'”"]\s+review\b:?\s*(.*)$', title)
                if m:
                    artist, work = m.group(1).strip(), m.group(2).strip()
                    if m.group(3): desc = m.group(3).strip()[:1].upper() + m.group(3).strip()[1:]
                    title = f'{artist} – {work}'
                else: k = 'news'
            if k == 'news' and src not in ('npr', 'bandcamp', 'quietus', 'guardian', 'soompi'):
                m = HEAD_RE.match(title)
                if m and not re.search(r'\b(tour|dates|shows|festival)\b', title, re.I):
                    artist, work = m.group(1).strip(), m.group(3).strip()
                    k = 'album' if m.group(2).lower() in ('album', 'lp', 'ep', 'mixtape') else 'song'
            row = {'s': src, 'k': k, 't': title, 'u': link, 'd': iso(f.get('pubDate') or '') or f.get('date', ''), 'x': desc, 'f': url}
            if artist: row['a'] = artist
            if work: row['w'] = work
            if img: row['i'] = img
            if sc is not None: row['sc'] = sc
            if src == 'pitchfork':
                row['v'] = 3
                if bnm: row['bnm'] = True
            items.append(row); n += 1
        print(f'{src}/{kind or "*"}: {n} mục')
    seen, uniq = set(), []
    for it in sorted(items, key=lambda x: x.get('d', ''), reverse=True):
        if it['u'] in seen: continue
        seen.add(it['u']); uniq.append(it)
    out = []
    for k, cap in (('song', 60), ('album', 50), ('news', 90)):
        pool = [it for it in uniq if it['k'] == k]
        if k == 'news':
            per, keep = {}, []
            for it in pool:                                   # mới nhất trước: giữ NEWS_MIN tin đầu của mỗi nguồn
                c = per.get(it['s'], 0)
                if c < NEWS_MIN: keep.append(it)
                per[it['s']] = c + 1
            ids, per2 = {id(it) for it in keep}, {}
            for it in keep: per2[it['s']] = per2.get(it['s'], 0) + 1
            for it in pool:                                   # phần còn lại lấp theo thời gian, mỗi nguồn tối đa NEWS_MAX
                if len(keep) >= cap: break
                if id(it) in ids or per2.get(it['s'], 0) >= NEWS_MAX: continue
                keep.append(it); per2[it['s']] = per2.get(it['s'], 0) + 1
            pool = sorted(keep, key=lambda x: x.get('d', ''), reverse=True)
        out += pool[:cap]
    out.sort(key=lambda x: x.get('d', ''), reverse=True)
    if not out: print('Nhạc mới: không có dữ liệu, giữ dữ liệu cũ'); return
    data = {'items': out}
    try: data['hypem'] = hypem() or old.get('hypem') or []
    except Exception as e: print('Hypem lỗi', repr(e)[:200]); data['hypem'] = old.get('hypem') or []
    try: data['bandcamp'] = bandcamp() or old.get('bandcamp') or []
    except Exception as e: print('Bandcamp lỗi', repr(e)[:200]); data['bandcamp'] = old.get('bandcamp') or []
    if all(old.get(k) == data[k] for k in data):
        print('Nhạc mới không đổi', len(out), 'mục'); return
    data['updated'] = now_iso()
    save(MUSIC_OUT, data)
    print('Nhạc mới cập nhật', len(out), 'mục:', {k: sum(1 for it in out if it['k'] == k) for k in ('song', 'album', 'news')})
    if DRY:
        for it in out[:12]: print('  ', it['k'], it['s'], it['t'], it.get('sc'), it.get('i', '')[:60])

# ---------------------------------------------------------------- Hype Machine (bài hot trên blog) + Bandcamp (nhạc mới)
def hypem():
    raw = fetch('https://api.hypem.com/v2/popular?mode=now&count=50', 'application/json')
    if not raw: return None
    try: d = json.loads(raw)
    except ValueError: return None
    out = []
    for i, x in enumerate(d if isinstance(d, list) else [], 1):
        if not x.get('artist') or not x.get('title'): continue
        out.append({'p': i, 'a': html.unescape(x['artist']).strip(), 't': html.unescape(x['title']).strip(), 's': x.get('sitename', ''),
                    'lv': x.get('loved_count', 0), 'i': x.get('thumb_url_medium') or x.get('thumb_url') or '', 'u': f"https://hypem.com/track/{x.get('itemid', '')}",
                    'd': datetime.fromtimestamp(int(x.get('dateposted') or 0), timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ') if x.get('dateposted') else ''})
    print('Hypem:', len(out), 'bài')
    return out or None

def bandcamp():
    raw = fetch('https://bandcamp.com/api/discover/3/get_web?g=all&s=new&p=0&gn=0&f=all&w=0', 'application/json')
    if not raw: return None
    try: d = json.loads(raw)
    except ValueError: return None
    out = []
    for x in d.get('items', [])[:48]:
        h = x.get('url_hints') or {}
        kind = 'track' if x.get('type') == 't' else 'album'
        if not x.get('id') or not h.get('subdomain'): continue
        base = h.get('custom_domain') if h.get('custom_domain') and h.get('custom_domain_verified') else f"{h['subdomain']}.bandcamp.com"
        it = {'id': x['id'], 'k': kind, 't': html.unescape(x.get('primary_text') or ''), 'a': html.unescape(x.get('secondary_text') or ''),
              'g': x.get('genre_text') or '', 'u': f"https://{base}/{h.get('item_type') == 't' and 'track' or 'album'}/{h.get('slug', '')}",
              'i': f"https://f4.bcbits.com/img/a{x['art_id']}_7.jpg" if x.get('art_id') else ''}
        ft = x.get('featured_track') or {}
        mp3 = (ft.get('file') or {}).get('mp3-128')
        if mp3:                      # link nghe thử của Bandcamp (hết hạn sau khoảng 1 ngày, máy chủ làm mới 2 giờ/lần)
            it['s'] = mp3; it['ft'] = html.unescape(ft.get('title') or '')
            if ft.get('duration'): it['dur'] = round(float(ft['duration']))
        try: it['d'] = datetime.strptime(x.get('publish_date', ''), '%d %b %Y %H:%M:%S %Z').strftime('%Y-%m-%dT%H:%M:%SZ')
        except ValueError: pass
        out.append(it)
    print('Bandcamp:', len(out), 'album/bài mới')
    return out or None

# ---------------------------------------------------------------- Album phát hành (Wikipedia "List of 2026 albums")
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

def wiki_clean(t):
    t = re.sub(r'<ref[^>]*/>', '', t); t = re.sub(r'<ref[^>]*>.*?</ref>', '', t, flags=re.S)
    t = re.sub(r'\{\{(?:sort|sortname)\|[^|}]*\|([^}]*)\}\}', r'\1', t)
    t = re.sub(r'\{\{[^{}]*\}\}', '', t)
    t = re.sub(r'\[\[(?:[^\]|]*\|)?([^\]]*)\]\]', r'\1', t)
    t = re.sub(r"'{2,}", '', t); t = re.sub(r'<br\s*/?>', ', ', t); t = re.sub(r'<[^>]+>', '', t)
    return html.unescape(re.sub(r'\s+', ' ', t)).strip(' ,|')

def releases():
    from datetime import date, timedelta
    today = datetime.now(timezone.utc).date()
    lo, hi = today + timedelta(days=RELEASE_DAYS[0]), today + timedelta(days=RELEASE_DAYS[1])
    pages = sorted({f'List of {d.year} albums ({"January–June" if d.month <= 6 else "July–December"})' for d in (lo, today, hi)})
    out = []
    for page in pages:
        raw = fetch('https://en.wikipedia.org/w/api.php?' + urllib.parse.urlencode({'action': 'parse', 'page': page, 'prop': 'wikitext', 'format': 'json', 'redirects': 1}), 'application/json')
        if not raw: return None
        try: wt = json.loads(raw)['parse']['wikitext']['*']
        except Exception: print('Wikipedia: không đọc được', page); return None
        year = int(re.search(r'(\d{4})', page).group(1))
        cur = None
        for row in wt.split('\n|-'):
            m = re.search(r'!\s*scope="row"[^|]*\|\s*(' + '|'.join(MONTHS) + r')\s*<br\s*/?>\s*(\d{1,2})', row)
            if m: cur = date(year, MONTHS.index(m.group(1)) + 1, int(m.group(2)))
            if not cur or not (lo <= cur <= hi): continue
            cells = [re.sub(r'^\s*(?:[\w-]+\s*=\s*"[^"]*"\s*)+\|', '', c[1:]).strip() for c in row.split('\n') if c.startswith('|') and not c.startswith('|-') and not c.startswith('|}') and not c.startswith('|+')]
            if len(cells) < 2: continue
            artist, album = wiki_clean(cells[0]), wiki_clean(cells[1])
            if not artist or not album or len(artist) > 120 or artist.startswith('+') or '=' in album or 'colspan' in artist: continue
            it = {'d': cur.isoformat(), 'a': artist, 'w': album}
            g = wiki_clean(cells[2]) if len(cells) > 2 else ''
            l = wiki_clean(cells[3]) if len(cells) > 3 else ''
            if g: it['g'] = g[:60]
            if l: it['l'] = l[:60]
            out.append(it)
    out.sort(key=lambda x: (x['d'], x['a'].lower()))
    print('Album phát hành:', len(out), 'album từ', lo, 'đến', hi)
    return out

def release_sync():
    items = releases()
    if not items: return
    old = load(RELEASES_OUT) or {}
    if old.get('items') == items: print('Album phát hành không đổi'); return
    save(RELEASES_OUT, {'items': items, 'updated': now_iso()})

# ---------------------------------------------------------------- Bảng xếp hạng
CHARTS = [
    ('us', 'US · Spotify top 200', 'https://kworb.net/spotify/country/us_daily.html'),
    ('gb', 'UK · Spotify top 200', 'https://kworb.net/spotify/country/gb_daily.html'),
    ('ru', 'Nga · Apple Music top 200', 'https://kworb.net/charts/apple_s/ru.html'),
    ('cn', 'Trung Quốc · Apple Music top 200', 'https://kworb.net/charts/apple_s/cn.html'),
]

def charts():
    old = load(CHARTS_OUT) or {}
    out = {}
    for key, name, url in CHARTS:
        raw = fetch(url, 'text/html')
        if not raw:
            if (old.get('charts') or {}).get(key): out[key] = old['charts'][key]
            continue
        b = raw.decode('utf-8', 'ignore')
        d = re.search(r'(\d{4}/\d{2}/\d{2})', b) or re.search(r'(\d{4}-\d{2}-\d{2})', b)
        rows = []
        for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', b, re.S):
            tds = re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)
            if len(tds) < 3 or not re.fullmatch(r'\s*\d+\s*', re.sub(r'<[^>]+>', '', tds[0])): continue
            cell = next((c for c in tds if ' - ' in re.sub(r'<[^>]+>', '', c)), '')
            text = html.unescape(re.sub(r'<[^>]+>', '', cell)).strip()
            if ' - ' not in text: continue
            artist, title = text.split(' - ', 1)
            row = {'p': int(re.sub(r'<[^>]+>', '', tds[0])), 'a': artist.strip(), 't': title.strip(), 'c': html.unescape(re.sub(r'<[^>]+>', '', tds[1])).strip()}
            sp = re.search(r'track/([A-Za-z0-9]{22})\.html', cell)
            if sp: row['sp'] = sp.group(1)
            rows.append(row)
        rows.sort(key=lambda r: r['p'])
        if rows: out[key] = {'name': name, 'date': d.group(1) if d else '', 'src': url, 'items': rows[:200]}
        elif (old.get('charts') or {}).get(key): out[key] = old['charts'][key]
        print(f'chart {key}: {len(rows)} bài, ngày {d.group(1) if d else "?"}')
        time.sleep(.5)
    if not out: return
    if old.get('charts') == out: print('Bảng xếp hạng không đổi'); return
    save(CHARTS_OUT, {'charts': out, 'updated': now_iso()})


# ---------------------------------------------------------------- Hôm nay · ✦ tạp chí & ◎ góc nhìn → studio/data/feeds.json
# Chỉ lấy tiêu đề, tác giả, ngày, vài dòng giới thiệu từ RSS (không chép bài); Studio mở bài ở chế độ đọc khi bấm vào.
FEEDS_OUT = 'studio/data/feeds.json'
MAG_FEEDS = [
    ('aeon', ['https://aeon.co/feed.rss']),
    ('pdr', ['https://publicdomainreview.org/rss.xml', 'https://publicdomainreview.org/feed']),
    ('tiasang', ['https://tiasang.com.vn/rss', 'https://tiasang.com.vn/feed', 'https://tiasang.com.vn/rss.xml', 'https://tiasang.com.vn/rss/trang-chu.rss']),
    ('conv', ['https://theconversation.com/global/articles.atom']),
    ('row', ['https://restofworld.org/feed/latest']),
    ('luatkhoa', ['https://luatkhoa.com/category/thoi-su/feed/']),   # Luật Khoa tạp chí · Thời sự (tiếng Việt)
    # thêm nguồn đăng đều mỗi ngày để hai tab luôn có bài mới
    ('noema', ['https://www.noemamag.com/feed/']),                     # ✦ tạp chí
    ('nautilus', ['https://nautil.us/feed/']),                         # ✦ tạp chí
    ('psyche', ['https://psyche.co/feed']),                            # ✦ tạp chí
    ('diplomat', ['https://thediplomat.com/feed/']),                   # ◎ góc nhìn
    ('bigthink', ['https://bigthink.com/feed/']),                      # ◎ góc nhìn
    ('nckt', ['https://nghiencuuquocte.org/feed/']),                   # ◎ góc nhìn (tiếng Việt)
]
FEED_KEEP = 15          # tối đa số bài lấy mỗi nguồn mỗi lần đọc RSS
FEED_DAYS = 30          # bài cũ hơn 30 ngày tự xoá khỏi feeds.json để dữ liệu web không nặng
FEED_VI = ('tiasang', 'luatkhoa', 'nckt')

def atom_items(raw):
    try: root = ET.fromstring(raw)
    except Exception: return []
    out = []
    for e in root:
        if local(e.tag) != 'entry': continue
        f = {}
        for c in e:
            t = local(c.tag)
            if t == 'link' and c.get('href') and c.get('rel', 'alternate') == 'alternate': f['link'] = c.get('href')
            elif t == 'author':
                n = next((x.text for x in c if local(x.tag) == 'name'), '')
                if n: f.setdefault('creator', n.strip())
            elif t in ('title', 'summary', 'published', 'updated'): f.setdefault(t, (c.text or '').strip())
        out.append(f)
    return out

def tiasang_home():
    """Tia Sáng không có RSS chắc chắn: đọc trang chủ, lấy các liên kết bài viết (đường dẫn có mã số)."""
    raw = fetch('https://tiasang.com.vn/', 'text/html,*/*', tries=2)
    if not raw: return []
    t = raw.decode('utf-8', 'ignore'); seen, out = set(), []
    for href, inner in re.findall(r'<a[^>]+href="((?:https://tiasang\.com\.vn)?/[^"#?]+-\d{3,}/?)"[^>]*>(.*?)</a>', t, re.S):
        title = plain(inner)
        if len(title) < 25 or len(title) > 220: continue
        url = href if href.startswith('http') else 'https://tiasang.com.vn' + href
        if url in seen: continue
        seen.add(url); out.append({'link': url, 'title': title})
        if len(out) >= FEED_KEEP: break
    return out

def feeds():
    old = {x['url']: x for x in ((load(FEEDS_OUT) or {}).get('items') or []) if x.get('url')}
    now, items = now_iso(), []
    for src, urls in MAG_FEEDS:
        got = []
        for u in urls:
            raw = fetch(u, tries=2)
            if not raw: continue
            head = raw[:600].decode('utf-8', 'ignore')
            if '<feed' in head:
                for f in atom_items(raw):
                    got.append({'link': f.get('link', ''), 'title': f.get('title', ''), 'creator': f.get('creator', ''), 'date': f.get('published') or f.get('updated') or '', 'desc': f.get('summary', '')})
            elif '<rss' in head or '<channel' in head:
                for it in rss_items(raw):
                    f, cats, img = fields(it)
                    got.append({'link': f.get('link', ''), 'title': f.get('title', ''), 'creator': f.get('creator', ''), 'date': f.get('pubDate', ''), 'desc': f.get('description', '')})
            if got: break
        if not got and src == 'tiasang': got = tiasang_home()
        n = 0
        for g in got:
            url, title = (g.get('link') or '').strip(), plain(g.get('title') or '')
            if not url.startswith('http') or not title: continue
            if src == 'aeon' and '/videos/' in url: continue          # video không đọc được
            d = g.get('date') or ''
            d = iso(d) if d and not re.match(r'\d{4}-\d{2}-\d{2}T', d) else d
            if d and re.match(r'\d{4}-\d{2}-\d{2}T', d):
                try: d = datetime.fromisoformat(d.replace('Z', '+00:00')).astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
                except Exception: d = ''
            d = d or (old.get(url) or {}).get('date') or now         # không có ngày: lấy lúc thấy lần đầu
            desc = re.sub(r'\s*[-–—]\s*by\s.{0,120}?Read on Aeon\s*$', '', plain(g.get('desc') or ''))   # bỏ đuôi “- by … Read on Aeon”
            if len(desc) > 260: desc = desc[:260].rsplit(' ', 1)[0] + '…'
            items.append({'src': src, 'title': title[:220], 'url': url, 'date': d, 'author': plain(g.get('creator') or '')[:80], 'desc': desc})
            n += 1
            if n >= FEED_KEEP: break
        print(f'feed {src}: {n} bài')
        time.sleep(.5)
    # cộng dồn: bài đã có giữ lại (kể cả khi RSS đã đẩy nó ra), bài mới thêm vào; quá FEED_DAYS ngày thì xoá
    fresh = {x['url'] for x in items}
    items += [x for x in old.values() if x['url'] not in fresh and x.get('src') in {s for s, _ in MAG_FEEDS}]
    cut = (datetime.now(timezone.utc) - timedelta(days=FEED_DAYS)).strftime('%Y-%m-%dT%H:%M:%SZ')
    gone = [x for x in items if (x.get('date') or now) < cut]
    items = sorted([x for x in items if (x.get('date') or now) >= cut], key=lambda x: x.get('date') or '', reverse=True)
    if gone: print('xoá', len(gone), 'bài quá', FEED_DAYS, 'ngày')
    if not items: return
    # tiêu đề + giới thiệu tiếng Việt cho bài tiếng Anh (Google Translate miễn phí, không dùng Claude); bài đã dịch thì dùng lại
    budget = 30
    for x in items:
        if x['src'] in FEED_VI: continue                           # nguồn tiếng Việt, khỏi dịch
        o = old.get(x['url']) or {}
        for k in ('title', 'desc'):
            if not x.get(k): continue
            if o.get(k) == x[k] and o.get(k + '_vi'): x[k + '_vi'] = o[k + '_vi']
            elif budget > 0:
                budget -= 1
                t = gtx(x[k], 'en')
                if t: x[k + '_vi'] = t
                else: budget = 0                                   # bị chặn: để lần sau
                time.sleep(.8)
    if (load(FEEDS_OUT) or {}).get('items') == items:
        print('Tạp chí không đổi'); return
    save(FEEDS_OUT, {'items': items, 'updated': now})

# ---------------------------------------------------------------- Arts: 4 tác phẩm mỗi ngày → studio/data/arts/<ngày VN>.json
# Hội hoạ, nhiếp ảnh, điêu khắc: Art Institute of Chicago / The Met (chỉ tác phẩm CC0 — phạm vi công cộng, có ảnh).
# Kiến trúc: bài công trình mới nhất trên ArchDaily (thẻ chữ, không nhúng ảnh). Tác vụ buổi sáng (Claude) viết tóm tắt
# tiếng Việt vào trường "vi" và có thể đổi tác phẩm cho đa dạng. Chỉ giữ 2 ngày gần nhất (không lưu lịch sử).
ARTS_DIR = 'studio/data/arts'
ARTS_FROM = 5          # giờ VN bắt đầu soạn bộ của ngày (Studio hiện từ 7:00)
VN = timezone(timedelta(hours=7))
AIC_TYPE = {'painting': 'Painting', 'photo': 'Photograph', 'sculpture': 'Sculpture', 'architecture': 'Architectural Drawing'}
AIC_FIELDS = ['id', 'title', 'artist_title', 'artist_display', 'date_display', 'medium_display', 'place_of_origin', 'image_id',
              'short_description', 'description', 'style_title', 'is_public_domain', 'artwork_type_title']
MET_Q = {
    'painting': [(11, 'portrait'), (11, 'landscape'), (11, 'woman'), (11, 'river'), (6, 'painting'), (6, 'landscape'), (1, 'painting'), (11, 'flowers')],
    'photo': [(19, 'portrait'), (19, 'street'), (19, 'landscape'), (19, 'city'), (19, 'woman'), (19, 'architecture')],
    'sculpture': [(13, 'marble'), (13, 'bronze'), (6, 'bronze'), (6, 'buddha'), (10, 'statue'), (12, 'bronze'), (5, 'figure'), (17, 'statue')],
}

def get_json(url, data=None):
    try:
        req = urllib.request.Request(url, data=json.dumps(data).encode() if data is not None else None,
                                     headers={'User-Agent': ua_for(url), 'Accept': 'application/json', **({'Content-Type': 'application/json'} if data is not None else {})})
        return json.loads(urllib.request.urlopen(req, timeout=30).read())
    except Exception as e:
        print('lỗi tải', url[:120], repr(e)[:160]); return None


ARTS_IMG = f'{ARTS_DIR}/img'
ARTS_PX = 1600         # cạnh dài tối đa của ảnh lưu về kho
BLOCKED = set()        # nguồn ảnh chặn máy chủ GitHub trong lần chạy này (artic.edu đang chặn bằng Cloudflare) — khỏi thử lại

def localize(it):
    """Tải ảnh về kho (studio/data/arts/img/<id>.jpg) để Studio hiện ảnh cùng tên miền — nguồn (Cloudflare…) hay chặn ảnh nhúng."""
    src = it.get('full') or it.get('img') or ''
    if not src.startswith('http'): return bool(src)
    host = urllib.parse.urlparse(src).netloc
    if host in BLOCKED: return False
    raw = None
    for u in [src] + ([it['img']] if it.get('img', '').startswith('http') and it.get('img') != src else []):
        raw = fetch(u, 'image/jpeg,image/png,image/*;q=0.8,*/*;q=0.5', tries=2)
        if raw and len(raw) > 4000 and not raw[:200].lstrip().lower().startswith((b'<!doctype', b'<html')): break
        raw = None
    if not raw: BLOCKED.add(host); return False
    try:
        from PIL import Image
        im = Image.open(io.BytesIO(raw)); im.load()
        if im.mode not in ('RGB', 'L'): im = im.convert('RGB')
        im.thumbnail((ARTS_PX, ARTS_PX))
        buf = io.BytesIO(); im.save(buf, 'JPEG', quality=84, optimize=True, progressive=True); data = buf.getvalue()
    except ImportError:
        if raw[:3] != b'\xff\xd8\xff': return False
        data = raw
    except Exception as e:
        print('ảnh lỗi', src[:100], repr(e)[:120]); return False
    name = re.sub(r'[^a-z0-9]+', '-', (it.get('id') or 'art').lower()).strip('-') + '.jpg'
    os.makedirs(ARTS_IMG, exist_ok=True)
    with open(f'{ARTS_IMG}/{name}', 'wb') as fh: fh.write(data)
    changed.append(f'{ARTS_IMG}/{name}')
    it['img_src'] = src; it['img'] = it['full'] = f'img/{name}'
    print('  ảnh', name, len(data) // 1024, 'KB')
    return True

CMA_TYPE = {'painting': 'Painting', 'photo': 'Photograph', 'sculpture': 'Sculpture', 'print': 'Print'}
CMA_DEPT = {
    'west': ['European Painting and Sculpture', 'American Painting and Sculpture', 'Modern European Painting and Sculpture'],
    'asia': ['Chinese Art', 'Japanese Art', 'Korean Art', 'Indian and Southeast Asian Art', 'Islamic Art'],
}

def cma_pick(kind, rnd, avoid, region=None):
    """Cleveland Museum of Art Open Access (CC0, ảnh tải được). region: 'west' / 'asia' cho hai bức hội hoạ."""
    if kind not in CMA_TYPE: return None
    base = 'https://openaccess-api.clevelandart.org/api/artworks/?'
    depts = list(CMA_DEPT.get(region) or []); rnd.shuffle(depts)
    tries = [(d, True) for d in depts[:2]] + [(d, False) for d in depts[:2]] + [(None, True), (None, False)]
    for dept, hl in tries:
        q = {'cc0': 1, 'has_image': 1, 'type': CMA_TYPE[kind], 'limit': 1}
        if hl: q['highlight'] = 1
        if dept: q['department'] = dept
        r = get_json(base + urllib.parse.urlencode(q))
        total = min((((r or {}).get('info') or {}).get('total') or 0), 5000)
        if total < 3: continue
        q.update(limit=40, skip=rnd.randint(0, max(0, total - 40)))
        r = get_json(base + urllib.parse.urlencode(q))
        cands = [a for a in (r or {}).get('data') or [] if f"cma-{a.get('id')}" not in avoid and ((a.get('images') or {}).get('web') or {}).get('url')]
        rnd.shuffle(cands)
        cands.sort(key=lambda a: 0 if (a.get('wall_description') or a.get('description')) else 1)   # ưu tiên mục có lời giới thiệu
        for a in cands[:4]:
            cr = a.get('creators') or []
            maker = (cr[0].get('description') or '').split(' (')[0] if cr else ', '.join(a.get('culture') or [])
            im = a.get('images') or {}
            it = {'id': f"cma-{a['id']}", 'kind': kind, 'src': 'cma', 'title': a.get('title') or '', 'maker': maker,
                  'maker_full': '; '.join(c.get('description') or '' for c in cr), 'year': a.get('creation_date') or '',
                  'place': 'Cleveland Museum of Art, Hoa Kỳ', 'origin': ', '.join(a.get('culture') or []), 'medium': a.get('technique') or '',
                  'style': a.get('department') or '', 'img': (im.get('web') or {}).get('url'), 'full': (im.get('print') or im.get('web') or {}).get('url'),
                  'url': a.get('url') or '', 'rights': 'CC0 · Open Access — Cleveland Museum of Art',
                  'en': plain(a.get('wall_description') or a.get('description') or '', 900)}
            if localize(it): return it
    return None

# ---- dịch máy miễn phí (Google Translate, không dùng Claude) cho mặt sau thẻ
def gtx(text, sl='auto'):
    text = (text or '').strip()
    if not text: return ''
    try:
        url = 'https://translate.googleapis.com/translate_a/single?' + urllib.parse.urlencode({'client': 'gtx', 'sl': sl, 'tl': 'vi', 'dt': 't', 'q': text[:4500]})
        j = json.loads(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=30).read())
        return ''.join(x[0] for x in (j[0] or []) if x and x[0]).strip()
    except Exception as e:
        print('dịch lỗi', repr(e)[:120]); return ''

def vi_fill(it):
    """Điền phần tiếng Việt còn thiếu: vi (tóm tắt), title_vi, medium/style/origin dịch. Trả về True nếu có đổi."""
    if it.get('tr') and (it.get('vi') or not it.get('en')): return False      # đã dịch xong (lần trước bị chặn thì dịch lại)
    if it.get('en') and not it.get('vi'): it['vi'] = gtx(it['en'])
    if it.get('title') and not it.get('title_vi'):
        t = gtx(it['title'])
        if t and t.lower() != it['title'].lower(): it['title_vi'] = t
    for k in ('medium', 'style', 'origin'):
        if it.get(k) and not it.get(k + '_en'):
            t = gtx(it[k])
            if t: it[k + '_en'] = it[k]; it[k] = t
    it['tr'] = 'google'
    time.sleep(.3)
    return True

def aic_pick(kind, rnd, avoid):
    if 'www.artic.edu' in BLOCKED: return None
    def q(boost, page, limit):
        must = [{'term': {'is_public_domain': True}}, {'match': {'artwork_type_title': AIC_TYPE[kind]}}, {'exists': {'field': 'image_id'}}]
        if boost: must.append({'term': {'is_boosted': True}})
        return get_json('https://api.artic.edu/api/v1/artworks/search', {'query': {'bool': {'must': must}}, 'fields': AIC_FIELDS, 'limit': limit, 'page': page})
    for boost in (True, False):
        r = q(boost, 1, 1)
        total = min(((r or {}).get('pagination') or {}).get('total', 0), 9000)
        if total < 5: continue
        r = q(boost, rnd.randint(1, max(1, total // 50)), 50)
        cands = [a for a in (r or {}).get('data', []) if a.get('image_id') and a.get('is_public_domain') and f"aic-{a['id']}" not in avoid
                 and AIC_TYPE[kind].lower() in (a.get('artwork_type_title') or '').lower()]
        if not cands: continue
        rnd.shuffle(cands)
        for a in cands[:4]:
            iid = a['image_id']
            it = {'id': f"aic-{a['id']}", 'kind': kind, 'src': 'aic', 'title': a.get('title') or '', 'maker': a.get('artist_title') or (a.get('artist_display') or '').split('\n')[0],
                'maker_full': a.get('artist_display') or '', 'year': a.get('date_display') or '', 'place': 'Art Institute of Chicago, Hoa Kỳ',
                'origin': a.get('place_of_origin') or '', 'medium': a.get('medium_display') or '', 'style': a.get('style_title') or '',
                'img': f'https://www.artic.edu/iiif/2/{iid}/full/843,/0/default.jpg', 'full': f'https://www.artic.edu/iiif/2/{iid}/full/1686,/0/default.jpg',
                'url': f"https://www.artic.edu/artworks/{a['id']}", 'rights': 'CC0 · phạm vi công cộng — Art Institute of Chicago',
                'en': plain(a.get('short_description') or a.get('description') or '', 700)}
            if localize(it): return it
    return None

def met_pick(kind, rnd, avoid):
    qs = MET_Q.get(kind) or []
    rnd.shuffle(qs)
    for dep, term in qs[:4]:
        r = get_json('https://collectionapi.metmuseum.org/public/collection/v1/search?' + urllib.parse.urlencode({'isHighlight': 'true', 'hasImages': 'true', 'departmentId': dep, 'q': term}))
        ids = [i for i in ((r or {}).get('objectIDs') or []) if f'met-{i}' not in avoid]
        rnd.shuffle(ids)
        for oid in ids[:6]:
            o = get_json(f'https://collectionapi.metmuseum.org/public/collection/v1/objects/{oid}')
            if not o or not o.get('isPublicDomain') or not o.get('primaryImage'): continue
            cls = ' '.join([o.get('classification') or '', o.get('objectName') or '', o.get('department') or '']).lower()
            if kind == 'painting' and 'painting' not in cls: continue
            if kind == 'photo' and 'photograph' not in cls: continue
            if kind == 'sculpture' and not re.search(r'sculpture|statue|figure|bust|head|relief|statuette', cls): continue
            gal = o.get('GalleryNumber') or ''
            it_met = {'id': f'met-{oid}', 'kind': kind, 'src': 'met', 'title': o.get('title') or '', 'maker': o.get('artistDisplayName') or o.get('culture') or '',
                    'maker_full': ', '.join(x for x in [o.get('artistDisplayName'), o.get('artistDisplayBio')] if x), 'year': o.get('objectDate') or '',
                    'place': 'The Metropolitan Museum of Art, New York' + (f' · phòng {gal}' if gal else ''),
                    'origin': ', '.join(x for x in [o.get('culture'), o.get('country')] if x), 'medium': o.get('medium') or '', 'style': o.get('period') or '',
                    'img': o.get('primaryImageSmall') or o.get('primaryImage'), 'full': o.get('primaryImage'), 'url': o.get('objectURL') or '',
                    'rights': 'CC0 · Open Access, phạm vi công cộng — The Metropolitan Museum of Art', 'en': ''}
            it = dict(it_met)
            if localize(it): return it
    return None

ARCHDAILY_FEEDS = ['https://www.archdaily.com/feed', 'https://feeds.feedburner.com/Archdaily', 'https://www.archdaily.com/rss']

def archdaily_pick(avoid):
    for u in ARCHDAILY_FEEDS:
        raw = fetch(u, tries=2)
        if not raw: continue
        for it in rss_items(raw):
            f, cats, img = fields(it)
            title, link = plain(f.get('title', '')), (f.get('link') or '').strip()
            if ' / ' not in title or not link.startswith('http'): continue      # chỉ bài công trình ("Tên / Đơn vị thiết kế")
            aid = 'ad-' + (re.search(r'archdaily\.com/(\d+)', link) or re.search(r'(\d+)', link) or [None, link])[1]
            if aid in avoid: continue
            name, firm = [x.strip() for x in title.split(' / ', 1)]
            posted = ''
            try: posted = parsedate_to_datetime(f.get('pubDate', '')).astimezone(VN).strftime('%Y-%m-%d')
            except Exception: pass
            year, place = archdaily_meta(link)
            return {'id': aid, 'kind': 'architecture', 'src': 'archdaily', 'title': name, 'maker': firm, 'year': year, 'posted': posted, 'place': place,
                    'img': '', 'url': link, 'gallery': link, 'rights': 'Ảnh thuộc ArchDaily và các nhiếp ảnh gia — chưa rõ quyền nhúng, xem bộ ảnh tại nguồn',
                    'en': plain(f.get('description', ''), 500), 'meta': 1}
    return None

def archdaily_meta(link):
    """Năm hoàn thành + địa điểm (thành phố, quốc gia) từ trang công trình ArchDaily."""
    year, place = '', ''
    page = fetch(link, 'text/html,*/*', tries=1)
    if page:
                t = page.decode('utf-8', 'ignore')
                m = re.search(r'/search/projects/year/((?:19|20)\d{2})', t) or re.search(r'>\s*(?:Year|Completion Year)\s*:?\s*<(?:(?!</li>).){0,400}?((?:19|20)\d{2})', t, re.S)
                if m: year = m.group(1)
                m = re.search(r'>\s*([^<>•]{2,60}?),\s*<a[^>]+/search/projects/country/[^"]+"[^>]*>\s*([^<]{2,40})</a>', t)
                if m: place = html.unescape(m.group(1).strip() + ', ' + m.group(2).strip())
                else:
                    m = re.search(r'<a[^>]+/search/projects/country/[^"]+"[^>]*>\s*([^<]{2,40})</a>', t)
                    if m: place = html.unescape(m.group(1).strip())
    return year, place

ARTS_SLOTS = [('painting', 'west'), ('painting', 'asia'), ('photo', None), ('sculpture', None), ('print', None), ('architecture', None)]

def potd_pick(day, avoid):
    """Nhiếp ảnh: "Ảnh của ngày" trên Wikimedia Commons — ảnh chụp tuyển chọn, mỗi ngày một ảnh mới, giấy phép (CC…) ghi rõ."""
    api = 'https://commons.wikimedia.org/w/api.php?'
    name = cap = ''
    r = get_json(api + urllib.parse.urlencode({'action': 'expandtemplates', 'format': 'json', 'prop': 'wikitext', 'text': f'{{{{Potd/{day}}}}}'}))
    name = (((r or {}).get('expandtemplates') or {}).get('wikitext') or '').strip()
    if not name or '{' in name or '\n' in name or len(name) > 240: return None
    if f'potd-{day}' in avoid: return None
    r = get_json(api + urllib.parse.urlencode({'action': 'expandtemplates', 'format': 'json', 'prop': 'wikitext', 'text': f'{{{{Potd/{day} (en)}}}}'}))
    cap = plain(wiki_clean(((r or {}).get('expandtemplates') or {}).get('wikitext') or ''), 700)
    r = get_json(api + urllib.parse.urlencode({'action': 'query', 'format': 'json', 'titles': 'File:' + name, 'prop': 'imageinfo',
                                               'iiprop': 'url|extmetadata|mime', 'iiurlwidth': ARTS_PX}))
    pages = list((((r or {}).get('query') or {}).get('pages') or {}).values())
    ii = ((pages[0] if pages else {}).get('imageinfo') or [{}])[0]
    if not ii.get('thumburl') or ii.get('mime') not in ('image/jpeg', 'image/png', 'image/webp'): return None
    md = {k: plain(wiki_clean(str((v or {}).get('value') or ''))) for k, v in (ii.get('extmetadata') or {}).items()}
    lic = md.get('LicenseShortName') or 'giấy phép xem tại nguồn'
    artist = md.get('Artist') or ''
    it = {'id': f'potd-{day}', 'kind': 'photo', 'src': 'commons', 'title': re.sub(r'\.(jpe?g|png|webp|tiff?)$', '', name, flags=re.I).replace('_', ' ')[:160],
          'maker': artist[:120], 'year': (md.get('DateTimeOriginal') or '')[:40], 'place': 'Wikimedia Commons · Ảnh của ngày',
          'img': ii['thumburl'], 'full': ii.get('url') or ii['thumburl'], 'url': ii.get('descriptionurl') or '',
          'rights': f'{lic}' + (f' · {artist[:80]}' if artist else '') + ' — Wikimedia Commons (ghi nguồn khi dùng lại)',
          'en': cap or plain(md.get('ImageDescription') or '', 700)}
    return it if localize(it) else None

def art_pick(kind, region, rnd, avoid, day=''):
    if kind == 'photo' and day:
        it = potd_pick(day, avoid)
        if it: return it
    if kind == 'architecture':
        return archdaily_pick(avoid) or aic_pick('architecture', rnd, avoid)
    for pick in (lambda: cma_pick(kind, rnd, avoid, region), lambda: aic_pick(kind, rnd, avoid) if kind in AIC_TYPE else None, lambda: met_pick(kind, rnd, avoid)):
        it = pick()
        if it: return it
    return None

def arts():
    """6 tác phẩm mỗi ngày: 2 hội hoạ (phương Tây / châu Á – Hồi giáo), nhiếp ảnh, điêu khắc, đồ hoạ (tranh in, khắc gỗ…), kiến trúc.
    Hoàn toàn tự động (không dùng Claude): Cleveland Museum of Art (CC0), ArchDaily; phần tiếng Việt dịch bằng Google Translate."""
    now = datetime.now(VN)
    if now.hour < ARTS_FROM and '--arts' not in sys.argv: return
    day = now.strftime('%Y-%m-%d'); prev = (now - timedelta(days=1)).strftime('%Y-%m-%d')
    path = f'{ARTS_DIR}/{day}.json'
    d = load(path) or {'date': day, 'made': now.strftime('%Y-%m-%dT%H:%M:%S+07:00'), 'by': 'studio-sync', 'items': []}
    old = load(f'{ARTS_DIR}/{prev}.json') or {}
    avoid = {x.get('id') for x in (old.get('items') or []) + d['items']}
    dirty = False
    # ảnh còn là đường dẫn ngoài: tải về kho; không tải được thì bỏ mục đó để chọn lại
    keep = []
    for it in d['items']:
        if (it.get('img') or '').startswith('http') and not localize(it):
            print('arts bỏ', it.get('id'), '(không tải được ảnh)'); dirty = True; continue
        keep.append(it)
    d['items'] = keep
    # bổ sung cho đủ 6 ô
    have = [it.get('kind') for it in d['items']]
    for n, (kind, region) in enumerate(ARTS_SLOTS):
        need = sum(1 for k, _ in ARTS_SLOTS[:n + 1] if k == kind)
        if have.count(kind) >= need: continue
        it = art_pick(kind, region, random.Random(f'{day}-{kind}-{region}-{len(d["items"])}'), avoid, day)
        print('arts', kind, region or '', (it or {}).get('id'), (it or {}).get('title', '')[:60])
        if it: d['items'].append(it); have.append(kind); avoid.add(it['id']); dirty = True
    order = {k: i for i, (k, _) in enumerate(ARTS_SLOTS)}
    d['items'].sort(key=lambda x: order.get(x.get('kind'), 9))
    for it in d['items']:
        if it.get('src') == 'archdaily' and not it.get('meta'):
            it['year'], it['place'] = archdaily_meta(it.get('url', '')); it['meta'] = 1; dirty = True
        if vi_fill(it): dirty = True
    if dirty and len(d['items']) >= 3:
        d['made'] = now.strftime('%Y-%m-%dT%H:%M:%S+07:00'); save(path, d)
    # không lưu lịch sử: chỉ giữ hôm nay và hôm qua (cả ảnh)
    if os.path.exists(path) and os.path.isdir(ARTS_DIR):
        keepimg = set()
        for fn in os.listdir(ARTS_DIR):
            if not fn.endswith('.json'): continue
            if fn[:-5] not in (day, prev):
                os.remove(f'{ARTS_DIR}/{fn}'); changed.append(f'{ARTS_DIR}/{fn}'); continue
            keepimg |= {x.get('img', '')[4:] for x in (load(f'{ARTS_DIR}/{fn}') or {}).get('items') or [] if (x.get('img') or '').startswith('img/')}
        if os.path.isdir(ARTS_IMG):
            for fn in os.listdir(ARTS_IMG):
                if fn not in keepimg: os.remove(f'{ARTS_IMG}/{fn}'); changed.append(f'{ARTS_IMG}/{fn}')


def git(*a): return subprocess.run(['git', *a], capture_output=True, text=True)

def push(msg):
    git('config', 'user.name', 'github-actions[bot]')
    git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com')
    git('add', *changed)
    r = git('commit', '-m', msg)
    if r.returncode != 0: print(r.stdout, r.stderr); return
    for i in range(4):
        r = git('push', 'origin', 'HEAD:main')
        if r.returncode == 0: break
        print('push main lỗi, thử lại', r.stderr.strip()[-300:])
        git('fetch', '--depth=200', 'origin', 'main')
        rb = git('rebase', 'origin/main')
        if rb.returncode != 0: print(rb.stderr[-300:]); git('rebase', '--abort'); sys.exit(1)
        time.sleep(3 + i * 3)
    else:
        sys.exit(1)
    r = git('push', 'origin', 'HEAD:gh-pages')
    if r.returncode != 0: print('push gh-pages lỗi', r.stderr.strip()[-300:])

def main():
    try: letterboxd()
    except Exception as e: print('Letterboxd lỗi', repr(e)[:300])
    if HEAVY:
        try: music()
        except Exception as e: print('Nhạc mới lỗi', repr(e)[:300])
        try: charts()
        except Exception as e: print('Bảng xếp hạng lỗi', repr(e)[:300])
        try: release_sync()
        except Exception as e: print('Album phát hành lỗi', repr(e)[:300])
        try: feeds()
        except Exception as e: print('Tạp chí lỗi', repr(e)[:300])
    try: arts()
    except Exception as e: print('Arts lỗi', repr(e)[:300])
    if not changed: return
    parts = (['Letterboxd'] if LB_OUT in changed else []) + (['nhạc mới'] if MUSIC_OUT in changed else []) + (['bảng xếp hạng'] if CHARTS_OUT in changed else []) + (['album phát hành'] if RELEASES_OUT in changed else []) \
        + (['tạp chí'] if FEEDS_OUT in changed else []) + (['arts'] if any(c.startswith(ARTS_DIR) for c in changed) else [])
    msg = 'Studio: cập nhật ' + ' + '.join(parts)
    if os.environ.get('GITHUB_ACTIONS'): print(f'::notice title=studio-sync::{msg}')
    if not DRY: push(msg)

if __name__ == '__main__':
    main()
