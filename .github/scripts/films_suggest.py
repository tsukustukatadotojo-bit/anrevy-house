#!/usr/bin/env python3
"""Studio · Letterboxd → ✧ Đề xuất: mỗi sáng chọn 12 phim CHƯA có trong watchlist và CHƯA xem,
lấy một khung hình (backdrop) của từng phim, tách bảng màu, ghi đạo diễn / quay phim / tagline.

Không dùng AI, không cần key. Có TMDB_KEY (tuỳ chọn, secret của repo) thì lấy thêm 3 khung hình mỗi phim.
Ghi:  studio/data/films/suggest.json        bộ của hôm nay
      studio/data/films/history.json        các phim đã từng đề xuất (để không lặp)
      studio/data/films/img/<slug>.jpg      ảnh nhỏ 640px của bộ hôm nay (cùng tên miền → Studio phân tích được góc máy)
"""
import html, io, json, os, random, re, subprocess, sys, time, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone

OUT_DIR = 'studio/data/films'
OUT = f'{OUT_DIR}/suggest.json'
HIST = f'{OUT_DIR}/history.json'
IMG = f'{OUT_DIR}/img'
LB_OUT = 'studio/data/letterboxd.json'
N = 12
VN = timezone(timedelta(hours=7))
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
DRY = '--dry' in sys.argv
FORCE = '--force' in sys.argv or os.environ.get('GITHUB_EVENT_NAME') == 'workflow_dispatch'

# nguồn phim: danh sách kinh điển + phim đang được xem nhiều + phim điểm cao (mỗi ngày bốc ngẫu nhiên vài trang)
SOURCES = [
    ('https://letterboxd.com/dave/list/official-top-250-narrative-feature-films/page/{p}/', 3),
    ('https://letterboxd.com/films/ajax/popular/this/week/page/{p}/', 3),
    ('https://letterboxd.com/films/ajax/popular/this/year/page/{p}/', 5),
    ('https://letterboxd.com/films/ajax/by/rating/page/{p}/', 12),
    ('https://letterboxd.com/films/ajax/popular/this/year/language/korean/page/{p}/', 2),
    ('https://letterboxd.com/films/ajax/popular/this/year/language/french/page/{p}/', 2),
    ('https://letterboxd.com/films/ajax/popular/this/year/language/japanese/page/{p}/', 2),
    ('https://letterboxd.com/films/ajax/popular/this/year/language/chinese/page/{p}/', 2),
    ('https://letterboxd.com/films/ajax/by/rating/decade/1970s/page/{p}/', 4),
    ('https://letterboxd.com/films/ajax/by/rating/decade/1990s/page/{p}/', 4),
    ('https://letterboxd.com/films/ajax/by/rating/decade/2010s/page/{p}/', 4),
]
changed = []


def fetch(url, accept='text/html,application/xhtml+xml', tries=2, binary=False):
    for i in range(tries):
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': accept, 'Accept-Language': 'en-US,en;q=0.9', 'Referer': 'https://letterboxd.com/'}), timeout=30)
            b = r.read()
            return b if binary else b.decode('utf-8', 'ignore')
        except Exception as e:
            print('lỗi tải', url, repr(e)[:160]); time.sleep(2 + i * 3)
    return None


def load(p, d=None):
    try: return json.load(open(p, encoding='utf-8'))
    except Exception: return d


def save(p, data):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as fh: json.dump(data, fh, ensure_ascii=False, indent=1)
    changed.append(p)


def meta(b, prop):
    m = re.search(r'<meta[^>]+(?:property|name)="' + re.escape(prop) + r'"[^>]+content="([^"]*)"', b) \
        or re.search(r'<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="' + re.escape(prop) + r'"', b)
    return html.unescape(m.group(1)).strip() if m else ''


def slugs_from(b):
    out = []
    for m in re.finditer(r'data-(?:item|film|target)-slug="([^"]+)"|data-target-link="/film/([^/"]+)/"|href="/film/([a-z0-9-]+)/"', b):
        s = m.group(1) or m.group(2) or m.group(3)
        if s and s not in out: out.append(s)
    return out


def film(slug):
    b = fetch(f'https://letterboxd.com/film/{slug}/')
    if not b: return None
    t = meta(b, 'og:title')
    my = re.match(r'(.*) \((\d{4})\)$', t)
    title, year = (my.group(1), my.group(2)) if my else (t, '')
    bd = None
    for pat in (r'data-backdrop="([^"]+)"', r'data-backdrop2x="([^"]+)"', r'class="backdrop[^"]*"[^>]*style="[^"]*url\(([^)]+)\)'):
        m = re.search(pat, b)
        if m: bd = html.unescape(m.group(1)).strip('\'"'); break
    if not bd or 'default' in bd: return None
    def people(role):
        return list(dict.fromkeys(html.unescape(n).strip() for n in re.findall(r'href="/' + role + r'/[^/"]+/"[^>]*>(?:<span[^>]*>)?([^<]+)<', b)))[:2]
    directors = people('director') or ([meta(b, 'twitter:data1')] if meta(b, 'twitter:label1').lower().startswith('direct') else [])
    tagline = re.search(r'<h4 class="tagline">(.*?)</h4>', b, re.S)
    rt = re.search(r'(\d+)&nbsp;mins', b)
    rating = re.match(r'([\d.]+)', meta(b, 'twitter:data2') or '')
    tmdb = re.search(r'data-tmdb-id="(\d+)"', b)
    return {
        's': slug, 't': title, 'y': year,
        'dir': directors, 'dop': people('cinematography'),
        'tag': html.unescape(re.sub(r'<[^>]+>', '', tagline.group(1))).strip() if tagline else '',
        'desc': meta(b, 'og:description')[:420],
        'min': int(rt.group(1)) if rt else None,
        'genres': list(dict.fromkeys(re.findall(r'href="/films/genre/([a-z-]+)/"', b)))[:3],
        'country': list(dict.fromkeys(re.findall(r'href="/films/country/([a-z-]+)/"', b)))[:2],
        'lang': (re.findall(r'href="/films/language/([a-z-]+)/"', b) or [''])[0],
        'avg': float(rating.group(1)) if rating else None,
        'tmdb': tmdb.group(1) if tmdb else '',
        'bd': bd,
    }


