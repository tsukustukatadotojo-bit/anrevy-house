#!/usr/bin/env python3
"""Studio · ◷ Event — sự kiện nghệ thuật ở Hà Nội (triển lãm, hoà nhạc, kịch & múa, hội thảo, talkshow, phim…)
CHỈ trong những ngày Vy về Phúc Yên.

Vy đánh dấu ngày về trong Studio (START → ◷ Event); Studio gửi lịch đó lên máy chủ chuyển tin MQTT
(tin giữ lại, chủ đề anrevy-house-9q2/trips/v1). Mỗi sáng bot này đọc lịch:
  - không có chuyến về nào bắt đầu trong 14 ngày tới (hoặc đang ở nhà) → thoát, không tải gì;
  - có → đọc lịch sự kiện của Hanoi Grapevine (trang tổng hợp sự kiện nghệ thuật Hà Nội) cho các tháng đó,
    giữ sự kiện ở Hà Nội rơi vào đúng những ngày về, ghi studio/data/events.json.
Không dùng AI.
"""
import html, json, os, re, subprocess, sys, time, urllib.parse, urllib.request
from datetime import date, datetime, timedelta, timezone

OUT = 'studio/data/events.json'
TOPIC = 'anrevy-house-9q2/trips/v1'
DEFAULT_BROKERS = 'tcp://broker.emqx.io:1883,tcp://broker.hivemq.com:1883,tcp://test.mosquitto.org:1883'
VN = timezone(timedelta(hours=7))
LEAD = 14
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
DRY = '--dry' in sys.argv
GV = 'https://hanoigrapevine.com'
MON = {m: i for i, m in enumerate(['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], 1)}
CAT = [  # (từ khoá trong đường dẫn chuyên mục, loại trong Studio)
    ('art', 'triển lãm'), ('photo-film-video', 'phim & ảnh'), ('music', 'hoà nhạc'), ('theater-dance', 'kịch & múa'),
    ('talks', 'hội thảo · talkshow'), ('literature', 'hội thảo · talkshow'), ('workshop', 'workshop'), ('festival', 'lễ hội'),
]


def fetch(url, tries=2):
    for i in range(tries):
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'text/html,*/*', 'Accept-Language': 'en-US,en;q=0.9,vi;q=0.8'}), timeout=30)
            return r.read().decode('utf-8', 'ignore')
        except Exception as e:
            print('lỗi tải', url, repr(e)[:160]); time.sleep(2 + i * 3)
    return None


def load(p, d=None):
    try: return json.load(open(p, encoding='utf-8'))
    except Exception: return d


# ---------------- lịch ngày về (từ Studio, qua MQTT) ----------------
def read_trips():
    try:
        import paho.mqtt.client as mqtt
        from paho.mqtt.enums import CallbackAPIVersion
    except ImportError:
        print('thiếu paho-mqtt'); return None
    got = {}
    for url in [u.strip() for u in os.environ.get('BROKERS', DEFAULT_BROKERS).split(',') if u.strip()]:
        proto, rest = url.split('://', 1); host, port = rest.split(':', 1)
        try:
            c = mqtt.Client(CallbackAPIVersion.VERSION2, client_id='anrevy-events-' + str(int(time.time() * 1000) % 10**8))
            def on_msg(cl, u, m, url=url):
                if m.retain and m.payload: got[url] = bytes(m.payload)
            c.on_message = on_msg
            c.connect(host, int(port), 30); c.loop_start(); c.subscribe(TOPIC, 1)
            time.sleep(6); c.loop_stop(); c.disconnect()
        except Exception as e:
            print('không đọc được', url, repr(e)[:120])
    best = None
    for raw in got.values():
        try: j = json.loads(raw.decode('utf-8'))
        except Exception: continue
        if isinstance(j, dict) and isinstance(j.get('trips'), list) and (not best or j.get('at', 0) > best.get('at', 0)): best = j
    if not best: return None
    trips = []
    for t in best['trips'][:24]:
        try:
            a, b = date.fromisoformat(t['from']), date.fromisoformat(t.get('to') or t['from'])
            if b >= a: trips.append((a, b))
        except Exception: pass
    return trips


