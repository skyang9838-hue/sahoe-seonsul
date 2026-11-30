/**
 * 꼬꼬의 첫 출근 — 서버 (Google Apps Script + 구글 시트, 3문항·9칸판)
 *
 * 6학년 사회 [6사11-01] 서·논술형 평가 웹앱의 저장·교사 서버. 2D 판 웹앱/src/Code.js를 3문항판으로 옮겼다.
 * 스프레드시트에 연결된(컨테이너 바인딩) 스크립트로 쓴다. 게임·교사 화면은 GitHub Pages에 있고,
 * 이 스크립트는 웹앱(/exec)으로 배포해 doPost 하나로 모든 요청을 받는다.
 * 요청 = Content-Type text/plain 에 JSON 한 덩어리 {action, ...}  (브라우저 사전 요청(CORS preflight)을 피하려고 text/plain)
 * 응답 = JSON. 약속 전체는 game/src/srv.js 맨 위 주석과 같다.
 *
 * 시트 탭
 *   답안     A 반 | B 번호 | C~K a0~a8 (1(1)가계·1(1)기업·1(2)①·1(2)②·2가)·2나)·3가)·3나)문제점·3나)개선)
 *            | L 상태 | M 진행 | N 마지막 저장 | O 제출 시각 | P 최초 접속
 *   채점     A 반 | B 번호 | C~F 1번·2번·3번·종합 임시 | G 확인 | H~K 1번·2번·3번·종합 확정 | L 종합 직접 | M 교사 수정 시각
 *   설정     A 반 | B 마감(Y/빈칸) | C 바뀐 시각
 *   명단     A 반 | B 번호 | C 이름   (선택. 교사가 직접 붙여 넣는다 — 앱은 학생 명단 파일을 읽지 않는다)
 *   인정단어 (숨김) A열에 인정 단어 JSON을 나눠 담는다. setupKeywords()로 넣는다.
 *
 * 비밀 두 가지는 코드에 넣지 않는다
 *   - 교사 비밀번호: 'teacher' 고정 (login_)
 *   - 인정 단어: 숨김 탭 '인정단어' (없으면 스크립트 속성 KEYWORDS_JSON)
 *
 * 동시 접속: 새 줄을 붙이거나 줄을 옮기는 요청(register 새 학생·grade·gradeBulk·close·sortSheets)은 스크립트 락 안에서 쓴다.
 * 학생 save·submit은 자기 줄 C~O열만 고치므로 락 없이 쓴다 (11/28: 3반 수업에서 락 대기가 쌓여 제출이 실패함 → write_ 주석).
 */

var TZ = 'Asia/Seoul';
var N_ANS = 9;
var SH_ANS = '답안', SH_GRADE = '채점', SH_SET = '설정', SH_ROSTER = '명단', SH_KW = '인정단어';

var ANS_HEAD = ['반', '번호', '1(1) 가계', '1(1) 기업', '1(2) ①', '1(2) ②', '2 가)', '2 나)', '3 가)', '3 나) 문제점', '3 나) 개선',
                '상태', '진행', '마지막 저장', '제출 시각', '최초 접속'];
var A_ANS = 3;              // C열 = a0
var A_STATUS = 12;          // L
var A_PROG = 13;            // M
var A_SAVED = 14;           // N
var A_SUBMIT = 15;          // O
var A_FIRST = 16;           // P
var A_LAST = 16;

var GRADE_HEAD = ['반', '번호', '1번 임시', '2번 임시', '3번 임시', '종합 임시', '확인', '1번 확정', '2번 확정', '3번 확정', '종합 확정', '종합 직접', '교사 수정 시각'];
var G_AUTO = 3, G_CHECK = 7, G_FINAL = 8, G_DIRECT = 12, G_AT = 13, G_LAST = 13;
var ITEMS = ['1', '2', '3', '종합'];
var MARKS = ['◎', '○', '△', ''];

var SET_HEAD = ['반', '마감', '바뀐 시각'];
var ROSTER_HEAD = ['반', '번호', '이름'];

var ST_WORK = '작성중', ST_DONE = '제출완료';
var TOKEN_HOURS = 6;
var MAX_TEXT = 3000;        // 칸 하나 최대 글자 수
var KW_CHUNK = 40000;       // 시트 칸 하나에 5만 자까지 들어가므로 4만 자씩 나눈다
var SORT_QUIET = 180;       // sortSheets: 최근 이 초 안에 학생 저장·접속이 있으면 답안 탭 줄을 옮기지 않는다

/* ── 웹앱 진입점 ─────────────────────────── */

var GAME_BASE = 'https://skyang9838-hue.github.io/sahoe-seonsul/';

