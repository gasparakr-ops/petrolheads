/* Petrolheads – dziennik napraw.
 *
 * Dziennik wspólny: dane leżą w pliku dane.json w PRYWATNYM repozytorium GitHuba i są czytane / zapisywane
 * przez GitHub API (każde urządzenie ma własną kopię i kolejkę zmian, więc działa też offline).
 * Dziennik założony w aplikacji: dane są tylko na tym urządzeniu.
 * Kont i uprawnień wewnątrz jednego dziennika pilnuje aplikacja (nie serwer); osobne dzienniki to osobne repozytoria i klucze.
 * Kod celowo nie używa nowszych funkcji niż Chrome 109 / Firefox 115 – to ostatnie wersje na Windows 7.
 */
(function () {
  'use strict';

  // index.html z poprzedniej wersji (z pamięci przeglądarki) nie zna nowych plików – wtedy wczytujemy je sami
  if (!window.PH_REM || !window.PH_KONTO) {
    if (!window.PH_RETRY) {
      window.PH_RETRY = 1;
      ['reminders.js', 'konto.js', 'app.js'].forEach(function (src) {
        var el = document.createElement('script');
        el.src = src; el.async = false;
        document.body.appendChild(el);
      });
    }
    return;
  }
  var REM = window.PH_REM, K = window.PH_KONTO;

  var APP_VERSION = '2.3.0'; // przy nowej wersji zmień też VERSION w sw.js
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
  var DATE_WARN_DAYS = REM.DATE_WARN_DAYS;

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
  // ściąga dla nowego dziennika (ogólna, bez konkretnych aut)
  var GUIDE_NEW = [
    ['Olej silnikowy i filtr oleju', '15 000 km albo co rok'],
    ['Filtr powietrza', '15 000–30 000 km'],
    ['Filtr kabinowy', '15 000 km albo co rok'],
    ['Filtr paliwa', '30 000–60 000 km'],
    ['Klocki hamulcowe', '30 000–60 000 km (najpierw sprawdzić zużycie)'],
    ['Tarcze hamulcowe', '40 000–70 000 km (najpierw sprawdzić zużycie)'],
    ['Rozrząd', 'według instrukcji pojazdu'],
    ['Płyn hamulcowy', 'co 2 lata']
  ];
  var CODE_MINUTES = { device: 10, invite: 24 * 60, reset: 24 * 60 };
  var MIN_PASS = 6;
  var BACKUP_DAYS = 30;
  var CONTACT_ASK_DAYS = 7; // „Później” przy pytaniu o telefon i e-mail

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
    cart: '<path d="M2 3h3l2.6 12h11L21 7H6"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
    users: '<circle cx="9" cy="8" r="3.6"/><path d="M2 20.5c0-3.9 3.1-6.2 7-6.2s7 2.3 7 6.2"/><path d="M15.5 4.7a3.6 3.6 0 0 1 0 6.6M18 14.8c2.4.8 4 2.7 4 5.7"/>',
    qr: '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3z"/><path d="M14 14h3v3h-3zM21 14v.01M17.5 21H14M21 17.5V21h-.01"/>',
    camera: '<path d="M22 18.5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2h3.5l1.7-3h5.6l1.7 3H20a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18.5h2"/>',
    mail: '<rect x="2.5" y="4.5" width="19" height="15" rx="2.5"/><path d="M3 7l9 6 9-6"/>',
    sms: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 8.5h8M8 12h5"/>',
    key: '<circle cx="8" cy="15.5" r="4.5"/><path d="M11.3 12.2L20.5 3M16.5 7l3 3"/>',
    link: '<path d="M10 13.5a4.5 4.5 0 0 0 6.8.5l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.6 1.7"/><path d="M14 10.5a4.5 4.5 0 0 0-6.8-.5l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.6-1.7"/>',
    out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    eye: '<path d="M1.5 12S5.5 4.5 12 4.5 22.5 12 22.5 12 18.5 19.5 12 19.5 1.5 12 1.5 12z"/><circle cx="12" cy="12" r="3"/>',
    next: '<path d="M9 6l6 6-6 6"/>'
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
  // liczenie terminów jest w reminders.js (wspólne z zadaniem, które wysyła e-maile)
  var isFullDate = REM.isFullDate, parseISO = REM.parseISO, fmtNum = REM.fmtNum, fmtDate = REM.fmtDate, plural = REM.plural, summarize = REM.summarize;
  function daysUntil(iso) { return REM.daysBetween(todayISO(), iso); }
  function addMonths(iso, n) {
    var d = parseISO(iso), day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + n);
    var last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return isoOf(d);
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
  function dayOf(iso) { return iso ? fmtDate(isoOf(new Date(iso))) : '—'; } // dzień według zegara tego urządzenia
  function one(list, id) { return list.filter(function (x) { return x.id === id; })[0] || null; }
  function patch(obj, op) { if (obj) { Object.keys(op.fields).forEach(function (k) { obj[k] = clone(op.fields[k]); }); obj.updatedAt = op.at; } }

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
  var dead = false;     // urządzenie właśnie odłączone – nic już nie zapisujemy
  var dropping = false; // trwa odłączanie na życzenie
  var store = {
    get: function (k, def) {
      try { var v = localStorage.getItem(NS + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; }
    },
    set: function (k, v) { if (dead) return; try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) { console.warn(e); } },
    del: function (k) { try { localStorage.removeItem(NS + k); } catch (e) { /* */ } }
  };

  var S = {
    cfg: store.get('cfg', null) || { token: '', repo: '', who: '' },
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
    d.devices = d.devices || []; // połączone urządzenia
    d.pairs = d.pairs || [];     // wydane kody (bez samych kodów)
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
  // wszystkie pojazdy w dzienniku (do przydzielania przez serwis)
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

  /* ------------------------------------------------------------------ operacje (scalane z danymi z serwera) */
  function upsert(list, obj) {
    for (var i = 0; i < list.length; i++) if (list[i].id === obj.id) { list[i] = clone(obj); return; }
    list.push(clone(obj));
  }
  // Kontakt wpisany kiedyś przy pojeździe, taki sam jak na koncie tej osoby, przechodzi na konto (razem z włączoną wysyłką),
  // żeby po zmianie albo usunięciu adresu na koncie nie został przy pojeździe stary.
  function takeContact(d, u) {
    if (u.serwis || !u.contact) return;
    d.vehicles.forEach(function (v) {
      var own = v.contact;
      if ((u.vehicles || []).indexOf(v.id) < 0 || !REM.sameContact(own, u.contact)) return;
      if (own.ok && !(u.notify && u.notify.mail)) u.notify = { mail: true, sms: !!(own.sms || (u.notify && u.notify.sms)), at: own.at, by: own.by };
      v.contact = null;
    });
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
      case 'user.put':
        v = one(d.users, op.user.id);
        upsert(d.users, op.user);
        // wersja 1.6 nie zna haseł ani kontaktów – zapis z niej nie może ich skasować
        if (v) ['auth', 'contact', 'notify', 'noContactAsk'].forEach(function (k) { if (v[k] && !op.user[k]) one(d.users, op.user.id)[k] = v[k]; });
        break;
      case 'user.patch':
        v = one(d.users, op.id);
        patch(v, op);
        if (v && (op.fields.contact || op.fields.vehicles)) takeContact(d, v);
        break;
      case 'user.del':
        d.users = d.users.filter(function (x) { return x.id !== op.id; });
        d.devices.forEach(function (x) { if (x.uid === op.id) x.off = true; });
        break;
      case 'pair.put':
        var old = new Date(new Date(op.at).getTime() - 7 * 86400000).toISOString();
        d.pairs = d.pairs.filter(function (p) { return p.exp > old; }); // stare kody znikają same
        upsert(d.pairs, op.pair);
        break;
      case 'pair.use': v = one(d.pairs, op.id); if (v) { v.used = op.at; v.dev = op.dev; } break;
      case 'device.put': upsert(d.devices, op.device); break;
      case 'device.off': v = one(d.devices, op.id); if (v) v.off = true; break;
      case 'device.del': d.devices = d.devices.filter(function (x) { return x.id !== op.id; }); break;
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
        patch(one(d.vehicles, op.id), op);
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
      case 'weekly.set': d.weekly = op.email ? { email: op.email, at: op.at, by: op.by } : null; break; // kopia co tydzień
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
      case 'weekly.set': return 'kopia co tydzień: ' + (op.email ? 'włączona' : 'wyłączona');
      case 'user.put': return 'konto: ' + op.user.name + ', ' + (op.user.serwis ? 'serwis (wszystkie pojazdy)' : (op.user.vehicles || []).length + ' poj.');
      case 'user.patch': return op.fields.auth ? 'nowe hasło do konta' : ('contact' in op.fields && !op.fields.name ? 'dane kontaktowe: ' : 'zmiana konta: ') + ((one(d.users, op.id) || {}).name || '');
      case 'user.own': return 'mój pojazd: ' + vname(op.vehicleId);
      case 'user.del': return 'usunięto konto: ' + (op.name || '');
      case 'pair.put': return op.pair.kind === 'invite' ? 'zaproszenie do dziennika' : op.pair.kind === 'reset' ? 'kod do nowego hasła' : 'kod do łączenia urządzenia';
      case 'pair.use': return 'użyto kodu';
      case 'device.put': return 'połączono urządzenie: ' + op.device.name;
      case 'device.off': case 'device.del': return 'odłączono urządzenie' + (op.name ? ': ' + op.name : '');
    }
    return op.t;
  }
  // którego pojazdu dotyczy zmiana – żeby komunikat „Nowa zmiana” dostały tylko osoby, które go widzą
  // ('' = nie dotyczy pojazdu, '?' = nie wiadomo)
  function opRef(op) {
    var d = data(), x;
    switch (op.t) {
      case 'entry.put': return op.entry.vehicleId;
      case 'task.put': return op.task.vehicleId;
      case 'entry.del': case 'next.done': x = one(d.entries, op.id); return x ? x.vehicleId : '?';
      case 'task.del': x = one(d.tasks, op.id); return x ? x.vehicleId : '?';
      case 'vehicle.add': return op.vehicle.id;
      case 'vehicle.patch': case 'vehicle.del': case 'mileage': return op.id;
      case 'user.put': case 'user.patch': case 'user.own': case 'user.del': return '';
      case 'pair.put': case 'pair.use': case 'device.put': case 'device.off': case 'device.del': return '';
      case 'guide.put': case 'guide.del': case 'link.put': case 'link.del': case 'weekly.set': return '';
    }
    return '?';
  }
  /* ---------- uprawnienia
     Serwis może wszystko. Pozostałe osoby: tylko swoje pojazdy i swoje konto (z telefonem i e-mailem),
     bez zmiany roli, listy pojazdów i bez włączania wysyłki e-maili, SMS-ów i kopii. */
  function anySerwis() { return data().users.some(function (u) { return u.serwis; }); }
  function lastSerwis(id) {
    var s = data().users.filter(function (u) { return u.serwis; });
    return s.length === 1 && s[0].id === id;
  }
  function allowed(op, all) {
    var d = data(), me = currentUser(), x;
    if (op.t === 'user.put' && !d.users.length) return true; // pierwsze konto w dzienniku
    if (!me) return false;
    if (op.t === 'user.del' && lastSerwis(op.id) && d.users.length > 1) return false;
    if (op.t === 'user.patch' && op.fields.serwis === false && lastSerwis(op.id)) return false;
    if (me.serwis) return true;
    switch (op.t) {
      case 'user.patch':
        return op.id === me.id && Object.keys(op.fields).every(function (k) {
          return ['name', 'auth', 'contact', 'noContactAsk'].indexOf(k) >= 0 || (k === 'serwis' && !anySerwis());
        });
      case 'user.del': return op.id === me.id;
      case 'user.own':
        return op.id === me.id && all.some(function (o) { return o.t === 'vehicle.add' && o.vehicle.id === op.vehicleId; });
      case 'vehicle.add': return !findVehicle(op.vehicle.id) && !op.vehicle.contact;
      case 'vehicle.patch': if ('contact' in op.fields) return false; break;
      case 'vehicle.del': case 'replace': case 'user.put': case 'weekly.set': return false;
      case 'pair.put': return op.pair.kind === 'device' && op.pair.uid === me.id;
      case 'pair.use': x = one(d.pairs, op.id); return !!x && x.uid === me.id;
      case 'device.put': return op.device.id === DEVICE && op.device.uid === me.id;
      case 'device.off': case 'device.del': x = one(d.devices, op.id); return !!x && x.uid === me.id;
      case 'guide.put': case 'guide.del': case 'link.put': case 'link.del': return true;
    }
    x = opRef(op);
    return x !== '?' && canSeeId(x);
  }
  function commit(ops) {
    if (!Array.isArray(ops)) ops = [ops];
    if (!ops.every(function (op) { return allowed(op, ops); })) {
      toast('Twoje konto nie ma do tego uprawnień.', 5000);
      throw new Error('brak uprawnień: ' + ops.map(function (o) { return o.t; }).join(', '));
    }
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

  // cfg: null = połączenie tego urządzenia; probe() podstawia tu inne, żeby sprawdzić klucz lub kod
  var GitHubBackend = {
    cfg: null,
    req: function (url, opts) {
      opts = opts || {};
      var headers = {
        'Accept': 'application/vnd.github+json',
        'Authorization': 'Bearer ' + (this.cfg || S.cfg).token.trim()
      };
      Object.keys(opts.headers || {}).forEach(function (k) { headers[k] = opts.headers[k]; });
      return fetch(url, { method: opts.method || 'GET', headers: headers, body: opts.body, cache: 'no-store' })
        .catch(function (err) { var e = new Error('Brak połączenia z internetem'); e.offline = true; e.cause = err; throw e; });
    },
    url: function (path) {
      return 'https://api.github.com/repos/' + (this.cfg || S.cfg).repo.trim() + '/contents/' + (path || DATA_PATH);
    },
    // inny plik z repozytorium dziennika (tylko odczyt)
    file: function (path, tag) {
      return this.req(this.url(path), { headers: tag ? { 'If-None-Match': tag } : {} }).then(function (r) {
        if (r.status === 304) return { unchanged: true };
        if (r.status === 404) return { missing: true };
        if (!r.ok) throw httpError(r.status);
        return r.json().then(function (j) { return { tag: r.headers.get('ETag'), text: b64decode(j.content) }; });
      });
    },
    get: function () {
      var self = this, h = {};
      // zapytanie warunkowe: gdy plik się nie zmienił, GitHub odpowiada 304 i nie liczy tego do limitu zapytań
      if (!self.cfg && etag.tag && etag.sha && etag.sha === S.sha) h['If-None-Match'] = etag.tag;
      return self.req(self.url(), { headers: h }).then(function (r) {
        if (r.status === 304) return { unchanged: true };
        if (r.status === 404) {
          // brak pliku czy brak repozytorium?
          return self.req('https://api.github.com/repos/' + (self.cfg || S.cfg).repo.trim()).then(function (r2) {
            if (!r2.ok) return toErr(r2).then(function (e) { throw e; });
            return { missing: true };
          });
        }
        if (!r.ok) return toErr(r).then(function (e) { throw e; });
        var tag = r.headers.get('ETag');
        return r.json().then(function (j) {
          if (!self.cfg) etag = { tag: tag, sha: j.sha };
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

  // Dziennik założony na tym urządzeniu: nic nie wychodzi do internetu, zmiany od razu trafiają do kopii w pamięci.
  var DeviceBackend = {
    get: function () { return Promise.resolve({ unchanged: true }); },
    put: function () { return Promise.resolve({ sha: 'lokalny' }); }
  };
  function isLocal() { return S.cfg.mode === 'local'; }

  function backend() {
    if (TEST_SEED) return LocalBackend;
    if (isLocal()) return DeviceBackend;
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
      if (!dropping) afterSync();
      if (syncAgain) { syncAgain = false; sync(); }
    });
  }
  var asked = false;
  // po każdej udanej synchronizacji: czy to urządzenie nadal ma dostęp, czy hasło konta jest na miejscu
  function afterSync() {
    if (isLocal() || S.status !== 'ok' || dead) return;
    var dev = one(data().devices, DEVICE), me = currentUser();
    if (dev && dev.off) { wipe('To urządzenie zostało odłączone od dziennika.'); return; }
    loadMarks();
    if (!me) return;
    var ops = [];
    if (me.auth) {
      if (!S.cfg.auth || S.cfg.auth.hash !== me.auth.hash) { S.cfg.auth = clone(me.auth); saveCfg(); }
    } else if (S.cfg.auth) ops.push({ t: 'user.patch', id: me.id, fields: { auth: clone(S.cfg.auth) } }); // skasowane przez starą wersję aplikacji
    if (!dev || dev.uid !== me.id) ops.push(deviceOp(me.id));
    if (ops.length) commit(ops);
    var cw = S.codeWatch, p = cw && one(data().pairs, cw.id);
    if (p && p.used) { S.codeWatch = null; cw.done(); }
    // najwyżej jedno pytanie na jedno uruchomienie aplikacji
    if (asked || stack.length || parseRoute().name !== 'home') return;
    if (!me.auth && !S.cfg.auth && !store.get('pwAsk', false)) {
      asked = true;
      store.set('pwAsk', true);
      openPassword(true);
    } else if (needsContact(me)) {
      asked = true;
      store.set('contactAsk', { id: me.id, day: todayISO() });
      openContact(true);
    }
  }
  function idle() { return syncing ? sleep(120).then(idle) : Promise.resolve(); }
  // wysyła wszystko, co czeka; błąd, gdy się nie udało
  function flush() {
    clearTimeout(syncTimer);
    return idle().then(function () { return S.pending.length ? sync({ pull: false }) : null; }).then(function () {
      if (S.pending.length) throw S.error || new Error('Nie udało się zapisać zmian.');
    });
  }
  function deviceName() {
    var ua = navigator.userAgent || '';
    var sys = /iPhone/.test(ua) ? 'iPhone' : platform() === 'ios' ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Urządzenie';
    var web = /Edg/.test(ua) ? 'Edge' : /OPR/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
    return sys + (web ? ', ' + web : '');
  }
  function deviceOp(userId) { return { t: 'device.put', device: { id: DEVICE, uid: userId, name: deviceName(), at: nowISO() } }; }
  // usuwa z urządzenia klucz i kopię danych i otwiera aplikację od nowa
  function wipe(msg) {
    if (dead) return;
    ['cfg', 'base', 'sha', 'pending', 'lastSync', 'notified', 'device', 'pwAsk', 'contactAsk', 'backup', 'tries', 'marks'].forEach(store.del);
    if (msg) store.set('bye', msg);
    dead = true; // nic już nie zapisujemy
    try { history.replaceState(null, '', '#/'); } catch (e) { /* */ }
    location.reload();
  }
  function errorText(err, repo) {
    if (!err) return '';
    if (err.offline) return repo ? 'Brak połączenia z internetem.' : 'Brak internetu – zmiany zapiszą się same, gdy wróci połączenie.';
    if (err.status === 401) return repo ? 'Klucz jest nieprawidłowy albo wygasł.' : 'Klucz do dziennika wygasł albo został usunięty. Poproś serwis o nowy kod albo wpisz nowy klucz w Ustawieniach.';
    if (err.status === 403) return 'Klucz nie ma uprawnień do zapisu (potrzebne: Contents – Read and write) albo GitHub chwilowo ogranicza ruch.';
    if (err.status === 404) return 'Nie znaleziono dziennika „' + (repo || S.cfg.repo) + '” albo klucz nie ma do niego dostępu.';
    return 'Błąd synchronizacji: ' + (err.message || err);
  }

  /* ------------------------------------------------------------------ przypomnienia */
  var unitOf = REM.unitOf, warnFor = REM.warnFor, worse = REM.worse, RANK = REM.RANK, partsText = REM.partsText;
  function remindersFor(v) { return REM.forVehicle(v, data().entries, todayISO()); }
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
    return list.sort(REM.sorter(todayISO()));
  }
  function levelLabel(l) { return l === 'overdue' ? 'po terminie' : l === 'soon' ? 'wkrótce' : 'w porządku'; }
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

  /* ------------------------------------------------------------------ znaczki pojazdów */
  // Znaczki marek leżą tylko w prywatnym repozytorium dziennika (znaczki.json) i widać je tylko w tym dzienniku;
  // marka spoza pliku nie ma znaczka. Dziennik bez tego pliku pokazuje rysunek rodzaju pojazdu.
  var MARKS_PATH = 'znaczki.json', marks = store.get('marks', null), marksAt = 0;
  var KIND_ART = {
    car: '<path d="M9 33H6.5A2.5 2.5 0 0 1 4 30.5v-5a4 4 0 0 1 3-3.9L13.5 20l5-6.8A4 4 0 0 1 21.7 11.5h8a4 4 0 0 1 3 1.4L39 20l2.5.7A3.5 3.5 0 0 1 44 24v6.5a2.5 2.5 0 0 1-2.5 2.5H39M18 33h12M13.5 20H39M25.5 11.5V20"/><circle cx="13.5" cy="33" r="4.5"/><circle cx="34.5" cy="33" r="4.5"/>',
    moto: '<circle cx="10.5" cy="33" r="6.5"/><circle cx="37.5" cy="33" r="6.5"/><path d="M37.5 33L30.5 13.5H26M6 19.5h11c1.5-3 3.5-4.5 6.5-4.5h3.5c3 0 5 2 5.5 4.5L28.5 25H15L6 19.5zM10.5 33H19M18 25l2 9h8l2.5-10"/>',
    tractor: '<circle cx="15.5" cy="31" r="9.5"/><circle cx="15.5" cy="31" r="2"/><circle cx="38" cy="35.5" r="5"/><path d="M25.5 34H33M42 32v-7.5a4 4 0 0 0-4-4H26.5L23.5 8H10v14.5M23.5 20.5h3M35 20.5V13"/>',
    trailer: '<path d="M12.5 33H6.5A2.5 2.5 0 0 1 4 30.5V16h31v17H22.5M35 30.5h9V34"/><circle cx="17.5" cy="33.5" r="5"/>'
  };
  function brandKey(name) {
    var L = window.PH_LOGOS || {};
    name = String(name || '').toLowerCase();
    try { name = name.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* */ }
    for (var k in L) {
      if (Object.prototype.hasOwnProperty.call(L, k) && new RegExp('\\b(?:' + L[k].re + ')\\b').test(name)) return k;
    }
    return '';
  }
  // z pliku bierzemy tylko zarysy znanych marek: same polecenia rysowania, nic innego nie trafi na stronę
  function readMarks(text) {
    var src, out = null;
    try { src = JSON.parse(text).znaczki; } catch (e) { /* zły plik = brak znaczków */ }
    if (src) Object.keys(window.PH_LOGOS || {}).forEach(function (k) {
      if (typeof src[k] === 'string' && src[k].length < 20000 && /^[MLHVCSQTAZ\d\s,.+-]+$/i.test(src[k])) { out = out || {}; out[k] = src[k]; }
    });
    return out;
  }
  function loadMarks() {
    var repo = S.cfg.repo, same = !!marks && marks.repo === repo;
    if (backend() !== GitHubBackend || (same && Date.now() - marksAt < 10 * 60000)) return;
    marksAt = Date.now();
    GitHubBackend.file(MARKS_PATH, same ? marks.tag : null).then(function (r) {
      if (r.unchanged || repo !== S.cfg.repo) return;
      var was = same ? JSON.stringify(marks.m) : '';
      marks = { repo: repo, tag: r.tag || null, m: r.missing ? null : readMarks(r.text) };
      store.set('marks', marks);
      if (JSON.stringify(marks.m) !== was) render();
    }).catch(function () { marksAt = 0; }); // spróbujemy przy następnej synchronizacji
  }
  function vehicleMark(v, cls) {
    var m = isLocal() ? null : marks && marks.repo === S.cfg.repo ? marks.m : undefined;
    if (m === undefined) return ''; // jeszcze nie wiadomo, czy dziennik ma znaczki
    if (!m) return KIND_ART[v.kind] ? '<svg class="vart ' + cls + '" viewBox="0 0 48 48" aria-hidden="true">' + KIND_ART[v.kind] + '</svg>' : '';
    var k = brandKey(v.name);
    if (!k || !m[k]) return '';
    return '<svg class="' + cls + '" viewBox="0 0 24 24" role="img" aria-label="' + esc(window.PH_LOGOS[k].name) + '"><path d="' + esc(m[k]) + '"/></svg>';
  }

  /* ------------------------------------------------------------------ widoki */
  function syncPill() {
    var st = S.status, n = S.pending.length, txt;
    if (TEST_SEED) txt = 'tryb testowy';
    else if (isLocal()) txt = 'Na tym urządzeniu';
    else if (st === 'syncing') txt = 'Zapisuję…';
    else if (st === 'offline') txt = n ? 'Offline · ' + n : 'Offline';
    else if (st === 'error') txt = 'Błąd zapisu';
    else if (n) txt = n + ' do wysłania';
    else if (S.lastSync) txt = 'Zapisano';
    else txt = 'Łączenie…';
    var cls = st === 'idle' ? (n ? 'syncing' : '') : st;
    return '<button id="sync-pill" class="sync ' + cls + '" data-act="settings" title="Synchronizacja i ustawienia"><span class="dot"></span>' + esc(txt) + '</button>';
  }

  var BRAND_HEAD = '<div class="brand brand-solo">' + BRAND + '<div><div class="brand-name">Petrolheads</div><div class="brand-sub">dziennik napraw</div></div></div>';
  // Ekran z formularzem. data-hold: dopóki to ten sam ekran, synchronizacja w tle go nie przerysowuje, więc wpisany tekst nie znika.
  function page(key, title, lead, body, back) {
    return '<div class="setup" data-hold="' + esc(key) + '" style="' + carVars(ACCENT) + '">' +
      (back ? pageHead(title, back) : BRAND_HEAD + '<h1 class="ptitle">' + esc(title) + '</h1>') +
      (lead ? '<p class="lead">' + lead + '</p>' : '') + body + '</div>';
  }
  function pageHead(title, back) {
    return '<div class="pagehead"><a class="plain-back" href="' + back + '" aria-label="Wróć">' + icon('back') + '</a><h1>' + esc(title) + '</h1></div>';
  }
  function choice(href, ico, title, sub) {
    return '<a class="upick" href="' + href + '"><span class="uav serwis">' + icon(ico) + '</span><span class="upick-body"><span class="upick-name">' + title + '</span>' +
      '<span class="upick-sub">' + sub + '</span></span><span class="upick-go">' + icon('next') + '</span></a>';
  }
  function passField(id, label, auto, hint) {
    return '<label class="field"><span>' + label + '</span><div class="inline"><input id="' + id + '" type="password" autocomplete="' + auto + '" autocapitalize="off" spellcheck="false">' +
      '<button type="button" class="btn" data-act="pass-eye" data-id="' + id + '" aria-label="Pokaż hasło" aria-pressed="false">' + icon('eye') + '</button></div>' +
      (hint ? '<div class="hint">' + hint + '</div>' : '') + '</label>';
  }
  var NEW_PASS_HINT = 'Co najmniej ' + MIN_PASS + ' znaków. Zapisz je w bezpiecznym miejscu, bo nikt nie może go odczytać.';
  function formEnd(label, ico) {
    return '<div class="notice err hidden form-err" role="alert"></div><button class="btn btn-car btn-lg btn-block" type="submit">' + icon(ico || 'check') + label + '</button>';
  }
  function fail(form, msg, focusId) {
    var e = form.querySelector('.form-err');
    e.textContent = msg; e.classList.remove('hidden');
    var f = focusId && document.getElementById(focusId);
    if (f) f.focus();
  }
  // blokuje przycisk na czas liczenia / łączenia; zwraca funkcję, która go przywraca
  function busy(form, label) {
    var b = form.querySelector('button[type="submit"]'), was = b.innerHTML, e = form.querySelector('.form-err');
    b.disabled = true; b.textContent = label;
    if (e) e.classList.add('hidden');
    return function () { b.disabled = false; b.innerHTML = was; };
  }
  // przejście na inny ekran od razu (zmiana location.hash działa z opóźnieniem i zamknęłaby okno otwarte tuż po niej)
  function go(hash) {
    if (location.hash !== hash) try { history.pushState(null, '', hash); } catch (e) { location.hash = hash; }
    onRoute();
    window.scrollTo(0, 0);
  }

  /* ---------- start: aplikacja jeszcze bez dziennika */
  function renderStart(r) {
    if (r.name === 'new') {
      return page('nowy', 'Nowy dziennik', 'Dziennik będzie zapisany <b>tylko na tym urządzeniu</b>. Kopię do pliku zrobisz w Ustawieniach.',
        '<form id="new-form" novalidate><label class="field"><span>Twoje imię</span><input id="n-name" autocomplete="given-name" placeholder="np. Ania"></label>' +
        formEnd('Załóż dziennik') + '</form>', '#/');
    }
    if (r.name === 'key') {
      return page('klucz', 'Zaloguj się', 'Na nowym urządzeniu najwygodniej zalogować się <b>kodem</b> z telefonu, na którym aplikacja już działa. Jeśli nie masz takiego telefonu, połącz się kluczem do dziennika.',
        '<a class="btn btn-car btn-lg btn-block" href="#/polacz">' + icon('qr') + 'Mam kod</a>' +
        '<form id="key-form" class="card gap-top" novalidate><h3>Klucz do dziennika</h3>' +
        '<label class="field"><span>Dziennik (repozytorium)</span><input id="k-repo" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="nazwa-konta/nazwa-repozytorium" value="' + esc(S.cfg.repo || '') + '"></label>' +
        '<label class="field"><span>Klucz dostępu</span><input id="k-token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…">' +
        '<div class="hint">Ma go osoba, która założyła dziennik. Po połączeniu podasz imię i hasło do konta.</div></label>' +
        formEnd('Połącz', 'key') + '</form>', '#/');
    }
    return '<div class="setup" data-hold="start' + (installEvt ? '1' : '') + (store.get('installHidden', false) ? '0' : '') + '">' + BRAND_HEAD + installBanner() +
      '<h1 class="ptitle">Zaczynamy</h1><p class="lead">Historia napraw, przeglądy i terminy Twoich pojazdów w jednym miejscu.</p>' +
      '<div class="ulist">' +
      choice('#/nowy', 'plus', 'Załóż nowy dziennik', 'Pusty dziennik na Twoje pojazdy') +
      choice('#/polacz', 'qr', 'Mam kod', 'Z zaproszenia albo z innego mojego urządzenia') +
      choice('#/klucz', 'user', 'Zaloguj się', 'Mam już konto w dzienniku') + '</div></div>';
  }
  function createLocal(form) {
    var name = $('#n-name').value.trim();
    if (!name) return fail(form, 'Wpisz imię.', 'n-name');
    var u = { id: uid(), name: name, vehicles: [], serwis: true, createdAt: nowISO(), updatedAt: nowISO() };
    S.cfg = { mode: 'local', token: '', repo: '', who: name, userId: u.id };
    S.base = normalize({ schema: 1, updatedAt: nowISO(), users: [u],
      guide: GUIDE_NEW.map(function (g, i) { return { id: 'g' + (i + 1), name: g[0], every: g[1] }; }), guideLinks: [] });
    S.sha = 'lokalny'; S.pending = []; S.missing = false; S.status = 'ok'; S.error = null;
    saveCfg(); persist(); recompute();
    store.set('backup', nowISO());
    // prosimy przeglądarkę, żeby nie kasowała danych sama, gdy brakuje miejsca
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { /* */ });
    go('#/');
    toast('Dziennik gotowy. Dodaj pierwszy pojazd.', 4000);
  }

  /* ---------- połączenie z dziennikiem na GitHubie */
  // sprawdza klucz bez ruszania tego, co jest na urządzeniu; { cfg, base, sha, missing }
  function probe(cfg) {
    var b = Object.create(GitHubBackend);
    b.cfg = cfg;
    return b.get().then(function (r) { return { cfg: cfg, base: r.missing ? null : r.data, sha: r.missing ? null : r.sha, missing: !!r.missing }; });
  }
  function adopt(c) {
    return idle().then(function () {
      etag = { tag: null, sha: null };
      S.cfg = c.cfg; S.base = c.base; S.sha = c.sha; S.missing = c.missing; S.pending = [];
      S.status = 'ok'; S.error = null; lastPull = Date.now();
      S.lastSync = nowISO(); store.set('lastSync', S.lastSync);
      saveCfg(); persist(); recompute();
    });
  }
  // zanim urządzenie przejdzie do innego dziennika albo konta
  function confirmSwitch(repo) {
    if (!backend() || TEST_SEED) return true;
    if (isLocal()) return !data().vehicles.length || confirm('Na tym urządzeniu jest dziennik zapisany tylko tutaj. Po połączeniu zniknie z tego urządzenia.\n\nJeśli jest potrzebny, najpierw pobierz kopię w Ustawieniach. Połączyć teraz?');
    if (S.pending.length && !confirm('Uwaga: ' + S.pending.length + ' zmian nie zostało jeszcze wysłanych i przepadną. Połączyć mimo to?')) return false;
    var me = currentUser();
    if (repo !== S.cfg.repo) return confirm('To urządzenie jest połączone z innym dziennikiem. Przełączyć je?');
    return !me || confirm('Jesteś teraz na koncie „' + me.name + '”. Przełączyć to urządzenie na konto z kodu?');
  }
  function connectKey(form) {
    var repo = $('#k-repo').value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, ''), tok = $('#k-token').value.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return fail(form, 'Wpisz nazwę dziennika w postaci: nazwa-konta/nazwa-repozytorium.', 'k-repo');
    if (!tok) return fail(form, 'Wpisz klucz dostępu.', 'k-token');
    if (!confirmSwitch(repo)) return;
    var back = busy(form, 'Łączę…');
    var cfg = { mode: 'github', token: tok, repo: repo, who: '', userId: '', byKey: true };
    probe(cfg).then(adopt).then(function () {
      go('#/');
      toast('Połączono ✓');
    }).catch(function (err) { back(); fail(form, errorText(err, repo), 'k-token'); });
  }

  /* ---------- logowanie na konto */
  // wejście na konto na tym urządzeniu
  function enter(u, msg) {
    S.cfg.userId = u.id; S.cfg.who = u.name; S.cfg.auth = clone(u.auth) || null;
    delete S.cfg.byKey;
    saveCfg(); store.del('tries');
    S.join = null;
    recompute();
    go('#/');
    toast(msg || 'Cześć, ' + u.name + '!');
    afterSync();
    maybeNotify();
  }
  function renderLogin() {
    var users = data().users;
    if (!K.ok) return page('stara', 'Nie da się zalogować', 'Ta przeglądarka nie obsługuje bezpiecznego logowania. Otwórz aplikację w nowszej przeglądarce, pod adresem zaczynającym się od https.', '');
    if (!users.length) {
      return page('pierwsze', 'Załóż konto', 'W tym dzienniku nie ma jeszcze kont. Pierwsze konto dostaje rolę <b>serwis</b>: widzi wszystkie pojazdy i zaprasza kolejne osoby.',
        '<form id="first-form" novalidate><label class="field"><span>Imię</span><input id="f-name" autocomplete="username" placeholder="np. Ania"></label>' +
        passField('f-pass', 'Hasło', 'new-password', NEW_PASS_HINT) + formEnd('Załóż konto') + '</form>');
    }
    var gone = S.cfg.userId;
    return page('logowanie' + (gone ? '-usuniete' : ''), 'Zaloguj się', 'Podaj imię i hasło do swojego konta w tym dzienniku.',
      (gone ? '<div class="notice"><p>Konto ' + (S.cfg.who ? '„' + esc(S.cfg.who) + '” ' : '') + 'zostało usunięte z dziennika.</p></div>' : '') +
      '<form id="login-form" novalidate><label class="field"><span>Imię</span><input id="l-name" autocomplete="username" autocapitalize="words"></label>' +
      passField('l-pass', 'Hasło', 'current-password') + formEnd('Zaloguj się', 'user') + '</form>' +
      '<div class="ulist gap-top">' + choice('#/polacz', 'qr', 'Mam kod', 'Z zaproszenia, z innego urządzenia albo do nowego hasła') + '</div>' +
      (S.cfg.byKey ? '<details><summary>Nie mam hasła</summary><form id="rescue-form" class="card" novalidate>' +
        '<p class="small muted">To urządzenie zostało połączone kluczem do dziennika, więc możesz ustawić nowe hasło do konta.</p>' +
        '<label class="field gap-top"><span>Konto</span><select id="r-user"><option value="">Wybierz…</option>' + sortedUsers().map(function (u) {
          return '<option value="' + esc(u.id) + '">' + esc(u.name) + (u.serwis ? ' (serwis)' : '') + '</option>';
        }).join('') + '</select></label>' + passField('r-pass', 'Nowe hasło', 'new-password', NEW_PASS_HINT) + formEnd('Ustaw hasło i wejdź', 'key') + '</form></details>'
        : '<p class="hint">Nie pamiętasz hasła albo konto jeszcze go nie ma? Poproś osobę z rolą serwis o kod i wybierz „Mam kod”.</p>') +
      '<div class="actions"><button type="button" class="btn btn-ghost btn-block" data-act="unlink">Odłącz to urządzenie od dziennika</button></div>');
  }
  function sortedUsers() { return data().users.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'pl'); }); }
  function firstAccount(form) {
    var name = $('#f-name').value.trim(), pass = $('#f-pass').value;
    if (!name) return fail(form, 'Wpisz imię.', 'f-name');
    if (pass.length < MIN_PASS) return fail(form, 'Hasło musi mieć co najmniej ' + MIN_PASS + ' znaków.', 'f-pass');
    var back = busy(form, 'Zakładam konto…');
    K.hash(pass).then(function (auth) {
      if (data().users.length) { render(true); return; } // ktoś był szybszy
      var u = { id: uid(), name: name, vehicles: [], serwis: true, auth: auth, createdAt: nowISO(), updatedAt: nowISO() };
      commit({ t: 'user.put', user: u });
      enter(u);
    }).catch(function (e) { back(); fail(form, 'Nie udało się założyć konta: ' + e.message); });
  }
  // po 5 złych próbach trzeba odczekać pół minuty
  function lockLeft() { var t = store.get('tries', null); return t && t.n >= 5 ? Math.ceil((t.at + 30000 - Date.now()) / 1000) : 0; }
  function doLogin(form) {
    var name = $('#l-name').value.trim(), pass = $('#l-pass').value;
    if (!name) return fail(form, 'Wpisz imię.', 'l-name');
    if (!pass) return fail(form, 'Wpisz hasło.', 'l-pass');
    if (lockLeft() > 0) return fail(form, 'Za dużo prób. Spróbuj ponownie za ' + lockLeft() + ' s.');
    var back = busy(form, 'Sprawdzam…');
    (navigator.onLine === false ? Promise.resolve() : idle().then(function () { return sync(); })).then(function () {
      var u = userByName(name);
      return K.check(pass, u && u.auth).then(function (ok) {
        if (ok) { enter(u); return; }
        back();
        if (u && !u.auth) return fail(form, 'To konto nie ma jeszcze hasła. Ustaw je na urządzeniu, na którym konto już działa, albo poproś serwis o kod.');
        var t = store.get('tries', null);
        store.set('tries', { n: t && lockLeft() <= 0 && t.n >= 5 ? 1 : (t ? t.n : 0) + 1, at: Date.now() });
        fail(form, 'Imię albo hasło się nie zgadza.', 'l-pass');
      });
    }).catch(function (e) { back(); fail(form, 'Nie udało się zalogować: ' + e.message); });
  }
  function rescue(form) {
    var id = $('#r-user').value, pass = $('#r-pass').value;
    if (!S.cfg.byKey) return;
    if (!id) return fail(form, 'Wybierz konto.', 'r-user');
    if (pass.length < MIN_PASS) return fail(form, 'Hasło musi mieć co najmniej ' + MIN_PASS + ' znaków.', 'r-pass');
    var back = busy(form, 'Zapisuję…');
    K.hash(pass).then(function (auth) {
      var u = findUser(id);
      if (!u) throw new Error('tego konta już nie ma');
      S.cfg.userId = id;
      commit({ t: 'user.patch', id: id, fields: { auth: auth } });
      enter(findUser(id), 'Hasło ustawione ✓');
    }).catch(function (e) { back(); fail(form, 'Nie udało się: ' + e.message); });
  }
  function logout() {
    var me = currentUser();
    if (!me) return;
    if (!me.auth) { toast('Najpierw ustaw hasło, żeby móc się potem zalogować.', 5000); openPassword(); return; }
    if (!confirm('Wylogować konto „' + me.name + '”? Żeby wrócić, trzeba będzie podać hasło.')) return;
    S.cfg.userId = ''; S.cfg.who = ''; S.cfg.auth = null;
    saveCfg();
    go('#/');
  }
  function unlinkDevice() {
    var msg = isLocal() ? 'Usunąć ten dziennik z urządzenia? Jest zapisany tylko tutaj, więc bez kopii przepadnie.'
      : (S.pending.length ? 'Uwaga: ' + S.pending.length + ' zmian nie zostało jeszcze wysłanych i przepadną.\n' : '') +
        'Odłączyć to urządzenie? Klucz i kopia danych znikną z tego urządzenia, a dziennik w internecie zostanie.';
    if (!confirm(msg)) return;
    var bye = isLocal() ? 'Dziennik usunięty z tego urządzenia.' : 'Urządzenie odłączone.';
    var me = currentUser(), dev = one(data().devices, DEVICE);
    if (isLocal() || !me || !dev || authBroken()) return wipe(bye);
    commit({ t: 'device.del', id: DEVICE, name: dev.name });
    dropping = true;
    Promise.race([flush().catch(function () { /* bez internetu też odłączamy */ }), sleep(6000)]).then(function () { wipe(bye); });
  }

  /* ---------- „Mam kod” */
  function renderJoin() {
    var j = S.join, back = '#/';
    if (!K.ok) return page('stara', 'Mam kod', 'Ta przeglądarka nie obsługuje bezpiecznych kodów. Otwórz aplikację w nowszej przeglądarce, pod adresem zaczynającym się od https.', '', back);
    if (j && j.con) {
      var u = one(j.con.base.users, j.pay.u) || {}, inv = j.pay.k === 'invite';
      return page('kod-haslo', inv ? 'Witaj w dzienniku' : 'Nowe hasło', inv ? 'Sprawdź imię i ustaw swoje hasło. Będziesz go używać na kolejnych urządzeniach.' : 'Ustaw nowe hasło do konta <b>' + esc(u.name) + '</b>.',
        '<form id="joinpass-form" novalidate>' +
        (inv ? '<label class="field"><span>Imię</span><input id="jp-name" autocomplete="username" value="' + esc(u.name) + '"></label>' : '') +
        passField('jp-pass', 'Hasło', 'new-password', NEW_PASS_HINT) + formEnd('Gotowe') + '</form>', back);
    }
    var have = j && j.blob;
    var ios = platform() === 'ios' && !isStandalone();
    return page('kod' + (have ? '1' : '0'), 'Mam kod', have ? 'Kod wczytany. Wpisz jeszcze hasło kodu, które widać pod kodem QR na drugim urządzeniu.' : 'Zeskanuj kod QR z drugiego urządzenia albo wklej link z zaproszenia.',
      (ios ? '<div class="notice"><h3>Masz iPhone’a?</h3><p class="muted small">Najpierw dodaj aplikację do ekranu początkowego (Udostępnij → „Do ekranu początkowego”), otwórz ją stamtąd i dopiero tam użyj kodu. Safari i aplikacja mają osobną pamięć, a kod działa tylko raz.</p>' +
        (have ? '<div class="actions"><button type="button" class="btn btn-sm" data-act="join-copy">' + icon('link') + 'Kopiuj link</button></div>' : '') + '</div>' : '') +
      '<form id="join-form" novalidate>' +
      (have ? '<div class="allgood">' + icon('check') + '<span>Kod wczytany</span></div><p><button type="button" class="linkbtn" data-act="join-reset">Użyj innego kodu</button></p>'
        : '<button type="button" class="btn btn-lg btn-block" data-act="scan-qr">' + icon('camera') + 'Skanuj kod QR</button>' +
          '<label class="field gap-top"><span>Albo wklej link</span><textarea id="j-link" class="ta-s" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="https://…"></textarea></label>') +
      '<label class="field"><span>Hasło kodu</span><input id="j-code" class="code-in" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-EFGH" maxlength="12"></label>' +
      formEnd('Połącz', 'link') + '</form>', back);
  }
  function doJoin(form) {
    var blob = (S.join && S.join.blob) || K.blobOf(($('#j-link') || {}).value), code = K.normCode($('#j-code').value), pay, cfg;
    if (!blob) return fail(form, 'Zeskanuj kod QR albo wklej cały link z zaproszenia.', 'j-link');
    if (code.length !== K.CODE_LEN) return fail(form, 'Hasło kodu ma ' + K.CODE_LEN + ' znaków.', 'j-code');
    var back = busy(form, 'Sprawdzam kod…');
    var stop = function (m) { var e = new Error(m); e.known = true; throw e; };
    K.open(blob, code).then(function (p) {
      if (!p || !p.t || !p.r) stop('Hasło kodu się nie zgadza. Sprawdź je i spróbuj ponownie.');
      if (p.e < Date.now()) stop('Ten kod już wygasł. Poproś o nowy.');
      if (!confirmSwitch(p.r)) stop('Urządzenie zostało bez zmian.');
      pay = p;
      cfg = { mode: 'github', token: p.t, repo: p.r, who: '', userId: '' };
      return (function look(n) { // świeżo zapisany kod GitHub potrafi pokazać dopiero po chwili
        return probe(cfg).then(function (c) {
          return (c.base && one(c.base.pairs || [], p.p)) || n >= 3 ? c : sleep(1500).then(function () { return look(n + 1); });
        });
      })(1);
    }).then(function (c) {
      var pair = c.base && one(c.base.pairs || [], pay.p), u = c.base && one(c.base.users || [], pay.u);
      if (!pair) stop('Tego kodu nie ma już w dzienniku. Poproś o nowy.');
      if (pair.used) stop('Ten kod został już użyty. Poproś o nowy.');
      if (pair.exp < nowISO()) stop('Ten kod już wygasł. Poproś o nowy.');
      if (!u || pair.uid !== u.id || pair.kind !== pay.k) stop('Konto z tego kodu już nie istnieje. Poproś o nowy kod.');
      if (pair.kind === 'device') return finishJoin(c, u, {}, pair.id);
      S.join = { con: c, pay: pay };
      render(true); window.scrollTo(0, 0);
    }).catch(function (e) { back(); fail(form, e.known ? e.message : errorText(e, pay && pay.r), e.known ? 'j-code' : ''); });
  }
  function joinPass(form) {
    var j = S.join, pass = $('#jp-pass').value, nameEl = $('#jp-name'), users = j.con.base.users, u = one(users, j.pay.u);
    var name = nameEl ? nameEl.value.trim() : u.name;
    if (!name) return fail(form, 'Wpisz imię.', 'jp-name');
    if (users.some(function (x) { return x.id !== u.id && normName(x.name) === normName(name); })) return fail(form, 'To imię ma już inne konto w tym dzienniku. Wpisz inne.', 'jp-name');
    if (pass.length < MIN_PASS) return fail(form, 'Hasło musi mieć co najmniej ' + MIN_PASS + ' znaków.', 'jp-pass');
    var back = busy(form, 'Zapisuję…');
    K.hash(pass).then(function (auth) {
      var f = { auth: auth };
      if (name !== u.name) f.name = name;
      return finishJoin(j.con, u, f, j.pay.p);
    }).catch(function (e) { back(); fail(form, errorText(e)); });
  }
  function finishJoin(c, u, fields, pairId) {
    return adopt(c).then(function () {
      S.cfg.userId = u.id; saveCfg();
      var ops = [{ t: 'pair.use', id: pairId, dev: DEVICE }, deviceOp(u.id)];
      if (Object.keys(fields).length) ops.unshift({ t: 'user.patch', id: u.id, fields: fields });
      commit(ops);
      enter(findUser(u.id));
    });
  }

  /* ---------- wczytywanie */
  function renderLoading() {
    return '<div class="setup">' + BRAND_HEAD +
      (S.status === 'error' || S.status === 'offline' ? '<div class="notice err"><p>' + esc(errorText(S.error)) + '</p></div>' : '<p class="lead">Wczytywanie danych…</p>') +
      syncPill() + '</div>';
  }
  function initial(name) { return (String(name || '?').trim().charAt(0) || '?').toUpperCase(); }
  function avatar(u) { return '<span class="uav' + (u.serwis ? ' serwis' : '') + '">' + (u.serwis ? icon('wrench') : esc(initial(u.name))) + '</span>'; }

  /* ---------- moje konto i urządzenia */
  function renderAccount(me) {
    var html = pageHead('Moje konto', '#/') + '<div class="cards" style="' + carVars(ACCENT) + '">';
    var mine = vehicles();
    html += '<div class="card"><h3>Konto</h3><div class="upick urow">' + avatar(me) + '<span class="upick-body"><span class="upick-name">' + esc(me.name) + '</span>' +
      '<span class="upick-sub">' + esc(userSummary(me)) + '</span></span></div>' +
      (me.serwis ? '' : '<p class="small muted gap-top">' + (mine.length ? 'Twoje pojazdy: ' + esc(mine.map(function (v) { return v.name; }).join(', ')) + '. ' : '') + 'Pojazdy przydziela konto serwis. Pojazd dodany przez Ciebie jest od razu Twój.</p>') +
      (!isLocal() && !me.auth ? '<p class="small err-text gap-top">Konto nie ma jeszcze hasła.</p>' : '') +
      '<div class="actions"><button type="button" class="btn btn-sm" data-act="name-edit">' + icon('edit') + 'Zmień imię</button>' +
      (isLocal() ? '' : '<button type="button" class="btn btn-sm' + (me.auth ? '' : ' btn-car') + '" data-act="password">' + icon('key') + (me.auth ? 'Zmień hasło' : 'Ustaw hasło') + '</button>' +
        '<button type="button" class="btn btn-sm" data-act="logout">' + icon('out') + 'Wyloguj</button>') + '</div></div>';
    if (isLocal()) {
      return html + '<div class="card"><h3>Tylko na tym urządzeniu</h3><p class="muted small">Ten dziennik nie wychodzi do internetu, dlatego nie da się go połączyć z drugim telefonem ani nikogo zaprosić. ' +
        'Rób co jakiś czas kopię do pliku.</p><div class="actions"><button type="button" class="btn btn-sm" data-act="export">' + icon('download') + 'Pobierz kopię</button></div></div>' +
        '<div class="card"><h3>Masz zaproszenie?</h3><p class="muted small">Możesz przenieść to urządzenie do dziennika innej osoby.</p><div class="actions"><a class="btn btn-sm" href="#/polacz">' + icon('qr') + 'Mam kod</a></div></div></div>';
    }
    if (!me.serwis) html += myContactCard(me, 'Telefon i e-mail');
    var devs = data().devices.filter(function (x) { return !x.off && (me.serwis || x.uid === me.id); })
      .sort(function (a, b) { return (b.id === DEVICE) - (a.id === DEVICE) || (b.uid === me.id) - (a.uid === me.id) || (a.at < b.at ? 1 : -1); });
    html += '<div class="card"><h3>' + (me.serwis ? 'Połączone urządzenia' : 'Moje urządzenia') + '</h3>' +
      '<div class="ulist urows">' + devs.map(function (x) {
        var here = x.id === DEVICE, u = findUser(x.uid);
        return '<div class="upick urow' + (here ? ' me' : '') + '"><span class="uav">' + icon('phone') + '</span><span class="upick-body"><span class="upick-name">' + esc(x.name) + '</span>' +
          '<span class="upick-sub num">' + (here ? 'to urządzenie' : esc((me.serwis && u ? u.name + ' · ' : '') + 'od ' + dayOf(x.at))) + '</span></span>' +
          (here ? '' : '<button type="button" class="btn btn-sm btn-danger urow-del" data-act="device-off" data-id="' + esc(x.id) + '" aria-label="Odłącz urządzenie ' + esc(x.name) + '">Odłącz</button>') + '</div>';
      }).join('') + '</div>' +
      '<div class="actions"><button type="button" class="btn btn-sm btn-car" data-act="code-device">' + icon('qr') + 'Dodaj moje urządzenie</button></div>' +
      '<p class="hint">Możesz połączyć dowolnie wiele urządzeń. Na każdym zobaczysz to samo konto.' +
      (me.serwis ? ' Zgubiony telefon odłącz tutaj i dodatkowo usuń klucz na GitHubie.' : '') + '</p></div>';
    if (me.serwis) {
      html += '<div class="card"><h3>Osoby w dzienniku</h3><p class="muted small">Zapraszanie osób, przydzielanie pojazdów i role.</p>' +
        '<div class="actions"><a class="btn btn-sm" href="#/osoby">' + icon('users') + 'Osoby (' + data().users.length + ')</a></div></div>';
    }
    return html + '<div class="card"><h3>Usunięcie konta</h3><p class="muted small">Twoje konto, hasło i lista urządzeń znikną z dziennika. Wpisy i pojazdy zostają, bo korzystają z nich inne osoby.</p>' +
      '<div class="actions"><button type="button" class="btn btn-sm btn-danger" data-act="account-del">' + icon('trash') + 'Usuń moje konto</button></div></div></div>';
  }
  // okno z krótkim formularzem
  function openForm(o) {
    return openModal(sheetHead(o.title, o.sub) + '<form novalidate>' + o.body + '<div class="sheet-foot"><div class="notice err hidden form-err" role="alert"></div><div class="actions">' +
      (o.extra || '') + '<button type="button" class="btn" data-close>' + (o.cancel || 'Anuluj') + '</button><button type="submit" class="btn btn-car">' + icon('check') + 'Zapisz</button></div></div></form>', {
      style: carVars(ACCENT), dismissible: false,
      onMount: function (w) { var f = w.querySelector('form'); f.addEventListener('submit', function (ev) { ev.preventDefault(); o.save(w, f); }); }
    });
  }
  function openName() {
    var me = currentUser();
    openForm({ title: 'Zmień imię', body: '<label class="field"><span>Imię</span><input id="nm-name" autocomplete="username" value="' + esc(me.name) + '" data-autofocus>' +
      '<div class="hint">' + (isLocal() ? 'Widać je przy wpisach.' : 'Widać je przy wpisach. Tym imieniem też się logujesz.') + '</div></label>',
    save: function (w, f) {
      var name = $('#nm-name', w).value.trim(), clash = userByName(name);
      if (!name) return fail(f, 'Wpisz imię.', 'nm-name');
      if (clash && clash.id !== me.id) return fail(f, 'To imię ma już inne konto.', 'nm-name');
      commit({ t: 'user.patch', id: me.id, fields: { name: name } });
      S.cfg.who = name; saveCfg();
      closeModal(w);
      toast('Zapisano ✓');
    } });
  }
  function openPassword(first) {
    var me = currentUser();
    if (!me || !K.ok) return;
    openForm({ title: me.auth ? 'Zmień hasło' : 'Ustaw hasło', sub: me.name, cancel: first ? 'Później' : 'Anuluj',
      body: (me.auth ? passField('p-old', 'Obecne hasło', 'current-password') : '<p class="muted small gap-bot">Od tej wersji każda osoba ma swoje prywatne konto. Ustaw hasło, żeby nikt inny nie mógł na nie wejść. Na tym urządzeniu nie trzeba będzie go wpisywać.</p>') +
        '<input type="text" class="hidden" autocomplete="username" value="' + esc(me.name) + '" aria-hidden="true" tabindex="-1">' +
        passField('p-new', 'Nowe hasło', 'new-password', NEW_PASS_HINT),
      save: function (w, f) {
        var pass = $('#p-new', w).value, old = $('#p-old', w);
        if (old && !old.value) return fail(f, 'Wpisz obecne hasło.', 'p-old');
        if (pass.length < MIN_PASS) return fail(f, 'Hasło musi mieć co najmniej ' + MIN_PASS + ' znaków.', 'p-new');
        var back = busy(f, 'Zapisuję…');
        (old ? K.check(old.value, me.auth) : Promise.resolve(true)).then(function (ok) {
          if (!ok) { back(); return fail(f, 'Obecne hasło się nie zgadza.', 'p-old'); }
          return K.hash(pass).then(function (auth) {
            S.cfg.auth = clone(auth); saveCfg();
            commit({ t: 'user.patch', id: me.id, fields: { auth: auth } });
            closeModal(w);
            toast('Hasło zapisane ✓');
          });
        }).catch(function (e) { back(); fail(f, 'Nie udało się: ' + e.message); });
      } });
  }
  function deleteAccount() {
    var me = currentUser();
    if (lastSerwis(me.id) && data().users.length > 1) return alert('To jedyne konto z rolą serwis. Najpierw nadaj tę rolę innej osobie w „Osoby w dzienniku”.');
    var ans = prompt('Konto „' + me.name + '” zostanie usunięte z dziennika, a to urządzenie odłączone. Tego nie da się cofnąć.\nAby potwierdzić, wpisz: USUŃ');
    if (!ans || ans.trim().toUpperCase() !== 'USUŃ') return;
    commit({ t: 'user.del', id: me.id, name: me.name });
    dropping = true;
    flush().then(function () { wipe('Konto zostało usunięte.'); }, function () { dropping = false; toast('Konto zniknie z dziennika, gdy wróci internet.', 5000); });
  }

  /* ---------- osoby w dzienniku (tylko serwis) */
  function renderPeople(me) {
    return pageHead('Osoby', '#/konto') + '<div class="setup setup-wide" style="' + carVars(ACCENT) + '">' +
      '<p class="lead">Stuknij osobę, żeby zmienić jej pojazdy albo rolę.</p><div class="ulist">' + sortedUsers().map(function (u) {
        var wait = !u.auth && data().pairs.some(function (p) { return p.uid === u.id && p.kind === 'invite' && !p.used && p.exp > nowISO(); });
        return '<a class="upick' + (u.id === me.id ? ' me' : '') + '" href="#/osoby/' + encodeURIComponent(u.id) + '">' + avatar(u) +
          '<span class="upick-body"><span class="upick-name">' + esc(u.name) + '</span><span class="upick-sub">' + esc(userSummary(u)) + (u.id === me.id ? ' · to Ty' : '') +
          (u.auth ? '' : wait ? ' · czeka na przyjęcie zaproszenia' : ' · bez hasła') + '</span></span><span class="upick-go">' + icon('next') + '</span></a>';
      }).join('') + '</div><a class="btn btn-car btn-lg btn-block" href="#/osoby/nowa">' + icon('plus') + 'Zaproś osobę</a></div>';
  }
  function renderPerson(id, me) {
    var isNew = id === 'nowa', p = isNew ? { id: '', name: '', vehicles: [], serwis: false } : findUser(id);
    if (!p) return pageHead('Nie ma takiej osoby', '#/osoby');
    var vs = allVehicles(), users = data().users;
    var others = function (vid) {
      return users.filter(function (u) { return u.id !== p.id && !u.serwis && (u.vehicles || []).indexOf(vid) >= 0; }).map(function (u) { return u.name; });
    };
    var html = '<div class="setup setup-wide" data-hold="osoba-' + esc(id) + '">' + pageHead(isNew ? 'Zaproś osobę' : p.name, '#/osoby') +
      '<form id="person-form" data-id="' + esc(p.id) + '" novalidate style="' + carVars(ACCENT) + '">' +
      '<label class="field"><span>Imię</span><input id="pf-dname" autocomplete="off" value="' + esc(p.name) + '" placeholder="np. Mama"></label>' +
      '<h2 class="sub-title">Pojazdy tej osoby</h2>';
    html += vs.length ? '<div class="vpicks' + (p.serwis ? ' off' : '') + '">' + vs.map(function (v) {
      var o = others(v.id);
      return '<label class="vpick" style="' + carVars(v.color) + '"><input type="checkbox" class="pf-v" value="' + esc(v.id) + '"' + ((p.vehicles || []).indexOf(v.id) >= 0 ? ' checked' : '') + '>' +
        '<span class="vpick-box"><span class="vpick-paint"></span><span class="vpick-check">' + icon('check') + '</span>' +
        '<span class="vpick-body"><span class="vpick-name">' + esc(v.name) + '</span>' + (o.length ? '<span class="vpick-sub">też: ' + esc(o.join(', ')) + '</span>' : '') + '</span>' +
        vehicleMark(v, 'vpick-logo') + '</span></label>';
    }).join('') + '</div>' : '<div class="allgood gap-bot">W dzienniku nie ma jeszcze pojazdów.</div>';
    html += '<label class="vpick vpick-serwis"><input type="checkbox" id="pf-serwis"' + (p.serwis ? ' checked' : '') + '>' +
      '<span class="vpick-box"><span class="vpick-paint"></span><span class="vpick-check">' + icon('check') + '</span><span class="vpick-body"><span class="vpick-name">Serwis – wszystkie pojazdy</span>' +
      '<span class="vpick-sub">Zmienia też konta innych osób i może usuwać pojazdy.</span></span><span class="vpick-icon">' + icon('wrench') + '</span></span></label>';
    html += '<fieldset class="fieldset' + (p.serwis ? ' hidden' : '') + '" id="pf-contact"><legend>Telefon i e-mail</legend>' + contactInputs('pf', p.contact) +
      '<p class="hint gap-bot">Wspólne dla wszystkich pojazdów tej osoby. Może je też wpisać sama na swoim koncie.</p>' +
      autoChecks('pf', p.notify && p.notify.mail, p.notify && p.notify.sms, 'Włącz tylko za zgodą tej osoby.') + '</fieldset>';
    if (!isNew && p.id !== me.id) {
      html += '<div class="card gap-bot"><h3>Dostęp</h3><p class="muted small">' + (p.auth ? 'Osoba nie pamięta hasła? Wygeneruj kod, którym ustawi nowe.' : 'Konto nie ma jeszcze hasła. Wygeneruj kod, którym ta osoba je ustawi i połączy swój telefon.') + '</p>' +
        '<div class="actions"><button type="button" class="btn btn-sm" data-act="code-reset" data-id="' + esc(p.id) + '">' + icon('qr') + 'Kod dla tej osoby</button>' +
        '<button type="button" class="btn btn-sm btn-danger" data-act="user-del" data-id="' + esc(p.id) + '">' + icon('trash') + 'Usuń konto</button></div></div>';
    }
    return html + '<div class="savebar">' + formEnd(isNew ? 'Dalej: kod zaproszenia' : 'Zapisz') + '</div></form></div>';
  }
  function savePerson(form) {
    var id = form.getAttribute('data-id'), p = id && findUser(id), me = currentUser();
    var name = $('#pf-dname').value.trim(), clash = userByName(name), serwis = $('#pf-serwis').checked;
    if (!name) return fail(form, 'Wpisz imię.', 'pf-dname');
    if (clash && clash.id !== id) return fail(form, 'Jest już konto o imieniu „' + clash.name + '”. Wpisz inne.', 'pf-dname');
    if (p && p.serwis && !serwis && lastSerwis(id)) return fail(form, 'To jedyne konto z rolą serwis. Najpierw nadaj ją innej osobie.');
    if (p && p.id === me.id && !serwis && p.serwis && !confirm('Odebrać sobie rolę serwis? Przywrócić ją będzie mogła tylko inna osoba z tą rolą.')) return;
    var f = { name: name, serwis: serwis, vehicles: $$('.pf-v', form).filter(function (c) { return c.checked && findVehicle(c.value); }).map(function (c) { return c.value; }) };
    if (!serwis) { // tylko to, co zmieniono – ta osoba mogła w tym czasie sama wpisać kontakt
      var con = readPair('pf', form), old = (p && p.contact) || {}, n = (p && p.notify) || {}, auto = readAuto('pf', form);
      if (con.error) return fail(form, con.error, con.id);
      if (con.phone !== (old.phone || '') || con.email !== (old.email || '')) f.contact = accountContact(con);
      if (auto.mail !== !!n.mail || auto.sms !== !!n.sms) f.notify = { mail: auto.mail, sms: auto.sms, at: nowISO(), by: who() };
    }
    if (p) {
      commit({ t: 'user.patch', id: id, fields: f });
      if (id === me.id) { S.cfg.who = name; saveCfg(); }
      go(id === me.id && !serwis ? '#/' : '#/osoby');
      toast('Zapisano ✓');
      return;
    }
    if (!isLocal() && navigator.onLine === false) return fail(form, 'Do zaproszenia potrzebny jest internet.');
    var u = Object.assign({ id: uid(), createdAt: nowISO(), updatedAt: nowISO() }, f);
    commit({ t: 'user.put', user: u });
    go('#/osoby');
    openCode('invite', u);
  }
  function deleteUser(id) {
    var u = findUser(id);
    if (!u || u.id === S.cfg.userId) return;
    if (lastSerwis(id)) return alert('To jedyne konto z rolą serwis.');
    if (!confirm('Usunąć konto „' + u.name + '”?\n\nWpisy i pojazdy zostają w dzienniku. Urządzenia tej osoby zostaną odłączone przy najbliższym połączeniu z internetem.')) return;
    commit({ t: 'user.del', id: u.id, name: u.name });
    go('#/osoby');
    toast('Usunięto konto: ' + u.name);
  }

  /* ---------- okno z kodem */
  var CODE_TEXT = {
    device: ['Dodaj moje urządzenie', ['Na drugim urządzeniu otwórz aplikację i wybierz „Mam kod”.', 'Zeskanuj ten kod QR.', 'Wpisz hasło kodu.']],
    invite: ['Zaproszenie', ['Wyślij tej osobie link albo pokaż kod QR.', 'Osoba otwiera link albo w aplikacji wybiera „Mam kod” i skanuje.', 'Wpisuje hasło kodu i ustawia swoje hasło.']],
    reset: ['Kod dla tej osoby', ['Wyślij tej osobie link albo pokaż kod QR.', 'Osoba otwiera link albo w aplikacji wybiera „Mam kod” i skanuje.', 'Wpisuje hasło kodu i ustawia nowe hasło.']]
  };
  function appUrl() { return location.origin + location.pathname.replace(/index\.html$/, ''); }
  function qrSvg(text) {
    var q = window.qrcode(0, 'L'), n, d = '';
    q.addData(text, 'Byte'); q.make();
    n = q.getModuleCount();
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (q.isDark(y, x)) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
    return '<svg viewBox="0 0 ' + (n + 8) + ' ' + (n + 8) + '" shape-rendering="crispEdges" role="img" aria-label="Kod QR do zeskanowania"><path fill="#fff" d="M0 0h' + (n + 8) + 'v' + (n + 8) + 'H0z"/><path fill="#000" d="' + d + '"/></svg>';
  }
  function lib(test, src) {
    return test() ? Promise.resolve() : new Promise(function (ok, bad) {
      var s = document.createElement('script');
      s.src = src; s.onload = ok;
      s.onerror = function () { bad(new Error('Nie udało się wczytać pliku ' + src + '. Sprawdź internet.')); };
      document.head.appendChild(s);
    });
  }
  function openCode(kind, u) {
    var t = CODE_TEXT[kind], me = currentUser();
    if (!u || !me || !K.ok) return;
    var w = openModal(sheetHead(t[0], kind === 'device' ? '' : u.name) + '<div class="codebox" aria-live="polite"><p class="muted">Przygotowuję kod…</p></div>' +
      '<div class="sheet-foot"><div class="actions"><button type="button" class="btn btn-car" data-close>Gotowe</button></div></div>', { style: carVars(ACCENT) });
    var box = $('.codebox', w), code = K.newCode(), pid = uid() + uid(), exp = Date.now() + CODE_MINUTES[kind] * 60000, link;
    w.phClose = function () { S.codeWatch = null; };
    commit({ t: 'pair.put', pair: { id: pid, uid: u.id, kind: kind, exp: new Date(exp).toISOString(), by: me.id } });
    Promise.all([K.seal({ v: 1, r: S.cfg.repo, t: S.cfg.token, u: u.id, k: kind, p: pid, e: exp }, code), lib(function () { return window.qrcode; }, 'qrcode.js'), flush()]).then(function (x) {
      link = appUrl() + '#/polacz/' + x[0];
      box.innerHTML = '<div class="qr">' + qrSvg(link) + '</div><p class="code-label">Hasło kodu</p><div class="bigcode">' + K.showCode(code) + '</div>' +
        '<p class="hint center num">' + (kind === 'device' ? 'Ważny do ' + pad(new Date(exp).getHours()) + ':' + pad(new Date(exp).getMinutes()) : 'Ważny do ' + fmtDateTime(new Date(exp).toISOString())) + ' · działa tylko raz</p>' +
        '<ol class="steps">' + t[1].map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>' +
        '<div class="actions">' + (navigator.share ? '<button type="button" class="btn btn-sm" id="cd-share">' + icon('link') + 'Wyślij link</button>' : '') +
        '<button type="button" class="btn btn-sm" id="cd-copy">' + icon('link') + 'Kopiuj link</button></div>' +
        '<p class="hint">Kto ma link <b>i</b> hasło kodu, wejdzie na to konto. Hasło podaj osobno, np. przez telefon.</p>';
      $('#cd-copy', w).addEventListener('click', function () { copyText(link, 'Skopiowano link ✓'); });
      var sh = $('#cd-share', w);
      if (sh) sh.addEventListener('click', function () {
        navigator.share({ title: 'Petrolheads', text: 'Link do dziennika Petrolheads. Hasło do kodu podam osobno.', url: link }).catch(function () { /* anulowano */ });
      });
      if (stack.indexOf(w) >= 0) S.codeWatch = { id: pid, done: function () {
        box.innerHTML = '<div class="allgood">' + icon('check') + '<span>Gotowe, urządzenie zostało połączone.</span></div>';
        toast('Urządzenie połączone ✓');
      } };
    }).catch(function (e) {
      box.innerHTML = '<div class="notice err"><p>' + esc(e.status || e.offline ? errorText(e) : e.message || String(e)) + '</p></div><p class="muted small">Do kodu potrzebny jest internet. Zamknij okno i spróbuj ponownie.</p>';
    });
  }
  function copyText(text, msg) {
    var old = function () {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      ($('.sheet') || document.body).appendChild(ta); ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { /* */ }
      ta.parentNode.removeChild(ta);
      if (!ok) throw new Error('schowek');
    };
    (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text).catch(old) : new Promise(function (ok) { old(); ok(); }))
      .then(function () { toast(msg); }, function () { toast('Nie udało się skopiować.'); });
  }

  /* ---------- skanowanie aparatem */
  // o: { title, hint, format, accept(text) → dane albo null, bad, done(dane) }
  function openScan(o) {
    var cam = null, w = openModal(sheetHead(o.title) + '<div class="scan"><video playsinline muted></video><div class="scan-frame"></div></div>' +
      '<p class="scan-msg" role="status">Uruchamiam aparat…</p><p class="hint">' + o.hint + '</p>' +
      '<div class="sheet-foot"><div class="actions"><button type="button" class="btn" data-close>Anuluj</button><button type="button" class="btn btn-car" id="sc-photo">' + icon('camera') + 'Zdjęcie</button></div></div>', { style: carVars(ACCENT) });
    var msg = $('.scan-msg', w), say = function (m) { msg.textContent = m; };
    var hit = function (text) {
      var d = o.accept(text);
      if (!d) { say(o.bad); return false; }
      closeModal(w);
      o.done(d);
      return true;
    };
    w.phClose = function () { if (cam) cam.stop(); cam = null; };
    lib(function () { return window.PH_SKAN; }, 'skan.js').then(function () {
      if (stack.indexOf(w) < 0) return;
      var v = $('video', w);
      v.addEventListener('playing', function () { say('Szukam kodu…'); });
      cam = window.PH_SKAN.camera(v, o.format, hit, function (e) {
        $('.scan', w).classList.add('hidden');
        say(e && e.name === 'NotAllowedError' ? 'Aplikacja nie ma zgody na aparat. Zrób zdjęcie przyciskiem poniżej.' : 'Nie udało się włączyć aparatu. Zrób albo wybierz zdjęcie kodu.');
      });
      $('#sc-photo', w).addEventListener('click', function () {
        var inp = document.createElement('input');
        inp.type = 'file'; inp.accept = 'image/*';
        inp.addEventListener('change', function () {
          var f = inp.files && inp.files[0];
          if (!f) return;
          say('Czytam zdjęcie…');
          window.PH_SKAN.photo(f, o.format).then(function (text) {
            if (stack.indexOf(w) < 0) return;
            if (!text) say('Na zdjęciu nie widać kodu. Zrób je z bliska, prosto i w dobrym świetle.'); else hit(text);
          }).catch(function () { say('Nie udało się odczytać zdjęcia.'); });
        });
        inp.click();
      });
    }).catch(function () { say('Nie udało się wczytać skanera. Sprawdź internet.'); });
  }
  function scanQr() {
    openScan({ title: 'Skanuj kod QR', hint: 'Skieruj aparat na kod widoczny na drugim urządzeniu.', format: 'QRCode', accept: K.blobOf,
      bad: 'To nie jest kod z aplikacji Petrolheads.', done: function (blob) { S.join = { blob: blob }; render(true); var c = $('#j-code'); if (c) c.focus(); } });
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
      esc(me.name + (me.serwis && !isLocal() ? ' · serwis' : '')) + '</div></div></div>' + syncPill() + '</header>';
    html += installBanner();
    if (S.status === 'error' && S.error) html += '<div class="notice err"><p>' + esc(errorText(S.error)) + '</p></div>';
    html += homeNotice(me);
    if (!vs.length && !me.serwis) {
      html += '<div class="notice" style="' + carVars(ACCENT) + '"><h3>Nie masz jeszcze pojazdów</h3>' +
        '<p class="muted">Poproś konto serwis o przydzielenie pojazdów albo dodaj własny.</p></div>';
    }
    if (me.serwis && !d.vehicles.length) {
      html += '<div class="notice"><h3>Dziennik jest pusty</h3><p class="muted">Dodaj pierwszy pojazd. Jeśli masz kopię dziennika w pliku, możesz ją wczytać.</p>' +
        '<div class="actions"><button class="btn btn-car" data-act="vehicle-add" style="' + carVars(ACCENT) + '">' + icon('plus') + 'Dodaj pojazd</button>' +
        '<button class="btn" data-act="import">' + icon('download') + 'Wczytaj kopię</button></div></div>';
    }
    // na komputerze pojazdy są po lewej, a przypomnienia obok; na telefonie przypomnienia są pierwsze
    var dueHtml = vs.length ? homeDue(due) : '', carsHtml = homeCars(d, vs, me);
    html += '<div class="home-grid' + (dueHtml ? '' : ' no-cars') + '">' + (isWide() ? carsHtml + dueHtml : dueHtml + carsHtml) + '</div>';
    return html;
  }
  // najwyżej jedna podpowiedź naraz, od najważniejszej
  function homeNotice(me) {
    var box = function (title, text, act) {
      return '<div class="notice" style="' + carVars(ACCENT) + '"><h3>' + title + '</h3><p class="muted">' + text + '</p><div class="actions">' + act + '</div></div>';
    };
    if (!isLocal() && !me.auth && K.ok) {
      return box('Ustaw hasło do swojego konta', 'Każda osoba ma teraz prywatne konto. Dopóki nie ustawisz hasła, nie zalogujesz się na innym urządzeniu.',
        '<button class="btn btn-car" data-act="password">' + icon('key') + 'Ustaw hasło</button>');
    }
    if (!anySerwis()) {
      return box('Dziennik nie ma konta serwis', 'Konto serwis zaprasza osoby, przydziela pojazdy i widzi je wszystkie. Może nim zostać Twoje konto.',
        '<button class="btn btn-car" data-act="claim-serwis">' + icon('wrench') + 'Zostań serwisem</button>');
    }
    var last = store.get('backup', null);
    if (isLocal() && data().vehicles.length && (!last || Date.now() - new Date(last).getTime() > BACKUP_DAYS * 86400000)) {
      return box('Zrób kopię dziennika', 'Ten dziennik jest zapisany tylko na tym urządzeniu. Kopia w pliku uratuje go, gdy telefon się zepsuje.',
        '<button class="btn btn-car" data-act="export">' + icon('download') + 'Pobierz kopię</button>');
    }
    return '';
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
    var html = '<div class="home-cars"><section class="section"><div class="section-head"><h2>' + (me.serwis && !isLocal() ? 'Wszystkie pojazdy' : 'Moje pojazdy') + '</h2>' +
      '<span class="head-side"><span class="cnt">' + vs.length + '</span><a class="linkbtn" href="#/konto">Konto</a></span></div><div class="vgrid">';
    vs.forEach(function (v) {
      var rems = remindersFor(v).filter(function (r) { return r.level !== 'ok'; });
      var worst = rems.reduce(function (a, r) { return worse(a, r.level); }, 'ok');
      var entries = d.entries.filter(function (e) { return e.vehicleId === v.id; });
      var lastE = sortEntries(entries)[0];
      var logo = vehicleMark(v, 'vcard-logo');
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
    html += vehicleMark(v, 'hero-logo') + '</div></div></div>';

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
            a += contactButtons(v, r);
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
    html += contactCard(v);
    if (v.notes) html += '<div class="card wide"><h3>Notatki</h3><div class="pre">' + esc(v.notes) + '</div></div>';
    return html + '</div>';
  }

  function renderGuide() {
    var items = guideItems(data()), links = guideLinks(data());
    return pageHead('Ściąga', '#/') +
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
    var p = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(function (x) { try { return decodeURIComponent(x); } catch (e) { return x; } });
    if (p[0] === 'v' && p[1]) return { name: 'vehicle', id: p[1], tab: p[2] || 'historia' };
    if (p[0] === 'sciaga') return { name: 'guide' };
    if (p[0] === 'konto' || p[0] === 'profil') return { name: 'account' };
    if (p[0] === 'osoby') return { name: p[1] ? 'person' : 'people', id: p[1] || '' };
    if (p[0] === 'polacz') return { name: 'join', blob: p[1] || '' };
    if (p[0] === 'nowy') return { name: 'new' };
    if (p[0] === 'klucz') return { name: 'key' };
    return { name: 'home' };
  }
  function setThemeColor(c) {
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', c);
  }
  // force – przerysuj także ekran z formularzem (data-hold); zwykłe odświeżenie po synchronizacji go nie rusza
  function render(force) {
    var main = $('#main');
    var active = document.activeElement, activeId = null, selStart = null;
    if (active && main.contains(active) && active.id) { activeId = active.id; try { selStart = active.selectionStart; } catch (e) { /* */ } }
    var html, theme = BG, r = parseRoute(), me = backend() && dataReady() ? currentUser() : null;
    if (r.name === 'join') html = renderJoin();
    else if (!backend()) html = renderStart(r);
    else if (!dataReady()) html = renderLoading();
    else if (!me) html = renderLogin();
    else if (r.name === 'account') html = renderAccount(me);
    else if ((r.name === 'people' || r.name === 'person') && !isLocal()) {
      html = !me.serwis ? pageHead('Brak dostępu', '#/') + '<p class="lead">Osobami zarządza konto serwis.</p>' : r.name === 'people' ? renderPeople(me) : renderPerson(r.id, me);
    } else if (r.name === 'vehicle') {
      var v = findVehicle(r.id);
      if (v && canSee(v)) { html = renderVehicle(v, r.tab); theme = normHex(v.color); }
      else html = pageHead('Nie ma takiego pojazdu', '#/') + '<p class="lead">Mógł zostać usunięty albo nie jest przydzielony do Twojego konta.</p>';
    } else if (r.name === 'guide') html = renderGuide();
    else html = renderHome();

    var m = /data-hold="([^"]*)"/.exec(html), hold = m ? m[1] + '|' + (S.update || '') + '|' + (S.updateHide || '') : null;
    if (hold && !force && main.phHold === hold) return;
    main.phHold = hold;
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
    // kod z linku od razu znika z adresu i z historii przeglądarki
    if (r.name === 'join' && r.blob) {
      S.join = K.blobOf(r.blob) ? { blob: K.blobOf(r.blob) } : null;
      try { history.replaceState(null, '', '#/polacz'); } catch (e) { /* */ }
      r = { name: 'join' };
    } else if (r.name !== 'join') S.join = null;
    var samePage = prevRoute && prevRoute.name === r.name && prevRoute.id === r.id;
    var enteringVehicle = r.name === 'vehicle' && !samePage;
    prevRoute = r;
    if (!samePage) { S.q = ''; closeAllModals(); }
    render(true);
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
    if (w.phClose) w.phClose(); // np. wyłączenie aparatu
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

  /* ---------- telefon i e-mail
     Każda osoba ma je raz, na swoim koncie, i są wspólne dla wszystkich jej pojazdów. Serwis może też dopisać kontakt
     do pojedynczego pojazdu (np. klienta bez konta). Wysyłkę włącza i wiadomości wysyła tylko serwis. */
  // Automatyczne SMS-y są przygotowane, ale wymagają płatnej bramki (sekret SMSAPI_TOKEN w repozytorium z danymi).
  // Po jej wykupieniu ustaw true – serwis zobaczy wtedy osobny przełącznik SMS.
  var SMS_AUTO = false;
  function normPhone(s) {
    s = String(s || '').replace(/[\s().-]/g, '').replace(/^00/, '+');
    if (/^\d{9}$/.test(s)) s = '+48' + s;
    return /^\+\d{9,15}$/.test(s) ? s : '';
  }
  function showPhone(p) { return /^\+48\d{9}$/.test(p) ? p.slice(3).replace(/(\d{3})(?=\d)/g, '$1 ') : p; }
  function smsHref(phone, text) { return 'sms:' + phone + (platform() === 'ios' ? '&' : '?') + 'body=' + encodeURIComponent(text); }
  function mailHref(email, tail) { return 'mailto:' + encodeURIComponent(email).replace(/%40/g, '@') + (tail || ''); }
  function amSerwis() { var me = currentUser(); return !!(me && me.serwis); }
  function contactInputs(pre, c, mine) {
    c = c || {};
    return '<label class="field"><span>Telefon</span><input id="' + pre + '-cp" type="tel" inputmode="tel" autocomplete="' + (mine ? 'tel' : 'off') + '" value="' + esc(c.phone ? showPhone(c.phone) : '') + '" placeholder="np. 600 700 800"></label>' +
      '<label class="field"><span>E-mail</span><input id="' + pre + '-ce" type="email" inputmode="email" autocomplete="' + (mine ? 'email' : 'off') + '" autocapitalize="off" spellcheck="false" value="' + esc(c.email || '') + '" placeholder="np. jan@example.com"></label>';
  }
  // { phone, email } albo { error, id }
  function readPair(pre, w) {
    var raw = $('#' + pre + '-cp', w).value.trim(), phone = normPhone(raw), email = $('#' + pre + '-ce', w).value.trim();
    if (raw && !phone) return { error: 'Numer telefonu wpisz w postaci 600 700 800 albo z numerem kraju, np. +49…', id: pre + '-cp' };
    if (email && !REM.MAIL.test(email)) return { error: 'Sprawdź adres e-mail.', id: pre + '-ce' };
    return { phone: phone, email: email };
  }
  // włączanie automatycznej wysyłki – tylko w formularzach serwisu
  function autoChecks(pre, mail, sms, consent) {
    return '<label class="check"><input type="checkbox" id="' + pre + '-cok"' + (mail ? ' checked' : '') + '><span>Automatyczne przypomnienia e-mail' +
      '<div class="small muted">' + consent + ' Wychodzą 14 dni przed terminem OC, przeglądu i serwisu oraz w dniu terminu, gdy w dzienniku działa wysyłka e-maili.</div></span></label>' +
      (SMS_AUTO ? '<label class="check"><input type="checkbox" id="' + pre + '-csms"' + (sms ? ' checked' : '') + '><span>Także automatyczny SMS</span></label>' : '');
  }
  function readAuto(pre, w) {
    var m = $('#' + pre + '-cok', w), s = $('#' + pre + '-csms', w);
    return { mail: !!(m && m.checked), sms: !!(s && s.checked) };
  }
  function accountContact(c) { return c.phone || c.email ? { phone: c.phone, email: c.email, at: nowISO(), by: who() } : null; }

  /* ---------- mój telefon i e-mail */
  function hasContact(u) { return !!(u.contact && (u.contact.phone || u.contact.email)); }
  // czy zapytać tę osobę o kontakt; serwis widzi wszystkie pojazdy, więc jego kontaktu do nich nie dopisujemy
  function needsContact(me) {
    if (me.serwis || isLocal() || me.noContactAsk || hasContact(me)) return false;
    var t = store.get('contactAsk', null);
    return !t || t.id !== me.id || REM.daysBetween(t.day, todayISO()) >= CONTACT_ASK_DAYS;
  }
  function openContact(ask) {
    var me = currentUser();
    if (!me) return;
    // gdy kontakt był dotąd wpisany przy którymś z jej pojazdów, podpowiadamy go
    var old = hasContact(me) ? me.contact : vehicles().map(function (v) { return v.contact; }).filter(function (c) { return !me.serwis && c && (c.phone || c.email); })[0];
    openForm({ title: 'Telefon i e-mail', sub: me.name, cancel: ask ? 'Później' : 'Anuluj',
      extra: ask ? '<button type="button" class="btn btn-ghost" data-act="contact-never">Nie pytaj więcej</button>' : '',
      body: '<p class="muted gap-bot">Podaj kontakt do siebie, żeby serwis mógł przypomnieć Ci o OC, przeglądzie i serwisie. Wystarczy jedno pole. ' +
        'Dane są wspólne dla wszystkich Twoich pojazdów, a w aplikacji widzi je tylko serwis.</p>' + contactInputs('mc', old, true) +
        '<p class="hint gap-bot">Zapisując, zgadzasz się na przypomnienia o terminach swoich pojazdów. Zmienisz albo usuniesz te dane w „Moje konto”.</p>',
      save: function (w, f) {
        var c = readPair('mc', w);
        if (c.error) return fail(f, c.error, c.id);
        c = accountContact(c);
        if (!c && !hasContact(me)) return fail(f, 'Wpisz telefon albo e-mail.', 'mc-cp');
        // kto sam usunął swój kontakt, tego już o niego nie pytamy
        commit({ t: 'user.patch', id: me.id, fields: c ? { contact: c } : { contact: null, noContactAsk: true } });
        closeModal(w);
        toast(c ? 'Zapisano ✓' : 'Usunięto telefon i e-mail');
      } });
  }
  function contactRows(c) {
    return (c.phone ? '<div class="k k-tap">Telefon</div><div><a class="num" href="tel:' + esc(c.phone) + '">' + esc(showPhone(c.phone)) + '</a></div>' : '') +
      (c.email ? '<div class="k k-tap">E-mail</div><div><a href="' + esc(mailHref(c.email)) + '">' + esc(c.email) + '</a></div>' : '');
  }
  function myContactCard(me, title) {
    var has = hasContact(me), c = me.contact || {}, on = !!(me.notify && me.notify.mail);
    return '<div class="card"><h3>' + title + '</h3>' +
      (has ? '<div class="kv">' + (c.phone ? '<div class="k">Telefon</div><div class="num">' + esc(showPhone(c.phone)) + '</div>' : '') + (c.email ? '<div class="k">E-mail</div><div>' + esc(c.email) + '</div>' : '') +
        '<div class="k">E-maile o terminach</div><div>' + (on ? (c.email ? 'włączone' : 'włączone, ale brakuje e-maila') : 'wyłączone (włącza je serwis)') + '</div></div>' : '') +
      '<p class="muted small' + (has ? ' gap-top' : '') + '">' + (has ? '' : 'Podaj kontakt, żeby serwis mógł przypomnieć Ci o terminach. ') + 'Wspólne dla wszystkich Twoich pojazdów. W aplikacji widzi je tylko serwis.</p>' +
      '<div class="actions"><button type="button" class="btn btn-sm" data-act="contact-edit">' + icon(has ? 'edit' : 'plus') + (has ? 'Zmień' : 'Dodaj') + '</button></div></div>';
  }

  /* ---------- kontakt przy pojeździe */
  function contactsOf(v) { return REM.contactsFor(v, data().users); }
  // przyciski z gotową wiadomością – tylko dla serwisu
  function contactButtons(v, r) {
    if (!amSerwis() || r.kind === 'task') return '';
    var list = contactsOf(v), text = REM.smsText(r);
    return list.map(function (c) {
      var to = list.length > 1 ? ': ' + esc(c.name || 'właściciel') : '';
      return (!c.phone ? '' : platform() === 'desktop'
        ? '<button class="btn btn-sm" data-act="copy" data-text="' + esc(text) + '">' + icon('sms') + 'Kopiuj SMS' + to + '</button>'
        : '<a class="btn btn-sm" href="' + esc(smsHref(c.phone, text)) + '">' + icon('sms') + 'Wyślij SMS' + to + '</a>') +
        (c.email ? '<a class="btn btn-sm" href="' + esc(mailHref(c.email, '?subject=' + encodeURIComponent(v.name + ': ' + r.title) + '&body=' + encodeURIComponent(REM.mailText(r)))) + '">' + icon('mail') + 'E-mail' + to + '</a>' : '');
    }).join('');
  }
  function contactCard(v) {
    var me = currentUser();
    if (!me.serwis) return myContactCard(me, 'Twój kontakt');
    return contactsOf(v).map(function (c) {
      return '<div class="card"><h3>Kontakt do właściciela</h3><div class="kv">' +
        (c.name ? '<div class="k' + (c.uid ? ' k-tap' : '') + '">Imię</div><div>' + (c.uid ? '<a href="#/osoby/' + encodeURIComponent(c.uid) + '">' + esc(c.name) + '</a>' : esc(c.name)) + '</div>' : '') +
        contactRows(c) +
        (isLocal() ? '' : '<div class="k">Automatyczne e-maile</div><div>' + (c.mail ? (c.email ? 'włączone' : 'włączone, ale brakuje e-maila') : 'wyłączone') + '</div>') + '</div></div>';
    }).join('');
  }
  // pola w danych pojazdu (tylko serwis)
  function contactFields(v) {
    var c = v.contact || {}, ppl = !v.id ? [] : data().users.filter(function (u) { return !u.serwis && (u.vehicles || []).indexOf(v.id) >= 0; });
    return '<fieldset class="fieldset"><legend>' + (ppl.length ? 'Dodatkowy kontakt' : 'Kontakt do właściciela') + '</legend>' +
      (isLocal() ? '' : '<p class="hint gap-bot">' + (ppl.length ? 'Ten pojazd korzysta z telefonu i e-maila z konta: ' + esc(ppl.map(function (u) { return u.name; }).join(', ')) + '. Zmienisz je w „Osoby”. Tutaj wpisz tylko kogoś jeszcze.'
        : 'Dla osoby bez konta. Gdy przypiszesz pojazd do konta w „Osoby”, kontakt weźmie się z niego sam.') + '</p>') +
      '<label class="field"><span>Imię (opcjonalnie)</span><input id="v-cn" autocomplete="off" value="' + esc(c.name || '') + '"></label>' + contactInputs('v', c) +
      '<p class="hint gap-bot">Przy terminach pojawi się przycisk z gotowym SMS-em lub e-mailem.</p>' +
      (isLocal() ? '' : autoChecks('v', c.ok, c.sms, 'Włącz tylko za zgodą właściciela.')) + '</fieldset>';
  }
  // { contact } albo { error, id }
  function readContact(w, old) {
    old = old || {};
    var c = readPair('v', w), name = $('#v-cn', w).value.trim(), auto = isLocal() ? { mail: !!old.ok, sms: !!old.sms } : readAuto('v', w);
    if (c.error) return c;
    if (auto.mail && !c.email && !(SMS_AUTO && c.phone)) return { error: 'Do automatycznych przypomnień potrzebny jest e-mail właściciela.', id: 'v-ce' };
    if (!name && !c.phone && !c.email) return { contact: null };
    var same = old.ok && old.email === c.email && old.phone === c.phone; // zgoda dotyczy konkretnego adresu i numeru
    return { contact: { name: name, phone: c.phone, email: c.email, ok: auto.mail, sms: auto.sms, at: auto.mail ? (same && old.at) || nowISO() : null, by: auto.mail ? (same && old.by) || who() : '' } };
  }

  /* ---------- dane z dowodu rejestracyjnego */
  function niceName(s) {
    var k = brandKey(s), b = k && window.PH_LOGOS[k].name;
    if (b && b.length >= s.length - 1) return b;
    return s.split(' ').map(function (x) { return x.length <= 3 || /\d/.test(x) ? x : x.charAt(0) + x.slice(1).toLowerCase(); }).join(' ');
  }
  function scanSpecs(d) {
    return [['Nr rej.', d.plate], ['VIN', d.vin], ['Rok produkcji', d.year], ['Pierwsza rejestracja', d.first ? fmtDate(d.first) : ''],
      ['Pojemność silnika', d.engine ? fmtNum(d.engine) + ' cm³' : ''], ['Moc', d.power ? fmtNum(d.power) + ' kW (' + Math.round(d.power * 1.35962) + ' KM)' : ''],
      ['Paliwo', d.fuel], ['Masa własna', d.mass ? fmtNum(d.mass) + ' kg' : '']].filter(function (s) { return s[1]; });
  }
  function scanInto(w, v, isNew) {
    openScan({ title: 'Dowód rejestracyjny', format: 'Aztec',
      hint: 'Skieruj aparat na kwadratowy kod w dowodzie. Odczyt odbywa się na tym urządzeniu, a dane właściciela (nazwisko, adres, PESEL) są pomijane.',
      accept: function (text) { return window.PH_SKAN.vehicleData(text); },
      bad: 'Tego kodu nie da się odczytać. Spróbuj jeszcze raz albo wpisz dane ręcznie.',
      done: function (d) {
        var box = $('#v-specs', w), specs = textToSpecs(box.value), added = [], vinOf = function (list) {
          var s = list.filter(function (x) { return /^vin/i.test(x[0]); })[0];
          return s ? s[1].replace(/\s/g, '').toUpperCase() : '';
        };
        var had = vinOf(specs);
        if (had && d.vin && had !== d.vin && !confirm('Numer VIN z dowodu jest inny niż w dzienniku. Na pewno to dowód tego pojazdu?')) return;
        var twin = d.vin && allVehicles().filter(function (x) { return x.id !== v.id && vinOf(x.specs || []) === d.vin; })[0];
        scanSpecs(d).forEach(function (s) {
          var i = specs.map(function (x) { return x[0].toLowerCase(); }).indexOf(s[0].toLowerCase());
          if (i < 0) { specs.push(s); added.push(s[0]); } else if (!specs[i][1]) { specs[i][1] = s[1]; added.push(s[0]); }
        });
        box.value = specsToText(specs);
        var name = $('#v-name', w);
        if (!name.value.trim() && (d.make || d.model)) {
          name.value = [d.make ? niceName(d.make) : '', d.model ? niceName(d.model) : '', d.year].filter(Boolean).join(' ');
          added.unshift('nazwa');
        }
        if (isNew) {
          $('#v-kind', w).value = d.kind;
          $('#v-unit', w).value = d.kind === 'tractor' ? 'mth' : d.kind === 'trailer' ? 'none' : 'km';
        }
        var info = $('#v-scan-info', w);
        info.innerHTML = '<p>' + (added.length ? 'Z dowodu dopisano: ' + esc(added.join(', ')) + '. Sprawdź dane i dopisz niżej daty OC i badania technicznego.' : 'W dzienniku są już wszystkie dane z dowodu.') + '</p>' +
          (twin ? '<p class="err-text">' + (canSee(twin) ? 'Pojazd z tym numerem VIN jest już w dzienniku: ' + esc(twin.name) + '.' : 'Pojazd z tym numerem VIN jest już w dzienniku. Poproś konto serwis o przydzielenie go.') + '</p>' : '');
        info.classList.remove('hidden');
        info.scrollIntoView({ block: 'nearest' });
      } });
  }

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
      '<button type="button" class="btn btn-block" id="v-scan">' + icon('camera') + (isNew ? 'Zeskanuj dowód rejestracyjny' : 'Uzupełnij z dowodu') + '</button>' +
      '<div id="v-scan-info" class="notice hidden" role="status"></div><div class="gap-bot"></div>' +
      '<label class="field"><span>Nazwa</span><input id="v-name" value="' + esc(v.name) + '" placeholder="np. Skoda Octavia 2019"' + (isNew ? '' : ' data-autofocus') + '></label>' +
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
      (amSerwis() ? contactFields(v) : '') +
      '<label class="field"><span>Notatki</span><textarea id="v-notes" class="ta-s">' + esc(v.notes || '') + '</textarea></label>' +
      '<div class="sheet-foot"><div id="v-err" class="notice err hidden" role="alert"></div><div class="actions">' +
      (!isNew && currentUser().serwis ? '<button type="button" class="btn btn-danger" id="v-del" aria-label="Usuń pojazd">' + icon('trash') + 'Usuń</button>' : '') +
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
        $('#v-scan', w).addEventListener('click', function () { scanInto(w, v, isNew); });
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
          var stop = function (m, id) { err.textContent = m; err.classList.remove('hidden'); $(id, w).focus(); };
          if (!name) return stop('Podaj nazwę pojazdu.', '#v-name');
          var con = amSerwis() ? readContact(w, v.contact) : null;
          if (con && con.error) return stop(con.error, '#' + con.id);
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
          if (con) fields.contact = con.contact;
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
  function openSettings() {
    var n = S.pending.length, me = currentUser(), local = isLocal();
    var notifState = !('Notification' in window) ? 'unsupported' : Notification.permission;
    var html = sheetHead('Ustawienia', 'Petrolheads ' + APP_VERSION) +
      (local ? '<div class="notice"><h3>Dziennik na tym urządzeniu</h3><p class="muted small">Dane są zapisane tylko tutaj i nie wychodzą do internetu. Rób co jakiś czas kopię do pliku.</p></div>'
        : '<div class="notice' + (S.status === 'error' ? ' err' : '') + '">' +
      '<h3>Synchronizacja</h3>' + (TEST_SEED ? '<p class="small">Tryb testowy – zapis tylko w tej przeglądarce.</p>' : '') +
      '<p class="muted small num">Dane: ' + esc(TEST_SEED ? TEST_SEED : S.cfg.repo) + '<br>Ostatnia synchronizacja: ' + esc(fmtDateTime(S.lastSync)) +
      '<br>Zmiany czekające na wysłanie: ' + n + '</p>' +
      '<p class="muted small">Twoje zmiany wysyłają się od razu, a zmiany innych osób pojawiają się same (sprawdzanie co ' + Math.round(POLL_MS / 1000) + ' s, gdy aplikacja jest otwarta, i zawsze po jej włączeniu).</p>' +
      (S.error ? '<p class="small err-text">' + esc(errorText(S.error)) + '</p>' : '') +
      '<div class="actions"><button class="btn btn-sm" id="st-sync">' + icon('sync') + 'Synchronizuj teraz</button></div></div>') +
      '<div class="card"><h3>Aktualizacja aplikacji</h3><p class="small muted num" id="st-ver" role="status">' +
      (S.update ? 'Jest nowa wersja ' + esc(S.update) + ' (masz ' + APP_VERSION + ').' : 'Masz wersję ' + APP_VERSION + '. Gdy pojawi się nowa, aplikacja da Ci znać.') + '</p>' +
      '<div class="actions"><button class="btn btn-sm' + (S.update ? ' btn-car' : '') + '" id="st-update">' + icon('download') + 'Aktualizuj</button></div></div>' +
      (me ? '<div class="card"><h3>Konto</h3><p>Jesteś: <b>' + esc(me.name) + '</b> <span class="muted small">(' + esc(userSummary(me)) + ')</span></p>' +
        '<div class="actions"><a class="btn btn-sm" href="#/konto">' + icon('user') + (local ? 'Moje konto' : 'Konto i urządzenia') + '</a>' +
        (me.serwis && !local ? '<a class="btn btn-sm" href="#/osoby">' + icon('users') + 'Osoby</a>' : '') + '</div></div>' : '') +
      (S.cfg.token && !TEST_SEED && !local && ((me && me.serwis) || authBroken()) ? '<details' + (authBroken() ? ' open' : '') + '><summary>Klucz do dziennika</summary><form id="st-form" class="card" novalidate>' +
        '<p class="small muted">Wpisz nowy klucz, gdy poprzedni wygasł. Pozostałe urządzenia połączysz potem kodem.</p>' +
        '<label class="field gap-top"><span>Nowy klucz dostępu</span><input id="st-token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…"></label>' +
        '<button class="btn btn-block" type="submit">' + icon('check') + 'Zapisz klucz</button></form></details>' : '') +
      '<div class="card"><h3>Powiadomienia</h3><p class="small muted">' +
      (notifState === 'granted' ? 'Włączone – raz dziennie, przy otwarciu aplikacji, dostaniesz powiadomienie o zbliżających się terminach. Powiadomimy Cię też o nowej wersji aplikacji.' :
        notifState === 'denied' ? 'Zablokowane w ustawieniach przeglądarki.' :
          notifState === 'unsupported' ? 'Ta przeglądarka nie obsługuje powiadomień. Na iPhonie działają po dodaniu aplikacji do ekranu początkowego.' :
            'Aplikacja może pokazywać powiadomienie o zbliżających się terminach przy otwarciu i o nowej wersji aplikacji.') + '</p>' +
      '<p class="small muted">Terminy z datą (OC, przegląd, serwis) możesz też dodać do kalendarza w telefonie – przycisk „Do kalendarza” przy terminach pojazdu.</p>' +
      (notifState === 'default' ? '<div class="actions"><button class="btn btn-sm" id="st-notif">Włącz powiadomienia</button></div>' : '') + '</div>' +
      '<div class="card"><h3>Na ekran początkowy</h3><p class="small muted">Android / Windows (Chrome, Edge): menu ⋮ → „Zainstaluj aplikację” lub „Dodaj do ekranu głównego”.<br>iPhone (Safari): przycisk Udostępnij → „Do ekranu początkowego”.<br>Windows 7: użyj Chrome 109 lub Firefox 115 ESR.</p></div>' +
      '<div class="card"><h3>Kopia danych</h3><p class="small muted">Plik z pojazdami, wpisami i zadaniami' + (me && !me.serwis ? ' (Twoje pojazdy)' : '') + ', bez haseł.</p><div class="actions">' +
      '<button class="btn btn-sm" data-act="export">' + icon('download') + 'Pobierz kopię</button>' +
      (me && me.serwis ? '<button class="btn btn-sm" id="st-import">Wczytaj z pliku…</button>' : '') + '</div>' + (me && me.serwis && !local ? weeklyBox() : '') + '</div>' +
      (!TEST_SEED ? '<div class="actions"><button class="btn btn-danger btn-block" data-act="unlink">' + (local ? 'Usuń dziennik z tego urządzenia' : 'Odłącz to urządzenie') + '</button></div>' : '');
    openModal(html, {
      style: carVars(ACCENT),
      onMount: function (w) {
        var sb = $('#st-sync', w);
        if (sb) sb.addEventListener('click', function () { closeModal(w); sync().then(function () { toast(S.status === 'ok' ? 'Zsynchronizowano ✓' : errorText(S.error)); }); });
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
        var stf = $('#st-form', w);
        if (stf) stf.addEventListener('submit', function (ev) {
          ev.preventDefault();
          var tok = $('#st-token', w).value.trim();
          if (!tok) { $('#st-token', w).focus(); return; }
          S.cfg.token = tok; saveCfg();
          closeModal(w);
          toast('Zapisano klucz, sprawdzam połączenie…');
          sync().then(function () { toast(S.status === 'ok' ? 'Połączono ✓' : errorText(S.error), 5000); });
        });
        var nb = $('#st-notif', w);
        if (nb) nb.addEventListener('click', function () {
          Notification.requestPermission().then(function (p) {
            closeModal(w);
            if (p === 'granted') { store.del('notified'); toast('Powiadomienia włączone ✓'); maybeNotify(); }
          });
        });
        weeklyStatus(w);
        var im = $('#st-import', w);
        if (im) im.addEventListener('click', function () { closeModal(w); importData(); });
      }
    });
  }

  /* ---------- kopia co tydzień e-mailem: serwis podaje tu adres, a wysyła ją zadanie w repozytorium dziennika (kopia.js) */
  var WEEKLY_PATH = 'przypomnienia/kopia.json'; // zapisuje je to zadanie po każdej wysłanej kopii
  function weeklyBox() {
    var k = data().weekly;
    return '<h3 class="gap-top">Kopia co tydzień na e-mail</h3><p class="small muted">' +
      'W poniedziałek rano przychodzi plik Excel z całym dziennikiem i krótkie podsumowanie: kto ile przejechał, serwisy i zmiany.</p>' +
      (k ? '<div class="kv"><div class="k">Adres</div><div>' + esc(k.email) + '</div><div class="k">Ostatnia kopia</div><div id="st-weekly" role="status">—</div></div>' : '') +
      '<div class="actions"><button class="btn btn-sm" data-act="weekly-edit">' + icon(k ? 'edit' : 'mail') + (k ? 'Zmień' : 'Włącz') + '</button>' +
      (k ? '<button class="btn btn-sm" data-act="weekly-off">Wyłącz</button>' : '') + '</div>';
  }
  function weeklyStatus(w) {
    var el = $('#st-weekly', w);
    if (!el || TEST_SEED) return;
    GitHubBackend.file(WEEKLY_PATH).then(function (r) {
      var last = !r.missing && JSON.parse(r.text).last;
      el.textContent = last ? fmtDate(last) : 'jeszcze nie wyszła';
      if (!last) el.parentNode.insertAdjacentHTML('afterend', '<p class="small muted gap-top">Żeby kopie wychodziły, trzeba raz podłączyć Gmaila na GitHubie (opis w instrukcji).</p>');
    }).catch(function () { /* bez internetu zostaje kreska */ });
  }
  function openWeekly() {
    var k = data().weekly || {}, me = currentUser();
    openForm({ title: 'Kopia co tydzień', body: '<label class="field"><span>E-mail</span><input id="wk-mail" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" value="' +
        esc(k.email || (me.contact && me.contact.email) || '') + '" placeholder="np. jan@example.com" data-autofocus></label>' +
      '<p class="hint gap-bot">W pliku jest cały dziennik, także nr rej., VIN oraz telefony i e-maile osób. Podaj adres, do którego tylko Ty masz dostęp.</p>',
    save: function (w, f) {
      var email = $('#wk-mail', w).value.trim();
      if (!REM.MAIL.test(email)) return fail(f, 'Sprawdź adres e-mail.', 'wk-mail');
      commit({ t: 'weekly.set', email: email });
      closeModal(w);
      toast('Włączono kopię co tydzień ✓');
    } });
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
  // Kopia zawiera tylko dane dziennika – bez kont, haseł, urządzeń i kodów; osoba bez roli serwis dostaje swoje pojazdy.
  function exportData() {
    var d = clone(data()), me = currentUser();
    if (me && !me.serwis) {
      d.vehicles = d.vehicles.filter(canSee);
      ['entries', 'tasks'].forEach(function (k) { d[k] = d[k].filter(function (x) { return canSeeId(x.vehicleId); }); });
    }
    ['users', 'devices', 'pairs', 'change', 'weekly'].forEach(function (k) { delete d[k]; });
    store.set('backup', nowISO());
    download('petrolheads-kopia-' + todayISO() + '.json', JSON.stringify(d, null, 1), 'application/json');
    toast('Pobrano kopię ✓');
    render();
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
          var count = function (n, a, b, c) { return n + ' ' + plural(n, a, b, c); };
          var cnt = [count(d.vehicles.length, 'pojazd', 'pojazdy', 'pojazdów'), count((d.entries || []).length, 'wpis', 'wpisy', 'wpisów'), count((d.tasks || []).length, 'zadanie', 'zadania', 'zadań')].join(', ');
          var hasData = data().vehicles.length > 0;
          ['users', 'devices', 'pairs', 'change'].forEach(function (k) { delete d[k]; }); // konta i urządzenia zostają takie, jak są
          if (hasData && !confirm('Wczytać plik (' + cnt + ')?\nObecne pojazdy, wpisy i zadania zostaną ZASTĄPIONE' + (isLocal() ? '.' : ' dla wszystkich. Konta zostają bez zmian.'))) return;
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
    Promise.all(['./', 'index.html', 'styles.css', 'logos.js', 'reminders.js', 'konto.js', 'skan.js', 'app.js'].map(function (u) {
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
    'pass-eye': function (el) {
      var i = document.getElementById(el.getAttribute('data-id')), show = i.type === 'password';
      i.type = show ? 'text' : 'password';
      el.setAttribute('aria-pressed', String(show));
      el.setAttribute('aria-label', show ? 'Ukryj hasło' : 'Pokaż hasło');
      i.focus();
    },
    unlink: function () { unlinkDevice(); },
    logout: function () { logout(); },
    password: function () { openPassword(); },
    'name-edit': function () { openName(); },
    'contact-edit': function () { openContact(); },
    'contact-never': function () {
      commit({ t: 'user.patch', id: S.cfg.userId, fields: { noContactAsk: true } });
      closeModal();
      toast('Nie będę więcej pytać. Kontakt dodasz w „Moje konto”.', 5000);
    },
    'account-del': function () { deleteAccount(); },
    'claim-serwis': function () { commit({ t: 'user.patch', id: S.cfg.userId, fields: { serwis: true } }); toast('Twoje konto ma teraz rolę serwis ✓'); },
    'code-device': function () { openCode('device', currentUser()); },
    'code-reset': function (el) { openCode('reset', findUser(el.getAttribute('data-id'))); },
    'user-del': function (el) { deleteUser(el.getAttribute('data-id')); },
    'device-off': function (el) {
      var x = one(data().devices, el.getAttribute('data-id'));
      if (!x || !confirm('Odłączyć urządzenie „' + x.name + '”? Dziennik zniknie z niego przy najbliższym połączeniu z internetem.')) return;
      commit({ t: 'device.off', id: x.id, name: x.name });
      toast('Odłączono: ' + x.name);
    },
    'scan-qr': function () { scanQr(); },
    'join-reset': function () { S.join = null; render(true); },
    'join-copy': function () { if (S.join && S.join.blob) copyText(appUrl() + '#/polacz/' + S.join.blob, 'Skopiowano link ✓'); },
    copy: function (el) { copyText(el.getAttribute('data-text'), 'Skopiowano ✓'); },
    'export': function () { exportData(); },
    'import': function () { importData(); },
    'weekly-edit': function () { closeModal(); openWeekly(); },
    'weekly-off': function () { commit({ t: 'weekly.set', email: '' }); closeModal(); toast('Wyłączono kopię co tydzień'); },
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
  });
  document.addEventListener('change', function (e) {
    var t = e.target, box = $('.vpicks');
    if (!t || t.id !== 'pf-serwis') return;
    if (box) box.classList.toggle('off', t.checked);
    $('#pf-contact').classList.toggle('hidden', t.checked);
  });
  var FORMS = { 'new-form': createLocal, 'key-form': connectKey, 'first-form': firstAccount, 'login-form': doLogin, 'rescue-form': rescue,
    'join-form': doJoin, 'joinpass-form': joinPass, 'person-form': savePerson };
  document.addEventListener('submit', function (e) {
    var fn = e.target && FORMS[e.target.id];
    if (!fn) return;
    e.preventDefault();
    var b = e.target.querySelector('button[type="submit"]');
    if (!b || !b.disabled) fn(e.target);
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
    if (k !== 'base' && k !== 'sha' && k !== 'pending' && k !== 'cfg') return;
    clearTimeout(storageTimer);
    storageTimer = setTimeout(function () {
      S.cfg = store.get('cfg', null) || { token: '', repo: '', who: '' }; // także wylogowanie i odłączenie w drugiej karcie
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
  var bye = store.get('bye', '');
  if (bye) { store.del('bye'); toast(bye, 6000); }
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
