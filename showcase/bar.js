/* Exhibition bar for the four rooms of "Communicating Palestine".
   Loaded by each interactive. It does nothing unless the visitor arrived from
   the exhibition page (?from=showcase), so direct links behave as before. */
(function () {
  'use strict';
  var me = document.currentScript;
  if (!me || window.__cpBar) return;
  try { if (window.top !== window.self) return; } catch (e) { return; }   /* opened inside the exhibition hall: the hall has its own way back */
  window.__cpBar = true;

  var q = new URLSearchParams(location.search);
  var FLAG = 'cp_from_showcase';
  var active = q.get('from') === 'showcase';
  try {
    if (active) sessionStorage.setItem(FLAG, '1');
    else active = sessionStorage.getItem(FLAG) === '1';
  } catch (e) {}
  if (!active) return;

  var base = me.src.replace(/[^/]*$/, '');
  var kiosk = q.get('mode') === 'kiosk';

  function ready(fn) {
    if (window.CP_SHOWCASE) return fn();
    var s = document.createElement('script'); s.src = base + 'data.js'; s.onload = fn; document.head.appendChild(s);
  }
  function whenBody(fn) { if (document.body) fn(); else document.addEventListener('DOMContentLoaded', fn); }

  ready(function () { whenBody(init); });

  function init() {
    var C = window.CP_SHOWCASE; if (!C) return;
    var path = location.pathname.toLowerCase(), idx = -1;
    C.rooms.forEach(function (r, i) { if (path.indexOf('/' + r.path.toLowerCase().replace(/\/$/, '')) > -1) idx = i; });
    if (idx < 0) return;
    var room = C.rooms[idx], next = C.rooms[idx + 1] || null;

    function lang() {
      var inner = document.querySelector('body [lang]:not(.cpbar):not(.cpdone)');
      var c = [inner && inner.getAttribute('lang'), document.documentElement.lang, q.get('lang')];
      for (var i = 0; i < c.length; i++) { var l = String(c[i] || '').slice(0, 2).toLowerCase(); if (C.i18n[l]) return l; }
      return 'en';
    }
    function url(target) {
      var p = new URLSearchParams(); p.set('lang', lang());
      if (kiosk) p.set('mode', 'kiosk');
      if (target) { p.set('from', 'showcase'); return base + '../' + target.path + '?' + p.toString(); }
      return base + '?' + p.toString() + '#rooms';
    }
    function seen() {
      try { var v = JSON.parse(localStorage.getItem(C.progressStorage) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
    }
    function track(ev) { try { if (window.gtag) window.gtag('event', 'showcase_' + ev, { room_id: room.id, language: lang() }); } catch (e) {} }

    var css = document.createElement('style');
    css.textContent =
      '.cpbar,.cpbar *{box-sizing:border-box}' +
      '.cpbar{display:flex;align-items:center;gap:10px;min-height:44px;padding:0 14px;background:#002856;color:#EAF1FA;font:600 14px/1.2 "IBM Plex Sans","IBM Plex Sans Arabic",system-ui,sans-serif;border-bottom:2px solid #22C7C4}' +
      '.cpbar a{color:#EAF1FA;text-decoration:none;display:inline-flex;align-items:center;gap:7px;min-height:44px;white-space:nowrap}' +
      '.cpbar a:hover{color:#4FD9D6}' +
      '.cpbar a:focus-visible,.cpdone a:focus-visible,.cpdone button:focus-visible{outline:3px solid #22C7C4;outline-offset:2px;border-radius:4px}' +
      '.cpbar .cp-mid{margin-inline:auto;font-weight:500;color:#9FB0C8;white-space:nowrap}' +
      '.cpbar .cp-next{min-width:0;color:#4FD9D6}' +
      '.cpbar .cp-next b{font-weight:600;overflow:hidden;text-overflow:ellipsis}' +
      '.cpbar .cp-next span.cp-lbl{color:#9FB0C8;font-weight:500}' +
      '.cpbar .cp-arr{display:inline-block}' +
      '[dir=rtl].cpbar .cp-arr,[dir=rtl].cpdone .cp-arr{transform:scaleX(-1)}' +
      '@media (max-width:560px){.cpbar .cp-mid{display:none}.cpbar .cp-next{margin-inline-start:auto;max-width:62%}.cpbar .cp-next span.cp-lbl{display:none}}' +
      '.cpdone{position:fixed;z-index:2147483000;left:50%;bottom:16px;transform:translateX(-50%);width:min(520px,calc(100vw - 24px));display:flex;align-items:center;gap:12px;padding:12px 12px 12px 16px;background:#22C7C4;color:#03201F;border-radius:14px;box-shadow:0 14px 40px rgba(0,0,0,.45);font:600 15px/1.3 "IBM Plex Sans","IBM Plex Sans Arabic",system-ui,sans-serif;animation:cpup .35s cubic-bezier(.2,.7,.2,1) both}' +
      '[dir=rtl].cpdone{padding:12px 16px 12px 12px}' +
      '.cpdone .cp-txt{flex:1;min-width:0}.cpdone .cp-txt small{display:block;font-size:12.5px;font-weight:600;opacity:.75}' +
      '.cpdone a{flex:none;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:10px;background:#03201F;color:#EAF1FA;text-decoration:none;font-weight:700}' +
      '.cpdone button{flex:none;width:36px;height:36px;border:0;border-radius:999px;background:transparent;color:#03201F;font-size:20px;line-height:1;cursor:pointer}' +
      '@keyframes cpup{from{opacity:0;transform:translate(-50%,16px)}to{opacity:1;transform:translateX(-50%)}}' +
      '@media (prefers-reduced-motion:reduce){.cpdone{animation:none}}';
    document.head.appendChild(css);

    var bar = document.createElement('nav'); bar.className = 'cpbar';
    document.body.insertBefore(bar, document.body.firstChild);
    var done = null, dismissed = false, painted = '';

    function link(href, ev) { var a = document.createElement('a'); a.href = href; a.addEventListener('click', function () { track(ev); }); return a; }
    function span(cls, text) { var s = document.createElement(cls === 'b' ? 'b' : 'span'); if (cls && cls !== 'b') s.className = cls; s.textContent = text; return s; }

    function paint() {
      var l = lang(), t = C.i18n[l]; painted = l;
      bar.dir = t.dir; bar.lang = l; bar.setAttribute('aria-label', t.title); bar.textContent = '';
      var back = link(url(null), 'bar_back'); back.appendChild(span('cp-arr', '←')); back.appendChild(span('', t.barBack)); bar.appendChild(back);
      bar.appendChild(span('cp-mid', t.barRoom.replace('{n}', l === 'ar' ? ['١', '٢', '٣', '٤'][idx] : idx + 1)));
      var nx = link(url(next), 'bar_next'); nx.className = 'cp-next';
      if (next) { nx.appendChild(span('cp-lbl', t.barNext + ':')); nx.appendChild(span('b', t.rooms[next.id].title)); }
      else nx.appendChild(span('b', t.barLast));
      nx.appendChild(span('cp-arr', '→')); bar.appendChild(nx);

      if (done) {
        done.dir = t.dir; done.lang = l; done.textContent = '';
        var txt = span('cp-txt', ''); var sm = document.createElement('small'); sm.textContent = t.barDone; txt.appendChild(sm);
        txt.appendChild(span('', next ? t.barNext + ': ' + t.rooms[next.id].title : t.barLast));
        done.appendChild(txt);
        var go = link(url(next), 'done_next'); go.appendChild(span('', next ? t.enter : t.barBack)); go.appendChild(span('cp-arr', '→')); done.appendChild(go);
        var x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', t.barClose);
        x.addEventListener('click', function () { dismissed = true; done.remove(); done = null; }); done.appendChild(x);
      }
    }
    paint();

    /* follow the room's own language switch */
    new MutationObserver(function () { if (lang() !== painted) paint(); })
      .observe(document.documentElement, { attributes: true, childList: true, subtree: true, attributeFilter: ['lang'] });

    /* the moment this room is completed, offer the next one */
    var was = seen().indexOf(room.id) > -1;
    var poll = setInterval(function () {
      if (was || dismissed) return clearInterval(poll);
      if (seen().indexOf(room.id) > -1) {
        was = true; clearInterval(poll);
        done = document.createElement('div'); done.className = 'cpdone'; done.setAttribute('role', 'status');
        document.body.appendChild(done); paint(); track('room_complete');
      }
    }, 1200);
  }
})();