/**
 * 서버 주소(/exec)를 브라우저로 열면 = 우리 반 주소 안내 (11/28 설치 안내, 11/29 주소 하나로).
 * 다른 학교 선생님은 사본 시트 → 웹 앱 배포 → 나온 주소를 열기만 하면 우리 반 주소를 받는다(어디에 붙여 넣을 필요 없음).
 * 게임은 POST만 쓰므로 GET은 이 안내 화면 전용. ?ping 이면 예전처럼 JSON.
 */
function doGet(e) {
  if (e && e.parameter && 'ping' in e.parameter) return json_({ ok: true, msg: '꼬꼬의 첫 출근 서버가 켜져 있어요. 게임에서 POST로 부릅니다.' });
  var url = String(ScriptApp.getService().getUrl() || '');
  var m = /\/s\/([A-Za-z0-9_-]+)\/exec/.exec(url);   // dev(테스트) 주소는 학생이 못 들어온다
  var html = welcomePage_(m ? m[1] : '');
  return HtmlService.createHtmlOutput(html).setTitle('꼬꼬의 첫 출근 · 우리 반 주소').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** 설치 완료 화면: 게임 첫 화면과 같은 모습(포스터 하늘에 제목, 크림색 카드, 주황 단추). id는 [A-Za-z0-9_-]만 들어온다. */
function welcomePage_(id) {
  var game = GAME_BASE + '?s=' + id;
  var css = 'html,body{margin:0;min-height:100%}' +
    'body{min-height:100vh;background:#a9d8f5 url(' + GAME_BASE + 'assets/title/poster.jpg?v=2) center top/cover no-repeat fixed;font-family:"Gowun Dodum","Malgun Gothic",sans-serif;color:#3b2a1e;text-align:center}' +
    'main{padding:8px 14px 18px}' +
    'h1{margin:0 0 8px;line-height:1.2;font-family:Jua,"Malgun Gothic",sans-serif;font-weight:400;font-size:clamp(38px,6vw,62px);color:#fff;letter-spacing:2px;-webkit-text-stroke:2px #8a3510;text-shadow:0 5px 0 #c24d18,0 9px 0 rgba(59,42,30,.3)}' +
    '.card{box-sizing:border-box;width:min(660px,100%);margin:0 auto;padding:14px 22px 12px;background:rgba(255,248,236,.95);border:3px solid rgba(59,42,30,.8);border-radius:22px;box-shadow:0 6px 0 rgba(0,0,0,.2)}' +
    'h2{margin:0 0 10px;font-family:Jua,"Malgun Gothic",sans-serif;font-weight:400;font-size:25px}' +
    '.url{display:flex;gap:8px;margin-bottom:12px}' +
    'input{flex:1;min-width:0;font:inherit;font-size:14px;padding:9px 12px;border:2px solid #e6d6c0;border-radius:12px;background:#fff;color:#3b2a1e}' +
    'button,.go{font-family:Jua,"Malgun Gothic",sans-serif;cursor:pointer;text-decoration:none;white-space:nowrap}' +
    'button{font-size:17px;padding:8px 18px;border:2px solid #3b2a1e;border-bottom-width:5px;border-radius:12px;background:#fff;color:#3b2a1e}' +
    '.go{display:inline-block;font-size:23px;padding:10px 40px;border:2px solid #c24d18;border-radius:16px;background:#e8662c;color:#fff;box-shadow:0 5px 0 #8a3510}' +
    '.go:active{transform:translateY(3px);box-shadow:0 2px 0 #8a3510}' +
    'ol{list-style:none;display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 6px;padding:0}' +
    'li{flex:1 1 170px;background:#fff;border:2px solid #ead9bf;border-radius:14px;padding:8px 8px 9px;font-size:13.5px;line-height:1.5;word-break:keep-all}' +
    'li b{display:block;font-family:Jua,"Malgun Gothic",sans-serif;font-weight:400;font-size:16px;color:#c24d18}' +
    '.fine{margin:0;font-size:12.5px;color:#7a6555;word-break:keep-all}';
  var body = id
    ? '<h2>설치 끝! 우리 반 게임이 생겼어요</h2>' +
      '<div class="url"><input id="u" readonly aria-label="우리 반 주소" value="' + game + '" onclick="this.select()">' +
      '<button type="button" onclick="var u=document.getElementById(\'u\'),b=this;u.select();try{document.execCommand(\'copy\')}catch(e){}if(navigator.clipboard)navigator.clipboard.writeText(u.value).catch(function(){});b.textContent=\'복사됨!\'">주소 복사</button></div>' +
      '<a class="go" href="' + game + '" target="_blank" rel="noopener">우리 반 게임 열기</a>' +
      '<ol><li><b>① 즐겨찾기</b>게임을 열고 Ctrl + D</li>' +
      '<li><b>② 학생에게</b>이 주소를 그대로 알려 주세요</li>' +
      '<li><b>③ 선생님은</b>첫 화면 오른쪽 아래 교사 관리 → 비밀번호 teacher</li></ol>' +
      '<p class="fine">학생 답은 선생님 구글 시트에만 저장돼요. 수업 전에 없는 반(예: 9반)으로 한 번 해 보세요.</p>'
    : '<h2>주소를 읽지 못했어요</h2><p class="fine">Apps Script의 배포 → 배포 관리에서 웹 앱 URL을 다시 열어 주세요.</p>';
  return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<link href="https://fonts.googleapis.com/css2?family=Gowun+Dodum&family=Jua&display=swap" rel="stylesheet">' +
    '<style>' + css + '</style></head><body><main><h1>꼬꼬의 첫 출근</h1><section class="card">' + body + '</section></main></body></html>';
}

function doPost(e) {
  var body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return json_({ ok: false, msg: '요청 형식이 맞지 않아요.' }); }
  return json_(route_(body || {}));
}

