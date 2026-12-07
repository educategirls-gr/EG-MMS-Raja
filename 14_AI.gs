// ------------------------------------------------------------
//  AI NARRATIVE - Mistral (primary) → Gemini (fallback) → null.
//  Keys live in Script Properties (MISTRAL_KEY / GEMINI_KEY), never in code.
//  Prompt contains ONLY aggregated numbers + area/purpose names (no person
//  names, no meeting notes) - the agreed privacy stance.
// ------------------------------------------------------------
// Pull the answer out of a Gemini response. A thinking model can return parts
// marked as thoughts, or an empty content block when it ran out of budget while
// reasoning, so take the first real text part and never assume parts[0].
function _geminiText_(j) {
  try {
    var c = j && j.candidates && j.candidates[0];
    if (!c || !c.content || !c.content.parts) return '';
    for (var i = 0; i < c.content.parts.length; i++) {
      var p = c.content.parts[i];
      if (p && p.text && !p.thought) return p.text;
    }
  } catch(e) {}
  return '';
}

// Ollama Cloud, the third provider. A free ollama.com account has a small
// monthly allowance on a few listed cloud models, one request at a time. The
// key is Script Property OLLAMA_KEY, and OLLAMA_MODEL can name another free
// model (gpt-oss:120b, say) without a deploy. No key means it is never called.
var OLLAMA_DEFAULT_MODEL = 'gemma4:31b';
function ollamaModel_(props) { return (props.getProperty('OLLAMA_MODEL') || OLLAMA_DEFAULT_MODEL).trim(); }
function ollamaFetch_(key, model, prompt) {
  return UrlFetchApp.fetch('https://ollama.com/api/chat', {
    method:'post', contentType:'application/json', muteHttpExceptions:true,
    headers:{ Authorization:'Bearer ' + key },
    payload: JSON.stringify({ model:model, messages:[{role:'user', content:prompt}], stream:false, options:{ temperature:0.3 } })
  });
}
function ollamaText_(j) { return (j && j.message && j.message.content) || ''; }

// callLLM hides every failure on purpose so features degrade quietly. This does
// the opposite: it sends a trivial prompt to each provider and reports exactly
// what came back, so a dead key, a wrong model name or a quota block is visible.
function LLM_probe() {
  var props = PropertiesService.getScriptProperties(), out = {};

  var mk = props.getProperty('MISTRAL_KEY');
  out.mistral_key = mk ? ('present, length ' + mk.length) : 'MISSING';
  if (mk) {
    try {
      var r = UrlFetchApp.fetch('https://api.mistral.ai/v1/chat/completions', {
        method:'post', contentType:'application/json', muteHttpExceptions:true,
        headers:{ Authorization:'Bearer ' + mk },
        payload: JSON.stringify({ model:'mistral-small-latest', messages:[{role:'user', content:'Reply with the single word OK.'}], max_tokens:10 })
      });
      out.mistral_httpCode = r.getResponseCode();
      out.mistral_reply    = r.getContentText().substring(0, 400);
    } catch(e) { out.mistral_threw = e.message; }
  }

  var gk = props.getProperty('GEMINI_KEY');
  out.gemini_key = gk ? ('present, length ' + gk.length) : 'MISSING';
  if (gk) {
    try {
      var r2 = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=' + encodeURIComponent(gk), {
        method:'post', contentType:'application/json', muteHttpExceptions:true,
        payload: JSON.stringify({ contents:[{parts:[{text:'Reply with the single word OK.'}]}],
                                  generationConfig:{ maxOutputTokens:2000, temperature:0.2, thinkingConfig:{ thinkingBudget:0 } } })
      });
      out.gemini_httpCode    = r2.getResponseCode();
      out.gemini_extractedText = _geminiText_(JSON.parse(r2.getContentText() || '{}')) || '(nothing extracted)';
      out.gemini_reply       = r2.getContentText().substring(0, 400);
    } catch(e) { out.gemini_threw = e.message; }
  }

  var ok = props.getProperty('OLLAMA_KEY');
  out.ollama_key   = ok ? ('present, length ' + ok.length) : 'MISSING';
  out.ollama_model = ollamaModel_(props);
  if (ok) {
    try {
      var r3 = ollamaFetch_(ok, out.ollama_model, 'Reply with the single word OK.');
      out.ollama_httpCode = r3.getResponseCode();
      var j3 = {}; try { j3 = JSON.parse(r3.getContentText() || '{}'); } catch (pe) {}
      out.ollama_extractedText = ollamaText_(j3) || '(nothing extracted)';
      out.ollama_reply = r3.getContentText().substring(0, 400);
    } catch(e) { out.ollama_threw = e.message; }
  }

  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// Providers fail temporarily under load: Mistral answers 429 (free-tier rate
// limit) and Gemini answers 503 (model busy). Both clear within seconds, so try
// each provider, wait, and go round again before giving up. Ollama Cloud is the
// last resort, for when Gemini is down and the Mistral allowance (shared with
// UP) has run out.
function callLLM(prompt) {
  var props = PropertiesService.getScriptProperties();
  var mk = props.getProperty('MISTRAL_KEY');
  var gk = props.getProperty('GEMINI_KEY');
  var ok = props.getProperty('OLLAMA_KEY');

  function ollama() {
    if (!ok) return '';
    try {
      var r3 = ollamaFetch_(ok, ollamaModel_(props), prompt);
      if (r3.getResponseCode() === 200) return ollamaText_(JSON.parse(r3.getContentText()));
    } catch(e) {}
    return '';
  }

  function mistral() {
    if (!mk) return '';
    try {
      var r = UrlFetchApp.fetch('https://api.mistral.ai/v1/chat/completions', {
        method:'post', contentType:'application/json', muteHttpExceptions:true,
        headers:{ Authorization:'Bearer ' + mk },
        payload: JSON.stringify({ model:'mistral-small-latest', messages:[{role:'user', content:prompt}], max_tokens:900, temperature:0.3 })
      });
      if (r.getResponseCode() === 200) {
        var j = JSON.parse(r.getContentText());
        var t = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        if (t) return t;
      }
    } catch(e) {}
    return '';
  }

  function gemini() {
    if (!gk) return '';
    var url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=' + encodeURIComponent(gk);
    // gemini-3.6-flash reasons before it answers, and that reasoning is charged
    // against maxOutputTokens. Left alone it can spend the whole budget thinking
    // and return an empty content block with finishReason MAX_TOKENS, which is
    // exactly why this fallback used to look dead. Turn thinking off and leave
    // plenty of room for the answer itself.
    function ask(useThinkingConfig) {
      var cfg = { maxOutputTokens:8000, temperature:0.3 };
      if (useThinkingConfig) cfg.thinkingConfig = { thinkingBudget: 0 };
      try {
        var r2 = UrlFetchApp.fetch(url, {
          method:'post', contentType:'application/json', muteHttpExceptions:true,
          payload: JSON.stringify({ contents:[{parts:[{text:prompt}]}], generationConfig:cfg })
        });
        if (r2.getResponseCode() !== 200) return null;   // null = try the other shape
        return _geminiText_(JSON.parse(r2.getContentText()));
      } catch(e) { return null; }
    }
    var t = ask(true);
    if (t === null) t = ask(false);   // older API shape rejects thinkingConfig
    return t || '';
  }

  // Two rounds only: enough to ride out a brief limit, bounded enough that a
  // batch job cannot run into the 6 minute Apps Script ceiling.
  var waits = [0, 2500];
  for (var a = 0; a < waits.length; a++) {
    if (waits[a]) Utilities.sleep(waits[a]);
    var g = gemini();  if (g) return g;   // Gemini first: Mistral's free tier runs out
    var t = mistral(); if (t) return t;
    var o = ollama();  if (o) return o;   // Ollama last: its free allowance is small
  }
  return '';
}

