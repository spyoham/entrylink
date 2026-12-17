// 문지기: 팀 서버(Durable Object)를 깨우기 전에 Worker에서 거른다. 여기서 돌려보낸 것도 Worker 요청 한 번으로는 세어지지만,
// 팀 서버의 한도(요청·깨어 있는 시간)는 쓰지 않고, 이미 들어와 있는 팀원의 일을 늦추지 않는다.
// 기억은 이 실행기 하나의 것이라 정확한 수가 아니라 어림이다. 주소는 1분만 들고 있고 어디에도 적지 않는다.
// 1분에 몇 번까지: ip 한 주소의 접속(학교처럼 여럿이 한 주소를 쓰는 곳이 있어 넉넉하다), make 한 주소의 팀 만들기·관리, team 한 팀의 접속, ask 모르는 팀 번호를 명부에 묻기(one은 그 가운데 한 주소의 몫: 한 사람이 다 써서 처음 오는 팀원을 막지 못하게)
export const GATE = { ip: 300, make: 30, team: 600, ask: 60, one: 15, most: 20000 };

// 같은 사람으로 셀 주소. IPv6은 한 사람이 주소를 얼마든지 바꿀 수 있어 앞의 네 마디(/64)만 본다
export function near(ip) {
  if (!ip.includes(':')) return ip;
  const [a, b] = ip.toLowerCase().split('::'), head = a ? a.split(':') : [], tail = b ? b.split(':') : [];
  const all = b === undefined ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail];
  return all.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':');
}

export class Gate {
  constructor({ now = Date.now, max = {} } = {}) { Object.assign(this, { now, max: { ...GATE, ...max } }); this.n = new Map(); this.at = 0; this.yes = new Set(); }
  // 1분에 max번까지. 기억이 꽉 차면 처음 보는 것은 세지 않고 들여보낸다(막으면 공격이 모두를 막는 셈이 된다)
  hit(key, max) {
    const t = this.now();
    if (Math.abs(t - this.at) > 60000) { this.n.clear(); this.at = t; }
    const n = (this.n.get(key) || 0) + 1;
    if (n > 1 || this.n.size < this.max.most) this.n.set(key, n);
    return n <= max;
  }
  // 정말 있는 팀인가. 있는 팀은 기억해 두고, 모르는 번호는 명부에 묻되 1분에 몇 번까지만 묻는다(넘으면 null: 잠시 뒤 다시)
  // 번호를 지어내 쏟아부어도 팀 서버가 새로 생기지 않는다. 명부가 답을 못 하면 막지 않고 들여보낸다(팀 서버가 다시 확인한다)
  async known(id, ask, { teams = 0, ip = '' } = {}) {
    if (this.yes.has(id)) return true;
    if (!this.hit('q' + ip, this.max.one) || !this.hit('ask', Math.max(this.max.ask, teams))) return null;
    let is;
    try { is = await ask(id); } catch { return true; }
    if (is) { if (this.yes.size >= this.max.most) this.yes.clear(); this.yes.add(id); }
    return is;
  }
}