/** action 이름 → 처리 함수. 교사 요청은 토큰을 먼저 본다. */
function route_(b) {
  try {
    switch (b.action) {
      case 'register': return register_(b.ban, b.num);
      case 'save':     return write_(b, false);
      case 'submit':   return write_(b, true);
      case 'login':    return login_(b.pw);
      case 'list':
      case 'keywords':
      case 'grade':
      case 'gradeBulk':
      case 'close':
      case 'sortSheets':
        if (!checkToken_(b.token)) return { ok: false, auth: false, msg: '다시 로그인해 주세요.' };
        if (b.action === 'list') return list_(b.ban);
        if (b.action === 'keywords') return keywords_();
        if (b.action === 'grade') return grade_(b.ban, b.num, b.item, b.value);
        if (b.action === 'gradeBulk') return gradeBulk_(b.ban, b.list);
        if (b.action === 'sortSheets') return sortSheets_();
        return close_(b.ban, b.on);
      default: return { ok: false, msg: '알 수 없는 요청이에요.' };
    }
  } catch (err) {
    return { ok: false, msg: '서버에서 문제가 생겼어요. (' + err + ')' };
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ── 작은 도구 ───────────────────────────── */

function now_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); }
function norm_(v) { return String(v == null ? '' : v).replace(/^\s+|\s+$/g, ''); }
/** 반·번호: 숫자 1~2자리만 받고 앞의 0을 뗀다. exam.js의 digits()와 같은 규칙. */
function digits_(v) { v = norm_(v); return /^\d{1,2}$/.test(v) ? String(parseInt(v, 10)) : ''; }
/** 시트가 날짜 값으로 바꿔 놓은 칸도 글자로 돌려준다. */
function txt_(v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss') : String(v == null ? '' : v); }
/** 화면에 보이는 시각은 분까지(로컬 스텁과 같은 모양). */
function short_(v) { return txt_(v).slice(0, 16); }
function blank_() { var a = []; for (var i = 0; i < N_ANS; i++) a.push(''); return a; }
/** 학생 글이 =, +, -, @로 시작하면 시트가 수식으로 읽지 않게 앞에 ' 를 붙인다(시트에는 안 보이고 읽으면 원래 글). */
function safe_(v) {
  v = String(v == null ? '' : v);
  if (v.length > MAX_TEXT) v = v.slice(0, MAX_TEXT);
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function lock_(ms) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(ms); return lock; } catch (e) { return null; }
}
/** 락을 놓기 전에 시트 쓰기를 확정한다 (11/28 부하 시험: flush 없이 놓으면 다음 요청이 옛 getLastRow를 보고 같은 줄에 새 학생을 덮어씀 — 30명 중 3명 사라짐) */
function unlock_(lock) {
  try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
}

/* ── 시트 준비 ───────────────────────────── */

function ss_() { return SpreadsheetApp.getActive(); }

/** 탭이 없으면 머리줄을 넣어 만든다. 있으면 머리줄이 그대로인지 본다(열을 끼우거나 지우면 엉뚱한 칸에 쓰게 되므로). */
function sheet_(name, head, setupFn) {
  var ss = ss_();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    try { sh = ss.insertSheet(name); }
    catch (e) {   // 다른 요청이 방금 만든 탭 (새 시트에 첫 학생들이 한꺼번에 들어올 때, 11/28 부하 시험)
      SpreadsheetApp.flush();
      sh = SpreadsheetApp.openById(ss.getId()).getSheetByName(name);
      if (!sh) throw e;
      return sh;
    }
    if (sh.getMaxColumns() < head.length) sh.insertColumnsAfter(sh.getMaxColumns(), head.length - sh.getMaxColumns());
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#fdf3e1');
    sh.setFrozenRows(1);
    sh.getRange(1, 1, sh.getMaxRows(), head.length).setNumberFormat('@');   // 반·번호·답·시각을 모두 글자로
    if (setupFn) setupFn(sh);
    return sh;
  }
  var cur = sh.getRange(1, 1, 1, head.length).getValues()[0];
  for (var i = 0; i < head.length; i++) {
    if (norm_(cur[i]) !== head[i]) throw new Error(name + ' 탭의 머리줄(' + (i + 1) + '번째 열 "' + head[i] + '")을 확인해 주세요.');
  }
  return sh;
}

