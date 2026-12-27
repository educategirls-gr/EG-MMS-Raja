  // ── Relationship Health ───────────────────────────────────────
  // Government relations is repeat contact, so each official is read as one
  // ongoing relationship across their whole history, not as separate meetings.
  var REL_COLD_DAYS = 60;
  function relNorm(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/\b(shri|smt|mr|mrs|ms|dr|sir|madam|maam|ji)\b/g, '')
      .replace(/[^a-z0-9ऀ-ॿ]/g, '').trim();
  }
  function relDayTs(s) {
    var p = String(s == null ? '' : s).trim().split(' ');
    if (p.length < 3) return 0;
    var d = parseInt(p[0], 10), mi = _MONTHS.indexOf(p[1]), y = parseInt(p[2], 10);
    return (isNaN(d) || mi < 0 || isNaN(y)) ? 0 : new Date(y, mi, d).getTime();
  }
  // Build one row per government office from the whole meeting history.
  // "Anjani Kumar Singh(IAS)" and "Anjani Kumar Singh" are the same officer.
  function relStripSuffix(s) {
    return String(s == null ? '' : s).replace(/\(.*?\)/g, ' ')
      .replace(/\b(ias|ips|pcs|sir|mam|madam|maam)\b/gi, ' ').trim();
  }
  // The name box is free text. Officers sometimes paste a whole list of
  // attendees, and sometimes type the post instead of the person, as in
  // "BEO Sir". Neither tells us who holds an office, so leave them out.
  function relJunkName(s) {
    var t = String(s == null ? '' : s).trim();
    if (!t || t.length > 45 || (t.match(/,/g) || []).length >= 2) return true;
    var bare = relWords(t).join('');
    if (bare.length < 3) return true;   // 'Sir' collapses to nothing; 'Ram Ji' is a real name
    // Test entries otherwise sit in the office list for good, and the day a
    // real official is recorded against that post it reads as a transfer.
    if (/^(test|testing|demo|sample|dummy|abc|xyz|na|none|nil)[0-9]*$/.test(bare)) return true;
    return /^(beo|bsa|absa|arp|brc|crc|dm|cdo|dc|dios|dfo|cbeo|acbeo|peeo|ueeo|cdpo|bdo|deo|cdeo|adpc|sdm|adm|ceo|vdo|sarpanch|principal|officer|teacher)$/.test(bare);
  }
  // Split a name into its words, minus honorifics and service suffixes.
  function relWords(s) {
    return relStripSuffix(s).toLowerCase()
      .replace(/\b(shri|smt|mr|mrs|ms|dr|sir|madam|maam|ji)\b/g, ' ')
      .replace(/[^a-zऀ-ॿ\s.]/g, ' ')
      .split(/[\s.]+/).filter(Boolean);
  }
  // "K.K Singh" and "Shri Krishna Kant Singh" are one officer written two ways.
  // Compare initials plus surname, but only when one of the two is actually
  // abbreviated. Without that guard, Ram Kumar Singh and Rajesh Kamal Singh
  // would both read as R K Singh and wrongly merge.
  function relSameByInitials(a, b) {
    var wa = relWords(a), wb = relWords(b);
    if (wa.length < 2 || wb.length < 2) return false;
    var abbrev = wa.some(function(w){ return w.length === 1; }) ||
                 wb.some(function(w){ return w.length === 1; });
    if (!abbrev) return false;
    if (wa[wa.length - 1] !== wb[wb.length - 1]) return false;      // surname must match
    var sa = wa.map(function(w){ return w.charAt(0); }).join('');
    var sb = wb.map(function(w){ return w.charAt(0); }).join('');
    return sa === sb;
  }
  // "Ashok Kumar Tripathi" and "ASHOK TRIPATHI" are one officer: same first and
  // last name, with a middle name dropped in one of them.
  function relSameByDroppedMiddle(a, b) {
    var wa = relWords(a), wb = relWords(b);
    if (wa.length < 2 || wb.length < 2 || wa.length === wb.length) return false;
    if (wa[0] !== wb[0]) return false;
    if (wa[wa.length - 1] !== wb[wb.length - 1]) return false;
    var shrt = wa.length < wb.length ? wa : wb, lng = wa.length < wb.length ? wb : wa;
    return shrt.every(function(w){ return lng.indexOf(w) >= 0; });
  }
  // The same officer written two ways when a Hindi name is put into English:
  // Akhhilanand and Akkhilanand, Dileep and Dilip, Anoop and Anup. These are
  // fixed spelling habits, so they can be normalised away outright. An
  // edit-distance rule was tried for this and removed, because it cannot tell
  // Dileep from Dilip apart from Amit and Ajit. This can: Amit and Ajit have
  // nothing to normalise, so they stay two people.
  function relTranslit(s) {
    return relWords(s)
      .map(function(w){ return w.replace(/(a|e)y$/, 'e'); })   // Pandey, Panday
      .join('')
      .replace(/ee/g, 'i').replace(/oo/g, 'u')
      .replace(/(.)\1+/g, '$1');
  }
  function relSameByTranslit(a, b) {
    var na = relTranslit(a), nb = relTranslit(b);
    return na.length >= 5 && na === nb;
  }

  // Fold people whose normalised names contain one another.
  function relMergePeople(list) {
    var out = [];
    list.forEach(function(p) {
      var n = relNorm(relStripSuffix(p.name));
      for (var i = 0; i < out.length; i++) {
        var o = relNorm(relStripSuffix(out[i].name));
        if (n && o && (n.indexOf(o) === 0 || o.indexOf(n) === 0 || relSameByInitials(p.name, out[i].name) || relSameByDroppedMiddle(p.name, out[i].name) || relSameByTranslit(p.name, out[i].name))) {
          out[i].count += p.count;
          if (p.first < out[i].first) out[i].first = p.first;
          if (p.last > out[i].last) { out[i].last = p.last; out[i].name = p.name; }
          return;
        }
      }
      out.push({ name:p.name, first:p.first, last:p.last, count:p.count });
    });
    return out;
  }

  // Some posts exist once per district (BSA, DM, CDO) and some exist once per
  // BLOCK (ABSA, ARP, BEO). Lumping every block's ABSA into one district row
  // makes each block's officer look like a transfer. Which posts are block
  // level is read from the data: a post seen against two or more blocks inside
  // a single district is a block level post.
  var _relBlockPosts = null;
  function relBlockLevelPosts() {
    if (_relBlockPosts) return _relBlockPosts;
    var seen = {};
    (_allMeetings || []).forEach(function(m) {
      if (m.status !== 'Conducted') return;
      var post = relNorm(m.stakeholderPost), dist = relNorm(m.district);
      var blk = relNorm(m.stakeholderBlock || m.block);
      if (!post || !dist || !blk) return;
      var d = seen[post] || (seen[post] = {});
      (d[dist] = d[dist] || {})[blk] = 1;
    });
    _relBlockPosts = {};
    Object.keys(seen).forEach(function(post) {
      var multi = Object.keys(seen[post]).some(function(d){ return Object.keys(seen[post][d]).length >= 2; });
      if (multi) _relBlockPosts[post] = 1;
    });
    return _relBlockPosts;
  }

  // The office a conducted meeting belongs to, keyed as relBuild keys it
  // ('' when it names neither a post nor a person), and how it is shown.
  function relKeyOf(m) {
    var post = String(m.stakeholderPost || '').trim(), pk = relNorm(post) || relNorm(m.stakeholderName);
    if (!pk) return '';
    var keyBlock = relBlockLevelPosts()[relNorm(post)] ? relNorm(m.stakeholderBlock || m.block) : '';
    return relNorm(m.district) + '|' + relNorm(m.department) + '|' + pk + (keyBlock ? '|' + keyBlock : '');
  }
  function relOfficeLabel(m) {
    var post = String(m.stakeholderPost || '').trim(), dept = String(m.department || '').trim();
    var blk = relBlockLevelPosts()[relNorm(post)] ? String(m.stakeholderBlock || m.block || '').trim() : '';
    return (post || String(m.stakeholderName || '').trim() || 'Not recorded') + (dept ? ' · ' + dept : '') + (blk ? ' · ' + blk + ' block' : '');
  }
  // A meeting this page counts under the filters chosen.
  function relIn(m, pick, pickBlock, pickDept) {
    if (m.status !== 'Conducted') return false;
    if (distMiss(pick, m.district)) return false;
    if (pickBlock && String(m.stakeholderBlock || m.block || '').trim() !== pickBlock) return false;
    if (pickDept && String(m.department || '').trim() !== pickDept) return false;
    return !!relKeyOf(m) && !!relDayTs(m.conductDate || m.date);
  }
  function relBuild(pick, pickBlock, pickDept) {
    var now = Date.now(), map = {}, blockPosts = relBlockLevelPosts();
    (_allMeetings || []).forEach(function(m) {
      if (m.status !== 'Conducted') return;
      if (distMiss(pick, m.district)) return;
      var mBlock = String(m.stakeholderBlock || m.block || '').trim();
      if (pickBlock && mBlock !== pickBlock) return;
      var dept = String(m.department || '').trim();
      if (pickDept && dept !== pickDept) return;
      // Keyed on the POST, not the person. Officers get transferred, but the
      // office carries the relationship: the BSA of a district stays the BSA.
      var post = String(m.stakeholderPost || '').trim();
      var person = String(m.stakeholderName || '').trim();
      var pk = relNorm(post) || relNorm(person);
      if (!pk) return;
      var ts = relDayTs(m.conductDate || m.date);
      if (!ts) return;
      // Block level posts are one office PER BLOCK, so the block joins the key.
      var isBlockPost = !!blockPosts[relNorm(post)];
      var keyBlock = isBlockPost ? relNorm(mBlock) : '';
      // The same post exists in several departments, so the department joins the key.
      var k = relNorm(m.district) + '|' + relNorm(dept) + '|' + pk + (keyBlock ? '|' + keyBlock : '');
      var r = map[k] || (map[k] = { key:k, post:(post || person), department:dept, district:String(m.district||'').trim(),
                                    block:(isBlockPost ? mBlock : ''), blockLevel:isBlockPost,
                                    lastPerson:'', people:{}, count:0, last:0, first:ts, purpose:'' });
      r.count++;
      // Remember each person and when we last saw them, so a transfer is visible.
      // The name field is free text, so drop anything that is plainly not one
      // person's name: officers sometimes paste a whole list of attendees.
      if (person && !relJunkName(person)) {
        var nk = relNorm(relStripSuffix(person));
        var pr = r.people[nk] || (r.people[nk] = { name:person, first:ts, last:0, count:0 });
        pr.count++;
        if (ts < pr.first) pr.first = ts;
        if (ts > pr.last) pr.last = ts;
      }
      if (ts < r.first) r.first = ts;
      if (ts > r.last) { r.last = ts; if (person) r.lastPerson = person; r.purpose = String(m.purpose||'').trim(); }
    });
    return Object.keys(map).map(function(k) {
      var r = map[k];
      var people = Object.keys(r.people).map(function(n){ return r.people[n]; });
      // "Anjani Kumar Singh" and "Anjani Kumar Singh (IAS)" are one person. If
      // one normalised name contains the other, fold them together, otherwise
      // every stray suffix looks like a transfer.
      people = relMergePeople(people);
      // Ties on the same date made the newest person ambiguous, so settle the
      // order here and read the current holder from this list, not separately.
      people.sort(function(a,b){ return (a.last - b.last) || (a.first - b.first) || (a.count - b.count); });
      r.peopleCount = people.length;
      var cur = people[people.length - 1];
      if (cur) r.lastPerson = cur.name;
      // A different person now holds this office. In government relations that
      // resets the relationship, however many meetings the office itself has.
      r.changed  = people.length > 1;
      r.prevPerson = people.length > 1 ? people[people.length - 2].name : '';
      // Met the new person only once since the handover: introduce properly.
      r.needsIntro = r.changed && cur && cur.count < 2;
      delete r.people;
      r.days = Math.round((now - r.last) / 86400000);
      r.state = r.days > REL_COLD_DAYS ? 'cold' : (r.days > 30 ? 'warm' : 'live');
      return r;
    }).sort(function(a, b){ return b.last - a.last; });
  }

  // Which posts should a district have met? Derived from the data rather than
  // from an assumed org chart: a post counts as expected once several other
  // districts have met it. A district missing one is a real gap, not an opinion.
  function relCoverage() {
    var byPost = {}, byDistrict = {}, districts = {};
    (_allMeetings || []).forEach(function(m) {
      if (m.status !== 'Conducted') return;
      var post = String(m.stakeholderPost || '').trim();
      var dist = String(m.district || '').trim();
      if (!post || !dist) return;
      districts[dist] = (districts[dist] || 0) + 1;
      var dept = String(m.department || '').trim();
      var pk = relNorm(dept) + '|' + relNorm(post);
      (byPost[pk] = byPost[pk] || { label:post + (dept ? ' (' + dept + ')' : ''), districts:{} }).districts[relNorm(dist)] = 1;
      (byDistrict[dist] = byDistrict[dist] || {})[pk] = 1;
    });
    var expected = Object.keys(byPost)
      .filter(function(pk){ return Object.keys(byPost[pk].districts).length >= 3; })
      .map(function(pk){ return { key:pk, label:byPost[pk].label,
                                  seenIn:Object.keys(byPost[pk].districts).length }; })
      .sort(function(a,b){ return b.seenIn - a.seenIn; });
    return Object.keys(districts).sort().map(function(d) {
      var have = byDistrict[d] || {};
      var missing = expected.filter(function(e){ return !have[e.key]; });
      return { district:d, missing:missing.map(function(e){ return e.label; }),
               missingCount:missing.length, haveCount:expected.length - missing.length,
               expectedCount:expected.length, meetings:districts[d] };
    }).sort(function(a,b){ return b.missingCount - a.missingCount; });
  }

  // Only the blocks and departments that actually appear for the chosen district.
  function relFillSel(id, allLabel, field) {
    var sel = document.getElementById(id);
    if (!sel) return;
    var pick = dsGet('rel-district'), want = {};
    (_allMeetings || []).forEach(function(m) {
      if (m.status !== 'Conducted') return;
      if (distMiss(pick, m.district)) return;
      var v = String(field(m) || '').trim();
      if (v) want[v] = 1;
    });
    var list = Object.keys(want).sort();
    var sig = pick + '::' + list.join('|');
    if (sel.getAttribute('data-sig') === sig) return;   // unchanged, keep the selection
    var keep = sel.value;
    sel.innerHTML = '<option value="">' + allLabel + '</option>';
    list.forEach(function(b) {
      var o = document.createElement('option'); o.value = b; o.textContent = b; sel.appendChild(o);
    });
    if (list.indexOf(keep) >= 0) sel.value = keep;
    sel.setAttribute('data-sig', sig);
  }
  function relFillBlocks() { relFillSel('rel-block', 'All Blocks', function(m){ return m.stakeholderBlock || m.block; }); }
  function relFillDepts()  { relFillSel('rel-dept', 'All Departments', function(m){ return m.department; }); }
  function relOfficeCell(r) {
    return '<strong>' + esc(r.post) + '</strong>' +
      (r.department ? '<div class="c-s">' + esc(r.department) + '</div>' : '') +
      (r.block ? '<div class="c-s">' + esc(r.block) + ' block</div>' : '');
  }

  function renderRelations() {
    var kpiEl = document.getElementById('rel-kpi'), tblEl = document.getElementById('rel-table');
    if (!kpiEl || !tblEl) return;
    if (!_allMeetings) { document.getElementById('rel-outcomes').innerHTML = waitBox('Loading the meetings...'); return; }
    var pick = dsGet('rel-district');
    var only = document.getElementById('rel-status').value;
    renderOutcomes('rel-outcomes', pick);
    relFillBlocks();
    relFillDepts();
    var pickBlock = (document.getElementById('rel-block') || {}).value || '';
    var pickDept  = (document.getElementById('rel-dept') || {}).value || '';
    var all = relBuild(pick, pickBlock, pickDept);
    var cold = all.filter(function(r){ return r.state === 'cold'; });
    var once = all.filter(function(r){ return r.count === 1; });
    var deep = all.filter(function(r){ return r.count >= 3; });

    // What a number on this page opens: the meetings with those offices, under the filters chosen.
    _ddRefs.rel = [];
    var relNote = dsLabel('rel-district') + (pickBlock ? ' · ' + pickBlock : '') + (pickDept ? ' · ' + pickDept : '');
    function relDef(title, offices, levels, note) {
      var keys = {};
      offices.forEach(function(r) { keys[r.key] = 1; });
      return { title:title, test:function(m) { return relIn(m, pick, pickBlock, pickDept) && !!keys[relKeyOf(m)]; },
               levels:levels, from:'Stakeholders', note:(note ? note + ' · ' : '') + relNote };
    }
    function relOne(r) {
      return ddRef('rel', function() { return relDef(r.post + ' · ' + distLabel(r.district), [r], [], r.department || ''); });
    }
    kpiEl.innerHTML = [
      { n: all.length,  l: 'Offices Engaged', ic:'building', how:'n', set: all },
      { n: deep.length, l: 'Met 3+ Times',    ic:'ok',       how:'m', set: deep },
      { n: once.length, l: 'Met Only Once',   ic:'person',   how:'a', set: once },
      { n: cold.length, l: 'No Contact ' + REL_COLD_DAYS + '+ Days', ic:'clock', how:'r', set: cold }
    ].map(function(k) {
      return numCard(k, ddRef('rel', function() { return relDef(k.l, k.set, ['district', 'office'], k.n + ' office' + (k.n === 1 ? '' : 's')); }));
    }).join('');

    // Coverage: which expected posts has this district never met at all?
    var covEl = document.getElementById('rel-coverage');
    if (covEl) {
      var cov = relCoverage();
      if (pick.length) cov = cov.filter(function(c){ return !distMiss(pick, c.district); });
      var gaps = cov.filter(function(c){ return c.missingCount; });
      if (!gaps.length) {
        covEl.innerHTML = goodMsg('Every district has met all the offices that other districts meet.');
      } else {
        covEl.innerHTML = repTable(['District', 'Covered', 'Never Met'], gaps.map(function(c) {
          var ref = ddRef('rel', function() {
            return { title:distLabel(c.district) + ' · Offices met', levels:['office'], from:'Stakeholders',
                     test:function(m) { return ddDone(m) && ddUp(m.district) === ddUp(c.district) && !!String(m.stakeholderPost || '').trim(); } };
          });
          return '<tr ' + ref + '><td><strong>' + esc(c.district) + '</strong></td>' +
            '<td class="c-day">' + c.haveCount + ' of ' + c.expectedCount + '<div class="c-s">' + c.meetings + ' meetings so far</div></td>' +
            '<td><div class="tags">' + c.missing.map(function(p) { return tag(p, 'no'); }).join('') + '</div></td></tr>';
        }));
      }
    }

    var changed = all.filter(function(r){ return r.needsIntro; });
    var chEl = document.getElementById('rel-transfer');
    if (chEl) {
      if (!changed.length) {
        chEl.innerHTML = goodMsg('No office is waiting on an introduction to a new official.');
      } else {
        chEl.innerHTML = repTable(['Office', 'District', 'Earlier', 'Now', 'Last Contact'],
          changed.sort(function(a,b){ return b.days - a.days; }).map(function(r) {
            return '<tr ' + relOne(r) + '><td>' + relOfficeCell(r) + '</td>' + cell(distLabel(r.district)) +
              '<td class="c-s"><s>' + esc(r.prevPerson || '-') + '</s></td>' + cell(r.lastPerson || '-', 'c-b') + relDays(r) + '</tr>';
          }));
      }
    }

    var rows = only === 'cold' ? cold : only === 'once' ? once : only === 'deep' ? deep
             : only === 'changed' ? all.filter(function(r){ return r.changed; }) : all;
    if (only === 'cold') rows = rows.slice().sort(function(a,b){ return b.days - a.days; });
    if (!rows.length) {
      tblEl.innerHTML = noneMsg('No offices for this selection');
      return;
    }
    tblEl.innerHTML = repTable(['Status', 'Office', 'District', 'Last Met', '>Meetings', '>Officials Seen', 'Last Contact'], rows.map(function(r) {
      return '<tr ' + relOne(r) + '><td>' + tag(REL_WORD[r.state][0], REL_WORD[r.state][1]) + '</td><td>' + relOfficeCell(r) + '</td>' + cell(distLabel(r.district)) +
        '<td>' + esc(r.lastPerson || '-') + (r.changed ? '<div>' + tag('official changed', 'pl') + '</div>' : '') + '</td>' +
        cell(r.count, 'c-n c-b') + cell(r.peopleCount, 'c-n') + relDays(r) + '</tr>';
    }));
  }
  // How a relationship stands, in a word and the colour of its tag.
  var REL_WORD = { live:['In contact', 'ok'], warm:['Cooling', 'po'], cold:['Gone quiet', 'no'] };
  function relDays(r) { return cell(r.days + ' days ago', 'c-day' + (r.state === 'cold' ? ' late' : '')); }

  function loadRelations() {
    ensureEmployees(function(){
      dsRender('rel-district', allDistrictList(), renderRelations);
    });
    renderRelations();
    if (_allMeetings) return;
    snapFetch('data/report.json', withTok(GAS_URL + '?action=getReportData'),
      function(res){
        _allMeetings = (res && res.meetings) ? res.meetings : [];
        renderRelations();
      },
      function(){ document.getElementById('rel-outcomes').innerHTML = failBox('Could not load stakeholder data'); });
  }
