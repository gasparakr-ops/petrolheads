/* Petrolheads – skanowanie: kod QR do łączenia urządzeń i kod Aztec z polskiego dowodu rejestracyjnego.
 *
 * Obraz z aparatu i dane z dowodu nie opuszczają tego urządzenia. Z dowodu zostają tylko dane pojazdu –
 * nazwisko, adres i PESEL właściciela są pomijane od razu przy odczycie i nigdzie nie trafiają.
 * Kody czyta biblioteka zxing-wasm (zxing.js + zxing_reader.wasm), wczytywana dopiero przy pierwszym skanowaniu.
 */
(function (root) {
  'use strict';

  /* ---------- czytnik kodów */
  var loading = null;
  function script(src) {
    return new Promise(function (ok, bad) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = ok;
      s.onerror = function () { if (s.parentNode) s.parentNode.removeChild(s); bad(new Error('Nie udało się wczytać ' + src)); };
      document.head.appendChild(s);
    });
  }
  function ready() {
    if (!loading) {
      loading = (root.ZXingWASM ? Promise.resolve() : script('zxing.js')).then(function () {
        return root.ZXingWASM.prepareZXingModule({
          overrides: { locateFile: function (p, dir) { return /\.wasm$/.test(p) ? new URL('zxing_reader.wasm', document.baseURI).href : dir + p; } },
          fireImmediately: true
        });
      });
      loading.catch(function () { loading = null; }); // następnym razem spróbujemy od nowa
    }
    return loading;
  }
  function read(img, format, more) {
    var o = { formats: [format], tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 1, textMode: 'Plain' };
    Object.keys(more || {}).forEach(function (k) { o[k] = more[k]; });
    return root.ZXingWASM.readBarcodes(img, o).then(function (list) {
      var hit = list.filter(function (r) { return r.isValid !== false && r.text; })[0];
      return hit ? hit.text : null;
    });
  }
  function grab(src, sx, sy, sw, sh, max) {
    var k = Math.min(1, max / Math.max(sw, sh)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
    var g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return g.getImageData(0, 0, c.width, c.height);
  }

  // Skanowanie na żywo. accept(text) zwraca true, gdy kod jest tym, czego szukamy. Zwraca obiekt ze stop().
  function camera(video, format, accept, fail) {
    var on = true, stream = null, timer = null;
    function stop() {
      on = false;
      clearTimeout(timer);
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
      try { video.srcObject = null; } catch (e) { /* */ }
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setTimeout(function () { if (on) fail(new Error('brak aparatu')); }, 0);
      return { stop: stop };
    }
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }).then(function (st) {
      if (!on) { st.getTracks().forEach(function (t) { t.stop(); }); return null; }
      stream = st;
      video.srcObject = st;
      video.setAttribute('playsinline', '');
      video.muted = true;
      return Promise.all([video.play(), ready()]);
    }).then(function (x) {
      if (!x || !on) return;
      (function look() {
        if (!on) return;
        var w = video.videoWidth, h = video.videoHeight, next = function () { if (on) timer = setTimeout(look, 120); };
        if (!w || !h) return next();
        // środek obrazu (tam jest ramka na ekranie), w pełnej ostrości
        var side = Math.min(w, h), img = grab(video, (w - side) / 2, (h - side) / 2, side, side, 1400);
        read(img, format).then(function (text) {
          if (on && text && accept(text)) { stop(); return; }
          next();
        }, next);
      })();
    }).catch(function (e) { if (on) { stop(); fail(e); } });
    return { stop: stop };
  }

  // Odczyt ze zdjęcia: kilka podejść, bo zdjęcia bywają za duże, za ciemne albo kod zajmuje tylko ich część.
  function photo(file, format) {
    return ready().then(function () {
      return new Promise(function (ok, bad) {
        var url = URL.createObjectURL(file), im = new Image();
        im.onload = function () { ok(im); setTimeout(function () { URL.revokeObjectURL(url); }, 1000); };
        im.onerror = function () { URL.revokeObjectURL(url); bad(new Error('To nie jest zdjęcie.')); };
        im.src = url;
      });
    }).then(function (im) {
      var w = im.naturalWidth, h = im.naturalHeight, q = Math.min(w, h);
      var tries = [
        [0, 0, w, h, 2200, {}], [(w - q) / 2, (h - q) / 2, q, q, 2200, {}], [0, 0, w, h, 1300, {}],
        [0, 0, w, h, 3200, { binarizer: 'GlobalHistogram' }], [0, 0, w, h, 2200, { tryDenoise: true }],
        [0, 0, w * 0.6, h * 0.6, 2200, {}], [w * 0.4, 0, w * 0.6, h * 0.6, 2200, {}],
        [0, h * 0.4, w * 0.6, h * 0.6, 2200, {}], [w * 0.4, h * 0.4, w * 0.6, h * 0.6, 2200, {}]
      ];
      return (function next(i) {
        if (i >= tries.length) return null;
        var t = tries[i];
        return read(grab(im, t[0], t[1], t[2], t[3], t[4]), format, t[5]).then(function (text) { return text || next(i + 1); });
      })(0);
    });
  }

  /* ---------- dowód rejestracyjny */
  // Dane w kodzie są spakowane metodą NRV2E: strumień bitów sterujących przepleciony z bajtami.
  // Bit 1 = przepisz następny bajt, bit 0 = skopiuj kawałek z tego, co już rozpakowano.
  function unpack(src, size) {
    var out = new Uint8Array(size), at = 0, n = 0, bits = 0, left = 0, lastBack = 1;
    function byte() { if (at >= src.length) throw new Error('za krótkie dane'); return src[at++]; }
    function bit() {
      if (!left) { bits = byte(); left = 8; }
      left--;
      return (bits >> left) & 1;
    }
    for (;;) {
      while (n < size && bit()) out[n++] = byte();
      if (n === size) break; // wszystko rozpakowane
      // odległość wstecz: liczba o zmiennej długości, potem jej młodszy bajt
      var hi = 1;
      for (;;) {
        hi = hi * 2 + bit();
        if (bit()) break;
        hi = (hi - 1) * 2 + bit();
        if (hi > 0x1000002) throw new Error('uszkodzone dane');
      }
      var back, odd;
      if (hi === 2) { back = lastBack; odd = bit(); } // ta sama odległość co poprzednio
      else {
        var raw = (hi - 3) * 256 + byte();
        if (raw === 0xFFFFFFFF) break; // znacznik końca
        odd = raw % 2 ? 0 : 1;
        back = lastBack = Math.floor(raw / 2) + 1;
      }
      var len;
      if (odd) len = 1 + bit();
      else if (bit()) len = 3 + bit();
      else {
        len = 1;
        do { len = len * 2 + bit(); } while (!bit());
        len += 3;
      }
      if (back > 0x500) len++;
      len++;
      if (back > n || n + len > size) throw new Error('uszkodzone dane');
      for (; len > 0; len--, n++) out[n] = out[n - back];
    }
    return out.subarray(0, n);
  }

  var FUEL = { P: 'benzyna', D: 'olej napędowy', M: 'mieszanka', LPG: 'gaz LPG', CNG: 'gaz CNG', LNG: 'gaz LNG', H: 'wodór', BD: 'biodiesel', E85: 'etanol', EE: 'prąd' };
  function kindOf(s) {
    return /MOTOCYKL|MOTOROWER|SKUTER/.test(s) ? 'moto' : /PRZYCZEP|NACZEP/.test(s) ? 'trailer' : /CIĄGNIK ROLN|WOLNOBIE/.test(s) ? 'tractor' : 'car';
  }

  // Tekst z kodu → same dane pojazdu albo null. Pola właściciela nie są nawet odczytywane do zmiennych.
  function vehicleData(text) {
    var b64 = String(text || '').replace(/\s/g, '');
    if (b64.length < 60 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return null;
    var bytes, f;
    try {
      b64 = b64.replace(/=+$/, '');
      if (b64.length % 4 === 1) b64 = b64.slice(0, -1); // niektóre kody mają na końcu jeden znak za dużo
      var bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
      bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var size = bytes[0] + bytes[1] * 256 + bytes[2] * 65536 + bytes[3] * 16777216;
      if (size < 60 || size > 65536) return null;
      f = new TextDecoder('utf-16le').decode(unpack(bytes.subarray(4), size)).split('|');
    } catch (e) { return null; }

    // numer VIN jest punktem odniesienia: pozostałe pola pojazdu leżą zawsze w tej samej odległości od niego
    var VIN = /^[A-HJ-NPR-Z0-9]{17}$/, at = -1;
    for (i = 0; i < Math.min(f.length, 24); i++) if (VIN.test(f[i].trim())) { at = i; break; }
    if (at < 0 && f.length > 56) at = 13; // starsze pojazdy mają krótszy numer nadwozia
    if (at < 6) return null;
    function field(d, ok) {
      var s = String(f[at + d] == null ? '' : f[at + d]).replace(/\s+/g, ' ').trim();
      return /^-*$/.test(s) || (ok && !ok.test(s)) ? '' : s;
    }
    var num = /^\d{1,6}([.,]\d+)?$/, clean = function (s) { return s ? String(Number(s.replace(',', '.'))) : ''; };
    var out = {
      plate: field(-6, /^[A-Z0-9]{1,4} ?[A-Z0-9]{2,6}$/),
      make: field(-5, /^[^\d]{2,30}$|^[\w .-]{2,30}$/),
      model: field(-1),
      vin: field(0, /^[A-Z0-9-]{5,20}$/),
      mass: clean(field(28, num)),
      engine: clean(field(35, num)),
      power: clean(field(36, num)),
      fuel: FUEL[field(37)] || '',
      first: field(38, /^(19|20)\d\d-\d\d-\d\d$/),
      kind: kindOf(field(41)),
      year: field(43, /^(19|20)\d\d$/)
    };
    f = null;
    if (!out.year && out.first) out.year = out.first.slice(0, 4);
    return out.vin || out.plate ? out : null;
  }

  root.PH_SKAN = { ready: ready, camera: camera, photo: photo, vehicleData: vehicleData, unpack: unpack, script: script };
})(window);
