// 문지기: 팀 서버(Durable Object)를 깨우기 전에 Worker에서 거른다. 여기서 돌려보낸 것도 Worker 요청 한 번으로는 세어지지만,
// 팀 서버의 한도(요청·깨어 있는 시간)는 쓰지 않고, 이미 들어와 있는 팀원의 일을 늦추지 않는다.
// 기억은 이 실행기 하나의 것이라 정확한 수가 아니라 어림이다. 주소는 1분만 들고 있고 어디에도 적지 않는다.
// 1분에 몇 번까지: ip 한 주소의 접속(학교처럼 여럿이 한 주소를 쓰는 곳이 있어 넉넉하다), make 한 주소의 팀 만들기·관리, team 한 팀의 접속, ask 처음 보는 팀 번호 때문에 팀 명부를 다시 읽기
// ban: 한 팀의 본인 확인에 거듭 실패한 주소를 그 팀 서버에 보내지 않고 돌려보내는 시간
export const GATE = { ip: 150, make: 30, team: 600, ask: 10, most: 20000, ban: 600000 };

// 같은 사람으로 셀 주소. IPv6은 한 사람이 주소를 얼마든지 바꿀 수 있어 앞의 네 마디(/64)만 본다
export function near(ip) {
  if (!ip.includes(':')) return ip;
  const [a, b] = ip.toLowerCase().split('::'), head = a ? a.split(':') : [], tail = b ? b.split(':') : [];
  const all = b === undefined ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail];
  return all.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':');
}

export class Gate {
  constructor({ now = Date.now, max = {} } = {}) { Object.assign(this, { now, max: { ...GATE, ...max } }); this.n = new Map(); this.at = 0; this.yes = new Set(); this.no = new Set(); this.banned = new Map(); this.loading = null; this.gen = 0; this.got = 0; }
  roll() { const t = this.now(); if (Math.abs(t - this.at) > 60000) { this.n.clear(); this.no.clear(); this.at = t; } }
  // 1분에 max번까지. 기억이 꽉 차면 처음 보는 것은 세지 않고 들여보낸다(막으면 공격이 모두를 막는 셈이 된다)
  hit(key, max) {
    this.roll();
    const n = (this.n.get(key) || 0) + 1;
    if (n > 1 || this.n.size < this.max.most) this.n.set(key, n);
    return n <= max;
  }
  ban(ip) { if (this.banned.size >= this.max.most) this.banned.clear(); this.banned.set(ip, this.now() + this.max.ban); }
  isBanned(ip) { const until = this.banned.get(ip); if (until === undefined) return false; if (this.now() < until) return true; this.banned.delete(ip); return false; }
  // 이 번호의 팀이 있는가: true 있음, false 없음, null 잠시 뒤 다시.  load(): 만든 팀 번호 모두(팀 명부)
  // 처음 보는 번호는 팀 서버에 묻지 않고 명부를 다시 읽어 안다. 명부는 1분에 몇 번만 읽으므로, 번호를 아무리 지어내 쏟아부어도 팀 서버는 하나도 깨지 않는다
  async may(id, load) {
    if (this.yes.has(id)) return true;
    this.roll();
    if (this.no.has(id)) return false;
    const mine = this.gen;
    for (;;) {
      if (!this.loading) {
        if (!this.hit('ask', this.max.ask)) return null;
        const g = ++this.gen;
        this.loading = Promise.resolve().then(load).then(ids => { this.yes = new Set(ids); this.got = g; }).finally(() => { this.loading = null; });
      }
      try { await this.loading; } catch { return null; }
      if (this.yes.has(id)) return true;
      // 내가 오기 전에 읽기 시작한 명부에는 방금 만든 팀이 없을 수 있다. 내 뒤에 읽은 것에도 없어야 "없다"
      if (this.got > mine) { if (this.no.size < this.max.most) this.no.add(id); return false; }
    }
  }
  // 팀을 만들었거나(true) 지웠다(false)
  learn(id, is) {
    if (is) { this.no.delete(id); this.yes.add(id); return; }
    this.yes.delete(id);
    if (this.no.size < this.max.most) this.no.add(id);
  }
}
