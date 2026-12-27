  // ── Dashboard (Overview) ──────────────────────────────────────
  function loadOverview() {
    // Load the employee master in parallel → re-render with the full district list
    ensureEmployees(function(){ if (_data) renderOverview(_data); });
    if (_data) { renderOverview(_data); return; }
    var box = document.getElementById('ov-loading');
    box.innerHTML = waitBox('Loading the numbers...');
    box.style.display = 'block';
    document.getElementById('ov-content').style.display = 'none';
    loadData(function(res) {
      if (!res.success) { box.innerHTML = failBox(res.message || 'Error loading data'); return; }
      box.style.display = 'none';
      renderOverview(res);
    });
  }

  function renderOverview(d) {
    document.getElementById('ov-content').style.display = 'block';
    var t   = d.totals || {};
    var pct = t.total > 0 ? Math.round((t.conducted / t.total) * 100) : 0;
    var pending = (t.planned || 0) + (t.postponed || 0);

    // ─ The four numbers ─
    document.getElementById('ov-kpi').innerHTML = [
      { dd:'all',       n: t.total||0,     l:'Total Planned', note:(SCOPED ? MY_SCOPE : 'All Districts'), look:NUM_ALL },
      { dd:'conducted', n: t.conducted||0, l:'Conducted',     note:'Completed',         look:NUM_HELD },
      { dd:'pending',   n: pending,        l:'Pending',       note:'Planned + Delayed', look:NUM_WAIT },
      { dd:'cancelled', n: t.cancelled||0, l:'Cancelled',     note:'Need Follow-up',    look:NUM_OFF }
    ].map(function(k) { return numCard(k, ddAttr(k.dd)); }).join('');

    // ─ Four more, with a line on what each means ─
    var dists = d.districts || [];
    var insights = [
      { dd:'all',   val: pct + '%',              lbl:'Success Rate',   sub: (t.conducted||0)+' of '+(t.total||0)+' meetings done', ring:pct },
      { dd:'staff', val: d.activeEmployees || 0, lbl:'Active Staff',   sub:'Employees who conducted meetings', ic:'person', how:'n' },
      { dd:'group', val: d.dtfSessions || 0,     lbl:'Group Sessions', sub:'DTF / Training sessions held',     ic:'people', how:'j' },
      { dd:'mom',   val: d.momReady || 0,        lbl:'MoM Prepared',   sub:'Meetings with documented MoM',     ic:'doc',    how:'k' }
    ];
    document.getElementById('ov-insights').innerHTML = insights.map(function(x) {
      return '<div class="insight-card" ' + ddAttr(x.dd) + '>' +
        (x.ring == null ? '<span class="tile ' + x.how + '"><span class="ic i-' + x.ic + '"></span></span>' : '<span class="ring" style="--p:' + x.ring + '"></span>') +
        '<div><div class="in-val">' + x.val + '</div><div class="in-lbl">' + x.lbl + '</div><div class="in-sub">' + x.sub + '</div></div></div>';
    }).join('');

    // ─ Month by month, so a number can be read against the month before ─
    var _now = new Date();
    var thisMonthKey = _MONTHS[_now.getMonth()] + ' ' + _now.getFullYear();
    var mt = (d.monthTrend || []).slice(-12);
    var trendBox = document.getElementById('ov-trend');
    if (!mt.length) {
      trendBox.innerHTML = noneMsg('No conducted meetings yet');
    } else {
      var peak = 1;
      mt.forEach(function(m) { if ((m.count || 0) > peak) peak = m.count; });
      var bars = mt.map(function(m) {
        var running = m.month === thisMonthKey, h = Math.max(5, Math.round((m.count / peak) * 130));
        return '<div class="mo-bar' + (running ? ' now' : '') + '" ' + ddAttr('month', m.month) + '><b>' + m.count + '</b>' +
          '<div class="mo-track"><i style="height:' + h + 'px"></i></div><span>' + esc(m.month) + '</span><small>' + (running ? 'so far' : '') + '</small></div>';
      }).join('');
      var cur  = mt[mt.length - 1];
      var prev = mt.length >= 2 ? mt[mt.length - 2] : null;
      var line = '';
      if (prev) {
        // The month in progress is not a fair match for a finished one, so the
        // sentence says which is which rather than printing a percentage.
        line = cur.month === thisMonthKey
          ? cur.count + ' conducted in ' + esc(cur.month) + ' so far, against ' + prev.count + ' in all of ' + esc(prev.month) + '.'
          : cur.count + ' conducted in ' + esc(cur.month) + ', against ' + prev.count + ' in ' + esc(prev.month) + '.';
      }
      trendBox.innerHTML = '<div class="wide"><div class="mo-bars">' + bars + '</div></div>' + (line ? '<p class="small">' + line + '</p>' : '');
    }

    // ─ Best districts: the first five of ALL, those with no meeting included ─
    var dstat = {};
    dists.forEach(function(x){
      var nm = String(x.name || '').trim();
      if (!nm) return;   // skip meetings with no district assigned
      dstat[nm.toUpperCase()] = { name:x.name, total:x.total||0, conducted:x.conducted||0 };
    });
    (_allEmployees || []).forEach(function(e){
      if (!e.district) return;
      var k = String(e.district).trim().toUpperCase();
      if (!dstat[k]) dstat[k] = { name:e.district, total:0, conducted:0 };
    });
    var sortedDists = Object.keys(dstat).map(function(k){ return dstat[k]; })
      .sort(function(a,b){ return b.conducted - a.conducted || String(a.name).localeCompare(String(b.name)); })
      .slice(0, 5);
    document.getElementById('ov-dist-rank').innerHTML = sortedDists.map(function(di, i) {
      var rate = di.total > 0 ? Math.round((di.conducted/di.total)*100) : 0;
      return '<div class="rank-row" ' + ddAttr('district', di.name) + '><span class="rank-num r' + (i + 1) + '">' + (i + 1) + '</span>' +
        '<span class="rank-name">' + esc(di.name) + '</span><span class="rank-right">' +
        (di.total === 0 ? '<small>No meeting</small>' : '<b>' + di.conducted + '</b><small>' + rate + '% rate</small>') + '</span></div>';
    }).join('') || noneMsg('No data');

    // ─ Purposes ─
    document.getElementById('ov-purposes').innerHTML = (d.byPurpose || []).slice(0, 5).map(function(pu) {
      return '<div class="pu-row" ' + ddAttr('purpose', pu.name) + '><span title="' + esc(pu.name) + '">' + esc(pu.name) + '</span><b>' + pu.count + '</b></div>';
    }).join('') || noneMsg('No data');

    // ─ Department table: planned and conducted per department ─
    var depts = d.byDepartment || [];
    var maxDc = depts.reduce(function(m,x){ return Math.max(m, x.conducted||0); }, 1);
    document.getElementById('ov-depts').innerHTML = (depts.length === 0
      ? noneMsg('No meeting has a department yet')
      : repTable(['Department', '>Meetings', '>Conducted', ''], depts.map(function(x) {
          return '<tr ' + ddAttr('dept', x.name) + '><td><strong>' + esc(x.name) + '</strong></td><td class="c-n">' + x.total + '</td>' +
                 '<td class="c-n"><strong>' + x.conducted + '</strong></td><td class="c-bar">' + progBar(x.conducted / maxDc) + '</td></tr>';
        }))) +
      (d.deptNotRecorded ? '<p class="small">' + d.deptNotRecorded +
        ' meeting' + (d.deptNotRecorded === 1 ? ' was' : 's were') + ' planned before the department was asked and ' +
        (d.deptNotRecorded === 1 ? 'is' : 'are') + ' not counted here.</p>' : '');

    // ─ Types, each with its drawing ─
    var types = d.byType || [];
    var maxT  = types.reduce(function(m,x){ return Math.max(m,x.count||0); },1);
    var tArt  = { 'One-on-One':'one', 'Group/Joint Meeting':'group', 'Field Visit':'field' };
    document.getElementById('ov-types').innerHTML = types.map(function(tp) {
      return '<div class="type-card" ' + ddAttr('type', tp.name) + '><span class="art ' + (tArt[tp.name] || 'one') + '"></span>' +
        '<div><b>' + tp.count + '</b><span>' + esc(tp.name) + '</span></div>' + progBar(tp.count / maxT) + '</div>';
    }).join('') || noneMsg('No data');

    // ─ Recent conducted table ─
    var rec = d.recentConducted || [];
    document.getElementById('ov-recent').innerHTML = rec.length === 0
      ? noneMsg('No conducted meetings yet')
      : repTable(['Date', 'District', 'Met With', 'Designation', 'Employee', 'Role', 'Purpose', 'Type', 'Meeting ID'], rec.map(function(r) {
          return '<tr>' + cell(r.conductDate, 'c-day') + cell(distLabel(r.district), 'c-b') + cell(r.stakeholderName, 'c-b') +
            '<td class="c-s">' + esc(r.stakeholderPost) + (r.department ? '<br>' + esc(r.department) : '') + '</td>' +
            cell(r.employeeName) + cell(r.post, 'c-s') + cell(r.purpose) + '<td>' + tag(r.meetingType) + '</td>' + cell(r.meetingId, 'c-id') + '</tr>';
        }));

    ensureOutcomes();
  }

  // ── Meeting Outcomes ──────────────────────────────────────────
  // Meeting count says the work happened. This says what it produced. The
  // officer picks it on the conduct form, so nothing here is inferred.
  var OUTCOME_CONCRETE = { Commitment:1, Information:1, Permission:1 };
  var _outcomeOpen = {};   // which outcome is expanded, per container
  var OUTCOME_LABEL = {
    Commitment:'Commitment obtained', Information:'Information received',
    Permission:'Permission granted',  Courtesy:'Courtesy visit',
    Awaiting:'Awaiting response',     Nothing:'Nothing concrete yet',
    Other:'Other'
  };
  var OUTCOME_ICON = { Commitment:'ok', Information:'doc', Permission:'key', Courtesy:'people', Awaiting:'clock', Nothing:'more', Other:'more' };
  function renderOutcomes(boxId, pick) {
    var box = document.getElementById(boxId || 'ov-outcomes');
    if (!box) return;
    if (!_allMeetings) { box.innerHTML = noneMsg('Loading…'); return; }
    var counts = {}, answered = 0, concrete = 0;
    _allMeetings.forEach(function(m) {
      if (distMiss(pick, m.district)) return;
      if (m.status !== 'Conducted') return;
      var o = String(m.outcome || '').trim();
      if (!o) return;                       // meetings recorded before the question existed
      answered++;
      counts[o] = (counts[o] || 0) + 1;
      if (OUTCOME_CONCRETE[o]) concrete++;
    });
    if (!answered) {
      box.innerHTML = noneMsg('No outcomes recorded yet. The question was added to the conduct form on 16 September, so this fills up as new meetings are conducted.');
      return;
    }
    var conductedTotal = 0;
    _allMeetings.forEach(function(m) {
      if (distMiss(pick, m.district)) return;
      if (m.status === 'Conducted') conductedTotal++;
    });
    var rate  = Math.round(concrete / answered * 100);
    var share = conductedTotal ? Math.round(answered / conductedTotal * 100) : 0;
    var html =
      '<div class="note-line"><strong>' + answered + ' of ' + conductedTotal + '</strong> conducted meetings have answered this question so far (' + share + '%). ' +
        (answered < conductedTotal ? 'The figures below describe those ' + answered + ', not the whole ' + conductedTotal + '.' : '') + '</div>' +
      '<div class="kpi-grid three">' +
        numCard({ n:rate + '%', l:'Produced Something', note:'of the ' + answered + ' answered',   ic:'ok',     how:'m' }) +
        numCard({ n:concrete,   l:'Concrete Outcomes',  note:'commitment, data, permission',       ic:'doc',    how:'k' }) +
        numCard({ n:answered,   l:'Meetings Answered',  note:'out of ' + conductedTotal,           ic:'people', how:'n' }) +
      '</div><div class="oc-tiles">';
    Object.keys(OUTCOME_LABEL).forEach(function(k) {
      if (!counts[k]) return;
      html += '<button type="button" class="oc-tile' + (_outcomeOpen[box.id] === k ? ' on' : '') + '" data-oc="' + k + '" title="Click to see these meetings">' +
        '<span class="ic i-' + OUTCOME_ICON[k] + (OUTCOME_CONCRETE[k] ? ' did' : '') + '"></span><b>' + counts[k] + '</b><span>' + OUTCOME_LABEL[k] + '</span></button>';
    });
    html += '</div><p class="small">A courtesy visit is a normal part of the work, not a poor result. Tap any outcome to see those meetings.</p>' +
      '<div class="oc-detail"></div>';
    box.innerHTML = html;

    // A count on its own cannot be acted on. Opening it lists the meetings
    // behind it, with the MoM so the actual record is one click away.
    box.querySelectorAll('.oc-tile').forEach(function(t) {
      t.addEventListener('click', function() {
        _outcomeOpen[box.id] = (_outcomeOpen[box.id] === t.dataset.oc) ? null : t.dataset.oc;
        renderOutcomes(box.id, pick);
      });
    });
    var openKey = _outcomeOpen[box.id];
    if (openKey) {
      var rows = _allMeetings.filter(function(m) {
        if (m.status !== 'Conducted') return false;
        if (distMiss(pick, m.district)) return false;
        return String(m.outcome || '').trim() === openKey;
      }).sort(function(a, b){ return relDayTs(b.conductDate || b.date) - relDayTs(a.conductDate || a.date); });
      box.querySelector('.oc-detail').innerHTML = '<div class="sub-title">' + OUTCOME_LABEL[openKey] + ' (' + rows.length + ')</div>' +
        '<div class="wide">' + repTable(['Date', 'District', 'Officer', 'Met With', 'Designation', 'Purpose', 'Record'], rows.map(function(m) {
          return '<tr>' + cell(m.conductDate || m.date, 'c-day') +
            '<td>' + esc(distLabel(m.district)) + (m.stakeholderBlock ? '<div class="c-s">' + esc(m.stakeholderBlock) + ' block</div>' : '') + '</td>' +
            cell(m.employeeName) + cell(m.stakeholderName, 'c-b') + cell(m.stakeholderPost, 'c-s') + cell(m.purpose) +
            '<td><div class="keys">' + (meetingPapers(m) || '-') + '</div></td></tr>';
        })) + '</div>';
    }
  }
  // The meeting list, read once for whoever needs it first (outcomes, a drill-down).
  var _mtWait = [];
  function ensureMeetings(cb) {
    if (_allMeetings) { cb(true); return; }
    _mtWait.push(cb);
    if (_mtWait.length > 1) return;          // already being read
    function done(ok) { var w = _mtWait; _mtWait = []; w.forEach(function(f) { f(ok); }); }
    snapFetch('data/report.json', withTok(GAS_URL + '?action=getReportData'),
      function(res){ _allMeetings = (res && res.meetings) ? res.meetings : []; done(true); },
      function(){ done(false); });
  }
  function ensureOutcomes() {
    if (_allMeetings) { renderOutcomes(); return; }
    renderOutcomes();                       // shows the loading line
    ensureMeetings(function(ok) {
      if (ok) { renderOutcomes('ov-outcomes'); return; }
      var b = document.getElementById('ov-outcomes');
      if (b) b.innerHTML = noneMsg('Could not load outcome data');
    });
  }

