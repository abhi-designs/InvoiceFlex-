/* InvoiceFlex splash loader + one-time intro video.
   Self-contained and additive: touches nothing in app.js or the cloud layer.
   - Every page load / refresh: animated logo loader (full version on the first load of a session, quick version after).
   - Every page change: a thin progress bar at the top shows instantly while the next page loads.
   - Very first launch ever: intro video (muted, Skip, sound button) after the loader.
     Phones in portrait get assets/video/intro-portrait.mp4, wide screens get assets/video/intro-landscape.mp4.
   - Testing: open any page with ?intro=1 to force the intro video again. */
(function () {
  'use strict';
  var SESSION_KEY = 'if_splash_session', INTRO_KEY = 'if_intro_seen_v1';
  var reduce = false, firstOfSession = true, forceIntro = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  try { firstOfSession = !sessionStorage.getItem(SESSION_KEY); sessionStorage.setItem(SESSION_KEY, '1'); } catch (e) {}
  try { forceIntro = /[?&]intro=1(&|$)/.test(location.search); } catch (e) {}
  if (forceIntro) firstOfSession = true;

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
    minShow = reduce ? 500 : (fast ? 700 : 1800);
    if (readyFlag) finish();
  }
  show(!firstOfSession); // loader on EVERY page load and refresh

  function hide(cb) {
    el.classList.add('done');
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); if (cb) cb(); }, reduce ? 50 : 450);
    }, 160);
  }
  function finish() {
    if (finished) return;
    var wait = Math.max(0, minShow - (Date.now() - shownAt));
    finished = true;
    setTimeout(function () { hide(function () { if (firstOfSession) maybeIntro(); }); }, wait);
  }
  function markReady() {
    readyFlag = true;
    if (firstOfSession && canPlayIntro()) buildIntro(); // start buffering the video while the loader finishes
    finish();
  }

  // ---- ready detection: data layer ready + page painted ----
  function afterPaint(cb) {
    var go = function () { requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(cb, 40); }); }); };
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

  // ---- page-change progress bar (shows the moment you leave a page) ----
  var nav = null, navTimer = 0;
  function hideNav() {
    clearTimeout(navTimer);
    if (nav && nav.parentNode) nav.parentNode.removeChild(nav);
    nav = null;
  }
  function showNav() {
    if (nav) return;
    nav = document.createElement('div');
    nav.id = 'if-nav';
    nav.setAttribute('aria-hidden', 'true');
    nav.innerHTML = '<b></b>';
    document.documentElement.appendChild(nav);
    navTimer = setTimeout(hideNav, 8000); // navigation cancelled (e.g. "Leave page?" dialog): do not leave the bar stuck
  }
  window.addEventListener('beforeunload', showNav);
  window.addEventListener('pagehide', showNav);
  window.addEventListener('pageshow', function (e) { if (e.persisted) hideNav(); }); // back/forward cache restore

  // ---- intro video (first launch ever) ----
  function canPlayIntro() {
    try {
      if (forceIntro) return true;
      if (localStorage.getItem(INTRO_KEY) === '1') return false;
      var n = navigator.connection;
      if (n && (n.saveData || /(^|-)2g$/.test(n.effectiveType || ''))) return false;
      if (reduce) return false;
    } catch (e) { return false; }
    return true;
  }
  function pickIntro() {
    var de = document.documentElement;
    var w = window.innerWidth || de.clientWidth || 0, h = window.innerHeight || de.clientHeight || 0;
    var wide = w > h;
    return {
      src: wide ? 'assets/video/intro-landscape.mp4' : 'assets/video/intro-portrait.mp4',
      poster: wide ? 'assets/video/intro-landscape-poster.webp' : 'assets/video/intro-portrait-poster.webp',
      ratio: wide ? 16 / 9 : 9 / 16, w: w, h: h
    };
  }
  var intro = null;
  function buildIntro() {
    if (intro) return intro;
    var pick = pickIntro();
    // when the screen shape differs from the video, fill the empty edges with a blurred copy (never crop or zoom the real video)
    var needBg = Math.abs((pick.w / (pick.h || 1)) / pick.ratio - 1) > 0.08;
    var box = document.createElement('div');
    box.id = 'if-intro';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'InvoiceFlex introduction');
    box.innerHTML = (needBg ? '<video class="if-i-bg" muted playsinline preload="auto" aria-hidden="true" tabindex="-1"></video>' : '') +
      '<video class="if-i-main" muted playsinline preload="auto" poster="' + pick.poster + '"></video>' +
      '<div class="if-i-top"><b></b></div>' +
      '<button type="button" class="if-i-skip">Skip</button>' +
      '<button type="button" class="if-i-snd" aria-pressed="false" aria-label="Turn sound on">Sound off</button>';
    var v = box.querySelector('.if-i-main'), bg = box.querySelector('.if-i-bg'), bar = box.querySelector('.if-i-top b'),
        skip = box.querySelector('.if-i-skip'), snd = box.querySelector('.if-i-snd'), closed = false;
    function close(markSeen) {
      if (closed) return; closed = true;
      if (markSeen) { try { localStorage.setItem(INTRO_KEY, '1'); } catch (e) {} }
      document.removeEventListener('keydown', onKey);
      box.classList.remove('on');
      setTimeout(function () {
        try { v.pause(); v.removeAttribute('src'); v.load(); if (bg) { bg.pause(); bg.removeAttribute('src'); bg.load(); } } catch (e) {}
        if (box.parentNode) box.parentNode.removeChild(box);
        intro = null;
      }, 280);
    }
    function onKey(e) { if (e.key === 'Escape') close(true); }
    skip.onclick = function () { close(true); };
    snd.onclick = function () {
      v.muted = !v.muted;
      snd.textContent = v.muted ? 'Sound off' : 'Sound on';
      snd.setAttribute('aria-pressed', String(!v.muted));
      snd.setAttribute('aria-label', v.muted ? 'Turn sound on' : 'Turn sound off');
    };
    v.addEventListener('timeupdate', function () {
      if (v.duration) bar.style.transform = 'scaleX(' + (v.currentTime / v.duration) + ')';
      if (bg && Math.abs(bg.currentTime - v.currentTime) > 0.35) { try { bg.currentTime = v.currentTime; } catch (e) {} }
    });
    if (bg) {
      v.addEventListener('play', function () { var p = bg.play(); if (p && p.catch) p.catch(function () {}); });
      v.addEventListener('pause', function () { bg.pause(); });
    }
    v.addEventListener('ended', function () { close(true); });
    v.addEventListener('error', function () { close(false); });
    document.documentElement.appendChild(box); // hidden until started, so the file buffers early
    v.src = pick.src;
    if (bg) bg.src = pick.src;
    intro = { box: box, video: v, skip: skip, onKey: onKey, close: close };
    return intro;
  }
  function startIntro() {
    var it = buildIntro();
    document.addEventListener('keydown', it.onKey);
    requestAnimationFrame(function () { it.box.classList.add('on'); });
    var p = it.video.play();
    if (p && p.catch) p.catch(function () { it.close(false); }); // autoplay blocked: skip silently, try next launch
    try { it.skip.focus({ preventScroll: true }); } catch (e) {}
  }
  function maybeIntro() { if (canPlayIntro()) startIntro(); }
  window.IFIntro = { show: startIntro };
})();