function buildReportPrompt(r) {
  var k = r.kpis, sc = r.scope, b = r.breakdown, L = [];
  L.push('Scope: ' + sc.label + ' (' + sc.kind + ' level), Month: ' + sc.month);
  L.push('Meetings: ' + k.total + ' planned, ' + k.conducted + ' conducted, ' + k.success + '% success rate');
  L.push('Staff participation: ' + k.activeStaff + ' active of ' + k.totalStaff + ' (' + k.participation + '%)');
  var byLabel = { zone:'zone', district:'district', block:'block' }[b.by] || 'area';
  // What the zero-activity places actually are. They are districts for a State
  // or Zone report and blocks for a district one, which is NOT the same as the
  // level the performance table is broken down by: a State report is broken
  // down by zone, and calling them zones had the AI write "7 zones with no
  // recorded activity" when it was seven districts.
  var zeroWord = (r.scope && r.scope.kind === 'district') ? 'block' : 'district';
  if (b.rows && b.rows.length) L.push('By ' + byLabel + ': ' + b.rows.slice(0,12).map(function(x){ return x.name + ' ' + x.planned + '/' + x.conducted + '/' + x.pct + '%'; }).join('; '));
  if (b.leaderboard && b.leaderboard.length) L.push('Top districts by conducted: ' + b.leaderboard.slice(0,5).map(function(x){ return x.name + ' ' + x.conducted + ' (' + x.pct + '%)'; }).join(', '));
  if (r.byPurpose && r.byPurpose.length) L.push('Meeting purposes: ' + r.byPurpose.map(function(x){ return x.name + ' ' + x.count; }).join(', '));
  if (r.byStakeholder && r.byStakeholder.length) L.push('Stakeholder types met: ' + r.byStakeholder.map(function(x){ return x.name + ' ' + x.count; }).join(', '));
  if (r.byDepartment && r.byDepartment.length) L.push('Departments met: ' + r.byDepartment.map(function(x){ return x.name + ' ' + x.count; }).join(', '));
  if (r.outcomes && r.outcomes.answered) {
    var oc = r.outcomes;
    L.push('Outcomes (reported by the officer, not inferred): ' + oc.concrete + ' of ' + oc.answered + ' meetings produced something concrete (' + oc.rate + '%), broken down as ' + oc.counts.map(function(x){ return x.name + ' ' + x.count; }).join(', '));
  }
  // counts only, never the officials' names: this prompt leaves the org
  if (r.relationships) {
    var rl = r.relationships;
    L.push('Relationships (tracked by office, not by person, since officials transfer): ' + rl.totalOffices + ' offices engaged to date, ' + rl.metThisMonth + ' met this month, ' +
           rl.newThisMonth + ' engaged for the first time, ' + rl.onlyOnce + ' have been met only once, ' +
           rl.coldCount + ' have had no contact for over ' + rl.coldDays + ' days');
  }
  var att = [];
  if (r.zeroAreas && r.zeroAreas.length) att.push(r.zeroAreas.length + ' ' + zeroWord + 's with no activity (' + r.zeroAreas.slice(0,8).join(', ') + ')');
  att.push(k.pending + ' follow-ups pending');
  att.push('Govt MoM received on ' + k.govtMom + ' of ' + k.conducted + ' conducted');
  L.push('Attention: ' + att.join('; '));
  return "You are writing a concise monthly report for Educate Girls' government-relations meeting tracker. Use ONLY the data below. Write in professional Indian English. Do not invent numbers or names. Do not use em dashes; use commas or hyphens. Return STRICT JSON only (no markdown fences), exactly this shape: {\"summary\":\"2 to 3 sentences\",\"highlights\":[{\"h\":\"short headline\",\"d\":\"one detail sentence\"}],\"recommendations\":[{\"h\":\"action\",\"d\":\"why or how\"}]}. Give 2 to 3 highlights and 2 to 3 recommendations.\nDATA:\n" + L.join('\n');
}

function aiReportNarrative(r) {
  var raw = callLLM(buildReportPrompt(r));
  if (!raw) return null;
  raw = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  var s = raw.indexOf('{'), e = raw.lastIndexOf('}');
  if (s < 0 || e < 0) return null;
  try {
    var o = JSON.parse(raw.slice(s, e + 1));
    if (!o || !o.summary) return null;
    function norm(a){ return (a||[]).map(function(x){ return (typeof x === 'string') ? { h:x, d:'' } : { h:(x.h||''), d:(x.d||'') }; }).filter(function(x){ return x.h; }); }
    return { summary: String(o.summary), highlights: norm(o.highlights), recommendations: norm(o.recommendations) };
  } catch(e) { return null; }
}

