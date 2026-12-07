// ------------------------------------------------------------
//  ZONE ALL MEETINGS - for Zone Meetings view (Zone role)
//  A zone spans multiple districts; show every meeting whose
//  district belongs to this zone (mapping comes from Employee_DB).
// ------------------------------------------------------------
// ------------------------------------------------------------
//  ZONE STRUCTURE - fixed org mapping: Zone → Admin Districts.
//  A meeting/employee's zone is derived from its (admin) district;
//  space/case differences are normalised (e.g. "SAWAI MADHOPUR" == "SAWAIMADHOPUR").
// ------------------------------------------------------------
// Rajasthan has no zones (decided 1 Oct 2026): a District Operation Lead with
// several districts holds them through Additional Districts instead. The code
// still lists districts by zone, so one group holds every district with EG
// staff. Nobody has the Zone role, so it is a list and never anyone's scope.
// Same spellings as Employee_DB. Change docs/dashboard.html too.
var ZONE_DISTRICTS = {
  'RAJASTHAN': ['BALOTRA','BANSWARA','BARAN','JAISALMER','JALORE','JHALAWAR','JODHPUR',
                'NAGAUR','PALI','RAJSAMAND','SALUMBAR','SIROHI','UDAIPUR']
};
// State-level place with no district team (the state office), selectable by
// everyone when planning a meeting, and shown as "State" in the reports.
var STATE_EXTRA_DISTRICTS = ['JAIPUR'];
// The same district written two ways in different sheets maps to one name
// here. normDist_ is only ever a comparison and cache key, never shown or
// written, so an alias changes which names match and nothing else. Add a
// pair only when two spellings of one district actually turn up.
// The official record (12 Oct 2026) writes Balotra and Jalore; the sheet had
// BALOTARA and JALOR, so rows written before still match.
var DISTRICT_ALIASES = { 'BALOTARA': 'BALOTRA', 'JALOR': 'JALORE' };

