/* InvoiceFlex – GSTIN helper (legal, user-assisted).
   1) Instant offline check: format + check digit, auto-fills State and PAN.
   2) "Fetch from GST Portal": the USER opens the official Search Taxpayer page, solves the captcha
      and taps Search, then pastes the result text back. We read only that pasted text, locally.
   3) "Verified" tick is shown only when the pasted portal text contains the same GSTIN and the
      registration is Active.
   Nothing is sent anywhere, no captcha is read or bypassed, no keys, no third-party scripts.
   Additive file: does not touch app.js, the cloud layer or the database. */
(function () {
  'use strict';
  var PORTAL_URL = 'https://services.gst.gov.in/services/searchtp';
  var GST_FETCH_PLANS = ['Free', 'Pro', 'Enterprise']; // plans that may use "Fetch from GST Portal"
  var STORE = 'if_gstv_v1';                            // device-local tick memory: { GSTIN: {legal,trade,at} }
  var RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
  var RE_FIND = /\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g;
  var CS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  function checkDigitOk(g) {
    var sum = 0;
    for (var i = 0; i < 14; i++) {
      var v = CS.indexOf(g.charAt(i)); if (v < 0) return false;
      var p = v * (i % 2 === 0 ? 1 : 2);
      sum += Math.floor(p / 36) + (p % 36);
    }
    return CS.charAt((36 - (sum % 36)) % 36) === g.charAt(14);
  }
  function validate(g) { return RE.test(g) && checkDigitOk(g); }

  function store() { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { return {}; } }
  function saveVerified(g, info) { var s = store(); s[g] = info; try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) {} }

  /* ---------- parser for text copied from the portal result ---------- */
  var STOP = /^(additional place|nature of|date of|effective date|constitution|taxpayer type|gstin|state jurisdiction|centre jurisdiction|center jurisdiction|dealer type|whether|registration|legal name|trade name|status|business activities|e-invoice|composition|date of cancellation)/i;
  function parsePortal(text) {
    var out = { gstins: [], legal: '', trade: '', address: '', status: '' };
    var t = String(text || '').replace(/\r/g, '').replace(/\u00a0/g, ' ');
    out.gstins = (t.toUpperCase().match(RE_FIND) || []);
    var lines = t.split('\n').map(function (l) { return l.trim(); });
    function after(i, labelRe) {
      var rest = lines[i].replace(labelRe, '').replace(/^[\s:\-–|\t]+/, '').trim();
      if (rest) return [rest, i];
      for (var j = i + 1; j < lines.length; j++) if (lines[j]) return [lines[j], j];
      return ['', i];
    }
    for (var i = 0; i < lines.length; i++) {
      var L = lines[i]; if (!L) continue;
      if (!out.legal && /^legal\s+name/i.test(L)) out.legal = after(i, /^legal\s+name(\s+of\s+business)?/i)[0];
      else if (!out.trade && /^trade\s+name/i.test(L)) out.trade = after(i, /^trade\s+name/i)[0];
      else if (!out.status && /^(gstin\s*\/\s*uin\s*status|gstin\s*status|status)\b/i.test(L)) out.status = after(i, /^(gstin\s*\/\s*uin\s*status|gstin\s*status|status)/i)[0];
      else if (!out.address && /principal\s+place\s+of\s+business/i.test(L) && !/additional/i.test(L)) {
        var first = after(i, /^.*?principal\s+place\s+of\s+business/i), parts = [first[0]];
        for (var j = first[1] + 1; j < lines.length && parts.length < 6; j++) {
          if (!lines[j]) continue; if (STOP.test(lines[j])) break; parts.push(lines[j]);
        }
        out.address = parts.join(', ').replace(/\s*,\s*,/g, ',').replace(/\s+/g, ' ').trim();
      }
    }
    var st = out.status.match(/active|cancell?ed|suspended|inactive/i); out.status = st ? st[0] : out.status;
    return out;
  }

  /* ---------- small DOM helpers ---------- */
  function copy(t) { try { var p = navigator.clipboard && navigator.clipboard.writeText(t); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fire(el) { if (!el) return; ['input', 'change'].forEach(function (n) { el.dispatchEvent(new Event(n, { bubbles: true })); }); }
  function setVal(id, v) { var el = $(id); if (el && v != null) { el.value = v; fire(el); } }
  function setState(selId, code) {
    var el = $(selId); if (!el) return;
    var o = Array.prototype.find.call(el.options, function (x) { return x.value.indexOf(code + '-') === 0 || x.value.indexOf(code + '|') === 0; });
    if (o) { el.value = o.value; fire(el); }
  }
  var TICK = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#34C759"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function tickEl(title) { var s = document.createElement('span'); s.className = 'gst-tick'; s.title = title || 'Verified on GST portal'; s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Verified on GST portal'); s.innerHTML = TICK; return s; }

  function injectStyle() {
    if ($('gst-assist-style')) return;
    var st = document.createElement('style'); st.id = 'gst-assist-style';
    st.textContent = '.gst-assist{margin-top:8px}.gst-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}' +
      '.gst-status{font-size:.8125rem;color:var(--text-muted,#6C6C70);flex:1 1 160px;min-width:0}.gst-status.ok{color:var(--success,#1A7F37)}.gst-status.bad{color:var(--danger,#C41E16)}.gst-status.warn{color:#9A5800}' +
      '.gst-tick{display:inline-flex;vertical-align:middle;margin-left:6px;line-height:0}' +
      '.gst-panel{margin-top:10px;padding:14px;border:1px solid var(--border,rgba(60,60,67,.12));border-radius:14px;background:var(--bg-card,#fff);animation:gstIn 200ms cubic-bezier(.05,.7,.1,1)}' +
      '.gst-panel[hidden],.gst-preview[hidden]{display:none}.gst-panel ol{margin:0 0 12px;padding-left:20px;font-size:.8125rem;line-height:1.6;color:var(--text-muted,#6C6C70)}' +
      '.gst-panel textarea{width:100%;min-height:96px;margin:10px 0;resize:vertical}.gst-actions{display:flex;gap:8px;flex-wrap:wrap}' +
      '.gst-preview{margin-top:12px;padding:12px;border-radius:12px;background:var(--bg-subtle,#F7F7FA);font-size:.875rem}.gst-preview dt{font-size:.75rem;color:var(--text-muted,#6C6C70);margin-top:8px}.gst-preview dd{margin:2px 0 0;font-weight:600;word-break:break-word}' +
      '@keyframes gstIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){.gst-panel{animation:none}}';
    document.head.appendChild(st);
  }

  /* ---------- mount on a GSTIN field ---------- */
  function mount(cfg) {
    var input = $(cfg.gstin); if (!input || input.dataset.gstAssist) return;
    input.dataset.gstAssist = '1'; injectStyle();
    var host = input.closest('.form-group') || input.parentElement;
    var box = document.createElement('div'); box.className = 'gst-assist';
    box.innerHTML = '<div class="gst-row"><span class="gst-status" aria-live="polite"></span>' +
      '<button type="button" class="btn btn-secondary btn-sm gst-fetch" disabled>Fetch from GST Portal</button></div>' +
      '<div class="gst-panel" hidden><ol><li>Your GSTIN is copied. Open the GST portal below.</li><li>Paste the GSTIN, type the captcha and tap <b>Search</b>.</li><li>Select and copy the result, come back here and paste it.</li></ol>' +
      '<div class="gst-actions"><a class="btn btn-primary btn-sm gst-open" href="' + PORTAL_URL + '" target="_blank" rel="noopener noreferrer">Open GST Portal</a></div>' +
      '<textarea class="form-control gst-paste" placeholder="Paste the result from the GST portal here" aria-label="Paste the GST portal result"></textarea>' +
      '<div class="gst-actions"><button type="button" class="btn btn-secondary btn-sm gst-read">Read details</button><button type="button" class="btn btn-secondary btn-sm gst-close">Close</button></div>' +
      '<div class="gst-preview" hidden></div></div>';
    host.appendChild(box);
    var status = box.querySelector('.gst-status'), fetchBtn = box.querySelector('.gst-fetch'), panel = box.querySelector('.gst-panel'),
        paste = box.querySelector('.gst-paste'), prev = box.querySelector('.gst-preview'), parsed = null;

    function cur() { return (input.value || '').trim().toUpperCase(); }
    function setStatus(msg, cls, verified) {
      status.className = 'gst-status' + (cls ? ' ' + cls : ''); status.textContent = msg || '';
      if (verified) status.appendChild(tickEl());
    }
    function refresh(fromUser) {
      var g = cur(); fetchBtn.disabled = true;
      if (!g) { setStatus(''); return; }
      if (g.length < 15) { setStatus('Keep typing: a GSTIN has 15 characters', ''); return; }
      if (!RE.test(g)) { setStatus('This does not look like a GSTIN. Please check it.', 'bad'); return; }
      if (!checkDigitOk(g)) { setStatus('GSTIN format is right but the last character does not match. Please re-check it.', 'warn'); fetchBtn.disabled = false; return; }
      fetchBtn.disabled = false;
      var v = store()[g];
      if (v) setStatus('Verified on GST portal' + (v.at ? ' (' + v.at + ')' : ''), 'ok', true);
      else setStatus('GSTIN format is valid', 'ok');
      if (fromUser) { setState(cfg.state, g.slice(0, 2)); if (cfg.pan) { var p = $(cfg.pan); if (p && !p.value) setVal(cfg.pan, g.slice(2, 12)); } }
    }
    input.addEventListener('input', function () { refresh(true); });
    refresh(false);

    function planAllowed(cb) {
      try { Promise.resolve(window.IFCloud && window.IFCloud.getUser && window.IFCloud.getUser()).then(function (u) { var p = (u && u.plan) || 'Free'; cb(GST_FETCH_PLANS.indexOf(p) >= 0, p); }, function () { cb(true, 'Free'); }); }
      catch (e) { cb(true, 'Free'); }
    }
    fetchBtn.addEventListener('click', function () {
      planAllowed(function (ok) {
        if (!ok) { setStatus('Fetching from the GST portal is available on a higher plan. See Plans.', 'warn'); return; }
        var g = cur();
        copy(g);
        panel.hidden = false; paste.focus({ preventScroll: false });
      });
    });
    box.querySelector('.gst-open').addEventListener('click', function () { copy(cur()); });
    box.querySelector('.gst-close').addEventListener('click', function () { panel.hidden = true; prev.hidden = true; });
    box.querySelector('.gst-read').addEventListener('click', function () {
      var g = cur(), r = parsePortal(paste.value); parsed = r;
      if (!paste.value.trim()) { prev.hidden = false; prev.innerHTML = 'Paste the result from the GST portal first.'; return; }
      var same = r.gstins.indexOf(g) >= 0, found = !!(r.legal || r.address);
      if (!found) { prev.hidden = false; prev.innerHTML = 'Could not read the details. You can type them in manually, or copy the whole result block and try again.'; return; }
      var active = /active/i.test(r.status), warn = '';
      if (r.gstins.length && !same) warn = '<div class="gst-status bad" style="margin-bottom:6px">The pasted result is for a different GSTIN. It will not be marked verified.</div>';
      else if (!r.gstins.length) warn = '<div class="gst-status warn" style="margin-bottom:6px">The GSTIN was not found in the pasted text, so it will not be marked verified.</div>';
      else if (r.status && !active) warn = '<div class="gst-status warn" style="margin-bottom:6px">This GSTIN is "' + esc(r.status) + '" on the portal, not Active.</div>';
      prev.hidden = false;
      prev.innerHTML = warn + '<dl style="margin:0"><dt>Legal name</dt><dd>' + esc(r.legal || '-') + '</dd><dt>Trade name</dt><dd>' + esc(r.trade || '-') + '</dd><dt>Principal place of business</dt><dd>' + esc(r.address || '-') + '</dd><dt>Status</dt><dd>' + esc(r.status || '-') + '</dd></dl>' +
        '<div class="gst-actions" style="margin-top:12px"><button type="button" class="btn btn-primary btn-sm gst-apply">Use these details</button><button type="button" class="btn btn-secondary btn-sm gst-cancel">Cancel</button></div>';
      prev.querySelector('.gst-cancel').onclick = function () { prev.hidden = true; };
      prev.querySelector('.gst-apply').onclick = function () {
        if (r.legal) setVal(cfg.name, r.legal);
        if (r.address) {
          setVal(cfg.address, r.address);
          var z = r.address.match(/\b[1-9][0-9]{5}\b/g); if (z && cfg.zip) setVal(cfg.zip, z[z.length - 1]);
        }
        setState(cfg.state, g.slice(0, 2)); if (cfg.pan) setVal(cfg.pan, g.slice(2, 12));
        if (same && r.legal && active) {
          var d = new Date(); saveVerified(g, { legal: r.legal, trade: r.trade || '', at: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) });
        }
        prev.hidden = true; panel.hidden = true; paste.value = ''; refresh(false);
      };
    });
  }

  /* ---------- show the tick wherever a verified GSTIN is displayed (lists, ledger) ---------- */
  var tmr;
  function decorate() {
    var s = store(); if (!Object.keys(s).length) return;
    var nodes = document.querySelectorAll('td.col-mono, .col-mono, .form-grid .form-group > :last-child');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i]; if (n.querySelector && n.querySelector('.gst-tick')) continue;
      if (n.children.length > 0 && n.tagName !== 'TD') continue;
      var t = (n.textContent || '').trim();
      if (RE.test(t) && s[t]) n.appendChild(tickEl('Verified on GST portal' + (s[t].at ? ' (' + s[t].at + ')' : '')));
    }
  }
  function watch() {
    decorate();
    new MutationObserver(function () { clearTimeout(tmr); tmr = setTimeout(decorate, 150); }).observe(document.body, { childList: true, subtree: true });
  }

  function init() {
    mount({ gstin: 'gstin', name: 'company-name', address: 'bill-address', zip: 'bill-zip', state: 'cust-state', pan: 'pan-number' });
    mount({ gstin: 'comp-gstin', name: 'comp-name', address: 'comp-address', zip: null, state: 'state-origin', pan: 'comp-pan' });
    watch();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 0); }); else setTimeout(init, 0);
  window.IFGst = { validate: validate, parse: parsePortal };
})();
