  // ── The drawing in the header ─────────────────────────────────
  // This state's own: dusk over a fort and the dunes, camels, the palace of winds,
  // and kites from Christmas to Makar Sankranti, the big one with the new year on
  // it. A copy of GEMS for another state changes this one file.
  // sceneSvg() is the long one behind a header (#scene): 1200 x 220 with what
  // matters at the right, since the words stand at the left. A part with class
  // on-wide shows on a laptop, one with on-phone on a phone, where only the right
  // end is in view. duskSvg() is the tall one of the sign-in page (#dusk).
  var _DARK = '#33050B', _WALL = '#7C2019', _FORT = '#5E1012';
  function scNum(n) { return String(+n.toFixed(1)); }
  // a lit window with a pointed arch: foot x,y, half width w, height h
  function scWindow(x, y, w, h, glow) {
    return '<path d="M' + scNum(x - w) + ' ' + scNum(y) + 'V' + scNum(y - h * .55) + 'Q' + scNum(x - w) + ' ' + scNum(y - h * .92) + ' ' + scNum(x) + ' ' + scNum(y - h) +
      'Q' + scNum(x + w) + ' ' + scNum(y - h * .92) + ' ' + scNum(x + w) + ' ' + scNum(y - h * .55) + 'V' + scNum(y) + 'Z" fill="#FFD88F" opacity="' + glow + '"/>';
  }
  function scDome(x, y, r, colour) {
    return '<path d="M' + scNum(x - r) + ' ' + scNum(y) + 'C' + scNum(x - r * 1.15) + ' ' + scNum(y - r * .8) + ' ' + scNum(x - r * .5) + ' ' + scNum(y - r * 1.25) + ' ' + scNum(x) + ' ' + scNum(y - r * 1.75) +
      'C' + scNum(x + r * .5) + ' ' + scNum(y - r * 1.25) + ' ' + scNum(x + r * 1.15) + ' ' + scNum(y - r * .8) + ' ' + scNum(x + r) + ' ' + scNum(y) + 'Z" fill="' + colour + '"/>' +
      '<path d="M' + scNum(x) + ' ' + scNum(y - r * 1.7) + 'v-' + scNum(r * .8) + '" stroke="' + colour + '" stroke-width="1.4"/>';
  }
  // The palace of winds, storey by storey: 13, 13, 11, 7 and 3 windows wide.
  function scPalace(x, base, width) {
    var storeys = [13, 13, 11, 7, 3], c = width / 13, h = c * 1.62, y = base, s = '';
    storeys.forEach(function(n, t) {
      var w = n * c, left = x + (width - w) / 2, top = y - h, above = storeys[t + 1] || 0, i;
      if (above < n) for (i = 0; i < n; i++) {
        if (Math.min(i, n - 1 - i) < (n - above) / 2) s += scDome(left + c * (i + .5), top + 1, c * .4, _WALL);
      }
      s += '<rect x="' + scNum(left) + '" y="' + scNum(top) + '" width="' + scNum(w) + '" height="' + scNum(h + .5) + '" fill="url(#scWall)"/>';
      for (i = 0; i < n; i++) s += scWindow(left + c * (i + .5), y - h * .17, c * .27, h * .6, (i * 7 + t * 5) % 4 ? .95 : .3);
      s += '<rect x="' + scNum(left - 2) + '" y="' + scNum(top - 1) + '" width="' + scNum(w + 4) + '" height="2.2" fill="#E99A5C" opacity=".75"/>';
      y = top;
    });
    return s;
  }
  // The fort on its hill, far off.
  function scFort() {
    var s = '<g opacity=".62"><path d="M430 220C490 176 540 160 590 156L790 150C850 158 900 190 950 220Z" fill="' + _FORT + '"/>' +
      '<path d="M584 158V124h18v-6h8v6h8v-6h8v6h30v-14h14v-7h8v7h14v14h26v-6h8v6h8v-6h8v6h24v-9h16v9h20v34z" fill="' + _FORT + '"/>';
    [[610,118,7],[670,103,9],[742,118,7],[786,115,7]].forEach(function(d) { s += scDome(d[0], d[1], d[2], _FORT); });
    [600,626,655,690,715,745,775].forEach(function(x) { s += scWindow(x, 146, 2.6, 10, .55); });
    return s + '</g>';
  }
  function scCamel(x, y, k) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + k + ')"><path fill="' + _DARK + '" d="M1 12.5C3 9.5 6 7.5 9.5 7L12 4.5 12.8 7.6C15 9.5 15.5 12.5 16 16 17 21 19.5 23.5 23 23 25.5 17 28.5 10.5 33 10.2 37.5 10 40.5 16 43 20.5 47.5 21.5 51.5 24 52.3 29L54.5 37 53 37.3 51 31.5 50.5 38 51.5 48H48.8L47.3 39 45 34C40 35.8 33.5 35.6 29.5 34.2L28.3 40 28.5 48H25.8L25 40 23 33.5C17 31 13.5 26.5 12.2 21 11.4 17.5 10.8 15.5 9 15.2 6 15.2 3 15 1 12.5Z"/>' +
      '<path d="M27 14.5C30 8.5 36.5 8.5 40.5 15.5L38 19.5H29.5Z" fill="#E9742A"/><path d="M29.5 19.5H38" stroke="#F4B740" stroke-width="1.6"/></g>';
  }
  function scKite(x, y, k, light, dark, turn, sway, year) {
    return '<g transform="translate(' + x + ' ' + y + ') rotate(' + turn + ') scale(' + k + ')"><g class="kite ' + sway + '">' +
      '<path d="M0 34C5 44-6 52 0 62S5 78-2 86" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.2"/>' +
      '<path d="M0-20 17 0 0 24-17 0Z" fill="' + light + '"/><path d="M0-20 17 0 0 0Z M0 24-17 0 0 0Z" fill="' + dark + '"/><path d="M-5 24H5L0 33Z" fill="' + light + '"/>' +
      (year ? '<text x="0" y="5" text-anchor="middle" font-size="11.5" font-weight="800" fill="#FFE9B8" transform="rotate(' + -turn / 2 + ')">' + year + '</text>' : '') + '</g></g>';
  }
  // What the calendar says: the year on the big kite, and whether kites fly.
  function scSeason() {
    var now = new Date(), m = now.getMonth(), d = now.getDate();
    return { year: now.getFullYear() + (m === 11 ? 1 : 0), kites: (m === 11 && d >= 25) || (m === 0 && d <= 15) };
  }
  var _SC_DEFS = '<defs><linearGradient id="scWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A33A25"/><stop offset="1" stop-color="' + _WALL + '"/></linearGradient>' +
    '<radialGradient id="scSun"><stop offset="0" stop-color="#FFE3A3" stop-opacity=".75"/><stop offset="1" stop-color="#FFC562" stop-opacity="0"/></radialGradient></defs>';
  function scSun(x, y, r) { return '<circle cx="' + x + '" cy="' + y + '" r="' + r * 3 + '" fill="url(#scSun)"/><circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#FFE2A0"/>'; }

  function sceneSvg() {
    var t = scSeason();
    // The sand runs far past both ends: a wide screen or a short header shows more than 1200.
    return '<svg viewBox="0 0 1200 220">' + _SC_DEFS +
      '<g class="on-wide">' + scSun(925, 132, 46) + '</g><g class="on-phone">' + scSun(1086, 112, 66) + '</g>' +
      '<path d="M-3000 220V190H0C160 160 300 172 470 186S820 150 1000 170 1150 160 1200 152H3000V220Z" fill="#8E2316" opacity=".5"/>' + scFort() +
      (t.kites ? '<g class="on-wide">' + scKite(1140, 46, 1.35, '#0B7A70', '#0A655D', 10, 'b', t.year) + scKite(838, 62, .6, '#D9536F', '#F08BA0', -16, 'c') + scKite(985, 48, .46, '#F4B740', '#FFE09A', 8, '') + '</g>' +
               '<g class="on-phone">' + scKite(1158, 44, 1.45, '#0B7A70', '#0A655D', 8, 'b', t.year) + scKite(1040, 50, .52, '#D9536F', '#F08BA0', -14, 'c') + '</g>' : '') +
      scPalace(1002, 206, 176) +
      '<path d="M-3000 220V206H0C140 186 260 200 420 206 600 212 690 182 830 186 960 190 1080 206 1200 198H3000V220Z" fill="' + _DARK + '"/>' +
      '<g class="on-wide">' + scCamel(748, 146, .92) + scCamel(812, 147.5, .8) + scCamel(866, 151, .68) + '</g></svg>';
  }

  // 700 x 900, held at its foot: a low window above the form on a phone shows the
  // palace and the sand, a tall one more and more of the sky.
  function duskSvg() {
    var t = scSeason();
    return '<svg viewBox="0 0 700 900" preserveAspectRatio="xMidYMax slice">' + _SC_DEFS + scSun(478, 596, 112) +
      '<g transform="translate(-400 566)">' + scFort() + '</g>' +
      '<path d="M-900 900V776H0C120 742 260 752 380 772S600 760 700 742H1600V900Z" fill="#8E2316" opacity=".55"/>' +
      (t.kites ? scKite(586, 392, 2.3, '#0B7A70', '#0A655D', 10, 'b', t.year) + scKite(400, 470, .95, '#D9536F', '#F08BA0', -16, 'c') + scKite(640, 210, .8, '#F4B740', '#FFE09A', 8, '') : '') +
      scPalace(352, 818, 306) +
      '<path d="M-900 900V806H0C90 782 180 792 300 812S560 826 700 798H1600V900Z" fill="' + _DARK + '"/>' +
      scCamel(48, 706, 1.95) + scCamel(168, 716, 1.6) + scCamel(262, 733, 1.3) + '</svg>';
  }

  [['scene', sceneSvg], ['dusk', duskSvg]].forEach(function(p) {
    var box = document.getElementById(p[0]);
    if (box) box.innerHTML = p[1]();
  });
