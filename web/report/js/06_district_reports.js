  // ── District Reports ──────────────────────────────────────────
  var _allMeetings = null;
  var _reportFiltered = [];   // currently filtered meetings (for download)

  function loadReports() {
    // Fetch the employee master in parallel → full district list (incl. 0-meeting districts)
    ensureEmployees(function(){ populateReportDistricts(); });
    // The Overview may have read the meetings already: fill the lists too, not only the table.
    if (_allMeetings) { populateReportBlocks(); populateReportMonths(); applyReportFilters(); return; }
    var box = document.getElementById('rp-loading');
    box.innerHTML = waitBox('Loading the meetings...');
    box.style.display = 'block';
    document.getElementById('rp-detail').style.display = 'none';
    snapFetch('data/report.json', withTok(GAS_URL + '?action=getReportData'),
      function(res){
        if (!checkAuth(res)) return;
        _allMeetings = (res && res.meetings) ? res.meetings : [];
        populateReportDistricts();
        populateReportBlocks();
        populateReportMonths();
        applyReportFilters();
      },
      function(e){ box.innerHTML = failBox(e.message); });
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
  var _rpBlockNames = [];
  function selectBlock(i) {
    document.getElementById('rp-block-sel').value = _rpBlockNames[i] || '';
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
    document.getElementById('rp-loading').style.display = 'none';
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

    document.getElementById('rp-kpi').innerHTML = [
      { n:t.total,     l:'Total Meetings', note:distLbl,             look:NUM_ALL,  test:rpAll },
      { n:t.conducted, l:'Conducted',      note:pct+'% success',     look:NUM_HELD, test:ddDone },
      { n:pending,     l:'Pending',        note:'Planned + Delayed', look:NUM_WAIT, test:ddPending },
      { n:t.cancelled, l:'Cancelled',      note:'Need Follow-up',    look:NUM_OFF,  test:function(m) { return m.status === 'Cancelled'; } }
    ].map(function(k){ return numCard(k, ddRef('rp', function() { return rpDef(k.l, k.test); })); }).join('');

    // One block or department: tap it to filter the page, or one of its numbers
    // to see those meetings. s: { total, conducted }; click: what a tap on the card does.
    function partCard(icon, name, s, click, ref) {
      function stat(n, label, how, title, test) {
        return '<div class="bc-stat" ' + ref(title, test) + '><b>' + n + '</b><span class="' + how + '">' + label + '</span></div>';
      }
      return '<div class="block-card' + (click ? ' go" onclick="' + click + '"' : '"') + '><div class="bc-name"><span class="ic i-' + icon + '"></span><span>' + esc(name) + '</span></div>' +
        progBar(s.total ? s.conducted / s.total : 0) + '<div class="bc-stats">' +
        stat(s.total, 'Total', 'all', 'All', rpAll) + stat(s.conducted, 'Conducted', 'held', 'Conducted', ddDone) +
        stat(s.total - s.conducted, 'Pending', 'wait', 'Pending (not conducted)', function(m) { return !ddDone(m); }) + '</div></div>';
    }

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
        _rpBlockNames = blocks;   // the card passes its index, since names carry quotes
        document.getElementById('rp-byblock').innerHTML = blocks.map(function(bn, i){
          var inB = function(m) { return (m.block || '- No Block (District-level) -') === bn; };
          return partCard('pin', bn, bMap[bn], bn.indexOf('No Block') === -1 ? 'selectBlock(' + i + ')' : '', function(lbl, test) {
            return ddRef('rp', function() { return rpDef(bn + ' · ' + lbl, function(m) { return inB(m) && test(m); }, []); });
          });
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
        var inD = function(m) { return (String(m.department || '').trim() || 'Not recorded') === dn; };
        return partCard('building', dn, dMap[dn], dn !== 'Not recorded' && dn !== curDept() ? 'selectDept(' + i + ')' : '', function(lbl, test) {
          return ddRef('rp', function() { return rpDef(dn + ' · ' + lbl, function(m) { return inD(m) && test(m); }); });
        });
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
      ? (rpEmpty || noneMsg('No conducted meetings'))
      : byPost.map(function(bp){
          var ofPost = function(m) { return ddDone(m) && (m.post || 'Unknown') === bp.post; };
          var empRows = bp.employees.map(function(em){
            var ref = ddRef('rp', function() { return rpDef((em.name || 'Not recorded') + ' · Conducted', function(m) { return ofPost(m) && (m.employeeName || '') === em.name; }, []); });
            return '<div class="post-emp-row" ' + ref + '><span>' + esc(em.name) + '</span><b>' + em.count + '</b></div>';
          }).join('');
          var head = ddRef('rp', function() { return rpDef(bp.post + ' · Conducted', ofPost, ['officer']); });
          return '<div class="post-card"><div class="post-card-head" ' + head + '><span>' + esc(bp.post) + '</span><b>' + bp.count + '</b></div>' + empRows + '</div>';
        }).join('');

    // All Conducted Meetings - paginated (20/page, newest first)
    _rpConducted = conducted;               // already sorted newest-first
    _rpEmptyMsg  = rpEmpty || noneMsg('No conducted meetings for this selection');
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
    var rows = _rpConducted.slice(start, end).map(function(r, idx){
      var gm = govtMoms(r);
      return '<tr>' + cell(start + idx + 1, 'c-i') + cell(r.meetingId, 'c-id') + cell(r.conductDate, 'c-day') + cell(r.district) +
        cell(r.employeeName, 'c-b') + cell(r.post, 'c-s') + cell(r.stakeholderName, 'c-b') + cell(r.stakeholderPost, 'c-s') + cell(r.department || '-', 'c-s') +
        cell(r.purpose) + '<td>' + tag(r.meetingType) + '</td>' +
        '<td>' + (paperKey(r.momUrl, 'doc', 'View') || '-') + '</td><td>' + (paperKey(r.photoUrl, 'cam', 'View') || '-') + '</td>' +
        '<td>' + (paperKey(gm[0], 'doc', gm.length > 1 ? gm.length + ' PDFs' : 'View') || '-') + '</td></tr>';
    });
    host.innerHTML = '<div class="wide">' + repTable(['#', 'Meeting ID', 'Date', 'District', 'By', 'Designation', 'Met With', 'Post', 'Department',
      'Purpose', 'Type', 'MoM', 'Photos', 'Govt MoM'], rows) + '</div>' + (pages <= 1 ? '' :
      '<div class="pager"><button type="button" class="key sm i-left" onclick="rpPage(-1)"' + (_rpPage === 0 ? ' disabled' : '') + '>Prev</button>' +
        '<span>Showing ' + (start + 1) + ' to ' + end + ' of ' + total + ' &middot; Page ' + (_rpPage + 1) + ' of ' + pages + '</span>' +
        '<button type="button" class="key sm i-right after" onclick="rpPage(1)"' + (_rpPage >= pages - 1 ? ' disabled' : '') + '>Next</button></div>');
  }
