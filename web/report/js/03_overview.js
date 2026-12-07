  // ── Dashboard (Overview) ──────────────────────────────────────
  function loadOverview() {
    // Load the employee master in parallel → re-render with the full district list
    ensureEmployees(function(){ if (_data) renderOverview(_data); });
    if (_data) { renderOverview(_data); return; }
    document.getElementById('ov-loading').style.display = 'block';
    document.getElementById('ov-content').style.display = 'none';
    loadData(function(res) {
      document.getElementById('ov-loading').style.display = 'none';
      if (!res.success) {
        document.getElementById('ov-loading').innerHTML =
          '<div style="font-size:32px;">&#9888;&#65039;</div><div style="margin-top:8px;font-size:13px;color:#EF4444;">' +
          (res.message || 'Error loading data') + '</div>';
        document.getElementById('ov-loading').style.display = 'block';
        return;
      }
      renderOverview(res);
    });
  }

  function renderOverview(d) {
    document.getElementById('ov-content').style.display = 'block';
    var t   = d.totals || {};
    var pct = t.total > 0 ? Math.round((t.conducted / t.total) * 100) : 0;
    var pending = (t.planned || 0) + (t.postponed || 0);

    // ─ KPI Row 1 ─
    var kpis = [
      { dd:'all',       n: t.total||0,     l:'Total Planned',  c:'#1D4ED8', chip:(SCOPED ? MY_SCOPE : 'All Districts'), chipC:'#1E40AF', chipBg:'#DBEAFE' },
      { dd:'conducted', n: t.conducted||0, l:'Conducted',       c:'#065F46', chip:'Completed',        chipC:'#065F46', chipBg:'#A7F3D0' },
      { dd:'pending',   n: pending,        l:'Pending',         c:'#92400E', chip:'Planned + Delayed', chipC:'#92400E', chipBg:'#FDE68A' },
      { dd:'cancelled', n: t.cancelled||0, l:'Cancelled',       c:'#991B1B', chip:'Need Follow-up',   chipC:'#991B1B', chipBg:'#FECACA' }
    ];
    document.getElementById('ov-kpi').innerHTML = kpis.map(function(k) {
      return '<div class="kpi-card" ' + ddAttr(k.dd) + ' style="border-top:4px solid '+k.c+';">' +
             '<div class="kpi-num" style="color:'+k.c+';">'+k.n+'</div>' +
             '<div class="kpi-lbl">'+k.l+'</div>' +
             '<span class="kpi-chip" style="background:'+k.chipBg+';color:'+k.chipC+';">'+k.chip+'</span>' +
             '</div>';
    }).join('');

    // ─ Insight Row 2 ─
    var dists = d.districts || [];
    var bestDist = dists.slice().sort(function(a,b){ return b.conducted - a.conducted; })[0] || {};
    var topPurpose = (d.byPurpose || [])[0] || {};
    var activeEmp  = d.activeEmployees || 0;
    var dtfSess    = d.dtfSessions || 0;
    var momReady   = d.momReady || 0;
    var topStkPost = d.topStakeholderPost || '-';

    var insights = [
      { dd:'all',   iconC:'#8B1212', val: pct + '%', lbl:'Success Rate',   sub: t.conducted+' of '+t.total+' meetings done' },
      { dd:'staff', iconC:'#1D4ED8', val: activeEmp,  lbl:'Active Staff',   sub:'Employees who conducted meetings'           },
      { dd:'group', iconC:'#065F46', val: dtfSess,    lbl:'Group Sessions', sub:'DTF / Training sessions held'               },
      { dd:'mom',   iconC:'#7C3AED', val: momReady,   lbl:'MoM Prepared',  sub:'Meetings with documented MoM'               }
    ];
    document.getElementById('ov-insights').innerHTML = insights.map(function(ins) {
      return '<div class="insight-card" ' + ddAttr(ins.dd) + '>' +
             '<div style="width:4px;border-radius:4px;background:'+ins.iconC+';align-self:stretch;flex-shrink:0;"></div>' +
             '<div class="insight-body" style="padding-left:4px;">' +
             '<div class="i-val" style="color:'+ins.iconC+';">'+ins.val+'</div>' +
             '<div class="i-lbl">'+ins.lbl+'</div>' +
             '<div class="i-sub">'+ins.sub+'</div>' +
             '</div></div>';
    }).join('');

    // ─ Month by month, so a number can be read against the month before ─
    var _MONS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    var _now  = new Date();
    var thisMonthKey = _MONS[_now.getMonth()] + ' ' + _now.getFullYear();
    var mt = (d.monthTrend || []).slice(-12);
    var trendBox = document.getElementById('ov-trend');
    if (trendBox) {
      if (!mt.length) {
        trendBox.innerHTML = '<div style="color:#9CA3AF;font-size:13px;padding:12px 0;">No conducted meetings yet</div>';
      } else {
        var peak = 1;
        mt.forEach(function(m) { if ((m.count || 0) > peak) peak = m.count; });
        var bars = mt.map(function(m) {
          var running = (m.month === thisMonthKey);
          var h = Math.max(5, Math.round((m.count / peak) * 120));
          return '<div class="mo-bar" ' + ddAttr('month', m.month) + ' style="flex:1 1 0;min-width:52px;display:flex;flex-direction:column;align-items:center;">' +
            '<div style="font-size:14px;font-weight:800;color:#111827;margin-bottom:6px;">' + m.count + '</div>' +
            '<div style="width:100%;max-width:56px;height:120px;display:flex;align-items:flex-end;">' +
              '<div style="width:100%;height:' + h + 'px;background:' + (running ? '#C98A8A' : EG) + ';border-radius:4px 4px 0 0;"></div>' +
            '</div>' +
            '<div style="font-size:11px;color:#6B7280;margin-top:8px;white-space:nowrap;">' + esc(m.month) + '</div>' +
            '<div style="font-size:10px;color:#9CA3AF;height:13px;">' + (running ? 'so far' : '') + '</div>' +
          '</div>';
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
        trendBox.innerHTML =
          '<div style="overflow-x:auto;"><div style="display:flex;gap:10px;align-items:flex-end;min-width:' + (mt.length * 62) + 'px;">' + bars + '</div></div>' +
          (line ? '<div style="font-size:12px;color:#6B7280;margin-top:12px;">' + line + '</div>' : '');
      }
    }

    // ─ District Rank Board - ALL districts (incl. those with no meeting) ─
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
      .slice(0, 5);   // Overview board shows only the top 5 districts
    var medals = ['🥇','🥈','🥉'];
    var rankHtml = sortedDists.map(function(di, i) {
      var p   = di.total > 0 ? Math.round((di.conducted/di.total)*100) : 0;
      var col = p>=80?'#065F46':p>=60?'#92400E':'#991B1B';
      var right = di.total === 0
        ? '<div class="rank-pct" style="color:#9CA3AF;font-style:italic;">No meeting</div>'
        : '<div class="rank-count">'+di.conducted+'</div><div class="rank-pct" style="color:'+col+';">'+p+'% rate</div>';
      return '<div class="rank-row" ' + ddAttr('district', di.name) + '>' +
             '<div class="rank-num" style="background:' + (i<3?['#FEF9C3','#F3F4F6','#FFEDD5'][i]:'#F3F4F6') +
             ';color:#374151;">' + (i<3 ? medals[i] : (i+1)) + '</div>' +
             '<div style="flex:1;min-width:0;">' +
             '<div class="rank-name">'+esc(di.name)+'</div>' +
             '</div>' +
             '<div class="rank-right">' + right + '</div></div>';
    }).join('') || '<div style="color:#9CA3AF;font-size:13px;">No data</div>';
    document.getElementById('ov-dist-rank').innerHTML = rankHtml;

    // ─ Purpose bars ─
    var purps = (d.byPurpose || []).slice(0, 5);
    var maxP  = purps.reduce(function(m,x){ return Math.max(m,x.count||0); },1);
    var purpColors = ['#8B1212','#B91C1C','#10B981','#3B82F6','#8B5CF6','#EC4899','#14B8A6','#F97316'];
    document.getElementById('ov-purposes').innerHTML = purps.map(function(pu,i) {
      return '<div class="pu-row" ' + ddAttr('purpose', pu.name) + ' style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #F3F4F6;">' +
             '<div style="font-size:13px;color:#374151;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="'+esc(pu.name)+'">'+esc(pu.name)+'</div>' +
             '<div style="font-size:15px;font-weight:800;color:'+EG+';flex-shrink:0;">'+pu.count+'</div></div>';
    }).join('') || '<div style="color:#9CA3AF;font-size:13px;">No data</div>';

    // ─ Department table: planned and conducted per department ─
    var depts = d.byDepartment || [];
    var deptBox = document.getElementById('ov-depts');
    if (deptBox) {
      var maxDc = depts.reduce(function(m,x){ return Math.max(m, x.conducted||0); }, 1);
      deptBox.innerHTML = (depts.length === 0
        ? '<div style="color:#9CA3AF;font-size:13px;padding:12px 0;">No meeting has a department yet</div>'
        : '<table class="rep-table"><thead><tr><th>Department</th><th style="text-align:right;">Meetings</th>' +
          '<th style="text-align:right;">Conducted</th><th style="width:34%;"></th></tr></thead><tbody>' +
          depts.map(function(x) {
            return '<tr ' + ddAttr('dept', x.name) + '><td><strong>'+esc(x.name)+'</strong></td>' +
                   '<td style="text-align:right;color:#6B7280;">'+x.total+'</td>' +
                   '<td style="text-align:right;font-weight:800;color:#065F46;">'+x.conducted+'</td>' +
                   '<td><div class="prog-wrap"><div class="prog-fill" style="width:'+Math.round((x.conducted/maxDc)*100)+'%;background:'+EG+';"></div></div></td></tr>';
          }).join('') + '</tbody></table>') +
        (d.deptNotRecorded ? '<div style="font-size:11px;color:#9CA3AF;margin-top:8px;">' + d.deptNotRecorded +
          ' meeting' + (d.deptNotRecorded === 1 ? ' was' : 's were') + ' planned before the department was asked and ' +
          (d.deptNotRecorded === 1 ? 'is' : 'are') + ' not counted here.</div>' : '');
    }

    // ─ Types as chips with bars ─
    var types  = d.byType || [];
    var maxT   = types.reduce(function(m,x){ return Math.max(m,x.count||0); },1);
    var tIco   = {'One-on-One':'👤','Group/Joint Meeting':'👥','Field Visit':'🌾'};
    var tColor = {'One-on-One':'#8B1212','Group/Joint Meeting':'#3B82F6','Field Visit':'#14B8A6'};
    document.getElementById('ov-types').innerHTML = types.map(function(tp) {
      var p = Math.round((tp.count/maxT)*100);
      var c = tColor[tp.name] || '#6B7280';
      return '<div ' + ddAttr('type', tp.name) + ' style="flex:1;min-width:150px;background:#FAFAFA;border:1px solid #E8EAF0;border-radius:12px;padding:14px 16px;">' +
             '<div style="font-size:26px;margin-bottom:7px;">'+(tIco[tp.name]||'📌')+'</div>' +
             '<div style="font-size:13.5px;font-weight:800;color:#111;">'+(tp.count)+'</div>' +
             '<div style="font-size:11px;font-weight:600;color:#6B7280;margin-top:2px;">'+tp.name+'</div>' +
             '<div class="prog-wrap" style="margin-top:10px;"><div class="prog-fill" style="width:'+p+'%;background:'+c+';"></div></div></div>';
    }).join('') || '<div style="color:#9CA3AF;font-size:13px;">No data</div>';

    // ─ Recent conducted table ─
    var rec = d.recentConducted || [];
    document.getElementById('ov-recent').innerHTML = rec.length === 0
      ? '<div style="color:#9CA3AF;font-size:13px;padding:20px 0;text-align:center;">No conducted meetings yet</div>'
      : '<table class="rep-table"><thead><tr>' +
        '<th>Date</th><th>District</th><th>Met With</th><th>Designation</th>' +
        '<th>Employee</th><th>Role</th><th>Purpose</th><th>Type</th><th>Meeting ID</th>' +
        '</tr></thead><tbody>' +
        rec.map(function(r) {
          return '<tr><td style="white-space:nowrap;font-size:11.5px;font-weight:600;">'+esc(r.conductDate)+'</td>' +
                 '<td><span style="font-weight:600;">'+esc(distLabel(r.district))+'</span></td>' +
                 '<td><strong>'+esc(r.stakeholderName)+'</strong></td>' +
                 '<td style="font-size:11px;color:#6B7280;">'+esc(r.stakeholderPost)+
                   (r.department ? '<br><span style="font-size:10px;color:#1D4ED8;">'+esc(r.department)+'</span>' : '')+'</td>' +
                 '<td>'+esc(r.employeeName)+'</td>' +
                 '<td style="font-size:11px;color:#6B7280;">'+esc(r.post)+'</td>' +
                 '<td>'+esc(r.purpose)+'</td>' +
                 '<td><span class="badge-type">'+esc(r.meetingType)+'</span></td>' +
                 '<td><span style="font-size:10.5px;color:#9CA3AF;white-space:nowrap;">'+esc(r.meetingId)+'</span></td></tr>';
        }).join('') + '</tbody></table>';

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
  var OUTCOME_COLOR = {
    Commitment:'#065F46', Information:'#1D4ED8', Permission:'#0F766E',
    Courtesy:'#92400E',   Awaiting:'#9a5b0e',    Nothing:'#6B7280',
    Other:'#7C3AED'
  };
  function renderOutcomes(boxId, pick) {
    var box = document.getElementById(boxId || 'ov-outcomes');
    if (!box) return;
    if (!_allMeetings) { box.innerHTML = '<div style="color:#9CA3AF;font-size:13px;padding:12px 0;">Loading…</div>'; return; }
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
      box.innerHTML = '<div style="color:#9CA3AF;font-size:13px;padding:12px 0;">No outcomes recorded yet. The question was added to the conduct form on 16 September, so this fills up as new meetings are conducted.</div>';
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
      '<div style="font-size:13px;color:#374151;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:8px;padding:10px 14px;margin-bottom:14px;">' +
        '<strong>' + answered + ' of ' + conductedTotal + '</strong> conducted meetings have answered this question so far (' + share + '%). ' +
        'The figures below describe those ' + answered + ', not the whole ' + conductedTotal + '.' +
      '</div>' +
      '<div class="kpi-grid" style="margin-bottom:14px;">' +
      '<div class="kpi-card" style="border-top:4px solid #065F46;"><div class="kpi-num" style="color:#065F46;">' + rate + '%</div><div class="kpi-lbl">Produced Something</div><span class="kpi-chip" style="background:#E5E7EB;color:#4B5563;">of the ' + answered + ' answered</span></div>' +
      '<div class="kpi-card" style="border-top:4px solid #1D4ED8;"><div class="kpi-num" style="color:#1D4ED8;">' + concrete + '</div><div class="kpi-lbl">Concrete Outcomes</div><span class="kpi-chip" style="background:#DBEAFE;color:#1E40AF;">commitment, data, permission</span></div>' +
      '<div class="kpi-card" style="border-top:4px solid #6B7280;"><div class="kpi-num" style="color:#6B7280;">' + answered + '</div><div class="kpi-lbl">Meetings Answered</div><span class="kpi-chip" style="background:#E5E7EB;color:#4B5563;">out of ' + conductedTotal + '</span></div>' +
      '</div><div style="display:flex;flex-wrap:wrap;gap:10px;">';
    Object.keys(OUTCOME_LABEL).forEach(function(k) {
      if (!counts[k]) return;
      var on = _outcomeOpen[box.id] === k;
      html += '<div class="oc-tile" data-oc="' + k + '" title="Click to see these meetings" ' +
        'style="cursor:pointer;border:1px solid ' + (on ? OUTCOME_COLOR[k] : '#E5E7EB') + ';border-left:4px solid ' + OUTCOME_COLOR[k] +
        ';background:' + (on ? '#F9FAFB' : '#fff') + ';border-radius:8px;padding:8px 14px;min-width:150px;">' +
        '<div style="font-size:20px;font-weight:800;color:' + OUTCOME_COLOR[k] + ';">' + counts[k] + '</div>' +
        '<div style="font-size:11.5px;color:#6B7280;">' + OUTCOME_LABEL[k] + (on ? ' &#9652;' : ' &#9662;') + '</div></div>';
    });
    html += '</div><div style="font-size:11px;color:#9CA3AF;margin-top:10px;">A courtesy visit is a normal part of the work, not a poor result. Click any outcome to see those meetings.</div>' +
      '<div class="oc-detail" style="margin-top:12px;"></div>';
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
      var det = box.querySelector('.oc-detail');
      det.innerHTML =
        '<div style="font-size:12px;font-weight:700;color:' + OUTCOME_COLOR[openKey] + ';margin-bottom:8px;">' +
          OUTCOME_LABEL[openKey] + ' (' + rows.length + ')</div>' +
        '<div style="overflow-x:auto;"><table class="rep-table"><thead><tr>' +
        '<th>Date</th><th>District</th><th>Officer</th><th>Met With</th><th>Designation</th><th>Purpose</th><th>Record</th>' +
        '</tr></thead><tbody>' +
        rows.map(function(m) {
          var links = [];
          if (m.momUrl)   links.push('<a href="' + esc(m.momUrl)   + '" target="_blank" rel="noopener" style="color:#1D4ED8;font-weight:600;text-decoration:none;">MoM</a>');
          if (m.photoUrl) links.push('<a href="' + esc(m.photoUrl) + '" target="_blank" rel="noopener" style="color:#0F766E;font-weight:600;text-decoration:none;">Photos</a>');
          if (m.govtMom)  links.push('<a href="' + esc(String(m.govtMom).split(/\s*,\s*/)[0]) + '" target="_blank" rel="noopener" style="color:#7B1010;font-weight:600;text-decoration:none;">Govt MoM</a>');
          return '<tr>' +
            '<td style="white-space:nowrap;font-size:11.5px;">' + esc(m.conductDate || m.date) + '</td>' +
            '<td>' + esc(distLabel(m.district)) + (m.stakeholderBlock ? '<br><span style="font-size:10px;color:#9CA3AF;">' + esc(m.stakeholderBlock) + ' block</span>' : '') + '</td>' +
            '<td style="font-size:11.5px;">' + esc(m.employeeName) + '</td>' +
            '<td><strong>' + esc(m.stakeholderName) + '</strong></td>' +
            '<td style="font-size:11px;color:#6B7280;">' + esc(m.stakeholderPost) + '</td>' +
            '<td style="font-size:11.5px;">' + esc(m.purpose) + '</td>' +
            '<td style="white-space:nowrap;font-size:11.5px;">' + (links.join(' &nbsp;|&nbsp; ') || '<span style="color:#9CA3AF;">-</span>') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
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
      if (b) b.innerHTML = '<div style="color:#9CA3AF;font-size:13px;padding:12px 0;">Could not load outcome data</div>';
    });
  }

