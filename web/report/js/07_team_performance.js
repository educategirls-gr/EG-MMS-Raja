  // ── Team Performance (designation-wise) ──────────────────────
  var _perfSpinner = '<div style="text-align:center;padding:48px 0;color:#9CA3AF;">' +
    '<div class="spinner"></div>' +
    '<div style="font-size:13px;font-weight:600;">Loading team performance…</div>' +
    '<div style="font-size:11px;margin-top:4px;color:#C4C4C4;">This can take a few seconds</div></div>';
  function loadPerf() {
    if (_allMeetings) { buildPerfFilters(); renderPerf(); return; }
    document.getElementById('pf-desigsummary').innerHTML = _perfSpinner;
    document.getElementById('pf-desigdetail').innerHTML = '';
    document.getElementById('pf-byperson').innerHTML = '';
    document.getElementById('pf-count').textContent = '';
    snapFetch('data/report.json', withTok(GAS_URL + '?action=getReportData'),
      function(res){
        if (!checkAuth(res)) return;
        _allMeetings = (res && res.meetings) ? res.meetings : [];
        buildPerfFilters(); renderPerf();
      },
      function(e){
        document.getElementById('pf-desigsummary').innerHTML =
          '<div style="text-align:center;padding:32px 0;color:#DC2626;font-size:13px;">' + esc(e.message || 'Failed to load') + '</div>';
      });
    // Employee master (headcount) - powers Profile Coverage, Inactive & the full district list
    ensureEmployees(function(){ buildPerfFilters(); if (_allMeetings) renderPerf(); });
  }
  var _allEmployees = null;
  function _normNm(s){ return (s||'').toString().trim().toLowerCase(); }
  function _normDg(s){ return (s||'').toString().trim() || '-'; }

  function buildPerfFilters() {
    dsRender('pf-district', allDistrictList(), renderPerf);
    if (!_allMeetings) return;   // months come from meetings; may load after the master
    var mset = {};
    _allMeetings.forEach(function(m){ var mk = monthKey(m.date); if (mk) mset[mk] = 1; });
    var months = Object.keys(mset).sort(function(a,b){ return monthSortVal(a) - monthSortVal(b); });
    fillSelect(document.getElementById('pf-month'), months, true);
  }

  function renderPerf() {
    if (!_allMeetings) return;
    var dist  = dsGet('pf-district');
    var month = document.getElementById('pf-month').value;
    var st    = document.getElementById('pf-status').value;

    var f = _allMeetings.filter(function(m){
      if (distMiss(dist, m.district)) return false;
      if (month && monthKey(m.date) !== month) return false;
      if (st    && m.status !== st) return false;
      return true;
    });

    document.getElementById('pf-count').textContent = f.length + ' meeting' + (f.length !== 1 ? 's' : '');
    document.getElementById('pf-label').textContent =
      dsLabel('pf-district').toUpperCase() + '  ·  ' + (month || 'All Months') + '  ·  ' + (st || 'All Statuses');
    // What a number on this page opens: the meetings in the filters, then the number's own part of them.
    _ddRefs.pf = [];
    var pfIn = ddFromList(f);
    _pfDef = function(title, test, levels) {
      return { title:title, test:function(m) { return pfIn(m) && test(m); }, levels:levels,
               from:'Team Performance', note:dsLabel('pf-district') + ' · ' + (month || 'All Months') + ' · ' + (st || 'All Statuses'),
               report:{ month:month } };
    };

    renderCoverage(f, dsOne('pf-district'));

    // ── KPI stat cards ──
    var uPeople = {}, uDesig = {}, uDist = {};
    f.forEach(function(m){
      if (m.employeeName) uPeople[m.employeeName] = 1;
      if (m.post) uDesig[m.post] = 1;
      if (m.district) uDist[m.district] = 1;
    });
    var kpis = [
      { n:f.length,                   l:'Meetings',     ic:'📊', c:'#8B1212', lv:['district', 'officer'] },
      { n:Object.keys(uPeople).length, l:'Team Members', ic:'👥', c:'#1D4ED8', lv:['officer'] },
      { n:Object.keys(uDesig).length,  l:'Designations', ic:'🏷️', c:'#065F46', lv:['post', 'officer'] },
      { n:Object.keys(uDist).length,   l:'Districts',    ic:'📍', c:'#92400E', lv:['district', 'officer'] }
    ];
    document.getElementById('pf-kpi').innerHTML = kpis.map(function(k){
      return '<div class="kpi-card" ' + ddRef('pf', function() { return _pfDef(k.l, function() { return true; }, k.lv); }) + ' style="--kpi-c:'+k.c+';--kpi-bg:'+k.c+'14;">' +
             '<div class="kpi-icon">'+k.ic+'</div>' +
             '<div class="kpi-num">'+k.n+'</div>' +
             '<div class="kpi-lbl">'+k.l+'</div></div>';
    }).join('');

    // ── By Person (who did how many) - only when a district is selected ──
    var bpCard = document.getElementById('pf-byperson-card');
    if (!dist) {
      bpCard.style.display = 'none';
    } else {
      bpCard.style.display = 'block';
      var pmap = {};
      f.forEach(function(m){
        var k = (m.employeeName || '-');
        if (!pmap[k]) pmap[k] = { name:k, desig:(m.post||''), district:(m.district||''), count:0 };
        pmap[k].count++;
      });
      var people = Object.keys(pmap).map(function(k){ return pmap[k]; }).sort(function(a,b){ return b.count - a.count; });
      document.getElementById('pf-byperson').innerHTML = people.length === 0
        ? noMeetingMsg(month)
        : '<table class="rep-table"><thead><tr><th>#</th><th>Employee</th><th>Designation</th><th>District</th><th style="text-align:right;">Meetings</th></tr></thead><tbody>' +
          people.map(function(p, i){
            return '<tr ' + ddRef('pf', function() { return _pfDef(p.name, function(m) { return (m.employeeName || '-') === p.name; }, []); }) + '>' +
              '<td style="color:#9CA3AF;font-weight:600;">'+(i+1)+'</td>' +
              '<td style="font-weight:700;">'+esc(p.name)+'</td>' +
              '<td style="font-size:11px;color:#6B7280;">'+esc(p.desig)+'</td>' +
              '<td style="font-size:11px;color:#6B7280;">'+esc(p.district)+'</td>' +
              '<td style="text-align:right;font-weight:800;color:'+EG+';">'+p.count+'</td>' +
            '</tr>';
          }).join('') + '</tbody></table>';
    }

    // ── By Designation summary (designation → count), clickable for details ──
    _perfFiltered = f;
    var dmap = {};
    f.forEach(function(m){ var k = (m.post || '-').toString().trim() || '-'; dmap[k] = (dmap[k]||0) + 1; });
    _perfDesigs = Object.keys(dmap).map(function(k){ return { k:k, n:dmap[k] }; }).sort(function(a,b){ return b.n - a.n; });
    _openDesig = -1;
    document.getElementById('pf-desigdetail').innerHTML = '';
    document.getElementById('pf-desigsummary').innerHTML = _perfDesigs.length === 0
      ? '<div style="color:#9CA3AF;font-size:13px;padding:16px 0;">No meetings for this selection</div>'
      : '<table class="rep-table"><thead><tr><th>#</th><th>Designation</th><th style="text-align:right;">Meetings</th><th></th></tr></thead><tbody>' +
        _perfDesigs.map(function(p, i){
          return '<tr ' + ddRef('pf', function() { return _pfDef(p.k, function(m) { return ((m.post || '-').toString().trim() || '-') === p.k; }, ['officer']); }) + '>' +
            '<td style="color:#9CA3AF;font-weight:600;">'+(i+1)+'</td>' +
            '<td style="font-weight:700;">'+esc(p.k)+'</td>' +
            '<td style="text-align:right;font-weight:800;color:'+EG+';">'+p.n+'</td>' +
            '<td style="text-align:right;color:'+EG+';font-size:11px;font-weight:700;">View &#9656;</td>' +
          '</tr>';
        }).join('') + '</tbody></table>';
  }

  // Designations left out of Profile Coverage: internal and test profiles.
  // Anything starting "Test" is the developer's own login (Test User, Testing
  // Head), there to try things out, so neither the person nor their meetings
  // count (2 Oct 2026: "Test User" was showing, the list only had Testing Head).
  var _covExclude = { 'testing head': 1 };
  function _covExcluded(desig) {
    var d = (desig || '').toString().trim().toLowerCase();
    return !!_covExclude[d] || /^test/.test(d);
  }
  // ── Profile Coverage ──
  function renderCoverage(f, dist) {
    var covEl = document.getElementById('pf-coverage');
    if (!covEl) return;
    if (!_allEmployees) {
      covEl.innerHTML = '<div style="color:#9CA3AF;font-size:13px;padding:16px 0;">Loading team master…</div>';
      return;
    }
    // People who did at least one meeting in the current filters
    var active = {};
    f.forEach(function(m){ if (m.employeeName) active[_normNm(m.employeeName)] = 1; });
    // Team members in scope (respect the district filter; drop excluded profiles)
    var emps = _allEmployees.filter(function(e){
      if (_covExcluded(_normDg(e.designation))) return false;
      return !dist || (e.district || '').toUpperCase() === dist.toUpperCase();
    });
    // name → designation (from master) so meeting counts group by the master's profile
    var nameDesig = {};
    emps.forEach(function(e){ nameDesig[_normNm(e.name)] = _normDg(e.designation); });
    // the profile a meeting counts under here, as the Meetings column counts it
    function covDesig(m) { return nameDesig[_normNm(m.employeeName)] || _normDg(m.post); }

    // Build coverage buckets keyed by designation
    var cov = {};
    function bucket(d){ if (!cov[d]) cov[d] = { desig:d, total:0, active:0, meetings:0 }; return cov[d]; }
    emps.forEach(function(e){
      var b = bucket(_normDg(e.designation));
      b.total++;
      if (active[_normNm(e.name)]) b.active++;
    });
    f.forEach(function(m){
      var d = nameDesig[_normNm(m.employeeName)] || _normDg(m.post);
      if (_covExcluded(d)) return;   // skip excluded profiles' meetings
      bucket(d).meetings++;
    });
    var arr = Object.keys(cov).map(function(k){
      var c = cov[k]; c.pct = c.total ? Math.round(c.active / c.total * 100) : 0; return c;
    }).sort(function(a,b){ return b.total - a.total || b.meetings - a.meetings; });

    var totPeople = emps.length;
    var totActive = emps.filter(function(e){ return active[_normNm(e.name)]; }).length;
    var totPct = totPeople ? Math.round(totActive / totPeople * 100) : 0;
    var totMeet = arr.reduce(function(s,c){ return s + c.meetings; }, 0);

    // ── Coverage table ──
    if (arr.length === 0) {
      covEl.innerHTML = '<div style="color:#9CA3AF;font-size:13px;padding:16px 0;">No team members'+(dist?' in this district':'')+'</div>';
    } else {
      covEl.innerHTML =
        '<table class="rep-table"><thead><tr><th>#</th><th>Profile / Designation</th>' +
        '<th style="text-align:right;">People</th><th style="text-align:right;">Active</th>' +
        '<th style="text-align:right;">Meetings</th><th style="text-align:right;">Participation</th></tr></thead><tbody>' +
        arr.map(function(c, i){
          var col = c.pct >= 75 ? '#065F46' : (c.pct >= 40 ? '#92400E' : '#B91C1C');
          var bg  = c.pct >= 75 ? '#ECFDF5' : (c.pct >= 40 ? '#FFFBEB' : '#FEF2F2');
          return '<tr ' + ddRef('pf', function() { return _pfDef(c.desig, function(m) { return !_covExcluded(covDesig(m)) && covDesig(m) === c.desig; }, ['officer']); }) + '>' +
            '<td style="color:#9CA3AF;font-weight:600;">'+(i+1)+'</td>' +
            '<td style="font-weight:700;">'+esc(c.desig)+'</td>' +
            '<td style="text-align:right;font-weight:700;">'+c.total+'</td>' +
            '<td style="text-align:right;font-weight:700;color:#1D4ED8;">'+c.active+'</td>' +
            '<td style="text-align:right;font-weight:800;color:'+EG+';">'+c.meetings+'</td>' +
            '<td style="text-align:right;"><span style="display:inline-block;min-width:44px;padding:3px 8px;border-radius:20px;font-weight:800;font-size:12px;color:'+col+';background:'+bg+';">'+c.pct+'%</span></td>' +
          '</tr>';
        }).join('') +
        '<tr ' + ddRef('pf', function() { return _pfDef('All profiles', function(m) { return !_covExcluded(covDesig(m)); }, ['district', 'officer']); }) + ' style="border-top:2px solid #E5E7EB;background:#FAFAFA;">' +
          '<td></td><td style="font-weight:800;">TOTAL</td>' +
          '<td style="text-align:right;font-weight:800;">'+totPeople+'</td>' +
          '<td style="text-align:right;font-weight:800;color:#1D4ED8;">'+totActive+'</td>' +
          '<td style="text-align:right;font-weight:800;color:'+EG+';">'+totMeet+'</td>' +
          '<td style="text-align:right;font-weight:800;">'+totPct+'%</td>' +
        '</tr>' +
        '</tbody></table>';
    }

    // ── Inactive team members - only when a district is selected ──
    var inCard = document.getElementById('pf-inactive-card');
    if (!dist) {
      inCard.style.display = 'none';
    } else {
      inCard.style.display = 'block';
      var inEl = document.getElementById('pf-inactive');
      var inactive = emps.filter(function(e){ return !active[_normNm(e.name)]; })
        .sort(function(a,b){ return _normDg(a.designation).localeCompare(_normDg(b.designation)) || (a.name||'').localeCompare(b.name||''); });
      var head = '<div style="font-size:12px;font-weight:700;margin-bottom:10px;">' +
        '<span style="color:#065F46;">'+totActive+' active</span> · ' +
        '<span style="color:#B91C1C;">'+inactive.length+' inactive</span> · ' +
        '<span style="color:#6B7280;">of '+totPeople+' team members ('+totPct+'% participation)</span></div>';
      var note = (f.length === 0) ? noMeetingMsg(document.getElementById('pf-month').value) : '';
      if (inactive.length === 0) {
        inEl.innerHTML = head + '<div style="color:#065F46;font-size:13px;padding:8px 0;font-weight:600;">🎉 Everyone did at least one meeting in this selection.</div>';
      } else {
        inEl.innerHTML = head + note +
          '<table class="rep-table"><thead><tr><th>#</th><th>Employee</th><th>Designation</th><th>District</th><th>Block</th></tr></thead><tbody>' +
          inactive.map(function(e, i){
            return '<tr>' +
              '<td style="color:#9CA3AF;font-weight:600;">'+(i+1)+'</td>' +
              '<td style="font-weight:700;">'+esc(e.name)+'</td>' +
              '<td style="font-size:11px;color:#6B7280;">'+esc(e.designation||'')+'</td>' +
              '<td style="font-size:11px;color:#6B7280;">'+esc(e.district||'')+'</td>' +
              '<td style="font-size:11px;color:#6B7280;">'+esc(e.block||'')+'</td>' +
            '</tr>';
          }).join('') + '</tbody></table>';
      }
    }
  }

  var _perfFiltered = [], _perfDesigs = [], _openDesig = -1, _pfDef = null;
  function closeDesigDetail() { _openDesig = -1; document.getElementById('pf-desigdetail').innerHTML = ''; }
  function showDesigDetail(idx) {
    // Click the same row again → close (toggle)
    if (idx === _openDesig) { closeDesigDetail(); return; }
    _openDesig = idx;
    var desig = (_perfDesigs[idx] || {}).k;
    if (desig == null) return;
    var rows = _perfFiltered.filter(function(m){ return ((m.post || '-').toString().trim() || '-') === desig; });
    rows.sort(function(a,b){ return dateVal(b.conductDate||b.date) - dateVal(a.conductDate||a.date); });
    document.getElementById('pf-desigdetail').innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;margin:4px 0 8px;">' +
        '<div style="font-weight:800;color:'+EG+';font-size:13px;">'+esc(desig)+' - '+rows.length+' meeting'+(rows.length!==1?'s':'')+'</div>' +
        '<button onclick="closeDesigDetail()" style="background:#F3F4F6;border:1px solid #E5E7EB;border-radius:8px;padding:5px 12px;font-size:12px;font-weight:700;color:#374151;cursor:pointer;">&#10005; Close</button>' +
      '</div>' +
      '<table class="rep-table"><thead><tr><th>#</th><th>Date</th><th>District</th><th>By</th><th>Stakeholder</th><th>Post</th><th>Purpose</th></tr></thead><tbody>' +
      rows.map(function(r, i){
        return '<tr>' +
          '<td style="color:#9CA3AF;">'+(i+1)+'</td>' +
          '<td style="white-space:nowrap;font-size:11.5px;">'+esc(r.conductDate||r.date)+'</td>' +
          '<td style="font-size:11px;color:#6B7280;">'+esc(distLabel(r.district))+'</td>' +
          '<td style="font-weight:600;">'+esc(r.employeeName)+'</td>' +
          '<td><strong>'+esc(r.stakeholderName)+'</strong></td>' +
          '<td style="font-size:11px;color:#6B7280;">'+esc(r.stakeholderPost)+'</td>' +
          '<td style="font-size:11px;color:#6B7280;">'+esc(r.purpose)+'</td>' +
        '</tr>';
      }).join('') + '</tbody></table>';
  }