// ============================================================
//  TIER 2 - AI MEETING TAGGING (notes + Govt MoM)
//  Reads each conducted meeting's key-points (and Govt MoM PDF) and writes
//  Priority / Flag / Next Action / Escalate / Category / MoM-summary into
//  the Conducted sheet. Free (Mistral for text, Gemini for the PDF).
//  Conducted sheet new columns (1-based): W..AC = 23..29.
// ============================================================
var COL_TAG_PRIORITY=23, COL_TAG_FLAG=24, COL_TAG_NEXT=25, COL_TAG_ESC=26, COL_TAG_CAT=27, COL_TAG_MOMSUM=28, COL_TAG_AT=29;

function _parseJson_(raw){ if(!raw) return null; raw=raw.replace(/```json/gi,'').replace(/```/g,'').trim(); var s=raw.indexOf('{'),e=raw.lastIndexOf('}'); if(s<0||e<0)return null; try{return JSON.parse(raw.slice(s,e+1));}catch(err){return null;} }

// Read a Govt MoM PDF from Drive with Gemini (multimodal). Returns a short summary or ''.
// Same Gemini call as callLLM after the September fix. gemini-3.6-flash charges
// its reasoning to maxOutputTokens, so a small budget with thinking left on can
// come back HTTP 200 with an empty content block (finishReason MAX_TOKENS), and
// parts[0] is not always the answer. Thinking off, room to answer, a second try
// without thinkingConfig if it is refused, and _geminiText_ to pick the text.
function readGovtMomPdf_(url) {
  try {
    var m = (url||'').toString().match(/[-\w]{25,}/); if (!m) return '';
    var gk = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY'); if (!gk) return '';
    var b64 = Utilities.base64Encode(DriveApp.getFileById(m[0]).getBlob().getBytes());
    var prompt = 'This is an official Government Minutes of Meeting, possibly Hindi, English, scanned or handwritten. In 2 short lines plus up to 3 action items with any deadlines, summarize the key government commitments. Plain text, do not use em dashes.';
    var api = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=' + encodeURIComponent(gk);
    function ask(useThinkingConfig) {
      var cfg = { maxOutputTokens:8000, temperature:0.2 };
      if (useThinkingConfig) cfg.thinkingConfig = { thinkingBudget: 0 };
      try {
        var res = UrlFetchApp.fetch(api, {
          method:'post', contentType:'application/json', muteHttpExceptions:true,
          payload: JSON.stringify({ contents:[{parts:[{text:prompt},{inline_data:{mime_type:'application/pdf',data:b64}}]}], generationConfig:cfg })
        });
        if (res.getResponseCode() !== 200) return null;   // null = try the other shape
        return _geminiText_(JSON.parse(res.getContentText()));
      } catch(e) { return null; }
    }
    var t = ask(true);
    if (t === null) t = ask(false);   // older API shape rejects thinkingConfig
    return (t||'').trim();
  } catch(e){}
  return '';
}

// How many conducted meetings carry a Govt MoM link, and how many were tagged
// but still have an empty MoM summary. Editor only: writes nothing, calls no
// model, logs counts only. The empty ones are split by cause, because only one
// cause is the Gemini bug above. A MoM uploaded AFTER its row was tagged was
// never read at all, since tagUntaggedMeetings skips rows already tagged, and
// fixing readGovtMomPdf_ does nothing for those.
function MOM_measure() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(CONDUCTED_SHEET);
  if (!sh) return { success:false, message:'no conducted sheet' };
  var data = sh.getDataRange().getValues();
  var res = { conductedMeetings:0, withGovtMomLink:0, notTaggedYet:0, tagged:0,
              taggedWithSummary:0, taggedEmptySummary:0,
              emptyBecause:{ noFileIdInLink:0, fileCannotBeOpened:0, uploadedAfterTagging:0, presentWhenTagged:0 },
              presentWhenTaggedOver15MB:0 };
  for (var i = 1; i < data.length; i++) {
    if (!data[i][0]) continue;
    res.conductedMeetings++;
    var link = (data[i][21]||'').toString().trim();              // V = Govt MoM
    if (!link) continue;
    res.withGovtMomLink++;
    var at = data[i][COL_TAG_AT-1];
    if (!(at||'').toString().trim()) { res.notTaggedYet++; continue; }
    res.tagged++;
    if ((data[i][COL_TAG_MOMSUM-1]||'').toString().trim()) { res.taggedWithSummary++; continue; }
    res.taggedEmptySummary++;
    // the same first link and the same id pattern readGovtMomPdf_ uses
    var m = link.split(/\s*,\s*/)[0].match(/[-\w]{25,}/);
    if (!m) { res.emptyBecause.noFileIdInLink++; continue; }
    var f;
    try { f = DriveApp.getFileById(m[0]); f.getDateCreated(); }
    catch(e) { res.emptyBecause.fileCannotBeOpened++; continue; }
    var taggedAt = (at instanceof Date) ? at : new Date(at);
    if (!isNaN(taggedAt.getTime()) && f.getDateCreated() > taggedAt) { res.emptyBecause.uploadedAfterTagging++; continue; }
    res.emptyBecause.presentWhenTagged++;
    if (f.getSize() > 15 * 1024 * 1024) res.presentWhenTaggedOver15MB++;
  }
  Logger.log(JSON.stringify(res, null, 2));
  return res;
}

// One live check of readGovtMomPdf_ after the fix: the newest meeting with a
// Govt MoM link and an empty summary (or, if none, the newest with a link).
// One Gemini call, writes nothing, logs only the length of what came back.
function MOM_tryOne() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(CONDUCTED_SHEET);
  if (!sh) return { success:false, message:'no conducted sheet' };
  var data = sh.getDataRange().getValues(), pick = -1, fallback = -1;
  for (var i = data.length - 1; i >= 1; i--) {
    if (!data[i][0] || !(data[i][21]||'').toString().trim()) continue;
    if (fallback < 0) fallback = i;
    if (!(data[i][COL_TAG_MOMSUM-1]||'').toString().trim()) { pick = i; break; }
  }
  if (pick < 0) pick = fallback;
  if (pick < 0) { Logger.log('No conducted meeting has a Govt MoM link.'); return { success:false }; }
  var t0 = Date.now();
  var s = readGovtMomPdf_((data[pick][21]||'').toString().split(/\s*,\s*/)[0]);
  var res = { row:pick + 1, hadEmptySummary:!(data[pick][COL_TAG_MOMSUM-1]||'').toString().trim(),
              summaryChars:s.length, seconds:Math.round((Date.now() - t0) / 100) / 10 };
  Logger.log(JSON.stringify(res, null, 2) + (s ? '' : '\nNothing came back. Run LLM_probe to see what Gemini is answering.'));
  return res;
}

