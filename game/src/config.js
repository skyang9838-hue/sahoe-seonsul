// 배포 설정. 주소 끝 ?s=<배포 ID>가 있을 때만 그 반(학교)의 서버(사본 시트의 Apps Script)에 저장한다.
// 주소에 ?s가 없으면 '둘러보기': 저장은 이 컴퓨터(localStorage) 스텁. 어느 학교 서버에도 연결하지 않는다 (11/29).
//   우리 반 주소는 사본 시트에서 웹 앱을 배포한 뒤 그 서버 주소를 열면 나온다(Code.gs doGet).
//   ?stub 은 ?s가 있어도 강제로 스텁(자동 검사 play3d가 실시트에 쓰지 않게, 교사 화면 미리 보기)
const Q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const STUB = Q.has('stub');
export const SID = /^[A-Za-z0-9_-]{20,120}$/.test(Q.get('s') || '') ? Q.get('s') : '';
export const API_URL = !STUB && SID ? 'https://script.google.com/macros/s/' + SID + '/exec' : '';
// 게임 ↔ 교사 화면 ↔ 답안집 링크에 이어 붙일 주소 꼬리 ('stub' | 's=…' | '')
export const KEEP_Q = STUB ? 'stub' : SID ? 's=' + SID : '';
// 교사 화면: 반 서버도 미리 보기도 아니면 '우리 반 게임 만들기'를 보여 준다
export const SETUP = !STUB && !SID;
export const BAD_SID = !STUB && Q.has('s') && !SID;   // 주소가 잘려 온 경우
// 평가 패널 왼쪽 장면 그림(장마다)
export const SCENES = ['assets/scenes/scene1.jpg?v=u1', 'assets/scenes/scene2.jpg?v=u2', 'assets/scenes/scene3.jpg?v=u1'];
