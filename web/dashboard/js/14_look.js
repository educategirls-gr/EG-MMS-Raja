  // ── The look since 2027: what is drawn from the data ──────────
  // Colours, icons and buttons are css (web/shared/look.css and style.css), tags
  // and waiting boxes are in web/shared/look.js. Here are the pieces that need a
  // meeting or a number: the date tile, the greeting in the header, the ticket
  // and its stamp. Their words are written in English, and 13_hindi.js turns them into
  // Hindi on the screen like everywhere else, so nothing here asks the language.
  var _WEEKDAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  function todayTs() { var d = new Date(); d.setHours(0,0,0,0); return d.getTime(); }
  // '2026-12-27' from a date box, as '27 Dec 2026', which is how the server writes a day
  function shortDay(iso) {
    var p = (iso || '').split('-');
    return p.length === 3 ? parseInt(p[2], 10) + ' ' + _MON_NAMES[p[1] - 1] + ' ' + p[0] : '';
  }

  // The day of a meeting on a coloured tile. how: late, today, done, wait or off;
  // nothing for a day still to come.
  function dateTile(day, how) {
    var ts = toTs(day), d = new Date(ts);
    if (!ts) return '<div class="dtile off"><b>?</b></div>';
    return '<div class="dtile' + (how ? ' ' + how : '') + '"><b>' + d.getDate() + '</b><span>' + _MON_NAMES[d.getMonth()] +
           '</span><i>' + _WEEKDAYS[d.getDay()].slice(0, 3) + '</i></div>';
  }

  // ── Header: the greeting, and what is in hand ─────────────────
  // Counted from the lists Manage and My Meetings already have, so it costs no
  // call of its own; a number appears once its list has come. Painted again
  // whenever one of them changes.
  function paintHello() {
    var now = new Date(), y = now.getFullYear(), t = todayTs(), chips = '';
    var newYear = now.getMonth() === 0 && now.getDate() <= 7;
    var first = (SESSION.name || '').trim().replace(/^(dr|mr|mrs|ms|shri|smt)\b\.?\s*/i, '').split(/\s+/)[0];
    document.getElementById('hello').innerHTML = '<span>' + (newYear ? 'Happy New Year,' : 'Namaste,') + '</span> <b data-notr>' + esc(first) +
      '</b> &middot; <span>' + _WEEKDAYS[now.getDay()] + ', ' + now.getDate() + ' ' + _MONTHS[now.getMonth()] + '</span>';

    function chip(n, text, view, how) {
      return '<button type="button" class="chip' + (how ? ' ' + how : '') + '" onclick="showView(\'' + view + '\')"><b>' + n + '</b><span>' + text + '</span></button>';
    }
    var mine = _manageCache.data || readStoredManage(), done = _mymCache.data || storedList('mym'), late = 0;
    if (Array.isArray(mine)) {
      var open = openMeetings(mine);
      late = open.filter(function(m) { var ts = toTs(m.date); return ts && ts < t; }).length;
      chips += (late ? chip(late, 'Need action', 'manage', 'hot') : '') + chip(open.length - late, 'Coming up', 'manage');
    }
    if (Array.isArray(done)) chips += chip(heldThisMonth(done).length, 'Held this month', 'list', 'held');
    var left = Math.round((new Date(y + 1, 0, 1).getTime() - t) / 864e5);
    if (left <= 7) chips += '<span class="chip ny">' + (left === 1 ? (y + 1) + ' tomorrow' : left + ' days to ' + (y + 1)) + '</span>';
    document.getElementById('chips').innerHTML = chips;

    var badge = document.getElementById('late-badge');   // the same number on the phone's bar
    badge.textContent = late || '';
    badge.style.display = late ? '' : 'none';
  }

  // The bar at the bottom of a phone, and the low header Analytics has.
  function paintTabs(view) {
    var on = /^(create|manage|list|analytics)$/.test(view) ? view : 'more';
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function(b) {
      b.classList.toggle('on', b.getAttribute('data-v') === on);
    });
    document.getElementById('topbar').classList.toggle('slim', view === 'analytics');
  }

  // ── The ticket ────────────────────────────────────────────────
  // One meeting as a ticket: beside the plan form, filling in as it is written,
  // and in the success box with its stamp.
  //   m      { id, type, date, time, duration, name, post, district, purpose, tile }
  //   stamp  'PLANNED' or 'CONDUCTED'; without it the place for the stamp is shown
  function ticketHtml(m, stamp) {
    function row(label, html) { return '<div><dt>' + label + '</dt><dd>' + (html || '<span class="none">-</span>') + '</dd></div>'; }
    var time = esc(m.time) + (m.time && m.duration ? ' &middot; ' : '') + (m.duration ? '<span>' + esc(m.duration) + '</span>' : '');
    return '<div class="ticket' + (stamp ? ' go' : '') + '">' +
      '<div class="tk-a"><div class="tk-top"><small>' + (m.id ? esc(m.id) : 'Your meeting') + '</small><b>' + (m.type ? esc(m.type) : 'Fills in as you write') + '</b></div>' +
        '<div class="tk-mid">' + dateTile(m.date, m.tile) + '<div class="tk-who"><div class="tk-name' + (m.name ? '' : ' none') + '">' + (m.name ? esc(m.name) : 'Stakeholder') + '</div>' +
          '<div class="tk-post">' + esc(m.post) + '</div></div></div></div>' +
      '<div class="tk-b"><div class="tk-low"><dl>' + row('Time', time) + row('District', esc(m.district)) + row('Purpose', esc(m.purpose)) + '</dl>' +
        (stamp ? stampSvg(stamp) : '<div class="stamp-box"><span>The stamp comes when you save</span></div>') + '</div></div></div>';
  }
  // A rubber stamp: the state above, Educate Girls below, today's date and one
  // word across it. The noise in the filter makes the ink uneven. Each stamp has
  // its own ids, or one would borrow the filter of another that is hidden.
  var _stampNo = 0;
  function stampSvg(word) {
    var n = ++_stampNo, d = new Date(), day = d.getDate() + ' ' + _MON_NAMES[d.getMonth()].toUpperCase() + ' ' + d.getFullYear();
    return '<svg class="stamp" viewBox="0 0 160 160" aria-hidden="true"><defs>' +
      '<path id="stTop' + n + '" d="M26.5 80a53.5 53.5 0 0 1 107 0"/><path id="stLow' + n + '" d="M18 80a62 62 0 0 0 124 0"/>' +
      '<filter id="stInk' + n + '" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed="7" result="n"/>' +
        '<feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -8 5.7"/><feComposite in="SourceGraphic" operator="in"/></filter></defs>' +
      '<g filter="url(#stInk' + n + ')" fill="none" stroke="currentColor"><circle cx="80" cy="80" r="75" stroke-width="4.5"/><circle cx="80" cy="80" r="68.5" stroke-width="1.5"/><circle cx="80" cy="80" r="47" stroke-width="1.5"/>' +
        '<g fill="currentColor" stroke="none" font-weight="700" text-anchor="middle">' +
          '<text font-size="12.5" letter-spacing="2.2"><textPath href="#stTop' + n + '" startOffset="50%">' + esc(STATE_NAME.toUpperCase()) + '</textPath></text>' +
          '<text font-size="12.5" letter-spacing="1.5"><textPath href="#stLow' + n + '" startOffset="50%">EDUCATE GIRLS</textPath></text>' +
          '<text x="80" y="56" font-size="14" letter-spacing="1.5">' + esc(APP_SHORT) + '</text><text x="80" y="114" font-size="11.5">' + day + '</text></g>' +
        '<rect x="7" y="63" width="146" height="37" rx="5" fill="#fff" stroke-width="3.4"/>' +
        '<text class="stamp-word" x="80" y="88.5" text-anchor="middle" fill="currentColor" stroke="none">' + esc(word) + '</text></g></svg>';
  }

  // The plan form as it stands now, for the ticket.
  function planTicket() {
    var post = v('adhikariPost'), purpose = v('meetingPurpose');
    return { type: selectedMeetingType, date: shortDay(v('meetingDate')), time: getPickerTime('mt-h', 'mt-m', 'mt-ap'), duration: selectedDuration,
             name: v('adhikariName'), post: post === 'Other' ? v('otherPost') : post,
             district: v('plan-district'), purpose: purpose === 'Other' ? v('otherPurpose') : purpose };
  }
  // A meeting just recorded as held, for the ticket in the success box: the day
  // it was held (day is from the date box) and the time given for it. Without a
  // time, the planned one, but only if it was held on the planned day.
  function heldTicket(m, day, time) {
    var held = shortDay(day);
    return { id: m.meetingId, type: m.type, date: held, tile: 'done', time: time || (toTs(m.date) === toTs(held) ? m.meetingTime : ''),
             name: m.adhikariName, post: m.adhikariPost, district: m.district || ACTIVE_DISTRICT, purpose: m.purpose };
  }
  // Called wherever the form is filled by code; typing and choosing reach it by
  // the two listeners below.
  var _ticketNow = '';
  function paintPlanTicket() {
    var html = ticketHtml(planTicket());
    if (html === _ticketNow) return;
    _ticketNow = html;
    document.getElementById('plan-side').innerHTML = html;
  }
  ['input', 'change'].forEach(function(ev) { document.getElementById('view-create').addEventListener(ev, paintPlanTicket); });

  // Paper bits for a meeting that was held. Gone by themselves after a few seconds.
  function confetti() {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    var box = document.createElement('div'), colours = ['#E9742A','#F4B740','#0B9A8D','#D9536F','#FFFFFF'], html = '';
    for (var i = 0; i < 46; i++) {
      html += '<i style="left:' + (i * 2.2 + Math.random() * 2).toFixed(1) + '%;background:' + colours[i % 5] +
        ';--dx:' + Math.round(Math.random() * 120 - 60) + 'px;--rot:' + Math.round(300 + Math.random() * 700) + 'deg;animation-duration:' +
        (1.5 + Math.random() * 1.3).toFixed(2) + 's;animation-delay:' + (0.35 + Math.random() * 0.4).toFixed(2) + 's"></i>';
    }
    box.className = 'confetti';
    box.innerHTML = html;
    document.body.appendChild(box);
    setTimeout(function() { box.remove(); }, 3800);
  }