// ============================================================
//  VOICE NOTE TEST - editor only, writes nothing
// ============================================================
// Before any mic button goes on the conduct form, find out whether Gemini can
// actually hear a UP field officer: local accent, Hinglish, traffic behind
// them. Put a few phone recordings in a Drive folder called
// VOICE TEST, pick VOICE_test in the editor and press Run, then read the log.
// (A folder link can be passed too, but the Run button cannot pass one.) Each file is sent with the same instruction the real
// feature would use. The log shows the word-for-word transcript, the three
// answers it would put in the boxes, how long it took, and how much of each
// answer can be found in the transcript. A low figure there means the model
// wrote something that was never said, which is the thing to watch for.
// Nothing is saved, no sheet is touched, and the live app does not change.
var VOICE_TEST_FOLDER = 'VOICE TEST';
var VOICE_MIMES = {
  m4a:['audio/mp4','audio/aac','audio/x-m4a'], mp4:['audio/mp4','audio/aac'],
  aac:['audio/aac'], mp3:['audio/mp3','audio/mpeg'], wav:['audio/wav'],
  ogg:['audio/ogg'], oga:['audio/ogg'], opus:['audio/ogg','audio/opus'],
  webm:['audio/webm','audio/ogg'], flac:['audio/flac'], aiff:['audio/aiff'],
  amr:['audio/amr'], '3gp':['audio/3gpp']
};
var VOICE_PROMPT = [
  'You will hear a field officer from ' + STATE_NAME + ' describing a meeting they just had with a government official.',
  'They may speak Hindi, English or a mix of both, with a local accent, and there may be traffic or other noise.',
  'Return STRICT JSON only, no markdown:',
  '{"transcript":"...","what":"...","said":"...","next":"...","unclear":"..."}',
  'transcript: exactly what was said, word for word, in the language and script it was spoken. Hindi words in Devanagari, English words in English. Do not translate and do not tidy it into better sentences.',
  'what: what was discussed in the meeting.',
  'said: what the official said, agreed to or refused.',
  'next: what the officer or the team will do next.',
  'unclear: any words you could not make out, or an empty string.',
  'Rules: use only what was actually said. If something was not mentioned, leave that field as an empty string.',
  'Never add a detail, date, number or name that was not spoken. Write what, said and next in the language the officer used.',
  'For what, said and next, keep to the officer\'s own words as far as possible rather than rephrasing them.',
  'Do not use em dashes.'
].join(String.fromCharCode(10));

function voiceWords_(s) {
  return (s || '').toString().toLowerCase()
    .split(/[^a-z0-9ऀ-ॿ]+/).filter(function(w){ return w.length >= 3; });
}
// Share of an answer's words that also occur in the transcript, 0 to 100,
// or -1 when the answer is empty.
function voicePct_(part, transcript) {
  var w = voiceWords_(part);
  if (!w.length) return -1;
  var have = {};
  voiceWords_(transcript).forEach(function(x){ have[x] = 1; });
  return Math.round(100 * w.filter(function(x){ return have[x]; }).length / w.length);
}
function voiceFound_(part, transcript) {
  var p = voicePct_(part, transcript);
  return p < 0 ? '-' : p + '%';
}

// Same shape as callLLM's Gemini call after the September fix: thinking off,
// room to answer, and a second try without thinkingConfig if it is refused.
function voiceAsk_(gk, b64, mime) {
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=' + encodeURIComponent(gk);
  var last = '';
  for (var t = 0; t < 2; t++) {
    var cfg = { maxOutputTokens:8000, temperature:0.2, responseMimeType:'application/json' };
    if (t === 0) cfg.thinkingConfig = { thinkingBudget:0 };
    var r = UrlFetchApp.fetch(url, {
      method:'post', contentType:'application/json', muteHttpExceptions:true,
      payload: JSON.stringify({ contents:[{ parts:[{ text:VOICE_PROMPT }, { inline_data:{ mime_type:mime, data:b64 } }] }],
                                generationConfig:cfg })
    });
    if (r.getResponseCode() === 200) return { ok:true, text:_geminiText_(JSON.parse(r.getContentText())) };
    last = r.getResponseCode() + ' ' + r.getContentText().substring(0, 200);
  }
  return { ok:false, error:last };
}

