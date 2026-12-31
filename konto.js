/* Petrolheads – hasła kont i kody do łączenia urządzeń.
 *
 * Hasło nigdy nie jest zapisywane: w danych dziennika jest tylko jego skrót (PBKDF2-SHA256 z losową solą).
 * Kod do łączenia (QR albo link) zawiera klucz do dziennika zaszyfrowany AES-GCM; otwiera go osobne,
 * krótkie hasło kodu, którego w linku nie ma. Wszystko liczy sama przeglądarka (WebCrypto).
 */
(function (root) {
  'use strict';

  var ITER = 600000; // ile razy liczony jest skrót – im więcej, tym trudniej zgadywać hasła
  var ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // bez znaków, które łatwo pomylić (0 O 1 I L)
  var CODE_LEN = 8;
  var VERSION = 1;
  var SALT = 16, IV = 12;
  var C = root.crypto, subtle = C && C.subtle;

  function utf8(s) { return new TextEncoder().encode(s); }
  function random(n) { return C.getRandomValues(new Uint8Array(n)); }
  function toB64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64(s) {
    var bin = atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function norm(p) { p = String(p == null ? '' : p); return p.normalize ? p.normalize('NFKC') : p; }

  function material(pass, use) { return subtle.importKey('raw', utf8(norm(pass)), 'PBKDF2', false, [use]); }
  function params(salt, iter) { return { name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: iter }; }
  function derive(pass, salt, iter) {
    return material(pass, 'deriveBits').then(function (k) { return subtle.deriveBits(params(salt, iter), k, 256); })
      .then(function (b) { return new Uint8Array(b); });
  }

  // skrót nowego hasła – to trafia do danych dziennika
  function hash(pass) {
    var salt = random(SALT);
    return derive(pass, salt, ITER).then(function (h) { return { salt: toB64(salt), hash: toB64(h), iter: ITER }; });
  }
  function check(pass, auth) {
    if (!auth || !auth.salt || !auth.hash) return Promise.resolve(false);
    return derive(pass, fromB64(auth.salt), Number(auth.iter) || ITER).then(function (h) {
      var a = toB64(h), b = String(auth.hash), diff = a.length ^ b.length;
      for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
      return diff === 0;
    });
  }

  function newCode() {
    var out = '', max = 256 - (256 % ALPHABET.length); // bez „ogona”, żeby każdy znak był tak samo częsty
    while (out.length < CODE_LEN) {
      var b = random(1)[0];
      if (b < max) out += ALPHABET.charAt(b % ALPHABET.length);
    }
    return out;
  }
  // to, co wpisał człowiek: małe litery, spacje i kreski nie mają znaczenia
  function normCode(s) { return String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); }
  function showCode(c) { return c.slice(0, 4) + '-' + c.slice(4); }

  function aesKey(code, salt, use) {
    return material(normCode(code), 'deriveKey').then(function (k) {
      return subtle.deriveKey(params(salt, ITER), k, { name: 'AES-GCM', length: 256 }, false, [use]);
    });
  }
  function seal(obj, code) {
    var salt = random(SALT), iv = random(IV);
    return aesKey(code, salt, 'encrypt').then(function (k) {
      return subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, utf8(JSON.stringify(obj)));
    }).then(function (ct) {
      ct = new Uint8Array(ct);
      var all = new Uint8Array(1 + SALT + IV + ct.length);
      all[0] = VERSION; all.set(salt, 1); all.set(iv, 1 + SALT); all.set(ct, 1 + SALT + IV);
      return toB64(all);
    });
  }
  // zawartość kodu albo null, gdy hasło kodu jest złe lub kod jest uszkodzony
  function open(blob, code) {
    var all;
    try { all = fromB64(blob); } catch (e) { return Promise.resolve(null); }
    if (all[0] !== VERSION || all.length < 1 + SALT + IV + 17) return Promise.resolve(null);
    return aesKey(code, all.slice(1, 1 + SALT), 'decrypt').then(function (k) {
      return subtle.decrypt({ name: 'AES-GCM', iv: all.slice(1 + SALT, 1 + SALT + IV) }, k, all.slice(1 + SALT + IV));
    }).then(function (b) { return JSON.parse(new TextDecoder().decode(b)); }).catch(function () { return null; });
  }
  // sam kod z tego, co zeskanowano albo wklejono (cały link lub tylko jego koniec)
  function blobOf(text) {
    var s = String(text || '').trim(), m = /#\/polacz\/([A-Za-z0-9_-]{60,})/.exec(s) || /^([A-Za-z0-9_-]{60,})$/.exec(s);
    return m ? m[1] : '';
  }

  root.PH_KONTO = {
    ok: !!(subtle && root.TextEncoder), hash: hash, check: check, newCode: newCode, normCode: normCode, showCode: showCode,
    CODE_LEN: CODE_LEN, seal: seal, open: open, blobOf: blobOf
  };
})(window);