function ansSheet_() {
  return sheet_(SH_ANS, ANS_HEAD, function (sh) {
    var w = [44, 48, 90, 90, 110, 110, 260, 260, 260, 260, 260, 70, 50, 130, 130, 130];
    for (var i = 0; i < w.length; i++) sh.setColumnWidth(i + 1, w[i]);
    sh.getRange(1, A_ANS, sh.getMaxRows(), N_ANS).setWrap(true).setVerticalAlignment('top');
  });
}
function gradeSheet_() { return sheet_(SH_GRADE, GRADE_HEAD); }
function setSheet_() { return sheet_(SH_SET, SET_HEAD); }
function rosterSheet_() { return sheet_(SH_ROSTER, ROSTER_HEAD); }

/** 데이터 행(2행부터) 전체. 비어 있으면 []. */
function rows_(sh, ncol) {
  var last = sh.getLastRow();
  return last >= 2 ? sh.getRange(2, 1, last - 1, ncol).getValues() : [];
}
/**
 * 데이터 행을 반 → 번호 순(숫자로)으로 줄 통째로 다시 놓는다. 이미 그 순서면 아무것도 안 쓴다.
 * 락 안에서만 부른다(모든 쓰기가 매번 findRow_로 줄을 새로 찾으므로 줄 위치가 바뀌어도 안전).
 * 다시 쓸 때 safe_로 =,+,-,@ 앞에 ' 를 붙여 학생 글이 수식이 되지 않게 한다. (11/26 사용자: 시트를 1반·2반·3반, 반 안에서 번호순으로)
 */
function sortByBanNum_(sh, ncol) {
  var last = sh.getLastRow();
  if (last < 3) return false;
  var rng = sh.getRange(2, 1, last - 1, ncol);
  var vals = rng.getValues();
  var key = function (v) { var d = digits_(v); return d === '' ? 1e9 : Number(d); };
  var idx = vals.map(function (r, i) { return i; });
  idx.sort(function (a, b) { return (key(vals[a][0]) - key(vals[b][0])) || (key(vals[a][1]) - key(vals[b][1])) || (a - b); });
  var moved = idx.some(function (v, i) { return v !== i; });
  if (!moved) return false;
  rng.setValues(idx.map(function (i) { return vals[i].map(function (v) { return safe_(txt_(v)); }); }));
  return true;
}
/** 'yyyy-MM-dd HH:mm:ss'(서울) 글자 → 밀리초. 못 읽으면 0. */
function atMs_(v) {
  if (v instanceof Date) return v.getTime();
  var m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(String(v == null ? '' : v));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 9, +m[5], +m[6]) : 0;
}
/** 최근 SORT_QUIET초 안에 저장(N)이나 첫 접속(P)이 있는 학생 줄이 있나 — 있으면 수업 중이라 줄을 옮기지 않는다. */
function recentWork_(sh) {
  var last = sh.getLastRow();
  if (last < 2) return false;
  var lim = Date.now() - SORT_QUIET * 1000;
  return sh.getRange(2, A_SAVED, last - 1, A_FIRST - A_SAVED + 1).getValues().some(function (r) {
    return atMs_(r[0]) > lim || atMs_(r[A_FIRST - A_SAVED]) > lim;
  });
}
/** 교사·운영용: 답안·채점 두 탭을 반·번호 순으로. 학생 저장은 락 없이 줄 번호로 쓰므로, 수업 중(최근 저장이 있으면)에는 답안 탭을 옮기지 않는다. */
function sortSheets_() {
  var lock = lock_(30000);
  if (!lock) return { ok: false, msg: '잠시 뒤 다시 눌러 주세요.' };
  try {
    var shA = ansSheet_(), busy = recentWork_(shA);
    var a = busy ? false : sortByBanNum_(shA, A_LAST), g = sortByBanNum_(gradeSheet_(), G_LAST);
    return busy ? { ok: true, answers: false, grades: g, answersBusy: true, msg: '학생이 아직 쓰는 중이라 답안 탭은 수업이 끝난 뒤 정렬해요.' }
                : { ok: true, answers: a, grades: g };
  } finally { unlock_(lock); }
}

/** 반·번호가 같은 행 번호(시트 기준). 없으면 0. */
function findRow_(rows, ban, num) {
  for (var i = 0; i < rows.length; i++) if (digits_(rows[i][0]) === ban && digits_(rows[i][1]) === num) return i + 2;
  return 0;
}

function closedMap_() {
  var m = {};
  var sh = ss_().getSheetByName(SH_SET);
  if (!sh) return m;
  rows_(sh, 2).forEach(function (r) { var b = digits_(r[0]); if (b && norm_(r[1]) === 'Y') m[b] = true; });
  return m;
}
function isClosed_(ban) { return !!closedMap_()[ban]; }

