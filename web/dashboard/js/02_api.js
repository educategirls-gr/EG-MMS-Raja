  // ── API helpers ──────────────────────────────────────────────
  // A busy or just-redeployed Apps Script can answer with an HTML error page
  // instead of JSON. Read as text first so that surfaces as a clear message
  // rather than a raw "Unexpected token '<'" parse error.
  function parseGasJson(r) {
    return r.text().then(function(t) {
      try { return JSON.parse(t); }
      catch (e) { var busy = new Error('SERVER_BUSY'); busy.serverBusy = true; throw busy; }
    });
  }
  function gasErrText(e) {
    return (e && e.serverBusy)
      ? 'Server is busy. Please try again in a moment.'
      : 'Server error: ' + ((e && e.message) ? e.message : e);
  }

  // Different parts of the page often want the same list at the same moment:
  // the My Month card and the My Meetings tab both need getAllMyMeetings, and
  // the background prefetch asks for it again. Each of those was its own round
  // trip, and the round trip is the slow part, so they all waited longer than
  // any one of them needed to. Now the first caller does the fetch and anyone
  // asking for the same url meanwhile is handed the same answer.
  var _inFlight = {};
  function gasFetch(action, params, onSuccess, onFail) {
    var url = GAS_URL + '?action=' + encodeURIComponent(action);
    if (SESSION && SESSION.token) url += '&token=' + encodeURIComponent(SESSION.token);
    if (params) {
      for (var k in params) {
        if (params.hasOwnProperty(k)) url += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(params[k] != null ? params[k] : '');
      }
    }
    if (_inFlight[url]) { _inFlight[url].push({ ok: onSuccess, fail: onFail }); return; }
    _inFlight[url] = [{ ok: onSuccess, fail: onFail }];
    function settle(good, arg) {
      var waiting = _inFlight[url] || [];
      delete _inFlight[url];
      waiting.forEach(function(w) {
        if (good) w.ok(arg);
        else (w.fail || function(e2) { err(gasErrText(e2)); })(arg);
      });
    }
    // The Apps Script front door rejects roughly a third of requests with an
    // HTML page instead of running the script, so read failures are retried a
    // couple of times before the user is told anything.
    function attempt(retriesLeft) {
      fetch(url)
        .then(parseGasJson)
        .then(function(res){
          if (res && res.message === 'AUTH_REQUIRED') { delete _inFlight[url]; logout(); return; }
          settle(true, res);
        })
        .catch(function(e){
          if (e && e.serverBusy && retriesLeft > 0) { setTimeout(function(){ attempt(retriesLeft - 1); }, 1200); return; }
          settle(false, e);
        });
    }
    attempt(2);
  }

  // These actions write (save, delete, conduct), so retrying is only safe for
  // the one failure we can actually identify: the front door answering with an
  // HTML page, which means the script never ran and nothing was written. A
  // network-level error is left alone, because there the write may have landed
  // and a retry could duplicate the meeting.
  function gasPost(action, data, onSuccess, onFail) {
    var url = GAS_URL + '?action=' + encodeURIComponent(action);
    if (SESSION && SESSION.token) url += '&token=' + encodeURIComponent(SESSION.token);
    function attempt(retriesLeft) {
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(data)
      })
        .then(parseGasJson)
        .then(function(res){
          if (res && res.message === 'AUTH_REQUIRED') { logout(); return; }
          // The front door sometimes hands the script a POST with no body. The
          // script says so and writes nothing, so sending it again is safe and
          // is the only thing that helps. Doing it here spares people an error
          // about details that did not arrive, which reads like their fault.
          if (res && res.message === 'BODY_MISSING' && retriesLeft > 0) {
            setTimeout(function(){ attempt(retriesLeft - 1); }, 800);
            return;
          }
          if (res && res.message === 'BODY_MISSING') {
            res = { success:false, message:'The connection dropped the details on the way. Nothing was saved. Please press Save once more.' };
          }
          onSuccess(res);
        })
        .catch(function(e){
          if (e && e.serverBusy && retriesLeft > 0) { setTimeout(function(){ attempt(retriesLeft - 1); }, 1200); return; }
          (onFail || function(e2) {
            err(e2 && e2.serverBusy
              ? 'Server was busy. Refresh the page to check whether it went through.'
              : gasErrText(e2));
          })(e);
        });
    }
    attempt(2);
  }

  var selectedMeetingType = '';
  var selectedDuration    = '';

  function setMeetingType(type, el) {
    selectedMeetingType = type;
    document.querySelectorAll('.mtg-type-card').forEach(function(c) { c.classList.remove('selected'); });
    el.classList.add('selected');
    paintPlanTicket();
    if (typeof savePlanDraft === 'function') savePlanDraft();
  }
  function setDuration(dur, el) {
    selectedDuration = dur;
    document.querySelectorAll('.dur-btn').forEach(function(b) { b.classList.remove('selected'); });
    el.classList.add('selected');
    paintPlanTicket();
    if (typeof savePlanDraft === 'function') savePlanDraft();
  }

  function fillHours(id) {
    var sel = document.getElementById(id);
    [12,1,2,3,4,5,6,7,8,9,10,11].forEach(function(h) {
      var o = document.createElement('option'); o.value = h; o.textContent = h; sel.appendChild(o);
    });
  }
  function fillMins(id) {
    var sel = document.getElementById(id);
    for (var m = 0; m < 60; m += 5) {
      var o = document.createElement('option');
      var ms = (m < 10 ? '0' : '') + m; o.value = ms; o.textContent = ms; sel.appendChild(o);
    }
  }
  function getPickerTime(hId, mId, apId) {
    var h  = document.getElementById(hId).value;
    var m  = document.getElementById(mId).value;
    var ap = document.getElementById(apId).value;
    if (!h || !m || !ap) return '';
    return h + ':' + m + ' ' + ap;
  }

  window.onload = function() {
    ['mt-h','ct-h','cft-h'].forEach(fillHours);
    ['mt-m','ct-m','cft-m'].forEach(fillMins);

    document.getElementById('p-name').textContent     = SESSION.name;
    document.getElementById('p-post').textContent     = SESSION.designation || SESSION.role;
    document.getElementById('p-district').textContent = ACTIVE_DISTRICT;

    // District switcher - only for users who hold charge of more than one district
    if (MY_DISTRICTS.length > 1) {
      var _sw = document.getElementById('district-switcher');
      _sw.innerHTML = MY_DISTRICTS.map(function(d) {
        var sel = (d.toLowerCase() === ACTIVE_DISTRICT.toLowerCase()) ? ' selected' : '';
        return '<option value="' + esc(d) + '"' + sel + '>' + esc(d) + '</option>';
      }).join('');
      document.getElementById('p-district-switch-row').style.display = 'flex';
    }

    // Role badge, its colour in style.css (.profile-badge)
    var _role = SESSION.role || '';
    var _rbadge = document.getElementById('p-role-badge');
    _rbadge.textContent = _role + ' Level';
    _rbadge.setAttribute('data-role', _role);

    // Show role-specific meetings tab. Block staff see their own block (12 Oct 2026).
    if (_role === 'Field') {
      document.getElementById('nav-block').style.display = '';
    }
    if (_role === 'District') {
      document.getElementById('nav-district').style.display = '';
    }
    if (_role === 'Zone') {
      document.getElementById('nav-zone').style.display = '';
    }
    if (_role === 'State') {
      document.getElementById('nav-state').style.display = '';
    }

    // Every role can pick the meeting's district (own scope + state-level extras like JAIPUR),
    // so anyone can file a meeting held in Lucknow even without a district team there.
    // Filled at once from the local mapping above, then corrected by the server.
    function fillPlanDistricts(list) {
      if (!list || !list.length) return false;
      _myDistricts = list.slice();   // full district list for this role's scope (used by Zone/State filters)
      var sel = document.getElementById('plan-district');
      var keep = sel.value;   // whatever they already picked while the list was still loading
      sel.innerHTML = '<option value="">- Select District -</option>';
      list.forEach(function(d) {
        var o = document.createElement('option'); o.value = d; o.textContent = d; sel.appendChild(o);
      });
      // Their own pick wins; otherwise default to the active/home district
      var want = keep || ACTIVE_DISTRICT;
      if (want) {
        sel.value = want;
        if (sel.value !== want) {   // not in list → add it and keep it selected
          var o = document.createElement('option'); o.value = want; o.textContent = want;
          sel.appendChild(o); sel.value = want;
        }
      }
      refreshBlockOptions();
      paintPlanTicket();
      return true;
    }
    fillPlanDistricts(planDistrictsLocal());
    gasFetch('getPlanDistricts', {}, function(list) {
      // The server has the last word, so a district added there but not in the
      // mapping above still shows up, one round trip later.
      if (list && list.length && list.join('|') !== _myDistricts.join('|')) fillPlanDistricts(list);
    }, function() {
      // Front door refused even after the retries. The local list is already on
      // screen, so there is nothing to tell the user.
    });

    // Everyone may edit or delete their own meeting not yet held (12 Oct 2026).
    // A deleted one is kept in the sheet's Deleted Meetings tab, so the record
    // that once kept Field out of this is still there.

    var parts = SESSION.name.trim().split(' ');
    var initials = parts.length >= 2
      ? parts[0][0] + parts[parts.length - 1][0]
      : SESSION.name.substring(0, 2);
    document.getElementById('p-avatar').textContent = initials.toUpperCase();

    if (SESSION.block && SESSION.block !== SESSION.district) {
      document.getElementById('p-block').textContent       = SESSION.block;
      document.getElementById('p-block-row').style.display = 'flex';
    }

    var today = dayStr();
    document.getElementById('meetingDate').value = today;
    // A day back is allowed (12 Oct 2026): called in, met, and planned afterwards.
    document.getElementById('meetingDate').min   = dayStr(new Date(Date.now() - 864e5));
    paintHello();
    paintPlanTicket();

    gasFetch('getDropdownData', { email: SESSION.email }, populateDropdowns, function() {
      document.getElementById('adhikariPost').innerHTML   = '<option value="">- Error loading -</option>';
      document.getElementById('stakeholderType').innerHTML = '<option value="">- Error loading -</option>';
      document.getElementById('meetingPurpose').innerHTML = '<option value="">- Error loading -</option>';
    });

    // Warm Manage and My Meetings so the first tap is instant. Side by side,
    // not one after the other: chained, the second list could not start until
    // the first had come back, which on a slow day meant half a minute before
    // My Meetings was ready. The My Month card asks for the same list, and the
    // two requests now collapse into one.
    setTimeout(function() {
      gasFetch('getMyMeetings', { email: SESSION.email }, function(list) {
        _manageCache = { data: list, ts: Date.now() };
        paintHello();
      }, function(){});
      gasFetch('getAllMyMeetings', { email: SESSION.email }, function(list2) {
        _mymCache = { data: list2 || [], ts: Date.now() };
        _mymAll   = _mymCache.data;
        paintHello();
      }, function(){});
    }, 800);
  };

