  // ── Team Performance (designation-wise) ──────────────────────
  function loadPerf() {
    if (_allMeetings) { buildPerfFilters(); renderPerf(); return; }
    document.getElementById('pf-desigsummary').innerHTML = waitBox('Loading team performance...');
    document.getElementById('pf-byperson').innerHTML = '';
    document.getElementById('pf-count').textContent = '';
    snapFetch('data/report.json', withTok(GAS_URL + '?action=getReportData'),
      function(res){
        if (!checkAuth(res)) return;
        _allMeetings = (res && res.meetings) ? res.meetings : [];
        buildPerfFilters(); renderPerf();
      },
      function(e){
        document.getElementById('pf-desigsummary').innerHTML = failBox(e.message || 'Failed to load');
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
    document.getElementById('pf-kpi').innerHTML = [
      { n:f.length,                    l:'Meetings',     ic:'cal',    how:'',  lv:['district', 'officer'] },
      { n:Object.keys(uPeople).length, l:'Team Members', ic:'people', how:'n', lv:['officer'] },
      { n:Object.keys(uDesig).length,  l:'Designations', ic:'card',   how:'m', lv:['post', 'officer'] },
      { n:Object.keys(uDist).length,   l:'Districts',    ic:'pin',    how:'j', lv:['district', 'officer'] }
    ].map(function(k) {
      return numCard(k, ddRef('pf', function() { return _pfDef(k.l, function() { return true; }, k.lv); }));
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
        : repTable(['#', 'Employee', 'Designation', 'District', '>Meetings'], people.map(function(p, i){
            return '<tr ' + ddRef('pf', function() { return _pfDef(p.name, function(m) { return (m.employeeName || '-') === p.name; }, []); }) + '>' +
              cell(i + 1, 'c-i') + cell(p.name, 'c-b') + cell(p.desig, 'c-s') + cell(p.district, 'c-s') + cell(p.count, 'c-n c-b') + '</tr>';
          }));
    }

    // ── By Designation: a row opens its meetings ──
    var dmap = {};
    f.forEach(function(m){ var k = (m.post || '-').toString().trim() || '-'; dmap[k] = (dmap[k]||0) + 1; });
    var desigs = Object.keys(dmap).map(function(k){ return { k:k, n:dmap[k] }; }).sort(function(a,b){ return b.n - a.n; });
    document.getElementById('pf-desigsummary').innerHTML = desigs.length === 0
      ? noneMsg('No meetings for this selection')
      : repTable(['#', 'Designation', '>Meetings', ''], desigs.map(function(p, i){
          return '<tr ' + ddRef('pf', function() { return _pfDef(p.k, function(m) { return ((m.post || '-').toString().trim() || '-') === p.k; }, ['officer']); }) + '>' +
            cell(i + 1, 'c-i') + cell(p.k, 'c-b') + cell(p.n, 'c-n c-b') + '<td class="c-bar">' + progBar(p.n / desigs[0].n) + '</td></tr>';
        }));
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
      covEl.innerHTML = noneMsg('Loading team master…');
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
      covEl.innerHTML = noneMsg('No team members' + (dist ? ' in this district' : ''));
    } else {
      covEl.innerHTML = repTable(['#', 'Profile / Designation', '>People', '>Active', '>Meetings', '>Participation'], arr.map(function(c, i){
        return '<tr ' + ddRef('pf', function() { return _pfDef(c.desig, function(m) { return !_covExcluded(covDesig(m)) && covDesig(m) === c.desig; }, ['officer']); }) + '>' +
          cell(i + 1, 'c-i') + cell(c.desig, 'c-b') + cell(c.total, 'c-n') + cell(c.active, 'c-n') + cell(c.meetings, 'c-n c-b') +
          '<td class="c-n">' + tag(c.pct + '%', c.pct >= 75 ? 'ok' : (c.pct >= 40 ? 'po' : 'no')) + '</td></tr>';
      }).concat('<tr class="total" ' + ddRef('pf', function() { return _pfDef('All profiles', function(m) { return !_covExcluded(covDesig(m)); }, ['district', 'officer']); }) + '>' +
        '<td></td><td>TOTAL</td>' + cell(totPeople, 'c-n') + cell(totActive, 'c-n') + cell(totMeet, 'c-n') + cell(totPct + '%', 'c-n') + '</tr>'));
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
      var head = '<div class="tags">' + tag(totActive + ' active', 'ok') + tag(inactive.length + ' inactive', inactive.length ? 'no' : '') +
        tag('of ' + totPeople + ' team members (' + totPct + '% participation)') + '</div>';
      var note = (f.length === 0) ? noMeetingMsg(document.getElementById('pf-month').value) : '';
      inEl.innerHTML = head + (inactive.length === 0
        ? goodMsg('Everyone did at least one meeting in this selection.')
        : note + repTable(['#', 'Employee', 'Designation', 'District', 'Block'], inactive.map(function(e, i){
            return '<tr>' + cell(i + 1, 'c-i') + cell(e.name, 'c-b') + cell(e.designation, 'c-s') + cell(e.district, 'c-s') + cell(e.block, 'c-s') + '</tr>';
          })));
    }
  }
  var _pfDef = null;
