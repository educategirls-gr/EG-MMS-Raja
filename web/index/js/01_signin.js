  var GAS_URL      = 'https://script.google.com/macros/s/AKfycbxtYbZLg3IKvrlxRGY9An_L9qB6qi2NiVuuGdjFsxcsR65tPIffYeXvAWxqklgMwJG4/exec';
  var DASH_URL     = 'dashboard.html';
  var currentEmail = '';
  var timerInterval;

  (function() {
    // Signing in costs one POST, and a POST through the Apps Script front door
    // has been taking thirty to eighty seconds while a plain GET takes four.
    // The server keeps a session for an hour and renews it on every call, so
    // holding on to it here means most days start already signed in, with no
    // request at all. Kept for twelve hours at most, and the server remains the
    // authority: a token it no longer knows sends the person back here.
    try {
      var saved = localStorage.getItem('eg_grm_token');
      var when  = parseInt(localStorage.getItem('eg_grm_saved_at') || '0', 10);
      if (saved && when && (Date.now() - when) < 12 * 60 * 60 * 1000) {
        window.location.href = DASH_URL + '?token=' + encodeURIComponent(saved);
      } else if (saved) {
        localStorage.removeItem('eg_grm_token');
        localStorage.removeItem('eg_grm_session');
        localStorage.removeItem('eg_grm_saved_at');
      }
    } catch(e) {}
  })();

  // The Apps Script front door intermittently answers with an HTML "page not
  // found" instead of running the script at all. Our code never sees those
  // requests, so nothing has happened yet and one retry is safe: no duplicate
  // OTP is sent and no OTP is consumed. A real JSON reply is never retried.
  // Apps Script sometimes takes a request and then never answers at all. fetch
  // has no timeout of its own, so the page sat on "Please wait..." for as long
  // as anyone was willing to look at it, with nothing to read and nothing to
  // press. A request that goes quiet is now given up on, and onFail is told
  // which of the two things went wrong so it can say something useful.
  //
  // A silent request is deliberately NOT retried. The script may well be
  // running, and a second send would put an older code in the inbox that no
  // longer works, which is the "Invalid OTP" people hit before. An error page,
  // on the other hand, comes back at once and means the script never ran, so
  // that one is retried.
  var GAS_TIMEOUT_MS = 45000;   // the front door has been answering in almost thirty
  function gasGet(url, onJson, onFail) {
    function attempt(retries) {
      var ctrl  = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var quiet = false;
      var timer = setTimeout(function(){ quiet = true; if (ctrl) ctrl.abort(); }, GAS_TIMEOUT_MS);
      fetch(url, ctrl ? { signal: ctrl.signal } : undefined)
        .then(function(r){ return r.text(); })
        .then(function(text){
          clearTimeout(timer);
          var j = null;
          try { j = JSON.parse(text); } catch (e) { j = null; }
          if (j) { onJson(j); return; }
          if (retries > 0) { setTimeout(function(){ attempt(retries - 1); }, 1500); return; }
          onFail(false);
        }, function(){
          clearTimeout(timer);
          if (quiet) { onFail(true); return; }
          if (retries > 0) { setTimeout(function(){ attempt(retries - 1); }, 1500); return; }
          onFail(false);
        });
    }
    attempt(2);
  }
  function gasErrMsg(timedOut) {
    return timedOut
      ? 'The server took too long to answer. This is Google\'s side, not yours, and it passes. Wait a minute and press the button again.'
      : 'Server is busy. Please try again in a moment.';
  }

  function sendOTP() {
    var email = document.getElementById('email-input').value.trim();
    if (!email) { showAlert('email', 'Please enter your email address.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showAlert('email', 'Please enter a valid email address.'); return; }
    setSendingCode(true);
    hideAlert('email');
    currentEmail = email;
    gasGet(GAS_URL + '?action=sendOTP&email=' + encodeURIComponent(email),
      function(res) {
        setSendingCode(false);
        if (res.success) {
          document.getElementById('otp-sent-msg').textContent = 'OTP sent to: ' + email;
          showStep('otp'); startTimer(600);
          document.getElementById('otp-input').focus();
        } else { showAlert('email', res.message); }
      },
      function(timedOut) {
        setSendingCode(false);
        if (!timedOut) { showAlert('email', gasErrMsg(false)); return; }
        // Going quiet is not the same as failing. The script may well have run
        // and sent the code before the answer was lost on the way back, so
        // point at the inbox rather than only apologising, and offer the way
        // forward without sending a second code that would replace the first.
        showAlert('email', 'The server did not answer in time. This is Google\'s side and it passes. Check your inbox first: the code may have been sent anyway.');
        document.getElementById('have-code-row').style.display = '';
      });
  }

  // The OTP is consumed on the first successful check, so guard against the
  // three ways this can fire at once: auto-submit on the 6th digit, Enter, and
  // the button. A second call would otherwise report a valid code as invalid.
  var _verifying = false;
  function verifyOTP() {
    if (_verifying) return;
    var otp = document.getElementById('otp-input').value.replace(/\D/g, '');
    if (otp.length < 6) { showAlert('otp', 'Please enter the 6-digit OTP.'); return; }
    _verifying = true;
    setLoading('btn-verify', true); hideAlert('otp');
    gasGet(GAS_URL + '?action=verifyOTP&email=' + encodeURIComponent(currentEmail) + '&otp=' + otp,
      function(res) {
        if (res.success) {
          keepSession(res);
          // They are signed in either way. The only question is whether they
          // want to skip the code next time, so ask before going through.
          _verifying = false;
          setLoading('btn-verify', false);
          clearInterval(timerInterval);
          hideAlert('setpw');
          showStep('setpw');
          document.getElementById('newpw-input').focus();
        } else {
          _verifying = false;
          setLoading('btn-verify', false);
          showAlert('otp', res.message || 'Login failed. Please try again.');
        }
      },
      function(timedOut) { _verifying = false; setLoading('btn-verify', false); showAlert('otp', gasErrMsg(timedOut)); });
  }

  // Both ways in end up here, so nothing downstream can tell them apart.
  function keepSession(res) {
    // localStorage, so closing the tab does not mean signing in again. The
    // meeting lists stay in sessionStorage, where they belong: those die with
    // the tab, which matters if a phone is passed around.
    try {
      localStorage.setItem('eg_grm_token', res.token);
      localStorage.setItem('eg_grm_session', JSON.stringify(res));
      localStorage.setItem('eg_grm_saved_at', String(Date.now()));
    } catch(e) {}
    try { sessionStorage.setItem('eg_grm_token', res.token); } catch(e) {}
    try { sessionStorage.setItem('eg_grm_session', JSON.stringify(res)); } catch(e) {}
    _session = res;
  }
  function goToApp() {
    if (!_session || !_session.token) { showStep('email'); return; }
    window.location.href = DASH_URL + '?token=' + encodeURIComponent(_session.token);
  }
  var _session = null;

  // The Send OTP button is hidden on this page, so the wait has to show on the
  // link that was actually pressed. Thirty seconds of nothing reads as broken.
  function setSendingCode(on) {
    var a = document.getElementById('lnk-getcode');
    if (!a) return;
    if (on) {
      a.dataset.was = a.innerHTML;
      a.innerHTML = 'Sending a code to your email, this can take a moment...';
      a.style.pointerEvents = 'none';
      a.style.opacity = '0.6';
    } else {
      if (a.dataset.was) a.innerHTML = a.dataset.was;
      a.style.pointerEvents = '';
      a.style.opacity = '';
    }
  }

  function doPasswordLogin() {
    var email = document.getElementById('email-input').value.trim();
    var pw    = document.getElementById('pw-input').value;
    if (!email) { showAlert('email', 'Please enter your email address.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showAlert('email', 'Please enter a valid email address.'); return; }
    if (!pw) { showAlert('email', 'Please enter your password, or ask for a code below.'); return; }
    currentEmail = email;
    setLoading('btn-pw-login', true); hideAlert('email');
    // Sent in the body, never in the address. A query string is written into
    // server logs and browser history; a password has no business in either.
    postJson('loginPassword', { email: email }, { password: pw },
      function(res) {
        setLoading('btn-pw-login', false);
        if (res.success) { keepSession(res); goToApp(); }
        else showAlert('email', res.message || 'Could not sign you in.');
      },
      function(timedOut) { setLoading('btn-pw-login', false); showAlert('email', gasErrMsg(timedOut)); });
  }

  // Same timeout and the same idea as gasGet, but the payload travels in the
  // body. An error page instead of a reply means the front door threw the
  // request away before the script ran, so that is retried: without it a wrong
  // password came back as "server is busy", which sends people looking for a
  // fault that is not there. A request that goes quiet is not retried, because
  // that one may well have run.
  function postJson(action, params, body, onJson, onFail) {
    var url = GAS_URL + '?action=' + encodeURIComponent(action);
    for (var k in params) {
      if (params.hasOwnProperty(k)) url += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
    }
    function attempt(retriesLeft) {
      var ctrl  = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var quiet = false;
      var timer = setTimeout(function(){ quiet = true; if (ctrl) ctrl.abort(); }, GAS_TIMEOUT_MS);
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(body || {}),
        signal: ctrl ? ctrl.signal : undefined
      })
        .then(function(r){ return r.text(); })
        .then(function(t){
          clearTimeout(timer);
          var j = null; try { j = JSON.parse(t); } catch (e) {}
          // The front door sometimes delivers a POST without its body. The
          // server says so and does nothing, so sending it again is safe.
          if (j && j.message === 'BODY_MISSING' && retriesLeft > 0) {
            setTimeout(function(){ attempt(retriesLeft - 1); }, 800); return;
          }
          if (j) { onJson(j); return; }
          if (retriesLeft > 0) { setTimeout(function(){ attempt(retriesLeft - 1); }, 1200); return; }
          onFail(false);
        }, function(){
          clearTimeout(timer);
          if (quiet) { onFail(true); return; }
          if (retriesLeft > 0) { setTimeout(function(){ attempt(retriesLeft - 1); }, 1200); return; }
          onFail(false);
        });
    }
    attempt(2);
  }

  function doSetPassword() {
    var a = document.getElementById('newpw-input').value;
    var b = document.getElementById('newpw2-input').value;
    if (a.length < 8) { showAlert('setpw', 'Please choose at least 8 characters.'); return; }
    if (a !== b)      { showAlert('setpw', 'The two do not match. Please type it again.'); return; }
    setLoading('btn-setpw', true); hideAlert('setpw');
    postJson('setPassword', { token: (_session && _session.token) || '' }, { password: a },
      function(res) {
        setLoading('btn-setpw', false);
        if (res.success) { goToApp(); return; }
        showAlert('setpw', res.message || 'Could not save that one. Please try another.');
      },
      function() {
        setLoading('btn-setpw', false);
        showAlert('setpw', 'Could not reach the server. You are already signed in, so you can carry on and set a password next time.');
        document.getElementById('setpw-escape').style.display = '';
      });
  }

  function resendOTP() {
    document.getElementById('otp-input').value = ''; hideAlert('otp');
    _verifying = false;                       // a fresh code can be checked again
    gasGet(GAS_URL + '?action=sendOTP&email=' + encodeURIComponent(currentEmail),
      function(res) {
        if (res.success) { startTimer(600); document.getElementById('otp-input').focus(); }
        else showAlert('otp', res.message);
      },
      function(timedOut) { showAlert('otp', gasErrMsg(timedOut)); });
  }

  function onOtpInput(el) {
    el.value = el.value.replace(/\D/g, '');
    if (el.value.length === 6) verifyOTP();
  }

  function startTimer(seconds) {
    clearInterval(timerInterval);
    document.getElementById('timer-label').style.display = 'inline';
    document.getElementById('resend-link').style.display = 'none';
    timerInterval = setInterval(function() {
      seconds--;
      var m = Math.floor(seconds / 60), s = seconds % 60;
      document.getElementById('timer').textContent = m + ':' + (s < 10 ? '0' : '') + s;
      if (seconds <= 0) {
        clearInterval(timerInterval);
        document.getElementById('timer-label').style.display = 'none';
        document.getElementById('resend-link').style.display = 'inline';
      }
    }, 1000);
  }

  // Used when the send request went quiet: the code may be in the inbox even
  // though the page never heard back, so let them go straight to entering it.
  function iHaveACode() {
    if (!currentEmail) return;
    hideAlert('email');
    document.getElementById('have-code-row').style.display = 'none';
    document.getElementById('otp-sent-msg').textContent = 'Enter the code sent to: ' + currentEmail;
    showStep('otp');
    startTimer(600);
    document.getElementById('otp-input').focus();
  }
  function showStep(s) {
    document.getElementById('step-email').style.display  = s === 'email'  ? '' : 'none';
    document.getElementById('step-otp').style.display    = s === 'otp'    ? '' : 'none';
    document.getElementById('step-setpw').style.display  = s === 'setpw'  ? '' : 'none';
  }
  function goBack() {
    clearInterval(timerInterval);
    document.getElementById('otp-input').value = '';
    hideAlert('otp');
    document.getElementById('have-code-row').style.display = 'none';
    showStep('email');
  }
  function showAlert(s, m) { var el = document.getElementById('alert-' + s); el.textContent = m; el.className = 'alert alert-error show'; }
  function hideAlert(s)    { document.getElementById('alert-' + s).className = 'alert alert-error'; }
  function setLoading(id, on) {
    var b = document.getElementById(id);
    if (on) { b.dataset.was = b.innerHTML; b.disabled = true; b.innerHTML = '<span class="spinner"></span>Please wait...'; }
    else    { b.disabled = false; b.innerHTML = b.dataset.was || (id === 'btn-verify' ? 'Verify &amp; Login' : 'Send OTP'); }
  }
