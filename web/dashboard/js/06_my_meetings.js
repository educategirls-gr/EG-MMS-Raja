  // ── My Meetings (conducted / postponed / cancelled - by month) ──
  var _mymAll   = [];   // all meetings from backend
  var _mymMonth = new Date().getMonth();   // 0-11
  var _mymYear  = new Date().getFullYear();
  var _MONTHS   = ['January','February','March','April','May','June',
                   'July','August','September','October','November','December'];

  function loadReports(force) {
    _mymMonth = new Date().getMonth();
    _mymYear  = new Date().getFullYear();
    mymUpdateLabel();
    var now = Date.now();
    if (!force && _mymCache.data && (now - _mymCache.ts) < _CACHE_TTL) {
      _mymAll = _mymCache.data;
      mymRender();
      return;
    }
    var _myStored = force ? null : storedList('mym');
    if (_myStored && _myStored.length) {
      _mymAll = _myStored;
      mymRender();
    } else {
      document.getElementById('reports-content').innerHTML = waitBox();
      document.getElementById('rep-count').textContent = '';
    }
    gasFetch('getAllMyMeetings', { email: SESSION.email }, function(list) {
      _mymCache = { data: list || [], ts: Date.now() };
      _mymAll = _mymCache.data;
      storeList('mym', _mymAll);
      mymRender();
      paintHello();
    }, function() {
      if (_myStored && _myStored.length) return;   // already showing something usable
      document.getElementById('reports-content').innerHTML = failBox('Failed to load. Please try again.');
    });
  }

  // What was tagged on a held meeting: how urgent, what holds it up, the next step.
  function tagBadge(r) {
    if (!r.priority && !r.flag) return '';
    var how = { 'High':'hi', 'Medium':'po', 'Blocked':'no', 'Follow-up needed':'po' };
    return '<div class="tags">' + tag(r.priority, how[r.priority] || 'ok') + tag(r.flag, how[r.flag] || 'ok') +
      (r.escalate === 'Yes' ? tag('Escalated' + (r.category && r.category !== 'None' ? ': ' + r.category : ''), 'es') : '') + '</div>' +
      (r.nextAction ? '<div class="next"><span class="ic i-go"></span><div><b>Next:</b> ' + esc(r.nextAction) + '</div></div>' : '');
  }
  // A meeting's files as small keys. MoM and photos belong to a held meeting.
  function fileLinks(r, held) {
    function link(url, icon, text) { return url ? '<a class="key sm i-' + icon + '" href="' + esc(url) + '" target="_blank">' + text + '</a>' : ''; }
    return (held ? link(r.momLink, 'doc', 'MoM') + link(r.photoLink, 'cam', 'Photos') : '') + link(r.docUrl, 'clip', 'Documents');
  }

  // ── Govt MoM (official, PDF) - conductor uploads to their own conducted meeting ──
  function govtMomHtml(r) {
    var gm = (r.govtMom || '').split(/\s*,\s*/).filter(function(u){ return u; });
    return (gm.length ? '' : tag('Govt MoM pending', 'po')) +
      gm.map(function(u, gi){ return '<a class="key sm i-doc" href="' + esc(u) + '" target="_blank">Govt MoM' + (gm.length > 1 ? ' ' + (gi + 1) : '') + '</a>'; }).join('') +
      '<button type="button" class="key sm i-send" onclick="govtMomPick(\'' + esc(r.meetingId) + '\')">Upload Govt MoM (PDF)</button>';
  }
  var _govtMomMeetingId = '';
  function govtMomPick(meetingId) {
    _govtMomMeetingId = meetingId;
    var inp = document.getElementById('govtMomFileInput');
    if (!inp) {
      inp = document.createElement('input');
      inp.type = 'file'; inp.id = 'govtMomFileInput';
      inp.accept = 'application/pdf,.pdf'; inp.multiple = true;
      inp.style.display = 'none';
      inp.addEventListener('change', govtMomUpload);
      document.body.appendChild(inp);
    }
    inp.value = '';
    inp.click();
  }
  function govtMomUpload(ev) {
    var files = Array.prototype.slice.call(ev.target.files || []);
    if (!files.length) return;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if ((f.type || '').indexOf('pdf') === -1 && !/\.pdf$/i.test(f.name)) {
        err('Sirf PDF file allowed hai (Govt MoM).'); return;
      }
    }
    showToast('Govt MoM upload ho raha hai…');
    var payload = { meetingId: _govtMomMeetingId, files: [] };
    var done = 0;
    files.forEach(function(f) {
      var reader = new FileReader();
      reader.onload = function(e) {
        payload.files.push({ name: f.name, type: f.type || 'application/pdf', data: e.target.result.split(',')[1] });
        if (++done === files.length) {
          gasPost('uploadGovtMom', payload, function(res) {
            if (res && res.success) {
              showToast('Govt MoM upload ho gaya (' + res.added + ' file)');
              loadReports(true);   // refresh My Meetings
            } else {
              err((res && res.message) || 'Upload failed');
            }
          }, function(e2) { err('Server error: ' + e2.message); });
        }
      };
      reader.readAsDataURL(f);
    });
  }

  function mymUpdateLabel() {
    var now = new Date();
    document.getElementById('mym-month-label').textContent = _MONTHS[_mymMonth] + ' ' + _mymYear;
    var isCurrentMonth = (_mymYear === now.getFullYear() && _mymMonth === now.getMonth());
    document.getElementById('mym-next-btn').disabled = isCurrentMonth;
  }

  function mymPrevMonth() {
    _mymMonth--;
    if (_mymMonth < 0) { _mymMonth = 11; _mymYear--; }
    mymUpdateLabel();
    mymRender();
  }
  function mymNextMonth() {
    var now = new Date();
    if (_mymYear === now.getFullYear() && _mymMonth === now.getMonth()) return;
    _mymMonth++;
    if (_mymMonth > 11) { _mymMonth = 0; _mymYear++; }
    mymUpdateLabel();
    mymRender();
  }

  function mymGetDate(r) {
    // Use conductDate for Conducted, else original date
    var d = (r.status === 'Conducted' && r.conductDate) ? r.conductDate : r.date;
    return toTs(d);
  }

  function mymRender() {
    var q = (document.getElementById('rep-search') ? document.getElementById('rep-search').value : '').trim().toLowerCase();

    // Filter by selected month+year
    var monthStart = new Date(_mymYear, _mymMonth, 1).getTime();
    var monthEnd   = new Date(_mymYear, _mymMonth + 1, 0, 23, 59, 59).getTime();

    var filtered = _mymAll.filter(function(r) {
      var ts = mymGetDate(r);
      if (ts < monthStart || ts > monthEnd) return false;
      if (q) {
        var hay = (r.meetingId + ' ' + r.adhikariName + ' ' + r.adhikariPost + ' ' +
                   r.purpose + ' ' + r.type + ' ' + r.district + ' ' + r.status).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    // Sort newest first
    filtered.sort(function(a, b) { return mymGetDate(b) - mymGetDate(a); });

    var countEl = document.getElementById('rep-count');
    countEl.textContent = filtered.length
      ? filtered.length + ' meeting' + (filtered.length > 1 ? 's' : '') + ' in ' + _MONTHS[_mymMonth] + ' ' + _mymYear
      : '';

    // The month as a line down the page, newest first.
    document.getElementById('reports-content').innerHTML = !filtered.length
      ? emptyBox('cal', 'No meetings in ' + _MONTHS[_mymMonth] + ' ' + _mymYear)
      : filtered.map(function(r) {
          var st = r.status || 'Conducted', held = st === 'Conducted';
          var links = fileLinks(r, held) + (held ? govtMomHtml(r) : '');
          var said = held ? r.keyPoints : (r.reason ? (st === 'Cancelled' ? 'Reason: ' : '') + r.reason : '');
          return '<div class="mline-item">' + dateTile(held ? (r.conductDate || r.date) : r.date, held ? 'done' : (st === 'Postponed' ? 'wait' : 'off')) +
            '<div class="mline-box"><div class="mline-top"><div><div class="who">' + esc(r.adhikariName) + '</div><div class="post">' + esc(r.adhikariPost) + '</div></div>' + statusTag(st) + '</div>' +
              '<div class="tags">' + tag(r.district) + tag(r.purpose) + tag(r.type) + '</div>' + (held ? tagBadge(r) : '') +
              (said ? '<div class="kp' + (held ? '' : ' why') + '">' + esc(said) + '</div>' : '') +
              (links ? '<div class="links">' + links + '</div>' : '') +
              '<div class="foot">' + (held && r.colleagueName ? '<div>With: ' + esc(r.colleagueName) + (r.colleaguePost ? ' (' + esc(r.colleaguePost) + ')' : '') + '</div>' : '') +
                '<div>Meeting ID: ' + esc(r.meetingId) + '</div></div></div></div>';
        }).join('');
  }

  function mymCSV() {
    var now = new Date();
    var monthStart = new Date(_mymYear, _mymMonth, 1).getTime();
    var monthEnd   = new Date(_mymYear, _mymMonth + 1, 0, 23, 59, 59).getTime();
    var data = _mymAll.filter(function(r) {
      var ts = mymGetDate(r); return ts >= monthStart && ts <= monthEnd;
    });
    if (!data.length) { showToast('No meetings to download for this month.'); return; }

    var headers = ['#','Meeting ID','Status','Date','Stakeholder','Stakeholder Post','Purpose','Type','Key Points','MoM','Photos','Colleague','Reason'];
    var rows = [headers];
    data.forEach(function(r, i) {
      rows.push([
        i+1, r.meetingId, r.status,
        r.status === 'Conducted' ? (r.conductDate||r.date) : r.date,
        r.adhikariName, r.adhikariPost, r.purpose, r.type,
        r.keyPoints||'', r.momLink||'', r.photoLink||'',
        r.colleagueName||'', r.reason||''
      ]);
    });
    var csv = rows.map(function(row) {
      return row.map(function(c) {
        var s = (c||'').toString().replace(/"/g,'""');
        return (s.indexOf(',')!==-1||s.indexOf('"')!==-1||s.indexOf('\n')!==-1) ? '"'+s+'"' : s;
      }).join(',');
    }).join('\r\n');
    var blob = new Blob(['﻿'+csv], {type:'text/csv;charset=utf-8;'});
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    var fname = 'MyMeetings_' + _MONTHS[_mymMonth] + '_' + _mymYear + '.csv';
    a.href=url; a.download=fname;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
    showToast('Downloaded ' + data.length + ' meetings as ' + fname);
  }

