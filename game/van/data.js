/* VAN · dữ liệu cố định của xe
   - STATIONS_VAN: các đài "Trong xe" phát thẳng trong radio của xe (luồng mp3/aac/hls trực tiếp hoặc YouTube live).
   - COUNTRIES: các tab quốc gia; danh sách đài lấy tự động từ Radio Browser (radio-browser.info, miễn phí, cộng đồng cập nhật).
   - SHELF_EXTRA: trang nghe radio/nhạc trên thế giới KHÔNG phát nhúng được → cất thành băng đĩa trên kệ.
   - STREAM_MAP: link trong links.json (room "van") mà có luồng phát được → tự lên radio thay vì lên kệ.
   Muốn thêm đài: thêm một dòng vào STATIONS_VAN, hoặc bấm "＋ Thêm đài" ngay trong xe (lưu trên máy). */

export const STATIONS_VAN = [
  // giữ đài của xe mẫu
  { name: 'Late night lo-fi', tags: 'lofi · beats to relax', yt: 'jfKfPfyJRdk', country: 'YouTube live' },
  { name: 'Synthwave lo-fi', tags: 'synthwave · chill', yt: '4xDzrJKXOOY', country: 'YouTube live' },
  // từ Cassette Wall
  { name: 'Nightwave Plaza', tags: 'vaporwave · future funk', url: 'https://radio.plaza.one/mp3', country: 'Cassette Wall' },
  { name: 'Nightride FM', tags: 'synthwave 24/7', url: 'https://stream.nightride.fm/nightride.mp3', country: 'Cassette Wall' },
  { name: 'Chillsynth FM', tags: 'chill synth', url: 'https://stream.nightride.fm/chillsynth.mp3', country: 'Nightride' },
  { name: 'Datawave FM', tags: 'ambient synth', url: 'https://stream.nightride.fm/datawave.mp3', country: 'Nightride' },
  { name: 'Rekt Network', tags: 'cyberpunk · darksynth', url: 'https://stream.nightride.fm/rekt.mp3', country: 'Cassette Wall' },
  { name: 'SomaFM · Groove Salad', tags: 'ambient · downtempo', url: 'https://ice2.somafm.com/groovesalad-128-mp3', country: 'SomaFM' },
  { name: 'SomaFM · Drone Zone', tags: 'ambient không lời', url: 'https://ice2.somafm.com/dronezone-128-mp3', country: 'SomaFM' },
  { name: 'SomaFM · Lush', tags: 'giọng nữ · electronica', url: 'https://ice2.somafm.com/lush-128-mp3', country: 'SomaFM' },
  { name: 'SomaFM · Secret Agent', tags: 'lounge · spy jazz', url: 'https://ice2.somafm.com/secretagent-128-mp3', country: 'SomaFM' },
  { name: 'SomaFM · Deep Space One', tags: 'space ambient', url: 'https://ice2.somafm.com/deepspaceone-128-mp3', country: 'SomaFM' },
  { name: 'SomaFM · Fluid', tags: 'instrumental hiphop', url: 'https://ice2.somafm.com/fluid-128-mp3', country: 'SomaFM' },
  { name: 'SomaFM · Vaporwaves', tags: 'vaporwave', url: 'https://ice2.somafm.com/vaporwaves-128-mp3', country: 'SomaFM' },
  { name: 'SomaFM · Bossa Beyond', tags: 'bossa nova', url: 'https://ice2.somafm.com/bossa-128-mp3', country: 'SomaFM' },
  { name: 'SomaFM · Underground 80s', tags: 'new wave · synthpop', url: 'https://ice2.somafm.com/u80s-128-mp3', country: 'SomaFM' },
  { name: 'SomaFM · Indie Pop Rocks', tags: 'indie pop', url: 'https://ice2.somafm.com/indiepop-128-mp3', country: 'SomaFM' },
  { name: 'SomaFM · DEF CON', tags: 'electronic · hacker', url: 'https://ice2.somafm.com/defcon-128-mp3', country: 'SomaFM' },
  // thêm: các đài nổi tiếng thế giới có luồng HTTPS mở
  { name: 'FIP', tags: 'eclectic · Pháp', url: 'https://icecast.radiofrance.fr/fip-hifi.aac', country: 'France' },
  { name: 'Radio Paradise', tags: 'eclectic · không quảng cáo', url: 'https://stream.radioparadise.com/aac-128', country: 'USA' },
  { name: 'KEXP 90.3 Seattle', tags: 'indie · alternative', url: 'https://kexp.streamguys1.com/kexp160.aac', country: 'USA' },
  { name: 'NTS 1', tags: 'underground · London', url: 'https://stream-relay-geo.ntslive.net/stream', country: 'UK' },
  { name: 'NTS 2', tags: 'underground · London', url: 'https://stream-relay-geo.ntslive.net/stream2', country: 'UK' }
];

