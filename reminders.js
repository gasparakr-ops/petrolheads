/* Petrolheads – liczenie terminów (serwis, OC, badanie techniczne).
 *
 * Ten sam plik działa w aplikacji i w codziennym zadaniu GitHuba, które wysyła e-maile (folder „przypomnienia”
 * w repozytorium z danymi) – dzięki temu oba liczą terminy tak samo. Dzisiejsza data jest zawsze podawana z zewnątrz.
 */
(function (root) {
  'use strict';

  var DATE_WARN_DAYS = 30;
  var RANK = { overdue: 3, soon: 2, ok: 1 };
  var MAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/;
  var FIXED = [['insurance', 'Ubezpieczenie OC'], ['inspection', 'Badanie techniczne']];

  function isFullDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function parseISO(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function daysBetween(from, to) { return Math.round((parseISO(to) - parseISO(from)) / 86400000); }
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

  function unitOf(v) { return v.unit === 'mth' ? 'mth' : 'km'; }
  function worse(a, b) { return (RANK[a] || 0) >= (RANK[b] || 0) ? a : b; }
  function dateLevel(iso, today) { var d = daysBetween(today, iso); return d < 0 ? 'overdue' : d <= DATE_WARN_DAYS ? 'soon' : 'ok'; }
  function warnFor(v) { return v.warn != null && v.warn !== '' ? Number(v.warn) : (v.unit === 'mth' ? 10 : 1500); }

  // im mniejsza liczba, tym pilniejsze (~50 km dziennie)
  function sortVal(r, today) {
    var vals = [];
    if (r.kmLeft != null) vals.push(r.kmLeft / (r.v.unit === 'mth' ? 1 : 50));
    if (r.date) vals.push(daysBetween(today, r.date));
    return vals.length ? Math.min.apply(null, vals) : 1e9;
  }
  function sorter(today) {
    return function (a, b) { return (RANK[b.level] - RANK[a.level]) || (sortVal(a, today) - sortVal(b, today)); };
  }
  function datePart(iso, today) {
    return { type: 'date', level: dateLevel(iso, today), due: fmtDate(iso), text: daysText(daysBetween(today, iso)) };
  }

  // wszystkie terminy pojazdu, najpilniejsze pierwsze
  function forVehicle(v, entries, today) {
    var out = [], u = unitOf(v);
    var cur = v.mileage && v.mileage.value != null && v.unit !== 'none' ? Number(v.mileage.value) : null;
    (entries || []).forEach(function (e) {
      if (e.vehicleId !== v.id || !e.next || e.next.done) return;
      if (e.next.km == null && !e.next.date) return;
      var r = { kind: 'service', v: v, entry: e, title: 'Serwis: ' + (e.next.note || summarize(e.work, 44)), parts: [], level: 'ok' };
      if (e.next.km != null) {
        var due = Number(e.next.km), part = { type: 'km', level: 'ok', due: fmtNum(due) + ' ' + u, text: '' };
        if (cur != null) {
          var left = due - cur;
          part.level = left <= 0 ? 'overdue' : left <= warnFor(v) ? 'soon' : 'ok';
          part.text = left <= 0 ? 'przekroczono o ' + fmtNum(-left) + ' ' + u : 'zostało ' + fmtNum(left) + ' ' + u;
          r.kmLeft = left;
        }
        r.parts.push(part);
        r.level = worse(r.level, part.level);
      }
      if (isFullDate(e.next.date)) {
        var dp = datePart(e.next.date, today);
        r.parts.push(dp);
        r.date = e.next.date;
        r.level = worse(r.level, dp.level);
      }
      if (r.parts.length) out.push(r);
    });
    FIXED.forEach(function (pair) {
      var x = v[pair[0]];
      if (!x || !isFullDate(x.until)) return;
      var p = datePart(x.until, today);
      out.push({ kind: pair[0], v: v, title: pair[1], note: x.note, date: x.until, level: p.level, parts: [p] });
    });
    return out.sort(sorter(today));
  }
  function partsText(r) {
    return r.parts.map(function (p) {
      if (p.type === 'km') return p.due + (p.text ? ' – ' + p.text : '');
      if (p.type === 'date') return 'do ' + p.due + ' – ' + p.text;
      return p.text;
    }).join(' · ');
  }

  // czy kontakt wpisany przy pojeździe (own) to ten sam, który ktoś ma na swoim koncie
  function sameContact(own, c) {
    return !!(own && c && (own.phone || own.email) && (!own.phone || own.phone === c.phone) && (!own.email || own.email.toLowerCase() === String(c.email || '').toLowerCase()));
  }
  // Do kogo piszemy w sprawie pojazdu: osoby, do których jest przypisany (bez roli serwis), i kontakt wpisany przy samym pojeździe.
  // [{ uid, name, phone, email, mail, sms }]; mail i sms = serwis włączył automatyczną wysyłkę
  function contactsFor(v, users) {
    var out = [], own = v.contact;
    (users || []).forEach(function (u) {
      var c = u.contact, n = u.notify || {};
      if (u.serwis || !c || !(c.phone || c.email) || (u.vehicles || []).indexOf(v.id) < 0) return;
      out.push({ uid: u.id, name: u.name, phone: c.phone || '', email: c.email || '', mail: !!n.mail, sms: !!n.sms });
    });
    if (!own || !(own.phone || own.email)) return out;
    var twin = out.filter(function (c) { return sameContact(own, c); })[0];
    if (twin) { // ten sam człowiek wpisany dwa razy
      twin.mail = twin.mail || !!(own.ok && own.email);
      twin.sms = twin.sms || !!(own.ok && own.sms && own.phone);
    } else out.push({ uid: '', name: own.name || '', phone: own.phone || '', email: own.email || '', mail: !!own.ok, sms: !!(own.ok && own.sms) });
    return out;
  }

  // SMS bez polskich znaków i nietypowych spacji: jest krótszy, więc mieści się w jednej wiadomości
  function ascii(s) {
    s = String(s).replace(/[ł]/g, 'l').replace(/[Ł]/g, 'L').replace(/[\u00a0\u202f]/g, ' ').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[„”]/g, '"');
    return s.normalize ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s;
  }
  function whenText(r) {
    return r.parts.map(function (p) {
      return p.type === 'km' ? 'przy ' + p.due : (p.level === 'overdue' ? 'termin minął ' : 'termin ') + p.due;
    }).join(' lub ');
  }
  function smsText(r) { return ascii('Przypomnienie: ' + r.v.name + ' - ' + r.title + ', ' + whenText(r) + '.'); }
  function mailText(r) {
    return 'Dzień dobry,\n\nprzypomnienie dotyczy pojazdu ' + r.v.name + ':\n' + r.title + ', ' + partsText(r) + '.\n';
  }

  var api = {
    DATE_WARN_DAYS: DATE_WARN_DAYS, RANK: RANK, isFullDate: isFullDate, parseISO: parseISO, daysBetween: daysBetween, fmtNum: fmtNum, fmtDate: fmtDate,
    plural: plural, summarize: summarize, unitOf: unitOf, worse: worse, warnFor: warnFor, sorter: sorter, forVehicle: forVehicle, partsText: partsText,
    MAIL: MAIL, sameContact: sameContact, contactsFor: contactsFor, ascii: ascii, smsText: smsText, mailText: mailText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PH_REM = api;
})(typeof window !== 'undefined' ? window : this);