/** 처음 한 번: 편집기에서 실행하면 탭 다섯 개를 만든다(안 해도 첫 요청 때 필요한 탭은 저절로 생긴다). */
function setup() {
  var lock = lock_(30000);
  if (!lock) throw new Error('잠시 뒤 다시 실행해 주세요.');
  try {
    ansSheet_(); gradeSheet_(); setSheet_(); rosterSheet_();
    kwSheet_();
    Logger.log('탭 준비 끝: 답안·채점·설정·명단·인정단어(숨김)');
  } finally { unlock_(lock); }
}

/* ── 학생: 등록 / 이어하기 ───────────────── */

function register_(ban, num) {
  if (!norm_(ban) || !norm_(num)) return { ok: false, msg: '반과 번호를 골라 주세요.' };
  ban = digits_(ban); num = digits_(num);
  if (!ban || !num) return { ok: false, msg: '반과 번호는 숫자로만 적어 주세요.' };

  var closed = isClosed_(ban);
  var found = function (sh) {
    var rows = rows_(sh, A_LAST), row = findRow_(rows, ban, num);
    if (!row) return null;
    var r = rows[row - 2];
    return {
      ok: true, row: row,
      answers: r.slice(A_ANS - 1, A_ANS - 1 + N_ANS).map(function (v) { return txt_(v); }),
      submitted: norm_(r[A_STATUS - 1]) === ST_DONE,
      submittedAt: short_(r[A_SUBMIT - 1]),
      progress: Number(r[A_PROG - 1]) || 0,
      closed: closed
    };
  };
  // 이미 있는 학생(새로고침·이어하기)은 읽기만 하므로 락 없이
  if (ss_().getSheetByName(SH_ANS)) { var again = found(ansSheet_()); if (again) return again; }

  var lock = lock_(30000);
  if (!lock) return { ok: false, msg: '지금 접속이 몰려 있어요. 잠시 뒤 다시 눌러 주세요.' };
  try {
    var sh = ansSheet_();
    var had = found(sh);   // 락을 기다리는 사이 같은 번호가 먼저 들어왔으면 그 줄
    if (had) return had;
    var row = sh.getLastRow() + 1;
    var line = [ban, num].concat(blank_()).concat([ST_WORK, 0, '', '', now_()]);
    // 새 줄은 맨 끝에 붙인다. 학생 저장이 락 없이 줄 번호로 쓰므로 수업 중에는 줄을 옮기지 않는다(정렬은 sortSheets, 11/28)
    sh.getRange(row, 1, 1, A_LAST).setValues([line]);
    return { ok: true, row: row, answers: blank_(), submitted: false, submittedAt: '', progress: 0, closed: closed };
  } finally {
    unlock_(lock);
  }
}

/* ── 학생: 저장 / 제출 ───────────────────── */

/** save(final=false)와 submit(final=true). 마감된 반은 거부. 제출한 뒤에도 마감 전이면 받는다(다시 제출하면 제출 시각만 새로). */
function write_(b, final) {
  var ban = digits_(b.ban), num = digits_(b.num), answers = b.answers;
  if (!ban || !num) return { ok: false, msg: '반·번호 정보가 없어요. 새로고침한 뒤 다시 들어와 주세요.' };
  if (!Array.isArray(answers) || answers.length !== N_ANS) return { ok: false, msg: '새로고침한 뒤 다시 들어와 주세요.' };

  // 락 없이 쓴다 (11/28 3반 수업 뒤 고침): 예전엔 저장마다 스크립트 락(대기 10초)을 잡아 한 반이 5초마다 저장하면 줄이 밀려
  // '저장이 몰려 있어요'로 거부됐고, 게임은 거부를 다시 보내지 않아 제출이 실패했다. 이 요청은 자기 줄 C~O열만 고치고,
  // 줄은 등록 때 맨 끝에 붙기만 하며(락 안) 수업 중에는 옮기지 않으므로(sortSheets가 최근 저장을 보면 건너뜀) 락이 필요 없다.
  // 읽기도 반·번호 두 열 + 자기 줄 네 칸만 해서 실행 시간을 줄였다.
  if (isClosed_(ban)) return { ok: false, closed: true, msg: '선생님이 마감했어요. 이제 답을 고칠 수 없어요.' };
  var notReg = { ok: false, msg: '등록되지 않은 번호예요. 새로고침한 뒤 다시 들어와 주세요.' };
  if (!ss_().getSheetByName(SH_ANS)) return notReg;
  var sh = ansSheet_();   // 머리줄 확인
  var last = sh.getLastRow();
  var row = last >= 2 ? findRow_(sh.getRange(2, 1, last - 1, 2).getValues(), ban, num) : 0;
  if (!row) return notReg;
  var cur = sh.getRange(row, A_STATUS, 1, A_SUBMIT - A_STATUS + 1).getValues()[0];   // L 상태 · M 진행 · N 마지막 저장 · O 제출 시각

  var at = now_();
  var done = norm_(cur[0]) === ST_DONE || final;
  var submittedAt = final ? at : txt_(cur[A_SUBMIT - A_STATUS]);
  var prog = Math.max(Number(cur[A_PROG - A_STATUS]) || 0, Math.min(99, Number(b.progress) || 0));
  var vals = answers.map(safe_).concat([done ? ST_DONE : ST_WORK, prog, at, submittedAt]);
  sh.getRange(row, A_ANS, 1, N_ANS + 4).setValues([vals]);
  return { ok: true, at: short_(at), submitted: done, submittedAt: short_(submittedAt), closed: false };
}

