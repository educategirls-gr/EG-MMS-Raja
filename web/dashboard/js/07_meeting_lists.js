  // ── One table for all these lists ─────────────────────────────
  // District, Block, State and Zone Meetings show the same columns, State and Zone
  // the district as well. On a phone style.css makes a card of each row.
  //   o.district  the district column
  //   o.blocks    the blocks, under the employee
  //   o.feedback  "Send feedback" on a meeting that was held
  function meetingTable(rows, o) {
    function two(big, small) { return '<div class="n">' + esc(big) + '</div>' + (small ? '<div class="s">' + esc(small) + '</div>' : ''); }
    return '<div class="mtable-wrap"><table class="mtable"><thead><tr><th>#</th><th>Date</th><th>Status</th>' + (o.district ? '<th>District</th>' : '') +
      '<th>Employee</th><th>Stakeholder</th><th>Purpose</th><th>Details</th><th>ID</th></tr></thead><tbody>' +
      rows.map(function(r, i) {
        var st = r.status || 'Planned', held = st === 'Conducted', blocks = o.blocks ? dmBlocksOf(r).join(', ') : '';
        var said = held ? r.keyPoints : r.reason;
        var links = fileLinks(r, held) + (held && o.feedback ? '<button type="button" class="key sm i-mail btn-feedback" data-mid="' + esc(r.meetingId) +
          '" data-who="' + esc(r.employeeName) + '" data-with="' + esc(r.adhikariName) + '">Send feedback</button>' : '');
        return '<tr><td class="c-n">' + (i + 1) + '</td>' +
          '<td class="c-date">' + esc(held && r.conductDate ? r.conductDate : r.date) + '</td>' +
          '<td class="c-st">' + statusTag(st) + '</td>' + (o.district ? '<td class="c-dist">' + esc(r.district) + '</td>' : '') +
          '<td class="c-emp">' + two(r.employeeName, blocks) + (r.designation ? '<div class="s">' + esc(r.designation) + '</div>' : '') + '</td>' +
          '<td class="c-who">' + two(r.adhikariName, r.adhikariPost) + '</td>' +
          '<td class="c-why"><div>' + esc(r.purpose) + '</div>' + (r.type ? '<div class="s">' + esc(r.type) + '</div>' : '') + '</td>' +
          '<td class="c-det">' + (said ? '<div class="kp' + (held ? '' : ' why') + '">' + esc(said) + '</div>' : '') + (links ? '<div class="links">' + links + '</div>' : '') +
            (held && r.colleagueName ? '<div class="foot">Sathi: ' + esc(r.colleagueName) + (r.colleaguePost ? ' (' + esc(r.colleaguePost) + ')' : '') + '</div>' : '') + '</td>' +
          '<td class="c-id">' + esc(r.meetingId) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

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
    if (_dmt) _dmt.textContent = _dmMode === 'block' ? (SESSION.block || '') : ACTIVE_DISTRICT;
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
      document.getElementById('dm-content').innerHTML = waitBox();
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
      document.getElementById('dm-content').innerHTML = failBox('Failed to load. Please try again.');
    });
  }

  function dmUpdateLabel() {
    var now = new Date();
    document.getElementById('dm-month-label').textContent = _MONTHS[_dmMonth] + ' ' + _dmYear;
    // Up to a year ahead, so meetings planned for later can be looked at (12 Oct 2026).
    var isCurrent = (_dmYear * 12 + _dmMonth) >= (now.getFullYear() * 12 + now.getMonth() + 12);
    document.getElementById('dm-next-btn').disabled = isCurrent;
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

    // A district lead can send the officer feedback (12 Oct 2026); block staff only read.
    document.getElementById('dm-content').innerHTML = filtered.length
      ? meetingTable(filtered, { blocks: true, feedback: _dmMode === 'district' && SESSION.role !== 'Field' })
      : emptyBox('cal', 'No meetings in ' + _MONTHS[_dmMonth] + ' ' + _dmYear);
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
      document.getElementById('sm-content').innerHTML = waitBox();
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
      document.getElementById('sm-content').innerHTML = failBox('Failed to load. Please try again.');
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

    document.getElementById('sm-content').innerHTML = filtered.length
      ? meetingTable(filtered, { district: true, feedback: true })
      : emptyBox('cal', 'No meetings in ' + _MONTHS[_smMonth] + ' ' + _smYear);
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
      document.getElementById('zm-content').innerHTML = waitBox();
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
      document.getElementById('zm-content').innerHTML = failBox('Failed to load. Please try again.');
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

    document.getElementById('zm-content').innerHTML = filtered.length
      ? meetingTable(filtered, { district: true, feedback: true })
      : emptyBox('cal', 'No meetings in ' + (dst.length ? dsLabel('zm-district') : 'this zone') + ' for ' + _MONTHS[_zmMonth] + ' ' + _zmYear);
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

