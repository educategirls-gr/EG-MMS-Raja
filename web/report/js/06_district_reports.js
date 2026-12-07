  // ── District Reports ──────────────────────────────────────────
  var _allMeetings = null;
  var _reportFiltered = [];   // currently filtered meetings (for download)

  // Org's core/home districts (staff posted here). Keep in sync with the
  // Employee_DB master - mirrors the district cache keys in Code.gs.
  var CORE_DISTRICTS = ['BAHRAICH','FATEHPUR','GONDA','HARDOI','PRAYAGRAJ','SHAHJAHANPUR','SITAPUR'];

  function loadReports() {
    // Fetch the employee master in parallel → full district list (incl. 0-meeting districts)
    ensureEmployees(function(){ populateReportDistricts(); });
    // The Overview may have read the meetings already: fill the lists too, not only the table.
    if (_allMeetings) { populateReportBlocks(); populateReportMonths(); renderAttentionAlert(); applyReportFilters(); return; }
    document.getElementById('rp-sel-loading').style.display = 'flex';
    snapFetch('data/report.json', withTok(GAS_URL + '?action=getReportData'),
      function(res){
        document.getElementById('rp-sel-loading').style.display = 'none';
        if (!checkAuth(res)) return;
        _allMeetings = (res && res.meetings) ? res.meetings : [];
        populateReportDistricts();
        populateReportBlocks();
        populateReportMonths();
        renderAttentionAlert();
        applyReportFilters();
      },
      function(e){ document.getElementById('rp-sel-loading').style.display='none'; alert('Network error: '+e.message); });
  }

  function curDist()  { return dsGet('rp-district-sel'); }
  function curBlock() { return document.getElementById('rp-block-sel').value; }
  function curMonth() { return document.getElementById('rp-month-sel').value; }
  function curDept()  { return document.getElementById('rp-dept-sel').value; }

  function fillSelect(sel, values, keepCur) {
    var cur = keepCur ? sel.value : '';
    while (sel.options.length > 1) sel.remove(1);
    values.forEach(function(v){
      var o = document.createElement('option'); o.value = v; o.textContent = v;
      if (v === cur) o.selected = true;
      sel.appendChild(o);
    });
  }

  function populateReportDistricts() {
    dsRender('rp-district-sel', allDistrictList(), onReportDistrictChange);
  }

  function populateReportBlocks() {
    var dist = curDist(), set = {};
    _allMeetings.forEach(function(m){
      if (distMiss(dist, m.district)) return;
      if (m.block) set[m.block] = true;
    });
    fillSelect(document.getElementById('rp-block-sel'), Object.keys(set).sort(), true);
  }

  function populateReportMonths() {
    var dist = curDist(), block = curBlock(), set = {};
    _allMeetings.forEach(function(m){
      if (distMiss(dist, m.district)) return;
      if (block && m.block !== block) return;
      var mk = monthKey(m.date); if (mk) set[mk] = true;
    });
    var months = Object.keys(set).sort(function(a,b){ return monthSortVal(a)-monthSortVal(b); });
    fillSelect(document.getElementById('rp-month-sel'), months, true);
    populateReportDepts();   // the department list follows the same district and block
  }

  function populateReportDepts() {
    var dist = curDist(), block = curBlock(), set = {};
    _allMeetings.forEach(function(m){
      if (distMiss(dist, m.district)) return;
      if (block && m.block !== block) return;
      var dp = String(m.department || '').trim(); if (dp) set[dp] = true;
    });
    var sel = document.getElementById('rp-dept-sel');
    fillSelect(sel, Object.keys(set).sort(), true);
    if (!set[sel.value]) sel.value = '';
  }
  var _rpDeptNames = [];
  function selectDept(i) {
    var sel = document.getElementById('rp-dept-sel');
    sel.value = _rpDeptNames[i] || '';
    applyReportFilters();
    scrollAreaTo(document.getElementById('rp-detail'));
  }

  function onReportDistrictChange() { document.getElementById('rp-block-sel').value=''; populateReportBlocks(); populateReportMonths(); applyReportFilters(); }
  function onReportBlockChange()    { populateReportMonths(); applyReportFilters(); }
  function selectBlock(b) {
    var sel = document.getElementById('rp-block-sel');
    sel.value = b;
    if (sel.value !== b) {  // option not present (shouldn't happen) → add it
      var o = document.createElement('option'); o.value = b; o.textContent = b; sel.appendChild(o); sel.value = b;
    }
    populateReportMonths();
    applyReportFilters();
    scrollAreaTo(document.getElementById('rp-detail'));
  }

  // Extract "Apr 2026" from "15 Apr 2026"
  function monthKey(dateStr) {
    if (!dateStr) return '';
    var p = dateStr.trim().split(' ');
    return p.length >= 3 ? p[1] + ' ' + p[2] : '';
  }

  // Sort months chronologically
  var _MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function monthSortVal(mk) {
    var p = mk.split(' '); // ["Apr","2026"]
    return parseInt(p[1] || 0) * 12 + _MONTHS.indexOf(p[0] || '');
  }
  // "15 Jun 2026" → sortable number (year*10000 + month*100 + day)
  function dateVal(dateStr) {
    if (!dateStr) return 0;
    var p = dateStr.trim().split(' ');
    if (p.length < 3) return 0;
    var day = parseInt(p[0]) || 0, mon = _MONTHS.indexOf(p[1]), yr = parseInt(p[2]) || 0;
    if (mon < 0) return 0;
    return yr * 10000 + (mon + 1) * 100 + day;
  }

  function applyReportFilters() {
    if (!_allMeetings) return;
    var dist = curDist(), block = curBlock(), month = curMonth(), dept = curDept();
    var filtered = _allMeetings.filter(function(m){
      if (distMiss(dist, m.district))    return false;
      if (block && m.block    !== block) return false;
      if (month && monthKey(m.date) !== month) return false;
      if (dept && String(m.department || '').trim() !== dept) return false;
      return true;
    });
    _reportFiltered = filtered;
    renderReport(filtered, dist, block, month);
  }

  // ── Auto "districts needing attention" (zero conducted) ───────
  function renderAttentionAlert() {
    var card = document.getElementById('rp-alert-card');
    if (!card || !_allMeetings) return;   // alert card removed - no-op
    var body = document.getElementById('rp-alert-body');

    // Tally per district from all meetings
    var stat = {};   // DIST(upper) → {name, total, conducted}
    _allMeetings.forEach(function(m){
      var raw = (m.district || '').toString().trim();
      if (!raw) return;
      var key = raw.toUpperCase();
      if (!stat[key]) stat[key] = { name: raw, total: 0, conducted: 0 };
      stat[key].total++;
      if ((m.status || '') === 'Conducted') stat[key].conducted++;
    });

    // Districts to check = core (home) districts ∪ any district that has meetings
    var keys = {};
    CORE_DISTRICTS.forEach(function(d){ keys[d.toUpperCase()] = true; });
    Object.keys(stat).forEach(function(k){ keys[k] = true; });

    var noneAtAll = [];   // 0 meetings at all
    var plannedOnly = []; // has meetings but 0 conducted
    Object.keys(keys).forEach(function(k){
      var s = stat[k];
      var isCore = CORE_DISTRICTS.indexOf(k) !== -1;
      var name = s ? s.name : (k.charAt(0) + k.slice(1).toLowerCase());
      if (!s || s.total === 0)      noneAtAll.push({ name: name, core: isCore });
      else if (s.conducted === 0)   plannedOnly.push({ name: name, core: isCore, total: s.total });
    });
    noneAtAll.sort(function(a,b){ return a.name.localeCompare(b.name); });
    plannedOnly.sort(function(a,b){ return a.name.localeCompare(b.name); });

    if (!noneAtAll.length && !plannedOnly.length) { card.style.display = 'none'; return; }

    function chip(txt, bg, col, bd) {
      return '<span style="display:inline-block;background:'+bg+';color:'+col+';border:1px solid '+bd+
             ';padding:5px 12px;border-radius:20px;font-size:12.5px;font-weight:700;margin:4px 6px 4px 0;white-space:nowrap;">'+txt+'</span>';
    }

    var coreTag = ' <span style="font-size:9px;font-weight:800;background:rgba(0,0,0,0.12);padding:1px 5px;border-radius:8px;vertical-align:middle;">CORE</span>';

    var html = '';
    if (noneAtAll.length) {
      html += '<div style="margin-bottom:'+(plannedOnly.length?'12px':'0')+';">' +
              '<div style="font-size:11.5px;font-weight:800;color:#991B1B;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px;">🔴 No meeting at all ('+noneAtAll.length+')</div>' +
              noneAtAll.map(function(x){ return chip('📍 '+x.name+(x.core?coreTag:''), '#FEE2E2', '#991B1B', '#FCA5A5'); }).join('') +
              '</div>';
    }
    if (plannedOnly.length) {
      html += '<div>' +
              '<div style="font-size:11.5px;font-weight:800;color:#92400E;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px;">🟠 Planned but none conducted ('+plannedOnly.length+')</div>' +
              plannedOnly.map(function(x){ return chip('📍 '+x.name+' ('+x.total+' planned)'+(x.core?coreTag:''), '#FEF3C7', '#92400E', '#FCD34D'); }).join('') +
              '</div>';
    }
    var totalConcern = noneAtAll.length + plannedOnly.length;
    html += '<div style="margin-top:12px;font-size:12px;color:#78716C;border-top:1px dashed #FDE68A;padding-top:9px;">' +
            'कुल <strong>'+totalConcern+'</strong> जिलों में अभी तक कोई meeting conduct नहीं हुई। ' +
            '<span style="color:#A8A29E;">“CORE” = home district jahan staff posted hai; baaki additional-charge.</span></div>';

    body.innerHTML = html;
    card.style.display = 'block';
  }

  // ── Download filtered report as CSV (Excel-friendly) ──────────
  function csvCell(v) {
    v = (v == null ? '' : String(v));
    if (/[",\r\n]/.test(v)) v = '"' + v.replace(/"/g, '""') + '"';
    return v;
  }

  function downloadReport() {
    var rows = _reportFiltered || [];
    if (!rows.length) { alert('No meetings to download for this selection.'); return; }

    // Sort conducted first (by date desc), then the rest
    rows = rows.slice().sort(function(a, b){
      return dateVal(b.conductDate || b.date) - dateVal(a.conductDate || a.date);
    });

    var headers = ['S.No','Meeting ID','District','Block','Planned Date','Conducted Date',
                   'Status','Employee','Designation','Met With','Stakeholder Post','Department',
                   'Purpose','Meeting Type','MoM Link','Photos Link'];
    var lines = [headers.map(csvCell).join(',')];
    rows.forEach(function(m, i){
      lines.push([
        i + 1, m.meetingId, m.district, m.block, m.date, m.conductDate,
        m.status, m.employeeName, m.post, m.stakeholderName, m.stakeholderPost, m.department,
        m.purpose, m.meetingType, m.momUrl, m.photoUrl
      ].map(csvCell).join(','));
    });

    var csv = '﻿' + lines.join('\r\n');   // BOM so Excel reads UTF-8

    // Filename from current selection
    var parts = ['District_Report'];
    var d = dsLabel('rp-district-sel'), b = curBlock(), mo = curMonth();
    if (dsGet('rp-district-sel').length) parts.push(d);
    if (b)  parts.push(b);
    parts.push(mo ? mo : 'AllMonths');
    if (curDept()) parts.push(curDept());
    var fname = parts.join('_').replace(/[^A-Za-z0-9_\-]+/g, '_') + '.csv';

    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url  = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = fname;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
  }

  function renderReport(meetings, dist, block, month) {
    document.getElementById('rp-placeholder').style.display = 'none';
    document.getElementById('rp-detail').style.display = 'block';
    document.getElementById('rp-download-btn').style.display = meetings.length ? 'inline-flex' : 'none';

    var oneDist = (dist && dist.length === 1) ? dist[0] : '';
    var distLbl = dsLabel('rp-district-sel');
    var parts = [ distLbl.toUpperCase() ];
    if (block) parts.push(block.toUpperCase());
    parts.push(month ? month : 'All Months');
    if (curDept()) parts.push(curDept());
    document.getElementById('rp-dist-label').textContent = parts.join('  ·  ');
    // What a number on this page opens: the meetings on screen, then the number's own part of them.
    _ddRefs.rp = [];
    var rpIn = ddFromList(meetings), rpNote = parts.join(' · ');
    function rpDef(title, test, levels) {
      return { title:title, test:function(m) { return rpIn(m) && test(m); }, levels:levels || ['district', 'block'],
               from:'District Reports', note:rpNote, noReport:true };
    }
    function rpAll() { return true; }

    var t = { total:meetings.length, conducted:0, planned:0, cancelled:0, postponed:0, followup:0 };
    meetings.forEach(function(m){
      var s = (m.status||'').toLowerCase();
      if (s==='conducted') t.conducted++;
      else if (s==='planned') t.planned++;
      else if (s==='follow-up') t.followup++;
      else if (s==='cancelled') t.cancelled++;
      else if (s==='postponed') t.postponed++;
    });
    var pending = t.planned + t.postponed + t.followup;
    var pct = t.total>0 ? Math.round((t.conducted/t.total)*100) : 0;

    var countEl = document.getElementById('rp-month-count');
    countEl.textContent = meetings.length + ' meeting' + (meetings.length!==1?'s':'');
    countEl.style.display = 'block';

    var kpis = [
      { n:t.total,     l:'Total Meetings', c:'#1D4ED8', chip:distLbl,            test:rpAll },
      { n:t.conducted, l:'Conducted',      c:'#065F46', chip:pct+'% success',    test:ddDone },
      { n:pending,     l:'Pending',        c:'#92400E', chip:'Planned + Delayed', test:ddPending },
      { n:t.cancelled, l:'Cancelled',      c:'#991B1B', chip:'Need Follow-up',   test:function(m) { return m.status === 'Cancelled'; } }
    ];
    document.getElementById('rp-kpi').innerHTML = kpis.map(function(k){
      return '<div class="kpi-card" ' + ddRef('rp', function() { return rpDef(k.l, k.test); }) + ' style="border-top:4px solid '+k.c+';">' +
             '<div class="kpi-num" style="color:'+k.c+';">'+k.n+'</div>' +
             '<div class="kpi-lbl">'+k.l+'</div>' +
             '<span class="kpi-chip" style="background:#FEF2F2;color:'+EG+';">'+k.chip+'</span>' +
             '</div>';
    }).join('');

    // Block-wise breakdown - show when a district is chosen and no block is fixed
    var blockCard = document.getElementById('rp-byblock-card');
    if (oneDist && !block) {
      var bMap = {};
      meetings.forEach(function(m){
        var bn = m.block || '- No Block (District-level) -';
        if (!bMap[bn]) bMap[bn] = { total:0, conducted:0 };
        bMap[bn].total++;
        if ((m.status||'') === 'Conducted') bMap[bn].conducted++;
      });
      var blocks = Object.keys(bMap).sort(function(a,b){ return bMap[b].total - bMap[a].total; });
      if (blocks.length) {
        document.getElementById('rp-byblock').innerHTML = blocks.map(function(bn){
          var s = bMap[bn];
          var clickable = (bn.indexOf('No Block') === -1);
          var inB = function(m) { return (m.block || '- No Block (District-level) -') === bn; };
          var bRef = function(lbl, test) { return ddRef('rp', function() { return rpDef(bn + ' · ' + lbl, function(m) { return inB(m) && test(m); }, []); }); };
          return '<div class="block-card"' + (clickable ? ' onclick="selectBlock(\'' + bn.replace(/'/g,"\\'") + '\')"' : ' style="cursor:default;"') + '>' +
                 '<div class="bc-name">📍 ' + bn + '</div>' +
                 '<div class="bc-stats">' +
                   '<div class="bc-stat" ' + bRef('All', rpAll) + '><div class="bc-num" style="color:#1D4ED8;">' + s.total + '</div><div class="bc-lbl">Total</div></div>' +
                   '<div class="bc-stat" ' + bRef('Conducted', ddDone) + '><div class="bc-num" style="color:#065F46;">' + s.conducted + '</div><div class="bc-lbl">Conducted</div></div>' +
                   '<div class="bc-stat" ' + bRef('Pending (not conducted)', function(m) { return !ddDone(m); }) + '><div class="bc-num" style="color:#92400E;">' + (s.total - s.conducted) + '</div><div class="bc-lbl">Pending</div></div>' +
                 '</div></div>';
        }).join('');
        blockCard.style.display = 'block';
      } else { blockCard.style.display = 'none'; }
    } else {
      blockCard.style.display = 'none';
    }

    // Department-wise breakdown - the same post exists in several departments
    var deptCard = document.getElementById('rp-bydept-card');
    var dMap = {};
    meetings.forEach(function(m){
      var dn = String(m.department || '').trim() || 'Not recorded';
      if (!dMap[dn]) dMap[dn] = { total:0, conducted:0 };
      dMap[dn].total++;
      if ((m.status||'') === 'Conducted') dMap[dn].conducted++;
    });
    var dNames = Object.keys(dMap).sort(function(a,b){
      return (a === 'Not recorded') - (b === 'Not recorded') || dMap[b].conducted - dMap[a].conducted || dMap[b].total - dMap[a].total;
    });
    _rpDeptNames = dNames;   // the card passes its index, since names carry quotes
    if (dNames.length && !(dNames.length === 1 && dNames[0] === 'Not recorded')) {
      document.getElementById('rp-bydept').innerHTML = dNames.map(function(dn, i){
        var s = dMap[dn], clickable = dn !== 'Not recorded' && dn !== curDept();
        var inD = function(m) { return (String(m.department || '').trim() || 'Not recorded') === dn; };
        var dRef = function(lbl, test) { return ddRef('rp', function() { return rpDef(dn + ' · ' + lbl, function(m) { return inD(m) && test(m); }); }); };
        return '<div class="block-card"' + (clickable ? ' onclick="selectDept(' + i + ')"' : ' style="cursor:default;"') + '>' +
               '<div class="bc-name">' + esc(dn) + '</div>' +
               '<div class="bc-stats">' +
                 '<div class="bc-stat" ' + dRef('All', rpAll) + '><div class="bc-num" style="color:#1D4ED8;">' + s.total + '</div><div class="bc-lbl">Total</div></div>' +
                 '<div class="bc-stat" ' + dRef('Conducted', ddDone) + '><div class="bc-num" style="color:#065F46;">' + s.conducted + '</div><div class="bc-lbl">Conducted</div></div>' +
                 '<div class="bc-stat" ' + dRef('Pending (not conducted)', function(m) { return !ddDone(m); }) + '><div class="bc-num" style="color:#92400E;">' + (s.total - s.conducted) + '</div><div class="bc-lbl">Pending</div></div>' +
               '</div></div>';
      }).join('');
      deptCard.style.display = 'block';
    } else {
      deptCard.style.display = 'none';
    }

    var conducted = meetings.filter(function(m){ return (m.status||'')==='Conducted'; });
    conducted.sort(function(a,b){ return dateVal(b.conductDate) - dateVal(a.conductDate); });

    var postMap = {};
    conducted.forEach(function(r){
      var post = r.post || 'Unknown', emp = r.employeeName || '';
      if (!postMap[post]) postMap[post] = { count:0, empMap:{} };
      postMap[post].count++;
      postMap[post].empMap[emp] = (postMap[post].empMap[emp]||0)+1;
    });
    var byPost = [];
    for (var p in postMap) {
      var emps = [];
      for (var en in postMap[p].empMap) emps.push({ name:en, count:postMap[p].empMap[en] });
      emps.sort(function(a,b){ return b.count-a.count; });
      byPost.push({ post:p, count:postMap[p].count, employees:emps });
    }
    byPost.sort(function(a,b){ return b.count-a.count; });

    var rpEmpty = (dist && dist.length && meetings.length === 0) ? noMeetingMsg(month) : null;
    document.getElementById('rp-bypost').innerHTML = byPost.length===0
      ? (rpEmpty || '<div style="color:#9CA3AF;font-size:13px;padding:12px 0;">No conducted meetings</div>')
      : byPost.map(function(bp){
          var ofPost = function(m) { return ddDone(m) && (m.post || 'Unknown') === bp.post; };
          var empRows = bp.employees.map(function(em){
            var ref = ddRef('rp', function() { return rpDef((em.name || 'Not recorded') + ' · Conducted', function(m) { return ofPost(m) && (m.employeeName || '') === em.name; }, []); });
            return '<div class="post-emp-row" ' + ref + '><span class="post-emp-name">'+esc(em.name)+'</span><span class="post-emp-n">'+em.count+'</span></div>';
          }).join('');
          var head = ddRef('rp', function() { return rpDef(bp.post + ' · Conducted', ofPost, ['officer']); });
          return '<div class="post-card"><div class="post-card-head" ' + head + '><div class="post-card-name">'+esc(bp.post)+'</div><div class="post-card-count">'+bp.count+'</div></div>'+empRows+'</div>';
        }).join('');

    // All Conducted Meetings - paginated (20/page, newest first)
    _rpConducted = conducted;               // already sorted newest-first
    _rpEmptyMsg  = rpEmpty || '<div style="color:#9CA3AF;font-size:13px;padding:20px 0;text-align:center;">No conducted meetings for this selection</div>';
    _rpPage = 0;
    renderRpTable();
  }

  // ── Conducted-meetings pagination ─────────────────────────────
  var _rpConducted = [], _rpPage = 0, _rpEmptyMsg = '';
  var RP_PAGE = 20;
  // Scrolls the content panel only. scrollIntoView would also move the document
  // when it has any slack, which takes the header off the top of the screen.
  function scrollAreaTo(el) {
    var area = document.querySelector('.content-area');
    if (!el || !area) return;
    var r = el.getBoundingClientRect(), a = area.getBoundingClientRect();
    area.scrollTo({ top: area.scrollTop + (r.top - a.top) - 10, behavior: 'smooth' });
  }
  function rpPage(delta){ _rpPage += delta; renderRpTable(); scrollAreaTo(document.getElementById('rp-table')); }
  function renderRpTable(){
    var host = document.getElementById('rp-table');
    var total = _rpConducted.length;
    if (total === 0){ host.innerHTML = _rpEmptyMsg; return; }
    var pages = Math.ceil(total / RP_PAGE);
    if (_rpPage > pages - 1) _rpPage = pages - 1;
    if (_rpPage < 0) _rpPage = 0;
    var start = _rpPage * RP_PAGE, end = Math.min(start + RP_PAGE, total);
    var body = _rpConducted.slice(start, end).map(function(r, idx){
      var i = start + idx;
      var momLink   = r.momUrl   ? '<a href="'+r.momUrl  +'" target="_blank" style="color:'+EG+';font-weight:700;text-decoration:none;white-space:nowrap;">&#128196; View</a>' : '<span style="color:#D1D5DB;">-</span>';
      var photoLink = r.photoUrl ? '<a href="'+r.photoUrl+'" target="_blank" style="color:'+EG+';font-weight:700;text-decoration:none;white-space:nowrap;">&#128247; View</a>' : '<span style="color:#D1D5DB;">-</span>';
      var _gm = (r.govtMom||'').split(/\s*,\s*/).filter(function(u){ return u; });
      var govtLink = _gm.length ? '<a href="'+_gm[0]+'" target="_blank" style="color:#4338CA;font-weight:700;text-decoration:none;white-space:nowrap;">&#128196; '+(_gm.length>1?(_gm.length+' PDFs'):'View')+'</a>' : '<span style="color:#D1D5DB;">-</span>';
      return '<tr>' +
             '<td style="color:#9CA3AF;font-weight:600;">'+(i+1)+'</td>' +
             '<td><span style="font-size:10.5px;font-weight:800;color:'+EG+';">'+r.meetingId+'</span></td>' +
             '<td style="white-space:nowrap;font-size:11.5px;">'+r.conductDate+'</td>' +
             '<td style="font-size:11px;color:#6B7280;">'+r.district+'</td>' +
             '<td style="font-weight:600;">'+r.employeeName+'</td>' +
             '<td style="font-size:11px;color:#6B7280;">'+r.post+'</td>' +
             '<td><strong>'+r.stakeholderName+'</strong></td>' +
             '<td style="font-size:11px;color:#6B7280;">'+r.stakeholderPost+'</td>' +
             '<td style="font-size:11px;color:#6B7280;">'+esc(r.department || '-')+'</td>' +
             '<td>'+r.purpose+'</td>' +
             '<td><span class="badge-type">'+r.meetingType+'</span></td>' +
             '<td>'+momLink+'</td>' +
             '<td>'+photoLink+'</td>' +
             '<td>'+govtLink+'</td>' +
             '</tr>';
    }).join('');
    var table = '<table class="rep-table"><thead><tr>' +
      '<th>#</th><th>Meeting ID</th><th>Date</th><th>District</th><th>By</th><th>Designation</th>' +
      '<th>Met With</th><th>Post</th><th>Department</th><th>Purpose</th><th>Type</th><th>MoM</th><th>Photos</th><th>Govt MoM</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table>';
    var pager = pages <= 1 ? '' :
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px;flex-wrap:wrap;">' +
        '<button onclick="rpPage(-1)" '+(_rpPage===0?'disabled':'')+' style="background:'+(_rpPage===0?'#F3F4F6':'#fff')+';border:1px solid #E5E7EB;border-radius:8px;padding:8px 16px;font-size:13px;font-weight:700;color:'+(_rpPage===0?'#9CA3AF':EG)+';cursor:'+(_rpPage===0?'default':'pointer')+';">&#8592; Prev</button>' +
        '<span style="font-size:12px;color:#6B7280;font-weight:600;">Showing '+(start+1)+'–'+end+' of '+total+'  ·  Page '+(_rpPage+1)+' / '+pages+'</span>' +
        '<button onclick="rpPage(1)" '+(_rpPage>=pages-1?'disabled':'')+' style="background:'+(_rpPage>=pages-1?'#F3F4F6':'#fff')+';border:1px solid #E5E7EB;border-radius:8px;padding:8px 16px;font-size:13px;font-weight:700;color:'+(_rpPage>=pages-1?'#9CA3AF':EG)+';cursor:'+(_rpPage>=pages-1?'default':'pointer')+';">Next &#8594;</button>' +
      '</div>';
    host.innerHTML = table + pager;
  }