/* ── 교사: 로그인·토큰 ───────────────────── */

function login_(pw) {
  // 11/16 사용자: 비밀번호는 쉽게 'teacher'로 (게임 화면의 작은 '교사 관리' 버튼으로 들어옴)
  // 11/29 사용자: 모두 'teacher'로 통일. (Secret.js의 TEACHER_PW_OVERRIDE가 있으면 그 값 — 지금은 안 씀)
  var real = (typeof TEACHER_PW_OVERRIDE !== 'undefined' && TEACHER_PW_OVERRIDE) ? String(TEACHER_PW_OVERRIDE) : 'teacher';
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('pwfail')) || 0;
  if (fails >= 10) return { ok: false, msg: '비밀번호를 여러 번 틀렸어요. 10분 뒤 다시 해 주세요.' };
  if (String(pw == null ? '' : pw) !== real) {
    cache.put('pwfail', String(fails + 1), 600);
    return { ok: false, msg: '비밀번호가 맞지 않아요.' };
  }
  var token = Utilities.getUuid();
  cache.put('tok:' + token, '1', TOKEN_HOURS * 3600);
  return { ok: true, token: token, hours: TOKEN_HOURS };
}

function checkToken_(token) {
  token = norm_(token);
  if (!token) return false;
  return CacheService.getScriptCache().get('tok:' + token) === '1';
}

/* ── 교사: 반 답안·채점 보기 ─────────────── */

function list_(ban) {
  var ss = ss_();
  var shA = ss.getSheetByName(SH_ANS), shG = ss.getSheetByName(SH_GRADE), shR = ss.getSheetByName(SH_ROSTER);
  var ans = shA ? rows_(shA, A_LAST) : [];
  var grd = shG ? rows_(shG, G_LAST) : [];
  var ros = shR ? rows_(shR, 3) : [];

  var bset = {};
  ans.concat(ros).forEach(function (r) { var b = digits_(r[0]); if (b) bset[b] = true; });
  var bans = Object.keys(bset).sort(function (x, y) { return x - y; });
  ban = digits_(ban);
  if (!ban) return { ok: true, ban: '', bans: bans, closed: false, students: [] };

  var names = {}, nums = {};
  ros.forEach(function (r) { if (digits_(r[0]) === ban && digits_(r[1])) { names[digits_(r[1])] = norm_(r[2]); nums[digits_(r[1])] = true; } });
  var byNum = {};
  ans.forEach(function (r, i) { if (digits_(r[0]) === ban && digits_(r[1])) { byNum[digits_(r[1])] = { r: r, row: i + 2 }; nums[digits_(r[1])] = true; } });
  var gBy = {};
  grd.forEach(function (r) { if (digits_(r[0]) === ban && digits_(r[1])) gBy[digits_(r[1])] = r; });

  var students = Object.keys(nums).sort(function (x, y) { return x - y; }).map(function (n) {
    var a = byNum[n], r = a ? a.r : null;
    return {
      num: n, name: names[n] || '', row: a ? a.row : 0, registered: !!a,
      answers: r ? r.slice(A_ANS - 1, A_ANS - 1 + N_ANS).map(function (v) { return txt_(v); }) : blank_(),
      submitted: !!(r && norm_(r[A_STATUS - 1]) === ST_DONE),
      submittedAt: r ? short_(r[A_SUBMIT - 1]) : '',
      savedAt: r ? short_(r[A_SAVED - 1]) : '',
      progress: r ? (Number(r[A_PROG - 1]) || 0) : 0,
      grade: gradeObj_(gBy[n])
    };
  });
  return { ok: true, ban: ban, bans: bans, closed: isClosed_(ban), students: students };
}

function gradeObj_(r) {
  var g = { auto: {}, check: false, final: {}, direct: false, at: '' };
  for (var i = 0; i < ITEMS.length; i++) {
    g.auto[ITEMS[i]] = r ? norm_(r[G_AUTO - 1 + i]) : '';
    g.final[ITEMS[i]] = r ? norm_(r[G_FINAL - 1 + i]) : '';
  }
  if (r) { g.check = norm_(r[G_CHECK - 1]) === 'Y'; g.direct = norm_(r[G_DIRECT - 1]) === 'Y'; g.at = txt_(r[G_AT - 1]); }
  return g;
}

