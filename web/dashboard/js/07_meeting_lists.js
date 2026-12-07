  // ── District Meetings ─────────────────────────────────────────
  var _dmAll   = [];
  var _dmMonth = new Date().getMonth();
  var _dmYear  = new Date().getFullYear();

  // 'district' for a district lead, 'block' for block staff: the same screen,
  // filled by getDistrictAllMeetings or getBlockAllMeetings.
  var _dmMode = 'district';
  function loadDistrictMeetings(force) {
    _dmMonth = new Date().getMonth();
    _dmYear  = new Date().getFullYear();
    dmUpdateLabel();
    var _dmt = document.getElementById('dm-title');
    if (_dmt) _dmt.textContent = _dmMode === 'block'
      ? '🏘️ Block Meetings - ' + (SESSION.block || '')
      : '🏢 District Meetings - ' + ACTIVE_DISTRICT;
    var now = Date.now();
    if (!force && _distCache.data && (now - _distCache.ts) < _CACHE_TTL) {
      _dmAll = _distCache.data;
      dmRender();
      return;
    }
    var _dmKey = _dmMode === 'block' ? 'block_' + (SESSION.email || '').toLowerCase() : 'dist_' + (ACTIVE_DISTRICT || '').toLowerCase();
    var _dmStored = force ? null : storedList(_dmKey);
    if (_dmStored && _dmStored.length) {
      _dmAll = _dmStored;
      dmRender();
    } else {
      document.getElementById('dm-content').innerHTML =
        '<div class="empty-state"><div class="empty-icon">⏳</div><p>Loading...</p></div>';
      document.getElementById('dm-count').textContent = '';
    }
    gasFetch(_dmMode === 'block' ? 'getBlockAllMeetings' : 'getDistrictAllMeetings', { district: ACTIVE_DISTRICT }, function(list) {
      if (!Array.isArray(list)) list = [];
      _distCache = { data: list, ts: Date.now() };
      _dmAll = _distCache.data;
      storeList(_dmKey, _dmAll);
      dmRender();
    }, function() {
      if (_dmStored && _dmStored.length) return;
      document.getElementById('dm-content').innerHTML =
        '<div class="empty-state"><p style="color:#DC2626;">Failed to load. Please try again.</p></div>';
    });
  }

  function dmUpdateLabel() {
    var now = new Date();
    document.getElementById('dm-month-label').textContent = _MONTHS[_dmMonth] + ' ' + _dmYear;
    // Up to a year ahead, so meetings planned for later can be looked at (12 Oct 2026).
    var isCurrent = (_dmYear * 12 + _dmMonth) >= (now.getFullYear() * 12 + now.getMonth() + 12);
    document.getElementById('dm-next-btn').disabled = isCurrent;
    document.getElementById('dm-next-btn').style.opacity = isCurrent ? '0.4' : '1';
  }
  function dmPrevMonth() { _dmMonth--; if (_dmMonth < 0) { _dmMonth = 11; _dmYear--; } dmUpdateLabel(); dmRender(); }
  function dmNextMonth() {
    var now = new Date();
    if ((_dmYear * 12 + _dmMonth) >= (now.getFullYear() * 12 + now.getMonth() + 12)) return;
    _dmMonth++; if (_dmMonth > 11) { _dmMonth = 0; _dmYear++; }
    dmUpdateLabel(); dmRender();
  }

  function dmGetDate(r) {
    var d = (r.status === 'Conducted' && r.conductDate) ? r.conductDate : r.date;
    return toTs(d);
  }

  // A meeting is in a block when the official sits there or its officer works there.
  function dmBlocksOf(r) {
    var out = [];
    [r.block].concat((r.officerBlock || '').split(',')).forEach(function(b) {
      b = (b || '').trim().toUpperCase().replace(/\s+/g, ' ');
      if (b && out.indexOf(b) < 0) out.push(b);
    });
    return out;
  }
  function dmFillBlocks() {
    var sel = document.getElementById('dm-block');
    if (!sel) return;
    var seen = {};
    _dmAll.forEach(function(r) { dmBlocksOf(r).forEach(function(b) { seen[b] = 1; }); });
    var list = Object.keys(seen).sort(), keep = sel.value, sig = list.join('|');
    if (sel.getAttribute('data-sig') === sig) return;
    sel.innerHTML = '<option value="">All Blocks</option>';
    list.forEach(function(b) { var o = document.createElement('option'); o.value = b; o.textContent = b; sel.appendChild(o); });
    if (list.indexOf(keep) >= 0) sel.value = keep;
    sel.setAttribute('data-sig', sig);
  }
  function dmRender() {
    dmFillBlocks();
    var q  = (document.getElementById('dm-search').value || '').trim().toLowerCase();
    var st = document.getElementById('dm-status').value;
    var blk = (document.getElementById('dm-block') || {}).value || '';
    var monthStart = new Date(_dmYear, _dmMonth, 1).getTime();
    var monthEnd   = new Date(_dmYear, _dmMonth + 1, 0, 23, 59, 59).getTime();

    var filtered = _dmAll.filter(function(r) {
      var ts = dmGetDate(r);
      if (ts < monthStart || ts > monthEnd) return false;
      if (st && r.status !== st) return false;
      if (blk && dmBlocksOf(r).indexOf(blk) < 0) return false;
      if (q) {
        var hay = [r.meetingId, r.employeeName, r.designation,
                   r.adhikariName, r.adhikariPost, r.purpose,
                   r.status, r.colleagueName].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    filtered.sort(function(a, b) { return dmGetDate(b) - dmGetDate(a); });

    var countEl = document.getElementById('dm-count');
    countEl.textContent = filtered.length
      ? filtered.length + ' meeting' + (filtered.length > 1 ? 's' : '') + ' in ' + _MONTHS[_dmMonth] + ' ' + _dmYear
      : '';

    if (!filtered.length) {
      document.getElementById('dm-content').innerHTML =
        '<div class="empty-state"><div class="empty-icon">🏢</div>' +
        '<p>No meetings in ' + _MONTHS[_dmMonth] + ' ' + _dmYear + '</p></div>';
      return;
    }

    var STATUS_STYLE = {
      'Planned':   'background:#EFF6FF;color:#1D4ED8;',
      'Follow-up': 'background:#F3E8FF;color:#7C3AED;',
      'Conducted': 'background:#D1FAE5;color:#065F46;',
      'Postponed': 'background:#FEF3C7;color:#92400E;',
      'Cancelled': 'background:#FEE2E2;color:#991B1B;'
    };
    var STATUS_ICON = { 'Planned':'📅', 'Follow-up':'🔁', 'Conducted':'✅', 'Postponed':'🔄', 'Cancelled':'❌' };

    var html =
      '<div style="overflow-x:auto;">' +
      '<table style="width:100%;border-collapse:collapse;font-size:12px;">' +
      '<thead><tr style="background:#F3F4F6;border-bottom:2px solid #E5E7EB;">' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">#</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;white-space:nowrap;">Date</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Status</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Employee</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Stakeholder</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Purpose</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Details</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;white-space:nowrap;">ID</th>' +
      '</tr></thead><tbody>';

    filtered.forEach(function(r, i) {
      var st2   = r.status || 'Planned';
      var stCss = STATUS_STYLE[st2] || 'background:#F3F4F6;color:#374151;';
      var stIco = STATUS_ICON[st2]  || '';
      var dateLabel = (st2 === 'Conducted' && r.conductDate) ? r.conductDate : r.date;

      var details = '';
      if (st2 === 'Conducted') {
        if (r.keyPoints) details += '<div style="color:#374151;">' + esc(r.keyPoints) + '</div>';
        var links = '';
        if (r.momLink)   links += '<a href="' + esc(r.momLink)   + '" target="_blank" class="rep-link rep-link-mom" style="margin-right:4px;">MoM</a>';
        if (r.photoLink) links += '<a href="' + esc(r.photoLink) + '" target="_blank" class="rep-link rep-link-photo">Photos</a>';
        if (links) details += '<div style="margin-top:3px;">' + links + '</div>';
        if (r.colleagueName) details += '<div style="color:#9CA3AF;font-size:11px;margin-top:2px;">Sathi: ' + esc(r.colleagueName) + (r.colleaguePost ? ' (' + esc(r.colleaguePost) + ')' : '') + '</div>';
        // A district lead can send the officer feedback (12 Oct 2026); block staff only read.
        if (_dmMode === 'district' && SESSION.role !== 'Field') {
          details += '<div style="margin-top:5px;"><button class="btn-feedback" data-mid="' + esc(r.meetingId) +
                     '" data-who="' + esc(r.employeeName) + '" data-with="' + esc(r.adhikariName) +
                     '">✉ Send feedback</button></div>';
        }
      } else if (r.reason) {
        details = '<span style="color:#92400E;font-size:11px;">' + esc(r.reason) + '</span>';
      }

      if (r.docUrl) details += '<div style="margin-top:3px;"><a href="' + esc(r.docUrl) + '" target="_blank" class="rep-link" style="background:#0F766E;color:#fff;">📎 Documents</a></div>';
      var rowBg = i % 2 === 0 ? '#ffffff' : '#F9FAFB';
      var _bl = dmBlocksOf(r);
      html +=
        '<tr style="background:' + rowBg + ';border-bottom:1px solid #F3F4F6;vertical-align:top;">' +
          '<td style="padding:8px 6px;color:#9CA3AF;">' + (i+1) + '</td>' +
          '<td style="padding:8px 6px;white-space:nowrap;color:#374151;">' + esc(dateLabel) + '</td>' +
          '<td style="padding:8px 6px;white-space:nowrap;">' +
            '<span style="' + stCss + 'font-size:10px;font-weight:700;padding:2px 8px;border-radius:20px;">' + stIco + ' ' + st2 + '</span>' +
          '</td>' +
          '<td style="padding:8px 6px;">' +
            '<div style="font-weight:600;color:#111827;">' + esc(r.employeeName) + '</div>' +
            (_bl.length ? '<div style="color:#9CA3AF;font-size:10.5px;">' + esc(_bl.join(', ')) + '</div>' : '') +
            '<div style="color:#6B7280;font-size:11px;">' + esc(r.designation) + '</div>' +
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
    document.getElementById('dm-content').innerHTML = html;
    bindFeedbackButtons('dm-content');
  }

  function dmCSV() {
    var monthStart = new Date(_dmYear, _dmMonth, 1).getTime();
    var monthEnd   = new Date(_dmYear, _dmMonth + 1, 0, 23, 59, 59).getTime();
    var data = _dmAll.filter(function(r) {
      var ts = dmGetDate(r); return ts >= monthStart && ts <= monthEnd;
    });
    if (!data.length) { showToast('No meetings to download for this month.'); return; }
    var headers = ['#','Meeting ID','Status','Date','Employee','Designation','Stakeholder','Post','Purpose','Type','Sathi','Key Points','MoM','Photos','Reason'];
    var rows = [headers];
    data.forEach(function(r, i) {
      var dateLabel = (r.status === 'Conducted' && r.conductDate) ? r.conductDate : r.date;
      rows.push([i+1, r.meetingId, r.status, dateLabel,
        r.employeeName, r.designation, r.adhikariName, r.adhikariPost,
        r.purpose, r.type||'', r.colleagueName||'',
        r.keyPoints||'', r.momLink||'', r.photoLink||'', r.reason||'']);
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
    var fname = 'DistrictMeetings_' + _MONTHS[_dmMonth] + '_' + _dmYear + '.csv';
    a.href=url; a.download=fname;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
    showToast('Downloaded ' + data.length + ' meetings as ' + fname);
  }

  // ── State Meetings ────────────────────────────────────────────
  var _smAll   = [];
  var _smMonth = new Date().getMonth();
  var _smYear  = new Date().getFullYear();

  function loadStateMeetings(force) {
    _smMonth = new Date().getMonth();
    _smYear  = new Date().getFullYear();
    smUpdateLabel();
    var now = Date.now();
    if (!force && _stateCache.data && (now - _stateCache.ts) < _CACHE_TTL) {
      _smAll = _stateCache.data;
      smBuildDistrictFilter();
      smRender();
      return;
    }
    var _smStored = force ? null : storedList('state');
    if (_smStored && _smStored.length) {
      _smAll = _smStored;
      smBuildDistrictFilter();
      smRender();
    } else {
      document.getElementById('sm-content').innerHTML =
        '<div class="empty-state"><div class="empty-icon">⏳</div><p>Loading...</p></div>';
      document.getElementById('sm-count').textContent = '';
    }
    gasFetch('getStateAllMeetings', {}, function(list) {
      _stateCache = { data: list || [], ts: Date.now() };
      _smAll = _stateCache.data;
      storeList('state', _smAll);
      smBuildDistrictFilter();
      smRender();
    }, function() {
      if (_smStored && _smStored.length) return;
      document.getElementById('sm-content').innerHTML =
        '<div class="empty-state"><p style="color:#DC2626;">Failed to load. Please try again.</p></div>';
    });
  }

  function smBuildDistrictFilter() {
    var districts = {};
    _smAll.forEach(function(r) { if (r.district) districts[r.district] = 1; });
    dsRender('sm-district', Object.keys(districts).sort(), smRender);
  }

  function smUpdateLabel() {
    var now = new Date();
    document.getElementById('sm-month-label').textContent = _MONTHS[_smMonth] + ' ' + _smYear;
    var isCurrent = (_smYear * 12 + _smMonth) >= (now.getFullYear() * 12 + now.getMonth() + 12);   // a year ahead
    document.getElementById('sm-next-btn').disabled = isCurrent;
    document.getElementById('sm-next-btn').style.opacity = isCurrent ? '0.4' : '1';
  }
  function smPrevMonth() { _smMonth--; if (_smMonth < 0) { _smMonth = 11; _smYear--; } smUpdateLabel(); smRender(); }
  function smNextMonth() {
    var now = new Date();
    if ((_smYear * 12 + _smMonth) >= (now.getFullYear() * 12 + now.getMonth() + 12)) return;
    _smMonth++; if (_smMonth > 11) { _smMonth = 0; _smYear++; }
    smUpdateLabel(); smRender();
  }

  function smGetDate(r) {
    return toTs((r.status === 'Conducted' && r.conductDate) ? r.conductDate : r.date);
  }

  function smRender() {
    var q   = (document.getElementById('sm-search').value || '').trim().toLowerCase();
    var dst = dsGet('sm-district');
    var st  = document.getElementById('sm-status').value;
    var monthStart = new Date(_smYear, _smMonth, 1).getTime();
    var monthEnd   = new Date(_smYear, _smMonth + 1, 0, 23, 59, 59).getTime();

    var filtered = _smAll.filter(function(r) {
      // Every status (12 Oct 2026, Alok: State sees planned, conducted, all of it).
      var ts = smGetDate(r);
      if (ts < monthStart || ts > monthEnd) return false;
      if (distMiss(dst, r.district)) return false;
      if (st  && r.status !== st) return false;
      if (q) {
        var hay = [r.meetingId, r.district, r.employeeName, r.designation,
                   r.adhikariName, r.adhikariPost, r.purpose, r.status, r.colleagueName].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    filtered.sort(function(a, b) { return smGetDate(b) - smGetDate(a); });

    var countEl = document.getElementById('sm-count');
    countEl.textContent = filtered.length
      ? filtered.length + ' meeting' + (filtered.length > 1 ? 's' : '') + ' in ' + _MONTHS[_smMonth] + ' ' + _smYear
      : '';

    if (!filtered.length) {
      document.getElementById('sm-content').innerHTML =
        '<div class="empty-state"><div class="empty-icon">🗺️</div>' +
        '<p>No meetings in ' + _MONTHS[_smMonth] + ' ' + _smYear + '</p></div>';
      return;
    }

    var STATUS_STYLE = {
      'Planned':'background:#EFF6FF;color:#1D4ED8;', 'Follow-up':'background:#F3E8FF;color:#7C3AED;',
      'Conducted':'background:#D1FAE5;color:#065F46;', 'Postponed':'background:#FEF3C7;color:#92400E;',
      'Cancelled':'background:#FEE2E2;color:#991B1B;'
    };
    var STATUS_ICON = { 'Planned':'📅','Follow-up':'🔁','Conducted':'✅','Postponed':'🔄','Cancelled':'❌' };

    var html =
      '<div style="overflow-x:auto;">' +
      '<table style="width:100%;border-collapse:collapse;font-size:12px;">' +
      '<thead><tr style="background:#F3F4F6;border-bottom:2px solid #E5E7EB;">' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">#</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;white-space:nowrap;">Date</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Status</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">District</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Employee</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Stakeholder</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Purpose</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Details</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;white-space:nowrap;">ID</th>' +
      '</tr></thead><tbody>';

    filtered.forEach(function(r, i) {
      var st2   = r.status || 'Planned';
      var stCss = STATUS_STYLE[st2] || 'background:#F3F4F6;color:#374151;';
      var stIco = STATUS_ICON[st2]  || '';
      var dateLabel = (st2 === 'Conducted' && r.conductDate) ? r.conductDate : r.date;

      var details = '';
      if (st2 === 'Conducted') {
        if (r.keyPoints) details += '<div style="color:#374151;">' + esc(r.keyPoints) + '</div>';
        var links = '';
        if (r.momLink)   links += '<a href="' + esc(r.momLink)   + '" target="_blank" class="rep-link rep-link-mom" style="margin-right:4px;">MoM</a>';
        if (r.photoLink) links += '<a href="' + esc(r.photoLink) + '" target="_blank" class="rep-link rep-link-photo">Photos</a>';
        if (links) details += '<div style="margin-top:3px;">' + links + '</div>';
        if (r.colleagueName) details += '<div style="color:#9CA3AF;font-size:11px;margin-top:2px;">Sathi: ' + esc(r.colleagueName) + (r.colleaguePost ? ' (' + esc(r.colleaguePost) + ')' : '') + '</div>';
        details += '<div style="margin-top:5px;"><button class="btn-feedback" data-mid="' + esc(r.meetingId) +
                   '" data-who="' + esc(r.employeeName) + '" data-with="' + esc(r.adhikariName) +
                   '">✉ Send feedback</button></div>';
      } else if (r.reason) {
        details = '<span style="color:#92400E;font-size:11px;">' + esc(r.reason) + '</span>';
      }

      if (r.docUrl) details += '<div style="margin-top:3px;"><a href="' + esc(r.docUrl) + '" target="_blank" class="rep-link" style="background:#0F766E;color:#fff;">📎 Documents</a></div>';
      var rowBg = i % 2 === 0 ? '#ffffff' : '#F9FAFB';
      html +=
        '<tr style="background:' + rowBg + ';border-bottom:1px solid #F3F4F6;vertical-align:top;">' +
          '<td style="padding:8px 6px;color:#9CA3AF;">' + (i+1) + '</td>' +
          '<td style="padding:8px 6px;white-space:nowrap;color:#374151;">' + esc(dateLabel) + '</td>' +
          '<td style="padding:8px 6px;white-space:nowrap;">' +
            '<span style="' + stCss + 'font-size:10px;font-weight:700;padding:2px 8px;border-radius:20px;">' + stIco + ' ' + st2 + '</span>' +
          '</td>' +
          '<td style="padding:8px 6px;color:#374151;font-weight:600;">' + esc(r.district) + '</td>' +
          '<td style="padding:8px 6px;">' +
            '<div style="font-weight:600;color:#111827;">' + esc(r.employeeName) + '</div>' +
            '<div style="color:#6B7280;font-size:11px;">' + esc(r.designation) + '</div>' +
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
    document.getElementById('sm-content').innerHTML = html;
    bindFeedbackButtons('sm-content');
  }

  function smCSV() {
    var monthStart = new Date(_smYear, _smMonth, 1).getTime();
    var monthEnd   = new Date(_smYear, _smMonth + 1, 0, 23, 59, 59).getTime();
    var data = _smAll.filter(function(r) {
      var ts = smGetDate(r); return ts >= monthStart && ts <= monthEnd;
    });
    if (!data.length) { showToast('No meetings to download for this month.'); return; }
    var headers = ['#','Meeting ID','Status','Date','District','Employee','Designation','Stakeholder','Post','Purpose','Type','Sathi','Key Points','MoM','Photos','Reason'];
    var rows = [headers];
    data.forEach(function(r, i) {
      var dateLabel = (r.status === 'Conducted' && r.conductDate) ? r.conductDate : r.date;
      rows.push([i+1, r.meetingId, r.status, dateLabel, r.district,
        r.employeeName, r.designation, r.adhikariName, r.adhikariPost,
        r.purpose, r.type||'', r.colleagueName||'',
        r.keyPoints||'', r.momLink||'', r.photoLink||'', r.reason||'']);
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
    var fname = 'StateMeetings_' + _MONTHS[_smMonth] + '_' + _smYear + '.csv';
    a.href=url; a.download=fname;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
    showToast('Downloaded ' + data.length + ' meetings as ' + fname);
  }

  // ── Zone Meetings (Zone role) - mirrors State, scoped to zone ──
  var _zmAll   = [];
  var _zmMonth = new Date().getMonth();
  var _zmYear  = new Date().getFullYear();

  function loadZoneMeetings(force) {
    _zmMonth = new Date().getMonth();
    _zmYear  = new Date().getFullYear();
    zmUpdateLabel();
    var now = Date.now();
    if (!force && _zoneCache.data && (now - _zoneCache.ts) < _CACHE_TTL) {
      _zmAll = _zoneCache.data;
      zmBuildDistrictFilter();
      zmRender();
      return;
    }
    var _zmStored = force ? null : storedList('zone');
    if (_zmStored && _zmStored.length) {
      _zmAll = _zmStored;
      zmBuildDistrictFilter();
      zmRender();
    } else {
      document.getElementById('zm-content').innerHTML =
        '<div class="empty-state"><div class="empty-icon">⏳</div><p>Loading...</p></div>';
      document.getElementById('zm-count').textContent = '';
    }
    gasFetch('getZoneAllMeetings', {}, function(list) {
      _zoneCache = { data: (list && list.length !== undefined) ? list : [], ts: Date.now() };
      _zmAll = _zoneCache.data;
      storeList('zone', _zmAll);
      zmBuildDistrictFilter();
      zmRender();
    }, function() {
      if (_zmStored && _zmStored.length) return;
      document.getElementById('zm-content').innerHTML =
        '<div class="empty-state"><p style="color:#DC2626;">Failed to load. Please try again.</p></div>';
    });
  }

  function zmBuildDistrictFilter() {
    var districts = {};
    // Every district of the zone, including those with no meeting yet, plus
    // any extra district that turns up in the data.
    _myDistricts.forEach(function(d) { if (d) districts[d.toUpperCase()] = 1; });
    _zmAll.forEach(function(r) { if (r.district) districts[r.district.toUpperCase()] = 1; });
    dsRender('zm-district', Object.keys(districts).sort(), zmRender);
  }

  function zmUpdateLabel() {
    var now = new Date();
    document.getElementById('zm-month-label').textContent = _MONTHS[_zmMonth] + ' ' + _zmYear;
    var isCurrent = (_zmYear === now.getFullYear() && _zmMonth === now.getMonth());
    document.getElementById('zm-next-btn').disabled = isCurrent;
    document.getElementById('zm-next-btn').style.opacity = isCurrent ? '0.4' : '1';
  }
  function zmPrevMonth() { _zmMonth--; if (_zmMonth < 0) { _zmMonth = 11; _zmYear--; } zmUpdateLabel(); zmRender(); }
  function zmNextMonth() {
    var now = new Date();
    if (_zmYear === now.getFullYear() && _zmMonth === now.getMonth()) return;
    _zmMonth++; if (_zmMonth > 11) { _zmMonth = 0; _zmYear++; }
    zmUpdateLabel(); zmRender();
  }

  function zmGetDate(r) {
    return toTs((r.status === 'Conducted' && r.conductDate) ? r.conductDate : r.date);
  }

  function zmRender() {
    var q   = (document.getElementById('zm-search').value || '').trim().toLowerCase();
    var dst = dsGet('zm-district');
    var st  = document.getElementById('zm-status').value;
    var monthStart = new Date(_zmYear, _zmMonth, 1).getTime();
    var monthEnd   = new Date(_zmYear, _zmMonth + 1, 0, 23, 59, 59).getTime();

    var filtered = _zmAll.filter(function(r) {
      var ts = zmGetDate(r);
      if (ts < monthStart || ts > monthEnd) return false;
      if (distMiss(dst, r.district)) return false;
      if (st  && r.status !== st) return false;
      if (q) {
        var hay = [r.meetingId, r.district, r.employeeName, r.designation,
                   r.adhikariName, r.adhikariPost, r.purpose, r.status, r.colleagueName].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    filtered.sort(function(a, b) { return zmGetDate(b) - zmGetDate(a); });

    var countEl = document.getElementById('zm-count');
    countEl.textContent = filtered.length
      ? filtered.length + ' meeting' + (filtered.length > 1 ? 's' : '') + ' in ' + _MONTHS[_zmMonth] + ' ' + _zmYear
      : '';

    if (!filtered.length) {
      var _where = dst.length ? esc(dsLabel('zm-district')) : 'this zone';
      document.getElementById('zm-content').innerHTML =
        '<div class="empty-state"><div class="empty-icon">🧭</div>' +
        '<p>No meetings in ' + _where + ' for ' + _MONTHS[_zmMonth] + ' ' + _zmYear + '</p></div>';
      return;
    }

    var STATUS_STYLE = {
      'Planned':'background:#EFF6FF;color:#1D4ED8;', 'Follow-up':'background:#F3E8FF;color:#7C3AED;',
      'Conducted':'background:#D1FAE5;color:#065F46;', 'Postponed':'background:#FEF3C7;color:#92400E;',
      'Cancelled':'background:#FEE2E2;color:#991B1B;'
    };
    var STATUS_ICON = { 'Planned':'📅','Follow-up':'🔁','Conducted':'✅','Postponed':'🔄','Cancelled':'❌' };

    var html =
      '<div style="overflow-x:auto;">' +
      '<table style="width:100%;border-collapse:collapse;font-size:12px;">' +
      '<thead><tr style="background:#F3F4F6;border-bottom:2px solid #E5E7EB;">' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">#</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;white-space:nowrap;">Date</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Status</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">District</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Employee</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Stakeholder</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Purpose</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;">Details</th>' +
        '<th style="padding:8px 6px;text-align:left;color:#6B7280;font-weight:600;white-space:nowrap;">ID</th>' +
      '</tr></thead><tbody>';

    filtered.forEach(function(r, i) {
      var st2   = r.status || 'Planned';
      var stCss = STATUS_STYLE[st2] || 'background:#F3F4F6;color:#374151;';
      var stIco = STATUS_ICON[st2]  || '';
      var dateLabel = (st2 === 'Conducted' && r.conductDate) ? r.conductDate : r.date;

      var details = '';
      if (st2 === 'Conducted') {
        if (r.keyPoints) details += '<div style="color:#374151;">' + esc(r.keyPoints) + '</div>';
        var links = '';
        if (r.momLink)   links += '<a href="' + esc(r.momLink)   + '" target="_blank" class="rep-link rep-link-mom" style="margin-right:4px;">MoM</a>';
        if (r.photoLink) links += '<a href="' + esc(r.photoLink) + '" target="_blank" class="rep-link rep-link-photo">Photos</a>';
        if (links) details += '<div style="margin-top:3px;">' + links + '</div>';
        if (r.colleagueName) details += '<div style="color:#9CA3AF;font-size:11px;margin-top:2px;">Sathi: ' + esc(r.colleagueName) + (r.colleaguePost ? ' (' + esc(r.colleaguePost) + ')' : '') + '</div>';
        details += '<div style="margin-top:5px;"><button class="btn-feedback" data-mid="' + esc(r.meetingId) +
                   '" data-who="' + esc(r.employeeName) + '" data-with="' + esc(r.adhikariName) +
                   '">✉ Send feedback</button></div>';
      } else if (r.reason) {
        details = '<span style="color:#92400E;font-size:11px;">' + esc(r.reason) + '</span>';
      }

      if (r.docUrl) details += '<div style="margin-top:3px;"><a href="' + esc(r.docUrl) + '" target="_blank" class="rep-link" style="background:#0F766E;color:#fff;">📎 Documents</a></div>';
      var rowBg = i % 2 === 0 ? '#ffffff' : '#F9FAFB';
      html +=
        '<tr style="background:' + rowBg + ';border-bottom:1px solid #F3F4F6;vertical-align:top;">' +
          '<td style="padding:8px 6px;color:#9CA3AF;">' + (i+1) + '</td>' +
          '<td style="padding:8px 6px;white-space:nowrap;color:#374151;">' + esc(dateLabel) + '</td>' +
          '<td style="padding:8px 6px;white-space:nowrap;">' +
            '<span style="' + stCss + 'font-size:10px;font-weight:700;padding:2px 8px;border-radius:20px;">' + stIco + ' ' + st2 + '</span>' +
          '</td>' +
          '<td style="padding:8px 6px;color:#374151;font-weight:600;">' + esc(r.district) + '</td>' +
          '<td style="padding:8px 6px;">' +
            '<div style="font-weight:600;color:#111827;">' + esc(r.employeeName) + '</div>' +
            '<div style="color:#6B7280;font-size:11px;">' + esc(r.designation) + '</div>' +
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
    document.getElementById('zm-content').innerHTML = html;
    bindFeedbackButtons('zm-content');
  }

  function zmCSV() {
    var monthStart = new Date(_zmYear, _zmMonth, 1).getTime();
    var monthEnd   = new Date(_zmYear, _zmMonth + 1, 0, 23, 59, 59).getTime();
    var data = _zmAll.filter(function(r) {
      var ts = zmGetDate(r); return ts >= monthStart && ts <= monthEnd;
    });
    if (!data.length) { showToast('No meetings to download for this month.'); return; }
    var headers = ['#','Meeting ID','Status','Date','District','Employee','Designation','Stakeholder','Post','Purpose','Type','Sathi','Key Points','MoM','Photos','Reason'];
    var rows = [headers];
    data.forEach(function(r, i) {
      var dateLabel = (r.status === 'Conducted' && r.conductDate) ? r.conductDate : r.date;
      rows.push([i+1, r.meetingId, r.status, dateLabel, r.district,
        r.employeeName, r.designation, r.adhikariName, r.adhikariPost,
        r.purpose, r.type||'', r.colleagueName||'',
        r.keyPoints||'', r.momLink||'', r.photoLink||'', r.reason||'']);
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
    var fname = 'ZoneMeetings_' + _MONTHS[_zmMonth] + '_' + _zmYear + '.csv';
    a.href=url; a.download=fname;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
    showToast('Downloaded ' + data.length + ' meetings as ' + fname);
  }

