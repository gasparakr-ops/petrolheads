/* Petrolheads – rodzinny dziennik napraw.
 *
 * Dane leżą w pliku dane.json w PRYWATNYM repozytorium GitHuba i są czytane / zapisywane
 * przez GitHub API (każde urządzenie ma własną kopię i kolejkę zmian, więc działa też offline).
 * Kod celowo nie używa nowszych funkcji niż Chrome 109 / Firefox 115 – to ostatnie wersje na Windows 7.
 */
(function () {
  'use strict';

  var APP_VERSION = '1.6.0'; // przy nowej wersji zmień też VERSION w sw.js
  var DEFAULT_REPO = 'gasparakr-ops/petrolheads-dane';
  var DATA_PATH = 'dane.json';
  var POLL_MS = 15000; // jak często sprawdzać zmiany innych osób, gdy aplikacja jest na ekranie
  var params = new URLSearchParams(location.search);
  var TEST_SEED = params.get('test'); // tryb testowy: dane z pliku, „serwer” w localStorage
  var TEST_DEV = TEST_SEED ? (params.get('dev') || '').replace(/[^\w-]/g, '') : ''; // udawane osobne urządzenie
  var NS = TEST_SEED ? 'ph.test.' + (TEST_DEV ? TEST_DEV + '.' : '') : 'ph.';
  var BG = '#0f1012';
  var SURFACE = '#18191c';
  var SURFACE_2 = '#212226';
  var ACCENT = '#DC2626'; // kolor aplikacji tam, gdzie nie ma koloru auta
  var DATE_WARN_DAYS = 30;

  var STATUSES = [
    { id: 'pilne', label: 'do kupienia i montażu z pośpiechem', color: '#FF0000' },
    { id: 'kup_montaz', label: 'do kupienia i montażu', color: '#FF9900' },
    { id: 'kup', label: 'do kupienia', color: '#FF00FF' },
    { id: 'montaz', label: 'do montażu', color: '#4A86E8' },
    { id: 'sprawdz', label: 'do sprawdzenia', color: '#00FFFF' },
    { id: 'bez_pospiechu', label: 'do kupienia i/lub montażu bez pośpiechu', color: '#FFFF00' },
    { id: 'zrobione', label: 'zrobione', color: '#6AA84F' }
  ];
  var KINDS = { car: 'Samochód', moto: 'Motocykl / skuter', tractor: 'Ciągnik / maszyna', trailer: 'Przyczepa', other: 'Inne' };
  var UNITS = { km: 'kilometry (km)', mth: 'motogodziny (mth)', none: 'bez licznika' };
  var PRESET_COLORS = ['#FF0000', '#FFFFFF', '#000000', '#00FF00', '#00FFFF', '#999999', '#666666', '#B7B7B7',
    '#1E5BC6', '#F2C200', '#7A1F2B', '#2E6B3A', '#FF9900', '#8B5A2B'];
  // ściąga na start – dopóki nikt jej nie zmieni; potem lista jest w danych dziennika (guideItems, guideLinks)
  var GUIDE = [
    ['Olej silnikowy i filtr oleju', '15 000 km'],
    ['Filtr powietrza', '15 000 km'],
    ['Filtr kabinowy', '15 000 km'],
    ['Filtr paliwa (w Dacii nie ma)', '30 000 km'],
    ['Filtr paliwa – Peugeot Boxer', '60 000 km'],
    ['Tarcze hamulcowe', '40 000–70 000 km (najpierw sprawdzić zużycie)'],
    ['Klocki hamulcowe', '30 000–60 000 km (najpierw sprawdzić zużycie)'],
    ['Rozrząd', '90 000–120 000 km'],
    ['Płyn hamulcowy', 'nie wiem czy się zmienia']
  ];
  var LINKS = [
    ['Autodoc – części', 'https://www.autodoc.pl/'],
    ['Inter Cars – filtry do Dacii Duster 1.0 TCe LPG', 'https://intercars.pl/oferta/filtry-6100000&type=dacia-duster-hm-1-0-tce-lpg-hmm6-hmmt-4491141720151919'],
    ['Autodoc Club – instrukcje i co ile wymieniać', 'https://club.autodoc.pl/manuals']
  ];

  /* ------------------------------------------------------------------ ikony */
  var ICONS = {
    back: '<path d="M15 18l-6-6 6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.1l-5.7 5.7a1.9 1.9 0 0 0 2.7 2.7l5.7-5.7a4 4 0 0 0 5.1-5.4l-2.5 2.5-2.4-.4-.4-2.4z"/>',
    alert: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    cal: '<rect x="3" y="4.5" width="18" height="17" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    sync: '<path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12A9 9 0 0 1 18.5 5.7L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
    shield: '<path d="M12 2.5l8 3v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    clip: '<rect x="4.5" y="4" width="15" height="17.5" rx="2.5"/><path d="M9 4V2.5h6V4M8.5 13l2.5 2.5 4.5-5"/>',
    cart: '<path d="M2 3h3l2.6 12h11L21 7H6"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/>'
  };
  function icon(n) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[n] + '</svg>';
  }
  var BRAND = '<svg class="brand-mark" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="13" fill="#1d1e22"/>' +
    '<path d="M11 33a14 14 0 1 1 26 0" fill="none" stroke="#e8382d" stroke-width="5" stroke-linecap="round"/>' +
    '<path d="M24 30l8-11" stroke="#f2f2f3" stroke-width="3.2" stroke-linecap="round"/><circle cx="24" cy="30" r="3.6" fill="#f2f2f3"/></svg>';

  /* ------------------------------------------------------------------ narzędzia */
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() { return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-5); }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayISO() { return isoOf(new Date()); }
  function nowISO() { return new Date().toISOString(); }
  function isFullDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function parseISO(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function daysUntil(iso) { return Math.round((parseISO(iso) - parseISO(todayISO())) / 86400000); }
  function addMonths(iso, n) {
    var d = parseISO(iso), day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + n);
    var last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return isoOf(d);
  }
  function fmtNum(n) {
    if (n == null || n === '' || isNaN(n)) return '—';
    return Number(n).toLocaleString('pl-PL', { maximumFractionDigits: 1 });
  }
  function fmtDate(s) {
    if (!s) return '—';
    if (/^\d{4}$/.test(s)) return s;
    if (/^\d{4}-\d{2}$/.test(s)) return s.slice(5) + '.' + s.slice(0, 4);
    if (!isFullDate(s)) return s;
    return s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4);
  }
  function fmtDateTime(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function parseNum(s) {
    if (s == null) return null;
    s = String(s).replace(/[\s\u00a0]/g, '').replace(',', '.').replace(/(km|mth)$/i, '');
    if (s === '') return null;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }
  function plural(n, one, few, many) {
    n = Math.abs(n);
    if (n === 1) return one;
    var d = n % 10, t = n % 100;
    return (d >= 2 && d <= 4 && (t < 12 || t > 14)) ? few : many;
  }
  function daysText(days) {
    if (days < 0) return 'termin minął ' + (-days) + ' ' + plural(-days, 'dzień', 'dni', 'dni') + ' temu';
    if (days === 0) return 'termin dziś';
    if (days === 1) return 'termin jutro';
    return 'za ' + days + ' ' + plural(days, 'dzień', 'dni', 'dni');
  }
  function summarize(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    n = n || 70;
    return s.length > n ? s.slice(0, n - 1).replace(/[ ,;:]+$/, '') + '…' : s;
  }

  /* ------------------------------------------------------------------ kolory pojazdów */
  function normHex(c) {
    c = String(c || '#888888').trim();
    if (!/^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(c)) return '#888888';
    c = c.replace('#', '');
    if (c.length === 3) c = c.split('').map(function (x) { return x + x; }).join('');
    return '#' + c.toUpperCase();
  }
  function hexToRgb(h) { var n = parseInt(normHex(h).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function lum(h) {
    var w = [0.2126, 0.7152, 0.0722];
    return hexToRgb(h).reduce(function (a, v, i) {
      v /= 255;
      return a + w[i] * (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    }, 0);
  }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function inkFor(c) { return contrast(c, '#FFFFFF') >= 3.5 ? '#FFFFFF' : '#0B0B0C'; }
  // kolor auta użyty do tekstu: rozjaśniany tylko tyle, żeby dał się wygodnie przeczytać (kontrast 4,5:1)
  function textFor(c) {
    if (lum(c) < 0.03) return '#D9D9DC';
    var rgb = hexToRgb(c), out = c;
    for (var t = 0.04; contrast(out, SURFACE_2) < 4.5 && t <= 1; t += 0.04) {
      out = '#' + rgb.map(function (v) { return ('0' + Math.round(v + (255 - v) * t).toString(16)).slice(-2); }).join('').toUpperCase();
    }
    return out;
  }
  function carVars(c) {
    c = normHex(c);
    var rgb = hexToRgb(c);
    var ring = contrast(c, SURFACE) < 1.6 ? 'rgba(255,255,255,.42)' : 'transparent';
    var soft = lum(c) < 0.03 ? 'rgba(255,255,255,.08)' : 'rgba(' + rgb.join(',') + ',.22)';
    return '--c:' + c + ';--c-ink:' + inkFor(c) + ';--c-text:' + textFor(c) + ';--c-ring:' + ring + ';--c-soft:' + soft;
  }

  /* ------------------------------------------------------------------ rozmiar ekranu */
  function mq(q) { return !!(window.matchMedia && window.matchMedia(q).matches); }
  function isPhone() { return !mq('(min-width: 600px)'); }
  function isWide() { return mq('(min-width: 1024px)'); } // dwie kolumny

  /* ------------------------------------------------------------------ pamięć lokalna */
  var store = {
    get: function (k, def) {
      try { var v = localStorage.getItem(NS + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; }
    },
    set: function (k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) { console.warn(e); } },
    del: function (k) { try { localStorage.removeItem(NS + k); } catch (e) { /* */ } }
  };

  var S = {
    cfg: store.get('cfg', null) || { token: '', repo: DEFAULT_REPO, who: '' },
    base: store.get('base', null),
    sha: store.get('sha', null),
    pending: store.get('pending', []),
    lastSync: store.get('lastSync', null),
    status: 'idle',
    error: null,
    missing: false,
    view: null,
    q: ''
  };
  if (TEST_SEED && !S.cfg.who) S.cfg.who = TEST_DEV || 'Test';
  // identyfikator tego urządzenia – żeby odróżnić własne zapisy od zmian z innych telefonów
  var DEVICE = store.get('device', null);
  if (!DEVICE) { DEVICE = uid(); store.set('device', DEVICE); }

  function persist() {
    store.set('base', S.base);
    store.set('sha', S.sha);
    store.set('pending', S.pending);
  }
  function saveCfg() { store.set('cfg', S.cfg); }
  function who() { var u = currentUser(); return (u && u.name) || (S.cfg.who || '').trim() || 'ktoś'; }
  function emptyData() { return { schema: 1, updatedAt: null, vehicles: [], entries: [], tasks: [], users: [] }; }
  function normalize(d) {
    d.vehicles = d.vehicles || [];
    d.entries = d.entries || [];
    d.tasks = d.tasks || [];
    d.users = d.users || [];
    return d;
  }
  // Ściąga jest wspólna dla całego dziennika. Identyfikatory listy startowej są stałe, żeby dwie osoby,
  // które zmienią ją jako pierwsze w tej samej chwili, zmieniały te same pozycje.
  function guideItems(d) {
    return Array.isArray(d.guide) ? d.guide : GUIDE.map(function (g, i) { return { id: 'g' + (i + 1), name: g[0], every: g[1] }; });
  }
  function guideLinks(d) {
    return Array.isArray(d.guideLinks) ? d.guideLinks : LINKS.map(function (l, i) { return { id: 'l' + (i + 1), name: l[0], url: l[1] }; });
  }
  // adres strony wpisany przez człowieka: dopisujemy https://, a cokolwiek innego niż strona www odrzucamy ('')
  function webUrl(s) {
    s = String(s || '').trim();
    if (!/^https?:\/\//i.test(s)) {
      if (!s || /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s)) return '';
      s = 'https://' + s;
    }
    try { return /[^.]\.[^.]/.test(new URL(s).hostname) && !/\s/.test(s) ? s : ''; } catch (e) { return ''; }
  }
  function recompute() {
    var d = normalize(clone(S.base) || emptyData());
    S.pending.forEach(function (op) { applyOp(d, op); });
    S.view = d;
  }
  function data() { if (!S.view) recompute(); return S.view; }
  function dataReady() { return !!(S.base || S.missing || S.pending.length); }
  // wszystkie pojazdy w dzienniku (do wyboru „moich pojazdów”)
  function allVehicles() {
    return data().vehicles.slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name, 'pl'); });
  }
  // pojazdy widoczne dla osoby na tym urządzeniu: jej własne, a „serwis” widzi wszystkie
  function vehicles() { return allVehicles().filter(canSee); }
  function findVehicle(id) { return data().vehicles.filter(function (v) { return v.id === id; })[0] || null; }

  /* ------------------------------------------------------------------ osoby i ich pojazdy */
  function findUser(id) { return data().users.filter(function (u) { return u.id === id; })[0] || null; }
  function currentUser() { return S.cfg.userId ? findUser(S.cfg.userId) : null; }
  function canSeeId(id) {
    var u = currentUser();
    if (!u) return false;
    return !!u.serwis || (u.vehicles || []).indexOf(id) >= 0;
  }
  function canSee(v) { return !!v && canSeeId(v.id); }
  function normName(s) { return String(s || '').trim().toLowerCase(); }
  function userByName(name) {
    var n = normName(name);
    return data().users.filter(function (u) { return normName(u.name) === n; })[0] || null;
  }
  function userSummary(u) {
    if (u.serwis) return 'serwis – wszystkie pojazdy';
    var n = (u.vehicles || []).filter(function (id) { return findVehicle(id); }).length;
    return n + ' ' + plural(n, 'pojazd', 'pojazdy', 'pojazdów');
  }
  // usuwać osoby może tylko konto „Kacpo Serwis” (imiona są unikalne – drugiej osoby o tym imieniu nie da się zapisać)
  var ADMIN_NAME = 'kacpo serwis';
  function isAdmin(u) { return !!u && normName(u.name) === ADMIN_NAME; }

  /* ------------------------------------------------------------------ operacje (scalane z danymi z serwera) */
  function upsert(list, obj) {
    for (var i = 0; i < list.length; i++) if (list[i].id === obj.id) { list[i] = clone(obj); return; }
    list.push(clone(obj));
  }
  function applyOp(d, op) {
    var v, e;
    switch (op.t) {
      case 'replace':
        var nd = normalize(clone(op.data));
        d.vehicles = nd.vehicles; d.entries = nd.entries; d.tasks = nd.tasks; d.schema = nd.schema || 1;
        if (op.data && Array.isArray(op.data.users)) d.users = nd.users; // stary plik bez osób – osoby zostają
        if (Array.isArray(nd.guide)) d.guide = nd.guide; // tak samo ściąga
        if (Array.isArray(nd.guideLinks)) d.guideLinks = nd.guideLinks;
        break;
      case 'user.put': upsert(d.users, op.user); break;
      case 'user.del': d.users = d.users.filter(function (x) { return x.id !== op.id; }); break;
      case 'user.own':
        var ou = d.users.filter(function (x) { return x.id === op.id; })[0];
        if (ou) { ou.vehicles = ou.vehicles || []; if (ou.vehicles.indexOf(op.vehicleId) < 0) ou.vehicles.push(op.vehicleId); }
        break;
      case 'entry.put': upsert(d.entries, op.entry); break;
      case 'entry.del': d.entries = d.entries.filter(function (x) { return x.id !== op.id; }); break;
      case 'next.done':
        e = d.entries.filter(function (x) { return x.id === op.id; })[0];
        if (e && e.next) { e.next.done = !!op.done; e.next.doneAt = op.done ? op.at : null; e.next.doneBy = op.done ? op.by : null; }
        break;
      case 'task.put': upsert(d.tasks, op.task); break;
      case 'task.del': d.tasks = d.tasks.filter(function (x) { return x.id !== op.id; }); break;
      case 'guide.put': d.guide = guideItems(d); upsert(d.guide, op.item); break;
      case 'guide.del': d.guide = guideItems(d).filter(function (x) { return x.id !== op.id; }); break;
      case 'link.put': d.guideLinks = guideLinks(d); upsert(d.guideLinks, op.item); break;
      case 'link.del': d.guideLinks = guideLinks(d).filter(function (x) { return x.id !== op.id; }); break;
      case 'vehicle.add': upsert(d.vehicles, op.vehicle); break;
      case 'vehicle.patch':
        v = d.vehicles.filter(function (x) { return x.id === op.id; })[0];
        if (v) { Object.keys(op.fields).forEach(function (k) { v[k] = clone(op.fields[k]); }); v.updatedAt = op.at; }
        break;
      case 'vehicle.del':
        d.vehicles = d.vehicles.filter(function (x) { return x.id !== op.id; });
        d.entries = d.entries.filter(function (x) { return x.vehicleId !== op.id; });
        d.tasks = d.tasks.filter(function (x) { return x.vehicleId !== op.id; });
        d.users.forEach(function (u) { if (u.vehicles) u.vehicles = u.vehicles.filter(function (id) { return id !== op.id; }); });
        break;
      case 'mileage':
        v = d.vehicles.filter(function (x) { return x.id === op.id; })[0];
        if (v) v.mileage = { value: op.value, date: op.date, by: op.by };
        break;
    }
  }
  function describeOp(op) {
    var d = data();
    var vname = function (id) { var v = d.vehicles.filter(function (x) { return x.id === id; })[0]; return v ? v.name : id; };
    switch (op.t) {
      case 'replace': return 'wczytano dane z pliku';
      case 'entry.put': return 'wpis: ' + summarize(op.entry.work, 50) + ' (' + vname(op.entry.vehicleId) + ')';
      case 'entry.del': return 'usunięto wpis';
      case 'next.done': return op.done ? 'przypomnienie zrobione' : 'przywrócono przypomnienie';
      case 'task.put': return 'zadanie: ' + summarize(op.task.text, 50) + ' (' + vname(op.task.vehicleId) + ')';
      case 'task.del': return 'usunięto zadanie';
      case 'guide.put': case 'link.put': return 'ściąga: ' + summarize(op.item.name, 50);
      case 'guide.del': case 'link.del': return 'usunięto ze ściągi: ' + summarize(op.name, 50);
      case 'vehicle.add': return 'nowy pojazd: ' + op.vehicle.name;
      case 'vehicle.patch': return 'dane pojazdu: ' + vname(op.id);
      case 'vehicle.del': return 'usunięto pojazd';
      case 'mileage': return 'przebieg ' + fmtNum(op.value) + ' (' + vname(op.id) + ')';
      case 'user.put': return 'moje pojazdy: ' + (op.user.serwis ? 'serwis (wszystkie)' : (op.user.vehicles || []).length + ' poj.');
      case 'user.own': return 'mój pojazd: ' + vname(op.vehicleId);
      case 'user.del': return 'usunięto osobę: ' + (op.name || '');
    }
    return op.t;
  }
  // którego pojazdu dotyczy zmiana – żeby komunikat „Nowa zmiana” dostały tylko osoby, które go widzą
  // ('' = nie dotyczy pojazdu, '?' = nie wiadomo)
  function opRef(op) {
    var d = data(), one = function (list, id) { return list.filter(function (x) { return x.id === id; })[0]; }, x;
    switch (op.t) {
      case 'entry.put': return op.entry.vehicleId;
      case 'task.put': return op.task.vehicleId;
      case 'entry.del': case 'next.done': x = one(d.entries, op.id); return x ? x.vehicleId : '?';
      case 'task.del': x = one(d.tasks, op.id); return x ? x.vehicleId : '?';
      case 'vehicle.add': return op.vehicle.id;
      case 'vehicle.patch': case 'vehicle.del': case 'mileage': return op.id;
      case 'user.put': case 'user.own': case 'user.del': return '';
      case 'guide.put': case 'guide.del': case 'link.put': case 'link.del': return '';
    }
    return '?';
  }
  function commit(ops) {
    if (!Array.isArray(ops)) ops = [ops];
    var at = nowISO();
    ops.forEach(function (op) { op.at = at; op.by = who(); op.ref = opRef(op); S.pending.push(op); });
    persist();
    recompute();
    render();
    scheduleSync();
  }

  /* ------------------------------------------------------------------ zapis w GitHubie */
  function httpError(status, msg) { var e = new Error(msg || ('HTTP ' + status)); e.status = status; return e; }
  function toErr(r) {
    return r.json().then(function (j) { return httpError(r.status, j && j.message); }, function () { return httpError(r.status); });
  }
  function b64encode(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64decode(b64) {
    var bin = atob(String(b64).replace(/\s/g, '')), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  var GitHubBackend = {
    req: function (url, opts) {
      opts = opts || {};
      var headers = {
        'Accept': 'application/vnd.github+json',
        'Authorization': 'Bearer ' + S.cfg.token.trim()
      };
      Object.keys(opts.headers || {}).forEach(function (k) { headers[k] = opts.headers[k]; });
      return fetch(url, { method: opts.method || 'GET', headers: headers, body: opts.body, cache: 'no-store' })
        .catch(function (err) { var e = new Error('Brak połączenia z internetem'); e.offline = true; e.cause = err; throw e; });
    },
    url: function () {
      return 'https://api.github.com/repos/' + S.cfg.repo.trim() + '/contents/' + DATA_PATH;
    },
    get: function () {
      var self = this, h = {};
      // zapytanie warunkowe: gdy plik się nie zmienił, GitHub odpowiada 304 i nie liczy tego do limitu zapytań
      if (etag.tag && etag.sha && etag.sha === S.sha) h['If-None-Match'] = etag.tag;
      return self.req(self.url(), { headers: h }).then(function (r) {
        if (r.status === 304) return { unchanged: true };
        if (r.status === 404) {
          // brak pliku czy brak repozytorium?
          return self.req('https://api.github.com/repos/' + S.cfg.repo.trim()).then(function (r2) {
            if (!r2.ok) return toErr(r2).then(function (e) { throw e; });
            return { missing: true };
          });
        }
        if (!r.ok) return toErr(r).then(function (e) { throw e; });
        var tag = r.headers.get('ETag');
        return r.json().then(function (j) {
          etag = { tag: tag, sha: j.sha };
          if (j.content) return { data: JSON.parse(b64decode(j.content)), sha: j.sha };
          return self.req(j.git_url).then(function (rb) {
            if (!rb.ok) return toErr(rb).then(function (e) { throw e; });
            return rb.json().then(function (jb) { return { data: JSON.parse(b64decode(jb.content)), sha: j.sha }; });
          });
        });
      });
    },
    put: function (payload, sha, message) {
      var body = { message: message, content: b64encode(JSON.stringify(payload, null, 1)) };
      if (sha) body.sha = sha;
      return this.req(this.url(), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) {
          if (!r.ok) return toErr(r).then(function (e) { throw e; });
          return r.json().then(function (j) { return { sha: j.content.sha }; });
        });
    }
  };

  // Tryb testowy (?test=plik.json[&dev=Mama]): „serwer” udawany w localStorage, wspólny dla wszystkich kart,
  // z wykrywaniem konfliktów i odpowiedzią 304 jak w GitHubie. Każde ?dev= ma własną kopię danych i kolejkę.
  var shared = {
    get: function (k, def) { try { var v = localStorage.getItem('ph.test.' + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set: function (k, v) { try { localStorage.setItem('ph.test.' + k, JSON.stringify(v)); } catch (e) { /* */ } }
  };
  var LocalBackend = {
    get: function () {
      var rec = shared.get('remote', null);
      shared.set('gets', shared.get('gets', 0) + 1);
      if (rec && etag.sha && etag.sha === S.sha && etag.tag === rec.sha) return sleep(60).then(function () { return { unchanged: true }; });
      var p = rec ? Promise.resolve(rec) : fetch(TEST_SEED, { cache: 'no-store' }).then(function (r) { return r.json(); })
        .then(function (d) { var x = { data: d, sha: 'seed' }; shared.set('remote', x); return x; });
      return p.then(function (x) { etag = { tag: x.sha, sha: x.sha }; return sleep(120).then(function () { return clone(x); }); });
    },
    put: function (payload, sha, message) {
      var rec = shared.get('remote', null);
      if (rec && rec.sha !== sha) return sleep(80).then(function () { throw httpError(409, 'conflict'); });
      var nsha = uid();
      shared.set('remote', { data: payload, sha: nsha });
      shared.set('log', (shared.get('log', [])).concat([message]).slice(-100));
      return sleep(120).then(function () { return { sha: nsha }; });
    }
  };

  function backend() {
    if (TEST_SEED) return LocalBackend;
    if (S.cfg.token && S.cfg.repo) return GitHubBackend;
    return null;
  }

  var syncing = false, syncAgain = false, lastPut = 0, lastPull = 0, syncTimer = null;
  var etag = { tag: null, sha: null }; // do zapytań warunkowych (304 = bez zmian)
  var incoming = null; // opis zmiany, która przyszła z innego urządzenia
  function scheduleSync() { clearTimeout(syncTimer); syncTimer = setTimeout(function () { sync({ pull: false }); }, 350); }
  function setStatus(st, err) {
    S.status = st; S.error = err || null;
    var el = $('#sync-pill');
    if (el) el.outerHTML = syncPill();
  }
  // pobiera dane z serwera; zwraca true, gdy przyszła nowsza wersja
  function pullRemote() {
    lastPull = Date.now();
    return backend().get().then(function (r) {
      if (r.unchanged) return false;
      if (r.missing) { S.missing = true; return false; }
      S.missing = false;
      if (r.sha === S.sha) return false;
      // tuż po zapisie GitHub potrafi chwilę oddawać starszą wersję – nie cofamy się wtedy
      if (S.base && Date.now() - lastPut < 20000 && r.data.updatedAt && S.base.updatedAt && r.data.updatedAt < S.base.updatedAt) return false;
      var ch = r.data && r.data.change;
      if (S.base && (!ch || ch.dev !== DEVICE)) {
        var refs = ch && Array.isArray(ch.refs) ? ch.refs : null;
        var mine = function (id) { return id === '?' || (id && canSeeId(id)); };
        // komunikat tylko o zmianach w pojazdach, które ta osoba widzi
        if (!refs) incoming = (ch && ch.msg) || 'dane zmieniono na innym urządzeniu';
        else if (refs.some(mine)) incoming = mine(refs[0]) ? ch.msg : 'zmiana w Twoich pojazdach';
      }
      S.base = r.data; S.sha = r.sha;
      persist();
      return true;
    });
  }
  function authBroken() {
    return S.status === 'error' && S.error && [401, 403, 404].indexOf(S.error.status) >= 0;
  }
  function commitMessage(ops) {
    var msg = who() + ': ' + describeOp(ops[0]);
    if (ops.length > 1) msg += ' (+' + (ops.length - 1) + ')';
    return msg;
  }
  // opts.quiet – automatyczne sprawdzanie w tle (co POLL_MS, po powrocie do aplikacji):
  // bez migania „Zapisywanie…”, nie częściej niż co kilka sekund, bez prób offline i przy złym kluczu.
  function sync(opts) {
    opts = opts || {};
    var pull = opts.pull !== false;
    if (!backend()) return Promise.resolve();
    if (opts.quiet) {
      if (navigator.onLine === false) return Promise.resolve();
      if (!S.pending.length && Date.now() - lastPull < 4000) return Promise.resolve();
      if (authBroken() && Date.now() - lastPull < 5 * 60000) return Promise.resolve();
    }
    if (syncing) { if (!opts.quiet) syncAgain = true; return Promise.resolve(); }
    syncing = true;
    var before = S.status, changed = false;
    if (S.pending.length || !opts.quiet) setStatus('syncing');
    var tries = 0;
    function pullMark() { return pullRemote().then(function (c) { if (c) changed = true; }); }
    function step() {
      if (!S.pending.length) return pull ? pullMark() : Promise.resolve();
      var ready = (S.base || S.missing) ? Promise.resolve() : pullMark();
      return ready.then(function () {
        var ops = S.pending.slice();
        var next = normalize(clone(S.base) || emptyData());
        ops.forEach(function (op) { applyOp(next, op); });
        next.updatedAt = nowISO();
        var msg = commitMessage(ops);
        var refs = [];
        ops.forEach(function (op) { var r = op.ref == null ? '?' : op.ref; if (refs.indexOf(r) < 0) refs.push(r); });
        next.change = { dev: DEVICE, by: who(), msg: msg, at: next.updatedAt, refs: refs };
        return backend().put(next, S.missing ? null : S.sha, msg).then(function (res) {
          S.base = next; S.sha = res.sha; S.missing = false; lastPut = Date.now();
          S.pending = S.pending.slice(ops.length);
          persist();
          pull = false;
          return step();
        }, function (err) {
          if ((err.status === 409 || err.status === 422) && tries++ < 6) {
            return sleep(400 * tries).then(pullMark).then(step);
          }
          throw err;
        });
      });
    }
    return step().then(function () {
      S.lastSync = nowISO(); store.set('lastSync', S.lastSync);
      setStatus('ok');
    }, function (err) {
      console.warn('sync', err);
      setStatus(err.offline ? 'offline' : 'error', err);
    }).then(function () {
      syncing = false;
      recompute();
      // przerysowujemy tylko, gdy coś się zmieniło – żeby nie gubić przewinięcia, rozwiniętych list itp.
      if (changed || S.status !== before) render();
      if (incoming) { toast('Nowa zmiana – ' + incoming, 5000); incoming = null; }
      maybeNotify();
      if (syncAgain) { syncAgain = false; sync(); }
    });
  }
  function errorText(err) {
    if (!err) return '';
    if (err.offline) return 'Brak internetu – zmiany zapiszą się same, gdy wróci połączenie.';
    if (err.status === 401) return 'Klucz dostępu jest nieprawidłowy albo wygasł.' + (S.cfg.token ? ' Wpisz nowy w Ustawieniach.' : '');
    if (err.status === 403) return 'Klucz nie ma uprawnień do zapisu (potrzebne: Contents – Read and write) albo GitHub chwilowo ogranicza ruch.';
    if (err.status === 404) return 'Nie znaleziono repozytorium z danymi („' + S.cfg.repo + '”) albo klucz nie ma do niego dostępu.';
    return 'Błąd synchronizacji: ' + (err.message || err);
  }

  /* ------------------------------------------------------------------ przypomnienia */
  function unitOf(v) { return v.unit === 'mth' ? 'mth' : 'km'; }
  var RANK = { overdue: 3, soon: 2, ok: 1 };
  function worse(a, b) { return (RANK[a] || 0) >= (RANK[b] || 0) ? a : b; }
  function dateLevel(iso) { var d = daysUntil(iso); return d < 0 ? 'overdue' : d <= DATE_WARN_DAYS ? 'soon' : 'ok'; }
  function warnFor(v) { return v.warn != null && v.warn !== '' ? Number(v.warn) : (v.unit === 'mth' ? 10 : 1500); }

  function remindersFor(v) {
    var d = data(), out = [], u = unitOf(v);
    var cur = v.mileage && v.mileage.value != null && v.unit !== 'none' ? Number(v.mileage.value) : null;
    d.entries.forEach(function (e) {
      if (e.vehicleId !== v.id || !e.next || e.next.done) return;
      if (e.next.km == null && !e.next.date) return;
      var r = { kind: 'service', v: v, entry: e, title: 'Serwis: ' + (e.next.note || summarize(e.work, 44)), parts: [], level: 'ok' };
      if (e.next.km != null) {
        var due = Number(e.next.km);
        if (cur != null) {
          var left = due - cur;
          var lv = left <= 0 ? 'overdue' : left <= warnFor(v) ? 'soon' : 'ok';
          r.parts.push({ type: 'km', level: lv, due: fmtNum(due) + ' ' + u,
            text: left <= 0 ? 'przekroczono o ' + fmtNum(-left) + ' ' + u : 'zostało ' + fmtNum(left) + ' ' + u });
          r.kmLeft = left;
          r.level = worse(r.level, lv);
        } else {
          r.parts.push({ type: 'km', level: 'ok', due: fmtNum(due) + ' ' + u, text: '' });
        }
      }
      if (e.next.date) {
        var dl = dateLevel(e.next.date);
        r.parts.push({ type: 'date', level: dl, due: fmtDate(e.next.date), text: daysText(daysUntil(e.next.date)) });
        r.date = e.next.date;
        r.level = worse(r.level, dl);
      }
      out.push(r);
    });
    [['insurance', 'Ubezpieczenie OC'], ['inspection', 'Badanie techniczne']].forEach(function (pair) {
      var x = v[pair[0]];
      if (!x || !isFullDate(x.until)) return;
      var lv = dateLevel(x.until);
      out.push({ kind: pair[0], v: v, title: pair[1], note: x.note, date: x.until, level: lv,
        parts: [{ type: 'date', level: lv, due: fmtDate(x.until), text: daysText(daysUntil(x.until)) }] });
    });
    out.sort(function (a, b) {
      return (RANK[b.level] - RANK[a.level]) || (sortVal(a) - sortVal(b));
    });
    return out;
  }
  function sortVal(r) {
    var vals = [];
    if (r.kmLeft != null) vals.push(r.kmLeft / (r.v.unit === 'mth' ? 1 : 50)); // ~50 km dziennie
    if (r.date) vals.push(daysUntil(r.date));
    return vals.length ? Math.min.apply(null, vals) : 1e9;
  }
  function urgentTasks(v) {
    return data().tasks.filter(function (t) { return t.vehicleId === v.id && t.status === 'pilne'; });
  }
  function allDue() {
    var list = [];
    vehicles().forEach(function (v) {
      remindersFor(v).forEach(function (r) { if (r.level !== 'ok') list.push(r); });
      urgentTasks(v).forEach(function (t) {
        list.push({ kind: 'task', v: v, task: t, title: 'Pilne: ' + summarize(t.text, 60), level: 'soon',
          parts: [{ type: 'task', level: 'soon', due: '', text: 'do kupienia i montażu z pośpiechem' }] });
      });
    });
    list.sort(function (a, b) { return (RANK[b.level] - RANK[a.level]) || (sortVal(a) - sortVal(b)); });
    return list;
  }
  function levelLabel(l) { return l === 'overdue' ? 'po terminie' : l === 'soon' ? 'wkrótce' : 'w porządku'; }
  function partsText(r) {
    return r.parts.map(function (p) {
      if (p.type === 'km') return p.due + (p.text ? ' – ' + p.text : '');
      if (p.type === 'date') return 'do ' + p.due + ' – ' + p.text;
      return p.text;
    }).join(' · ');
  }
  var KIND_ICON = { service: 'wrench', insurance: 'shield', inspection: 'clip', task: 'cart' };
  // najpierw to, co pilne („zostało 500 km”, „termin minął…”), potem dokładny przebieg / data
  function partsHtml(r) {
    return r.parts.slice().sort(function (a, b) { return RANK[b.level] - RANK[a.level]; }).map(function (p) {
      var due = p.due ? ((p.type === 'date' ? 'do ' : 'przy ') + p.due).replace(/ /g, '\u00a0') : ''; // twarde spacje: data nie odrywa się od „do”
      return '<div class="rem-part num">' + (p.text ? '<span class="rem-when lt-' + p.level + '">' + esc(p.text) + '</span>' : '') +
        (due ? (p.text ? ' <span class="rem-due">· ' : '<span class="rem-due">') + esc(due) + '</span>' : '') + '</div>';
    }).join('');
  }
  function remRow(r, opts) {
    opts = opts || {};
    var tag = opts.link ? 'a href="#/v/' + encodeURIComponent(r.v.id) + (r.kind === 'task' ? '/zadania' : '/przypomnienia') + '"' : 'div';
    var endTag = opts.link ? 'a' : 'div';
    var chip = '<span class="rem-level lv-' + r.level + '">' + levelLabel(r.level) + '</span>';
    return '<' + tag + ' class="rem ' + r.level + '" style="' + carVars(r.v.color) + '">' +
      '<span class="rem-ico">' + icon(KIND_ICON[r.kind] || 'alert') + '</span>' +
      '<div class="rem-body">' +
      (opts.showCar
        ? '<div class="rem-top"><span class="rem-carname">' + esc(r.v.name) + '</span>' + chip + '</div><div class="rem-title">' + esc(r.title) + '</div>'
        : '<div class="rem-top"><span class="rem-title">' + esc(r.title) + '</span>' + chip + '</div>') +
      partsHtml(r) +
      (opts.note && r.note ? '<div class="rem-note">' + esc(r.note) + '</div>' : '') +
      '</div>' +
      (opts.actions ? opts.actions(r) : '') +
      '</' + endTag + '>';
  }

  /* ------------------------------------------------------------------ znaczki marek (logos.js) */
  // Marka rozpoznawana po nazwie pojazdu; gdy marki nie ma w logos.js – brak znaczka.
  function brandOf(v) {
    var L = window.PH_LOGOS || {};
    var name = String((v && v.name) || '').toLowerCase();
    try { name = name.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* */ }
    for (var k in L) {
      if (Object.prototype.hasOwnProperty.call(L, k) && new RegExp('\\b(?:' + L[k].re + ')\\b').test(name)) return L[k];
    }
    return null;
  }
  function brandLogo(v, cls) {
    var b = brandOf(v);
    if (!b) return '';
    return '<svg class="' + cls + '" viewBox="0 0 24 24" role="img" aria-label="' + esc(b.name) + '"><title>' + esc(b.name) + '</title><path d="' + esc(b.d) + '"/></svg>';
  }

  /* ------------------------------------------------------------------ widoki */
  function syncPill() {
    var st = S.status, n = S.pending.length, txt;
    if (TEST_SEED) txt = 'tryb testowy';
    else if (st === 'syncing') txt = 'Zapisuję…';
    else if (st === 'offline') txt = n ? 'Offline · ' + n : 'Offline';
    else if (st === 'error') txt = 'Błąd zapisu';
    else if (n) txt = n + ' do wysłania';
    else if (S.lastSync) txt = 'Zapisano';
    else txt = 'Łączenie…';
    var cls = st === 'idle' ? (n ? 'syncing' : '') : st;
    return '<button id="sync-pill" class="sync ' + cls + '" data-act="settings" title="Synchronizacja i ustawienia"><span class="dot"></span>' + esc(txt) + '</button>';
  }

  var BRAND_HEAD = '<div class="brand brand-solo">' + BRAND + '<div><div class="brand-name">Petrolheads</div><div class="brand-sub">rodzinny dziennik napraw</div></div></div>';
  function renderSetup() {
    return '<div class="setup">' + BRAND_HEAD +
      installBanner() +
      '<h1 class="ptitle">Połącz to urządzenie</h1>' +
      '<p class="lead">Dziennik jest wspólny dla całej rodziny i synchronizuje się przez internet. Wystarczy raz wpisać klucz dostępu na każdym telefonie i komputerze.</p>' +
      '<form id="setup-form" style="' + carVars(ACCENT) + '">' +
      '<label class="field"><span>Klucz dostępu</span><input id="s-token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" required></label>' +
      '<details><summary>Zaawansowane</summary>' +
      '<label class="field"><span>Repozytorium z danymi</span><input id="s-repo" autocapitalize="off" spellcheck="false" value="' + esc(S.cfg.repo || DEFAULT_REPO) + '"></label></details>' +
      '<div id="s-err" class="notice err hidden" role="alert"></div>' +
      '<button class="btn btn-car btn-lg btn-block" type="submit">Połącz</button>' +
      '</form>' +
      '<p class="hint gap-top">Klucz dostępu dostaniesz od osoby, która założyła dziennik. Daje on dostęp tylko do danych dziennika.</p>' +
      '</div>';
  }

  /* ---------- osoba na tym urządzeniu i jej pojazdy */
  // S.pf – stan ekranu wyboru: { step: 'who' | 'cars', name, draft: {id, name, vehicles, serwis, isNew}, from }
  function renderLoading() {
    return '<div class="setup">' + BRAND_HEAD +
      (S.status === 'error' || S.status === 'offline' ? '<div class="notice err"><p>' + esc(errorText(S.error)) + '</p></div>' : '<p class="lead">Wczytywanie danych…</p>') +
      syncPill() + '</div>';
  }
  function renderProfile(r) {
    var me = currentUser();
    if (!S.pf) {
      S.pf = (r.step === 'who' || !me) ? { step: 'who', name: me || userByName(S.cfg.who) ? '' : (S.cfg.who || '') }
        : { step: 'cars', draft: clone(me) };
    }
    return S.pf.step === 'cars' && S.pf.draft ? renderProfileCars(me) : renderProfileWho(me);
  }
  function initial(name) { return (String(name || '?').trim().charAt(0) || '?').toUpperCase(); }
  function renderProfileWho(me) {
    var users = data().users.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'pl'); });
    var html = '<div class="setup">' + BRAND_HEAD +
      '<h1 class="ptitle">Kim jesteś?</h1>' +
      '<p class="lead">Każda osoba wybiera swoje pojazdy i widzi tylko je. ' +
      (users.length ? 'Stuknij swoje imię albo dopisz nową osobę.' : 'Wpisz swoje imię, a potem zaznacz swoje pojazdy.') + '</p>';
    if (!me && S.cfg.userId) {
      html += '<div class="notice"><p>Osoba ' + (S.cfg.who ? '„' + esc(S.cfg.who) + '” ' : '') +
        'została usunięta z dziennika. Wybierz siebie z listy albo dopisz się ponownie.</p></div>';
    }
    if (users.length) {
      html += '<div class="ulist">' + users.map(function (u) {
        var isMe = me && me.id === u.id;
        return '<button class="upick' + (isMe ? ' me' : '') + '" data-act="pf-user" data-id="' + esc(u.id) + '">' +
          '<span class="uav' + (u.serwis ? ' serwis' : '') + '">' + (u.serwis ? icon('wrench') : esc(initial(u.name))) + '</span>' +
          '<span class="upick-body"><span class="upick-name">' + esc(u.name) + '</span>' +
          '<span class="upick-sub">' + esc(userSummary(u)) + (isMe ? ' · to Ty' : '') + '</span></span></button>';
      }).join('') + '</div>';
    }
    html += '<form id="pf-who-form" novalidate style="' + carVars(ACCENT) + '">' +
      '<label class="field"><span>' + (users.length ? 'Nowa osoba – imię' : 'Twoje imię') + '</span><div class="inline">' +
      '<input id="pf-name" autocomplete="given-name" placeholder="np. Mama" value="' + esc(S.pf.name || '') + '">' +
      '<button class="btn btn-car" type="submit">Dalej</button></div>' +
      '<div id="pf-err" class="hint err-text" role="alert"></div></label></form>';
    if (me) html += '<a class="btn btn-ghost btn-block" href="#/">Anuluj</a>';
    return html + '</div>';
  }
  function renderProfileCars(me) {
    var dr = S.pf.draft, vs = allVehicles(), users = data().users;
    var others = function (vid) {
      return users.filter(function (u) { return u.id !== dr.id && !u.serwis && (u.vehicles || []).indexOf(vid) >= 0; })
        .map(function (u) { return u.name; });
    };
    var backBtn = S.pf.from === 'who' || !me
      ? '<button type="button" class="plain-back" data-act="pf-back" aria-label="Wróć">' + icon('back') + '</button>'
      : '<a class="plain-back" href="#/" aria-label="Wróć">' + icon('back') + '</a>';
    var html = '<div class="setup setup-wide">' +
      '<div class="pagehead">' + backBtn + '<h1>' + (me && me.id === dr.id ? 'Moje pojazdy' : 'Twoje pojazdy') + '</h1></div>' +
      '<p class="lead"><b class="pf-who">' + esc(dr.name) + '</b> – zaznacz pojazdy, które są Twoje. ' +
      'Tylko one będą się u Ciebie pokazywać (lista, przypomnienia, powiadomienia) i tylko je będziesz edytować.</p>';
    if (vs.length) {
      html += '<div class="vpicks' + (dr.serwis ? ' off' : '') + '">' + vs.map(function (v) {
        var on = (dr.vehicles || []).indexOf(v.id) >= 0, o = others(v.id);
        return '<label class="vpick" style="' + carVars(v.color) + '"><input type="checkbox" class="pf-v" value="' + esc(v.id) + '"' + (on ? ' checked' : '') + '>' +
          '<span class="vpick-box"><span class="vpick-paint"></span><span class="vpick-check">' + icon('check') + '</span>' +
          '<span class="vpick-body"><span class="vpick-name">' + esc(v.name) + '</span>' +
          (o.length ? '<span class="vpick-sub">też: ' + esc(o.join(', ')) + '</span>' : '') + '</span>' +
          brandLogo(v, 'vpick-logo') + '</span></label>';
      }).join('') + '</div>';
    } else {
      html += '<div class="allgood gap-top">W dzienniku nie ma jeszcze pojazdów. Dodasz je potem przyciskiem „Dodaj pojazd” – nowy pojazd od razu będzie Twój.</div>';
    }
    html += '<label class="vpick vpick-serwis" style="' + carVars(ACCENT) + '"><input type="checkbox" id="pf-serwis"' + (dr.serwis ? ' checked' : '') + '>' +
      '<span class="vpick-box"><span class="vpick-paint"></span><span class="vpick-check">' + icon('check') + '</span>' +
      '<span class="vpick-body"><span class="vpick-name">Serwis – dostęp do wszystkiego</span>' +
      '<span class="vpick-sub">Widzi i może edytować wszystkie pojazdy, także dodane później.</span></span>' +
      '<span class="vpick-icon">' + icon('wrench') + '</span></span></label>' +
      '<label class="field" style="' + carVars(ACCENT) + '"><span>Imię (widoczne przy wpisach)</span><input id="pf-dname" value="' + esc(dr.name) + '"></label>' +
      '<div class="savebar"><div id="pf-err" class="notice err hidden" role="alert"></div>' +
      '<button type="button" class="btn btn-car btn-lg btn-block" data-act="pf-save" style="' + carVars(ACCENT) + '">' + icon('check') + 'Zapisz</button></div>';
    return html + '</div>';
  }
  function saveProfile() {
    var dr = S.pf && S.pf.draft;
    if (!dr) return;
    var err = $('#pf-err');
    var fail = function (m) { if (err) { err.textContent = m; err.classList.remove('hidden'); } };
    var name = String(dr.name || '').trim();
    if (!name) return fail('Wpisz imię.');
    var clash = userByName(name);
    if (clash && clash.id !== dr.id) return fail('Jest już osoba o imieniu „' + clash.name + '”. Wróć i wybierz ją z listy albo wpisz inne imię.');
    var old = findUser(dr.id);
    var u = Object.assign(clone(old) || { id: dr.id, createdAt: nowISO() }, {
      name: name,
      vehicles: (dr.vehicles || []).filter(function (id) { return findVehicle(id); }),
      serwis: !!dr.serwis,
      updatedAt: nowISO()
    });
    S.cfg.userId = u.id; S.cfg.who = u.name; saveCfg();
    S.pf = null;
    commit({ t: 'user.put', user: u });
    if (parseRoute().name === 'profile') location.hash = '#/';
    window.scrollTo(0, 0);
    toast(u.serwis ? 'Zapisano – widzisz wszystkie pojazdy ✓' : 'Zapisano – ' + userSummary(u) + ' ✓');
  }
  function becomeUser(u) {
    S.cfg.userId = u.id; S.cfg.who = u.name; saveCfg();
    S.pf = null;
    recompute();
    if (parseRoute().name === 'profile') location.hash = '#/'; else render();
    window.scrollTo(0, 0);
    toast('Cześć, ' + u.name + '!');
    maybeNotify();
  }

  /* ---------- instalacja na telefonie */
  function isStandalone() {
    return navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  }
  function platform() {
    var ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
    if (/Android/.test(ua)) return 'android';
    return 'desktop';
  }
  function installBanner() {
    if (isStandalone() || store.get('installHidden', false)) return '';
    var p = platform(), body;
    if (p === 'ios') {
      body = '<h3>Zainstaluj na iPhonie</h3><p class="muted small">W Safari stuknij <b>Udostępnij</b> (kwadrat ze strzałką w górę) → <b>Do ekranu początkowego</b> → <b>Dodaj</b>. ' +
        'Ikona pojawi się obok innych aplikacji, a dziennik będzie się otwierał na pełnym ekranie.</p>';
    } else if (p === 'android') {
      body = '<h3>Zainstaluj na telefonie</h3><p class="muted small">' + (installEvt ? 'Stuknij przycisk poniżej.' :
        'W Chrome stuknij menu <b>⋮</b> → <b>Zainstaluj aplikację</b> (albo „Dodaj do ekranu głównego”).') +
        ' Aplikacja pojawi się na liście aplikacji jak każda inna.</p>';
    } else {
      if (!installEvt) return '';
      body = '<h3>Zainstaluj na komputerze</h3><p class="muted small">Dziennik otworzy się w osobnym oknie, z ikoną na pulpicie.</p>';
    }
    return '<div class="notice install" style="' + carVars(ACCENT) + '">' + body +
      '<div class="actions">' +
      (installEvt ? '<button class="btn btn-car btn-sm" data-act="install">' + icon('download') + 'Zainstaluj aplikację</button>' : '') +
      '<button class="btn btn-sm btn-ghost" data-act="install-hide">Nie teraz</button></div></div>';
  }

  function renderHome() {
    var d = data(), vs = vehicles(), due = allDue(), me = currentUser(), html = '';
    html += '<header class="topbar"><div class="brand">' + BRAND + '<div><h1 class="brand-name">Petrolheads</h1><div class="brand-sub">' +
      esc(me ? me.name + (me.serwis ? ' · serwis' : '') : 'dziennik napraw') + '</div></div></div>' + syncPill() + '</header>';
    html += installBanner();
    if (S.status === 'error' && S.error) html += '<div class="notice err"><p>' + esc(errorText(S.error)) + '</p></div>';
    if (!vs.length && d.vehicles.length) {
      html += '<div class="notice" style="' + carVars(ACCENT) + '"><h3>Nie masz jeszcze wybranych pojazdów</h3>' +
        '<p class="muted">Zaznacz, które pojazdy są Twoje – tylko one będą się tu pokazywać.</p>' +
        '<div class="actions"><a class="btn btn-car" href="#/profil">' + icon('check') + 'Wybierz moje pojazdy</a></div></div>';
    }
    if (S.missing && !d.vehicles.length) {
      html += '<div class="notice"><h3>Repozytorium jest puste</h3><p class="muted">Wczytaj plik z danymi (dane.json), żeby rozpocząć – albo dodaj pierwszy pojazd.</p>' +
        '<div class="actions"><button class="btn btn-car" data-act="import" style="' + carVars(ACCENT) + '">' + icon('download') + 'Wczytaj dane z pliku</button></div></div>';
    }
    // na komputerze pojazdy są po lewej, a przypomnienia obok; na telefonie przypomnienia są pierwsze
    var dueHtml = vs.length ? homeDue(due) : '', carsHtml = homeCars(d, vs, me);
    html += '<div class="home-grid' + (dueHtml ? '' : ' no-cars') + '">' + (isWide() ? carsHtml + dueHtml : dueHtml + carsHtml) + '</div>';
    return html;
  }
  function homeDue(due) {
    var html = '<section class="section home-due"><div class="section-head"><h2>Przypomnienia</h2>' +
      (due.length ? '<span class="cnt">' + due.length + '</span>' : '') + '</div>';
    if (!due.length) {
      return html + '<div class="allgood">' + icon('check') + '<span>Wszystko w porządku – żaden serwis, OC ani przegląd nie zbliża się w ciągu ' + DATE_WARN_DAYS + ' dni.</span></div></section>';
    }
    var limit = isPhone() ? 3 : isWide() ? 5 : 4, shown = S.showAllDue ? due : due.slice(0, limit);
    html += '<div class="rlist">' + shown.map(function (r) { return remRow(r, { link: true, showCar: true }); }).join('') + '</div>';
    if (due.length > limit) {
      html += '<button class="btn btn-ghost btn-block more" data-act="toggle-due" aria-expanded="' + !!S.showAllDue + '">' +
        (S.showAllDue ? 'Pokaż mniej' : 'Pokaż wszystkie (' + due.length + ')') + '</button>';
    }
    return html + '</section>';
  }
  function homeCars(d, vs, me) {
    var html = '<div class="home-cars"><section class="section"><div class="section-head"><h2>' + (me && me.serwis ? 'Wszystkie pojazdy' : 'Moje pojazdy') + '</h2>' +
      '<span class="head-side"><span class="cnt">' + vs.length + '</span><a class="linkbtn" href="#/profil" aria-label="Zmień listę moich pojazdów">Zmień</a></span></div><div class="vgrid">';
    vs.forEach(function (v) {
      var rems = remindersFor(v).filter(function (r) { return r.level !== 'ok'; });
      var worst = rems.reduce(function (a, r) { return worse(a, r.level); }, 'ok');
      var entries = d.entries.filter(function (e) { return e.vehicleId === v.id; });
      var lastE = sortEntries(entries)[0];
      var logo = brandLogo(v, 'vcard-logo');
      html += '<a class="vcard' + (logo ? ' has-logo' : '') + '" href="#/v/' + encodeURIComponent(v.id) + '" style="' + carVars(v.color) + '">' +
        '<div class="vcard-paint"></div><div class="vcard-body">' +
        '<div class="vcard-name">' + esc(v.name) + '</div><div class="vcard-info">' +
        (v.unit !== 'none' && v.mileage && v.mileage.value != null ? '<div class="vcard-km num">' + fmtNum(v.mileage.value) + ' ' + unitOf(v) + '</div>' : '') +
        '<div class="vcard-meta num">' + entries.length + ' ' + plural(entries.length, 'wpis', 'wpisy', 'wpisów') + '</div>' +
        (lastE ? '<div class="vcard-meta vcard-last num">ostatni ' + esc(fmtDate(lastE.date || lastE.approxDate)) + '</div>' : '') +
        '</div></div>' + logo +
        (rems.length ? '<span class="vcard-badge ' + worst + '" title="Przypomnienia" aria-label="' + rems.length + ' ' + plural(rems.length, 'przypomnienie', 'przypomnienia', 'przypomnień') + '">' + rems.length + '</span>' : '') +
        '</a>';
    });
    return html + '</div></section><div class="homefoot">' +
      '<button class="btn" data-act="vehicle-add">' + icon('plus') + 'Dodaj pojazd</button>' +
      '<a class="btn" href="#/sciaga">' + icon('book') + 'Ściąga: co ile wymieniać</a>' +
      '<button class="btn" data-act="settings">' + icon('gear') + 'Ustawienia</button>' +
      '</div></div>';
  }

  function sortEntries(list) {
    return list.slice().sort(function (a, b) {
      var da = a.approxDate || a.date || '', db = b.approxDate || b.date || '';
      if (da !== db) return da < db ? 1 : -1;
      var ma = a.mileage == null ? -1 : a.mileage, mb = b.mileage == null ? -1 : b.mileage;
      if (ma !== mb) return mb - ma;
      return (b.createdAt || '') < (a.createdAt || '') ? -1 : 1;
    });
  }

  // [adres, pełna nazwa, krótka nazwa na wąskie ekrany]
  var TABS = [['historia', 'Historia', 'Historia'], ['przypomnienia', 'Przypomnienia', 'Terminy'], ['zadania', 'Do zrobienia', 'Zadania'], ['dane', 'Dane', 'Dane']];

  // przebieg jak na liczniku: każda cyfra w osobnym okienku, część po przecinku na czerwono
  function odoDigits(value) {
    var frac = false;
    return '<span class="digits num" aria-hidden="true">' + fmtNum(value).split('').map(function (ch) {
      if (ch === ',') frac = true;
      return /\d/.test(ch) ? '<i' + (frac ? ' class="frac"' : '') + '>' + ch + '</i>' : '<b></b>';
    }).join('') + '</span>';
  }

  function renderVehicle(v, tab) {
    var d = data(), u = unitOf(v), html = '';
    var light = inkFor(v.color) !== '#FFFFFF';
    var entries = d.entries.filter(function (e) { return e.vehicleId === v.id; });
    var tasks = d.tasks.filter(function (t) { return t.vehicleId === v.id; });
    var rems = remindersFor(v);
    var due = rems.filter(function (r) { return r.level !== 'ok'; });
    var openTasks = tasks.filter(function (t) { return t.status !== 'zrobione'; });
    var hasKm = v.mileage && v.mileage.value != null;

    html += '<div style="' + carVars(v.color) + '">';
    html += '<div class="hero' + (light ? ' hero-light' : '') + '"><div class="hero-top">' +
      '<a class="back" href="#/">' + icon('back') + 'Pojazdy</a>' + syncPill() + '</div>' +
      '<div class="hero-main"><h1>' + esc(v.name) + '</h1><div class="hero-row">';
    if (v.unit !== 'none') {
      html += '<button class="odo" data-act="mileage" data-id="' + esc(v.id) + '" aria-label="' + (u === 'mth' ? 'Motogodziny' : 'Przebieg') + ': ' +
        (hasKm ? fmtNum(v.mileage.value) + ' ' + u : 'brak') + '. Zmień">' +
        '<span class="odo-label">' + (u === 'mth' ? 'Motogodziny' : 'Przebieg') + ' · zmień' + icon('edit') + '</span>' +
        '<span class="odo-val">' + (hasKm ? odoDigits(v.mileage.value) : '—') + '<small>' + u + '</small></span>' +
        (v.mileage && v.mileage.date ? '<span class="odo-sub num">stan z ' + esc(fmtDate(v.mileage.date)) + (v.mileage.by && v.mileage.by !== 'arkusz' ? ', ' + esc(v.mileage.by) : '') + '</span>' : '') +
        '</button>';
    } else {
      html += '<div class="odo"><span class="odo-label">Bez licznika</span></div>';
    }
    html += brandLogo(v, 'hero-logo') + '</div></div></div>';

    var side = '';
    if (due.length && tab !== 'przypomnienia') {
      var limit = isPhone() ? 2 : 10;
      side = '<aside class="vside"><h2 class="side-title">Terminy</h2><div class="rlist">' +
        due.slice(0, limit).map(function (r) { return remRow(r, { link: true }); }).join('') + '</div>' +
        (due.length > limit ? '<a class="btn btn-ghost btn-block btn-sm more" href="#/v/' + encodeURIComponent(v.id) + '/przypomnienia">Wszystkie terminy (' + due.length + ')</a>' : '') +
        '</aside>';
    }

    var fab = tab === 'zadania' ? ['task-add', 'Dodaj zadanie'] : tab === 'dane' ? ['vehicle-edit', 'Edytuj dane'] : ['entry-add', 'Dodaj naprawę'];
    var main = '<div class="vmain"><div class="tabrow"><nav class="tabs" aria-label="Zakładki pojazdu">' + TABS.map(function (t) {
      var count = t[0] === 'historia' ? entries.length : t[0] === 'przypomnienia' ? due.length : t[0] === 'zadania' ? openTasks.length : 0;
      return '<a class="tab' + (tab === t[0] ? ' active' : '') + (t[0] === 'przypomnienia' && count ? ' warn' : '') + '"' + (tab === t[0] ? ' aria-current="page"' : '') +
        ' href="#/v/' + encodeURIComponent(v.id) + '/' + t[0] + '"><span class="t-long">' + t[1] + '</span><span class="t-short">' + t[2] + '</span>' +
        (count ? '<span class="count' + (t[0] === 'historia' ? ' count-hist' : '') + '">' + count + '</span>' : '') + '</a>';
    }).join('') + '</nav><div class="actionbar"><button class="btn btn-car" data-act="' + fab[0] + '" data-id="' + esc(v.id) + '">' +
      icon(tab === 'dane' ? 'edit' : 'plus') + fab[1] + '</button></div></div>';

    if (tab === 'przypomnienia') main += renderReminders(v, rems);
    else if (tab === 'zadania') main += renderTasks(v, tasks);
    else if (tab === 'dane') main += renderSpecs(v);
    else main += renderHistory(v, entries);
    main += '</div>';

    // na komputerze terminy stoją obok, na mniejszych ekranach nad zakładkami
    html += '<div class="vbody' + (side ? ' has-side' : '') + '">' + (isWide() ? main + side : side + main) + '</div></div>';
    return html;
  }

  function renderHistory(v, entries) {
    var html = entries.length > 4 ? '<input id="hist-q" class="search" type="search" data-v="' + esc(v.id) + '" aria-label="Szukaj w historii" placeholder="Szukaj, np. olej, klocki…" value="' + esc(S.q) + '">' : '';
    return html + '<div id="hist-list">' + historyList(v, entries) + '</div>';
  }
  function historyList(v, entries) {
    var u = unitOf(v), q = S.q.trim().toLowerCase();
    var list = sortEntries(entries);
    if (q) list = list.filter(function (e) {
      return [e.work, e.notes, fmtDate(e.date), e.mileage, e.by].join(' ').toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) return '<div class="empty">' + (q ? 'Nic nie znaleziono.' : 'Brak wpisów. Dodaj pierwszą naprawę przyciskiem „Dodaj naprawę”.') + '</div>';
    var html = '<ol class="timeline">';
    list.forEach(function (e) {
      var next = '';
      if (e.next && (e.next.km != null || e.next.date)) {
        var bits = [];
        if (e.next.km != null) bits.push(fmtNum(e.next.km) + ' ' + u);
        if (e.next.date) bits.push(fmtDate(e.next.date));
        next = '<div class="tnext"><span class="chip">Następny serwis: ' + esc(bits.join(' / ')) + '</span>' +
          (e.next.done ? '<span class="chip lv-done">zrobione</span>' : '') + '</div>';
      }
      html += '<li class="titem"><button class="tcard" data-act="entry-edit" data-id="' + esc(e.id) + '">' +
        '<div class="thead"><span class="tdate num">' + esc(e.date ? fmtDate(e.date) : 'bez daty') + '</span>' +
        (e.mileage != null ? '<span class="tkm num">' + fmtNum(e.mileage) + ' ' + u + '</span>' : '') +
        (e.by && e.by !== 'arkusz' ? '<span class="tby">' + esc(e.by) + '</span>' : '') + '</div>' +
        '<div class="twork">' + esc(e.work || '—') + '</div>' +
        (e.notes ? '<div class="tnotes">' + esc(e.notes) + '</div>' : '') +
        next + '</button></li>';
    });
    return html + '</ol>';
  }

  function renderReminders(v, rems) {
    var html = '';
    if (!rems.length) {
      html += '<div class="empty">Brak przypomnień. Pojawią się, gdy przy naprawie wpiszesz następny serwis (przebieg lub datę) albo w danych pojazdu datę OC / przeglądu.</div>';
    } else {
      html += '<div class="rlist">' + rems.map(function (r) {
        return remRow(r, {
          note: true,
          actions: function (r) {
            var a = '';
            if (r.kind === 'service') a += '<button class="btn btn-sm" data-act="rem-done" data-id="' + esc(r.entry.id) + '">' + icon('check') + 'Zrobione</button>';
            if (r.date) a += '<button class="btn btn-sm" data-act="ics" data-v="' + esc(v.id) + '" data-kind="' + r.kind + '" data-id="' + esc(r.entry ? r.entry.id : '') + '">' + icon('cal') + 'Do kalendarza</button>';
            if (r.kind !== 'service') a += '<button class="btn btn-sm" data-act="vehicle-edit" data-id="' + esc(v.id) + '">' + icon('edit') + 'Zmień datę</button>';
            return a ? '<div class="actions">' + a + '</div>' : '';
          }
        });
      }).join('') + '</div>';
    }
    html += '<p class="hint gap-top">Ostrzeżenie pojawia się ' + fmtNum(warnFor(v)) + ' ' + unitOf(v) + ' przed terminem kilometrowym i ' + DATE_WARN_DAYS + ' dni przed datą. Próg zmienisz w „Dane → Edytuj dane”.</p>';
    return html;
  }

  function statusOf(id) { return STATUSES.filter(function (s) { return s.id === id; })[0] || STATUSES[4]; }
  function renderTasks(v, tasks) {
    var order = {};
    STATUSES.forEach(function (s, i) { order[s.id] = i; });
    var open = tasks.filter(function (t) { return t.status !== 'zrobione'; }).sort(function (a, b) { return order[a.status] - order[b.status]; });
    var done = tasks.filter(function (t) { return t.status === 'zrobione'; });
    var item = function (t) {
      var s = statusOf(t.status);
      return '<button class="task' + (t.status === 'zrobione' ? ' done' : '') + '" data-act="task-edit" data-id="' + esc(t.id) + '">' +
        '<span class="task-dot" style="background:' + s.color + '"></span>' +
        '<span class="task-text"><span class="task-main">' + esc(t.text) + '</span><span class="task-status">' + esc(s.label) + (t.by && t.by !== 'arkusz' ? ' · ' + esc(t.by) : '') + '</span></span></button>';
    };
    var html = '';
    html += open.length ? '<div class="tasks">' + open.map(item).join('') + '</div>' : '<div class="empty">Nic do zrobienia.</div>';
    if (done.length) html += '<details class="donebox"><summary>Zrobione (' + done.length + ')</summary><div class="tasks">' + done.map(item).join('') + '</div></details>';
    html += '<div class="legend">' + STATUSES.map(function (s) { return '<span><i style="background:' + s.color + '"></i>' + esc(s.label) + '</span>'; }).join('') + '</div>';
    return html;
  }

  function renderSpecs(v) {
    var u = unitOf(v), html = '';
    var specs = (v.specs || []).filter(function (s) { return s && (s[0] || s[1]); });
    html += '<div class="cards"><div class="card"><h3>Dane pojazdu</h3>';
    if (specs.length) {
      html += '<div class="kv">' + specs.map(function (s) { return '<div class="k">' + esc(s[0] || 'Info') + '</div><div>' + esc(s[1]) + '</div>'; }).join('') + '</div>';
    } else html += '<p class="muted">Brak danych.</p>';
    html += '</div>';
    var oc = v.insurance || {}, bt = v.inspection || {};
    var iv = v.interval || {};
    html += '<div class="card"><h3>Terminy</h3><div class="kv">' +
      '<div class="k">Ubezpieczenie OC</div><div>' + (oc.until ? esc(fmtDate(oc.until)) : '—') + (oc.note ? '<div class="small muted">' + esc(oc.note) + '</div>' : '') + '</div>' +
      '<div class="k">Badanie techniczne</div><div>' + (bt.until ? esc(fmtDate(bt.until)) : '—') + (bt.note ? '<div class="small muted">' + esc(bt.note) + '</div>' : '') + '</div>' +
      '<div class="k">Serwis co</div><div>' + [iv.km ? fmtNum(iv.km) + ' ' + u : '', iv.months ? iv.months + ' mies.' : ''].filter(Boolean).join(' albo ') +
      (iv.text ? '<div class="small muted">' + esc(iv.text) + '</div>' : '') + (!iv.km && !iv.months && !iv.text ? '—' : '') + '</div>' +
      '<div class="k">Rodzaj</div><div>' + esc(KINDS[v.kind] || '—') + ' · ' + esc(UNITS[v.unit] || '') + '</div>' +
      '</div></div>';
    if (v.notes) html += '<div class="card wide"><h3>Notatki</h3><div class="pre">' + esc(v.notes) + '</div></div>';
    return html + '</div>';
  }

  function renderGuide() {
    var items = guideItems(data()), links = guideLinks(data());
    return '<div class="pagehead"><a class="plain-back" href="#/" aria-label="Wróć">' + icon('back') + '</a><h1>Ściąga</h1></div>' +
      '<div class="cards"><div class="card"><h3>Wymiany co ile (orientacyjnie)</h3>' +
      '<p class="hint">Stuknij pozycję, żeby ją zmienić. Ściąga jest wspólna dla wszystkich w dzienniku.</p>' +
      (items.length ? '<ul class="glist">' + items.map(function (g) {
        return '<li><button type="button" class="gitem" id="gi-' + esc(g.id) + '" data-act="guide-edit" data-id="' + esc(g.id) + '" title="Edytuj">' +
          '<span class="gname">' + esc(g.name) + '</span><span class="gevery">' + esc(g.every || '—') + '</span>' + icon('edit') + '</button></li>';
      }).join('') + '</ul>' : '<p class="muted gap-top">Lista jest pusta.</p>') +
      '<div class="actions gap-top"><button type="button" class="btn btn-sm" data-act="guide-add">' + icon('plus') + 'Dodaj pozycję</button></div></div><div>' +
      '<div class="card"><h3>Strony z częściami i poradami</h3>' +
      (links.length ? '<ul class="links">' + links.map(function (l) {
        var url = webUrl(l.url);
        return '<li>' + (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(l.name) + '</a>' : '<span class="nolink">' + esc(l.name) + '</span>') +
          '<button type="button" class="editbtn" id="gl-' + esc(l.id) + '" data-act="link-edit" data-id="' + esc(l.id) + '" aria-label="Edytuj stronę ' + esc(l.name) + '">' + icon('edit') + '</button></li>';
      }).join('') + '</ul>' : '<p class="muted">Lista jest pusta.</p>') +
      '<div class="actions gap-top"><button type="button" class="btn btn-sm" data-act="link-add">' + icon('plus') + 'Dodaj stronę</button></div>' +
      '<p class="hint gap-top">Części najlepiej kupować przez przeglądarkę.</p></div>' +
      '<div class="card"><h3>Legenda listy „Do zrobienia”</h3><div class="legend legend-col">' +
      STATUSES.map(function (s) { return '<span><i style="background:' + s.color + '"></i>' + esc(s.label) + '</span>'; }).join('') + '</div></div></div></div>';
  }

  /* ------------------------------------------------------------------ routing i render */
  function parseRoute() {
    var p = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    if (p[0] === 'v' && p[1]) return { name: 'vehicle', id: p[1], tab: p[2] || 'historia' };
    if (p[0] === 'sciaga') return { name: 'guide' };
    if (p[0] === 'profil') return { name: 'profile', step: p[1] === 'kto' ? 'who' : 'cars' };
    return { name: 'home' };
  }
  function setThemeColor(c) {
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', c);
  }
  function render() {
    var main = $('#main');
    var active = document.activeElement, activeId = null, selStart = null;
    if (active && main.contains(active) && active.id) { activeId = active.id; try { selStart = active.selectionStart; } catch (e) { /* */ } }
    var html, theme = BG;
    if (!backend()) {
      html = renderSetup();
    } else {
      var r = parseRoute();
      if (!currentUser() || r.name === 'profile') {
        // najpierw: kim jest osoba na tym urządzeniu i które pojazdy są jej
        html = dataReady() ? renderProfile(r) : renderLoading();
      } else if (r.name === 'vehicle') {
        var v = findVehicle(r.id);
        if (v && canSee(v)) { html = renderVehicle(v, r.tab); theme = normHex(v.color); }
        else if (v) html = '<div class="pagehead"><a class="plain-back" href="#/" aria-label="Wróć">' + icon('back') + '</a><h1>Brak dostępu</h1></div>' +
          '<p class="lead">Tego pojazdu nie ma na Twojej liście pojazdów.</p><a class="btn" href="#/profil">Moje pojazdy</a>';
        else html = '<div class="pagehead"><a class="plain-back" href="#/" aria-label="Wróć">' + icon('back') + '</a><h1>Nie ma takiego pojazdu</h1></div><p class="lead">Mógł zostać usunięty.</p>';
      } else if (r.name === 'guide') html = renderGuide();
      else html = renderHome();
    }
    main.innerHTML = (backend() ? updateNotice() : '') + html;
    setThemeColor(theme);
    if (activeId) {
      var el = document.getElementById(activeId);
      if (el) { el.focus(); try { if (selStart != null) el.setSelectionRange(selStart, selStart); } catch (e) { /* */ } }
    }
  }

  var prevRoute = null;
  function onRoute() {
    var r = parseRoute();
    var samePage = prevRoute && prevRoute.name === r.name && prevRoute.id === r.id && prevRoute.step === r.step;
    var enteringVehicle = r.name === 'vehicle' && !samePage;
    prevRoute = r;
    if (!samePage) { S.q = ''; closeAllModals(); }
    if (r.name !== 'profile' && currentUser()) S.pf = null;
    else if (r.name === 'profile' && !samePage) S.pf = null; // świeży stan po wejściu na ekran wyboru
    render();
    if (!samePage) window.scrollTo(0, 0);
    if (enteringVehicle && backend()) {
      var v = findVehicle(r.id);
      if (v && v.unit !== 'none' && canSee(v)) openMileage(v);
    }
  }

  /* ------------------------------------------------------------------ okna (modale) */
  var stack = [], dlgNo = 0, byKeyboard = false;
  var FOCUSABLE = 'a[href], button, input, select, textarea, summary';
  function closeBtn() { return '<button type="button" class="xbtn" data-close aria-label="Zamknij">' + icon('x') + '</button>'; }
  // nagłówek okna: zostaje na górze, gdy przewija się reszta
  function sheetHead(title, sub, before) {
    return '<div class="sheet-head"><div>' + (before || '') + '<h2>' + esc(title) + '</h2>' + (sub ? '<p class="num">' + esc(sub) + '</p>' : '') + '</div>' + closeBtn() + '</div>';
  }
  function openModal(html, opts) {
    opts = opts || {};
    var w = document.createElement('div'), from = document.activeElement;
    w.className = 'overlay';
    if (opts.style) w.setAttribute('style', opts.style);
    w.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" tabindex="-1">' + html + '</div>';
    var sheet = w.firstChild, h = w.querySelector('h2');
    if (h) { h.id = 'dlg-' + (++dlgNo); sheet.setAttribute('aria-labelledby', h.id); }
    if (w.querySelector('.sheet-foot')) sheet.className += ' has-foot';
    // skąd otwarto okno – tam wraca zaznaczenie po zamknięciu (strona mogła się w międzyczasie przerysować)
    if (from && from !== document.body && from.getAttribute) w.phFrom = { el: from, act: from.getAttribute('data-act'), id: from.getAttribute('data-id') };
    w.addEventListener('click', function (e) {
      if (e.target === w && opts.dismissible !== false) requestClose(w);
      if (e.target.closest && e.target.closest('[data-close]')) requestClose(w);
    });
    $('#modals').appendChild(w);
    stack.push(w);
    // blokada przewijania tła; margines zamiast paska przewijania, żeby strona nie przeskakiwała w bok
    if (stack.length === 1) document.body.style.paddingRight = Math.max(0, window.innerWidth - document.documentElement.clientWidth) + 'px';
    document.body.style.overflow = 'hidden';
    if (opts.onMount) opts.onMount(w);
    if (opts.dismissible === false) w.phStart = formState(w);
    var f = w.querySelector('[data-autofocus]') || sheet;
    setTimeout(function () { if (stack.indexOf(w) >= 0) f.focus({ preventScroll: f === sheet }); }, 80);
    return w;
  }
  // wartości wszystkich pól – żeby wiedzieć, czy coś wpisano
  function formState(w) {
    return $$('input, select, textarea, .status-opt.sel', w).map(function (x) {
      return x.type === 'checkbox' ? String(x.checked) : x.tagName === 'BUTTON' ? x.getAttribute('data-status') : x.value;
    }).join('\n\n');
  }
  // zamknięcie przez człowieka (X, Anuluj, Esc): nie gubimy wpisanego tekstu bez pytania
  function requestClose(w) {
    if (w.phStart != null && formState(w) !== w.phStart && !confirm('Odrzucić wpisane zmiany?')) return;
    closeModal(w);
  }
  function closeModal(w) {
    w = w || stack[stack.length - 1];
    if (!w) return;
    var i = stack.indexOf(w), from = w.phFrom;
    if (i >= 0) stack.splice(i, 1);
    if (w.parentNode) w.parentNode.removeChild(w);
    if (!stack.length) document.body.style.overflow = document.body.style.paddingRight = '';
    if (!from) return;
    var el = document.body.contains(from.el) ? from.el : from.act ? $$('[data-act="' + from.act + '"]').filter(function (x) { return x.getAttribute('data-id') === from.id; })[0] : null;
    if (el) try { el.focus({ preventScroll: true, focusVisible: byKeyboard }); } catch (e) { /* */ }
  }
  function closeAllModals() { while (stack.length) closeModal(stack[stack.length - 1]); }
  document.addEventListener('mousedown', function () { byKeyboard = false; });
  document.addEventListener('touchstart', function () { byKeyboard = false; }, { passive: true });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Tab' || e.key === 'Escape' || e.key === 'Enter') byKeyboard = true;
    var w = stack[stack.length - 1];
    if (!w) return;
    if (e.key === 'Escape') { e.preventDefault(); requestClose(w); return; }
    if (e.key !== 'Tab') return;
    // Tab krąży tylko po otwartym oknie
    var list = $$(FOCUSABLE, w).filter(function (x) { return !x.disabled && x.offsetWidth > 0; });
    if (!list.length) return;
    var first = list[0], last = list[list.length - 1], cur = document.activeElement;
    if (!w.contains(cur) || (e.shiftKey && (cur === first || cur === w.firstChild))) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
  });

  var toastTimer = null;
  function toast(msg, ms) {
    var t = $('#toast');
    t.textContent = msg;
    t.className = 'show';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = ''; }, ms || 2600);
  }

  /* ---------- przebieg */
  function openMileage(v) {
    var u = unitOf(v), last = v.mileage;
    var html = sheetHead(u === 'mth' ? 'Ile jest motogodzin?' : 'Jaki jest teraz przebieg?', v.name) +
      '<form id="m-form" novalidate>' +
      '<input class="big-input" id="m-val" inputmode="' + (u === 'mth' ? 'decimal' : 'numeric') + '" autocomplete="off" placeholder="' + (last && last.value != null ? esc(fmtNum(last.value)) : '0') + '" data-autofocus aria-label="' + (u === 'mth' ? 'Aktualne motogodziny' : 'Aktualny przebieg w kilometrach') + '" aria-describedby="m-err">' +
      '<div class="unit-tag">' + (u === 'mth' ? 'motogodziny' : 'kilometry') + '</div>' +
      (last && last.value != null ? '<div class="last num">ostatnio ' + fmtNum(last.value) + ' ' + u + ' (' + esc(fmtDate(last.date)) + (last.by && last.by !== 'arkusz' ? ', ' + esc(last.by) : '') + ')</div>' : '') +
      '<div id="m-err" class="hint err-text" role="alert"></div>' +
      '<div class="sheet-foot"><div class="actions"><button type="button" class="btn" data-close>Pomiń</button><button type="submit" class="btn btn-car">Zapisz przebieg</button></div></div>' +
      '</form>';
    openModal(html, {
      style: carVars(v.color),
      onMount: function (w) {
        $('#m-form', w).addEventListener('submit', function (e) {
          e.preventDefault();
          var val = parseNum($('#m-val', w).value);
          if (val == null) { closeModal(w); return; }
          if (isNaN(val) || val < 0) { $('#m-err', w).textContent = 'Wpisz samą liczbę, np. 160500'; $('#m-val', w).focus(); return; }
          if (last && last.value != null && val < Number(last.value) &&
            !confirm('Nowy przebieg (' + fmtNum(val) + ') jest mniejszy niż poprzedni (' + fmtNum(last.value) + '). Zapisać mimo to?')) return;
          commit({ t: 'mileage', id: v.id, value: val, date: todayISO() });
          closeModal(w);
          afterMileage(v.id);
        });
      }
    });
  }
  function afterMileage(id) {
    var v = findVehicle(id);
    if (!v) return;
    var due = remindersFor(v).filter(function (r) { return r.level !== 'ok'; });
    if (!due.length) { toast('Zapisano przebieg ✓'); return; }
    var kmLevel = function (r) { var p = r.parts.filter(function (x) { return x.type === 'km'; })[0]; return p ? p.level : 'ok'; };
    var km = due.filter(function (r) { return kmLevel(r) !== 'ok'; });
    var others = due.filter(function (r) { return km.indexOf(r) < 0; });
    var overdue = km.length ? km.some(function (r) { return kmLevel(r) === 'overdue'; }) : due.some(function (r) { return r.level === 'overdue'; });
    var title = km.length ? (overdue ? 'Czas na serwis!' : 'Zbliża się serwis') : 'Pamiętaj o terminach';
    var html = sheetHead(title, v.name + ' · ' + fmtNum(v.mileage.value) + ' ' + unitOf(v), '<div class="alert-icon ' + (overdue ? 'bad' : 'warn') + '">' + icon(km.length ? 'wrench' : 'alert') + '</div>') +
      (km.length ? '<div class="rlist">' + km.map(function (r) { return remRow(r); }).join('') + '</div>' : '') +
      (others.length ? (km.length ? '<h3 class="sub-title">Inne terminy</h3>' : '') +
        '<div class="rlist">' + others.map(function (r) { return remRow(r); }).join('') + '</div>' : '') +
      '<div class="sheet-foot"><div class="actions"><button class="btn btn-car" data-close>OK, rozumiem</button></div></div>';
    openModal(html, { style: carVars(v.color) });
    notify(title + ' – ' + v.name, km.concat(others).map(function (r) { return r.title + ': ' + partsText(r); }).join('\n'), 'ph-' + v.id);
  }

  /* ---------- wpis (naprawa / serwis) */
  function openEntry(v, entry) {
    var u = unitOf(v), isNew = !entry, e = entry || {}, iv = v.interval || {};
    var next = e.next || {};
    var open = data().entries.filter(function (x) {
      return x.vehicleId === v.id && x.next && !x.next.done && x.id !== e.id && (x.next.km != null || x.next.date);
    });
    var dateVal = isFullDate(e.date) ? e.date : (isNew ? todayISO() : '');
    var kmDefault = isNew ? (v.mileage && v.mileage.value != null ? v.mileage.value : '') : (e.mileage == null ? '' : e.mileage);
    var html = sheetHead(isNew ? 'Nowa naprawa' : 'Edytuj wpis', v.name) +
      '<form id="e-form" novalidate>' +
      '<div class="row">' +
      '<label class="field"><span>Data</span><input id="e-date" type="date" value="' + esc(dateVal) + '">' +
      (!isNew && e.date && !isFullDate(e.date) ? '<div class="hint">w arkuszu: ' + esc(e.date) + ' (zostaw puste, żeby nie zmieniać)</div>' : '') + '</label>' +
      (v.unit !== 'none' ? '<label class="field"><span>' + (u === 'mth' ? 'Motogodziny' : 'Przebieg (km)') + '</span><input id="e-km" inputmode="' + (u === 'mth' ? 'decimal' : 'numeric') + '" value="' + esc(kmDefault === '' ? '' : String(kmDefault)) + '" placeholder="np. 160500"></label>' : '') +
      '</div>' +
      '<label class="field"><span>Co było zrobione</span><textarea id="e-work" placeholder="np. olej Castrol 5W30, filtr oleju, filtr kabinowy" data-autofocus>' + esc(e.work || '') + '</textarea></label>' +
      '<label class="field"><span>Uwagi (opcjonalnie)</span><textarea id="e-notes" class="ta-s" placeholder="np. kto robił, cena, co kupić następnym razem">' + esc(e.notes || '') + '</textarea></label>' +
      '<fieldset class="fieldset"><legend>Następny serwis – przypomnienie</legend>' +
      (v.unit !== 'none' ? '<label class="field"><span>Przy przebiegu (' + u + ')</span><div class="inline"><input id="e-nkm" inputmode="' + (u === 'mth' ? 'decimal' : 'numeric') + '" value="' + esc(next.km == null ? '' : String(next.km)) + '" placeholder="np. 175000">' +
        (iv.km ? '<button type="button" class="btn" data-plus-km="' + iv.km + '">+' + fmtNum(iv.km) + '</button>' : '') + '</div></label>' : '') +
      '<label class="field"><span>Albo do daty</span><div class="inline"><input id="e-ndate" type="date" value="' + esc(next.date || '') + '">' +
      (iv.months ? '<button type="button" class="btn" data-plus-months="' + iv.months + '">+' + iv.months + ' mies.</button>' : '') + '</div></label>' +
      '<label class="field"><span>Czego dotyczy (opcjonalnie)</span><input id="e-nnote" value="' + esc(next.note || '') + '" placeholder="np. olej i filtry, filtr gazu"></label>' +
      (!isNew && (next.km != null || next.date) ? '<label class="check"><input type="checkbox" id="e-ndone"' + (next.done ? ' checked' : '') + '><span>To przypomnienie jest już zrobione</span></label>' : '') +
      '</fieldset>' +
      (open.length ? '<fieldset class="fieldset"><legend>Załatwia wcześniejsze przypomnienie?</legend>' +
        open.map(function (x) {
          var bits = [];
          if (x.next.km != null) bits.push(fmtNum(x.next.km) + ' ' + u);
          if (x.next.date) bits.push(fmtDate(x.next.date));
          return '<label class="check"><input type="checkbox" class="e-close" value="' + esc(x.id) + '"><span>' + esc(x.next.note || summarize(x.work, 60)) +
            '<div class="small muted">termin: ' + esc(bits.join(' / ')) + ' · wpis z ' + esc(fmtDate(x.date)) + '</div></span></label>';
        }).join('') + '</fieldset>' : '') +
      (!isNew && (e.by || e.createdAt) ? '<p class="hint">Dodane: ' + esc(e.by === 'arkusz' ? 'z arkusza' : (e.by || '')) + (e.editedBy ? ' · ostatnio zmienione: ' + esc(e.editedBy) + ', ' + esc(fmtDateTime(e.updatedAt)) : '') + '</p>' : '') +
      '<div class="sheet-foot"><div id="e-err" class="notice err hidden" role="alert"></div><div class="actions">' +
      (!isNew ? '<button type="button" class="btn btn-danger" id="e-del">' + icon('trash') + 'Usuń</button>' : '') +
      '<button type="button" class="btn" data-close>Anuluj</button>' +
      '<button type="submit" class="btn btn-car">' + icon('check') + 'Zapisz</button></div></div>' +
      '</form>';
    openModal(html, {
      style: carVars(v.color),
      dismissible: false,
      onMount: function (w) {
        var pk = w.querySelector('[data-plus-km]');
        if (pk) pk.addEventListener('click', function () {
          var base = parseNum(($('#e-km', w) || {}).value);
          if (base == null || isNaN(base)) base = v.mileage && v.mileage.value != null ? Number(v.mileage.value) : 0;
          $('#e-nkm', w).value = String(Math.round((base + Number(pk.getAttribute('data-plus-km'))) * 10) / 10);
        });
        var pm = w.querySelector('[data-plus-months]');
        if (pm) pm.addEventListener('click', function () {
          var base = $('#e-date', w).value || todayISO();
          $('#e-ndate', w).value = addMonths(base, Number(pm.getAttribute('data-plus-months')));
        });
        var del = $('#e-del', w);
        if (del) del.addEventListener('click', function () {
          if (!confirm('Usunąć ten wpis? Tego nie da się cofnąć.')) return;
          commit({ t: 'entry.del', id: e.id });
          closeModal(w);
          toast('Usunięto wpis');
        });
        $('#e-form', w).addEventListener('submit', function (ev) {
          ev.preventDefault();
          var err = $('#e-err', w);
          var work = $('#e-work', w).value.trim();
          var km = $('#e-km', w) ? parseNum($('#e-km', w).value) : null;
          var nkm = $('#e-nkm', w) ? parseNum($('#e-nkm', w).value) : null;
          var date = $('#e-date', w).value;
          var ndate = $('#e-ndate', w).value;
          var problems = [];
          if (!work && km == null) problems.push('Wpisz, co było zrobione.');
          if (km != null && isNaN(km)) problems.push('Przebieg musi być liczbą, np. 160500.');
          if (nkm != null && isNaN(nkm)) problems.push('Przebieg następnego serwisu musi być liczbą.');
          if (problems.length) {
            err.textContent = problems.join(' '); err.classList.remove('hidden');
            $(!work && km == null ? '#e-work' : km != null && isNaN(km) ? '#e-km' : '#e-nkm', w).focus();
            return;
          }
          var ent = isNew ? { id: uid(), vehicleId: v.id, createdAt: nowISO(), by: who() } : clone(e);
          ent.date = date || (isNew ? todayISO() : e.date);
          ent.approxDate = isFullDate(ent.date) ? ent.date : (e.approxDate || null);
          ent.mileage = km;
          ent.work = work || 'stan licznika';
          ent.notes = $('#e-notes', w).value.trim();
          if (nkm != null || ndate) {
            var doneEl = $('#e-ndone', w);
            ent.next = { km: nkm, date: ndate || null, done: doneEl ? doneEl.checked : false, note: $('#e-nnote', w).value.trim() };
          } else ent.next = null;
          ent.updatedAt = nowISO();
          if (!isNew) ent.editedBy = who();
          var ops = [{ t: 'entry.put', entry: ent }];
          $$('.e-close', w).forEach(function (c) { if (c.checked) ops.push({ t: 'next.done', id: c.value, done: true }); });
          var cur = v.mileage && v.mileage.value != null ? Number(v.mileage.value) : null;
          if (km != null && v.unit !== 'none' && (cur == null || km > cur)) ops.push({ t: 'mileage', id: v.id, value: km, date: isFullDate(ent.date) ? ent.date : todayISO() });
          commit(ops);
          closeModal(w);
          toast(isNew ? 'Dodano wpis ✓' : 'Zapisano zmiany ✓');
        });
      }
    });
  }

  /* ---------- zadania */
  function openTask(v, task) {
    var isNew = !task, t = task || { status: 'kup_montaz' };
    var html = sheetHead(isNew ? 'Nowe zadanie' : 'Zadanie', v.name) +
      '<form id="t-form" novalidate>' +
      '<label class="field"><span>Co trzeba zrobić / kupić</span><textarea id="t-text" class="ta-s" data-autofocus placeholder="np. wymiana klocków hamulcowych">' + esc(t.text || '') + '</textarea></label>' +
      '<div class="field" role="group" aria-label="Status"><span>Status</span><div class="status-opts">' +
      STATUSES.map(function (s) {
        return '<button type="button" class="status-opt' + (s.id === t.status ? ' sel' : '') + '" aria-pressed="' + (s.id === t.status) + '" data-status="' + s.id + '"><i style="background:' + s.color + '"></i>' + esc(s.label) + '</button>';
      }).join('') + '</div></div>' +
      '<div class="sheet-foot"><div id="t-err" class="notice err hidden" role="alert"></div><div class="actions">' + (!isNew ? '<button type="button" class="btn btn-danger" id="t-del">' + icon('trash') + 'Usuń</button>' : '') +
      '<button type="button" class="btn" data-close>Anuluj</button><button type="submit" class="btn btn-car">' + icon('check') + 'Zapisz</button></div></div>' +
      '</form>';
    openModal(html, {
      style: carVars(v.color),
      dismissible: false,
      onMount: function (w) {
        var status = t.status;
        $$('.status-opt', w).forEach(function (b) {
          b.addEventListener('click', function () {
            status = b.getAttribute('data-status');
            $$('.status-opt', w).forEach(function (x) { x.classList.toggle('sel', x === b); x.setAttribute('aria-pressed', String(x === b)); });
          });
        });
        var del = $('#t-del', w);
        if (del) del.addEventListener('click', function () {
          if (!confirm('Usunąć to zadanie?')) return;
          commit({ t: 'task.del', id: t.id }); closeModal(w); toast('Usunięto zadanie');
        });
        $('#t-form', w).addEventListener('submit', function (ev) {
          ev.preventDefault();
          var text = $('#t-text', w).value.trim();
          if (!text) { var te = $('#t-err', w); te.textContent = 'Wpisz, co trzeba zrobić.'; te.classList.remove('hidden'); $('#t-text', w).focus(); return; }
          var nt = isNew ? { id: uid(), vehicleId: v.id, createdAt: nowISO(), by: who() } : clone(t);
          nt.text = text; nt.status = status; nt.updatedAt = nowISO();
          commit({ t: 'task.put', task: nt });
          closeModal(w);
          toast('Zapisano ✓');
        });
      }
    });
  }

  /* ---------- ściąga: pozycja „co ile wymieniać” (guide) albo strona z linkiem (link) */
  var GUIDE_FORMS = {
    guide: {
      field: 'every', titleNew: 'Nowa pozycja', titleEdit: 'Edytuj pozycję',
      label1: 'Co wymieniać', ph1: 'np. świece zapłonowe', label2: 'Co ile', ph2: 'np. 60 000 km albo co 4 lata',
      need: 'Wpisz, co trzeba wymieniać.', ask: 'Usunąć tę pozycję ze ściągi? Zniknie u wszystkich.'
    },
    link: {
      field: 'url', titleNew: 'Nowa strona', titleEdit: 'Edytuj stronę',
      label1: 'Nazwa', ph1: 'np. Autodoc – części', label2: 'Adres strony', ph2: 'np. www.autodoc.pl',
      need: 'Wpisz nazwę strony.', ask: 'Usunąć tę stronę ze ściągi? Zniknie u wszystkich.'
    }
  };
  function openGuideItem(kind, item) {
    var f = GUIDE_FORMS[kind], isNew = !item, g = item || {}, isLink = kind === 'link';
    var html = sheetHead(isNew ? f.titleNew : f.titleEdit, 'Ściąga') +
      '<form id="g-form" novalidate>' +
      '<label class="field"><span>' + f.label1 + '</span><input id="g-name" value="' + esc(g.name || '') + '" placeholder="' + f.ph1 + '" data-autofocus></label>' +
      '<label class="field"><span>' + f.label2 + '</span><input id="g-val" value="' + esc(g[f.field] || '') + '" placeholder="' + f.ph2 + '"' +
      (isLink ? ' type="url" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false"' : '') + '></label>' +
      (g.by ? '<p class="hint">Ostatnio zmienione: ' + esc(g.by) + ', ' + esc(fmtDateTime(g.updatedAt)) + '</p>' : '') +
      '<div class="sheet-foot"><div id="g-err" class="notice err hidden" role="alert"></div><div class="actions">' +
      (!isNew ? '<button type="button" class="btn btn-danger" id="g-del">' + icon('trash') + 'Usuń</button>' : '') +
      '<button type="button" class="btn" data-close>Anuluj</button><button type="submit" class="btn btn-car">' + icon('check') + 'Zapisz</button></div></div>' +
      '</form>';
    openModal(html, {
      style: carVars(ACCENT),
      dismissible: false,
      onMount: function (w) {
        var del = $('#g-del', w);
        if (del) del.addEventListener('click', function () {
          if (!confirm(f.ask)) return;
          commit({ t: kind + '.del', id: g.id, name: g.name });
          closeModal(w);
          toast('Usunięto ze ściągi');
        });
        $('#g-form', w).addEventListener('submit', function (ev) {
          ev.preventDefault();
          var name = $('#g-name', w).value.trim(), val = $('#g-val', w).value.trim(), err = $('#g-err', w);
          var fail = function (msg, id) { err.textContent = msg; err.classList.remove('hidden'); $(id, w).focus(); };
          if (!name) return fail(f.need, '#g-name');
          if (isLink) {
            val = webUrl(val);
            if (!val) return fail('Wpisz adres strony, np. www.autodoc.pl', '#g-val');
          }
          var it = Object.assign({ id: uid() }, clone(g), { name: name, by: who(), updatedAt: nowISO() });
          it[f.field] = val;
          commit({ t: kind + '.put', item: it });
          closeModal(w);
          toast(isNew ? 'Dodano do ściągi ✓' : 'Zapisano ✓');
        });
      }
    });
  }
  function byId(list, el) { return list.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0]; }

  /* ---------- pojazd */
  function specsToText(specs) {
    return (specs || []).map(function (s) { return s[0] ? s[0] + ': ' + s[1] : s[1]; }).join('\n');
  }
  function textToSpecs(txt) {
    return txt.split('\n').map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      var i = l.indexOf(':');
      return i > 0 && i < 40 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] : ['', l];
    });
  }
  function openVehicle(v) {
    var isNew = !v;
    v = v || { name: '', color: '#FF0000', kind: 'car', unit: 'km', specs: [], interval: { km: 15000, months: 12, text: '' }, warn: 1500,
      insurance: { until: '', note: '' }, inspection: { until: '', note: '' }, notes: '' };
    var iv = v.interval || {}, oc = v.insurance || {}, bt = v.inspection || {};
    var opt = function (obj, sel) {
      return Object.keys(obj).map(function (k) { return '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + esc(obj[k]) + '</option>'; }).join('');
    };
    var html = sheetHead(isNew ? 'Nowy pojazd' : 'Dane pojazdu', isNew ? '' : v.name) +
      '<form id="v-form" novalidate>' +
      '<label class="field"><span>Nazwa</span><input id="v-name" value="' + esc(v.name) + '" placeholder="np. Skoda Octavia 2019" data-autofocus></label>' +
      '<div class="field"><span>Kolor pojazdu</span><input id="v-color" type="color" aria-label="Dowolny kolor pojazdu" value="' + esc(normHex(v.color).toLowerCase()) + '">' +
      '<div class="swatches">' + PRESET_COLORS.map(function (c) {
        return '<button type="button" class="swatch' + (normHex(v.color) === c ? ' sel' : '') + '" data-color="' + c + '" style="background:' + c + '" aria-label="Kolor ' + c + '"></button>';
      }).join('') + '</div><div class="hint">W tym kolorze będą szczegóły na stronie pojazdu.</div></div>' +
      '<div class="row"><label class="field"><span>Rodzaj</span><select id="v-kind">' + opt(KINDS, v.kind) + '</select></label>' +
      '<label class="field"><span>Licznik</span><select id="v-unit">' + opt(UNITS, v.unit) + '</select></label></div>' +
      '<label class="field"><span>Dane</span><textarea id="v-specs" class="ta-l" placeholder="Nr rej.: TJE00000&#10;VIN: …&#10;Rok produkcji: 2020">' + esc(specsToText(v.specs)) + '</textarea>' +
      '<div class="hint">Każda informacja w osobnej linii: „Nazwa: wartość”.</div></label>' +
      '<fieldset class="fieldset"><legend>Serwis okresowy</legend><div class="row">' +
      '<label class="field"><span>Co ile km / mth</span><input id="v-ikm" inputmode="numeric" value="' + esc(iv.km == null ? '' : String(iv.km)) + '"></label>' +
      '<label class="field"><span>Albo co ile miesięcy</span><input id="v-imo" inputmode="numeric" value="' + esc(iv.months == null ? '' : String(iv.months)) + '"></label></div>' +
      '<label class="field"><span>Opis</span><input id="v-itext" value="' + esc(iv.text || '') + '" placeholder="np. wymiana olejów i filtrów co 15 tys km albo co rok"></label>' +
      '<label class="field"><span>Ostrzegaj tyle km / mth przed</span><input id="v-warn" inputmode="numeric" value="' + esc(String(warnFor(v))) + '"></label></fieldset>' +
      '<fieldset class="fieldset"><legend>Ubezpieczenie OC</legend><div class="row">' +
      '<label class="field"><span>Ważne do</span><input id="v-oc" type="date" value="' + esc(isFullDate(oc.until) ? oc.until : '') + '"></label>' +
      '<label class="field"><span>Notatka</span><input id="v-ocn" value="' + esc(oc.note || '') + '" placeholder="np. nr polisy"></label></div></fieldset>' +
      '<fieldset class="fieldset"><legend>Badanie techniczne</legend><div class="row">' +
      '<label class="field"><span>Ważne do</span><input id="v-bt" type="date" value="' + esc(isFullDate(bt.until) ? bt.until : '') + '"></label>' +
      '<label class="field"><span>Notatka</span><input id="v-btn" value="' + esc(bt.note || '') + '"></label></div></fieldset>' +
      '<label class="field"><span>Notatki</span><textarea id="v-notes" class="ta-s">' + esc(v.notes || '') + '</textarea></label>' +
      '<div class="sheet-foot"><div id="v-err" class="notice err hidden" role="alert"></div><div class="actions">' +
      (!isNew ? '<button type="button" class="btn btn-danger" id="v-del" aria-label="Usuń pojazd">' + icon('trash') + 'Usuń</button>' : '') +
      '<button type="button" class="btn" data-close>Anuluj</button><button type="submit" class="btn btn-car">' + icon('check') + 'Zapisz</button></div></div>' +
      '</form>';
    var w = openModal(html, {
      style: carVars(v.color),
      dismissible: false,
      onMount: function (w) {
        var colorIn = $('#v-color', w);
        var setColor = function (c) {
          c = normHex(c);
          colorIn.value = c.toLowerCase();
          w.setAttribute('style', carVars(c));
          $$('.swatch', w).forEach(function (s) { s.classList.toggle('sel', s.getAttribute('data-color') === c); });
        };
        colorIn.addEventListener('input', function () { setColor(colorIn.value); });
        $$('.swatch', w).forEach(function (s) { s.addEventListener('click', function () { setColor(s.getAttribute('data-color')); }); });
        var del = $('#v-del', w);
        if (del) del.addEventListener('click', function () {
          var ans = prompt('Usunięcie pojazdu skasuje też całą jego historię napraw i zadania.\nAby potwierdzić, wpisz: USUŃ');
          if (!ans || ans.trim().toUpperCase() !== 'USUŃ') return;
          commit({ t: 'vehicle.del', id: v.id });
          closeModal(w);
          location.hash = '#/';
          toast('Usunięto pojazd');
        });
        $('#v-form', w).addEventListener('submit', function (ev) {
          ev.preventDefault();
          var name = $('#v-name', w).value.trim();
          var err = $('#v-err', w);
          if (!name) { err.textContent = 'Podaj nazwę pojazdu.'; err.classList.remove('hidden'); $('#v-name', w).focus(); return; }
          var num = function (id) { var n = parseNum($(id, w).value); return n == null || isNaN(n) ? null : n; };
          var fields = {
            name: name,
            color: normHex(colorIn.value),
            kind: $('#v-kind', w).value,
            unit: $('#v-unit', w).value,
            specs: textToSpecs($('#v-specs', w).value),
            interval: { km: num('#v-ikm'), months: num('#v-imo'), text: $('#v-itext', w).value.trim() },
            warn: num('#v-warn'),
            insurance: { until: $('#v-oc', w).value || '', note: $('#v-ocn', w).value.trim() },
            inspection: { until: $('#v-bt', w).value || '', note: $('#v-btn', w).value.trim() },
            notes: $('#v-notes', w).value.trim()
          };
          if (isNew) {
            var id = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'pojazd';
            if (findVehicle(id)) id += '-' + uid().slice(0, 4);
            var maxOrder = data().vehicles.reduce(function (m, x) { return Math.max(m, x.order || 0); }, 0);
            var nv = Object.assign({ id: id, order: maxOrder + 1, mileage: null, createdAt: nowISO(), updatedAt: nowISO() }, fields);
            var me = currentUser(), vops = [{ t: 'vehicle.add', vehicle: nv }];
            if (me) vops.push({ t: 'user.own', id: me.id, vehicleId: id }); // nowy pojazd od razu jest „mój”
            commit(vops);
            closeModal(w);
            location.hash = '#/v/' + encodeURIComponent(id);
          } else {
            commit({ t: 'vehicle.patch', id: v.id, fields: fields });
            closeModal(w);
            toast('Zapisano dane pojazdu ✓');
          }
        });
      }
    });
    return w;
  }

  /* ---------- ustawienia */
  // lista osób z przyciskiem „Usuń” – pokazywana tylko kontu „Kacpo Serwis”
  function renderPeopleAdmin(me) {
    var users = data().users.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'pl'); });
    return '<div class="card"><h3>Osoby w dzienniku</h3>' +
      '<p class="small muted">Usunięcie osoby nie kasuje jej wpisów ani pojazdów – znika tylko z listy „Kim jesteś?”.</p>' +
      '<div class="ulist urows">' + users.map(function (u) {
        var isMe = u.id === me.id;
        return '<div class="upick urow' + (isMe ? ' me' : '') + '">' +
          '<span class="uav' + (u.serwis ? ' serwis' : '') + '">' + (u.serwis ? icon('wrench') : esc(initial(u.name))) + '</span>' +
          '<span class="upick-body"><span class="upick-name">' + esc(u.name) + '</span>' +
          '<span class="upick-sub">' + esc(userSummary(u)) + (isMe ? ' · to Ty' : '') + '</span></span>' +
          (isMe ? '' : '<button type="button" class="btn btn-sm btn-danger urow-del" data-uid="' + esc(u.id) + '" aria-label="Usuń osobę ' + esc(u.name) + '">' + icon('trash') + 'Usuń</button>') +
          '</div>';
      }).join('') + '</div></div>';
  }
  function openSettings() {
    var n = S.pending.length, me = currentUser();
    var notifState = !('Notification' in window) ? 'unsupported' : Notification.permission;
    var html = sheetHead('Ustawienia', 'Petrolheads ' + APP_VERSION) +
      '<div class="notice' + (S.status === 'error' ? ' err' : '') + '">' +
      '<h3>Synchronizacja</h3>' + (TEST_SEED ? '<p class="small">Tryb testowy – zapis tylko w tej przeglądarce.</p>' : '') +
      '<p class="muted small num">Dane: ' + esc(TEST_SEED ? TEST_SEED : S.cfg.repo) + '<br>Ostatnia synchronizacja: ' + esc(fmtDateTime(S.lastSync)) +
      '<br>Zmiany czekające na wysłanie: ' + n + '</p>' +
      '<p class="muted small">Twoje zmiany wysyłają się od razu, a zmiany innych osób pojawiają się same (sprawdzanie co ' + Math.round(POLL_MS / 1000) + ' s, gdy aplikacja jest otwarta, i zawsze po jej włączeniu).</p>' +
      (S.error ? '<p class="small err-text">' + esc(errorText(S.error)) + '</p>' : '') +
      '<div class="actions"><button class="btn btn-sm" id="st-sync">' + icon('sync') + 'Synchronizuj teraz</button></div></div>' +
      '<div class="card"><h3>Aktualizacja aplikacji</h3><p class="small muted num" id="st-ver" role="status">' +
      (S.update ? 'Jest nowa wersja ' + esc(S.update) + ' (masz ' + APP_VERSION + ').' : 'Masz wersję ' + APP_VERSION + '. Gdy pojawi się nowa, aplikacja da Ci znać.') + '</p>' +
      '<div class="actions"><button class="btn btn-sm' + (S.update ? ' btn-car' : '') + '" id="st-update">' + icon('download') + 'Aktualizuj</button></div></div>' +
      (me ? '<div class="card"><h3>Osoba</h3><p>Jesteś: <b>' + esc(me.name) + '</b></p>' +
        '<p class="small muted">' + esc(userSummary(me)) + '. ' +
        (me.serwis ? 'Widzisz i edytujesz wszystkie pojazdy.' : 'Widzisz i edytujesz tylko swoje pojazdy.') + '</p>' +
        '<div class="actions"><button class="btn btn-sm" id="st-mine">' + icon('check') + 'Moje pojazdy</button>' +
        '<button class="btn btn-sm" id="st-switch">Zmień osobę</button></div></div>' : '') +
      (isAdmin(me) ? renderPeopleAdmin(me) : '') +
      (!TEST_SEED ? '<form id="st-form" class="card" novalidate><h3>Połączenie</h3>' +
        '<label class="field"><span>Nowy klucz dostępu</span><input id="st-token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…"><div class="hint">Zostaw puste, żeby nie zmieniać.</div></label>' +
        '<label class="field"><span>Repozytorium z danymi</span><input id="st-repo" autocapitalize="off" spellcheck="false" value="' + esc(S.cfg.repo) + '"></label>' +
        '<button class="btn btn-block" type="submit">' + icon('check') + 'Zapisz ustawienia</button></form>' : '') +
      '<div class="card"><h3>Powiadomienia</h3><p class="small muted">' +
      (notifState === 'granted' ? 'Włączone – raz dziennie, przy otwarciu aplikacji, dostaniesz powiadomienie o zbliżających się terminach. Powiadomimy Cię też o nowej wersji aplikacji.' :
        notifState === 'denied' ? 'Zablokowane w ustawieniach przeglądarki.' :
          notifState === 'unsupported' ? 'Ta przeglądarka nie obsługuje powiadomień. Na iPhonie działają po dodaniu aplikacji do ekranu początkowego.' :
            'Aplikacja może pokazywać powiadomienie o zbliżających się terminach przy otwarciu i o nowej wersji aplikacji.') + '</p>' +
      '<p class="small muted">Terminy z datą (OC, przegląd, serwis) możesz też dodać do kalendarza w telefonie – przycisk „Do kalendarza” przy terminach pojazdu.</p>' +
      (notifState === 'default' ? '<div class="actions"><button class="btn btn-sm" id="st-notif">Włącz powiadomienia</button></div>' : '') + '</div>' +
      '<div class="card"><h3>Na ekran początkowy</h3><p class="small muted">Android / Windows (Chrome, Edge): menu ⋮ → „Zainstaluj aplikację” lub „Dodaj do ekranu głównego”.<br>iPhone (Safari): przycisk Udostępnij → „Do ekranu początkowego”.<br>Windows 7: użyj Chrome 109 lub Firefox 115 ESR.</p></div>' +
      '<div class="card"><h3>Kopia danych</h3><div class="actions">' +
      '<button class="btn btn-sm" id="st-export">' + icon('download') + 'Pobierz kopię</button>' +
      '<button class="btn btn-sm" id="st-import">Wczytaj z pliku…</button></div></div>' +
      (!TEST_SEED ? '<div class="actions"><button class="btn btn-danger btn-block" id="st-logout">Odłącz to urządzenie</button></div>' : '');
    openModal(html, {
      style: carVars(ACCENT),
      onMount: function (w) {
        $('#st-sync', w).addEventListener('click', function () { closeModal(w); sync().then(function () { toast(S.status === 'ok' ? 'Zsynchronizowano ✓' : errorText(S.error)); }); });
        var up = $('#st-update', w), ver = $('#st-ver', w);
        up.addEventListener('click', function () {
          up.disabled = true;
          ver.textContent = 'Sprawdzam…';
          checkUpdate().then(function (v) {
            up.disabled = false;
            ver.textContent = v ? 'Pobieram wersję ' + v + '…' : 'Masz najnowszą wersję (' + APP_VERSION + ') ✓';
            if (v) applyUpdate(up);
          }, function () {
            up.disabled = false;
            ver.textContent = 'Nie udało się sprawdzić. Potrzebny jest internet, spróbuj za chwilę.';
          });
        });
        var mine = $('#st-mine', w), sw = $('#st-switch', w);
        if (mine) mine.addEventListener('click', function () { closeModal(w); location.hash = '#/profil'; });
        if (sw) sw.addEventListener('click', function () { closeModal(w); location.hash = '#/profil/kto'; });
        $$('.urow-del', w).forEach(function (b) {
          b.addEventListener('click', function () {
            var u = findUser(b.getAttribute('data-uid'));
            if (!u || !isAdmin(currentUser()) || u.id === S.cfg.userId) return;
            if (!confirm('Usunąć osobę „' + u.name + '”?\n\nZniknie z listy „Kim jesteś?”. Wpisy i pojazdy zostają w dzienniku. Na jej urządzeniu aplikacja poprosi o ponowny wybór osoby.')) return;
            commit({ t: 'user.del', id: u.id, name: u.name });
            var row = b.closest('.urow');
            if (row && row.parentNode) row.parentNode.removeChild(row);
            toast('Usunięto osobę: ' + u.name);
          });
        });
        var stf = $('#st-form', w);
        if (stf) stf.addEventListener('submit', function (ev) {
          ev.preventDefault();
          var tok = $('#st-token', w), repo = $('#st-repo', w);
          var changed = false;
          if (tok && tok.value.trim()) { S.cfg.token = tok.value.trim(); changed = true; }
          if (repo && repo.value.trim() && repo.value.trim() !== S.cfg.repo) {
            S.cfg.repo = repo.value.trim(); changed = true;
            S.base = null; S.sha = null; S.missing = false; persist();
          }
          saveCfg();
          closeModal(w);
          recompute(); render();
          toast('Zapisano ustawienia ✓');
          if (changed) sync();
        });
        var nb = $('#st-notif', w);
        if (nb) nb.addEventListener('click', function () {
          Notification.requestPermission().then(function (p) {
            closeModal(w);
            if (p === 'granted') { store.del('notified'); toast('Powiadomienia włączone ✓'); maybeNotify(); }
          });
        });
        $('#st-export', w).addEventListener('click', exportData);
        $('#st-import', w).addEventListener('click', function () { closeModal(w); importData(); });
        var lo = $('#st-logout', w);
        if (lo) lo.addEventListener('click', function () {
          var msg = S.pending.length ? 'Uwaga: ' + S.pending.length + ' zmian nie zostało jeszcze wysłanych i przepadną.\n' : '';
          if (!confirm(msg + 'Odłączyć to urządzenie? Klucz i kopia danych zostaną usunięte z tego urządzenia (dane w internecie zostają).')) return;
          ['cfg', 'base', 'sha', 'pending', 'lastSync', 'notified'].forEach(store.del);
          location.hash = '#/';
          location.reload();
        });
      }
    });
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 1000);
  }
  function exportData() {
    download('petrolheads-kopia-' + todayISO() + '.json', JSON.stringify(data(), null, 1), 'application/json');
  }
  function importData() {
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        try {
          var d = JSON.parse(rd.result);
          if (!d || !Array.isArray(d.vehicles)) throw new Error('To nie jest plik z danymi dziennika.');
          var cnt = d.vehicles.length + ' pojazdów, ' + (d.entries || []).length + ' wpisów, ' + (d.tasks || []).length + ' zadań';
          var hasData = data().vehicles.length > 0;
          if (hasData && !confirm('Wczytać plik (' + cnt + ')?\nObecne dane w dzienniku zostaną ZASTĄPIONE dla wszystkich.')) return;
          commit({ t: 'replace', data: d });
          toast('Wczytano: ' + cnt);
        } catch (e) { alert('Nie udało się wczytać pliku: ' + e.message); }
      };
      rd.readAsText(f, 'utf-8');
    });
    inp.click();
  }

  /* ---------- nowa wersja aplikacji */
  // Numer najnowszej wersji jest w sw.js (mały plik). Aplikacja otwarta od nowa sama pobiera najnowsze pliki –
  // sprawdzanie jest dla tej, która długo działa w tle (np. zainstalowana na telefonie).
  var UPDATE_MS = 10 * 60000, lastCheck = 0, updating = false;
  function newerThan(a, b) {
    a = a.split('.'); b = b.split('.');
    for (var i = 0; i < 3; i++) {
      var x = Number(a[i]) || 0, y = Number(b[i]) || 0;
      if (x !== y) return x > y;
    }
    return false;
  }
  // Promise z numerem nowszej wersji albo '' (mamy najnowszą)
  function checkUpdate() {
    lastCheck = Date.now();
    return fetch('sw.js', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (txt) {
      var m = /VERSION = '([\d.]+)'/.exec(txt);
      if (!m) throw new Error('brak numeru wersji');
      S.update = newerThan(m[1], APP_VERSION) ? m[1] : '';
      return S.update;
    });
  }
  // w tle: przy otwarciu, po powrocie do aplikacji i co UPDATE_MS, gdy jest na ekranie
  function quietCheck() {
    if (!backend() || updating || S.update || navigator.onLine === false || Date.now() - lastCheck < UPDATE_MS) return;
    checkUpdate().then(function (v) {
      if (!v) return;
      render();
      toast('Jest nowa wersja aplikacji (' + v + ')', 5000);
      if (store.get('updNotified', '') === v) return; // powiadomienie systemowe raz na wersję
      store.set('updNotified', v);
      notify('Petrolheads: nowa wersja ' + v, 'Otwórz aplikację i stuknij „Aktualizuj”.', 'ph-update');
    }, function () { /* spróbujemy później */ });
  }
  function updateNotice() {
    if (!S.update || S.updateHide === S.update) return '';
    return '<div class="notice" style="' + carVars(ACCENT) + '"><h3>Jest nowa wersja aplikacji</h3>' +
      '<p class="muted small num">Nowa: ' + esc(S.update) + ', masz: ' + APP_VERSION + '. Wpisy i ustawienia zostaną bez zmian.</p>' +
      '<div class="actions"><button class="btn btn-car btn-sm" data-act="update">' + icon('download') + 'Aktualizuj</button>' +
      '<button class="btn btn-sm btn-ghost" data-act="update-hide">Później</button></div></div>';
  }
  // pobiera pliki prosto z serwera, odświeża service workera i otwiera aplikację od nowa;
  // niewysłane zmiany są w pamięci urządzenia, więc nie przepadają
  function applyUpdate(btn) {
    if (updating) return;
    updating = true;
    var label = btn && btn.innerHTML, sw = navigator.serviceWorker;
    if (btn) { btn.disabled = true; btn.textContent = 'Aktualizuję…'; }
    Promise.all(['./', 'index.html', 'styles.css', 'logos.js', 'app.js'].map(function (u) {
      return fetch(u, { cache: 'reload' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); });
    })).then(function () {
      if (!sw || !sw.getRegistration) return;
      return Promise.race([sleep(8000), sw.getRegistration().then(function (reg) { return reg && reg.update(); }).catch(function () { /* */ })]);
    }).then(function () { location.reload(); }, function () {
      updating = false;
      if (btn) { btn.disabled = false; btn.innerHTML = label; }
      var ver = $('#st-ver');
      if (ver) ver.textContent = 'Masz wersję ' + APP_VERSION + '. Nowa (' + S.update + ') jeszcze się nie pobrała.';
      toast('Nie udało się zaktualizować. Sprawdź internet i spróbuj ponownie.', 5000);
    });
  }

  /* ---------- kalendarz (.ics) */
  function icsEscape(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, function (c) { return '\\' + c; }); }
  function makeIcs(r) {
    var dt = r.date.replace(/-/g, '');
    var endD = parseISO(r.date);
    endD.setDate(endD.getDate() + 1);
    var dtEnd = isoOf(endD).replace(/-/g, '');
    var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    var summary = r.v.name + ': ' + r.title;
    var desc = partsText(r) + (r.note ? ' – ' + r.note : '');
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Petrolheads//dziennik napraw//PL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'BEGIN:VEVENT', 'UID:' + uid() + '@petrolheads', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + dt, 'DTEND;VALUE=DATE:' + dtEnd,
      'SUMMARY:' + icsEscape(summary), 'DESCRIPTION:' + icsEscape(desc),
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape(summary), 'TRIGGER:-P7D', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape(summary), 'TRIGGER:-PT15H', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  }

  /* ---------- powiadomienia systemowe */
  function notify(title, body, tag) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    var opts = { body: body, tag: tag || 'petrolheads', icon: 'icon-192.png', badge: 'icon-192.png' };
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready.then(function (reg) { reg.showNotification(title, opts); }).catch(function () { /* */ });
    } else {
      try { new Notification(title, opts); } catch (e) { /* np. Android bez SW */ }
    }
  }
  function maybeNotify() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (store.get('notified', null) === todayISO()) return;
    var due = allDue().filter(function (r) { return r.kind !== 'task'; });
    if (!due.length) return;
    store.set('notified', todayISO());
    notify('Petrolheads: ' + due.length + ' ' + plural(due.length, 'przypomnienie', 'przypomnienia', 'przypomnień'),
      due.slice(0, 5).map(function (r) { return r.v.name + ' – ' + r.title; }).join('\n'), 'ph-daily');
  }

  /* ------------------------------------------------------------------ zdarzenia */
  var installEvt = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; if (!backend() || parseRoute().name === 'home') render(); });
  window.addEventListener('appinstalled', function () { installEvt = null; store.set('installHidden', true); render(); });

  var ACTIONS = {
    settings: function () { openSettings(); },
    mileage: function (el) { var v = findVehicle(el.getAttribute('data-id')); if (v) openMileage(v); },
    'entry-add': function (el) { var v = findVehicle(el.getAttribute('data-id')); if (v) openEntry(v, null); },
    'entry-edit': function (el) {
      var e = data().entries.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
      if (e) openEntry(findVehicle(e.vehicleId), e);
    },
    'task-add': function (el) { var v = findVehicle(el.getAttribute('data-id')); if (v) openTask(v, null); },
    'task-edit': function (el) {
      var t = data().tasks.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
      if (t) openTask(findVehicle(t.vehicleId), t);
    },
    'guide-add': function () { openGuideItem('guide', null); },
    'guide-edit': function (el) { var g = byId(guideItems(data()), el); if (g) openGuideItem('guide', g); },
    'link-add': function () { openGuideItem('link', null); },
    'link-edit': function (el) { var l = byId(guideLinks(data()), el); if (l) openGuideItem('link', l); },
    'vehicle-add': function () { openVehicle(null); },
    'vehicle-edit': function (el) { var v = findVehicle(el.getAttribute('data-id')); if (v) openVehicle(v); },
    'rem-done': function (el) {
      if (!confirm('Oznaczyć to przypomnienie jako zrobione?')) return;
      commit({ t: 'next.done', id: el.getAttribute('data-id'), done: true });
      toast('Oznaczono jako zrobione ✓');
    },
    ics: function (el) {
      var v = findVehicle(el.getAttribute('data-v'));
      if (!v) return;
      var kind = el.getAttribute('data-kind'), id = el.getAttribute('data-id');
      var r = remindersFor(v).filter(function (x) { return x.kind === kind && (kind !== 'service' || x.entry.id === id); })[0];
      if (r && r.date) download('przypomnienie-' + v.id + '.ics', makeIcs(r), 'text/calendar');
    },
    'pf-user': function (el) { var u = findUser(el.getAttribute('data-id')); if (u) becomeUser(u); },
    'pf-back': function () {
      var dr = S.pf && S.pf.draft;
      S.pf = { step: 'who', name: dr && dr.isNew ? dr.name : '' };
      render(); window.scrollTo(0, 0);
    },
    'pf-save': function () { saveProfile(); },
    'import': function () { importData(); },
    update: function (el) { applyUpdate(el); },
    'update-hide': function () { S.updateHide = S.update; render(); },
    'toggle-due': function () { S.showAllDue = !S.showAllDue; render(); },
    'install-hide': function () { store.set('installHidden', true); render(); },
    install: function () {
      if (!installEvt) return;
      installEvt.prompt();
      installEvt.userChoice.then(function () { installEvt = null; render(); });
    }
  };
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var fn = ACTIONS[el.getAttribute('data-act')];
    if (fn) { e.preventDefault(); fn(el, e); }
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t) return;
    if (t.id === 'hist-q') {
      S.q = t.value;
      var v = findVehicle(t.getAttribute('data-v')), box = $('#hist-list');
      if (v && box) box.innerHTML = historyList(v, data().entries.filter(function (x) { return x.vehicleId === v.id; }));
    }
    // ekran wyboru osoby / pojazdów: zapamiętujemy wpisane wartości, bo synchronizacja w tle może przerysować stronę
    if (t.id === 'pf-name' && S.pf) S.pf.name = t.value;
    if (t.id === 'pf-dname' && S.pf && S.pf.draft) S.pf.draft.name = t.value;
  });
  document.addEventListener('change', function (e) {
    var t = e.target, dr = S.pf && S.pf.draft;
    if (!t || !dr) return;
    if (t.classList && t.classList.contains('pf-v')) {
      dr.vehicles = (dr.vehicles || []).filter(function (id) { return id !== t.value; });
      if (t.checked) dr.vehicles.push(t.value);
    } else if (t.id === 'pf-serwis') {
      dr.serwis = t.checked;
      var box = $('.vpicks');
      if (box) box.classList.toggle('off', t.checked);
    }
  });
  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'pf-who-form') {
      e.preventDefault();
      var name = $('#pf-name').value.trim();
      if (!name) { $('#pf-err').textContent = 'Wpisz imię.'; $('#pf-name').focus(); return; }
      var ex = userByName(name);
      if (ex) { becomeUser(ex); return; } // ta osoba już jest – po prostu nią zostajemy
      S.pf = { step: 'cars', from: 'who', draft: { id: uid(), name: name, vehicles: [], serwis: false, isNew: true } };
      render(); window.scrollTo(0, 0);
      return;
    }
    if (!e.target || e.target.id !== 'setup-form') return;
    e.preventDefault();
    var f = e.target, errBox = $('#s-err');
    var tok = $('#s-token').value.trim(), repo = ($('#s-repo').value || DEFAULT_REPO).trim();
    if (!tok) { errBox.textContent = 'Wpisz klucz dostępu.'; errBox.classList.remove('hidden'); return; }
    var btn = f.querySelector('button[type="submit"]');
    btn.disabled = true; btn.textContent = 'Łączenie…';
    S.cfg = { who: S.cfg.who || '', userId: S.cfg.userId || '', token: tok, repo: repo };
    GitHubBackend.get().then(function (r) {
      saveCfg();
      if (r.missing) { S.missing = true; S.base = null; S.sha = null; }
      else if (!r.unchanged) { S.missing = false; S.base = r.data; S.sha = r.sha; }
      lastPull = Date.now();
      S.lastSync = nowISO(); store.set('lastSync', S.lastSync);
      S.status = 'ok';
      persist(); recompute(); render();
      toast('Połączono ✓');
    }, function (err) {
      S.cfg.token = '';
      errBox.textContent = errorText(err);
      errBox.classList.remove('hidden');
      btn.disabled = false; btn.textContent = 'Połącz';
    });
  });

  window.addEventListener('hashchange', onRoute);
  // zmiana układu przy obrocie telefonu albo zmianie wielkości okna (progi jak w styles.css)
  ['(min-width: 600px)', '(min-width: 1024px)'].forEach(function (q) {
    var m = window.matchMedia ? window.matchMedia(q) : null;
    if (!m) return;
    var again = function () { render(); };
    if (m.addEventListener) m.addEventListener('change', again); else if (m.addListener) m.addListener(again); // starsze Safari
  });
  // Autosynchronizacja: od razu po każdej zmianie (scheduleSync), po powrocie do aplikacji,
  // po odzyskaniu internetu i co POLL_MS, dopóki aplikacja jest na ekranie.
  window.addEventListener('online', function () { sync(); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { sync({ quiet: true }); quietCheck(); } });
  window.addEventListener('focus', function () { sync({ quiet: true }); quietCheck(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) sync({ quiet: true }); });
  setInterval(function () {
    if (document.visibilityState === 'visible') { sync({ quiet: true }); quietCheck(); }
    else if (S.pending.length && Date.now() - lastPull > 60000) sync({ quiet: true });
  }, POLL_MS);
  // druga karta / okno na tym samym urządzeniu zmieniła dane – wczytaj je, żeby nie nadpisać jej zmian
  var storageTimer = null;
  window.addEventListener('storage', function (e) {
    if (!e.key || e.key.indexOf(NS) !== 0) return;
    var k = e.key.slice(NS.length);
    if (k !== 'base' && k !== 'sha' && k !== 'pending') return;
    clearTimeout(storageTimer);
    storageTimer = setTimeout(function () {
      S.base = store.get('base', null); S.sha = store.get('sha', null); S.pending = store.get('pending', []);
      recompute(); render();
    }, 60);
  });

  if ('serviceWorker' in navigator && !TEST_SEED) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* */ }); });
  }

  // starsze Safari nie zna „gap” w układzie flex – wtedy styles.css używa marginesów (.no-gap)
  (function () {
    var t = document.createElement('div');
    t.setAttribute('style', 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden');
    t.appendChild(document.createElement('i')); t.appendChild(document.createElement('i'));
    document.body.appendChild(t);
    if (t.scrollHeight !== 1) document.documentElement.className += ' no-gap';
    document.body.removeChild(t);
  })();

  // start
  recompute();
  onRoute();
  if (backend()) sync();
  var prevVer = store.get('ver', null);
  if (prevVer !== APP_VERSION) store.set('ver', APP_VERSION);
  if (prevVer && backend() && newerThan(APP_VERSION, prevVer)) {
    toast('Zaktualizowano aplikację do wersji ' + APP_VERSION + ' ✓', 4000);
    // powiadomienie „nowa wersja” jest już nieaktualne
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      navigator.serviceWorker.getRegistration().then(function (reg) { return reg && reg.getNotifications ? reg.getNotifications({ tag: 'ph-update' }) : []; })
        .then(function (list) { list.forEach(function (n) { n.close(); }); }).catch(function () { /* */ });
    }
  }
})();
