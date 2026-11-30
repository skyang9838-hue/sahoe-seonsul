// 우리 반 게임 만들기 — 반 서버(?s=)가 없는 교사 화면에서 한 단계씩 보여 준다 (11/29).
// 그림은 실제 설치하며 찍은 화면(assets/setup/, 계정 정보는 가림). 서버 완료 화면은 Code.gs doGet.
export const COPY_URL = 'https://docs.google.com/spreadsheets/d/1oE3Y1klaE61DNs-YWGwp22YVtoANVyM100jfGO7oCy8/copy';

const STEPS = [
  { title: '사본 만들기', img: 'i01-copy.png',
    text: '아래 단추를 누르면 새 탭이 열려요. 거기서 파란 <b>사본 만들기</b>를 눌러요.',
    note: '구글 계정으로 로그인해 주세요. <b>개인 지메일</b>도 <b>AIEP 계정</b>도 괜찮아요.',
    action: '<a class="st-open" href="' + COPY_URL + '" target="_blank" rel="noopener">사본 만들기 열기</a>' },
  { title: 'Apps Script 열기', img: 'i02-menu.png',
    text: '복사된 시트의 위쪽 메뉴에서 <b>확장 프로그램 → Apps Script</b>를 눌러요.' },
  { title: '새 배포', img: 'i03-deploy.png',
    text: '새로 열린 화면 오른쪽 위의 <b>배포 → 새 배포</b>를 눌러요.' },
  { title: '배포하고 승인 시작', img: 'i04-dialog.png',
    text: '바꿀 것 없이 <b>배포</b>를 눌러요. 이어서 <b>액세스 승인</b> → 내 계정 선택.' },
  { title: '경고 화면 넘어가기', img: 'a1-warning.png',
    text: '<b>Advanced</b>(고급) → 맨 아래 <b>Go to … (unsafe)</b>(…(으)로 이동, 안전하지 않음)를 눌러요.',
    note: '빨간 경고가 나와도 정상이에요. 구글 심사를 받지 않은 앱이라 뜨는 화면이고, 내가 만든 사본이 <b>내 시트</b>에 쓰는 거예요. 파란 <b>BACK TO SAFETY</b>는 누르지 마세요.' },
  { title: '허용하기', img: 'a2-continue.png',
    text: '화면을 맨 아래로 내려 <b>Continue</b>(계속)를 눌러요.',
    note: '요청하는 권한은 <b>구글 시트 읽고 쓰기</b> 하나예요.' },
  { title: '웹 앱 URL 열기', img: 'a3-url.png',
    text: '“배포가 업데이트되었습니다” 창의 <b>웹 앱 URL</b>(파란 주소)을 눌러요.' },
  { title: '우리 반 주소 받기', img: 'i05-done.png',
    text: '이 화면이 나오면 끝이에요. <b>우리 반 주소</b>를 복사해 두세요.',
    note: '학생도 선생님도 그 주소 하나만 써요. 선생님은 첫 화면 오른쪽 아래 <b>교사 관리</b> → 비밀번호 <b>teacher</b>' },
];

export function showSetup(root, badSid) {
  let at = 0;
  root.innerHTML =
    '<div class="setup-card">' +
    '<h1>우리 반 게임 만들기</h1>' +
    '<p class="st-sub">구글 계정 1개 · 코딩 없음 · 5분쯤 · 한 번만</p>' +
    (badSid ? '<p class="st-bad">주소가 잘린 것 같아요. 이미 만들었다면 우리 반 주소를 처음부터 끝까지 다시 붙여 넣어 주세요.</p>' : '') +
    '<ol class="st-dots">' + STEPS.map((s, i) => '<li><button type="button" data-at="' + i + '" aria-label="' + (i + 1) + '단계 ' + s.title + '">' + (i + 1) + '</button></li>').join('') + '</ol>' +
    '<div class="st-body"></div>' +
    '<div class="st-nav"><button type="button" class="st-prev">← 이전</button><button type="button" class="st-next">다음 →</button></div>' +
    '<details class="st-have"><summary><b>이미 만든 선생님</b>은 새로 만들지 말고 우리 반 주소로 들어가세요</summary><p>우리 반 주소로 들어가 첫 화면의 <b>교사 관리</b>를 누르세요.<br>주소를 잃어버렸으면: 만든 시트 → 확장 프로그램 → Apps Script → 배포 → 배포 관리 → 웹 앱 URL 열기</p></details>' +
    '<div class="st-links"><a href="./">← 게임 화면으로</a><a href="teacher.html?stub">교사 화면 미리 보기</a></div>' +
    '</div>';
  const $ = (q) => root.querySelector(q);
  const body = $('.st-body'), prev = $('.st-prev'), next = $('.st-next');
  function draw() {
    const s = STEPS[at];
    body.innerHTML =
      '<div class="st-side"><h2>' + (at + 1) + '. ' + s.title + '</h2><p class="st-text">' + s.text + '</p>' +
      (s.action || '') +
      (s.note ? '<p class="st-note">' + s.note + '</p>' : '') + '</div>' +
      '<a class="st-shot" href="assets/setup/' + s.img + '?v=3" target="_blank" title="눌러서 크게 보기">' +
      '<img src="assets/setup/' + s.img + '?v=3" alt="' + s.title + ' 화면"></a>';
    root.querySelectorAll('.st-dots button').forEach((b, i) => b.setAttribute('aria-current', i === at ? 'step' : 'false'));
    prev.disabled = at === 0;
    next.disabled = at === STEPS.length - 1;
  }
  const go = (i) => { at = Math.max(0, Math.min(STEPS.length - 1, i)); draw(); };
  prev.addEventListener('click', () => go(at - 1));
  next.addEventListener('click', () => go(at + 1));
  root.querySelectorAll('.st-dots button').forEach((b) => b.addEventListener('click', () => go(+b.dataset.at)));
  document.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') go(at + 1); else if (e.key === 'ArrowLeft') go(at - 1); });
  draw();
}