# ---------------- Hanoi Grapevine ----------------
def parse_gcal(href):
    q = urllib.parse.parse_qs(urllib.parse.urlparse(html.unescape(href)).query)
    d = (q.get('dates') or [''])[0]
    m = re.match(r'(\d{8})(?:T(\d{4})\d*(Z?))?/(\d{8})', d)
    if not m: return None
    a = datetime.strptime(m.group(1), '%Y%m%d').date(); b = datetime.strptime(m.group(4), '%Y%m%d').date()
    tm = ''
    if m.group(2):
        st = datetime.strptime(m.group(1) + m.group(2), '%Y%m%d%H%M')
        if m.group(3): st = st + timedelta(hours=7); a = st.date()                # giờ UTC → giờ Việt Nam
        tm = st.strftime('%H:%M')
    elif b > a: b -= timedelta(days=1)                                          # cả ngày: ngày kết thúc là hôm sau
    return {'t': (q.get('text') or [''])[0].strip(), 'from': a.isoformat(), 'to': max(a, b).isoformat(), 'time': tm,
            'venue': (q.get('location') or [''])[0].strip()}


def date_text(s, year_hint):
    """'24 Dec 2026' · '18 Dec 2026 - 24 Jan 2027' · 'Thu, 1 Oct – 31 Dec' → (từ, đến)"""
    s = re.sub(r'[A-Z][a-z]{2},\s*', '', s)
    parts = re.findall(r'(\d{1,2})\s+([A-Z][a-z]{2})[a-z]*\.?(?:\s+(\d{4}))?', s)
    if not parts: return None
    ds = []
    for d, mo, y in parts[:2]:
        if mo.lower()[:3] not in MON: return None
        ds.append([int(d), MON[mo.lower()[:3]], int(y) if y else None])
    if len(ds) == 1: ds.append(ds[0][:])
    if ds[1][2] is None: ds[1][2] = ds[0][2] or year_hint
    if ds[0][2] is None: ds[0][2] = ds[1][2] if ds[0][1] <= ds[1][1] else ds[1][2] - 1
    try: return date(ds[0][2], ds[0][1], ds[0][0]), date(ds[1][2], ds[1][1], ds[1][0])
    except ValueError: return None


def page_info(url):
    b = fetch(url)
    if not b: return {}
    og = re.search(r'<meta[^>]+property="og:image"[^>]+content="([^"]+)"', b)
    cats = re.findall(r'/category/event-listings/([a-z-]+)/', b)
    cat = next((v for k, v in CAT for c in cats if k in c), 'khác')
    # dòng ngày / địa điểm ngay dưới tiêu đề
    head = re.sub(r'<[^>]+>', ' ', b[b.find('<h1'):b.find('<h1') + 4000] if '<h1' in b else '')
    head = html.unescape(re.sub(r'\s+', ' ', head))
    return {'img': html.unescape(og.group(1)) if og else '', 'cat': cat, 'head': head[:600]}