def palette(im, k=6):
    from PIL import Image
    sm = im.convert('RGB').resize((160, 90))
    q = sm.quantize(colors=k, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette()[:k * 3]
    counts = sorted(q.getcolors(), reverse=True)
    tot = sum(c for c, _ in counts) or 1
    out = []
    for c, idx in counts:
        r, g, bl = pal[idx * 3: idx * 3 + 3]
        out.append(['#%02x%02x%02x' % (r, g, bl), round(c / tot, 3)])
    return out


def localize(it):
    from PIL import Image
    raw = fetch(it['bd'], 'image/*', binary=True)
    if not raw: return False
    try:
        im = Image.open(io.BytesIO(raw)); im.load()
        it['pal'] = palette(im)
        im = im.convert('RGB'); im.thumbnail((640, 640))
        os.makedirs(IMG, exist_ok=True)
        p = f"{IMG}/{it['s']}.jpg"; im.save(p, 'JPEG', quality=80); changed.append(p)
        it['img'] = f"films/img/{it['s']}.jpg"; it['w'], it['h'] = im.size
        return True
    except Exception as e:
        print('ảnh lỗi', it['s'], repr(e)[:120]); return False


def tmdb_more(it):
    key = os.environ.get('TMDB_KEY', '').strip()
    if not key or not it.get('tmdb'): return
    raw = fetch(f"https://api.themoviedb.org/3/movie/{it['tmdb']}/images?include_image_language=null&api_key={urllib.parse.quote(key)}", 'application/json', tries=1)
    try: bds = json.loads(raw).get('backdrops', []) if raw else []
    except ValueError: bds = []
    bds.sort(key=lambda x: -(x.get('vote_count') or 0))
    it['more'] = ['https://image.tmdb.org/t/p/w780' + x['file_path'] for x in bds[1:4] if x.get('file_path')]


def git(*a): return subprocess.run(['git', *a], capture_output=True, text=True)


def push(msg):
    git('config', 'user.name', 'github-actions[bot]'); git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com')
    git('add', '-A', OUT_DIR); r = git('commit', '-m', msg)
    if r.returncode != 0: print(r.stdout, r.stderr); return
    for i in range(4):
        r = git('push', 'origin', 'HEAD:main')
        if r.returncode == 0: break
        git('fetch', '--depth=200', 'origin', 'main')
        if git('rebase', 'origin/main').returncode != 0: git('rebase', '--abort'); sys.exit(1)
        time.sleep(3 + i * 3)
    else: sys.exit(1)
    r = git('push', 'origin', 'HEAD:gh-pages')
    if r.returncode != 0: print('push gh-pages lỗi', r.stderr.strip()[-300:])


def main():
    today = datetime.now(VN).strftime('%Y-%m-%d')
    cur = load(OUT, {}) or {}
    if cur.get('date') == today and len(cur.get('items', [])) >= N and not FORCE:
        print('hôm nay đã có đề xuất'); return
    lb = load(LB_OUT, {}) or {}
    skip = {x.get('s') for x in ((lb.get('watchlist') or {}).get('items') or [])} | {x.get('s') for x in ((lb.get('films') or {}).get('items') or [])}
    hist = load(HIST, {'items': []}) or {'items': []}
    skip |= {h['s'] for h in hist.get('items', [])}
    rnd = random.Random(today)
    srcs = SOURCES[:]; rnd.shuffle(srcs)
    pool = []
    for tpl, maxp in srcs:
        b = fetch(tpl.format(p=rnd.randint(1, maxp)))
        if not b: continue
        got = [s for s in slugs_from(b) if s not in skip and s not in pool]
        rnd.shuffle(got); pool += got[:6]
        time.sleep(.6)
        if len(pool) >= N * 3: break
    print('ứng viên', len(pool))
    items = []
    for s in pool:
        if len(items) >= N: break
        it = film(s); time.sleep(.5)
        if not it: continue
        if not localize(it): continue
        tmdb_more(it)
        items.append(it)
    if not items: print('không lấy được phim nào, giữ bộ cũ'); return
    # dọn ảnh của bộ cũ (chỉ giữ bộ hôm nay)
    keep = {f"{it['s']}.jpg" for it in items}
    if os.path.isdir(IMG):
        for f in os.listdir(IMG):
            if f not in keep:
                os.remove(os.path.join(IMG, f)); changed.append(f'{IMG}/{f}')
    save(OUT, {'date': today, 'made': datetime.now(VN).isoformat(timespec='seconds'), 'items': items,
               'credit': 'Khung hình & thông tin: Letterboxd' + (' · TMDB' if os.environ.get('TMDB_KEY') else '')})
    hist['items'] = (hist.get('items', []) + [{'s': it['s'], 'd': today} for it in items])[-3000:]
    save(HIST, hist)
    print('đề xuất', len(items), 'phim:', ', '.join(it['t'] for it in items))
    if not DRY: push(f'Studio: đề xuất phim {today}')


if __name__ == '__main__':
    main()