function VOICE_test(folder) {
  var gk = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  if (!gk) { Logger.log('GEMINI_KEY is not set in Script Properties.'); return; }
  // With no link, look for the folder by name in the Drive of whoever pressed
  // Run, because the editor's Run button cannot pass an argument.
  var dir = null, id = ((folder || '').toString().match(/[-\w]{25,}/) || [])[0];
  if (id) {
    try { dir = DriveApp.getFolderById(id); }
    catch (e) { Logger.log('Cannot open that folder from the account running this script. Share the folder with it and run again. (' + e.message + ')'); return; }
  } else {
    var found = DriveApp.getFoldersByName(VOICE_TEST_FOLDER);
    if (!found.hasNext()) {
      Logger.log('No folder called "' + VOICE_TEST_FOLDER + '" in the Drive of the account running this script. Make one there, put the recordings in it, and run VOICE_test again.');
      return;
    }
    dir = found.next();
  }

  var files = dir.getFiles(), done = 0, NL = String.fromCharCode(10);
  while (files.hasNext() && done < 8) {
    var f = files.next(), name = f.getName();
    var ext = (name.split('.').pop() || '').toLowerCase();
    var own = (f.getMimeType() || '').toLowerCase();
    var tries = (VOICE_MIMES[ext] || []).slice();
    if (own.indexOf('audio/') === 0 && tries.indexOf(own) === -1) tries.unshift(own);
    if (!tries.length) { Logger.log('SKIP ' + name + ' (not an audio file: ' + own + ')'); continue; }
    if (f.getSize() > 15 * 1024 * 1024) { Logger.log('SKIP ' + name + ' (over 15MB)'); continue; }
    done++;

    var b64 = Utilities.base64Encode(f.getBlob().getBytes());
    var res = null, used = '', t0 = Date.now(), errors = [];
    for (var i = 0; i < tries.length; i++) {
      res = voiceAsk_(gk, b64, tries[i]);
      if (res.ok) { used = tries[i]; break; }
      errors.push(tries[i] + ': ' + res.error);
    }
    var secs = Math.round((Date.now() - t0) / 100) / 10;
    var head = '===== ' + name + '  (' + Math.round(f.getSize() / 1024) + ' KB, ' + secs + ' s)';
    if (!res || !res.ok) { Logger.log(head + NL + 'FORMAT NOT ACCEPTED' + NL + errors.join(NL)); continue; }

    var o = null;
    try { o = JSON.parse((res.text || '').replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch (pe) {}
    if (!o) { Logger.log(head + '  sent as ' + used + NL + 'The answer was not JSON:' + NL + (res.text || '(empty)')); continue; }
    Logger.log([
      head + '  sent as ' + used,
      'TRANSCRIPT: ' + (o.transcript || '(empty)'),
      '',
      'WHAT  [' + voiceFound_(o.what, o.transcript) + ' found in transcript]  ' + (o.what || '-'),
      'SAID  [' + voiceFound_(o.said, o.transcript) + ' found in transcript]  ' + (o.said || '-'),
      'NEXT  [' + voiceFound_(o.next, o.transcript) + ' found in transcript]  ' + (o.next || '-'),
      'UNCLEAR: ' + (o.unclear || '-')
    ].join(NL));
  }
  if (!done) Logger.log('No audio files found in that folder.');
}

// ------------------------------------------------------------
//  VOICE NOTE - speak the three answers instead of typing them
// ------------------------------------------------------------
// The officer records on the conduct form. The page turns the recording into
// 16 kHz mono WAV first, because WAV is a format Gemini documents and WebM,
// which Android Chrome records in, is not; that removes the guess. This hands
// it to Gemini with the same instruction VOICE_test uses and returns the three
// answers, the word-for-word transcript, and how much of each answer can be
// found in that transcript, so the page can warn when something was written
// that was never said.
//
// NOTHING IS KEPT. The audio is not put in Drive or anywhere else, and nothing
// is written to the sheet. The answers only land in the boxes; the officer
// still reads them and presses Save. The outcome question is deliberately not
// answered here: the officer was in the room, and they are the one asked.
var VOICE_MAX_B64 = 8 * 1024 * 1024;   // a little over two minutes of 16 kHz WAV

function transcribeVoice(session, audio, mime) {
  audio = (audio || '').toString();
  mime  = (mime || 'audio/wav').toString();
  if (!audio) return { success:false, message:'No recording arrived. Please try again, or type it.' };
  if (audio.length > VOICE_MAX_B64) return { success:false, message:'That recording is too long. Please keep it under two minutes.' };
  if (!/^audio\/[a-z0-9.+-]+$/i.test(mime)) mime = 'audio/wav';

  var gk = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  if (!gk) return { success:false, message:'Voice is not set up yet. Please type it for now.' };

  var r;
  try { r = voiceAsk_(gk, audio, mime); }
  catch (e) { return { success:false, message:'Could not reach the voice service. Please type it for now.' }; }
  if (!r.ok) return { success:false, message:'The voice service did not answer. Please try again in a minute, or type it.' };

  var o = null;
  try { o = JSON.parse((r.text || '').replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch (pe) {}
  if (!o || !(o.transcript || '').toString().trim()) {
    return { success:false, message:'Could not make out the recording. Try again somewhere quieter, or type it.' };
  }

  var EM = new RegExp(String.fromCharCode(8212), 'g');   // house style: no em dashes
  function clean(x) { return (x || '').toString().replace(EM, ',').trim(); }
  var t = clean(o.transcript);
  var out = { success:true, transcript:t, what:clean(o.what), said:clean(o.said),
              next:clean(o.next), unclear:clean(o.unclear) };
  out.found = { what:voicePct_(out.what, t), said:voicePct_(out.said, t), next:voicePct_(out.next, t) };
  return out;
}

// ------------------------------------------------------------
//  ASK THE MEETINGS - the chatbot on the analytics portal
// ------------------------------------------------------------
// A question in plain Hindi, English or Hinglish, answered from the meetings
// the person is allowed to see. Only for people who are signed in: the portal
// itself is public, and this reads the notes, which have deliberately never
// been published.
//
// Two jobs are kept apart on purpose.
//  * COUNTING is done here, in code, and handed to the model as exact figures.
//    A model asked to count across three hundred rows gets it wrong, and a
//    wrong number is the answer leadership will repeat.
//  * READING, what was discussed and what was promised, is left to the model,
//    with each meeting laid out on one line and its ID in front.
//
// Retrieval: while the scoped data fits the budget, every question sees every
// meeting, so nothing can be missed. Once it outgrows the budget (twelve states
// will), the most relevant meetings are picked by the words, districts, people
// and posts in the question, most recent first, and the exact summary still
// covers the rest.
//
// Scope matches the app: State sees everything, Zone its zone, District its
// districts, Field only their own meetings. Emails never reach the model.
var ASK_BUDGET_CHARS = 150000;
var ASK_QUIET_DAYS   = 60;
var ASK_PER_HOUR     = 40;
var ASK_STATUS_RANK  = { Conducted:4, Cancelled:3, Postponed:2, 'Follow-up':1, Planned:1 };

function askTs_(v) {
  if (v instanceof Date) return v.getTime();
  var t = Date.parse((v || '').toString().trim());
  return isNaN(t) ? 0 : t;
}
function askMonth_(ts) { return ts ? Utilities.formatDate(new Date(ts), 'Asia/Kolkata', 'MMM yyyy') : ''; }
function askOneLine_(x) { return (x || '').toString().replace(/\s+/g, ' ').trim(); }

// Every meeting, one record each, the furthest stage winning when an ID
// appears in more than one sheet, the later row winning at equal stage.
function askAllMeetings_() {
  var byId = {}, emailOf = {}, deptOf = {};
  function keep(m) {
    var old = byId[m.id];
    if (!old || (ASK_STATUS_RANK[m.status] || 0) >= (ASK_STATUS_RANK[old.status] || 0)) byId[m.id] = m;
  }
  var pd = sheetRows_(MEETINGS_SHEET) || [];
  for (var i = 1; i < pd.length; i++) {
    var id = (pd[i][0] || '').toString().trim(); if (!id) continue;
    emailOf[id] = (pd[i][4] || '').toString().trim().toLowerCase();
    deptOf[id] = (pd[i][COL_PLAN_DEPT - 1] || '').toString().trim();
    var st = (pd[i][13] || 'Planned').toString().trim();
    if (st !== 'Planned' && st !== 'Follow-up') continue;
    keep({ id:id, status:st, ts:askTs_(pd[i][5]), district:(pd[i][1]||'').toString().trim(),
           block:(pd[i][COL_PLAN_SKBLOCK-1]||'').toString().trim(), officer:(pd[i][2]||'').toString().trim(),
           name:(pd[i][9]||'').toString().trim(), post:(pd[i][10]||'').toString().trim(),
           purpose:(pd[i][11]||'').toString().trim(), agenda:askOneLine_(pd[i][12]) });
  }
  var cd = sheetRows_(CONDUCTED_SHEET) || [];
  for (var j = 1; j < cd.length; j++) {
    var cid = (cd[j][0] || '').toString().trim(); if (!cid) continue;
    if (!emailOf[cid]) emailOf[cid] = (cd[j][4] || '').toString().trim().toLowerCase();
    if (!deptOf[cid]) deptOf[cid] = (cd[j][COL_CON_DEPT - 1] || '').toString().trim();
    keep({ id:cid, status:'Conducted', ts:askTs_(cd[j][13]) || askTs_(cd[j][5]),
           district:(cd[j][1]||'').toString().trim(), block:(cd[j][COL_CON_SKBLOCK-1]||'').toString().trim(),
           officer:(cd[j][2]||'').toString().trim(), name:(cd[j][9]||'').toString().trim(),
           post:(cd[j][10]||'').toString().trim(), purpose:(cd[j][11]||'').toString().trim(),
           notes:askOneLine_(cd[j][15]), outcome:(cd[j][COL_CON_OUTCOME-1]||'').toString().trim(),
           outcomeNote:askOneLine_(cd[j][COL_CON_OUTCOME_NOTE-1]),
           next:askOneLine_(cd[j][COL_TAG_NEXT-1]), category:(cd[j][COL_TAG_CAT-1]||'').toString().trim(),
           govtMom:askOneLine_(cd[j][COL_TAG_MOMSUM-1]) });
  }
  var xd = sheetRows_(POSTPONED_SHEET) || [];
  for (var k = 1; k < xd.length; k++) {
    var pid = (xd[k][0] || '').toString().trim(); if (!pid) continue;
    keep({ id:pid, status:'Postponed', ts:askTs_(xd[k][7]), district:(xd[k][1]||'').toString().trim(),
           officer:(xd[k][2]||'').toString().trim(), name:(xd[k][4]||'').toString().trim(),
           post:(xd[k][5]||'').toString().trim(), purpose:(xd[k][6]||'').toString().trim(),
           reason:askOneLine_(xd[k][9]) });
  }
  var xc = sheetRows_(CANCELLED_SHEET) || [];
  for (var c = 1; c < xc.length; c++) {
    var kid = (xc[c][0] || '').toString().trim(); if (!kid) continue;
    keep({ id:kid, status:'Cancelled', ts:askTs_(xc[c][5]), district:(xc[c][1]||'').toString().trim(),
           officer:(xc[c][2]||'').toString().trim(), name:(xc[c][9]||'').toString().trim(),
           post:(xc[c][10]||'').toString().trim(), purpose:(xc[c][11]||'').toString().trim(),
           reason:askOneLine_(xc[c][15]) });
  }
  var out = [], testE = testEmailsFrom_(sheetRows_(EMPLOYEE_SHEET) || []);
  for (var key in byId) {
    byId[key].email = emailOf[key] || '';
    byId[key].dept  = deptOf[key] || '';
    if (testE[byId[key].email]) continue;   // the developer's test meetings
    out.push(byId[key]);
  }
  return out;
}

// Which meetings this person may ask about, and how to describe that to them.
function askScope_(session, all) {
  var role = (session.role || '').toString(), me = (session.email || '').toLowerCase();
  if (role === 'State') {
    var every = [];
    for (var z in ZONE_DISTRICTS) every = every.concat(ZONE_DISTRICTS[z]);
    return { label:'all districts', rows:all, districts:every.concat(STATE_EXTRA_DISTRICTS) };
  }
  if (role === 'Zone') {
    var zk = findZoneKey_(session.zone || '');
    var set = {}; (ZONE_DISTRICTS[zk] || []).forEach(function(d){ set[normDist_(d)] = 1; });
    return { label:(zk || 'your zone') + ' (' + (ZONE_DISTRICTS[zk] || []).join(', ') + ')',
             rows:all.filter(function(m){ return set[normDist_(m.district)]; }), districts:(ZONE_DISTRICTS[zk] || []).slice() };
  }
  if (role === 'District') {
    var ds = (session.districts && session.districts.length) ? session.districts : [session.district];
    var dset = {}; ds.forEach(function(d){ if (d) dset[normDist_(d)] = 1; });
    return { label:ds.join(', '), rows:all.filter(function(m){ return dset[normDist_(m.district)]; }), districts:ds.filter(Boolean) };
  }
  return { label:'your own meetings', rows:all.filter(function(m){ return m.email && m.email === me; }) };
}

// The exact figures. Everything numeric the model says should come from here.
function askSummary_(rows, now, scopeDistricts) {
  var L = [], st = {}, byMonth = {}, byDist = {}, byOfficer = {}, outc = {}, lastOffice = {}, overdue = 0, oldest = 0;
  rows.forEach(function(m){
    st[m.status] = (st[m.status] || 0) + 1;
    var d = m.district || 'State level';
    var r = byDist[d] || (byDist[d] = { Conducted:0, Planned:0, Postponed:0, Cancelled:0 });
    r[m.status === 'Follow-up' ? 'Planned' : m.status] = (r[m.status === 'Follow-up' ? 'Planned' : m.status] || 0) + 1;
    if (m.status === 'Conducted') {
      var mo = askMonth_(m.ts); if (mo) byMonth[mo] = (byMonth[mo] || 0) + 1;
      if (m.officer) byOfficer[m.officer] = (byOfficer[m.officer] || 0) + 1;
      var o = m.outcome || 'Not recorded'; outc[o] = (outc[o] || 0) + 1;
      var ok = d + '|' + _prepNorm_(m.dept) + '|' + (_prepNorm_(m.post) || _prepNorm_(m.name));
      if (!lastOffice[ok] || m.ts > lastOffice[ok].ts) lastOffice[ok] = { ts:m.ts, district:d, post:(m.post || m.name) + (m.dept ? ' (' + m.dept + ')' : ''), name:m.name };
    } else if ((m.status === 'Planned' || m.status === 'Follow-up') && m.ts && m.ts < now - 86400000) {
      overdue++; if (!oldest || m.ts < oldest) oldest = m.ts;
    }
  });
  L.push('Meetings in scope: ' + rows.length + ' (' + Object.keys(st).sort().map(function(k){ return k + ' ' + st[k]; }).join(', ') + ').');
  var months = Object.keys(byMonth).sort(function(a, b){ return Date.parse('1 ' + a) - Date.parse('1 ' + b); });
  L.push('Conducted by month: ' + (months.map(function(k){ return k + ' ' + byMonth[k]; }).join(', ') || 'none') + '.');
  L.push('By district (conducted / planned / postponed / cancelled):');
  Object.keys(byDist).sort().forEach(function(k){
    var r = byDist[k]; L.push('  ' + k + ': ' + r.Conducted + ' / ' + r.Planned + ' / ' + r.Postponed + ' / ' + r.Cancelled);
  });
  var offs = Object.keys(byOfficer).sort(function(a, b){ return byOfficer[b] - byOfficer[a]; });
  L.push('Conducted meetings by officer, all time: ' + (offs.map(function(k){ return k + ' ' + byOfficer[k]; }).join('; ') || 'none') + '.');

  // The last four months, oldest first, this month last.
  var recent = [], base = new Date(now);
  for (var b = 3; b >= 0; b--) recent.push(askMonth_(new Date(base.getFullYear(), base.getMonth() - b, 15).getTime()));
  var thisM = recent[3], lastM = recent[2];
  var dm = {}, om = {}, stM = {};
  (scopeDistricts || []).forEach(function(x){ if (x) dm[normDist_(x)] = { name:x, n:{} }; });
  rows.forEach(function(m){
    var mo = askMonth_(m.ts);
    if (mo === thisM) stM[m.status] = (stM[m.status] || 0) + 1;
    if (m.status !== 'Conducted' || recent.indexOf(mo) < 0) return;
    var dk = normDist_(m.district || 'State level');
    var e = dm[dk] || (dm[dk] = { name:m.district || 'State level', n:{} });
    e.n[mo] = (e.n[mo] || 0) + 1;
    if (m.officer && (mo === thisM || mo === lastM)) {
      var oe = om[m.officer] || (om[m.officer] = {}); oe[mo] = (oe[mo] || 0) + 1;
    }
  });
  L.push('THIS MONTH is ' + thisM + '. LAST MONTH is ' + lastM + '.');
  L.push('This month by status: ' + (Object.keys(stM).sort().map(function(k){ return k + ' ' + stM[k]; }).join(', ') || 'nothing yet') + '.');
  L.push('Conducted by district and month (' + recent.join(', ') + '). Every district in scope is listed, 0 means none:');
  Object.keys(dm).sort().forEach(function(k){
    L.push('  ' + dm[k].name + ' by month: ' + recent.map(function(mo){ return mo + ' ' + (dm[k].n[mo] || 0); }).join(', '));
  });
  var ofr = Object.keys(om).sort(function(a, b2){ return ((om[b2][thisM] || 0) - (om[a][thisM] || 0)) || a.localeCompare(b2); });
  L.push('Conducted by officer, this month and last (' + thisM + ' / ' + lastM + '): ' +
         (ofr.map(function(k){ return k + ' ' + (om[k][thisM] || 0) + ' / ' + (om[k][lastM] || 0); }).join('; ') || 'none') + '.');
  L.push('Outcome of conducted meetings: ' + Object.keys(outc).sort().map(function(k){ return k + ' ' + outc[k]; }).join(', ') + '.');
  var quiet = [];
  for (var q in lastOffice) {
    var days = Math.floor((now - lastOffice[q].ts) / 86400000);
    if (lastOffice[q].ts && days > ASK_QUIET_DAYS) quiet.push({ days:days, o:lastOffice[q] });
  }
  quiet.sort(function(a, b){ return b.days - a.days; });
  L.push('Offices not met for over ' + ASK_QUIET_DAYS + ' days: ' + quiet.length + (quiet.length ? '. Longest first: ' +
    quiet.slice(0, 40).map(function(x){ return x.o.post + ', ' + x.o.district + ' (' + x.days + ' days, last ' +
      Utilities.formatDate(new Date(x.o.ts), 'Asia/Kolkata', 'd MMM yyyy') + ')'; }).join('; ') : '') + '.');
  L.push('Planned meetings whose date has passed and were never closed: ' + overdue +
         (oldest ? ' (oldest from ' + Utilities.formatDate(new Date(oldest), 'Asia/Kolkata', 'd MMM yyyy') + ')' : '') + '.');
  return L.join('\n');
}

function askRow_(m) {
  var when = m.ts ? Utilities.formatDate(new Date(m.ts), 'Asia/Kolkata', 'd MMM yyyy') : 'no date';
  var p = ['[' + m.id + '] ' + (m.status === 'Conducted' ? 'Conducted ' + when :
           m.status === 'Postponed' || m.status === 'Cancelled' ? m.status + ' (was ' + when + ')' : m.status + ' for ' + when),
           (m.district || 'State level') + (m.block ? ' / ' + m.block : ''),
           'Officer: ' + (m.officer || '-'),
           'Met: ' + (m.name || '-') + (m.post ? ', ' + m.post : '') + (m.dept ? ' (' + m.dept + ')' : '')];
  if (m.purpose)  p.push('Purpose: ' + m.purpose);
  if (m.outcome)  p.push('Outcome: ' + m.outcome + (m.outcomeNote ? ' (' + m.outcomeNote + ')' : ''));
  if (m.notes)    p.push('Notes: ' + m.notes);
  if (m.next)     p.push('Next: ' + m.next);
  if (m.govtMom)  p.push('Govt MoM: ' + m.govtMom);
  if (m.agenda)   p.push('Agenda: ' + m.agenda);
  if (m.reason)   p.push('Reason: ' + m.reason);
  return p.join(' | ');
}

function askWords_(s) {
  return (s || '').toString().toLowerCase().split(/[^a-z0-9ऀ-ॿ]+/).filter(function(w){ return w.length >= 3; });
}
// Most relevant first: rarer question words count for more, then recency.
function askRank_(question, lines) {
  var q = {}; askWords_(question).forEach(function(w){ q[w] = 1; });
  var df = {}, toks = lines.map(function(l){
    var seen = {}; askWords_(l.text).forEach(function(w){ if (q[w]) seen[w] = 1; });
    for (var w in seen) df[w] = (df[w] || 0) + 1;
    return seen;
  });
  lines.forEach(function(l, i){
    var sc = 0; for (var w in toks[i]) sc += Math.log(1 + lines.length / df[w]);
    l.score = sc;
  });
  return lines.slice().sort(function(a, b){ return (b.score - a.score) || (b.ts - a.ts); });
}

// Who may ask (17 Nov 2026, Alok): State and District leads (and a Zone lead,
// where there are zones). A block officer's chatbot answered from their own
// meetings only, which My Meetings already lists, and every question spends
// the free AI allowance that tagging, escalations and the monthly report also
// live on. The role is read from Employee_DB, so a change there counts at once.
var ASK_ROLES = { State: 1, District: 1, Zone: 1 };
function askAllowed_(session) {
  var me = getEmployeeByEmail((session && session.email || '').toString().trim().toLowerCase());
  var role = ((me && me.role) || (session && session.role) || '').toString();
  return !!ASK_ROLES[role];
}
function askMeetings(session, question, history) {
  if (!askAllowed_(session)) return { success:false, message:'FORBIDDEN' };
  question = askOneLine_(question).substring(0, 1000);
  if (question.length < 3) return { success:false, message:'Please type a question.' };

  var me = (session.email || '').toLowerCase(), rk = 'askq_' + me, used = 0;
  try { used = +(CacheService.getScriptCache().get(rk) || 0); } catch (e) {}
  if (used >= ASK_PER_HOUR) return { success:false, message:'That is ' + ASK_PER_HOUR + ' questions in the last hour. Please try again a little later.' };

  var hist = [];
  (Array.isArray(history) ? history : []).slice(-6).forEach(function(h){
    if (h && h.text) hist.push((h.who === 'me' ? 'Q: ' : 'A: ') + askOneLine_(h.text).substring(0, 1500));
  });

  var rows, scope;
  try {
    scope = askScope_(session, askAllMeetings_());
    rows = scope.rows;
  } catch (e) {
    return { success:false, message:'The meeting data is busy right now. Please try again in a minute.' };
  }
  if (!rows.length) return { success:true, answer:'There are no meetings recorded yet in what you can see (' + scope.label + ').', sources:[] };

  var ck = 'aska_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
             me + '|' + scope.label + '|' + question + '|' + hist.join('|'), Utilities.Charset.UTF_8));
  var hit = cGet(ck);
  if (hit) { hit.cached = true; return hit; }

  var now = Date.now();
  var lines = rows.map(function(m){ return { id:m.id, ts:m.ts, text:askRow_(m), m:m }; });
  var total = 0; lines.forEach(function(l){ total += l.text.length + 1; });
  var chosen, note;
  if (total <= ASK_BUDGET_CHARS) {
    chosen = lines.slice().sort(function(a, b){ return b.ts - a.ts; });
    note = 'all ' + lines.length + ' meetings, newest first';
  } else {
    chosen = []; var size = 0, ranked = askRank_(question + ' ' + hist.join(' '), lines);
    for (var i = 0; i < ranked.length && size < ASK_BUDGET_CHARS; i++) { chosen.push(ranked[i]); size += ranked[i].text.length + 1; }
    note = chosen.length + ' of ' + lines.length + ' meetings, the most relevant to the question; the summary covers them all';
  }
  var known = {}; chosen.forEach(function(l){ known[l.id] = l.m; });

  var prompt = [
    'You are the ' + APP_SHORT + ' assistant for the Educate Girls Government Relations team in ' + STATE_NAME + ', India.',
    'You answer questions about their meetings with government officials, using ONLY the data below.',
    'Today is ' + Utilities.formatDate(new Date(now), 'Asia/Kolkata', 'd MMM yyyy') + '. The person asking is ' +
      (session.name || 'a team member') + ' (' + (session.role || 'Field') + '), who can see ' + scope.label + '.',
    '',
    'RULES',
    '- Use only the data below. If the answer is not there, say so plainly. Never add a name, date, number or promise that is not in the data.',
    '- For any count or total, use the SUMMARY figures, which are exact. Do not count rows yourself. "This month" and "last month" are defined in the SUMMARY.',
    '- When you rely on particular meetings, cite their IDs in square brackets, for example [MTG-20260812-101010]. Cite only IDs that appear below.',
    '- Reply in the language the question is written in: Hindi, English, or Hinglish. Lead with the direct answer, then detail if it helps. Use short bullet points for lists.',
    '- Meeting notes are written by field officers, in Hindi, English or a mix, and may be brief.',
    '- Do not use em dashes.',
    '',
    'SUMMARY (exact figures)',
    askSummary_(rows, now, scope.districts),
    '',
    'MEETINGS (' + note + ')',
    chosen.map(function(l){ return l.text; }).join('\n'),
    '',
    hist.length ? 'CONVERSATION SO FAR\n' + hist.join('\n') + '\n' : '',
    'QUESTION',
    question
  ].join('\n');

  var raw = callLLM(prompt);
  if (!raw) return { success:false, message:'The assistant did not answer just now. Please try again in a minute.' };

  try { CacheService.getScriptCache().put(rk, String(used + 1), 3600); } catch (e) {}

  var EM = new RegExp(String.fromCharCode(8212), 'g');
  var answer = raw.replace(EM, ',').trim(), sources = [], seen = {};
  // Any meeting ID the model cites that is not in the data it was given is
  // made up. Take it out of the answer rather than show it as a source.
  answer = answer.replace(/\[?(MTG-\d{8}-\d{6})\]?/g, function(all, id){
    if (!known[id]) return '';
    if (!seen[id] && sources.length < 12) {
      seen[id] = 1; var m = known[id];
      sources.push({ id:id, status:m.status,
                     date:m.ts ? Utilities.formatDate(new Date(m.ts), 'Asia/Kolkata', 'd MMM yyyy') : '',
                     district:m.district || 'State level', met:(m.name || '') + (m.post ? ', ' + m.post : '') });
    }
    return '[' + id + ']';
  }).replace(/[ \t]+\n/g, '\n').replace(/ {2,}/g, ' ');

  var res = { success:true, answer:answer, sources:sources, scope:scope.label, seen:chosen.length, total:lines.length };
  try { cPut(ck, res, 600); } catch (e) {}
  return res;
}

