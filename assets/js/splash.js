/* InvoiceFlex splash loader + one-time intro video.
   Self-contained and additive: touches nothing in app.js or the cloud layer.
   - First load of a browser session: full animated logo loader.
   - Later page loads: nothing unless the page is still loading after 300 ms (then a quick loader).
   - Very first launch ever: intro video (muted, Skip, sound button) after the loader. */
(function () {
  'use strict';
  var SESSION_KEY = 'if_splash_session', INTRO_KEY = 'if_intro_seen_v1';
  var reduce = false, firstOfSession = true;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  try { firstOfSession = !sessionStorage.getItem(SESSION_KEY); sessionStorage.setItem(SESSION_KEY, '1'); } catch (e) {}

  var el = document.createElement('div');
  el.id = 'if-splash';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.setAttribute('aria-label', 'Loading InvoiceFlex');
  el.innerHTML = '<div class="if-s-wrap"><div class="if-s-stage"><div class="if-s-shadow"></div><div class="if-s-pop"><div class="if-s-tile">' +
    '<img class="if-s-logo" src="assets/loader/logo-transparent.webp" alt="" width="256" height="261" decoding="async">' +
    '<div class="if-s-glint"><i></i></div></div></div></div><div class="if-s-word">InvoiceFlex</div><div class="if-s-bar"><b></b></div></div>';
  document.documentElement.appendChild(el);

  var shownAt = 0, minShow = 0, finished = false, readyFlag = false;

  function show(fast) {
    el.classList.remove('wait');
    el.classList.add('play');
    if (fast) el.classList.add('fast');
    shownAt = Date.now();
    minShow = reduce ? 500 : (fast ? 900 : 2200);
    if (readyFlag) finish();
  }
  if (firstOfSession) show(false);
  else {
    el.classList.add('wait');
    setTimeout(function () { if (!readyFlag) show(true); }, 300);
  }

  function hide(cb) {
    el.classList.add('done');
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); if (cb) cb(); }, reduce ? 50 : 500);
    }, 200);
  }
  function finish() {
    if (finished) return;
    if (!shownAt) { // never became visible (fast page): just remove silently
      finished = true; if (el.parentNode) el.parentNode.removeChild(el); return;
    }
    var wait = Math.max(0, minShow - (Date.now() - shownAt));
    finished = true;
    setTimeout(function () { hide(function () { if (firstOfSession) maybeIntro(); }); }, wait);
  }
  function markReady() { readyFlag = true; finish(); }

  // ---- ready detection: data layer ready + page painted ----
  function afterPaint(cb) {
    var go = function () { requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(cb, 60); }); }); };
    if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
  }
  var tries = 0;
  (function check() {
    var c = window.IFCloud;
    if (c && c.ready && typeof c.ready.then === 'function') {
      c.ready.then(function () { afterPaint(markReady); }, function () { afterPaint(markReady); });
    } else if (document.readyState === 'complete' && tries > 5) {
      afterPaint(markReady);
    } else { tries++; setTimeout(check, 40); }
  })();
  setTimeout(markReady, 9000); // safety: never block the app

  // ---- intro video (first launch ever) ----
  function canPlayIntro() {
    try {
      if (localStorage.getItem(INTRO_KEY) === '1') return false;
      var n = navigator.connection;
      if (n && (n.saveData || /(^|-)2g$/.test(n.effectiveType || ''))) return false;
      if (reduce) return false;
    } catch (e) { return false; }
    return true;
  }
  function maybeIntro() { if (canPlayIntro()) showIntro(); }
  function showIntro() {
    var box = document.createElement('div');
    box.id = 'if-intro';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'InvoiceFlex introduction');
    box.innerHTML = '<video muted playsinline preload="metadata" poster="assets/video/intro-poster.webp"></video>' +
      '<div class="if-i-top"><b></b></div>' +
      '<button type="button" class="if-i-skip">Skip</button>' +
      '<button type="button" class="if-i-snd" aria-pressed="false" aria-label="Turn sound on">Sound off</button>';
    var v = box.querySelector('video'), bar = box.querySelector('.if-i-top b'),
        skip = box.querySelector('.if-i-skip'), snd = box.querySelector('.if-i-snd'), closed = false;
    function close(markSeen) {
      if (closed) return; closed = true;
      if (markSeen) { try { localStorage.setItem(INTRO_KEY, '1'); } catch (e) {} }
      document.removeEventListener('keydown', onKey);
      box.classList.remove('on');
      setTimeout(function () { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} if (box.parentNode) box.parentNode.removeChild(box); }, 260);
    }
    function onKey(e) { if (e.key === 'Escape') close(true); }
    skip.onclick = function () { close(true); };
    snd.onclick = function () {
      v.muted = !v.muted;
      snd.textContent = v.muted ? 'Sound off' : 'Sound on';
      snd.setAttribute('aria-pressed', String(!v.muted));
      snd.setAttribute('aria-label', v.muted ? 'Turn sound on' : 'Turn sound off');
    };
    v.addEventListener('timeupdate', function () { if (v.duration) bar.style.transform = 'scaleX(' + (v.currentTime / v.duration) + ')'; });
    v.addEventListener('ended', function () { close(true); });
    v.addEventListener('error', function () { close(false); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(box);
    v.src = 'assets/video/intro.mp4';
    requestAnimationFrame(function () { box.classList.add('on'); });
    var p = v.play();
    if (p && p.catch) p.catch(function () { close(false); }); // autoplay blocked: skip silently, try next launch
    skip.focus({ preventScroll: true });
  }
  window.IFIntro = { show: showIntro };
})();
