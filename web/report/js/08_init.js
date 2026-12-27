  // ── Init ──────────────────────────────────────────────────────
  // The app opens one page for all four sections: report.html?embed=1&view=reports
  var _askedView = (/[?&]view=(\w+)/.exec(location.search) || [])[1];
  if (_askedView && TOPBAR[_askedView]) PORTAL_VIEW = _askedView;

  // Home goes to the app. dashboard.html sends anyone not signed in to the
  // sign-in page, so one link serves both; only the words differ. The bottom
  // bar is further down the page, so this waits for the page to be read.
  function paintHomeLinks() {
    var signedIn = false;
    try { signedIn = !!(localStorage.getItem('eg_grm_session') || sessionStorage.getItem('eg_grm_session')); } catch (e) {}
    var a = document.getElementById('nav-home-txt'), b = document.getElementById('mob-nav-home-txt');
    if (a) a.textContent = signedIn ? 'Back to Dashboard' : 'Sign in';
    if (b) b.textContent = signedIn ? 'Home' : 'Sign in';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintHomeLinks); else paintHomeLinks();

  // Inside the app: say whose districts these are.
  (function() {
    var el = document.getElementById('scope-note');
    if (!el || !SCOPED) return;
    var ds = (VIEW_SESSION.districts && VIEW_SESSION.districts.length) ? VIEW_SESSION.districts : [VIEW_SESSION.district];
    el.innerHTML = '<span class="ic i-pin"></span><span>' + esc(SCOPE_BLOCKS.length ? SCOPE_BLOCKS.join(', ') + ' (' + ds.filter(Boolean).join(', ') + ')' : ds.filter(Boolean).join(', ')) + '</span>';
    el.title = SCOPE_BLOCKS.length ? 'Showing your block only' : 'Showing your districts only';
    el.style.display = 'inline-flex';
  })();

  showView(PORTAL_VIEW);