// tab quốc gia (ưu tiên: Trung, Nhật, Hàn, nước nói tiếng Anh, Nga, Ý, Pháp, Đức, Việt Nam) + Malaysia như xe mẫu
export const COUNTRIES = [
  { code: 'VN', label: '🇻🇳 Việt Nam' },
  { code: 'CN', label: '🇨🇳 中国' },
  { code: 'TW', label: '🇹🇼 台灣' },
  { code: 'HK', label: '🇭🇰 香港' },
  { code: 'JP', label: '🇯🇵 日本' },
  { code: 'KR', label: '🇰🇷 한국' },
  { code: 'US', label: '🇺🇸 USA' },
  { code: 'GB', label: '🇬🇧 UK' },
  { code: 'AU', label: '🇦🇺 Australia' },
  { code: 'CA', label: '🇨🇦 Canada' },
  { code: 'IE', label: '🇮🇪 Ireland' },
  { code: 'NZ', label: '🇳🇿 New Zealand' },
  { code: 'RU', label: '🇷🇺 Россия' },
  { code: 'IT', label: '🇮🇹 Italia' },
  { code: 'FR', label: '🇫🇷 France' },
  { code: 'DE', label: '🇩🇪 Deutschland' },
  { code: 'MY', label: '🇲🇾 Malaysia' }
];

// trang radio/nhạc không nhúng phát được → lên kệ (kind: radio = đĩa than, music = băng cassette, tv = băng VHS)
export const SHELF_EXTRA = [
  { name: 'BBC Sounds', desc: 'Toàn bộ đài BBC (Anh): Radio 1–6, World Service', url: 'https://www.bbc.co.uk/sounds', kind: 'radio' },
  { name: 'NHK らじる★らじる', desc: 'Radio NHK Nhật Bản: R1, R2, FM', url: 'https://www.nhk.or.jp/radio/', kind: 'radio' },
  { name: 'radiko', desc: 'Nghe radio thương mại Nhật Bản', url: 'https://radiko.jp/', kind: 'radio' },
  { name: 'KBS 콩', desc: 'Radio KBS Hàn Quốc: Cool FM, Classic FM…', url: 'https://kong.kbs.co.kr/', kind: 'radio' },
  { name: '云听 · 中国广播', desc: 'Đài phát thanh quốc gia Trung Quốc', url: 'https://www.radio.cn/', kind: 'radio' },
  { name: '蜻蜓FM', desc: 'Nghe hàng nghìn đài FM Trung Quốc', url: 'https://www.qingting.fm/', kind: 'radio' },
  { name: 'VOV Live', desc: 'Đài Tiếng nói Việt Nam: VOV1–VOV6, VOV Giao thông', url: 'https://vovlive.vn/', kind: 'radio' },
  { name: 'Radio France', desc: 'France Inter, France Culture, FIP, Mouv…', url: 'https://www.radiofrance.fr/', kind: 'radio' },
  { name: 'ARD Audiothek', desc: 'Radio & podcast công cộng Đức', url: 'https://www.ardaudiothek.de/', kind: 'radio' },
  { name: 'RaiPlay Sound', desc: 'Radio Rai 1, 2, 3 của Ý', url: 'https://www.raiplaysound.it/', kind: 'radio' },
  { name: '101.ru', desc: 'Hàng trăm kênh radio online của Nga', url: 'https://101.ru/', kind: 'radio' },
  { name: 'ABC listen', desc: 'Radio công cộng Úc', url: 'https://www.abc.net.au/listen', kind: 'radio' },
  { name: 'CBC Listen', desc: 'Radio công cộng Canada', url: 'https://www.cbc.ca/listen', kind: 'radio' },
  { name: 'TuneIn', desc: 'Kho radio toàn cầu', url: 'https://tunein.com/', kind: 'radio' },
  { name: 'NTS Radio', desc: 'Lịch phát, kho mix của NTS (London)', url: 'https://www.nts.live/', kind: 'radio' }
];

// link trong links.json có luồng phát được → lên radio (khớp theo tên miền)
export const STREAM_MAP = {
  'plaza.one': 'Nightwave Plaza',
  'nightride.fm': 'Nightride FM',
  'rekt.network': 'Rekt Network',
  'somafm.com': 'SomaFM · Groove Salad'
};

// trang bị từ khoá nhặt nhầm (không phải trang nghe)
export const NOT_MUSIC = ['teachablemachine.withgoogle.com', 'fauux.neocities.org'];

// từ khoá để nhặt link nghe nhạc/radio ở các phòng khác lên kệ
export const MUSIC_WORDS = ['radio', ' fm', 'nhạc', 'music', 'lofi', 'âm thanh', 'sound', 'tiếng mưa', 'beat', 'opera', 'piano', 'playlist', 'giai điệu', 'mix'];
