import { EVID, PLACES, PROOFS, OBJ, PER_DAY, LEVELS, DEEP, placesOf, daysOf } from './data.js';
export const slotsOf = lv => LEVELS[lv].D * PER_DAY;
export const day = st => Math.floor(st.slot / PER_DAY) + 1;
export const period = st => st.slot % PER_DAY;
export const newGame = (lv = 'normal') => ({ lv, slot: 0, done: {}, closed: {}, items: [], flags: {}, care: 0, pend: [], log: [] });
export function avail(st, id) {
  const p = PLACES[id], d = day(st), dr = daysOf(st.lv, id), LV = LEVELS[st.lv];
  if (st.done[id]) return [false, 'خلصت'];
  if (st.closed[id]) return [false, 'قفل'];
  if (d < dr[0]) return [false, `بعد اليوم ${dr[0] - 1}`];
  if (d > dr[1]) return [false, 'قفل'];
  if (st.slot + p.cost > slotsOf(st.lv)) return [false, 'الوقت مش كفاية'];
  if (p.needs && !p.needs.every(e => st.items.includes(e))) return [false, p.needs[0] === 'E7' ? 'محتاجين سجل الرسائل' : 'محتاجين نسخة المحضر'];
  if (p.needsFlag && !st.flags[p.needsFlag]) return [false, 'لسه مفيش سبب نروحه'];
  if (p.minItems && st.items.length < LV.minItems) return [false, `محتاجين ${LV.minItems} أدلة`];
  return [true, ''];
}
function advance(st, n) {
  st.slot = Math.min(slotsOf(st.lv), st.slot + n);
  const d = day(st);
  st.pend = st.pend.filter(a => { if (a.day <= d) { if (!st.items.includes(a.id)) st.items.push(a.id); st.log.push('arrive:' + a.id); return false; } return true; });
}
export function act(st, id, tone) {
  st = JSON.parse(JSON.stringify(st)); const p = PLACES[id], [ok, why] = avail(st, id);
  if (!ok) throw new Error(id + ': ' + why);
  const d0 = day(st); let text, got = [], kind = 'ok';
  if (p.tone === 'any' || p.tone === 'careful') {
    if (!tone) throw new Error('tone needed');
    if (tone === 'pressure') { st.closed[id] = true; st.care -= 2; text = p.bad; kind = 'bad'; }
    else if (p.tone === 'careful' && tone === 'direct') { st.care -= 1; text = p.soft; kind = 'soft'; }
    else { if (tone === 'careful') st.care += 1; text = p.ok; got = p.gives; st.done[id] = true; if (p.flag) st.flags[p.flag] = true; }
  } else {
    st.done[id] = true; text = p.ok; got = p.gives || [];
    if (p.flag) st.flags[p.flag] = true; if (p.care) st.care += p.care;
    if (p.arrives) st.pend.push({ id: p.arrives, day: d0 + 1 });
    if (p.minItems) st.filed = true;
  }
  got.forEach(e => { if (!st.items.includes(e)) st.items.push(e); });
  advance(st, p.cost); st.log.push(id + ':' + (tone || '-'));
  return { st, text, got, kind };
}
export const over = st => st.slot >= slotsOf(st.lv);
export function score(pres) { const s = {}; for (const k in PROOFS) s[k] = pres.reduce((a, e) => a + (EVID[e].p[k] || 0), 0); return s; }
export const th = (st, k) => { const t = LEVELS[st.lv].th; return typeof t === 'number' ? t : t[k]; };
export function objections(st, pres) { const l = ['O1', 'O2', 'O3']; if (st.flags.leak) l.push('O4'); if (st.lv === 'hard') l.push('O5'); if (st.flags.leading) l.push('O6'); return l; }
export function optOK(id, o, pres) { return !o.need || o.need(pres); }
// answers: {O1:'a',...}. pres must be subset of owned items, max 5.
export function trial(st, pres, answers) {
  const sc = score(pres), proved = Object.keys(PROOFS).filter(k => sc[k] >= th(st, k)), missing = Object.keys(PROOFS).filter(k => sc[k] < th(st, k));
  const lost = objections(st, pres).filter(o => answers[o] !== 'a' || !optOK(o, OBJ[o].opts[0], pres)).length;
  let res;
  if (!st.filed) res = missing.length ? 'lose' : 'partial'; else res = missing.length ? 'lose' : lost > (LEVELS[st.lv].lostMax ?? 1) ? 'partial' : 'win';
  return { res, sc, proved, missing, lost };
}
const _bc = new Map();
export function bestTrial(st) { const ck = st.lv + st.items.slice().sort() + st.flags.leak + st.filed; if (_bc.has(ck)) return _bc.get(ck); const out = _bt(st); _bc.set(ck, out); return out; }
function _bt(st) { // solver helper: best presentation with perfect answers
  const it = st.items.filter(e => Object.keys(EVID[e].p).length), best = { res: 'lose', rank: 0 }; const R = { lose: 0, partial: 1, win: 2 };
  const n = it.length;
  for (let m = 0; m < (1 << n); m++) {
    const pres = it.filter((_, i) => m >> i & 1); if (pres.length > LEVELS[st.lv].max) continue;
    const ans = {}; for (const o of objections(st, pres)) ans[o] = 'a';
    const r = trial(st, pres, ans); if (R[r.res] > best.rank) { best.res = r.res; best.rank = R[r.res]; }
  }
  return best.res;
}

export { placesOf };

export function deep(st, id, choice) { st = JSON.parse(JSON.stringify(st)); const D = DEEP[id]; let text;
  if (choice === 'n') text = D.a; else if (choice === 'l') { st.care -= 1; st.flags.leading = true; text = 'الشاهد وافق، لكن باين إن السؤال وجّه إجابته. الدفاع ممكن يستغل ده.'; }
  else { st.care -= 1; text = 'الشاهد اتضايق من السؤال وقفل الكلام.'; }
  st.deepDone = (st.deepDone || []).concat(id); return { st, text }; }