/* ── 교사: 인정 단어 ─────────────────────── */

function kwSheet_() {
  var ss = ss_();
  var sh = ss.getSheetByName(SH_KW);
  if (!sh) { sh = ss.insertSheet(SH_KW); sh.getRange(1, 1, sh.getMaxRows(), 1).setNumberFormat('@'); }
  sh.hideSheet();
  return sh;
}

function readKeywords_() {
  var sh = ss_().getSheetByName(SH_KW);
  var text = '';
  if (sh && sh.getLastRow() >= 1) {
    text = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().map(function (r) { return txt_(r[0]); }).join('');
  }
  if (!norm_(text)) text = PropertiesService.getScriptProperties().getProperty('KEYWORDS_JSON') || '';
  // 숨김 탭·속성이 비어 있으면 함께 든 Keywords.js의 공개 인정 단어 (11/28: 사본 시트 설치는 setupKeywords 없이 바로 쓰게)
  if (!norm_(text) && typeof KEYWORDS_DEFAULT !== 'undefined') return KEYWORDS_DEFAULT;
  if (!norm_(text)) return null;
  return JSON.parse(text);
}

function keywords_() {
  var kw;
  try { kw = readKeywords_(); } catch (e) { return { ok: false, msg: '인정 단어 JSON이 깨져 있어요. setupKeywords를 다시 실행해 주세요.' }; }
  if (!kw || !kw.fields) return { ok: false, msg: '인정 단어가 아직 없어요. 배포 안내 4단계(setupKeywords)를 해 주세요.' };
  return { ok: true, keywords: kw };
}

/** 인정 단어 JSON(문자열이나 객체)을 숨김 탭에 넣는다. 반환 = 칸별 단어 수 요약. */
function setupKeywords_(src) {
  var obj = typeof src === 'string' ? JSON.parse(src) : src;
  if (!obj || !obj.fields) throw new Error('인정 단어 JSON에 fields가 없어요. server/private/keywords.json 내용을 통째로 붙여 넣어 주세요.');
  var need = ['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'];
  for (var i = 0; i < need.length; i++) if (!obj.fields[need[i]]) throw new Error('인정 단어 JSON에 ' + need[i] + ' 칸이 없어요.');
  var text = JSON.stringify(obj);
  var chunks = [];
  for (var p = 0; p < text.length; p += KW_CHUNK) chunks.push([text.slice(p, p + KW_CHUNK)]);
  var lock = lock_(30000);
  if (!lock) throw new Error('잠시 뒤 다시 실행해 주세요.');
  try {
    var sh = kwSheet_();
    if (sh.getLastRow() >= 1) sh.getRange(1, 1, sh.getLastRow(), 1).clearContent();
    sh.getRange(1, 1, chunks.length, 1).setValues(chunks);
  } finally { unlock_(lock); }
  var sum = need.map(function (k) {
    var f = obj.fields[k], n = 0;
    (f.groups || []).forEach(function (g) { n += (g.words || []).length; });
    return k + ':' + (f.type === 'choice' ? '기호' : n);
  }).join(' ');
  return '인정 단어를 넣었어요 (' + text.length + '자, 칸 ' + chunks.length + '개). ' + sum;
}

/**
 * 편집기에서 한 번 실행: 인정 단어 넣기.
 *   1) Apps Script에 파일을 하나 더 만들고(이름 예: 붙여넣기) 한 줄로
 *        var KEYWORDS_PASTE = { ...server/private/keywords.json 내용 그대로... };
 *   2) 위쪽 함수 고르기에서 setupKeywords → 실행 → 실행 로그에 "인정 단어를 넣었어요"가 보이면 끝
 *   3) 붙여넣기 파일은 지운다(단어는 숨김 탭에 남는다)
 * (이름 끝에 _가 붙은 함수는 편집기 실행 목록에 안 보여서, 실제 일은 setupKeywords_가 하고 이 함수는 부르기만 한다)
 */
function setupKeywords() {
  if (typeof KEYWORDS_PASTE === 'undefined') throw new Error('KEYWORDS_PASTE가 없어요. 배포 안내 4단계대로 붙여넣기 파일을 먼저 만들어 주세요.');
  var msg = setupKeywords_(KEYWORDS_PASTE);
  Logger.log(msg);
  return msg;
}

/* ── 교사: 판정 저장 ─────────────────────── */

/** 채점 탭에서 그 학생 행(없으면 새로 만든 행 번호와 빈 줄). 락 안에서 부른다. */
function gradeRow_(sh, rows, ban, num) {
  var row = findRow_(rows, ban, num);
  if (row) return { row: row, line: rows[row - 2].slice() };
  var line = [ban, num]; for (var i = 2; i < G_LAST; i++) line.push('');
  rows.push(line);
  return { row: rows.length + 1, line: line.slice() };
}

