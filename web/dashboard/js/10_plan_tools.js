  // ── Plan draft ────────────────────────────────────────────
  // The conduct form has kept what you typed since the day the front door
  // started dropping requests. The plan form never did, so an interruption
  // halfway through, a phone locking, or a tab closing lost the lot, and the
  // second attempt is always shorter than the first. Same approach as
  // saveConductDraft, one form so one key.
  //
  // Attached files are deliberately not kept, for the same reason photos are
  // not: they do not fit in browser storage. The restore line says so.
  var _PLAN_FIELDS = ['plan-district','meetingDate','mt-h','mt-m','mt-ap',
                      'stakeholderType','adhikariPost','otherPost','adhikariName','adhikariBlock',
                      'meetingPurpose','otherPurpose','meetingAgenda',
                      'colleagueName','colleaguePost'];

  function planDraftKey() {
    return 'eg_plan_draft_' + ((SESSION && SESSION.email) || '');
  }
  function planDraftNote(html) {
    var el = document.getElementById('plan-draft-note');
    if (!el) return;
    el.innerHTML = html || '';
    el.style.display = html ? 'block' : 'none';
  }
  function savePlanDraft() {
    if (EDIT_MID) return;   // an edit is not a new plan to keep
    var d = {};
    _PLAN_FIELDS.forEach(function(id){ var el = document.getElementById(id); if (el) d[id] = el.value; });
    d._type = selectedMeetingType;
    d._dur  = selectedDuration;
    // The date defaults to today on its own, so it does not count as something
    // worth keeping. Without this every visit to the form would leave a draft.
    var any = _PLAN_FIELDS.some(function(id){
      return id !== 'meetingDate' && (d[id] || '').toString().trim();
    }) || d._type || d._dur;
    try {
      if (any) {
        localStorage.setItem(planDraftKey(), JSON.stringify(d));
        planDraftNote('<div style="margin-top:10px;font-size:11.5px;color:#6B7280;text-align:right;">' +
          'Kept on this phone, so you can come back to it. ' +
          '<a href="#" onclick="discardPlanDraft();return false;" style="color:#7B1010;font-weight:600;">Discard</a></div>');
      } else {
        localStorage.removeItem(planDraftKey());
        planDraftNote('');
      }
    } catch (e) {}
  }
  function clearPlanDraft() {
    try { localStorage.removeItem(planDraftKey()); } catch (e) {}
    planDraftNote('');
  }
  function discardPlanDraft() {
    clearPlanDraft();
    resetForm();
    showToast('Draft discarded.');
  }
  // Called once the dropdowns hold their options: setting a select before its
  // options exist does nothing at all, silently.
  function restorePlanDraft() {
    var d = null;
    try { d = JSON.parse(localStorage.getItem(planDraftKey()) || 'null'); } catch (e) { d = null; }
    if (!d) return;
    fillPlanForm(d);
    planDraftNote('<div style="margin-top:10px;font-size:12px;line-height:1.5;color:#1E40AF;' +
      'background:#EFF6FF;border:1px solid #BFDBFE;border-radius:8px;padding:9px 11px;">' +
      'Picked up where you left off. Any files you had attached need choosing again. ' +
      '<a href="#" onclick="discardPlanDraft();return false;" style="color:#7B1010;font-weight:600;">Start fresh</a></div>');
  }
  // The plan form filled from a draft, or from a meeting being edited.
  function fillPlanForm(d) {
    function put(id) { var el = document.getElementById(id); if (el && d[id]) el.value = d[id]; }

    put('plan-district');
    if (typeof refreshBlockOptions === 'function') refreshBlockOptions();
    put('adhikariBlock');
    put('meetingDate'); put('mt-h'); put('mt-m'); put('mt-ap');
    // onPostChange clears the Other box whenever the post is not Other, so the
    // post has to be settled before the Other box is filled. Same for purpose.
    put('stakeholderType');
    put('adhikariPost');    onPostChange();    put('otherPost');
    put('meetingPurpose');  onPurposeChange(); put('otherPurpose');
    put('adhikariName'); put('meetingAgenda');
    put('colleagueName'); put('colleaguePost');

    if (d._type) {
      // A draft from before the types were merged (6 Oct 2026) comes back as Group/Joint.
      if (/^(Group Meeting|Joint Visit|Dept\. Review)$/.test(d._type)) d._type = 'Group/Joint Meeting';
      var tc = document.querySelector('.mtg-type-card[data-val="' + d._type + '"]');
      if (tc) { selectedMeetingType = d._type; tc.classList.add('selected'); }
    }
    if (d._dur) {
      selectedDuration = d._dur;
      var db = document.querySelector('.dur-btn[data-val="' + d._dur + '"]');
      if (db) db.classList.add('selected');
    }

    // Nothing above fires an input event, so anything that listens for one has
    // to be nudged by hand.
    if (typeof paintAllCharNotes === 'function') paintAllCharNotes();
    if (typeof paintMetLine === 'function') paintMetLine();
  }

  // ── Edit a meeting not yet held (12 Oct 2026) ─────────────────
  // The plan form, filled with the meeting; Save sends updateMeeting. Files
  // already attached stay as they are, so the documents box is hidden.
  var EDIT_MID = '';
  function hasOption(sel, val) {
    return !!sel && Array.prototype.some.call(sel.options, function(o) { return o.value === val; });
  }
  function draftFromMeeting(m) {
    var d = { 'plan-district': m.district, adhikariBlock: m.adhikariBlock, stakeholderType: m.department,
              adhikariName: m.adhikariName, meetingAgenda: m.agenda,
              colleagueName: m.colleagueName, colleaguePost: m.colleaguePost, _type: m.type, _dur: m.duration };
    var ts = toTs(m.date); if (ts) d.meetingDate = dayStr(new Date(ts));
    var tm = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(m.meetingTime || '');
    if (tm) { d['mt-h'] = String(parseInt(tm[1], 10)); d['mt-m'] = tm[2]; d['mt-ap'] = tm[3].toUpperCase(); }
    if (hasOption(document.getElementById('adhikariPost'), m.adhikariPost)) d.adhikariPost = m.adhikariPost;
    else if (m.adhikariPost) { d.adhikariPost = 'Other'; d.otherPost = m.adhikariPost; }
    if (hasOption(document.getElementById('meetingPurpose'), m.purpose)) d.meetingPurpose = m.purpose;
    else if (m.purpose) { d.meetingPurpose = 'Other'; d.otherPurpose = m.purpose; }
    return d;
  }
  function editMeetingRow() {
    var m = _manageMeetings[MODAL_IDX];
    if (!m) return;
    closeActionModal();
    showView('create');
    EDIT_MID = m.meetingId;
    resetForm(true);
    var pd = document.getElementById('plan-district');
    if (pd && m.district && !hasOption(pd, m.district)) {   // a district not in this person's list still shows
      var o = document.createElement('option'); o.value = o.textContent = m.district; pd.appendChild(o);
    }
    fillPlanForm(draftFromMeeting(m));
    planDraftNote('');
    document.getElementById('edit-mid').textContent = m.meetingId + ' (' + m.adhikariName + ', ' + m.date + ')';
    document.getElementById('edit-banner').style.display = '';
    var dr = document.getElementById('docs-row'); if (dr) dr.style.display = 'none';
    document.getElementById('btn-submit').textContent = 'Save Changes';
    document.getElementById('topbar-title').textContent = 'Edit Meeting';
    var _mc = document.querySelector('.main-content'); if (_mc) _mc.scrollTop = 0;
  }
  function exitEdit() {
    EDIT_MID = '';
    document.getElementById('edit-banner').style.display = 'none';
    var dr = document.getElementById('docs-row'); if (dr) dr.style.display = '';
    document.getElementById('btn-submit').textContent = 'Save Meeting Plan';
    resetForm(true);
    restorePlanDraft();
  }
  function cancelEdit() { exitEdit(); showView('manage'); }
  function doUpdateMeeting(data) {
    gasPost('updateMeeting', data, function(res) {
      loading(false);
      if (res.success) {
        invalidateFrontCache();
        exitEdit();
        showView('manage');
        loadManageMeetings(true);
        showToast('Meeting updated.');
      } else if (res.message === 'ACCESS_REVOKED') {
        forceLogout('Your access has been revoked.');
      } else {
        err('Error: ' + res.message);
      }
    }, function(e) { loading(false); err('Error: ' + e.message); });
  }
  function bindPlanDraft() {
    _PLAN_FIELDS.forEach(function(id) {
      var el = document.getElementById(id);
      if (!el || el.dataset.pdBound) return;
      el.dataset.pdBound = '1';
      el.addEventListener('input',  savePlanDraft);
      el.addEventListener('change', savePlanDraft);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindPlanDraft);
  else bindPlanDraft();

  // ── Last met ───────────────────────────────────────────────
  // One line under the stakeholder fields saying when this office, or this
  // person, was last met and about what. The history arrives with the form, so
  // the line appears the instant a post is picked, with nothing to wait for.
  //
  // The name box is free text and officers write the same officer several
  // ways. These are the rules the Stakeholders page already proved on this
  // data, copied rather than reinvented, each needing the surname to match
  // exactly. An edit-distance rule was tried there and REMOVED, because it
  // cannot tell Dileep from Dilip (one officer) apart from Amit and Ajit (two).
  // Do not add one here either. When the name is not a confident match the
  // line falls back to the post, which does not depend on spelling at all.
  var _metBefore = [];

  function mbStrip(s) {
    return String(s == null ? '' : s).replace(/\(.*?\)/g, ' ')
      .replace(/\b(ias|ips|pcs|sir|mam|madam|maam)\b/gi, ' ').trim();
  }
  function mbWords(s) {
    return mbStrip(s).toLowerCase()
      .replace(/\b(shri|smt|mr|mrs|ms|dr|sir|madam|maam|ji)\b/g, ' ')
      .replace(/[^a-z\u0900-\u097F\s.]/g, ' ')
      .split(/[\s.]+/).filter(Boolean);
  }
  function mbNorm(s) {
    return mbStrip(s).toLowerCase()
      .replace(/\b(shri|smt|mr|mrs|ms|dr|sir|madam|maam|ji)\b/g, '')
      .replace(/[^a-z0-9\u0900-\u097F]/g, '').trim();
  }
  // "BEO Sir" is a post, not a person, and a pasted attendee list is nobody.
  function mbJunk(s) {
    var t = String(s == null ? '' : s).trim();
    if (!t || t.length > 45 || (t.match(/,/g) || []).length >= 2) return true;
    var bare = mbWords(t).join('');
    if (bare.length < 3) return true;
    if (/^(test|testing|demo|sample|dummy|abc|xyz|na|none|nil)[0-9]*$/.test(bare)) return true;
    return /^(beo|bsa|absa|arp|brc|crc|dm|cdo|dc|dios|dfo|cbeo|acbeo|peeo|ueeo|cdpo|bdo|deo|cdeo|adpc|sdm|adm|ceo|vdo|sarpanch|principal|officer|teacher)$/.test(bare);
  }
  // "K.K Singh" and "Shri Krishna Kant Singh", but only when one side really is
  // abbreviated, or Ram Kumar Singh and Rajesh Kamal Singh would merge.
  function mbSameInitials(a, b) {
    var wa = mbWords(a), wb = mbWords(b);
    if (wa.length < 2 || wb.length < 2) return false;
    if (!wa.some(function(w){ return w.length === 1; }) &&
        !wb.some(function(w){ return w.length === 1; })) return false;
    if (wa[wa.length - 1] !== wb[wb.length - 1]) return false;
    return wa.map(function(w){ return w.charAt(0); }).join('') ===
           wb.map(function(w){ return w.charAt(0); }).join('');
  }
  // "Ashok Kumar Tripathi" and "ASHOK TRIPATHI": a middle name dropped.
  function mbSameDropped(a, b) {
    var wa = mbWords(a), wb = mbWords(b);
    if (wa.length < 2 || wb.length < 2 || wa.length === wb.length) return false;
    if (wa[0] !== wb[0] || wa[wa.length-1] !== wb[wb.length-1]) return false;
    var sh = wa.length < wb.length ? wa : wb, lg = wa.length < wb.length ? wb : wa;
    return sh.every(function(w){ return lg.indexOf(w) >= 0; });
  }
  // Fixed spelling habits when a Hindi name is written in English.
  function mbTranslit(s) {
    return mbWords(s).map(function(w){ return w.replace(/(a|e)y$/, 'e'); }).join('')
      .replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/(.)\1+/g, '$1');
  }
  function mbSamePerson(a, b) {
    if (mbJunk(a) || mbJunk(b)) return false;
    var na = mbNorm(a), nb = mbNorm(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    if (na.indexOf(nb) === 0 || nb.indexOf(na) === 0) return true;
    if (mbSameInitials(a, b) || mbSameDropped(a, b)) return true;
    var ta = mbTranslit(a);
    return ta.length >= 5 && ta === mbTranslit(b);
  }

  function mbDistrict() {
    var sel = document.getElementById('plan-district');
    if (sel && sel.value) return sel.value;
    return ACTIVE_DISTRICT || '';
  }
  function mbPost() {
    var p = (document.getElementById('adhikariPost') || {}).value || '';
    if (p === 'Other') p = (document.getElementById('otherPost') || {}).value || '';
    return p.trim();
  }
  function mbAbout(r) { return r.purpose ? ', about ' + esc(r.purpose) : ''; }

  // The one place that answers "when was this last met". Shared by the line on
  // the plan form and the column in Manage Meetings, so the two can never
  // disagree. Returns null when the history is unknown, which is not the same
  // as knowing there is none: an older server build that does not send the
  // list looks identical from here to a district nobody has visited, and
  // "first meeting" would then be a claim rather than a fact.
  function mbLookup(district, post, name) {
    if (!_metBefore.length || !post) return null;
    var dist = mbNorm(district);
    var here = _metBefore.filter(function(r){ return mbNorm(r.dist) === dist; });

    // The person first, because that is the more useful answer when it is true.
    if (name && !mbJunk(name)) {
      for (var i = 0; i < here.length; i++) {
        if (mbSamePerson(here[i].name, name)) return { rec: here[i], byPerson: true };
      }
    }
    // Otherwise the office, which does not depend on how a name was spelt.
    var pn = mbNorm(post), best = null;
    for (var j = 0; j < here.length; j++) {
      if (mbNorm(here[j].post) !== pn) continue;
      if (!best || here[j].ts > best.ts) best = here[j];
    }
    if (!best) return { rec: null, byPerson: false, first: true };
    var moved = !!(name && !mbJunk(name) && !mbSamePerson(best.name, name));
    return { rec: best, byPerson: false, moved: moved };
  }

  // When this office was last met, on the row itself. Prep gives the full
  // picture but costs a tap and a model call; this is the glance.
  function mbCell(m) {
    var got = mbLookup(m.district, m.adhikariPost, m.adhikariName);
    if (!got) return '';
    if (got.byPerson) {
      return '<br><small style="color:#6B7280;font-size:10px;">Last met ' + esc(got.rec.date) + '</small>';
    }
    if (got.first) {
      return '<br><small style="color:#166534;font-size:10px;">First meeting with this office</small>';
    }
    if (got.moved) {
      return '<br><small style="color:#92400E;font-size:10px;">Office last met ' + esc(got.rec.date) +
             ', with ' + esc(got.rec.name) + '</small>';
    }
    return '<br><small style="color:#6B7280;font-size:10px;">Office last met ' + esc(got.rec.date) + '</small>';
  }

  function paintMetLine() {
    var box = document.getElementById('met-line');
    if (!box) return;
    var post = mbPost();
    var name = ((document.getElementById('adhikariName') || {}).value || '').trim();
    box.className = 'met-line';
    if (!post) { box.innerHTML = ''; return; }

    var got = mbLookup(mbDistrict(), post, name);
    if (!got) { box.innerHTML = ''; return; }

    // Hindi word order differs, so the Hindi line is written whole rather than
    // translated a piece at a time. setLang repaints this line on a switch.
    if (typeof hiOn === 'function' && hiOn()) {
      var hAbout = function(r){ return r.purpose ? ', विषय: ' + esc(r.purpose) : ''; };
      if (got.byPerson) {
        box.innerHTML = '<b>' + esc(got.rec.name) + '</b> से अंतिम बैठक: <b>' + esc(got.rec.date) + '</b>' + hAbout(got.rec) + '।';
        box.className = 'met-line on';
      } else if (!got.rec) {
        box.innerHTML = '<b>' + esc(post) + '</b>: ' + esc(mbDistrict() || 'इस जिले') +
                        ' में अभी तक कोई बैठक दर्ज नहीं है। यह पहली बैठक है।';
        box.className = 'met-line on new';
      } else if (got.moved) {
        box.innerHTML = '<b>' + esc(post) + '</b> से अंतिम बैठक: <b>' + esc(got.rec.date) + '</b>, <b>' +
                        esc(got.rec.name) + '</b> के साथ' + hAbout(got.rec) +
                        '। यहाँ नाम भिन्न है, अतः या तो स्थानांतरण हुआ है या उसी अधिकारी का नाम दूसरे ढंग से लिखा गया है।';
        box.className = 'met-line on warn';
      } else {
        box.innerHTML = '<b>' + esc(post) + '</b> से अंतिम बैठक: <b>' + esc(got.rec.date) + '</b>, ' +
                        esc(got.rec.name) + ' के साथ' + hAbout(got.rec) + '।';
        box.className = 'met-line on';
      }
      return;
    }

    if (got.byPerson) {
      box.innerHTML = 'You last met <b>' + esc(got.rec.name) + '</b> on <b>' +
                      esc(got.rec.date) + '</b>' + mbAbout(got.rec) + '.';
      box.className = 'met-line on';
      return;
    }
    var best = got.rec;
    if (!best) {
      box.innerHTML = '<b>' + esc(post) + '</b>: no meeting recorded in ' +
                      esc(mbDistrict() || 'this district') + ' yet. This is the first.';
      box.className = 'met-line on new';
      return;
    }
    // Same office, a different person. Either a transfer, or a name spelt in a
    // way the rules could not join up. Both are worth a second look, so it says
    // what it found rather than claiming which one it is.
    if (got.moved) {
      box.innerHTML = '<b>' + esc(post) + '</b> was last met on <b>' + esc(best.date) +
                      '</b> with <b>' + esc(best.name) + '</b>' + mbAbout(best) +
                      '. A different name here, so either a transfer or the same officer written another way.';
      box.className = 'met-line on warn';
      return;
    }
    box.innerHTML = '<b>' + esc(post) + '</b> was last met on <b>' + esc(best.date) +
                    '</b>, with ' + esc(best.name) + mbAbout(best) + '.';
    box.className = 'met-line on';
  }

  function bindMetLine() {
    ['adhikariPost','adhikariName','otherPost','plan-district'].forEach(function(id) {
      var el = document.getElementById(id);
      if (!el || el.dataset.mbBound) return;
      el.dataset.mbBound = '1';
      el.addEventListener('change', paintMetLine);
      el.addEventListener('input',  paintMetLine);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindMetLine);
  else bindMetLine();

  // ── Type-ahead ──────────────────────────────────────────────
  // Shows the rest of the phrase in grey while you type. Tab takes it, or tap
  // the pill on a phone, where there is no Tab key. Carry on typing and it
  // just changes.
  //
  // The phrases live here in the page and not on the server. The Apps Script
  // front door takes 3 to 17 seconds even for a request that runs no code, and
  // a suggestion has to be on screen while the finger is still moving. Nothing
  // fetched could ever arrive in time, so there is no point pretending.
  //
  // They are deliberately short joining phrases, not finished sentences. 26
  // notes in the sheet are already word-for-word copies of each other, and a
  // list that could write a whole note in four Tab presses would make that
  // worse, not better. These give the shape of the sentence; the officer still
  // has to say what actually happened.
  var SUGGEST_PHRASES = [
    // Hinglish, which is how most of these notes are actually written
    'ne kaha ki ', 'ne bataya ki ', 'ne aashwasan diya ', 'ne sahmati di ',
    'ne nirdesh diye ', 'ne anurodh kiya ', 'ne mana kar diya', 'ne swikar kiya',
    'charcha ki gayi ', 'baithak me ', 'agli baithak ', 'block wise ',
    'data share karne ', 'suchi uplabdh karane ', 'sahyog ka aashwasan ',
    'samasya ke bare me ', 'samadhan ke liye ', 'karyawahi ki jayegi',
    'nirikshan kiya ', 'samiksha ki gayi ', 'prastut kiya gaya ',
    'jankari di gayi ', 'abhi tak nahi ', 'pending hai', 'purn ho gaya',
    'adhikari ne ', 'vidyalaya me ', 'naamankan ', 'upasthiti ',
    'shiksha ki gunvatta ', 'anumati mil gayi', 'anumati pending hai',
    'tak de denge', 'tak bhej denge', 'ke liye samay manga ',
    // Devanagari
    'ने कहा कि ', 'ने बताया कि ', 'ने आश्वासन दिया ', 'ने सहमति दी ',
    'ने निर्देश दिए ', 'ने अनुरोध किया ', 'चर्चा की गई ', 'बैठक में ',
    'अगली बैठक ', 'ब्लॉक वार ', 'डेटा साझा करने ', 'सूची उपलब्ध कराने ',
    'सहयोग का आश्वासन ', 'समस्या के बारे में ', 'समाधान के लिए ',
    'कार्यवाही की जाएगी', 'निरीक्षण किया ', 'समीक्षा की गई ', 'जानकारी दी गई ',
    'प्रगति की समीक्षा ', 'नामांकन ', 'उपस्थिति ', 'विद्यालय में ',
    'अनुमति मिल गई', 'अभी तक नहीं ', 'मुख्य ब्लॉक शिक्षा अधिकारी', 'मुख्य जिला शिक्षा अधिकारी',
    // English
    'was discussed with ', 'agreed to share ', 'agreed to provide ',
    'requested us to ', 'asked us to ', 'assured that ', 'confirmed that ',
    'will be shared by ', 'block wise data', 'district level ',
    'a follow up meeting ', 'permission was granted for ', 'permission is pending',
    'no commitment was made', 'no decision was taken', 'instructions were issued to ',
    'the matter was referred to ', 'enrollment progress ', 'out of school girls ',
    'attendance of girls ', 'the list will be verified', 'we presented the ',
    'support was sought for ', 'the data was handed over', 'is still pending',
    'Chief Block Education Officer', 'District Education Officer', 'District Collector',
    'Child Development Project Officer', 'Samagra Shiksha ', 'Panchayat Samiti ', 'prerak '
  ];

  // Single words are finished too, built from the same phrases so there is only
  // one list to keep in step. Typing "aashw" gets "asan" even though no phrase
  // starts with it, because the word sits in the middle of several.
  var SUGGEST_WORDS = (function() {
    var seen = {}, out = [];
    for (var i = 0; i < SUGGEST_PHRASES.length; i++) {
      var parts = SUGGEST_PHRASES[i].split(' ');
      for (var j = 0; j < parts.length; j++) {
        var w = parts[j], k = w.toLowerCase();
        if (w.length >= 5 && !seen[k]) { seen[k] = 1; out.push(w); }
      }
    }
    return out;
  })();

  // The longest run of what was just typed that starts one of the phrases wins,
  // so more context beats less. It has to begin at a word boundary, otherwise
  // "kaashwasan" would get completed from inside the word.
  var SUGGEST_MIN = 3;
  function suggestFor(text) {
    var tail = text.slice(-60);
    if (!tail) return '';
    var starts = [0];
    for (var c = 0; c < tail.length - 1; c++) {
      if (tail.charAt(c) === ' ' || tail.charAt(c) === '\n') starts.push(c + 1);
    }
    for (var k = 0; k < starts.length; k++) {      // earliest start = longest run
      var run = tail.slice(starts[k]);
      if (run.length < SUGGEST_MIN) break;
      var low = run.toLowerCase();
      for (var i = 0; i < SUGGEST_PHRASES.length; i++) {
        var ph = SUGGEST_PHRASES[i];
        if (ph.length > run.length && ph.toLowerCase().indexOf(low) === 0) {
          return ph.slice(run.length);
        }
      }
    }
    // No phrase fits, so try to finish just the word being typed.
    var cut  = Math.max(tail.lastIndexOf(' '), tail.lastIndexOf('\n'));
    var word = tail.slice(cut + 1);
    if (word.length >= SUGGEST_MIN) {
      var lw = word.toLowerCase();
      for (var m = 0; m < SUGGEST_WORDS.length; m++) {
        var cand = SUGGEST_WORDS[m];
        if (cand.length > word.length && cand.toLowerCase().indexOf(lw) === 0) {
          return cand.slice(word.length);
        }
      }
    }
    return '';
  }

  // Copy the metrics that decide where a character lands, so the grey text sits
  // exactly where the typed text would have carried on.
  var GHOST_COPY = ['fontFamily','fontSize','fontWeight','fontStyle','letterSpacing',
                    'lineHeight','textIndent','paddingTop','paddingRight',
                    'paddingBottom','paddingLeft','borderTopWidth','borderRightWidth',
                    'borderBottomWidth','borderLeftWidth'];

  function taSetup(ta) {
    if (ta.dataset.taBound) return;
    ta.dataset.taBound = '1';

    var wrap = document.createElement('div');
    wrap.className = 'ta-wrap';
    ta.parentNode.insertBefore(wrap, ta);
    wrap.appendChild(ta);

    var ghost = document.createElement('div');
    ghost.className = 'ta-ghost';
    wrap.appendChild(ghost);

    var bar  = document.createElement('div');
    bar.className = 'ta-bar';
    var take = document.createElement('button');
    take.type = 'button'; take.className = 'ta-take';
    var key  = document.createElement('span');
    key.className = 'ta-key'; key.textContent = 'or press Tab';
    bar.appendChild(take); bar.appendChild(key);
    wrap.appendChild(bar);

    var live = '', off = false;

    function paint() {
      if (off || document.activeElement !== ta) return hide();
      var v = ta.value;
      // Only while the cursor is at the very end. Anywhere else the grey text
      // would appear somewhere the typing is not going.
      if (ta.selectionStart !== v.length || ta.selectionEnd !== v.length) return hide();
      var sug = suggestFor(v);
      if (!sug) return hide();

      live = sug;
      var cs = getComputedStyle(ta);
      for (var i = 0; i < GHOST_COPY.length; i++) ghost.style[GHOST_COPY[i]] = cs[GHOST_COPY[i]];
      ghost.style.borderStyle = 'solid';
      ghost.style.borderColor = 'transparent';
      ghost.style.width  = ta.offsetWidth + 'px';
      ghost.style.height = ta.offsetHeight + 'px';
      ghost.textContent = v;
      var tail = document.createElement('i');
      tail.textContent = sug;
      ghost.appendChild(tail);
      ghost.scrollTop = ta.scrollTop;

      take.textContent = sug.length > 28 ? sug.slice(0, 27) + '…' : sug;
      bar.classList.add('on');
    }
    function hide() {
      live = ''; ghost.textContent = ''; bar.classList.remove('on');
    }
    function accept() {
      if (!live) return;
      ta.value += live;
      hide();
      ta.focus();
      ta.selectionStart = ta.selectionEnd = ta.value.length;
      // Let the character counter and the draft saver see it as ordinary typing.
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      paint();
    }

    ta.addEventListener('input',  function(){ off = false; paint(); });
    ta.addEventListener('click',  paint);
    ta.addEventListener('scroll', function(){ ghost.scrollTop = ta.scrollTop; });
    // The delay lets a tap on the pill land before the box is emptied. It has
    // to re-check focus when it fires: tapping the pill puts the cursor back,
    // and without this the hide that the blur queued lands afterwards and
    // wipes the next suggestion.
    ta.addEventListener('blur', function(){
      setTimeout(function(){ if (document.activeElement !== ta) hide(); }, 150);
    });
    ta.addEventListener('keydown', function(e) {
      if (e.key === 'Tab' && live && !e.shiftKey) { e.preventDefault(); accept(); }
      // Escape drops it until the next keystroke, rather than for good.
      else if (e.key === 'Escape' && live) { e.stopPropagation(); off = true; hide(); }
    });
    // Keep the cursor in the box when the pill is pressed. Touch fires
    // pointerdown, not mousedown, so both are stopped.
    function holdFocus(e){ e.preventDefault(); }
    take.addEventListener('mousedown',   holdFocus);
    take.addEventListener('pointerdown', holdFocus);
    take.addEventListener('click', accept);
  }

  var SUGGEST_FIELDS = ['c-kp-what','c-kp-said','c-kp-next','meetingAgenda'];
  function bindTypeAhead() {
    for (var i = 0; i < SUGGEST_FIELDS.length; i++) {
      var ta = document.getElementById(SUGGEST_FIELDS[i]);
      if (ta) taSetup(ta);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindTypeAhead);
  else bindTypeAhead();