def grapevine(months):
    out = {}
    for y, m in months:
        b = fetch(f'{GV}/calendar/{y}/{m:02d}/')
        if not b: continue
        # 1) mỗi sự kiện có nút "Add to Google Calendar" chứa sẵn tên, ngày, giờ, địa điểm
        for mm in re.finditer(r'href="(https?://(?:www\.)?(?:google\.com/calendar|calendar\.google\.com)/[^"]*action=TEMPLATE[^"]*)"', b):
            ev = parse_gcal(mm.group(1))
            if not ev or not ev['t']: continue
            before = b[max(0, mm.start() - 6000):mm.start()]
            links = re.findall(r'href="(https://hanoigrapevine\.com/\d{4}/\d{2}/[a-z0-9-]+/)"', before)
            ev['url'] = links[-1] if links else ''
            imgs = re.findall(r'src="(https://hanoigrapevine\.com/wp-content/uploads/[^"]+)"', before)
            ev['img'] = imgs[-1] if imgs else ''
            out[ev['url'] or ev['t']] = ev
        # 2) không có nút lịch → đọc từng trang sự kiện trong tháng
        if not out:
            for u in list(dict.fromkeys(re.findall(r'href="(https://hanoigrapevine\.com/\d{4}/\d{2}/[a-z0-9-]+/)"', b)))[:80]:
                info = page_info(u); time.sleep(.4)
                rng = date_text(info.get('head', ''), y)
                if not rng: continue
                t = re.search(r'<a[^>]+href="' + re.escape(u) + r'"[^>]*>([^<]{3,200})</a>', b)
                out[u] = {'t': html.unescape(t.group(1)).strip() if t else u.rstrip('/').rsplit('/', 1)[-1].replace('-', ' '),
                          'from': rng[0].isoformat(), 'to': rng[1].isoformat(), 'time': '', 'venue': info.get('head', '')[:120],
                          'url': u, 'img': info.get('img', ''), 'cat': info.get('cat', 'khác')}
        time.sleep(.8)
    return list(out.values())


def git(*a): return subprocess.run(['git', *a], capture_output=True, text=True)


def push(msg):
    git('config', 'user.name', 'github-actions[bot]'); git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com')
    git('add', OUT); r = git('commit', '-m', msg)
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
    today = datetime.now(VN).date()
    trips = read_trips()
    if trips is None:
        old = load(OUT, {}) or {}
        trips = [(date.fromisoformat(t['from']), date.fromisoformat(t['to'])) for t in old.get('trips', [])]
        print('không đọc được lịch ngày về từ máy chủ chuyển tin, dùng lịch đã lưu:', len(trips))
    active = [(a, b) for a, b in trips if b >= today and a - timedelta(days=LEAD) <= today]
    if not active:
        print('không có chuyến về nào trong', LEAD, 'ngày tới → không cập nhật'); return
    months = sorted({(d.year, d.month) for a, b in active for d in (a + timedelta(days=i) for i in range((b - a).days + 1))})
    evs = grapevine(months)
    print('đọc được', len(evs), 'sự kiện từ Hanoi Grapevine')
    keep = []
    for ev in evs:
        a, b = date.fromisoformat(ev['from']), date.fromisoformat(ev['to'])
        if re.search(r'\b(HCMC|Ho Chi Minh|Saigon|Sài Gòn|Hồ Chí Minh|Đà Nẵng|Da Nang|Huế|Hue)\b', ev.get('venue', ''), re.I): continue
        hit = [(x, y) for x, y in active if a <= y and b >= x]
        if not hit: continue
        if 'cat' not in ev:
            info = page_info(ev['url']) if ev.get('url') else {}
            ev['cat'] = info.get('cat', 'khác'); ev['img'] = ev.get('img') or info.get('img', ''); time.sleep(.4)
        ev['src'] = 'Hanoi Grapevine'
        ev['id'] = re.sub(r'[^a-z0-9]+', '-', (ev.get('url') or ev['t']).lower())[-60:].strip('-')
        keep.append(ev)
    keep.sort(key=lambda e: (e['from'], e.get('time', '')))
    data = {'updated': datetime.now(VN).isoformat(timespec='seconds'),
            'trips': [{'from': a.isoformat(), 'to': b.isoformat()} for a, b in trips], 'items': keep}
    old = load(OUT, {}) or {}
    if old.get('items') == keep and old.get('trips') == data['trips']: print('không đổi'); return
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(data, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('giữ', len(keep), 'sự kiện trong ngày về')
    if not DRY: push('Studio: sự kiện Hà Nội cho ngày về')


if __name__ == '__main__':
    main()
