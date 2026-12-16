// 초대 링크(#entrylink=...)를 챙겨 둔다. 엔트리는 열리자마자 주소의 # 뒤를 지우므로, 페이지가 열리는 순간(document_start)에 읽어야 한다.
(() => { const m = /entrylink=(ET1\.[\w-]+)/.exec(location.hash); if (m) try { sessionStorage.setItem('entrylink-inv', m[1]); } catch { /* 손으로 붙여 넣으면 됨 */ } })();
