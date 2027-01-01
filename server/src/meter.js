// 이 팀이 오늘 쓴 양. 무료 한도는 계정의 모든 팀이 나눠 쓰는데, 한 팀이 하루치를 다 써 버리면 다른 팀까지 멈춘다.
//  q 요청(접속 1, 받은 말 20개에 1)   t 깨어 있던 시간(초)   r 읽은 줄   w 쓴 줄   who 팀원마다 시킨 일(말의 수)
// 서버는 수시로 잠들어 기억을 잃고, 쓸 때마다 적으면 적는 것도 한도를 쓴다. 그래서 한도의 1/500어치마다 한 번꼴이 되게 확률로 적는다.
// 하나하나는 어림이지만 잠들었다 깨도 합이 맞고, 자주 재워서 속일 수 없고, 하루에 많아야 2천 줄쯤만 쓴다
const DAY = 864e5, PART = 500;

export class Meter {
  constructor(store, { now, most, luck = Math.random }) { Object.assign(this, { store, now, most, luck }); }
  get day() {
    const d = Math.floor(this.now() / DAY);
    if (!this.v) { try { this.v = (this.store.exists() && this.store.get('day')) || null; } catch { /* 하루 한도가 참 */ } }
    if (!this.v || this.v.d !== d) this.v = { d, q: 0, t: 0, r: 0, w: 0 };
    return this.v;
  }
  // step보다 작은 것은 n/step의 확률로 step만큼 센다(맞는 값의 평균이 실제 값과 같다)
  some(n, step) { return n >= step ? n : this.luck() < n / step ? step : 0; }
  keep() { try { if (this.store.exists()) this.store.put('day', this.v); } catch { /* 하루 한도가 참. 기억에는 있다 */ } }
  add(k, n) {
    if (!(n > 0)) return;
    const v = this.day, more = this.some(n, this.most[k] / PART);
    if (!more) return;
    v[k] += more; this.keep();
  }
  // 팀원 id가 오늘 시킨 일에 n을 더하고 합을 돌려준다
  who(id, n, step) {
    const v = this.day, more = n > 0 ? this.some(n, step) : 0;
    if (more) { (v.who ??= {})[id] = (v.who[id] || 0) + more; this.keep(); }
    return v.who?.[id] || 0;
  }
  // 네 가지 가운데 가장 많이 쓴 것이 하루 한도의 얼마인가(1이면 다 씀)
  get part() { const v = this.day; return Math.max(...['q', 't', 'r', 'w'].map(k => v[k] / this.most[k])); }
}