function validMark_(item, value) { return ITEMS.indexOf(String(item)) >= 0 && MARKS.indexOf(String(value)) >= 0; }

function grade_(ban, num, item, value) {
  ban = digits_(ban); num = digits_(num);
  item = String(item == null ? '' : item); value = String(value == null ? '' : value);
  if (!ban || !num) return { ok: false, msg: '반·번호가 없어요.' };
  if (!validMark_(item, value)) return { ok: false, msg: '판정 값이 맞지 않아요.' };
  var lock = lock_(10000);
  if (!lock) return { ok: false, msg: '저장이 몰려 있어요. 잠시 뒤 다시 눌러 주세요.' };
  try {
    var sh = gradeSheet_();
    var rows = rows_(sh, G_LAST);
    var g = gradeRow_(sh, rows, ban, num);
    g.line[G_FINAL - 1 + ITEMS.indexOf(item)] = value;
    if (item === '종합') g.line[G_DIRECT - 1] = value ? 'Y' : '';
    g.line[G_AT - 1] = now_();
    sh.getRange(g.row, 1, 1, G_LAST).setValues([g.line]);
    sortByBanNum_(sh, G_LAST);
    return { ok: true, grade: gradeObj_(g.line) };
  } finally { unlock_(lock); }
}

/** list = [{num, auto?:{1,2,3,종합}, check?, final?:{1,2,3,종합}, direct?}] — 일괄 확정·임시 판정 기록. 하나라도 틀리면 아무것도 안 쓴다. */
function gradeBulk_(ban, list) {
  ban = digits_(ban);
  if (!ban) return { ok: false, msg: '반을 골라 주세요.' };
  if (!Array.isArray(list) || list.length > 60) return { ok: false, msg: '판정 목록이 맞지 않아요.' };
  for (var i = 0; i < list.length; i++) {
    var e = list[i] || {};
    if (!digits_(e.num)) return { ok: false, msg: '번호가 없어요.' };
    var parts = ['auto', 'final'];
    for (var p = 0; p < parts.length; p++) {
      var m = e[parts[p]];
      if (m) for (var k in m) if (!validMark_(k, m[k])) return { ok: false, msg: '판정 값이 맞지 않아요.' };
    }
  }
  var lock = lock_(15000);
  if (!lock) return { ok: false, msg: '저장이 몰려 있어요. 잠시 뒤 다시 눌러 주세요.' };
  try {
    var sh = gradeSheet_();
    var rows = rows_(sh, G_LAST);
    var at = now_(), touched = {};
    list.forEach(function (e) {
      var num = digits_(e.num);
      var row = findRow_(rows, ban, num);
      if (!row) { gradeRow_(sh, rows, ban, num); row = rows.length + 1; }
      var line = rows[row - 2];
      if (e.auto) for (var k in e.auto) line[G_AUTO - 1 + ITEMS.indexOf(k)] = String(e.auto[k]);
      if (e.final) for (var f in e.final) {
        line[G_FINAL - 1 + ITEMS.indexOf(f)] = String(e.final[f]);
        // direct를 같이 보내면 그 값(false = 1·2·3번 확정으로 다시 계산한 종합), 빼면 값이 있을 때 종합 직접
        if (f === '종합') line[G_DIRECT - 1] = (e.direct != null ? !!e.direct : true) && e.final[f] ? 'Y' : '';
      }
      if (e.check != null) line[G_CHECK - 1] = e.check ? 'Y' : '';
      line[G_AT - 1] = at;
      touched[row] = true;
    });
    // 바뀐 행이 이어져 있으면 한 번에, 아니면 행마다 쓴다
    Object.keys(touched).map(Number).sort(function (a, b) { return a - b; }).forEach(function (row) {
      sh.getRange(row, 1, 1, G_LAST).setValues([rows[row - 2]]);
    });
    sortByBanNum_(sh, G_LAST);
    return { ok: true, count: list.length };
  } finally { unlock_(lock); }
}

/* ── 교사: 반 마감 ───────────────────────── */

function close_(ban, on) {
  ban = digits_(ban);
  if (!ban) return { ok: false, msg: '반을 골라 주세요.' };
  var lock = lock_(10000);
  if (!lock) return { ok: false, msg: '잠시 뒤 다시 눌러 주세요.' };
  try {
    var sh = setSheet_();
    var rows = rows_(sh, 3);
    var row = findRow_(rows.map(function (r) { return [r[0], '1']; }), ban, '1');
    if (!row) row = rows.length + 2;
    sh.getRange(row, 1, 1, 3).setValues([[ban, on ? 'Y' : '', now_()]]);
    return { ok: true, ban: ban, closed: !!on };
  } finally { unlock_(lock); }
}