// All 41 districts of Rajasthan and their 425 blocks, from the official record
// Alok gave on 12 Oct 2026 (Rajasthan_District_Block_List_Short.xlsx). These
// names are final: new meetings are saved under them, State users can plan a
// meeting in any of them, and the Stakeholder Block list is the chosen
// district's blocks from here. Written in capitals like every district here.
var RJ_DISTRICT_BLOCKS = {
  'AJMER': ['AJMER','ARAIN','BHINAY','KEKRI','KISHANGARH','NASIRABAD','PEESANGAN','PUSHKAR','ROOPANGARH',
            'SARWAR','SAWAR','TANTOTI'],
  'ALWAR': ['ALWAR','GOVINDGARH','KATHUMAR','LACHHMANGARH','MALAKHERA','NAUGANWA','PRATAPGARH','RAJGARH',
            'RAMGARH','RENI','TEHLA','THANAGAZI'],
  'BALOTRA': ['DHORIMANNA','GIDA','GUDHA MALANI','KALYANPUR','PACHPADRA','PATODI','SAMDARI','SINDHARI','SIWANA'],
  'BANSWARA': ['ABAPURA','ANANDPURI','ARTHUNA','BAGIDORA','BANSWARA','CHHOTI SARWAN','GANGADTALAI','GANORA',
               'GARHI','GHATOL','KUSHALGARH','SAJJANGARH'],
  'BARAN': ['ANTA','ATRU','BARAN','CHHABRA','CHHIPABAROD','KISHANGANJ','MANGROL','SHAHBAD'],
  'BARMER': ['BARMER','BARMER GRAMIN','BATADOO','BAYTOO','CHOHTAN','DHANAU','GADRAROAD','NOKHRA','RAMSAR',
             'SEDWA','SHEO'],
  'BEAWAR': ['BADNOR','BEAWAR','JAITARAN','MASUDA','RAIPUR','TATGARH','VIJAINAGAR'],
  'BHARATPUR': ['BAYANA','BHARATPUR','BHUSAWAR','NADBAI','RUDAWAL','RUPBAS','UCHCHAIN','WEIR'],
  'BHILWARA': ['ANTALI','ASIND','BANERA','BHILWARA','BIJOLIYA','HAMEERGARH','HURDA','JAHAZPUR','KACHHOLA',
               'KARERA','KOTRI','MANDAL','MANDALGARH','PHOOLIYA KALAN','RAIPUR','SAHARA','SHAHPURA'],
  'BIKANER': ['BAJJU','BIKANER','CHHATARGARH','HADAN','JASRASAR','KHAJUWALA','KOLAYAT','LUNKARANSAR','NOKHA',
              'POOGAL','SRIDUNGARGARH'],
  'BUNDI': ['BUNDI','HINDOLI','INDRAGARH','KESHORAIPATAN','NAINWA','RAITHAL','TALERA'],
  'CHITTORGARH': ['BARI SADRI','BASSI','BEGUN','BHADESAR','BHUPALSAGAR','CHITTORGARH','DUNGLA','GANGRAR',
                  'KAPASAN','NIMBAHERA','RASHMI','RAWATBHATA'],
  'CHURU': ['BHANIPURA','BIDASAR','CHURU','RAJALDESAR','RAJGARH','RATANGARH','SARDARSHAHAR','SIDHMUKH',
            'SUJANGARH','TARANAGAR'],
  'DAUSA': ['BAHRAWANDA','BAIJUPARA','BANDIKUI','BASWA','BHANDAREJ','DAUSA','KUNDAL','LALSOT','LAWAN','MAHWA',
            'MANDAWAR','NANGAL RAJAWATAN','NIRJHARNA','PAPARDA','RAHUWAS','RAMGARH PACHWARA','SAINTHAL','SIKRAI'],
  'DEEG': ['DEEG','JANOOTHAR','JURHARA','KAMAN','KUMHER','NAGAR','PAHARI','RARAH','SIKRI'],
  'DHOLPUR': ['BARI','BASAI NAWAB','BASERI','DHOLPUR','MANIYA','RAJAKHERA','SARMATHURA','SEPAU'],
  'DIDWANA-KUCHAMAN': ['CHHOTI KHATOO','DIDWANA','KUCHAMAN CITY','LADNU','MAKRANA','MAULASAR','NAWA','PARBATSAR'],
  'DUNGARPUR': ['ASPUR','BICHHIWARA','CHIKHALI','DOVDA','DUNGARPUR','GALIYAKOT','GAMRI AHARA','JHONTHRIPAL',
                'OBRI','PALDEWAL','SABLA','SAGWARA','SIMALWARA'],
  'GANGANAGAR': ['ANUPGARH','GAJSINGHPUR','GANGANAGAR','GHARSANA','KARANPUR','PADAMPUR','RAISINGHNAGAR','RAWLA',
                 'SADULSHAHAR','SURATGARH','VIJAINAGAR'],
  'HANUMANGARH': ['BHADRA','HANUMANGARH','NOHAR','PALLU','PILIBANGA','RAWATSAR','SANGARIA','TIBBI'],
  'JAIPUR': ['AMBER','ANDHI','BASSI','CHAKSU','CHOMU','DUDU','JAIPUR','JALSU','JAMWARAMGARH','JOBNER','KALWAR',
             'KISHANGARH RENWAL','KOTKHAWDA','MADHORAJPURA','MAUZAMABAD','PHAGI','PHULERA (HQ.SAMBHAR)',
             'RAMPURA DABRI','SANGANER','SHAHPURA','TOONGA'],
  'JAISALMER': ['BHANIYANA','FATEHGARH','JAISALMER','PHALSOOND','POKARAN','RAMGARH','SAM'],
  'JALORE': ['AHORE','BAGORA','BHADRAJUN','BHINMAL','CHITALWANA','JALORE','JASWANTPURA','RANIWARA','SANCHORE',
             'SAYLA'],
  'JHALAWAR': ['AKLERA','ASNAWAR','BAKANI','DAG','GANGDHAR','JHALRAPATAN','KHANPUR','MANOHAR THANA','PACHPAHAR',
               'PIRAWA','RAIPUR','SUNEL'],
  'JHUNJHUNU': ['BISSAU','BUHANA','CHIRAWA','GUDHAGORJI','JHUNJHUNU','KHETRI','MALSISAR','MANDAWA','NAWALGARH',
                'PILANI','SURAJGARH','UDAIPURWATI'],
  'JODHPUR': ['BALESAR','BAORI','BHOPALGARH','BILARA','CHAMU','JHANWAR','JODHPUR','KUDI BHAGTASNI','LUNI',
              'OSIAN','PIPAR SHAHAR','SEKHALA','SHERGARH','TINWARI'],
  'KARAULI': ['BALGHAT','HINDAUN','KARAULI','MANDRAYAL','MASALPUR','NADOTI','SAPOTRA','SHRIMAHAVEER JI',
              'SUROTH','TODABHIM'],
  'KHAIRTHAL-TIJARA': ['HARSOLI','KHAIRTHAL','KISHANGARHBAS','KOTKASIM','MUNDAWAR','TAPUKARA','TIJARA'],
  'KOTA': ['CHECHAT','DIGOD','KANWAS','LADPURA','PIPALDA','RAMGANJ MANDI','SANGOD'],
  'KOTPUTLI-BEHROR': ['BANSUR','BEHROR','KOTPUTLI','MANDHAN','NARAYANPUR','NEEMRANA','PAOTA','VIRATNAGAR'],
  'NAGAUR': ['DEGANA','DEH','JAYAL','KHEENVSAR','MERTA','MUNDWA','NAGAUR','RIYAN BARI','SANJOO'],
  'PALI': ['BALI','DESURI','MARWAR JUNCTION','PALI','RANI','ROHAT','SOJAT','SUMERPUR'],
  'PHALODI': ['AAU','BAP','BAPINI','DECHOO','GHANTIYALI','LOHAWAT','PHALODI','SETRAWA'],
  'PRATAPGARH': ['ARNOD','CHHOTI SADRI','DALOT','DHARIAWAD','PEEPALKHOONT','PRATAPGARH','SUHAGPURA'],
  'RAJSAMAND': ['AMET','BHIM','DELWARA','DEOGARH','GARHBOR','KHAMNOR','KUMBHALGARH','KUNWARIYA','NATHDWARA',
                'RAILMAGRA','RAJSAMAND','SARDARGARH'],
  'SALUMBAR': ['JHALLARA','LASADIYA','SALUMBAR','SARADA','SEMARI'],
  'SAWAI MADHOPUR': ['BAMANWAS','BARNALA','BONLI','CHAUTH KA BARWARA','GANGAPUR','KHANDAR','MALARNA DOONGAR',
                     'MITRAPURA','SAWAI MADHOPUR','TALAWARA','WAZEERPUR'],
  'SIKAR': ['DANTA RAMGARH','DHOD','FATEHPUR','KHANDELA','LACHHMANGARH','NECHHWA','NEEM KA THANA','PATAN',
            'RAMGARH SHEKHAWATI','REENGUS','SHRIMADHOPUR','SIKAR','SIKAR GRAMIN'],
  'SIROHI': ['ABU ROAD','DELDAR','PINDWARA','REODAR','SHEOGANJ','SIROHI'],
  'TONK': ['ALIGARH','DEOLI','DOONI','MALPURA','NAGARFORT','NIWAI','PEEPLU','TODARAISINGH','TONK','UNIARA'],
  'UDAIPUR': ['BADGAON','BARAPAL','BHINDER','GHASA','GIRWA','GOGUNDA','JHADOL','KANOD','KHERWARA','KOTRA',
              'KURABAR','MAVLI','NAYAGAON','PHALASIYAN','RISHABHDEO','SAYRA','VALLABHNAGAR']
};
// A district written any old way, as the official name; unknown names as they are.
var _officialDist = null;
function officialDistrict_(d) {
  var s = (d == null ? '' : d).toString().trim();
  if (!s) return s;
  if (!_officialDist) {
    _officialDist = {};
    Object.keys(RJ_DISTRICT_BLOCKS).forEach(function(n) { _officialDist[normDist_(n)] = n; });
  }
  return _officialDist[normDist_(s)] || s;
}
// Every district the app knows, for clearing per-district caches.
function allDistrictNames_() {
  var out = STATE_EXTRA_DISTRICTS.slice().concat(Object.keys(RJ_DISTRICT_BLOCKS));
  for (var z in ZONE_DISTRICTS) out = out.concat(ZONE_DISTRICTS[z]);
  return out;
}
function normDist_(d) {
  var k = (d || '').toString().trim().toUpperCase().replace(/\s+/g, '');
  return DISTRICT_ALIASES[k] || k;
}
// The Zone column is typed by hand, as "UP ZONE-1", "UP Zone 1" or
// "upzone1". normDist_ only drops spaces and case, so the dash still had to
// match exactly, and a lead whose column had no dash got no zone at all:
// an empty Zone Meetings, no feedback button, no zone in their report.
// Letters and digits only here. normDist_ itself is left alone because every
// district comparison in the file goes through it.
function zoneNorm_(z) { return (z || '').toString().toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function findZoneKey_(zone) {
  var zn = zoneNorm_(zone);
  if (!zn) return '';
  for (var z in ZONE_DISTRICTS) { if (zoneNorm_(z) === zn) return z; }
  return '';
}
function districtToZone_(district) {
  var nd = normDist_(district);
  if (!nd) return '';
  for (var z in ZONE_DISTRICTS) {
    for (var i = 0; i < ZONE_DISTRICTS[z].length; i++) {
      if (normDist_(ZONE_DISTRICTS[z][i]) === nd) return z;
    }
  }
  return '';
}

// districts of a zone as { NORMDIST: true } - for membership checks
function getDistrictsInZone_(zone) {
  var zkey = findZoneKey_(zone);
  var set  = {};
  if (zkey) ZONE_DISTRICTS[zkey].forEach(function(d){ set[normDist_(d)] = true; });
  return set;
}

// meetingId → ZONE, from the meeting's (admin) district. Falls back to
// the creator's district/zone for legacy blank-district meetings.
function getMeetingZoneMap_() {
  var cacheKey = 'meetingZoneMap';
  var hit = cGet(cacheKey);
  if (hit) return hit;
  var ss   = SpreadsheetApp.openById(SPREADSHEET_ID);
  var emp  = ss.getSheetByName(EMPLOYEE_SHEET);
  var plan = ss.getSheetByName(MEETINGS_SHEET);
  var emailDist = {}, emailZone = {};
  if (emp) {
    var ed = emp.getDataRange().getValues();
    // Employee_DB: District(0) Block(1) Name(2) Desig(3) Email(4) Role(5) Zone(6)
    for (var i = 1; i < ed.length; i++) {
      var em = (ed[i][4] || '').toString().trim().toLowerCase();
      if (!em) continue;
      emailDist[em] = (ed[i][0] || '').toString();
      emailZone[em] = findZoneKey_(ed[i][6]);   // lead's Zone column (UP ZONE-X)
    }
  }
  var map = {};
  if (plan) {
    var pd = plan.getDataRange().getValues();
    // Plan Meetings: MeetingID(0) District(1) ... Email(4)
    for (var j = 1; j < pd.length; j++) {
      var id = (pd[j][0] || '').toString();
      if (!id) continue;
      var z = districtToZone_(pd[j][1]);
      if (!z) {
        var em2 = (pd[j][4] || '').toString().trim().toLowerCase();
        z = districtToZone_(emailDist[em2]) || emailZone[em2] || '';
      }
      map[id] = z;
    }
  }
  cPut(cacheKey, map, C_TTL_LIVE);
  return map;
}

function getZoneAllMeetings(zone) {
  try {
    var zkey = findZoneKey_(zone);
    if (!zkey) return [];
    var cacheKey = 'zoneMtg_' + zkey;
    var hit = cGet(cacheKey);
    if (hit) return hit;

    var zmap = getMeetingZoneMap_();          // meetingId → ZONE
    var all  = getStateAllMeetings();         // reuse (cached, all meetings)
    var filtered = all.filter(function(m) {
      return (zmap[m.meetingId] || '') === zkey;
    });
    cPut(cacheKey, filtered, C_TTL_LIVE);
    return filtered;
  } catch(err) { return []; }
}

