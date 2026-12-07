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
      document.getElementById('reports-content').innerHTML =
        '<div class="empty-state"><div class="empty-icon">⏳</div><p>Loading...</p></div>';
      document.getElementById('rep-count').textContent = '';
    }
    gasFetch('getAllMyMeetings', { email: SESSION.email }, function(list) {
      _mymCache = { data: list || [], ts: Date.now() };
      _mymAll = _mymCache.data;
      storeList('mym', _mymAll);
      mymRender();
    }, function() {
      if (_myStored && _myStored.length) return;   // already showing something usable
      document.getElementById('reports-content').innerHTML =
        '<div class="empty-state"><p style="color:#DC2626;">Failed to load. Please try again.</p></div>';
    });
  }

  // ── Govt MoM (official, PDF) - conductor uploads to their own conducted meeting ──
  function tagBadge(r) {
    if (!r.priority && !r.flag) return '';
    function chip(txt, color, bg){ return '<span style="font-size:10px;font-weight:700;padding:2px 8px;border-radius:20px;color:'+color+';background:'+bg+';margin-right:5px;">'+esc(txt)+'</span>'; }
    var h = '<div style="margin:2px 0 4px;">';
    if (r.priority === 'High')   h += chip('High', '#B91C1C', '#FEE2E2');
    else if (r.priority === 'Medium') h += chip('Medium', '#92400E', '#FEF3C7');
    else if (r.priority) h += chip(r.priority, '#166534', '#D1FAE5');
    if (r.flag === 'Blocked') h += chip('Blocked', '#B91C1C', '#FEE2E2');
    else if (r.flag === 'Follow-up needed') h += chip('Follow-up needed', '#92400E', '#FEF3C7');
    else if (r.flag) h += chip(r.flag, '#166534', '#D1FAE5');
    if (r.escalate === 'Yes') h += chip('Escalated' + (r.category && r.category !== 'None' ? ': ' + r.category : ''), '#7C2D12', '#FFEDD5');
    h += '</div>';
    if (r.nextAction) h += '<div style="font-size:11px;color:#4338CA;margin-bottom:3px;"><b>Next:</b> ' + esc(r.nextAction) + '</div>';
    return h;
  }
  function govtMomHtml(r) {
    var gm = (r.govtMom || '').split(/\s*,\s*/).filter(function(u){ return u; });
    var links = gm.map(function(u, gi){
      return '<a href="' + esc(u) + '" target="_blank" class="rep-link" style="background:#4338CA;color:#fff;margin-right:4px;">📄 Govt MoM' + (gm.length > 1 ? (' ' + (gi + 1)) : '') + '</a>';
    }).join('');
    var badge = gm.length ? '' :
      '<span style="font-size:10px;color:#92400E;background:#FEF3C7;padding:2px 7px;border-radius:20px;font-weight:700;margin-right:4px;">Govt MoM pending</span>';
    return '<div style="margin-top:5px;">' + badge + links +
      '<button onclick="govtMomPick(\'' + esc(r.meetingId) + '\')" style="font-size:11px;font-weight:700;color:#4338CA;background:#EEF2FF;border:1px solid #C7D2FE;border-radius:7px;padding:3px 9px;cursor:pointer;">⬆ Upload Govt MoM (PDF)</button>' +
      '</div>';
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
              showToast('✅ Govt MoM upload ho gaya (' + res.added + ' file)');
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
    document.getElementById('mym-next-btn').style.opacity = isCurrentMonth ? '0.4' : '1';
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

    if (!filtered.length) {
      document.getElementById('reports-content').innerHTML =
        '<div class="empty-state"><div class="empty-icon">📋</div>' +
        '<p>No meetings in ' + _MONTHS[_mymMonth] + ' ' + _mymYear + '</p></div>';
      return;
    }

    var STATUS_STYLE = {
      'Conducted': 'background:#D1FAE5;color:#065F46;',
      'Postponed': 'background:#FEF3C7;color:#92400E;',
      'Cancelled': 'background:#FEE2E2;color:#991B1B;'
    };
    var STATUS_ICON = { 'Conducted': '✅', 'Postponed': '🔄', 'Cancelled': '❌' };

    var html =
      '<div style="overflow-x:auto;">' +
      '<table style="width:100%;border-collapse:collapse;font-size:12px;">' +
      '<thead>' +
        '<tr style="background:#F3F4F6;border-bottom:2px solid #E5E7EB;">' +
          '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;white-space:nowrap;">#</th>' +
          '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;white-space:nowrap;">Date</th>' +
          '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Status</th>' +
          '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Stakeholder</th>' +
          '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Purpose</th>' +
          '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Details / Notes</th>' +
          '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;white-space:nowrap;">Meeting ID</th>' +
        '</tr>' +
      '</thead>' +
      '<tbody>';

    filtered.forEach(function(r, i) {
      var st    = r.status || 'Conducted';
      var stCss = STATUS_STYLE[st] || 'background:#F3F4F6;color:#374151;';
      var stIco = STATUS_ICON[st]  || '';
      var dateLabel = st === 'Conducted' ? (r.conductDate || r.date) : r.date;

      var details = '';
      if (st === 'Conducted') {
        details += tagBadge(r);
        if (r.keyPoints) details += '<div style="color:#374151;">' + esc(r.keyPoints) + '</div>';
        var links = '';
        if (r.momLink)   links += '<a href="' + esc(r.momLink)   + '" target="_blank" class="rep-link rep-link-mom" style="margin-right:4px;">MoM</a>';
        if (r.photoLink) links += '<a href="' + esc(r.photoLink) + '" target="_blank" class="rep-link rep-link-photo">Photos</a>';
        if (links) details += '<div style="margin-top:3px;">' + links + '</div>';
        details += govtMomHtml(r);
        if (r.colleagueName) details += '<div style="color:#9CA3AF;font-size:11px;margin-top:2px;">With: ' + esc(r.colleagueName) + (r.colleaguePost ? ' (' + esc(r.colleaguePost) + ')' : '') + '</div>';
      } else if (st === 'Postponed') {
        if (r.reason) details = '<span style="color:#92400E;">' + esc(r.reason) + '</span>';
      } else if (st === 'Cancelled') {
        if (r.reason) details = '<span style="color:#991B1B;">Reason: ' + esc(r.reason) + '</span>';
      }

      if (r.docUrl) details += '<div style="margin-top:3px;"><a href="' + esc(r.docUrl) + '" target="_blank" class="rep-link" style="background:#0F766E;color:#fff;">📎 Documents</a></div>';
      var rowBg = i % 2 === 0 ? '#ffffff' : '#F9FAFB';
      html +=
        '<tr style="background:' + rowBg + ';border-bottom:1px solid #F3F4F6;vertical-align:top;">' +
          '<td style="padding:8px 6px;color:#9CA3AF;">' + (i + 1) + '</td>' +
          '<td style="padding:8px 6px;white-space:nowrap;color:#374151;">' + esc(dateLabel) + '</td>' +
          '<td style="padding:8px 6px;white-space:nowrap;">' +
            '<span style="' + stCss + 'font-size:10px;font-weight:700;padding:2px 8px;border-radius:20px;">' + stIco + ' ' + st + '</span>' +
          '</td>' +
          '<td style="padding:8px 6px;">' +
            '<div style="font-weight:600;color:#111827;">' + esc(r.adhikariName) + '</div>' +
            '<div style="color:#6B7280;font-size:11px;">' + esc(r.adhikariPost) + '</div>' +
          '</td>' +
          '<td style="padding:8px 6px;">' +
            '<div style="color:#374151;">' + esc(r.purpose) + '</div>' +
            (r.type ? '<div style="color:#6B7280;font-size:11px;">' + esc(r.type) + '</div>' : '') +
          '</td>' +
          '<td style="padding:8px 6px;max-width:200px;">' + details + '</td>' +
          '<td style="padding:8px 6px;color:#9CA3AF;font-size:10px;white-space:nowrap;">' + esc(r.meetingId) + '</td>' +
        '</tr>';
    });

    html += '</tbody></table></div>';
    document.getElementById('reports-content').innerHTML = html;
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

