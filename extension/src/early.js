// 초대 링크(#entrylink=...)를 챙겨 두고 주소에서 바로 지운다. 엔트리는 열리자마자 주소의 # 뒤를 지우므로 페이지가 열리는 순간(document_start)에 읽어야 하고,
// 초대장은 팀의 비밀번호와 같아서 방문 기록을 모으는 다른 스크립트가 읽기 전에 없애는 것이 낫다.
(() => {
  const m = /entrylink=(ET\d\.[\w-]+)/.exec(location.hash);
  if (!m) return;
  try { sessionStorage.setItem('entrylink-inv', m[1]); } catch { return; /* 손으로 붙여 넣으면 됨 */ }
  try { history.replaceState(history.state, '', location.pathname + location.search); } catch { /* 엔트리가 곧 지운다 */ }
})();
