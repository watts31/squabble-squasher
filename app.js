/* Squabble Squasher — app logic (Supabase backend, no accounts yet) */
(() => {
'use strict';
const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const wait = ms => new Promise(r => setTimeout(r, ms));
/* double-tap guard: while an async click handler is still working, more taps on that control are ignored (game controls excluded) */
(() => {
 const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'onclick');
 Object.defineProperty(HTMLElement.prototype, 'onclick', {configurable: true, get: d.get, set(fn) {
  if (typeof fn !== 'function') return d.set.call(this, fn);
  const el = this;
  d.set.call(this, function (e) {
   if (el.dataset.busy && !el.closest('[data-s=match]')) { e.preventDefault(); return; }
   const r = fn.call(this, e);
   if (r && typeof r.then === 'function' && !el.closest('[data-s=match]')) {
    el.dataset.busy = '1'; const t = setTimeout(() => el.classList.add('busy'), 350);
    r.finally(() => { clearTimeout(t); delete el.dataset.busy; el.classList.remove('busy'); });
   }
   return r;
  });
 }});
})();

/* ---------- constants ---------- */
const CATS = [['court','Courtroom'],['food','Food'],['chores','Chores'],['fun','Entertainment'],['drive','Driving'],['ring','Anything else']];
const KEYS = {food:/eat|dinner|lunch|breakfast|food|pizza|restaurant|cook|order|takeout|snack|coffee/i,chores:/dish|laundry|trash|clean|vacuum|chore|mop|bathroom|dog|walk|feed|bed/i,fun:/watch|movie|show|tv|netflix|game|music|song|play|channel/i,drive:/drive|car|gas|park|errand|pick up|store|road|trip/i};
const STAKES = [
 ['winner_picks','Winner picks','The winner gets the final say.'],
 ['loser_picks','Loser picks','Nobody wants to decide? The loser has to.'],
 ['loser_does','Loser does it','The loser handles the task.'],
 ['veto','Winner gets a veto','Loser offers 3 options, winner chooses or vetoes.'],
 ['custom','Custom terms','Write your own stakes.']];
const GAMES = [['rps','Rock Paper Scissors','Best of 3, dramatic reveal',1],['qd','Objection!','Wait for the judge, then object. Fastest wins',1],['bar','Bullseye','Throw a dart. Closest to the bullseye wins',1],
 ['tap','Tap Frenzy','Most taps in 10 seconds',1],['mem','Recall','Repeat the evidence pattern. Longest wins',1],['egg','Rotten Egg','Pick an egg. Most points wins, rotten scores 0',1],['card','High Card','Draw a card. Highest wins',1],['coin','Coin Flip','Call it, then flick the coin. Call it right to win',1]];
const RETIRED = ['egg', 'tap'];   // hidden for now; kept so old cases still open
const LIVE_GAMES = GAMES.filter(g => !RETIRED.includes(g[0]));
const defGame = () => { const g = LS.get('ss_defgame', 'rps'); return RETIRED.includes(g) ? 'rps' : g; };
const HOW = {rps:'Pick rock, paper or scissors from the tray. Rock beats scissors, scissors beat paper, paper beats rock.',
 qd:'Tap anywhere to begin. When the judge asks “Any objections?”, tap anywhere as fast as you can. Too early and you’re overruled.',
 bar:'Tap anywhere to start the crosshair, then tap again to throw. It keeps moving, so time it! Closest to the bullseye wins.',
 tap:'Tap Start, then tap the button as many times as you can in 10 seconds.',
 mem:'Tap anywhere to start. Watch the evidence light up, then tap it back in the same order. It grows by one each time.',
 egg:'Pick one egg. Some are worth more points. One might be rotten!',
 card:'Tap anywhere to draw a card. Highest card wins. Aces are high.',
 coin:'Call heads or tails, then swipe up on the coin with your thumb to flip it. Call it right to win the round. Both right or both wrong? Flip again.'};
const GAME_ART = {coin:'img/coin-heads.webp', card:'img/card-back.webp', qd:'img/hand-point.webp', rps:'img/hand-fist.webp', bar:'img/target.webp', mem:'img/icon-recall.webp'};
const gIcon = k => GAME_ART[k] ? `<img class="gico" src="${GAME_ART[k]}" alt="">` : `<span class="gico e">${GAME_ICON[k] || '🎲'}</span>`;
const GAME_ICON = {coin:'🪙', rps:'✊', qd:'👉', bar:'🎯', tap:'👆', mem:'📜', egg:'🥚', card:'🃏'};
const HIGH_WINS = {tap:1, mem:1, egg:1, card:1, coin:1};
// Coin Flip moves: called it (1/0) ×100 + call (1 heads, 2 tails) ×10 + how it landed (1/2)
const COINF = ['', 'Heads', 'Tails'];
const coinCall = v => Math.floor(v / 10) % 10, coinFace = v => v % 10, coinHit = v => v >= 100;
const rv = (g, v) => g === 'coin' ? Math.floor(v / 100) : v;   // what a round is judged on
const coinEl = f => `<img class="coinimg" src="img/coin-${f === 2 ? 'tails' : 'heads'}.webp" alt="${COINF[f] || 'Coin'}">`;
const CARD = v => (['','','2','3','4','5','6','7','8','9','10','J','Q','K','A'][v] || v) + (v % 2 ? (Math.floor(v / 2) % 2 ? '♥' : '♦') : (Math.floor(v / 2) % 2 ? '♠' : '♣'));
const PANEL = {rps:'pickRowWrap', qd:'qdPanel', bar:'barPanel', tap:'tapPanel', mem:'memPanel', egg:'eggPanel', card:'cardPanel', coin:'coinPanel'};
function showPanel(g) { for (const k in PANEL) $(PANEL[k]).hidden = k !== g; }
const has = (r, p) => r.picks[p] != null;
const FOUL = 9999;
/* ---- Bullseye: distance from center (0 = bullseye, 50 = edge) with the throw angle tucked into the last decimals ---- */
const BULL = {x: .499, y: .491, r: .41};             // bullseye spot and playable radius, as fractions of the board image
const DART = {tipx: .008, tipy: .994};               // where the tip sits in the dart image
const dartVal = (dist, ang) => Math.round(Math.min(50, dist) * 10) / 10 + (Math.round(((ang % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI) * 49) / 1000);
function dartPos(v, seed) {
 const dist = Math.floor(v * 10 + 1e-6) / 10, code = Math.round(v * 1000) % 100;
 const ang = code > 0 && code < 50 ? code / 49 * 2 * Math.PI : ((String(seed).split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0) % 628) / 100;
 return {dist, ang, fx: BULL.x + Math.cos(ang) * (dist / 50) * BULL.r, fy: BULL.y + Math.sin(ang) * (dist / 50) * BULL.r};
}
function fmtMove(g, v) { if (g === 'qd') return v >= FOUL ? 'Overruled' : (v / 1000).toFixed(3) + 's'; if (g === 'bar') return (Math.floor(v * 10 + 1e-6) / 10).toFixed(1) + ' off';
 if (g === 'tap') return v + ' taps'; if (g === 'mem') return v + ' piece' + (v === 1 ? '' : 's'); if (g === 'egg') return v === 0 ? 'Rotten!' : v + ' pts'; if (g === 'card') return CARD(v); if (g === 'coin') return `${COINF[coinFace(v)]} ${coinHit(v) ? '✓' : '✗'}`; return v; }
const better = (g, a, b) => HIGH_WINS[g] ? a > b : a < b;
function roundWinner(d, r) { const [a, b] = d.players, g = d.game || 'rps'; let va = r.picks[a], vb = r.picks[b];
 if (va == null || vb == null) return null; va = rv(g, va); vb = rv(g, vb); if (va === vb) return null;
 if ((d.game || 'rps') === 'rps') return BEATS[va] === vb ? a : b;
 return better(d.game, va, vb) ? a : b; }
const CLAUSE = {winner_picks:'The Winner shall have the sole and final say in this matter.',loser_picks:'The Loser shall make the decision. The Winner is hereby relieved of all deciding duties.',loser_does:'The Loser shall perform the task in question, promptly and without grumbling.',veto:'The Loser shall propose three (3) options. The Winner may choose one, or veto all, once.'};
const HANDS = {rock:'✊',paper:'✋',scissors:'✌️'};
const art = k => `<img class="himg" src="img/hand-${k}.webp" alt="${k}" draggable="false">`;
const BEATS = {rock:'scissors',paper:'rock',scissors:'paper'};
const PEN = ['Do the dishes too','Give a 10-minute back rub','Make breakfast tomorrow','Take out the trash all week'];
const APPEALS_PER_MONTH = 3;
const JD = window.JUDGES;
const TYPES = ['right','taste','chores','idk'];
function guessType(t) {
 if (/right|wrong|said|true|correct|fact|actually|remember|told|lie|never/i.test(t.q)) return 'right';
 if (t.stake === 'loser_does' || t.cat === 'chores') return 'chores';
 if (t.stake === 'loser_picks') return 'idk';
 return 'taste';
}
// a random judge presides over each case; both players see the same one; appeals go up to the Supreme Gourd
const jHash = t => { let h = 7; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const caseJudge = d => TYPES.includes(d.judge) ? d.judge : TYPES[jHash(`${d.no}|${d.author}|${d.q}`) % TYPES.length];
const judgeOf = d => (d.mode === 'appeal' || (d.appeal?.by && ['match', 'verdict'].includes(d.phase))) ? 'supreme' : caseJudge(d);
if (location.hostname === 'localhost') window.__setBench = (k, d) => setBench(k, d);
function setBench(k, d) {
 const st = document.querySelector('#scene .stage'), im = st && st.querySelector('.stageJudge'), np = $('namePlate'); if (!st || !im) return;
 const ap = k === 'supreme', bg = st.querySelector('.bgimg'), bgSrc = ap ? 'img/court-appeals.webp' : 'img/court.webp';
 st.classList.toggle('appeal', ap);
 if (!bg.src.endsWith(bgSrc)) bg.src = bgSrc;
 if (!im.src.endsWith(JD.src(k))) im.src = JD.src(k);
 const plate = (key, cls) => key === 'supreme' ? '<i>Court of Appeals</i><b>Supreme Gourd</b>' : `<i>${cls ? 'Associate Judge' : 'Judge'}</i><b>${esc(JD.list[key].short)}</b>`;
 np.className = 'namePlate' + (ap ? ' gold' : ''); np.innerHTML = plate(k);
 st.querySelectorAll('.sideJudge,.namePlate.side').forEach(e => e.remove());
 if (ap && d) {
  // the two associate judges: anyone but the judge who made the original ruling
  const orig = caseJudge(d), pool = TYPES.filter(t => t !== orig), h = jHash(`${d.no}|${d.q}|panel`);
  const pick = [pool[h % pool.length]]; pick.push(pool.filter(t => t !== pick[0])[(h >> 4) % (pool.length - 1)]);
  pick.forEach((key, i) => {
   const side = i ? 'r' : 'l';
   st.insertAdjacentHTML('beforeend', `<img class="sideJudge ${side}" src="${JD.src(key)}" alt=""><div class="namePlate side ${side}">${plate(key, 1)}</div>`);
  });
 }
}

/* ---------- local storage ---------- */
const LS = {
 get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
 set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
 del(k) { try { localStorage.removeItem(k); } catch {} }
};
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random()*16|0; return (c === 'x' ? r : (r&3|8)).toString(16); }));

/* ---------- state ---------- */
const cfg = window.SQUABBLE_CONFIG || {};
let me = null;                            // {id, name}
let rivals = [];                          // rivalries rows I'm in
let names = {};                           // userId -> display name
let curRiv = null;                        // open rivalry id
let rows = [];                            // squabbles rows (all my rivalries)
let cur = null;                           // open squabble id
let screen = 'loading';
let sb = null, channel = null, openCase = null;
let pending = null;                       // local edit in progress {kind, id, terms, penalty}
let animating = false, needRender = false;
let inviteCode = null;                    // invite from the link that opened the app
let signUpMode = false, recovering = false;
let houses = [];                          // households I'm in: {id, name, owner, invite_code, members:[ids], practice?}
let curHouse = null;                      // open household id
let houseCode = null;                     // household invite from the link

/* ---------- helpers ---------- */
function go(s) {
 screen = s;
 document.querySelectorAll('[data-s]').forEach(e => e.classList.toggle('on', e.dataset.s === s));
 scrollTo(0, 0);
}
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => t.style.display = 'none', 3200); }
/* ---------- placeholder sounds (synthesized, no files) ---------- */
const SFX = (() => {
 let ctx = null, on = LS.get('ss_sound', true);
 const ac = () => { if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); } if (ctx.state === 'suspended') ctx.resume(); return ctx; };
 addEventListener('pointerdown', () => { if (on) ac(); }, {once: true});
 function noise(c, dur) { const b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = c.createBufferSource(); s.buffer = b; return s; }
 function env(c, g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
 function tone(type, f0, f1, dur, vol = .3, delay = 0) { const c = ac(); if (!c) return; const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur); env(c, g, t, .005, vol, dur); o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + .02); }
 function hiss(dur, f0, f1, vol = .25, q = 1, delay = 0, type = 'bandpass') { const c = ac(); if (!c) return; const t = c.currentTime + delay, n = noise(c, dur), f = c.createBiquadFilter(), g = c.createGain();
  f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); env(c, g, t, dur * .3, vol, dur); n.connect(f).connect(g).connect(c.destination); n.start(t); n.stop(t + dur); }
 const S = {
  tick: () => tone('square', 880, 0, .06, .08),
  whoosh: () => hiss(.35, 400, 2400, .22, .8),
  bonk: (d = 0) => { tone('sine', 160, 45, .28, .55, d); hiss(.08, 3000, 800, .2, .5, d, 'lowpass'); },
  squish: (d = 0) => { hiss(.22, 1800, 200, .3, 2, d, 'lowpass'); tone('sine', 300, 90, .18, .15, d); },
  knock: (d = 0) => { tone('triangle', 220, 120, .12, .4, d); hiss(.05, 2500, 1200, .18, 1, d); },
  stamp: (d = 0) => { tone('sine', 110, 50, .22, .45, d); hiss(.1, 1200, 300, .25, .7, d, 'lowpass'); },
  boing: () => { tone('sine', 300, 600, .12, .2); tone('sine', 600, 250, .2, .2, .12); },
  win: () => { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, 0, .18, .18, i * .1)); },
  paper: () => hiss(.4, 3000, 6000, .12, .4, 0, 'highpass'),
  note: f => tone('triangle', f, 0, .28, .25),
 };
 const api = {};
 for (const k in S) api[k] = (...a) => { if (on) try { S[k](...a); } catch {} };
 api.isOn = () => on; api.toggle = () => { on = !on; LS.set('ss_sound', on); if (on) { ac(); S.knock(); } return on; };
 return api;
})();
const LAB = 'lab';
const riv = () => curRiv === LAB ? {id: LAB, player_a: me.id, player_b: 'bot', appeals: {}, practice: true, lab: true} : (rivals.find(r => r.id === curRiv) || null);
const otherOf = r => r ? (r.player_a === me.id ? r.player_b : r.player_a) : null;
const partner = () => otherOf(riv());
const nm = pid => pid === me.id ? (me.name || 'You') : (names[pid] || 'Partner');
const other = pid => pid === me.id ? partner() : me.id;
const get = id => rows.find(r => r.id === id);
const here = () => rows.filter(r => r.rivalry === curRiv);
function monthKey() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0'); }
function appealsLeft(pid, r = riv()) { const x = r?.appeals?.[pid]; return x && x.m === monthKey() ? Math.max(0, APPEALS_PER_MONTH - x.used) : APPEALS_PER_MONTH; }
const gameName = k => GAMES.find(g => g[0] === k)[1];
const INV_CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({length:8}, () => INV_CH[Math.floor(Math.random()*INV_CH.length)]).join('');
const inviteLink = code => location.origin + location.pathname + '?invite=' + code;

/* ---------- practice mode: a local bot opponent ---------- */
const BOT = 'bot', PRACTICE = 'practice', BOT_NAME = 'Bailiff Bob';
const prKey = () => 'ss_practice_' + me.id;
const PH = 'practice-house', BOT2 = 'bot2', BOT3 = 'bot3', BOTS = [BOT, BOT2, BOT3];
const BOT_NAMES = {[BOT]: 'Bailiff Bob', [BOT2]: 'Clerk Carla', [BOT3]: 'Juror Jim'};
const isPractice = id => id === PRACTICE || id === PH || id === LAB || get(id)?.rivalry === PRACTICE || get(id)?.rivalry === LAB || get(id)?.household === PH;
function practiceHouse() { return {id: PH, name: 'Practice Court', owner: me.id, members: [me.id, BOT, BOT2, BOT3], practice: true}; }
function practiceRiv() { return {id: PRACTICE, player_a: me.id, player_b: BOT, appeals: LS.get(prKey() + '_appeals', {}), practice: true, created_at: ''}; }
function savePractice() { LS.set(prKey(), rows.filter(r => r.rivalry === PRACTICE || r.household === PH).slice(0, 40)); }
let botSigCache = null;
const botSigs = {};
function botSig(who = BOT) {
 if (botSigs[who]) return botSigs[who];
 const c = document.createElement('canvas'); c.width = 360; c.height = 120; const x = c.getContext('2d');
 x.fillStyle = '#fdf5e1'; x.fillRect(0, 0, 360, 120); x.fillStyle = '#1d2a6b';
 x.font = 'italic 44px "Brush Script MT", "Segoe Script", cursive'; x.fillText(BOT_NAMES[who] || 'Bailiff Bob', 30, 78);
 return botSigs[who] = c.toDataURL('image/jpeg', .7);
}
function localUpdate(id, fn) {
 const row = get(id); if (!row) return null;
 const d = clone(row.data); if (fn(d) === false) return null;
 const nr = {...row, data: d, status: d.phase, version: row.version + 1, updated_at: new Date().toISOString()};
 rows[rows.findIndex(r => r.id === id)] = nr;
 rows.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
 savePractice(); botTick(id); return nr;
}
function botTick(id) {
 setTimeout(() => {
  const row = get(id); if (!row) return; const d = row.data;
  if (d.ffa) {
   if (d.phase !== 'match') return;
   const todo = d.players.filter(p => BOTS.includes(p) && (!d.sig[p] || !has(d.rounds[0], p)));
   if (!todo.length) return;
   if (localUpdate(id, x => { for (const p of todo) { x.sig[p] = x.sig[p] || botSig(p); if (!has(x.rounds[0], p)) { x.rounds[0].picks[p] = botMove(x.game, 1); x.rounds[0].order.push(p); } } resolveFFA(x); })) refreshView(id);
   return;
  }
  if (d.phase === 'contract' && d.reviewer === BOT) {
   if (localUpdate(id, x => { x.sig[BOT] = botSig(); x.phase = 'match'; x.reviewer = null; x.rounds = [{picks:{}}]; x.matchNo = (x.matchNo || 0) + 1; })) {
    toast(d.mode === 'appeal' ? `${BOT_NAME} accepted your appeal. Double or nothing!` : `${BOT_NAME} signed. Let's play!`); refreshView(id); }
  } else if (d.phase === 'match' && !has(d.rounds[d.rounds.length - 1], BOT)) {
   if (localUpdate(id, x => { const r = x.rounds[x.rounds.length - 1]; r.picks[BOT] = botMove(x.game || 'rps', x.rounds.length); resolveRound(x); })) refreshView(id);
  }
 }, 1300);
}
function botMove(g, n) {
 if (g === 'tap') return 45 + Math.round(Math.random() * 30);
 if (g === 'mem') return 3 + Math.floor(Math.random() * 6);
 if (g === 'egg') return Math.random() < 1 / 6 ? 0 : 1 + Math.floor(Math.random() * 10);
 if (g === 'card') return 2 + Math.floor(Math.random() * 13);
 if (g === 'coin') { const c = 1 + Math.floor(Math.random() * 2), f = 1 + Math.floor(Math.random() * 2); return (c === f ? 100 : 0) + c * 10 + f; }
 if (g === 'qd') return Math.random() < .1 ? FOUL : 230 + Math.round(Math.random() * 220);
 if (g === 'bar') return dartVal(3 + Math.random() * (24 + n * 3), Math.random() * Math.PI * 2);
 return ['rock','paper','scissors'][Math.floor(Math.random()*3)];
}
function resolveRound(d) {
 const r = d.rounds[d.rounds.length - 1];
 if (d.players.every(x => has(r, x))) { const sc = score(d); if (d.players.some(x => sc[x] >= 2)) finish(d); else d.rounds.push({picks:{}}); }
}

function vt(d, wp, lp) {
 const w = nm(wp), l = nm(lp);
 return {winner_picks:`${w} makes the call. ${l} goes along with it, no sulking.`,
  loser_picks:`${l} has to decide. ${w} is officially off the hook.`,
  loser_does:`${l} handles it. ${w} supervises.`,
  veto:`${l} offers three options. ${w} chooses one, or vetoes once.`,
  custom:`Per the terms: ${d.custom}. ${l} lost, so act accordingly.`}[d.stake];
}
function score(d) {
 const s = {}; (d.players || []).forEach(p => s[p] = 0);
 for (const r of d.rounds || []) { const w = roundWinner(d, r); if (w) s[w]++; }
 return s;
}
const completed = d => (d.rounds || []).filter(r => d.players.every(p => has(r, p)));

function statusOf(d, ridOverride) {
 if (d.ffa) {
  if (d.phase === 'match') {
   if (!d.sig[me.id]) return {hot:1, t:`${nm(d.author)} filed a group case. Sign and play`};
   if (!has(d.rounds[0], me.id)) return {hot:1, t:'Your turn'};
   const left = d.players.filter(p => !has(d.rounds[0], p));
   return {t:`Waiting on ${left.map(nm).join(', ')}`};
  }
  if (d.phase === 'verdict') return {t:`${nm(d.result.wp)} won · ${nm(d.result.lp)} came last`, done:1};
  if (d.phase === 'rejected') return {t:`Torn up by ${nm(d.rejectedBy)}`, done:1};
  return {t:''};
 }
 const r = rivals.find(x => x.id === (ridOverride || curRiv));
 const o = nm(otherOf(r));
 if (r && r.blocked_by && ['contract','match'].includes(d.phase)) return {t: 'Frozen · docket closed'};
 if (d.phase === 'contract') {
  const ap = d.mode === 'appeal';
  if (d.reviewer === me.id) return {hot:1, t: ap ? `Appeal to review from ${o}` : `${o} sent terms. Your signature needed`};
  return {t: ap ? `Appeal filed. Waiting on ${o}` : `Waiting for ${o} to sign`};
 }
 if (d.phase === 'match') {
  const rr = d.rounds[d.rounds.length-1], sc = score(d), pre = d.mode === 'appeal' ? 'Appeal match · ' : '';
  const op = d.players.find(p => p !== me.id), tally = `${sc[me.id]}–${sc[op]}`;
  if (!has(rr, me.id)) return {hot:1, t:`${pre}Your move (${tally})`};
  return {t:`${pre}Waiting for ${o} to pick (${tally})`};
 }
 if (d.phase === 'verdict') return {t:`${nm(d.result.wp)} won · ${d.result.stamp.toLowerCase()}`, done:1};
 if (d.phase === 'rejected') return {t:`Torn up by ${nm(d.rejectedBy)}`, done:1};
 return {t:''};
}

/* ---------- supabase data ---------- */
async function fetchAll() {
 const housesP = fetchHouses().catch(() => {});
 const [{data: rv, error: e1}, {data: sq, error: e2}] = await Promise.all([
  sb.from('rivalries').select('*').order('created_at', {ascending:false}),
  sb.from('squabbles').select('*').order('updated_at', {ascending:false}).limit(200)]);
 if (e1 || e2) { if (isNet(e1 || e2)) { netDown = true; netBar(); } else toast('Could not load: ' + (e1 || e2).message); return; }
 if (netDown && !pendingSends) { netDown = false; netBar(); }
 rivals = rv; rows = sq;
 rivals.unshift(practiceRiv()); Object.assign(names, BOT_NAMES);
 await housesP;
 rows = rows.concat(LS.get(prKey(), []));
 await fetchNames();
 saveSnap();
}
/* a copy of the main page's data on this phone, so the app opens instantly and refreshes in the background */
const snapKey = id => 'ss_snap_' + id;
function saveSnap() {
 if (!me) return;
 const lite = x => { const d = {...x.data}; if (d.sig) d.sig = Object.fromEntries(Object.keys(d.sig).map(k => [k, '1'])); return {...x, data: d, _snap: 1}; };
 try { localStorage.setItem(snapKey(me.id), JSON.stringify({me, rivals: rivals.filter(r => !r.practice), rows: rows.filter(x => !isPractice(x.id)).slice(0, 80).map(lite), houses: houses.filter(h => !h.practice), names, avs})); } catch {}
}
function loadSnap(uid) {
 try { const s = JSON.parse(localStorage.getItem(snapKey(uid)) || 'null'); if (!s || !s.me) return false;
  me = s.me; rivals = [practiceRiv(), ...s.rivals]; houses = [practiceHouse(), ...s.houses];
  Object.assign(names, BOT_NAMES, s.names || {}); Object.assign(avs, s.avs || {});
  rows = (s.rows || []).concat(LS.get(prKey(), [])); return true;
 } catch { return false; }
}
async function fetchHouses() {
 houses = [practiceHouse()];
 const [{data: hs, error: e1}, {data: ms, error: e2}] = await Promise.all([sb.from('households').select('*'), sb.from('household_members').select('*')]);
 if (e1 || e2) { if (!/does not exist|schema cache|relation/i.test((e1 || e2).message) && !isNet(e1 || e2)) toast('Could not load courts: ' + (e1 || e2).message); return; }
 for (const h of hs || []) houses.push({...h, members: (ms || []).filter(m => m.household === h.id).sort((a, b) => (a.joined_at || '').localeCompare(b.joined_at || '')).map(m => m.member)});
}
const house = () => houses.find(h => h.id === curHouse) || null;
async function fetchNames() {
 const ids = [...new Set(rivals.flatMap(r => [r.player_a, r.player_b]).concat(houses.flatMap(h => h.members)).filter(x => x && x !== me.id && !BOTS.includes(x)))];
 if (!ids.length) return;
 let {data, error} = await sb.from('profiles').select('id,name,avatar').in('id', ids);
 if (error) ({data} = await sb.from('profiles').select('id,name').in('id', ids));
 for (const p of data || []) { names[p.id] = p.name; if (p.avatar) avs[p.id] = p.avatar; else delete avs[p.id]; }
}
async function fetchRow(id) {
 if (isPractice(id)) return get(id);
 const {data, error} = await sb.from('squabbles').select('*').eq('id', id).single();
 if (error) throw error;
 upsertRow(data, true); return data;
}
async function fetchRivalry(id) {
 if (id === PRACTICE) return riv();
 const {data} = await sb.from('rivalries').select('*').eq('id', id).maybeSingle();
 if (data) upsertRival(data, true);
 return data;
}
function upsertRow(row, quiet) {
 if (!rivals.some(r => r.id === row.rivalry) && !houses.some(h => h.id === row.household)) return;
 const i = rows.findIndex(r => r.id === row.id);
 if (i >= 0) { if (rows[i].version > row.version) return; rows[i] = row; } else rows.unshift(row);
 rows.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
 if (!quiet) refreshView(row.id);
}
async function upsertRival(r, quiet) {
 if (r.player_a !== me.id && r.player_b !== me.id) return;
 const i = rivals.findIndex(x => x.id === r.id);
 const joined = i >= 0 && !rivals[i].player_b && r.player_b;
 if (i >= 0) rivals[i] = r; else rivals.unshift(r);
 if (joined || !names[otherOf(r)]) await fetchNames();
 if (joined && !quiet) toast(`${nm(otherOf(r))} joined! Time to squabble.`);
 if (!quiet) refreshView();
}
async function insertRow(d) {
 if (d.ffa) {
  if (d.house === PH) { const row = {id: 'p-' + Date.now(), household: PH, rivalry: null, data: d, status: d.phase, version: 1, updated_at: new Date().toISOString(), created_at: new Date().toISOString()};
   rows.unshift(row); savePractice(); botTick(row.id); return row; }
  const {data, error} = await netInsert({household: d.house, data: d, status: d.phase, version: 1});
  if (error) { toast('Could not file: ' + error.message); return null; }
  upsertRow(data, true); return data;
 }
 if (curRiv === PRACTICE) {
  const row = {id: 'p-' + Date.now(), rivalry: PRACTICE, data: d, status: d.phase, version: 1, updated_at: new Date().toISOString()};
  rows.unshift(row); savePractice(); botTick(row.id); return row;
 }
 const {data, error} = await netInsert({rivalry: curRiv, data: d, status: d.phase, version: 1});
 if (error) { toast('Could not send: ' + error.message); return null; }
 upsertRow(data, true); return data;
}
const stableJSON = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, k2) => (o[k2] = x[k2], o), {}) : x);
/* insert that survives a dropped signal: waits, then checks it didn't already land before retrying */
async function netInsert(rec) {
 rec.data.nonce = rec.data.nonce || Math.random().toString(36).slice(2) + Date.now().toString(36);
 for (let tries = 0; ; tries++) {
  const res = await sb.from('squabbles').insert(rec).select().single();
  if (!res.error || !isNet(res.error) || tries > 50) return res;
  await offlineWait();
  const {data: got} = await sb.from('squabbles').select('*').eq('data->>nonce', rec.data.nonce).limit(1);
  if (got && got.length) return {data: got[0], error: null};
 }
}
async function mutate(id, fn) {
 if (isPractice(id)) return localUpdate(id, fn);
 let sent = null; // what we tried to save when the signal dropped
 for (let i = 0, net = 0; i < 4; i++) {
  let row;
  try { row = (i || get(id)?._snap) ? await fetchRow(id) : get(id); }   // never save over a case from the phone's saved copy
  catch (e) { if (isNet(e) && net++ < 50) { await offlineWait(); i--; continue; } toast('Could not load: ' + e.message); return null; }
  if (!row) return null;
  if (sent && row.version === sent.v && stableJSON(row.data) === stableJSON(sent.d)) return row; // it landed before the drop
  sent = null;
  const d = clone(row.data);
  if (fn(d) === false) return null;
  const {data, error} = await sb.from('squabbles')
   .update({data: d, version: row.version + 1, status: d.phase, updated_at: new Date().toISOString()})
   .eq('id', id).eq('version', row.version).select();
  if (error && isNet(error) && net++ < 50) { sent = {v: row.version + 1, d}; await offlineWait(); i = 0; continue; }
  if (error) { toast('Could not save: ' + error.message); return null; }
  if (data && data.length) { upsertRow(data[0], true); return data[0]; }
 }
 toast('This squabble changed on the other phone. Try again.');
 return null;
}
async function useAppeal() {
 if (curRiv === PRACTICE) { const r = riv(), a = r.appeals || {}, m = monthKey(); const x = a[me.id] && a[me.id].m === m ? a[me.id] : {m, used:0}; x.used++; a[me.id] = x; r.appeals = a; LS.set(prKey() + '_appeals', a); return; }
 const r = await fetchRivalry(curRiv); if (!r) return;
 const a = r.appeals || {}; const m = monthKey();
 const x = a[me.id] && a[me.id].m === m ? a[me.id] : {m, used:0};
 x.used++; a[me.id] = x;
 await sb.from('rivalries').update({appeals: a}).eq('id', curRiv);
 r.appeals = a;
}
function subscribe() {
 if (channel) sb.removeChannel(channel);
 channel = sb.channel('me-' + me.id)
  .on('postgres_changes', {event:'*', schema:'public', table:'squabbles'}, p => { if (p.new && p.new.id) upsertRow(p.new); })
  .on('postgres_changes', {event:'*', schema:'public', table:'rivalries'}, p => { if (p.new && p.new.id) upsertRival(p.new); })
  .on('postgres_changes', {event:'*', schema:'public', table:'household_members'}, async () => { await fetchHouses(); await fetchNames(); refreshView(); })
  .on('postgres_changes', {event:'*', schema:'public', table:'households'}, async () => { await fetchHouses(); refreshView(); })
  .subscribe();
}

/* re-render whatever is on screen after remote changes, without clobbering local edits */
function refreshView(id) {
 if (screen === 'rivals') return renderRivals();
 if (screen === 'home') return renderHome();
 if (screen === 'house') return renderHouse();
 if (!cur || (id && id !== cur)) return;
 if (['draft','appeal','sent','binding','denied'].includes(screen)) return;
 if (screen === 'contract' && (pending || ($('padBox').style.display !== 'none' && pad.has()))) return;
 if (animating) { needRender = true; return; }
 if (screen === 'match' && gameBusy()) return;   // don't interrupt a turn in progress
 openSquabble(cur);
}

/* ---------- boot + auth ---------- */
async function boot() {
 if (!cfg.url || !cfg.anonKey || /YOUR_/.test(cfg.url + cfg.anonKey)) return go('config');
 if (!window.supabase) { toast('Could not load Supabase. Check your connection.'); return go('config'); }
 sb = window.supabase.createClient(cfg.url, cfg.anonKey);
 const qs = new URLSearchParams(location.search);
 inviteCode = (qs.get('invite') || '').toUpperCase() || null;
 houseCode = (qs.get('house') || '').toUpperCase() || null;
 openCase = qs.get('case') || null;
 if (houseCode) LS.set('ss_house', houseCode); else houseCode = LS.get('ss_house', null);
 if (inviteCode) LS.set('ss_invite', inviteCode); else inviteCode = LS.get('ss_invite', null);
 sb.auth.onAuthStateChange((ev, session) => {
  if (ev === 'PASSWORD_RECOVERY') { recovering = true; go('reset'); return; }
  if (ev === 'SIGNED_OUT') { if (me) try { localStorage.removeItem(snapKey(me.id)); } catch {} me = null; rivals = []; rows = []; names = {}; showAuth(); }
 });
 const {data: {session}} = await sb.auth.getSession();
 if (recovering) return;
 if (session) return afterSignIn(session.user);
 showAuth();
}
async function showAuth() {
 go('auth'); renderAuth();
 const b = $('inviteBanner');
 if (houseCode && !inviteCode) {
  const {data} = await sb.rpc('house_invite_info', {code: houseCode});
  if (data) { const [hn, on] = String(data).split('|'); b.style.display = 'block'; b.innerHTML = `<b>${esc(on)}</b> invited you to join <b>${esc(hn)}</b> on Squabble Squasher! Create an account (or sign in) to join.`; if (!signUpMode) { signUpMode = true; renderAuth(); } }
  return;
 }
 if (!inviteCode) { b.style.display = 'none'; return; }
 const {data} = await sb.rpc('invite_info', {code: inviteCode});
 if (data) { b.style.display = 'block'; b.innerHTML = `<b>${esc(data)}</b> challenged you to Squabble Squasher! Create an account (or sign in) to accept.`; if (!signUpMode) { signUpMode = true; renderAuth(); } }
 else b.style.display = 'none';
}
function renderAuth() {
 $('authTitle').textContent = signUpMode ? 'Create your account' : 'Sign in';
 $('authGo').textContent = signUpMode ? 'Create account' : 'Sign in';
 $('nameRow').style.display = signUpMode ? 'block' : 'none';
 $('authPass').autocomplete = signUpMode ? 'new-password' : 'current-password';
 $('authToggle').textContent = signUpMode ? 'Already have an account? Sign in' : 'New here? Create an account';
 $('authForgot').style.display = signUpMode ? 'none' : '';
 $('authErr').textContent = '';
}
$('authToggle').onclick = () => { signUpMode = !signUpMode; renderAuth(); };
$('authForm').onsubmit = async e => {
 e.preventDefault();
 const email = $('authEmail').value.trim(), password = $('authPass').value, name = $('authName').value.trim();
 const err = $('authErr'); err.textContent = '';
 if (!/^\S+@\S+\.\S+$/.test(email)) { err.textContent = 'Enter a valid email.'; return; }
 if (password.length < 6) { err.textContent = 'Passwords need at least 6 characters.'; return; }
 if (signUpMode && !name) { err.textContent = 'Add your name so your rival knows who you are.'; return; }
 $('authGo').disabled = true;
 try {
  if (signUpMode) {
   const {data, error} = await sb.auth.signUp({email, password, options:{data:{name}, emailRedirectTo: location.origin + location.pathname}});
   if (error) throw error;
   if (!data.session) { err.style.color = 'var(--teal)'; err.textContent = 'Check your email to confirm your account, then come back and sign in.'; signUpMode = false; setTimeout(renderAuth, 4000); return; }
   await afterSignIn(data.user, name);
  } else {
   const {data, error} = await sb.auth.signInWithPassword({email, password});
   if (error) throw error;
   await afterSignIn(data.user);
  }
 } catch (x) { err.style.color = ''; err.textContent = /Invalid login/i.test(x.message) ? 'Wrong email or password.' : x.message; }
 finally { $('authGo').disabled = false; }
};
$('authForgot').onclick = async () => {
 const email = $('authEmail').value.trim(), err = $('authErr');
 if (!/^\S+@\S+\.\S+$/.test(email)) { err.textContent = 'Type your email above first, then tap "Forgot password?"'; return; }
 const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo: location.origin + location.pathname});
 err.style.color = error ? '' : 'var(--teal)';
 err.textContent = error ? error.message : 'Password reset email sent. Open the link on this phone.';
};
$('resetForm').onsubmit = async e => {
 e.preventDefault();
 const p = $('newPass').value; if (p.length < 6) { $('resetErr').textContent = 'At least 6 characters.'; return; }
 const {data, error} = await sb.auth.updateUser({password: p});
 if (error) { $('resetErr').textContent = error.message; return; }
 recovering = false; toast('Password updated'); afterSignIn(data.user);
};
async function afterSignIn(user, nameHint) {
 const instant = !nameHint && !inviteCode && !houseCode && loadSnap(user.id);
 if (instant) { renderRivals(); go('rivals'); } else go('loading');
 if (!me || me.id !== user.id) me = {id: user.id, name: user.user_metadata?.name || '', avatar: LS.get('ss_av_' + user.id, null)};
 const profP = sb.from('profiles').select('id,name,avatar').eq('id', user.id).maybeSingle();
 const dataP = fetchAll();
 let {data: prof, error: pe} = await profP;
 if (pe) ({data: prof} = await sb.from('profiles').select('id,name').eq('id', user.id).maybeSingle());
 if (!prof) {   // trigger normally creates it; this is a fallback
  const name = (nameHint || user.user_metadata?.name || user.email.split('@')[0]).slice(0, 24);
  const r = await sb.from('profiles').insert({id: user.id, name}).select().single(); prof = r.data || {id: user.id, name};
 }
 me = {id: user.id, name: prof.name, avatar: prof.avatar || LS.get('ss_av_' + user.id, null)};
 if (!prof.avatar && me.avatar && !pe) sb.from('profiles').update({avatar: me.avatar}).eq('id', me.id).then(() => {});   // picked before the avatar column existed
 await dataP; saveSnap();
 subscribe(); pushRefresh();
 if (location.search || location.hash) history.replaceState(history.state, '', location.pathname);
 const fineFirst = done => { if (LS.get('ss_fine_' + me.id, false)) return false; aboutAfter = done; openAbout('rivals', true); return true; };
 if (inviteCode) { const code = inviteCode; inviteCode = null; LS.del('ss_invite'); if (await acceptInvite(code)) { const rid = curRiv; fineFirst(() => openRivalry(rid)); return; } }
 if (houseCode) { const code = houseCode; houseCode = null; LS.del('ss_house');
  const {data: hid, error} = await sb.rpc('join_household', {code});
  if (error) toast(error.message); else { await fetchHouses(); await fetchNames(); toast(`Welcome to ${houses.find(h => h.id === hid)?.name || 'the court'}!`); openHouse(hid); fineFirst(() => openHouse(hid)); return; } }
  if (!instant) { renderRivals(); go('rivals'); }
  else if (document.querySelector('[data-s=rivals].on')) renderRivals(); else refreshView(cur);   // they may have moved on while we loaded
 if (openCase) { const id = openCase; openCase = null; if (get(id)) { if (!fineFirst(() => openSquabble(id))) openSquabble(id); return; } }
 fineFirst(null);
}
async function acceptInvite(code) {
 const {data: rid, error} = await sb.rpc('accept_invite', {code});
 if (error) { toast(error.message); renderRivals(); go('rivals'); return false; }
 await fetchAll(); subscribe();
 toast(`You're connected with ${nm(otherOf(rivals.find(r => r.id === rid)))}!`);
 openRivalry(rid); return true;
}
document.addEventListener('visibilitychange', async () => {
 if (document.visibilityState !== 'visible' || !sb || !me) return;
 try { await fetchAll(); subscribe(); refreshView(cur); } catch {}
});

/* ---------- connection ---------- */
let netDown = false, pendingSends = 0, netWaiters = [], netPoll = null;
const isNet = e => !navigator.onLine || /failed to fetch|networkerror|load failed|network request failed|network connection|timed? ?out|fetch failed/i.test(String(e && (e.message || e)));
function netBar() {
 const b = $('netBar'), show = netDown || !navigator.onLine;
 b.classList.toggle('on', show);
 b.textContent = pendingSends ? 'No signal. Your move will send when you reconnect, so keep the app open.' : "No signal. You're seeing the last update.";
}
async function netProbe() {
 if (!navigator.onLine || !sb) return false;
 try { const {error} = await sb.from('profiles').select('id').limit(1); return !error || !isNet(error); } catch { return false; }
}
function netCheck() {
 clearTimeout(netPoll);
 netProbe().then(ok => {
  if (!ok) { netPoll = setTimeout(netCheck, navigator.onLine ? 4000 : 15000); return; }
  const had = pendingSends, w = netWaiters; netWaiters = []; netDown = false; netBar();
  w.forEach(r => r());
  if (me) (async () => { try { await fetchAll(); subscribe(); refreshView(cur); } catch {} })();
  toast(had ? 'Back online. Sending your move…' : 'Back online');
 });
}
async function offlineWait() {
 pendingSends++; netDown = true; netBar();
 await new Promise(r => { netWaiters.push(r); clearTimeout(netPoll); netPoll = setTimeout(netCheck, navigator.onLine ? 2500 : 15000); });
 pendingSends--; netBar();
}
addEventListener('offline', () => { netDown = true; netBar(); clearTimeout(netPoll); netPoll = setTimeout(netCheck, 15000); });
addEventListener('online', () => { clearTimeout(netPoll); netPoll = setTimeout(netCheck, 600); });

/* ---------- main page ---------- */
// what the judge announces, most urgent first
function heroLine(n, live) {
 if (n) return {b: `${n} squabble${n === 1 ? '' : 's'} need${n === 1 ? 's' : ''} you`, s: 'Court is waiting on your move.', go: 'bench'};
 const pins = rows.filter(x => x.data.phase === 'verdict' && x.data.pin && x.data.pin.status !== 'done' && (x.data.players || []).includes(me.id));
 const owedClaimed = pins.filter(x => x.data.result.wp === me.id && x.data.pin.status === 'claimed');
 const owed = pins.filter(x => x.data.result.wp === me.id && x.data.pin.status !== 'claimed');
 const iOwe = pins.filter(x => debtorOf(x.data) === me.id && x.data.pin.status !== 'claimed');
 const terms = x => { const t = String(x.data.result.terms || '').trim(); return `“${esc(/[.!?]$/.test(t) ? t : t + '.')}”`; };
 if (owedClaimed.length) { const x = owedClaimed[0]; return {b: `${esc(nm(debtorOf(x.data)))} says they paid up`, s: `${terms(x)} Did they? Confirm it below.`, go: 'pins'}; }
 if (owed.length) { const x = owed[0];
  return owed.length === 1 ? {b: `${esc(nm(debtorOf(x.data)))} still owes you`, s: `${terms(x)} The court has not forgotten.`, go: 'pins'}
   : {b: `${owed.length} stakes still owed to you`, s: 'The court has not forgotten. See your pinned stakes.', go: 'pins'}; }
 if (iOwe.length) { const x = iOwe[0];
  return {b: `You still owe ${esc(nm(x.data.result.wp))}`, s: `${terms(x)} The court is watching.`, go: 'pins'}; }
 if (!live.length) return {b: 'Welcome to court', s: 'Practice with Bailiff Bob, or invite someone to open a real docket.', quiet: true};
 let brag = null;
 for (const r of live) { if (r.blocked_by) continue; const st = rivalStats(r.id);
  if (st && st.streak >= 2 && (!brag || st.streak > brag.n)) brag = {n: st.streak, me: st.streakWho === me.id, who: nm(otherOf(r))}; }
 if (brag) return {b: 'Court is adjourned', s: brag.me ? `You're on a ${brag.n}-win streak against ${esc(brag.who)}.` : `${esc(brag.who)} has won ${brag.n} in a row. Time to even it up?`, quiet: true};
 return {b: 'Court is adjourned', s: 'Nothing waiting on you. Start a new squabble?', quiet: true};
}
$('hero').onclick = () => {
 const go = $('hero').dataset.go; if (!go) return;
 const el = go === 'pins' ? $('pins') : $('needsYou');
 el?.scrollIntoView({behavior: 'smooth', block: 'start'});
};
function renderRivals() {
 renderLab();
 $('pickRival').style.display = 'none';
 $('hello').textContent = `Hi, ${me.name}!`;
 $('profBtn').innerHTML = avFace(me.id); $('profBtn').classList.toggle('pic', !!avOf(me.id));
 renderPins(); renderPushNudge();
 const live = rivals.filter(r => r.player_b && !r.practice && !r.blocked_by).concat(rivals.filter(r => r.practice), rivals.filter(r => r.player_b && r.blocked_by)), open = rivals.filter(r => !r.player_b);
 const activeRows = rows.filter(x => (rivals.some(r => r.id === x.rivalry && !r.blocked_by) || houses.some(h => h.id === x.household)) && ['contract','match'].includes(x.data.phase));
 const hotRows = activeRows.filter(x => statusOf(x.data, x.rivalry).hot);
 const docketRows = hotRows.concat(activeRows.filter(x => !hotRows.includes(x)));
 const n = hotRows.length;
 const jk = 'right';
 const hero = heroLine(n, live);
 $('hero').className = 'hero' + (hero.quiet ? ' quiet' : '') + (hero.go ? ' tap' : '');
 $('hero').dataset.go = hero.go || '';
 $('hero').innerHTML = JD.svg(jk) + `<div><b>${hero.b}</b><span>${hero.s}</span></div>`;
 const item = x => x.data.ffa ? groupCard(x) : caseCard(x, true);
 $('needsYou').innerHTML = docketRows.length ? `<div class="sec">On the bench${n ? ` <span class="dk">${n} need${n === 1 ? 's' : ''} you</span>` : ''}</div>` + docketRows.slice(0, 8).map(item).join('') : '';
 const card = r => {
  const list = rows.filter(x => x.rivalry === r.id), sts = list.map(x => statusOf(x.data, r.id));
  const hot = sts.filter(s => s.hot).length, wins = list.filter(x => x.data.phase === 'verdict' && x.data.result.wp === me.id).length, losses = list.filter(x => x.data.phase === 'verdict' && x.data.result.wp !== me.id).length;
  const s2 = rivalStats(r.id), fire = s2 && s2.streak >= 2 ? ` · 🔥${s2.streakWho === me.id ? 'You' : esc(nm(s2.streakWho))} ×${s2.streak}` : '';
  if (r.blocked_by) return `<button class="item blocked" data-r="${r.id}">${lic(otherOf(r))}<div><b>You v. ${esc(nm(otherOf(r)))}</b><span>${r.blocked_by === me.id ? 'Blocked by you' : 'Docket closed'} · Record ${wins}–${losses}</span></div></button>`;
  return `<button class="item${hot ? ' hot' : ''}" data-r="${r.id}">${lic(otherOf(r))}<div><b>You v. ${esc(nm(otherOf(r)))}${r.practice ? ' <small style="opacity:.7">(bot)</small>' : ''}</b><span>${hot ? `${hot} need${hot === 1 ? 's' : ''} you · ` : ''}Record ${wins}–${losses}${fire}</span></div></button>`;
 };
 const pend = r => `<div class="item" style="cursor:default"><span class="lic"><i class="av wait">?</i></span><div style="flex:1"><b>Invite waiting</b><span>Code ${esc(r.invite_code)} · not accepted yet</span><div style="display:flex;gap:6px;margin-top:6px"><button class="link" data-copy="${esc(r.invite_code)}" style="padding:0">Copy link</button><button class="link" data-cancel="${r.id}" style="padding:0">Cancel</button></div></div></div>`;
 $('rivalList').innerHTML = live.map(card).join('') + open.map(pend).join('');
 $('inviteBtn').textContent = '＋ Invite';
 $('docketsHead').textContent = live.length === 1 ? 'Your docket' : 'Your dockets';
 $('courtsHead').textContent = houses.length === 1 ? 'Your court' : 'Your courts';
 renderHouseList();
 const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
 $('installTip').textContent = standalone ? '' : 'Tip: browser menu → "Install app" to put it on your home screen.';
}
$('needsYou').onclick = e => { const b = e.target.closest('[data-id]'); if (b) openSquabble(b.dataset.id); };
$('practiceBtn').onclick = () => openRivalry(PRACTICE);
function startWith(rid) { curRiv = rid; cur = null;
 pending = {kind:'new', from:'main', terms:{q:'', cat:'court', stake:'loser_picks', custom:'', game:defGame(), type:'idk'}, catPicked:false, typePicked:false};
 renderDraft(); go('draft'); }
$('startBtn').onclick = () => {
 const opts = rivals.filter(r => r.player_b && !r.practice && !r.blocked_by).concat(rivals.filter(r => r.practice)), live = opts.filter(r => !r.practice);
 if (opts.length === 1) return startWith(opts[0].id);
 const box = $('pickRival');
 box.innerHTML = `<p class="pickh">Squabble with who?</p>` + opts.map(r => `<button class="item" data-start="${r.id}">${lic(otherOf(r))}<div><b>${r.practice ? 'Practice v. ' + esc(BOT_NAME) : 'You v. ' + esc(nm(otherOf(r)))}</b><span>${r.practice ? 'Just for fun, stays on this phone' : 'Your docket'}</span></div></button>`).join('')
  + (live.length ? '' : '<p class="note" style="text-align:left">Invite someone below to open a real docket.</p>');
 box.style.display = 'block';
};
$('pickRival').onclick = e => { const b = e.target.closest('[data-start]'); if (b) startWith(b.dataset.start); };
$('rivalList').onclick = async e => {
 const r = e.target.closest('[data-r]'); if (r) return openRivalry(r.dataset.r);
 const c = e.target.closest('[data-copy]'); if (c) return copyInvite(c.dataset.copy);
 const x = e.target.closest('[data-cancel]');
 if (x) { const {error} = await sb.from('rivalries').delete().eq('id', x.dataset.cancel); if (error) return toast(error.message);
  rivals = rivals.filter(v => v.id !== x.dataset.cancel); $('invite').style.display = 'none'; renderRivals(); }
};
async function copyInvite(code) {
 const link = inviteLink(code);
 try { await navigator.clipboard.writeText(`I challenge you to Squabble Squasher! ${link}`); toast('Invite link copied. Send it!'); }
 catch { toast('Copy failed. Long-press the link to copy it.'); }
}
$('inviteBtn').onclick = async () => {
 const existing = rivals.find(r => !r.player_b);
 let code = existing?.invite_code;
 if (!code) {
  code = newCode();
  const {data, error} = await sb.from('rivalries').insert({player_a: me.id, invite_code: code}).select().single();
  if (error) return toast('Could not create invite: ' + error.message);
  if (!rivals.some(x => x.id === data.id)) rivals.unshift(data); renderRivals();
 }
 $('invite').style.display = 'block'; $('invLink').textContent = inviteLink(code);
 $('copyInvite').onclick = () => copyInvite(code);
};
$('codeGo').onclick = async () => {
 const code = $('codeIn').value.trim().toUpperCase(); $('codeErr').textContent = '';
 if (code.length < 6) { $('codeErr').textContent = 'Codes are 8 characters.'; return; }
 if (await acceptInvite(code)) $('codeIn').value = '';
};
$('signOut').onclick = async () => { await pushOff(true); if (channel) sb.removeChannel(channel); await sb.auth.signOut(); };

/* ---------- one rivalry ---------- */
let showAllSettled = false;
function openRivalry(id) { if (id !== curRiv) showAllSettled = false; curRiv = id; cur = null; pending = null; renderHome(); go('home'); }
$('homeBack').onclick = () => { curRiv = null; renderRivals(); go('rivals'); };
function renderHome() {
 const r = riv(); if (!r) { renderRivals(); return go('rivals'); }
 const p = partner();
 $('duo').textContent = `${nm(me.id)} v. ${nm(p)}`;
 const blk = r.blocked_by;
 $('newSq').disabled = !p || !!blk;
 $('blockNote').hidden = !blk;
 if (blk) $('blockNote').innerHTML = blk === me.id
  ? `<b>You blocked ${esc(nm(p))}</b>No new squabbles or appeals, and open cases are frozen. <button class="link" id="unblockBtn" style="min-height:0;padding:0">Unblock</button>`
  : `<b>Docket closed</b>This docket isn't taking new squabbles. Old case files are still here to look back on.`;
 $('blockBtn').hidden = !!r.practice || !p || !!blk;
 $('blockBtn').textContent = `Block ${nm(p)}`;
 const st = rivalStats(curRiv);
 $('scoreboard').innerHTML = st ? scoreboardHTML(st) : '';
 $('stats').innerHTML = st ? statsHTML(st) : '';
 const groups = {hot: [], wait: [], done: []};
 for (const x of here()) { const s = statusOf(x.data); (s.done ? groups.done : s.hot ? groups.hot : groups.wait).push([x, s]); }
 const item = ([x]) => caseCard(x, false);
 const sec = (title, list, empty) => `<div class="sec">${title}</div>` + (list.length ? list.map(item).join('') : `<p class="empty">${empty}</p>`);
 const docket = groups.hot.concat(groups.wait);
 const badge = groups.hot.length ? ` <span class="dk">${groups.hot.length} need${groups.hot.length === 1 ? 's' : ''} you</span>` : '';
 $('lists').innerHTML = `<div class="sec">On the bench${badge}</div>` + (docket.length ? docket.map(item).join('') : `<p class="empty">Nothing on the bench. Start a squabble!</p>`)
  + (groups.done.length ? sec('Closed cases', showAllSettled ? groups.done : groups.done.slice(0, 5), '')
     + (groups.done.length > 5 ? `<button class="btn ghost" id="toggleSettled" style="width:100%">${showAllSettled ? 'Show fewer' : `Show all ${groups.done.length} closed cases`}</button>` : '') : '');
 $('myAppeals').textContent = r.practice ? `${BOT_NAME} is a bot rival: he plays random moves, and his cases stay on this phone. Appeals left: ${appealsLeft(me.id)} of ${APPEALS_PER_MONTH}` : `Your appeals left this month: ${appealsLeft(me.id)} of ${APPEALS_PER_MONTH}`;
}
$('lists').onclick = e => { const v = e.target.closest('[data-view]'); if (v) return viewCaseFile(v.dataset.view); if (e.target.closest('#toggleSettled')) { showAllSettled = !showAllSettled; return renderHome(); } const b = e.target.closest('.case'); if (b) openSquabble(b.dataset.id); };
$('newSq').onclick = () => {
 pending = {kind:'new', terms:{q:'', cat:'court', stake:'loser_picks', custom:'', game:defGame(), type:'idk'}, catPicked:false, typePicked:false};
 renderDraft(); go('draft');
};

/* ---------- report + block ---------- */
function ask(h, p, yes) { return new Promise(res => {
 $('askH').textContent = h; $('askP').textContent = p; $('askYes').textContent = yes; $('askModal').hidden = false;
 const done = v => { $('askModal').hidden = true; res(v); };
 $('askYes').onclick = () => done(true); $('askNo').onclick = () => done(false);
 $('askModal').onclick = e => { if (e.target === $('askModal')) done(false); };
}); }
async function setBlock(rid, on) {
 const {data, error} = await sb.from('rivalries').update({blocked_by: on ? me.id : null}).eq('id', rid).select().maybeSingle();
 if (error) { toast(/blocked_by|column/i.test(error.message) ? 'Blocking needs the safety.sql update in Supabase first.' : error.message); return false; }
 if (data) upsertRival(data, true); else { const r = rivals.find(x => x.id === rid); if (r) r.blocked_by = on ? me.id : null; }
 return true;
}
$('blockBtn').onclick = async () => {
 const n = nm(partner());
 if (!await ask(`Block ${n}?`, `${n} won't be able to send you squabbles or appeals, and open cases freeze. They won't get a notice, but they'll see the docket is closed. Your old case files stay, and you can unblock anytime.`, `Block ${n}`)) return;
 if (await setBlock(curRiv, true)) { toast(`${n} is blocked.`); renderHome(); }
};
$('blockNote').onclick = async e => {
 if (!e.target.closest('#unblockBtn')) return;
 const n = nm(partner());
 if (!await ask(`Unblock ${n}?`, `You'll be able to squabble with ${n} again, and frozen cases pick up where they left off.`, 'Unblock')) return;
 if (await setBlock(curRiv, false)) { toast(`${n} is unblocked.`); renderHome(); }
};
let repReason = '';
function caseBlocked(row) { const r = row && row.rivalry && rivals.find(x => x.id === row.rivalry); return !!(r && r.blocked_by); }
function showReportLink() { const row = get(cur); $('reportCase').hidden = !row || isPractice(row.id); }
$('reportCase').onclick = () => {
 const row = get(cur); if (!row) return;
 const d = row.data, r = row.rivalry && rivals.find(x => x.id === row.rivalry);
 repReason = ''; $('repNote').value = ''; $('repErr').textContent = '';
 [...$('repReasons').children].forEach(c => c.classList.remove('on'));
 const canBlock = r && !r.blocked_by && !r.practice;
 $('repBlockRow').hidden = !canBlock; $('repBlock').checked = false;
 if (canBlock) $('repBlockLbl').textContent = `Also block ${nm(otherOf(r))}`;
 $('reportModal').hidden = false;
};
$('repReasons').onclick = e => { const c = e.target.closest('[data-reason]'); if (!c) return;
 repReason = c.dataset.reason; $('repErr').textContent = ''; [...$('repReasons').children].forEach(x => x.classList.toggle('on', x === c)); };
const closeReport = () => { $('reportModal').hidden = true; };
$('repCancel').onclick = closeReport;
$('reportModal').onclick = e => { if (e.target === $('reportModal')) closeReport(); };
$('repSend').onclick = async () => {
 if (!repReason) { $('repErr').textContent = 'Pick a reason first.'; return; }
 const row = get(cur); if (!row) return closeReport();
 const d = row.data, r = row.rivalry && rivals.find(x => x.id === row.rivalry);
 const reported = d.ffa ? (d.author !== me.id ? d.author : null) : (r ? otherOf(r) : null);
 $('repSend').disabled = true;
 const {error} = await sb.from('reports').insert({reporter: me.id, reported, squabble: row.id, reason: repReason, note: $('repNote').value.trim() || null, snapshot: d});
 $('repSend').disabled = false;
 if (error) { $('repErr').textContent = /reports|relation|schema/i.test(error.message) ? 'Reports need the safety.sql update in Supabase first.' : error.message; return; }
 const alsoBlock = !$('repBlockRow').hidden && $('repBlock').checked;
 closeReport();
 if (alsoBlock && await setBlock(r.id, true)) { toast(`Report sent and ${nm(otherOf(r))} is blocked.`); return toHome(); }
 toast('Report sent. Thanks for keeping court friendly.');
};
$('leaveHouse').onclick = async () => {
 const h = house(); if (!h) return;
 if (h.id === PH) return toast('The Practice Court stays. It only lives on this phone.');
 if (!await ask(`Leave ${h.name}?`, `You'll stop seeing its group cases and standings. Someone can send you a new invite link if you want back in.`, 'Leave court')) return;
 const {error} = await sb.from('household_members').delete().eq('household', h.id).eq('member', me.id);
 if (error) return toast(error.message);
 houses = houses.filter(x => x.id !== h.id); rows = rows.filter(x => x.household !== h.id); curHouse = null;
 toast(`You left ${h.name}.`); renderRivals(); go('rivals');
};

/* ---------- game lab: straight to the game, nothing saved ---------- */
function renderLab() { $('labGrid').innerHTML = LIVE_GAMES.map(([k, n]) => `<button data-lab="${k}"><i>${gIcon(k)}</i><span>${esc(n)}</span></button>`).join(''); }
$('labGrid').onclick = e => { const b = e.target.closest('[data-lab]'); if (b) startLab(b.dataset.lab); };
function startLab(g) {
 stopMinigames();
 for (const k of Object.keys(localStorage)) if (k.startsWith('ss_v_lab-') || k.startsWith('ss_seen_lab-')) localStorage.removeItem(k);
 rows = rows.filter(r => r.rivalry !== LAB);
 curRiv = LAB; curHouse = null;
 const d = {q: gameName(g), cat: 'court', stake: 'loser_picks', custom: '', game: g, type: 'right', judge: TYPES[Math.floor(Math.random() * TYPES.length)], no: 'LAB', author: me.id, players: [me.id, BOT],
  counter: 0, sig: {}, mode: 'contract', editor: null, reviewer: null, phase: 'match', rounds: [{picks: {}}], matchNo: 1, lab: true};
 const row = {id: 'lab-' + Date.now(), rivalry: LAB, data: d, status: 'match', version: 1, updated_at: new Date().toISOString()};
 rows.unshift(row); openSquabble(row.id); botTick(row.id);
}

/* ---------- route a squabble to its screen ---------- */
function openSquabble(id) {
 cur = id; const r = get(id); if (!r) return toHome();
 curRiv = r.rivalry; curHouse = r.household || null;
 $('mBack').setAttribute('aria-label', r.data.lab ? 'Back to game lab' : 'Back to squabbles');
 if (r.data.ffa) return openGroupCase(r);
 const d = r.data;
 pending = null;
 const fresh = Date.now() - new Date(r.updated_at || 0).getTime() < 30 * 60 * 1000;
 if (d.phase === 'verdict' && fresh && LS.get('ss_seen_' + r.id + '_' + (d.matchNo || 1), 0) < completed(d).length) { go('match'); return renderMatch(); }
 if (caseBlocked(r) && ['contract','match'].includes(d.phase)) { renderContract(d, 'frozen'); return go('contract'); }
 if (d.phase === 'contract') { renderContract(d, d.reviewer === me.id ? 'review' : 'waiting'); return go('contract'); }
 if (d.phase === 'match') { go('match'); return renderMatch(); }
 if (d.phase === 'verdict') { renderVerdict(d); return go('verdict'); }
 if (d.phase === 'rejected') {
  $('rejMsg').textContent = d.rejectedBy === me.id ? 'You tore it up' : `${nm(d.rejectedBy)} tore it up`;
  return go('rejected');
 }
}
const toHome = () => { stopMinigames(); cur = null; pending = null; if (curRiv === LAB) { curRiv = null; renderRivals(); go('rivals'); requestAnimationFrame(() => $('labGrid').scrollIntoView({block: 'center'})); return; } if (!riv() && house()) { renderHouse(); return go('house'); } if (!riv()) { renderRivals(); return go('rivals'); } renderHome(); go('home'); };
['rejHome','mBack','vHome'].forEach(i => $(i).onclick = toHome);

/* ---------- draft ---------- */
function renderDraft() {
 if (pending.kind === 'ffa') return renderGroupDraft();
 const t = pending.terms, am = pending.kind !== 'new';
 $('draftTitle').textContent = am ? 'Amend the terms' : 'Draft the terms';
 $('amendTag').style.display = pending.kind === 'amend' ? 'inline-block' : 'none';
 $('q').value = t.q; $('custom').value = t.custom;
 $('cats').innerHTML = CATS.map(([k, n]) => `<button class="chip${t.cat === k ? ' on' : ''}" data-k="${k}">${n}</button>`).join('');
 if (!pending.typePicked) t.type = guessType(t);
 $('types').innerHTML = TYPES.map(k => { const j = JD.list[k]; return `<button class="opt${t.type === k ? ' on' : ''}" data-k="${k}"><span class="jm">${JD.svg(k)}</span><div><b>${j.type}</b><span>${j.blurb}. Judge: ${esc(j.short)}</span></div></button>`; }).join('');
 $('stakes').innerHTML = STAKES.map(([k, n, s]) => `<button class="opt${t.stake === k ? ' on' : ''}" data-k="${k}"><i class="dot"></i><div><b>${n}</b><span>${s}</span></div></button>`).join('');
 $('games').innerHTML = LIVE_GAMES.map(([k, n, s, ok]) => `<button class="opt gopt${t.game === k ? ' on' : ''}" data-k="${k}"${ok ? '' : ' disabled'}><i class="gtile">${gIcon(k)}</i><div><b>${n}</b><span>${s}</span></div></button>`).join('');
 $('customWrap').style.display = t.stake === 'custom' ? 'block' : 'none';
 $('toContract').textContent = am ? 'Review the new terms' : 'Write up the contract';
}
function renderGroupDraft() {
 const t = pending.terms;
 $('draftTitle').textContent = 'Everybody plays'; $('amendTag').style.display = 'none';
 $('q').value = t.q; $('custom').value = t.custom;
 const ST = [['loser_does','Last place does it','Chores and errands: lowest score handles it.'],['loser_picks','Last place picks','Nobody wants to decide? Last place has to.'],['winner_picks','Winner picks','Top score gets the final say.'],['custom','Custom terms','Write your own stakes for last place.']];
 $('stakes').innerHTML = ST.map(([k, n, x]) => `<button class="opt${t.stake === k ? ' on' : ''}" data-k="${k}"><i class="dot"></i><div><b>${n}</b><span>${x}</span></div></button>`).join('');
 $('games').innerHTML = LIVE_GAMES.filter(g => g[0] !== 'rps' && g[0] !== 'coin').map(([k, n, x]) => `<button class="opt gopt${t.game === k ? ' on' : ''}" data-k="${k}"><i class="gtile">${gIcon(k)}</i><div><b>${n}</b><span>${x}</span></div></button>`).join('');
 $('customWrap').style.display = t.stake === 'custom' ? 'block' : 'none';
 $('toContract').textContent = 'Write up the group case';
}
const readDraft = () => { pending.terms.q = $('q').value.trim(); pending.terms.custom = $('custom').value.trim(); };
$('cats').onclick = e => { const b = e.target.closest('.chip'); if (!b) return; readDraft(); pending.terms.cat = b.dataset.k; pending.catPicked = true; renderDraft(); };
$('stakes').onclick = e => { const b = e.target.closest('.opt'); if (!b) return; readDraft(); pending.terms.stake = b.dataset.k; renderDraft(); if (b.dataset.k === 'custom') $('custom').focus(); };
$('types').onclick = e => { const b = e.target.closest('.opt'); if (!b) return; readDraft(); pending.terms.type = b.dataset.k; pending.typePicked = true; renderDraft(); };
$('games').onclick = e => { const b = e.target.closest('.opt'); if (!b || b.disabled) return; readDraft(); pending.terms.game = b.dataset.k; renderDraft(); };
$('q').addEventListener('input', () => { if (!pending) return; pending.catPicked = true;
 if (!pending.typePicked) { const ty = guessType({...pending.terms, q: $('q').value}); if (ty !== pending.terms.type) { readDraft(); renderDraft(); } }
 if (pending.catPicked) return; const v = $('q').value;
 for (const k in KEYS) if (KEYS[k].test(v)) { if (pending.terms.cat !== k) { readDraft(); pending.terms.cat = k; renderDraft(); } return; } });
$('draftBack').onclick = () => { if (pending?.kind === 'ffa') { renderHouse(); return go('house'); } if (pending?.from === 'main') { curRiv = null; renderRivals(); return go('rivals'); } if (pending?.kind === 'new' || !cur) return toHome(); openSquabble(cur); };
$('toContract').onclick = () => {
 readDraft(); const t = pending.terms;
 if (!t.q) { $('q').focus(); $('q').placeholder = 'Tell us what the squabble is'; return; }
 if (t.stake === 'custom' && !t.custom) { $('custom').focus(); return; }
 renderContract(previewData(), 'author'); go('contract');
};

/* the contract as it will look once sent, built from the local edit */
function nextCaseNo() {
 const yy = String(new Date().getFullYear()).slice(-2); let max = 0;
 for (const r of here()) { const m = /^(\d\d)-(\d+)$/.exec(String(r.data.no)); if (m && m[1] === yy) max = Math.max(max, +m[2]); }
 return `${yy}-${String(max + 1).padStart(3, '0')}`;
}
function previewData() {
 if (pending.kind === 'ffa') { const h = houses.find(x => x.id === pending.house);
  return {...pending.terms, ffa: true, house: h.id, no: pending.no || (pending.no = nextHouseCaseNo(h.id)), author: me.id, players: [...h.members], sig: {}, mode: 'contract', rounds: [{picks: {}, order: []}], phase: 'match'}; }
 const p = partner();
 if (pending.kind === 'new') return {...pending.terms, no: pending.no || (pending.no = nextCaseNo()), author: me.id, players: [me.id, p], counter: 0, sig: {}, mode: 'contract'};
 const d = clone(get(pending.id).data);
 if (pending.kind === 'amend' || pending.kind === 'redraft') { Object.assign(d, pending.terms); d.counter = (d.counter || 0) + 1; d.mode = 'contract'; }
 if (pending.kind === 'appeal') { d.mode = 'appeal'; d.appeal = {by: me.id, penalty: pending.penalty}; d.counter = 0; }
 if (pending.kind === 'appealAmend') { d.appeal.penalty = pending.penalty; d.counter = (d.counter || 0) + 1; }
 d.sig = {}; return d;
}

/* ---------- contract ---------- */
const CLIP = '<svg class="cf-clip" viewBox="0 0 26 60" aria-hidden="true"><path d="M8 52V12a5 5 0 0 1 10 0v36a9 9 0 0 1-18 0V18" fill="none" stroke="#8a8f98" stroke-width="4" stroke-linecap="round"/></svg>';
function outcome(d, w, l) {
 const W = esc(nm(w)), L = esc(nm(l));
 return {winner_picks:`${W} makes the call`, loser_picks:`${L} has to decide`, loser_does:`${L} does it`,
  veto:`${L} offers 3 options, ${W} picks one`, custom:`${L} owes: ${esc(d.custom)}`}[d.stake];
}
/* ---------- case cards for lists ---------- */
function whenStr(iso) {
 if (!iso) return '';
 const d = new Date(iso), now = new Date(), day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
 const diff = Math.round((day(now) - day(d)) / 864e5), t = d.toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
 if (diff === 0) return 'Today ' + t;
 if (diff === 1) return 'Yesterday ' + t;
 return d.toLocaleDateString([], {month:'short', day:'numeric', ...(d.getFullYear() !== now.getFullYear() ? {year:'numeric'} : {})});
}
function caseCard(x, withVs) {
 const d = x.data, s = statusOf(d, x.rivalry), g = d.game || 'rps';
 let kind, stamp;
 if (d.phase === 'verdict') { const won = d.result.wp === me.id; kind = won ? 'won' : 'lost'; stamp = won ? 'WON' : 'LOST'; }
 else if (d.phase === 'rejected') { kind = 'torn'; stamp = 'TORN UP'; }
 else if (s.hot) { kind = 'hot'; stamp = 'YOUR MOVE'; }
 else { kind = 'wait'; stamp = 'PENDING'; }
 const sc = score(d), op = d.players.find(p => p !== me.id), r = rivals.find(v => v.id === x.rivalry);
 const tally = d.phase === 'verdict' ? ` · ${sc[me.id]}–${sc[op]}` : '';
 const extra = d.phase === 'verdict' && d.result.stamp !== 'VERDICT' ? ` · ${d.result.stamp.toLowerCase()}` : '';
 const detail = d.phase === 'verdict' ? `${d.result.wp === me.id ? 'You won' : esc(nm(d.result.wp)) + ' won'}${extra}` : esc(s.t);
 return `<button class="case ${kind}" data-id="${x.id}"><span class="ctab">#${esc(d.no)}</span>
  <span class="cicon">${gIcon(g)}</span>
  <span class="cbody"><b>${esc(d.q)}</b><span>${withVs ? 'vs ' + esc(nm(otherOf(r))) + ' · ' : ''}${detail}${tally}</span><small>${esc(gameName(g))} · ${whenStr(d.phase === 'verdict' ? x.updated_at : (x.created_at || x.updated_at))}</small>${d.phase === 'verdict' ? `<span class="cview" data-view="${x.id}">📄 View case file</span>` : ''}</span>
  <span class="cstamp">${stamp}</span></button>`;
}

/* ---------- stats & bragging rights ---------- */
const THROW_NAME = {rock:'Rock', paper:'Paper', scissors:'Scissors'};
function rivalStats(rid) {
 const r = rivals.find(x => x.id === rid); if (!r) return null;
 const op = otherOf(r), P = [me.id, op];
 const mine = rows.filter(x => x.rivalry === rid);
 const res = mine.filter(x => x.data.phase === 'verdict' && x.data.result)
  .sort((a, b) => (a.updated_at || '').localeCompare(b.updated_at || ''))
  .map(x => ({id: x.id, w: x.data.result.wp, d: x.data}));
 const z = () => ({[me.id]: 0, [op]: 0});
 const st = {op, total: res.length, wins: z(), best: z(), flawless: z(), comebacks: z(), apFiled: z(), apWon: z(), throws: {[me.id]: {rock:0,paper:0,scissors:0}, [op]: {rock:0,paper:0,scissors:0}}, res};
 let run = 0, prev = null;
 for (const x of res) {
  st.wins[x.w] = (st.wins[x.w] || 0) + 1;
  run = x.w === prev ? run + 1 : 1; prev = x.w; st.best[x.w] = Math.max(st.best[x.w] || 0, run);
  const sc = score(x.d), l = x.d.players.find(p => p !== x.w);
  if (sc[l] === 0) st.flawless[x.w]++;
  const first = completed(x.d).map(rr => roundWinner(x.d, rr)).find(Boolean);
  if (first && first !== x.w) st.comebacks[x.w]++;
  if (x.d.appeal && x.d.appeal.by) { st.apFiled[x.d.appeal.by]++; if (x.d.result.stamp === 'OVERTURNED') st.apWon[x.d.appeal.by]++; }
 }
 st.fast = {[me.id]: null, [op]: null}; st.aim = {[me.id]: null, [op]: null}; st.taps = {[me.id]: null, [op]: null}; st.memo = {[me.id]: null, [op]: null};
 for (const x of mine) for (const rr of completed(x.data)) for (const p of P) { const v = rr.picks[p], g = x.data.game || 'rps';
  if (g === 'rps' && st.throws[p][v] != null) st.throws[p][v]++;
  if (g === 'qd' && v < FOUL) st.fast[p] = st.fast[p] == null ? v : Math.min(st.fast[p], v);
  if (g === 'bar') st.aim[p] = st.aim[p] == null ? v : Math.min(st.aim[p], v);
  if (g === 'tap') st.taps[p] = Math.max(st.taps[p] || 0, v);
  if (g === 'mem') st.memo[p] = Math.max(st.memo[p] || 0, v); }
 st.streak = 0; st.streakWho = null;
 for (let i = res.length - 1; i >= 0; i--) { if (st.streakWho === null) st.streakWho = res[i].w; if (res[i].w === st.streakWho) st.streak++; else break; }
 return st;
}
function favThrow(t) { const n = t.rock + t.paper + t.scissors; if (!n) return null; const k = Object.keys(t).sort((a, b) => t[b] - t[a])[0]; return {k, pct: Math.round(t[k] * 100 / n), n}; }
function titlesFor(st) {
 const me_ = me.id, op = st.op, out = [];
 if (!st.total) return out;
 if (st.wins[me_] > st.wins[op]) out.push('Reigning Champ'); else if (st.wins[me_] < st.wins[op]) out.push('Underdog');
 if (st.streakWho === me_ && st.streak >= 3) out.push('On Fire');
 if (st.flawless[me_] >= 2) out.push('Flawless');
 if (st.comebacks[me_] >= 1) out.push('Comeback Kid');
 if (st.apWon[me_] >= 1) out.push('Appeal Ace');
 if (st.best[me_] >= 5) out.push('Unstoppable');
 const f = favThrow(st.throws[me_]);
 if (f && f.n >= 6 && f.pct >= 50) out.push({rock:'Rock Solid', paper:'Paper Pusher', scissors:'Cutting Edge'}[f.k]);
 return out;
}
function streakLine(st) {
 if (!st.total) return 'No verdicts yet. First win sets the tone.';
 if (st.streak >= 2) return `🔥 ${st.streakWho === me.id ? 'You are' : esc(nm(st.streakWho)) + ' is'} on a ${st.streak}-win streak`;
 const a = st.wins[me.id], b = st.wins[st.op];
 return a === b ? 'Series is tied. Next case breaks it.' : a > b ? `You lead the series by ${a - b}` : `${esc(nm(st.op))} leads the series by ${b - a}`;
}
function scoreboardHTML(st) {
 const a = st.wins[me.id], b = st.wins[st.op];
 const dots = st.res.slice(-10).map(x => `<i class="${x.w === me.id ? 'w' : 'l'}">${x.w === me.id ? 'W' : 'L'}</i>`).join('');
 const t = titlesFor(st);
 return `<div class="sb"><div class="sbrow"><div class="sbp me${a > b ? ' lead' : ''}"><span>${esc(nm(me.id))}</span><b>${a}</b></div><div class="sbdash">–</div><div class="sbp op${b > a ? ' lead' : ''}"><span>${esc(nm(st.op))}</span><b>${b}</b></div></div>
  <div class="sbline">${streakLine(st)}</div>${dots ? `<div class="dots">${dots}<small>${Math.min(10, st.res.length) === 1 ? 'Last case' : `Last ${Math.min(10, st.res.length)} cases, oldest to newest`}</small></div>` : ''}
  ${t.length ? `<div class="titles">${t.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}</div>`;
}
function statsHTML(st) {
 if (!st.total) return '';
 const P = [me.id, st.op], pct = p => st.total ? Math.round(st.wins[p] * 100 / st.total) + '%' : '–';
 const fav = p => { const f = favThrow(st.throws[p]); return f ? `${HANDS[f.k]} ${f.pct}%` : '–'; };
 const row = (label, f, hi = true) => { const v = P.map(f), n = P.map(p => typeof f(p) === 'number' ? f(p) : null);
  const best = hi && n[0] !== null && n[0] !== n[1] ? (n[0] > n[1] ? 0 : 1) : -1;
  return `<tr><td>${label}</td>${v.map((x, i) => `<td${i === best ? ' class="best"' : ''}>${x}</td>`).join('')}</tr>`; };
 return `<div class="sec">Head to head</div><table class="h2h"><thead><tr><th>${st.total} case${st.total === 1 ? '' : 's'} settled</th><th>${esc(nm(me.id))}</th><th>${esc(nm(st.op))}</th></tr></thead><tbody>
  ${row('Wins', p => st.wins[p])}${row('Win rate', pct, false)}${row('Best streak', p => st.best[p])}${row('Flawless (2–0)', p => st.flawless[p])}
  ${row('Comebacks', p => st.comebacks[p])}${row('Appeals won', p => `${st.apWon[p]} of ${st.apFiled[p]}`, false)}${row('Favorite throw', fav, false)}${(st.fast[me.id] != null || st.fast[st.op] != null) ? row('Fastest draw', p => st.fast[p] == null ? '–' : fmtMove('qd', st.fast[p]), false) : ''}${(st.aim[me.id] != null || st.aim[st.op] != null) ? row('Closest to bullseye', p => st.aim[p] == null ? '–' : fmtMove('bar', st.aim[p]), false) : ''}${(st.taps[me.id] != null || st.taps[st.op] != null) ? row('Most taps', p => st.taps[p] ?? 0) : ''}${(st.memo[me.id] != null || st.memo[st.op] != null) ? row('Longest recall', p => st.memo[p] ?? 0) : ''}</tbody></table>`;
}
function bragFor(d, rid) {
 const st = rivalStats(rid); if (!st) return {html: '', text: ''};
 const w = d.result.wp, l = d.players.find(p => p !== w), W = nm(w), L = nm(l);
 const idx = st.res.findIndex(x => x.d.no === d.no && x.w === w), before = st.res.slice(0, idx >= 0 ? idx : st.res.length);
 let prevRun = 0; for (let i = before.length - 1; i >= 0 && before[i].w === l; i--) prevRun++;
 let head;
 if (prevRun >= 2) head = `${esc(W)} snapped ${esc(L)}'s ${prevRun}-win streak!`;
 else if (st.streakWho === w && st.streak >= 2) head = `${esc(W)} ${st.streak >= 5 ? 'is UNSTOPPABLE' : 'is on fire'}: ${st.streak} in a row!`;
 else if (score(d)[l] === 0) head = `Flawless victory for ${esc(W)}!`;
 else head = `Point to ${esc(W)}.`;
 const a = st.wins[me.id], b = st.wins[st.op];
 const series = a === b ? `Series tied ${a}–${b}` : `Series: ${esc(nm(a > b ? me.id : st.op))} leads ${Math.max(a, b)}–${Math.min(a, b)}`;
 const sc = score(d);
 const text = `⚖️ Case #${d.no}: I beat ${nm(l)} ${sc[w]}–${sc[l]} on "${d.q}"! ${a > b ? `I lead our series ${a}–${b}.` : a === b ? `Series tied ${a}–${b}.` : `Still chasing: ${b}–${a}.`} Squabble Squasher: ${location.origin + location.pathname}`;
 return {html: `${head}<small>${series}</small>`, text};
}

function docHTML(d) {
 if (d.ffa) return ffaDocHTML(d);
 const a = d.author, b = d.players.find(x => x !== a);
 const n = Object.keys(d.sig || {}).length;
 const stamp = n >= 2 ? '<div class="cf-stamp ok">APPROVED</div>' : n === 1 ? '<div class="cf-stamp">FILED</div>' : '';
 const sig = (p, role) => `<div><div class="cf-sig">${d.sig?.[p]?.length > 4 ? `<img alt="${esc(nm(p))}'s signature" src="${d.sig[p]}">` : ''}</div><span>${role} · ${esc(nm(p))}</span></div>`;
 const cn = d.counter ? ` · REV ${d.counter}` : '';
 const trial = `${gameName(d.game)} · best of 3`;
 const vs = (p1, p2) => `<div class="cf-vs"><span class="p1">${esc(nm(p1))}</span><b class="vsb">VS</b><span class="p2">${esc(nm(p2))}</span></div>`;
 const sticky = line => `<div class="cf-sticky">${JD.svg(judgeOf(d))}<div><b>Presiding</b>${esc(JD.list[judgeOf(d)].name)}<i>${line}</i></div></div>`;
 if (d.mode === 'appeal') {
  const by = d.appeal.by, ow = d.origWinner;
  return `<div class="cf-tab">APPEAL</div><div class="cf-sheet">${CLIP}${stamp}
   <div class="cf-no">CASE #${d.no}-A${cn}</div>${vs(by, ow)}
   <dl class="cf-f"><dt>The dispute</dt><dd>${esc(d.q)}</dd><dt>Original verdict</dt><dd>${esc(nm(ow))} won. ${outcome(d, ow, by)}.</dd><dt>The rematch</dt><dd>${trial} · double or nothing</dd></dl>
   <div class="cf-out"><div class="o1"><span>If ${esc(nm(by))} wins the appeal</span><b>Verdict flips: ${outcome(d, by, ow)}</b></div>
   <div class="o2"><span>If ${esc(nm(ow))} wins again</span><b>Verdict stands, and ${esc(nm(by))} also has to: ${esc(d.appeal.penalty)}</b></div></div>
   <div class="cf-foot"><div class="cf-fine">One appeal per verdict. No appealing the appeal. Sore losers will be noted.</div>${sticky('"Oh, here we go…"')}</div>
   <div class="cf-sigs">${sig(by, 'Appellant')}${sig(ow, 'Respondent')}</div></div>`;
 }
 return `<div class="cf-tab">CASE FILE</div><div class="cf-sheet">${CLIP}${stamp}
  <div class="cf-no">CASE #${d.no}${cn}</div>${vs(a, b)}
  <dl class="cf-f"><dt>The dispute</dt><dd>${esc(d.q)}</dd><dt>The trial</dt><dd>${trial}</dd></dl>
  <div class="cf-out"><div class="o1"><span>If ${esc(nm(a))} wins</span><b>${outcome(d, a, b)}</b></div><div class="o2"><span>If ${esc(nm(b))} wins</span><b>${outcome(d, b, a)}</b></div></div>
  <div class="cf-foot"><div class="cf-fine">The ruling is final. No take-backs. No sulking. Appeals: ${APPEALS_PER_MONTH} per month. Just for fun, not legally binding.</div>${sticky('"Court is in session!"')}</div>
  <div class="cf-sigs">${sig(a, 'Plaintiff')}${sig(b, 'Defendant')}</div></div>`;
}
function renderContract(d, mode) {
 $('paper2').hidden = true; $('archNote').hidden = true;
 const ap = d.mode === 'appeal';
 $('cTitle').textContent = d.ffa ? 'Group case' : ap ? 'Notice of appeal' : 'Case file';
 $('paperBody').innerHTML = docHTML(d);
 $('paper').classList.toggle('sealed', Object.keys(d.sig || {}).length > 0);
 $('padBox').style.display = mode === 'waiting' ? 'none' : 'block';
 $('padLabel').textContent = `${nm(me.id)}, sign here`;
 const a = $('acts');
 $('cBack').onclick = () => { if (mode === 'author') { pending.kind.startsWith('appeal') ? (renderAppeal(), go('appeal')) : (renderDraft(), go('draft')); } else toHome(); };
 if (mode === 'ffaReview') {
  a.className = 'acts';
  a.innerHTML = `<button class="btn teal" id="aSign">Sign and play</button><button class="btn ghost" id="aRej">Object (tear it up)</button>`;
  $('aSign').onclick = ffaSign; $('aRej').onclick = ffaReject;
  $('cBack').onclick = toHome;
 } else if (mode === 'frozen') {
  a.className = 'acts';
  a.innerHTML = `<div class="wait">${JD.svg(judgeOf(d))}This case is frozen because the docket was ${riv()?.blocked_by === me.id ? 'blocked by you' : 'closed'}.</div><button class="btn ghost" id="aHome">Back to squabbles</button>`;
  $('aHome').onclick = toHome; $('padBox').style.display = 'none';
 } else if (mode === 'waiting') {
  a.className = 'acts';
  a.innerHTML = `<div class="wait">${JD.svg(judgeOf(d))}${esc(JD.list[judgeOf(d)].short)} is dozing on the bench. Waiting for ${esc(nm(d.reviewer))} to ${ap ? 'respond to the appeal' : 'sign'}. This updates on its own.</div><button class="btn ghost" id="aHome">Back to squabbles</button>`;
  $('aHome').onclick = toHome;
 } else if (mode === 'author') {
  a.className = 'acts';
  a.innerHTML = `<button class="btn red" id="aSend">${pending.kind === 'ffa' ? 'Sign, file and play' : pending.kind === 'new' ? 'Sign and file' : ap && pending.kind === 'appeal' ? 'Sign and file appeal' : 'Sign and send revision'}</button>`;
  $('aSend').onclick = sendAuthor;
 } else {
  const isWinner = ap && me.id === d.origWinner;
  a.className = 'acts three';
  a.innerHTML = `<button class="btn teal" id="aSign">${ap ? 'Accept' : 'Sign'}</button><button class="btn" id="aAmend">Amend</button><button class="btn ghost" id="aRej">${ap ? (isWinner ? 'Deny' : 'Withdraw') : 'Reject'}</button>`;
  $('aSign').onclick = acceptTerms;
  $('aAmend').onclick = () => {
   const row = get(cur);
   if (ap) { pending = {kind:'appealAmend', id: cur, penalty: row.data.appeal.penalty}; renderAppeal(); go('appeal'); }
   else { const x = row.data; pending = {kind:'amend', id: cur, terms:{q:x.q, cat:x.cat, stake:x.stake, custom:x.custom || '', game:x.game, type:x.type || 'taste'}, catPicked:true, typePicked:true}; renderDraft(); go('draft'); }
  };
  $('aRej').onclick = rejectTerms;
 }
 $('reportCase').hidden = true; if (mode !== 'author') showReportLink();
 requestAnimationFrame(() => pad.reset());
}
function viewCaseFile(id) { const r = get(id); if (!r) return; cur = id; curRiv = r.rivalry; curHouse = r.household || null; showArchive(true); }
function showArchive(fromList) {
 const row = get(cur); if (!row) return toHome(); const d = row.data;
 $('cTitle').textContent = 'Case file · closed';
 $('padBox').style.display = 'none'; $('acts').className = 'acts';
 $('acts').innerHTML = '';
 $('cBack').onclick = fromList === true ? toHome : () => openSquabble(cur);
 const closed = '<div class="cf-stamp shut">CLOSED</div>';
 const shut = html => html.replace(/<div class="cf-stamp[^"]*">[^<]*<\/div>/g, '').replace('<div class="cf-sheet">', '<div class="cf-sheet">' + closed);
 const appealed = !d.ffa && d.appeal && d.caseSig;
 $('paperBody').innerHTML = shut(docHTML(appealed ? {...d, mode: 'contract', sig: d.caseSig, counter: d.caseCounter || 0} : {...d, mode: d.ffa ? d.mode : 'contract'}));
 $('paper2').hidden = !appealed;
 if (appealed) $('paperBody2').innerHTML = shut(docHTML({...d, mode: 'appeal'}));
 const r = d.result, sc = score(d), l = d.ffa ? r.lp : d.players.find(p => p !== r.wp);
 $('archNote').hidden = false; showReportLink();
 $('archNote').innerHTML = `<b>Verdict: ${esc(nm(r.wp))} won${d.ffa ? '' : ` ${sc[r.wp]}–${sc[l]}`}</b>${esc(r.terms)}<br><small>${esc(r.ref)} · closed ${esc(whenStr(row.updated_at))}</small>`;
 go('contract');
}
$('viewCase').onclick = () => showArchive(false);
function hint() { const h = $('padHint'); h.textContent = 'Signature required!'; h.style.color = 'var(--red)'; $('pad').scrollIntoView({behavior:'smooth', block:'center'}); setTimeout(() => { h.textContent = 'Draw your signature with your finger'; h.style.color = ''; }, 1800); }

let sending = false;
async function sendAuthor() {
 if (!pad.has()) return hint();
 if (sending) return; sending = true;
 try {
  const sig = pad.data(), p = partner(), k = pending.kind;
  let row;
  if (k === 'ffa') {
   const d = previewData(); d.sig = {[me.id]: sig};
   row = await insertRow(d);
   if (!row) return;
   cur = row.id; pending = null; SFX.stamp(); SFX.paper();
   $('sentMsg').textContent = 'Group case filed'; $('sentSub').textContent = `Everyone in ${houses.find(h => h.id === d.house)?.name || 'the court'} can sign and play.`;
   go('sent'); await wait(1600); return openSquabble(cur);
  }
  if (k === 'new') {
   const d = previewData(); d.sig = {[me.id]: sig}; d.editor = me.id; d.reviewer = p; d.phase = 'contract'; d.appealed = false;
   row = await insertRow(d);
  } else if (k === 'amend' || k === 'redraft') {
   const t = pending.terms;
   row = await mutate(pending.id, d => { Object.assign(d, t); d.mode = 'contract'; d.counter = (d.counter || 0) + 1; d.editor = me.id; d.reviewer = other(me.id); d.sig = {[me.id]: sig}; d.phase = 'contract'; });
  } else if (k === 'appeal') {
   const pen = pending.penalty;
   row = await mutate(pending.id, d => { if (d.appealed || d.phase !== 'verdict' || d.result.wp === me.id) return false;
    d.caseSig = d.caseSig || d.sig; d.caseCounter = d.counter || 0;
    d.mode = 'appeal'; d.appeal = {by: me.id, penalty: pen}; d.counter = 0; d.editor = me.id; d.reviewer = d.result.wp; d.sig = {[me.id]: sig}; d.phase = 'contract'; });
   if (row) await useAppeal();
  } else if (k === 'appealAmend') {
   const pen = pending.penalty;
   row = await mutate(pending.id, d => { if (d.reviewer !== me.id) return false; d.appeal.penalty = pen; d.counter = (d.counter || 0) + 1; d.editor = me.id; d.reviewer = other(me.id); d.sig = {[me.id]: sig}; });
  }
  if (!row) return;
  cur = row.id; pending = null;
  const ap = row.data.mode === 'appeal';
  $('sentMsg').textContent = ap ? (k === 'appeal' ? 'Appeal filed' : 'Revision sent') : (k === 'new' ? 'Case filed' : 'Revision sent');
  $('sentSub').textContent = `On its way to ${nm(row.data.reviewer)}…`;
  SFX.stamp(); SFX.paper(); go('sent'); await wait(1800); openSquabble(cur);
 } finally { sending = false; }
}
async function acceptTerms() {
 if (!pad.has()) return hint();
 const sig = pad.data();
 const row = await mutate(cur, d => { if (d.reviewer !== me.id || d.phase !== 'contract') return false;
  d.sig[me.id] = sig; d.phase = 'match'; d.reviewer = null; d.rounds = [{picks:{}}]; d.matchNo = (d.matchNo || 0) + 1; });
 if (!row) return openSquabble(cur);
 const d = row.data, ap = d.mode === 'appeal';
 $('paperBody').innerHTML = docHTML(d); $('paper').classList.add('sealed'); SFX.stamp();
 await wait(700);
 $('bindH').textContent = ap ? 'Appeal accepted!' : 'Contract is binding!';
 $('bindP').textContent = ap ? `Double or nothing. If ${nm(d.appeal.by)} loses, the penalty gets added on top.` : 'Both parties signed. No take-backs.';
 $('toMatch').textContent = ap ? 'Back to the arena' : 'Let the squashing begin';
 go('binding');
}
$('toMatch').onclick = () => openSquabble(cur);
async function rejectTerms() {
 const d0 = get(cur).data;
 if (d0.mode !== 'appeal') {
  const row = await mutate(cur, d => { if (d.reviewer !== me.id) return false; d.phase = 'rejected'; d.rejectedBy = me.id; d.reviewer = null; });
  if (row) openSquabble(cur); return;
 }
 const isWinner = me.id === d0.origWinner;
 const row = await mutate(cur, d => { if (d.reviewer !== me.id) return false;
  d.mode = 'contract'; d.appealed = true; d.phase = 'verdict'; d.reviewer = null;
  d.result.ref += isWinner ? ' · Appeal denied' : ' · Appeal withdrawn';
  if (isWinner) { d.result.judge = caseJudge(d); d.result.quote = 'Appeal denied. This court has better things to do.'; } });
 if (!row) return;
 if (isWinner) { $('denMsg').textContent = `You denied it. The verdict stands.`; go('denied'); }
 else openSquabble(cur);
}
$('denBack').onclick = () => openSquabble(cur);
$('rejNew').onclick = () => {
 const x = get(cur).data;
 pending = {kind:'redraft', id: cur, terms:{q:x.q, cat:x.cat, stake:x.stake, custom:x.custom || '', game:x.game, type:x.type || 'taste'}, catPicked:true, typePicked:true};
 renderDraft(); go('draft');
};

/* ---------- signature pad ---------- */
const pad = (() => {
 const c = $('pad'); let ctx, ink = false, down = false, last;
 function reset() { ink = false; const r = c.getBoundingClientRect(); if (!r.width) return; const d = devicePixelRatio || 1;
  c.width = r.width*d; c.height = r.height*d; ctx = c.getContext('2d'); ctx.scale(d, d);
  ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1d2a6b'; ink = false; }
 const pt = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
 c.addEventListener('pointerdown', e => { if (!ctx) reset(); down = true; last = pt(e); c.setPointerCapture(e.pointerId); });
 c.addEventListener('pointermove', e => { if (!down) return; const p = pt(e); ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke(); last = p; ink = true; });
 ['pointerup','pointercancel'].forEach(t => c.addEventListener(t, () => down = false));
 $('clearPad').onclick = reset;
 // small JPEG keeps database rows light
 function data() { const t = document.createElement('canvas'); t.width = 360; t.height = Math.round(360 * c.height / c.width);
  const x = t.getContext('2d'); x.fillStyle = '#fdf5e1'; x.fillRect(0, 0, t.width, t.height); x.drawImage(c, 0, 0, t.width, t.height); return t.toDataURL('image/jpeg', .6); }
 return {reset, has: () => ink, data};
})();
addEventListener('resize', () => { if (screen === 'contract' && !pad.has()) pad.reset(); });

/* ---------- appeal ---------- */
function renderAppeal() {
 const d = get(pending.id).data, am = pending.kind === 'appealAmend';
 const by = am ? d.appeal.by : me.id, ow = am ? d.origWinner : d.result.wp;
 $('apTitle').textContent = am ? 'Amend the appeal' : 'File an appeal';
 $('apTag').style.display = am ? 'inline-block' : 'none';
 $('apSummary').textContent = `${nm(ow)} won “${d.q}”. ${vt(d, ow, by)}`;
 $('penalty').value = pending.penalty || '';
 $('penChips').innerHTML = PEN.map(p => `<button class="chip" data-p="${esc(p)}">${esc(p)}</button>`).join('');
 $('apGo').textContent = am ? 'Review the new terms' : 'Write up the appeal';
 $('apLeft').textContent = am ? 'You can change the extra stake before accepting.' : `Filing uses 1 of your ${appealsLeft(me.id)} appeals left this month.`;
}
$('penChips').onclick = e => { const b = e.target.closest('.chip'); if (!b) return; $('penalty').value = b.dataset.p; };
$('apBack').onclick = () => openSquabble(pending?.id || cur);
$('apGo').onclick = () => {
 const p = $('penalty').value.trim();
 if (!p) { $('penalty').focus(); $('penalty').placeholder = 'Add a stake to appeal'; return; }
 pending.penalty = p; renderContract(previewData(), 'author'); go('contract');
};
$('appealBtn').onclick = () => {
 if (appealsLeft(me.id) <= 0) return toast('You are out of appeals this month.');
 pending = {kind:'appeal', id: cur, penalty:''}; renderAppeal(); go('appeal');
};

/* ---------- verdict ---------- */
function renderVerdict(d) {
 if (d.ffa) return renderGroupVerdict(d);
 const r = d.result;
 const jk = JD.list[r.judge] ? r.judge : 'right';
 $('vJudge').innerHTML = JD.svg(jk); $('vQuote').textContent = `${JD.list[jk].short}: “${r.quote || JD.list[jk].verdict(nm(r.wp))}”`;
 $('vWin').textContent = nm(r.wp); $('vTerms').textContent = r.terms; $('vRef').textContent = r.ref;
 const st = $('stamp'); st.textContent = r.stamp; st.style.animation = 'none'; void st.offsetWidth; st.style.animation = '';
 const vj = $('vJudge').querySelector('.jimg'); if (vj) vj.classList.add('knock');
 setPinBtn(d);
 $('labAgain').hidden = !d.lab; $('vHome').textContent = d.lab ? 'Back to game lab' : 'Back to squabbles';
 if (d.lab) {
  $('vTerms').textContent = r.wp === me.id ? 'You beat Bailiff Bob. Nothing on the line, just bragging rights in your head.' : 'Bailiff Bob takes this one. Good thing it didn\'t count.';
  $('vRef').textContent = `Game lab · ${gameName(d.game)} · doesn't count`; $('vBrag').innerHTML = '';
  ['appealBtn','bragBtn','pinBtn','viewCase','finalNote'].forEach(i => $(i).style.display = 'none');
  $('labAgain').onclick = () => startLab(d.game);
  $('verdictBox').classList.add('court'); $('verdictBox').querySelectorAll('.conf').forEach(x => x.remove());
  if (!LS.get('ss_v_' + cur, false)) { LS.set('ss_v_' + cur, true); SFX.knock(.35); SFX.knock(.6); SFX.stamp(.4); if (r.wp === me.id) SFX.win(); }
  return;
 }
 $('viewCase').style.display = '';
 const bg = bragFor(d, curRiv); $('vBrag').innerHTML = bg.html;
 const bb = $('bragBtn'); bb.style.display = r.wp === me.id ? '' : 'none';
 bb.onclick = async () => { try { await navigator.clipboard.writeText(bg.text); toast('Brag copied. Paste it anywhere!'); } catch { toast('Could not copy on this phone.'); } };
 const lp = other(r.wp), ab = $('appealBtn'), fn = $('finalNote');
 const canAppeal = !d.appealed && lp === me.id;
 ab.style.display = canAppeal ? '' : 'none';
 ab.disabled = appealsLeft(me.id) <= 0;
 ab.textContent = appealsLeft(me.id) > 0 ? `File an appeal (${appealsLeft(me.id)} of ${APPEALS_PER_MONTH} left)` : 'Out of appeals this month';
 fn.style.display = canAppeal ? 'none' : 'block';
 fn.textContent = d.appealed ? 'This verdict is final. One appeal per verdict.' : `${nm(lp)} can still appeal (${appealsLeft(lp)} left this month).`;
 $('verdictBox').classList.add('court');
 const box = $('verdictBox'); box.querySelectorAll('.conf').forEach(x => x.remove());
 const seenKey = 'ss_v_' + cur + '_' + r.stamp + '_' + (d.matchNo || 0);
 if (!LS.get(seenKey, false)) { SFX.knock(.35); SFX.knock(.6); SFX.stamp(.4); if (r.wp === me.id) SFX.win(); }
 if (!LS.get(seenKey, false) && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
  LS.set(seenKey, true);
  const cols = ['#e6a83a','#d23b2e','#f6dc9a','#fff','#2f7f78'];
  for (let i = 0; i < 60; i++) { const c = document.createElement('i'); c.className = 'conf'; c.style.left = Math.random()*100 + '%'; c.style.background = cols[i%5]; c.style.animationDuration = (1.8 + Math.random()*2) + 's'; c.style.animationDelay = Math.random()*.6 + 's'; box.appendChild(c); }
 }
}
function finish(d) {
 const sc = score(d), [a, b] = d.players, wp = sc[a] >= 2 ? a : b, lp = wp === a ? b : a;
 const tally = `${sc[wp]}–${sc[lp]}`;
 if (d.mode !== 'appeal') {
  d.origWinner = wp; d.appealed = false;
  const jk = caseJudge(d);
  d.result = {wp, judge: jk, quote: JD.list[jk].verdict(nm(wp)), stamp:'VERDICT', terms: vt(d, wp, lp), ref:`Re: “${d.q}” · Case #${d.no} · Final ${tally}`};
 } else {
  const by = d.appeal.by, ow = d.origWinner;
  const sg = JD.list.supreme;
  if (wp === by) d.result = {wp: by, judge:'supreme', quote: sg.verdict(nm(by), true), stamp:'OVERTURNED', terms: vt(d, by, ow), ref:`Appeal granted ${tally} · Case #${d.no}`};
  else d.result = {wp: ow, judge:'supreme', quote: sg.verdict(nm(ow), false), stamp:'UPHELD', terms:`${vt(d, ow, by)} Per the appeal, ${nm(by)} also has to: ${d.appeal.penalty}.`, ref:`Appeal failed ${tally} · Case #${d.no}`};
  d.appealed = true; d.mode = 'contract';
 }
 d.phase = 'verdict'; autoPin(d);
}
// every real verdict gets pinned until the stake is honored (not the game lab or practice bots)
function autoPin(d) {
 if (d.lab || (d.players || []).some(p => BOTS.includes(p))) return;
 d.pin = {by: 'auto', at: new Date().toISOString(), status: 'open'};
}

/* ---------- match ---------- */
const pips = n => [0, 1].map(i => `<i class="pip${i < n ? ' on' : ''}"></i>`).join('');
function resetHands(g = 'rps') {
 ['hYou','hThem'].forEach(i => { $(i).className = 'hand ' + (i === 'hYou' ? 'you' : 'them') + (g === 'rps' || g === 'mem' || g === 'qd' || g === 'card' ? ' art' : '') + (g === 'qd' ? ' point' : '') + (g === 'card' ? ' cardh' : '') + (g === 'coin' ? ' art coinh' : ''); if (g === 'coin') $(i).innerHTML = coinEl(1); else if (g === 'rps') $(i).innerHTML = art('fist'); else if (g === 'card') $(i).innerHTML = cardEl(null); else if (g === 'qd') $(i).innerHTML = art('point'); else if (g === 'mem') $(i).innerHTML = '<img class="pileimg" src="img/stack-1.webp" alt="">'; else $(i).textContent = GAME_ICON[g] || '✊'; });
 const gv = $('gavelFx'); gv.className = 'gavelFx'; $('impact').className = 'impact'; $('call').innerHTML = '';
 document.querySelectorAll('#arena .htag').forEach(t => t.remove());
}
// a playing card: face down (v null) or face up with its value
// a playing card: face down (v null) or a real card face: rank and suit in the corners, a big emblem in the middle
const SUIT_IMG = {'♥': 'heart', '♦': 'diamond', '♠': 'spade', '♣': 'club'};
const COURT_ART = {J: 'img/av/pepper.webp', Q: 'img/av/strawberry.webp', K: 'img/av/banana.webp', A: 'img/ev-scales.webp'};
const cardEl = v => {
 if (v == null) return '<div class="pcard"><img src="img/card-back.webp" alt="card"></div>';
 const c = CARD(v), rank = c.slice(0, -1), suit = c.slice(-1), court = v >= 11;
 const si = `<img class="sui" src="img/suit-${SUIT_IMG[suit]}.webp" alt="">`;
 const mid = court
  ? `<b class="cpip art${rank === 'A' ? ' ace' : ''}"><img src="${COURT_ART[rank]}" alt=""></b>`
  : `<b class="cpip">${si}</b>`;
 return `<div class="pcard up${v % 2 ? ' red' : ''}${court ? ' court' : ''}"><img src="img/card-face.webp" alt="${esc(c)}">`
  + `<span class="ci tl">${rank}${si}</span><span class="ci br">${rank}${si}</span>` + mid + '</div>';
};
function showDrawn(v) { const f = $('cardFace'); f.className = 'cardFace shown'; f.innerHTML = cardEl(v); }
// a little name tag under a hand during reveals
function handTag(h, text, cls = '') { h.parentElement.insertAdjacentHTML('beforeend', `<span class="htag ${cls}">${esc(text)}</span>`); }
const say = t => $('call').innerHTML = `<span>${t}</span>`;
const YOUR_TURN = {rps: 'Your pick', qd: 'Tap anywhere!', bar: 'Your throw', mem: 'Your turn', card: 'Your draw', tap: 'Your turn', egg: 'Your pick'};
// big "Waiting on …" in the courtroom, and a thinking bubble on their avatar
function waitingOn(ps, sub) {
 const names = ps.length === 1 ? nm(ps[0]) : ps.length === 2 ? `${nm(ps[0])} & ${nm(ps[1])}` : `${ps.length} people`;
 $('call').innerHTML = `<span class="cue small waitCue">Waiting on ${esc(names)}…<small>${esc(sub)}</small></span>`;
 $('avThem').classList.add('thinking');
}
function vsAvatars(others) {
 $('avYou').innerHTML = avI(me.id);
 $('avThem').className = 'vav' + (others.length > 1 ? ' stack' : '');
 $('avThem').innerHTML = others.slice(0, 3).map(p => avI(p)).join('');
}
// how-to-play card at the start of a match (once per match)
function showHow(g, key, rule) {
 if (LS.get(key, false)) return;
 $('howArt').innerHTML = gIcon(g); $('howName').textContent = gameName(g); $('howText').textContent = HOW[g] || ''; $('howRule').textContent = rule;
 $('howPop').hidden = false; $('howPop').dataset.key = key; $('scene').classList.add('howing');
}
$('howGo').onclick = () => { LS.set($('howPop').dataset.key, true); $('howPop').hidden = true; $('scene').classList.remove('howing'); SFX.tick(); };
// the hint line at the bottom of the courtroom follows the hidden game buttons
const HINT = {'Aim': 'Tap anywhere to aim', 'THROW!': 'Tap anywhere to throw!', 'Start': 'Tap anywhere to start', 'Draw a card': 'Tap anywhere to draw', 'Call it': 'Heads or tails? Make your call', 'Swipe up to flip': 'Swipe up on the coin to flip it!'};
function syncHint() {
 const g = activeGame(), el = $('hint'); let t = '';
 if (g === 'bar') t = $('barBtn').textContent; else if (g === 'mem') t = $('memBtn').textContent; else if (g === 'card') t = $('cardLbl').textContent; else if (g === 'coin') t = $('coinLbl').textContent;
 t = HINT[t] || t.replace(/^Watch… \((\d+)\)$/, 'Watch closely…').replace(/^Your turn \((\d+)\)$/, 'Your turn: tap the evidence ($1)');
 el.textContent = t; el.classList.toggle('go', /^Tap anywhere|Your turn|Swipe up/.test(t));
}
['barBtn', 'memBtn', 'cardLbl', 'coinLbl', 'qdPanel', 'barPanel', 'memPanel', 'cardPanel', 'coinPanel'].forEach(id => new MutationObserver(syncHint).observe($(id), {childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled']}));
/* Objection!: the judge's cue, and the comic burst */
function judgeCue() { $('call').innerHTML = '<span class="cue go">ANY<br>OBJECTIONS?</span>'; const j = document.querySelector('#scene .jimg, #scene .judge'); if (j) { j.classList.remove('bang'); void j.offsetWidth; j.classList.add('bang'); } }
function objPop(text, side, stamp) {
 const sc = $('scene'); sc.querySelectorAll('.objFx').forEach(x => x.remove());
 const el = document.createElement('div'); el.className = 'objFx ' + side + (stamp ? ' stamp' : '');
 el.innerHTML = stamp ? `<b><span>${text}</span></b>` : `<img src="img/burst.webp" alt=""><b>${text}</b>`;
 sc.appendChild(el); setTimeout(() => el.remove(), stamp ? 1900 : 1500);
}
const lockPicks = v => { document.querySelectorAll('.pick').forEach(b => b.disabled = v); if (v) $('barBtn').disabled = true; $('scene').classList.toggle('trayOff', v); };
function setScore(d, upto) {
 const part = {...d, rounds: completed(d).slice(0, upto)}, sc = score(part);
 $('pYou').innerHTML = pips(sc[me.id]); $('pThem').innerHTML = pips(sc[other(me.id)]);
}
async function renderMatch() {
 const row = get(cur); if (!row) return toHome();
 if (animating) { needRender = true; return; }
 if (row.data.ffa) return renderGroupMatch(row);
 const d = row.data, o = other(me.id);
 $('arena').hidden = false; $('lineup').hidden = true; $('gavelFx').style.left = ''; $('gavelFx').style.bottom = ''; showBoard(false);
 $('scene').className = 'scene court'; $('howPop').hidden = true;
 $('nYou').textContent = 'You'; $('nThem').textContent = nm(o);
 vsAvatars([o]);
 $('mJudge').innerHTML = JD.svg(judgeOf(d)); setBench(judgeOf(d), d);
 $('topic').textContent = d.mode === 'appeal' || d.appeal?.by && d.phase === 'verdict' ? `Appeal: ${d.q}` : d.q;
 const done = completed(d), key = 'ss_seen_' + row.id + '_' + (d.matchNo || 1);
 let seen = Math.min(LS.get(key, 0), done.length);
 setScore(d, seen);
 if (seen < done.length) {
  animating = true; lockPicks(true);
  for (; seen < done.length; seen++) { await playRound(done[seen], d); LS.set(key, seen + 1); setScore(d, seen + 1); await wait(1200); }
  if (get(cur)?.data.phase === 'verdict') await judgeBang();
  animating = false;
  if (needRender) { needRender = false; return openSquabble(cur); }
 }
 if (d.phase === 'verdict') return openSquabble(cur);
 if (d.phase !== 'match') return openSquabble(cur);
 const g = d.game || 'rps';
 resetHands(g);
 showPanel(g); $('arena').hidden = g === 'bar' || g === 'card' || g === 'coin'; $('lineup').hidden = true; showBoard(g === 'bar'); clearDarts(); requestAnimationFrame(fitStage);
 $('scene').classList.toggle('hasTray', g === 'rps' || g === 'mem' || g === 'coin');
 stopMinigames();
 const r = d.rounds[d.rounds.length - 1];
 $('roundLbl').textContent = (d.mode === 'appeal' ? 'Appeal · ' : '') + `Round ${done.length + 1} of 3`;
 if (has(r, me.id)) {
  const v = r.picks[me.id];
  if (g === 'rps') $('hYou').innerHTML = art(v);
  if (g === 'bar') placeDart(v, 'red', '');
  $('pickMsg').textContent = g === 'rps' ? 'Your pick is in ✓' : 'Your turn is in ✓';
  waitingOn([o], g === 'rps' ? `You picked ${v}. Hang tight!` : g === 'coin' ? `You called ${COINF[coinCall(v)]}, it landed ${COINF[coinFace(v)]}. Hang tight!` : `You got ${fmtMove(g, v)}. Hang tight!`);
  lockPicks(true); setPanel(g, 'done', fmtMove(g, v)); if (g === 'card') showDrawn(v);
  if (g === 'coin') showCoin(v);
 } else {
  $('pickMsg').textContent = YOUR_TURN[g] || 'Your turn';
  lockPicks(false); setPanel(g, 'idle');
  if (!done.length) showHow(g, 'ss_how_' + row.id + '_' + (d.matchNo || 1), d.mode === 'appeal' ? 'Double or nothing. Best of 3.' : 'Best of 3.');
 }
}
async function playRound(r, d) {
 const g = d.game || 'rps';
 if (g === 'bar') return playDartRound(r, d);
 if (g === 'mem') return playStackRound(r, d);
 if (g !== 'rps') return playScoreRound(r, d, g);
 const o = other(me.id), mine = r.picks[me.id], theirs = r.picks[o];
 resetHands();
 const hy = $('hYou'), ht = $('hThem');
 void hy.offsetWidth; hy.classList.add('shake'); ht.classList.add('shake');
 for (const w of ['Rock…','Paper…','Scissors…']) { say(w); SFX.tick(); await wait(500); }
 hy.classList.remove('shake'); ht.classList.remove('shake');
 hy.innerHTML = art(mine); ht.innerHTML = art(theirs); say('SQUASH!'); SFX.whoosh();
 await wait(600); $('call').innerHTML = '';
 if (mine === theirs) { say('Tie!'); SFX.boing(); $('pickMsg').textContent = `Both picked ${mine}. Tie!`; await wait(900); return; }
 const iWin = BEATS[mine] === theirs;
 const [wH, lH, side] = iWin ? [hy, ht, 'right'] : [ht, hy, 'left'];
 await gavelSwing(side, lH);
 wH.classList.add('win');
 $('pickMsg').textContent = iWin ? `${THROW_NAME[mine]} beats ${THROW_NAME[theirs].toLowerCase()}. Point to you!` : `${THROW_NAME[theirs]} beats ${THROW_NAME[mine].toLowerCase()}. Point to ${nm(o)}.`;
 await wait(700);
}
async function playScoreRound(r, d, g) {
 const o = other(me.id), mine = r.picks[me.id], theirs = r.picks[o];
 resetHands(g); $('cardPanel').hidden = true; $('coinPanel').hidden = true; $('coinCall').hidden = true; $('arena').hidden = false; $('hint').textContent = '';
 const hy = $('hYou'), ht = $('hThem');
 if (g === 'qd') { for (let i = 0; i < 20 && $('scene').querySelector('.objFx'); i++) await wait(100); $('call').innerHTML = ''; }   // let your own objection finish
 say(g === 'qd' ? 'Order!' : g === 'card' ? 'Cards on the table…' : g === 'coin' ? 'Show your coins…' : 'And the shots are…'); SFX.tick(); await wait(700); SFX.tick();
 if (g === 'card') { $('call').innerHTML = '';
  hy.innerHTML = cardEl(mine); hy.classList.add('flip'); SFX.paper(); handTag(hy, 'You'); await wait(650);
  ht.innerHTML = cardEl(theirs); ht.classList.add('flip'); SFX.paper(); handTag(ht, nm(o)); await wait(1000); }
 if (g === 'coin') { $('call').innerHTML = '';
  for (const [h, v, who] of [[hy, mine, 'You'], [ht, theirs, nm(o)]]) { h.innerHTML = coinEl(coinFace(v)); h.classList.add('flip'); SFX.knock(); handTag(h, `${who} called ${COINF[coinCall(v)]} ${coinHit(v) ? '✓' : '✗'}`, coinHit(v) ? 'gold' : ''); await wait(750); }
  await wait(500); }
 if (g === 'qd') { const w0 = roundWinner(d, r);
  if (w0) { const side = w0 === me.id ? 'you' : 'them', lv = w0 === me.id ? theirs : mine; $('call').innerHTML = '';
   if (lv >= FOUL) { objPop('OVERRULED!', side === 'you' ? 'them' : 'you', true); SFX.boing(); await wait(1500); }   // whoever jumped the gun gets stamped at the reveal
   (side === 'you' ? hy : ht).classList.add('jab'); objPop('OBJECTION!', side); SFX.knock(); await wait(1100); }
  else if (mine >= FOUL && theirs >= FOUL) { $('call').innerHTML = ''; objPop('OVERRULED!', 'mid', true); SFX.boing(); await wait(1100); } }
 if (g === 'qd') { $('call').innerHTML = ''; handTag(hy, `You ${fmtMove(g, mine)}`, 'gold'); SFX.tick(); await wait(450); handTag(ht, `${nm(o)} ${fmtMove(g, theirs)}`, 'gold'); SFX.tick(); await wait(1000); }
 else if (g !== 'card' && g !== 'coin') { $('call').innerHTML = `<span class="duel">${fmtMove(g, mine)}<small>vs</small>${fmtMove(g, theirs)}</span>`; SFX.whoosh(); await wait(1100); $('call').innerHTML = ''; }
 const w = roundWinner(d, r);
 if (!w) { say(g === 'coin' ? 'Flip again!' : 'Tie!'); SFX.boing(); $('pickMsg').textContent = g === 'coin' ? (coinHit(mine) ? 'You both called it. Flip again!' : 'You both missed. Flip again!') : `Dead even at ${fmtMove(g, mine)}. Tie!`; await wait(900); return; }
 const iWin = w === me.id;
 const [wH, lH, side] = iWin ? [hy, ht, 'right'] : [ht, hy, 'left'];
 await gavelSwing(side, lH);
 wH.classList.add('win');
 const verb = {qd:'faster', bar:'closer', tap:'quicker on the taps', mem:'sharper', egg:'luckier', card:'luckier'}[g] || 'better';
 $('pickMsg').textContent = iWin ? `${fmtMove(g, mine)} beats ${fmtMove(g, theirs)}. You were ${verb}! Point to you.` : `${fmtMove(g, theirs)} beats ${fmtMove(g, mine)}. ${nm(o)} was ${verb}.`;
 await wait(700);
}
/* the gavel appears in the middle, winds up, and swings down onto the loser's hand */
async function gavelSwing(side, loserHand) {
 const g = $('gavelFx'), im = $('impact'), sc = $('scene');
 g.className = 'gavelFx'; void g.offsetWidth; g.classList.add(side);
 SFX.whoosh();
 loserHand.classList.add('poofed');
 await wait(650);
 SFX.bonk(); SFX.squish(.04);
 const hr = loserHand.getBoundingClientRect(), sr = sc.getBoundingClientRect();
 // the losing hand vanishes in a puff of smoke
 puffAt(hr.left + hr.width / 2 - sr.left, hr.top + hr.height * .45 - sr.top);
 setTimeout(() => g.classList.add('gone'), 110);   // the gavel disappears into the smoke
 sc.classList.remove('shake'); void sc.offsetWidth; sc.classList.add('shake');
 await wait(420);
}
/* at the end of the match the judge bangs his gavel */
async function judgeBang() {
 const j = document.querySelector('.stageJudge'); if (!j) return;
 say('SQUASHED!'); j.classList.remove('bang'); void j.offsetWidth; j.classList.add('bang');
 SFX.knock(.18); SFX.knock(.52); SFX.bonk(.55);
 await wait(1100); $('call').innerHTML = '';
}
async function submitMove(v) {
 const row = await mutate(cur, d => {
  if (d.phase !== 'match') return false;
  const r = d.rounds[d.rounds.length - 1]; if (has(r, me.id)) return false;
  r.picks[me.id] = v;
  if (d.ffa) { r.order.push(me.id); resolveFFA(d); } else resolveRound(d);
 });
 if (!row) { lockPicks(false); setPanel(get(cur)?.data.game || 'rps', 'idle'); return; }
 renderMatch();
}
document.querySelector('.pickRow').onclick = e => {
 const b = e.target.closest('.pick'); if (!b || b.disabled || animating) return;
 const p = b.dataset.p; lockPicks(true);
 $('hYou').innerHTML = art(p); $('pickMsg').textContent = `Locking in ${p}…`;
 submitMove(p);
};

/* ----- Quick Draw ----- */
let qd = {state: 'idle', timer: null, t0: 0}, bar = {state: 'idle', raf: 0, pos: 0, t0: 0, period: 1400};
let tap = {state: 'idle', n: 0, timer: null, end: 0}, mem = {state: 'idle', seq: [], i: 0, best: 0, timers: []}, egg = {state: 'idle'}, card = {state: 'idle'}, coin = {state: 'idle', call: 0, y0: null};
function gameBusy() { return qd.state === 'wait' || qd.state === 'go' || bar.state === 'moving' || ['count','go'].includes(tap.state) || ['show','input'].includes(mem.state) || egg.state === 'reveal' || card.state === 'reveal' || coin.state === 'called' || coin.state === 'flipping'; }
function stopMinigames() { clearTimeout(qd.timer); qdScene(''); cancelAnimationFrame(bar.raf); clearInterval(tap.timer); mem.timers.forEach(clearTimeout); mem.timers = [];
 if (coin.state === 'called' || coin.state === 'flipping') { $('coin3d').getAnimations().forEach(a => a.cancel()); coin.state = 'idle'; coin.y0 = null; } }
function setPanel(g, state, text) {
 if (g === 'qd') { qd.state = state; const b = $('qdBtn'); b.className = 'qdBtn' + (state === 'done' ? ' done' : ''); b.disabled = state === 'done' || animating;
  b.textContent = state === 'done' ? `Your time: ${text}` : 'Tap to begin';
  qdScene(state === 'idle' && !animating ? 'idle' : '');
  if (state === 'idle' && !animating) $('call').innerHTML = '<span class="cue small">Tap anywhere<br>to begin</span>'; }
 if (g === 'bar') { bar.state = state; const b = $('barBtn'); b.disabled = state === 'done' || animating; b.textContent = state === 'done' ? `Your shot: ${text}` : 'Aim';
  if (state === 'idle') { $('barAim').hidden = true; } }
 if (g === 'tap') { tap.state = state; const b = $('tapBtn'); b.className = 'qdBtn tapBtn' + (state === 'done' ? ' done' : ''); b.disabled = state === 'done' || animating; b.textContent = state === 'done' ? `You: ${text}` : 'Start'; }
 if (g === 'mem') { mem.state = state; const b = $('memBtn'); b.disabled = state === 'done' || animating; b.textContent = state === 'done' ? `You: ${text}` : 'Start'; $('pads').classList.add('off'); }
 if (g === 'egg') { egg.state = state; const box = $('eggs');
  box.innerHTML = Array.from({length: 6}, (_, i) => `<button data-i="${i}"${state === 'done' || animating ? ' disabled' : ''}>🥚</button>`).join('');
  if (state === 'done') { const b = box.children[0]; b.classList.add('pick'); b.innerHTML = `🥚<b>${esc(text)}</b>`; } }
 if (g === 'card') { card.state = state; const f = $('cardFace'); f.className = 'cardFace'; f.textContent = ''; $('cardBtn').disabled = state === 'done' || animating; $('cardLbl').textContent = state === 'done' ? `You drew ${text}` : 'Draw a card';
  if (state === 'done') { f.className = 'cardFace up'; f.textContent = text; } }
 if (g === 'coin') { coin.state = state; coin.y0 = null; const c = $('coin3d'); c.getAnimations().forEach(a => a.cancel()); c.style.transform = ''; c.className = 'coin3d';
  $('coinTag').hidden = true; $('coinCall').hidden = state !== 'idle';
  $('scene').classList.toggle('hasTray', state === 'idle');
  $('coinLbl').textContent = state === 'done' ? `You: ${text}` : 'Call it'; }
}
function showCoin(v) { const c = $('coin3d'); c.style.transform = coinFace(v) === 2 ? 'rotateX(180deg)' : ''; const t = $('coinTag'); t.hidden = false; t.className = 'htag' + (coinHit(v) ? ' gold' : ''); t.textContent = `You called ${COINF[coinCall(v)]} ${coinHit(v) ? '✓' : '✗'}`; }
/* ----- Coin Flip: call it, then swipe up on the coin ----- */
$('coinCall').onclick = e => {
 const b = e.target.closest('.cpick'); if (!b || b.disabled || animating || coin.state !== 'idle') return;
 coin.call = +b.dataset.c; coin.state = 'called'; $('coinCall').hidden = true; $('scene').classList.remove('hasTray'); SFX.tick();
 const t = $('coinTag'); t.hidden = false; t.className = 'htag'; t.textContent = `You called ${COINF[coin.call]}`;
 $('coin3d').classList.add('ready'); $('coinLbl').textContent = 'Swipe up to flip';
};
function flipCoin(power) {
 if (coin.state !== 'called') return; coin.state = 'flipping';
 const c = $('coin3d'), face = Math.random() < .5 ? 1 : 2, turns = 4 + Math.round(power * 3) + Math.floor(Math.random() * 2);
 const end = turns * 360 + (face === 2 ? 180 : 0), rise = Math.round($('scene').clientHeight * (.34 + power * .1));
 c.className = 'coin3d'; $('coinTag').hidden = true; $('coinLbl').textContent = 'Flipping…'; SFX.whoosh();
 const a = c.animate([
  {transform: 'translateY(0) rotateX(0deg) scale(1)', easing: 'cubic-bezier(.15,.7,.35,1)'},
  {transform: `translateY(-${rise}px) rotateX(${end / 2}deg) scale(1.3)`, offset: .5, easing: 'cubic-bezier(.6,0,.85,.35)'},
  {transform: `translateY(0) rotateX(${end}deg) scale(1)`}], {duration: 1500, fill: 'forwards'});
 a.onfinish = () => {
  a.cancel(); c.style.transform = face === 2 ? 'rotateX(180deg)' : ''; c.classList.add('land'); SFX.knock();
  const v = (coin.call === face ? 100 : 0) + coin.call * 10 + face;
  showCoin(v); $('coinLbl').textContent = `${COINF[face]}!`;
  say(coin.call === face ? `${COINF[face]}!` : `${COINF[face]}…`);
  setTimeout(() => { $('call').innerHTML = ''; coin.state = 'done'; submitMove(v); }, 1100);
 };
}
addEventListener('pointerup', e => {
 if (coin.y0 == null) return; const dy = e.clientY - coin.y0, dt = Math.max(1, performance.now() - coin.t0); coin.y0 = null;
 if (dy < -35) flipCoin(Math.min(1, (-dy / dt) / 2.2));
 else { const c = $('coin3d'); c.classList.remove('nudge'); void c.offsetWidth; c.classList.add('nudge'); }   // a tap or a sideways drag: nudge, and the hint says swipe up
});
addEventListener('pointercancel', () => { coin.y0 = null; });

/* ----- Tap Frenzy ----- */
$('tapBtn').addEventListener('pointerdown', e => {
 e.preventDefault(); const b = $('tapBtn'); if (b.disabled || animating) return;
 if (tap.state === 'idle') {
  tap.state = 'count'; let c = 3; b.textContent = c; SFX.tick();
  tap.timer = setInterval(() => { c--; if (c > 0) { b.textContent = c; SFX.tick(); return; }
   clearInterval(tap.timer); tap.state = 'go'; tap.n = 0; tap.end = performance.now() + 10000; b.className = 'qdBtn tapBtn go'; b.textContent = 'TAP! 0'; SFX.knock();
   tap.timer = setInterval(() => { const left = Math.max(0, tap.end - performance.now());
    if (left <= 0) { clearInterval(tap.timer); tap.state = 'done'; b.className = 'qdBtn tapBtn done'; b.disabled = true; b.textContent = `Time! ${tap.n} taps`; SFX.bonk(); submitMove(tap.n); }
    else b.textContent = `TAP! ${tap.n}  ·  ${Math.ceil(left / 1000)}s`; }, 100);
  }, 700);
 } else if (tap.state === 'go') { tap.n++; b.textContent = `TAP! ${tap.n}  ·  ${Math.ceil(Math.max(0, tap.end - performance.now()) / 1000)}s`; }
});

/* ----- Recall ----- */
const MEM_NOTES = [330, 392, 494, 587];
function memFlash(i, ms = 380) { const pd = $('pads').children[i]; pd.classList.add('lit'); SFX.note(MEM_NOTES[i]); mem.timers.push(setTimeout(() => pd.classList.remove('lit'), ms)); }
function memPlay() {
 mem.state = 'show'; $('pads').classList.add('off'); mem.seq.push(Math.floor(Math.random() * 4)); mem.i = 0;
 $('memBtn').textContent = `Watch… (${mem.seq.length})`;
 const gap = Math.max(380, 620 - mem.seq.length * 25);
 mem.seq.forEach((p, k) => mem.timers.push(setTimeout(() => memFlash(p, gap * .65), 500 + k * gap)));
 mem.timers.push(setTimeout(() => { mem.state = 'input'; $('pads').classList.remove('off'); $('memBtn').textContent = `Your turn (${mem.seq.length})`; }, 500 + mem.seq.length * gap));
}
$('memBtn').onclick = () => { if ($('memBtn').disabled || animating || mem.state !== 'idle') return; mem.seq = []; mem.best = 0; $('memBtn').disabled = true; memPlay(); };
$('pads').addEventListener('pointerdown', e => {
 const b = e.target.closest('button'); if (!b || mem.state !== 'input') return; e.preventDefault();
 const i = +b.dataset.i; memFlash(i, 200);
 if (i !== mem.seq[mem.i]) { mem.state = 'done'; $('pads').classList.add('off'); SFX.boing(); $('memBtn').textContent = `Missed! You got ${mem.best} piece${mem.best === 1 ? '' : 's'}`; submitMove(mem.best); return; }
 mem.i++;
 if (mem.i === mem.seq.length) { mem.best = mem.seq.length; $('pads').classList.add('off'); SFX.tick(); mem.timers.push(setTimeout(memPlay, 600)); }
});

/* ----- Rotten Egg ----- */
$('eggs').addEventListener('pointerdown', e => {
 const b = e.target.closest('button'); if (!b || b.disabled || animating || egg.state !== 'idle') return; e.preventDefault();
 egg.state = 'reveal';
 const v = Math.random() < 1 / 6 ? 0 : 1 + Math.floor(Math.random() * 10);
 [...$('eggs').children].forEach(x => x.disabled = true);
 b.classList.add('pick'); SFX.squish();
 setTimeout(() => { b.innerHTML = `🥚<b>${v === 0 ? '🤢 0' : v}</b>`; if (v === 0) b.classList.add('rot'); v === 0 ? SFX.boing() : SFX.win(); egg.state = 'done'; submitMove(v); }, 500);
});

/* ----- High Card ----- */
$('cardBtn').addEventListener('pointerdown', e => {
 e.preventDefault(); if ($('cardBtn').disabled || animating || card.state !== 'idle') return;
 card.state = 'reveal'; $('cardBtn').disabled = true; SFX.paper();
 const v = 2 + Math.floor(Math.random() * 13);
 setTimeout(() => { showDrawn(v); $('cardLbl').textContent = `You drew ${CARD(v)}`; SFX.knock(); card.state = 'done'; submitMove(v); }, 450);
});
function qdScene(st) { const sc = $('scene'); sc.classList.remove('qdIdle', 'qdWait', 'qdGo'); if (st) sc.classList.add('qd' + st[0].toUpperCase() + st.slice(1)); }
// during Objection!, a tap anywhere on the courtroom counts (not just the button)
/* tapping anywhere in the courtroom presses the current game's button */
const activeGame = () => Object.keys(PANEL).find(k => !$(PANEL[k]).hidden);
$('scene').addEventListener('pointerdown', e => {
 if (animating || !$('howPop').hidden || cur == null || !document.querySelector('[data-s=match].on')) return;
 if (e.target.closest('button, a, .tray')) return;   // the game's own buttons handle themselves
 const g = activeGame();
 if (g === 'qd') { if ($('qdBtn').disabled || qd.state === 'done') return; e.preventDefault(); qdTap(); }
 else if (g === 'bar') { if ($('barBtn').disabled) return; e.preventDefault(); $('barBtn').dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, cancelable: true})); }
 else if (g === 'mem') { if ($('memBtn').disabled || mem.state !== 'idle') return; e.preventDefault(); $('memBtn').onclick(); }
 else if (g === 'card') { if ($('cardBtn').disabled) return; e.preventDefault(); $('cardBtn').dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, cancelable: true})); }
 else if (g === 'coin') { if (coin.state !== 'called') return; e.preventDefault(); coin.y0 = e.clientY; coin.t0 = performance.now(); }
});
$('qdBtn').addEventListener('pointerdown', e => { e.preventDefault(); qdTap(); });
function qdTap() {
 const b = $('qdBtn'); if (b.disabled || animating) return;
 if (qd.state === 'idle') {
  qd.state = 'wait'; qd.since = performance.now(); b.className = 'qdBtn wait'; b.textContent = 'Wait for the judge…'; SFX.tick(); qdScene('wait');
  $('call').innerHTML = '<span class="cue small">Wait for it…<small>Don’t object yet!</small></span>';
  qd.timer = setTimeout(() => { qd.state = 'go'; qd.t0 = performance.now(); b.className = 'qdBtn go'; b.textContent = 'OBJECTION!'; SFX.knock(); qdScene('go'); judgeCue(); }, 1500 + Math.random() * 2500);
 } else if (qd.state === 'wait') {
  if (performance.now() - (qd.since || 0) < 500) return;   // a double-tap on "begin" shouldn't count as jumping the gun
  clearTimeout(qd.timer); qd.state = 'done'; b.className = 'qdBtn done'; b.textContent = 'Too early!'; b.disabled = true; SFX.boing(); qdScene(''); $('call').innerHTML = '';
  document.querySelectorAll('#arena .htag').forEach(t => t.remove()); handTag($('hYou'), 'Too early!', 'red'); submitMove(FOUL);
 } else if (qd.state === 'go') {
  const ms = Math.max(1, Math.round(performance.now() - qd.t0)); qd.state = 'done'; b.className = 'qdBtn done'; b.textContent = `Objected in ${fmtMove('qd', ms)}`; b.disabled = true; SFX.bonk(); qdScene(''); $('call').innerHTML = ''; objPop('OBJECTION!', 'you'); $('hYou').classList.add('jab'); submitMove(ms);
 }
}

/* keep the judge in view when a game's controls make the courtroom view shorter */
function fitStage() {
 const sc = $('scene'), st = sc && sc.querySelector('.stage'), j = st && st.querySelector('.stageJudge'); if (!st || !j) return;
 if (!j.complete) { j.onload = fitStage; return; }
 st.style.bottom = '0px';
 const need = st.offsetHeight * .43 + j.offsetHeight + 74, delta = Math.max(0, need - sc.clientHeight);
 st.style.bottom = (-delta) + 'px';
}
addEventListener('resize', () => { if (screen === 'match') fitStage(); });

/* ----- Bullseye ----- */
function showBoard(on) { $('boardFx').hidden = !on; if (!on) clearDarts(); }
function clearDarts() { $('boardFx').querySelectorAll('.dartFx,.dtag').forEach(x => x.remove()); }
function placeDart(v, color, seed, opts = {}) {
 const b = $('boardFx'), p = dartPos(v, seed), W = b.clientWidth;
 const dw = W * .26, el = document.createElement('img');
 el.className = 'dartFx' + (opts.fly ? ' fly ' + (opts.from || 'l') : ''); el.src = `img/dart-${color}.webp`; el.alt = '';
 el.style.width = dw + 'px'; el.style.left = (p.fx * W - DART.tipx * dw) + 'px'; el.style.top = (p.fy * W - DART.tipy * dw) + 'px';
 b.appendChild(el);
 if (opts.tag) { const t = document.createElement('span'); t.className = 'dtag ' + color; t.textContent = opts.tag;
  t.style.left = (p.fx * W + dw * .55) + 'px'; t.style.top = (p.fy * W - dw * .95) + 'px'; b.appendChild(t); el._tag = t; }
 return el;
}
$('barBtn').addEventListener('pointerdown', e => {
 e.preventDefault(); const b = $('barBtn'); if (b.disabled || animating) return;
 const board = $('boardFx'), aim = $('barAim');
 if (bar.state === 'idle') {
  const n = (get(cur)?.data.rounds.length || 1) - 1;
  bar.period = Math.max(900, 2100 * Math.pow(.85, n)); bar.state = 'moving'; bar.t0 = performance.now(); b.textContent = 'THROW!'; SFX.tick();
  aim.hidden = false;
  const step = now => { const t = (now - bar.t0) / bar.period, A = BULL.r * .95;
   const rad = A * Math.abs(Math.sin(t * Math.PI * 1.3)), th = t * 2 * Math.PI * .62 + .7;   // rosette: always on the board, passes through the bullseye
   bar.x = Math.cos(th) * rad; bar.y = Math.sin(th) * rad;
   aim.style.left = ((BULL.x + bar.x) * 100) + '%'; aim.style.top = ((BULL.y + bar.y) * 100) + '%';
   if (bar.state === 'moving') bar.raf = requestAnimationFrame(step); };
  bar.raf = requestAnimationFrame(step);
 } else if (bar.state === 'moving') {
  cancelAnimationFrame(bar.raf); bar.state = 'done'; aim.hidden = true;
  const dist = Math.hypot(bar.x, bar.y) / BULL.r * 50, v = dartVal(dist, Math.atan2(bar.y, bar.x));
  placeDart(v, 'red', '', {fly: true}); SFX.whoosh(); setTimeout(() => SFX.knock(.0), 260);
  b.textContent = `Your shot: ${fmtMove('bar', v)}`; b.disabled = true; setTimeout(() => submitMove(v), 700);
 }
});
/* reveal: both darts fly in, the farther one gets gaveled into a puff */
async function playDartRound(r, d) {
 const o = other(me.id), mine = r.picks[me.id], theirs = r.picks[o], ri = d.rounds.indexOf(r);
 $('arena').hidden = true; showBoard(true); clearDarts();
 say('And the darts are…'); SFX.tick(); await wait(700); $('call').innerHTML = '';
 const dm = placeDart(mine, 'red', me.id + ri, {fly: true, from: 'l', tag: `You ${fmtMove('bar', mine).replace(' off', '')}`}); SFX.whoosh(); await wait(260); SFX.knock(0); await wait(650);
 const dt = placeDart(theirs, 'blue', o + ri, {fly: true, from: 'r', tag: `${nm(o)} ${fmtMove('bar', theirs).replace(' off', '')}`}); SFX.whoosh(); await wait(260); SFX.knock(0); await wait(800);
 const w = roundWinner(d, r);
 if (!w) { say('Tie!'); SFX.boing(); $('pickMsg').textContent = `Dead even at ${fmtMove('bar', mine)}. Tie!`; await wait(900); return; }
 const iWin = w === me.id, loser = iWin ? dt : dm;
 await gavelAt(loser);
 $('pickMsg').textContent = iWin ? `${fmtMove('bar', mine)} beats ${fmtMove('bar', theirs)}. You were closer! Point to you.` : `${fmtMove('bar', theirs)} beats ${fmtMove('bar', mine)}. ${nm(o)} was closer.`;
 await wait(700);
}
/* Recall reveal: each side's case files stack up one by one; the shorter stack gets gaveled */
async function playStackRound(r, d) {
 const o = other(me.id), mine = r.picks[me.id], theirs = r.picks[o];
 resetHands('mem');
 const hy = $('hYou'), ht = $('hThem');
 for (const h of [hy, ht]) { h.className = 'hand stackh' + (h === ht ? ' them' : ''); h.innerHTML = `<img class="pileimg" src="img/stack-1.webp" alt="" style="visibility:hidden"><b class="stkn">${h === hy ? 'You' : esc(nm(other(me.id)))} 0</b>`; }
 say('Show us the evidence…'); SFX.tick(); await wait(700); $('call').innerHTML = '';
 const top = Math.max(mine, theirs), shown = n => Math.min(n, 12);
 await Promise.race([Promise.all(Array.from({length: Math.min(top, 12)}, (_, i) => FX_IMG[`img/stack-${i + 1}.webp`]?.decode?.().catch(() => {}))), wait(1500)]);   // piles ready before they stack
 for (let k = 1; k <= top; k++) {
  for (const [h, n] of [[hy, mine], [ht, theirs]]) if (k <= n) {
   const im = h.querySelector('.pileimg'); im.src = `img/stack-${Math.min(k, 12)}.webp`; im.style.visibility = 'visible';
   im.classList.remove('grow'); void im.offsetWidth; im.classList.add('grow');
   h.querySelector('.stkn').textContent = `${h === hy ? 'You' : nm(other(me.id))} ${k}`;
  }
  SFX.note(300 + Math.min(k, 14) * 28); await wait(k < 6 ? 190 : 120);
 }
 await wait(500);
 const w = roundWinner(d, r);
 if (!w) { say('Tie!'); SFX.boing(); $('pickMsg').textContent = `Both recalled ${fmtMove('mem', mine)}. Tie!`; await wait(900); return; }
 const iWin = w === me.id, [wH, lH, side] = iWin ? [hy, ht, 'right'] : [ht, hy, 'left'];
 await gavelSwing(side, lH);
 wH.classList.add('win');
 $('pickMsg').textContent = iWin ? `${fmtMove('mem', mine)} beats ${fmtMove('mem', theirs)}. Sharp memory! Point to you.` : `${fmtMove('mem', theirs)} beats ${fmtMove('mem', mine)}. ${nm(o)} remembered more.`;
 await wait(700);
}
/* effect images are loaded and decoded up front, so the poof never shows up late */
const FX_IMG = {};
['img/puff.webp', 'img/gavel.webp', 'img/burst.webp', 'img/card-back.webp', 'img/card-face.webp', 'img/coin-heads.webp', 'img/coin-tails.webp', 'img/stamp.webp', 'img/suit-heart.webp', 'img/suit-diamond.webp', 'img/suit-spade.webp', 'img/suit-club.webp', 'img/ev-scales.webp', 'img/dart-red.webp', 'img/dart-blue.webp',
 ...Array.from({length: 12}, (_, i) => `img/stack-${i + 1}.webp`), 'img/hand-fist.webp', 'img/hand-paper.webp', 'img/hand-scissors.webp', 'img/hand-point.webp'].forEach(src => {
 const im = new Image(); im.src = src; im.decode?.().catch(() => {}); FX_IMG[src] = im; });
function puffAt(x, y) {
 const sc = $('scene'); sc.querySelectorAll('.puff').forEach(p => p.remove());
 const pf = document.createElement('img'); pf.className = 'puff'; pf.alt = '';
 pf.style.left = x + 'px'; pf.style.top = y + 'px';
 const go = () => { sc.appendChild(pf); setTimeout(() => pf.remove(), 1200); };
 pf.src = 'img/puff.webp';
 if (pf.complete && pf.naturalWidth) go(); else { pf.onload = go; setTimeout(() => { if (!pf.isConnected) go(); }, 400); }
}
async function gavelAt(el) {
 const sc = $('scene'), gv = $('gavelFx'), sr = sc.getBoundingClientRect(), er = el.getBoundingClientRect();
 const x = er.left + er.width / 2 - sr.left, y = er.top + er.height / 2 - sr.top;
 const reach = 103, side = x + reach < sr.width - 8 ? 'left' : 'right';
 gv.style.left = (side === 'left' ? x + reach : x - reach) + 'px'; gv.style.bottom = (sr.height - y - 4) + 'px';
 gv.className = 'gavelFx'; void gv.offsetWidth; gv.classList.add(side); SFX.whoosh();
 await wait(650); SFX.bonk(); SFX.squish(.04);
 el.classList.add('gone'); if (el._tag) el._tag.classList.add('gone'); puffAt(x, y);
 setTimeout(() => gv.classList.add('gone'), 110);   // the gavel disappears into the smoke
 sc.classList.remove('shake'); void sc.offsetWidth; sc.classList.add('shake');
 await wait(900); gv.style.left = ''; gv.style.bottom = '';
}

/* ================= households & group cases ================= */
const AV_COLORS = ['#2f7f78','#c0582f','#6b57a6','#b8891f','#a8466e','#3d6ea6','#4f8a3f','#7a5536'];
const avColor = (h, pid) => AV_COLORS[Math.max(0, h.members.indexOf(pid)) % AV_COLORS.length];
// list icons: a person's initial in their color (avatars will slot in here later)
const pColor = pid => { if (pid === BOT) return '#4f6382'; let x = 0; for (const c of String(pid)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return AV_COLORS[x % AV_COLORS.length]; };
const AVATARS = [['tomato','Tomato Juror'],['eggplant','Eggplant Law Student'],['banana','Banana Judge'],['pepper','Pepper Lawyer'],['carrot','Carrot Reporter'],['broccoli','Broccoli Detective'],['strawberry','Strawberry Foreperson'],['avocado','Avocado Clerk'],['pineapple','Pineapple Sheriff'],['lemon','Lemon Prosecutor'],['onion','Onion Witness'],['potato','Potato Defendant']];
const avs = {};   // person id -> avatar key
const BOT_AV = {[BOT]: 'bob', [BOT2]: 'avocado', [BOT3]: 'tomato'};
const avOf = pid => { if (BOT_AV[pid]) return BOT_AV[pid]; const k = pid === me?.id ? me.avatar : avs[pid]; return AVATARS.some(a => a[0] === k) ? k : null; };
const avFace = pid => { const k = avOf(pid); return k ? `<img src="img/av/${k}.webp" alt="">` : esc((nm(pid) || '?')[0].toUpperCase()); };
const avI = (pid, col) => `<i class="av${avOf(pid) ? ' pic' : ''}" style="background:${col || pColor(pid)}">${avFace(pid)}</i>`;
const lic = pid => `<span class="lic">${avI(pid)}</span>`;
const licHouse = h => { const ms = h.members.filter(m => m !== me.id).slice(0, 3); const more = h.members.length - 1 - ms.length;
 return `<span class="lic stack n${ms.length}">${ms.map(m => avI(m, avColor(h, m))).join('')}${more > 0 ? `<i class="more">+${more}</i>` : ''}</span>`; };
const houseRows = hid => rows.filter(r => r.household === hid);
const houseLink = code => location.origin + location.pathname + '?house=' + code;

function houseStats(h) {
 const st = {}; for (const m of h.members) st[m] = {played: 0, wins: 0, lasts: 0, oneVone: 0};
 for (const x of houseRows(h.id)) { const d = x.data; if (!d.ffa || d.phase !== 'verdict') continue;
  for (const p of d.players) if (st[p]) st[p].played++;
  if (st[d.result.wp]) st[d.result.wp].wins++; if (st[d.result.lp]) st[d.result.lp].lasts++; }
 return st;
}
function houseTitles(h, st) {
 const t = {}, m = h.members.filter(p => st[p].played > 0); if (!m.length) return t;
 const add = (p, x) => (t[p] = t[p] || []).push(x);
 const top = Math.max(...m.map(p => st[p].wins)); if (top > 0) m.filter(p => st[p].wins === top).forEach(p => add(p, 'Chief Justice'));
 const dish = Math.max(...m.map(p => st[p].lasts)); if (dish > 0) m.filter(p => st[p].lasts === dish).forEach(p => add(p, 'On Dish Duty'));
 m.filter(p => st[p].played >= 3 && st[p].lasts === 0).forEach(p => add(p, 'Chore Dodger'));
 return t;
}
function renderHouseList() {
 $('houseList').innerHTML = houses.map(h => {
  const st = houseStats(h), titles = houseTitles(h, st), champ = h.members.find(p => (titles[p] || []).includes('Chief Justice'));
  const hot = houseRows(h.id).filter(x => statusOf(x.data).hot).length;
  return `<button class="item${hot ? ' hot' : ''}" data-h="${esc(h.id)}">${licHouse(h)}<div><b>${esc(h.name)}${h.practice ? ' <small style="opacity:.7">(bots)</small>' : ''}</b><span>${h.members.length} member${h.members.length === 1 ? "" : "s"}${hot ? ` · ${hot} need${hot === 1 ? 's' : ''} you` : ''}${champ ? ` · 👑 ${esc(nm(champ))}` : ''}</span></div></button>`;
 }).join('');
}
$('houseList').onclick = e => { const b = e.target.closest('[data-h]'); if (b) openHouse(b.dataset.h); };
$('houseBtn').onclick = () => { $('newHouse').hidden = false; $('houseBtn').hidden = true; $('houseName').focus(); };
$('houseCreate').onclick = async () => {
 const name = $('houseName').value.trim(); $('houseErr').textContent = '';
 if (!name) { $('houseErr').textContent = 'Give your court a name.'; return; }
 const code = newCode();
 const {data: h, error} = await sb.from('households').insert({name, owner: me.id, invite_code: code}).select().single();
 if (error) { $('houseErr').textContent = /does not exist|schema cache|relation/i.test(error.message) ? 'Courts need one more database step. Ask Claude for the households SQL.' : error.message; return; }
 const {error: e2} = await sb.from('household_members').insert({household: h.id, member: me.id});
 if (e2) { $('houseErr').textContent = e2.message; return; }
 $('houseName').value = ''; $('newHouse').hidden = true; $('houseBtn').hidden = false;
 await fetchHouses(); toast(`${name} is open for business!`); openHouse(h.id);
};
$('renameBtn').onclick = () => { $('renameIn').value = house()?.name || ''; $('renameErr').textContent = ''; $('renameBox').hidden = false; $('renameBtn').hidden = true; $('renameIn').focus(); };
$('renameCancel').onclick = () => { $('renameBox').hidden = true; renderHouse(); };
$('renameSave').onclick = async () => {
 const h = house(), name = $('renameIn').value.trim(); if (!h) return;
 if (!name) { $('renameErr').textContent = 'Give your court a name.'; return; }
 if (name === h.name) return $('renameCancel').onclick();
 const {error} = await sb.from('households').update({name}).eq('id', h.id);
 if (error) { $('renameErr').textContent = error.message; return; }
 h.name = name; $('renameBox').hidden = true; toast(`Now in session: ${name}`); renderHouse(); renderHouseList();
};
function openHouse(id) { $('renameBox').hidden = true; curHouse = id; curRiv = null; cur = null; pending = null; renderHouse(); go('house'); }
$('houseBack').onclick = () => { curHouse = null; renderRivals(); go('rivals'); };
function renderHouse() {
 const h = house(); if (!h) { renderRivals(); return go('rivals'); }
 $('houseTitle').textContent = h.name;
 $('renameBtn').hidden = !!h.practice || h.owner !== me.id || !$('renameBox').hidden;
 const st = houseStats(h), titles = houseTitles(h, st);
 const order = [...h.members].sort((a, b) => st[b].wins - st[a].wins || st[a].lasts - st[b].lasts || nm(a).localeCompare(nm(b)));
 const any = order.some(p => st[p].played);
 $('houseBoard').innerHTML = `<div class="sec" style="margin-top:4px">Court standings</div><table class="lb"><thead><tr><th>#</th><th>Member</th><th>Wins</th><th>Last place</th><th>Played</th></tr></thead><tbody>`
  + order.map((p, i) => `<tr${p === me.id ? ' class="me"' : ''}><td class="rk">${any ? (i === 0 && st[p].wins ? '👑' : i + 1) : '–'}</td><td>${esc(nm(p))}${(titles[p] || []).map(t => `<span class="ttl">${esc(t)}</span>`).join('')}</td><td>${st[p].wins}</td><td>${st[p].lasts}</td><td>${st[p].played}</td></tr>`).join('')
  + `</tbody></table>` + (any ? '' : '<p class="note" style="margin-top:-6px">No group cases yet. Tap "Everybody plays" to start one.</p>');
 const list = houseRows(h.id), active = list.filter(x => x.data.phase === 'match'), done = list.filter(x => x.data.phase !== 'match');
 const hot = active.filter(x => statusOf(x.data).hot), docket = hot.concat(active.filter(x => !hot.includes(x)));
 $('houseLists').innerHTML = `<div class="sec">On the bench${hot.length ? ` <span class="dk">${hot.length} need${hot.length === 1 ? 's' : ''} you</span>` : ''}</div>`
  + (docket.length ? docket.map(x => groupCard(x)).join('') : '<p class="empty">Nothing on the bench.</p>')
  + (done.length ? `<div class="sec">Closed cases</div>` + done.slice(0, 5).map(x => groupCard(x)).join('') : '');
 $('memberList').innerHTML = h.members.map(p => `<div class="mem"><span class="av${avOf(p) ? ' pic' : ''}" style="background:${avColor(h, p)}">${avFace(p)}</span><b>${esc(nm(p))}${p === h.owner ? ' <small style="opacity:.6">(owner)</small>' : ''}</b>${p !== me.id ? `<button class="link" data-ch="${esc(p)}">Challenge 1-on-1</button>` : '<small style="opacity:.6">you</small>'}</div>`).join('');
 $('houseInvite').hidden = !!h.practice;
 if (!h.practice) $('houseLink').textContent = houseLink(h.invite_code);
 $('ffaBtn').disabled = h.members.length < 3 && !h.practice;
 $('ffaBtn').textContent = h.members.length < 3 && !h.practice ? 'Everybody plays (needs 3+ members)' : 'Everybody plays';
}
$('houseLists').onclick = e => { const v = e.target.closest('[data-view]'); if (v) return viewCaseFile(v.dataset.view); const b = e.target.closest('[data-id]'); if (b) openSquabble(b.dataset.id); };
$('houseCopy').onclick = async () => { const h = house(); try { await navigator.clipboard.writeText(`Join ${h.name} on Squabble Squasher and let's settle things: ${houseLink(h.invite_code)}`); toast('Court invite copied!'); } catch { toast('Copy failed. Long-press the link to copy it.'); } };
$('memberList').onclick = async e => {
 const b = e.target.closest('[data-ch]'); if (!b) return; const p = b.dataset.ch;
 if (BOTS.includes(p)) { if (p === BOT) return openRivalry(PRACTICE); return toast(`${nm(p)} only plays group cases. Try Bailiff Bob for 1-on-1.`); }
 const {data: rid, error} = await sb.rpc('challenge_member', {other: p});
 if (error) return toast(error.message);
 await fetchAll(); openRivalry(rid);
};
$('ffaBtn').onclick = () => {
 const h = house(); if (!h) return;
 pending = {kind:'ffa', house: h.id, terms:{q:'', cat:'court', stake:'loser_does', custom:'', game:(defGame() === 'rps' ? 'qd' : defGame()), type:'right'}, catPicked:true, typePicked:true};
 renderDraft(); go('draft');
};
function groupCard(x) {
 const d = x.data, s = statusOf(d), g = d.game;
 let kind, stamp;
 if (d.phase === 'verdict') { kind = d.result.wp === me.id ? 'won' : d.result.lp === me.id ? 'lost' : 'wait'; stamp = d.result.wp === me.id ? 'WON' : d.result.lp === me.id ? 'LAST' : 'SAFE'; }
 else if (d.phase === 'rejected') { kind = 'torn'; stamp = 'TORN UP'; }
 else if (s.hot) { kind = 'hot'; stamp = 'YOUR MOVE'; } else { kind = 'wait'; stamp = 'PENDING'; }
 return `<button class="case ${kind}" data-id="${x.id}"><span class="ctab">#${esc(d.no)}</span><span class="cicon">${gIcon(g)}</span>
  <span class="cbody"><b>${esc(d.q)}</b><span>${d.players.length} players · ${esc(s.t)}</span><small>${esc(gameName(g))} · ${whenStr(d.phase === 'verdict' ? x.updated_at : (x.created_at || x.updated_at))}</small>${d.phase === 'verdict' ? `<span class="cview" data-view="${x.id}">📄 View case file</span>` : ''}</span><span class="cstamp">${stamp}</span></button>`;
}
function nextHouseCaseNo(hid) {
 const yy = String(new Date().getFullYear()).slice(-2); let max = 0;
 for (const r of houseRows(hid)) { const m = /^(\d\d)-(\d+)$/.exec(String(r.data.no)); if (m && m[1] === yy) max = Math.max(max, +m[2]); }
 return `${yy}-${String(max + 1).padStart(3, '0')}`;
}
function ffaTerms(d, w, l) {
 const W = nm(w), L = nm(l);
 return {winner_picks:`${W} came out on top and makes the call.`, loser_picks:`${L} came in last and has to decide.`, loser_does:`${L} came in last and does it.`, custom:`${L} came in last and owes: ${d.custom}.`}[d.stake] || `${L} came in last.`;
}
function ffaOutcomeHTML(d) {
 const o = {winner_picks:['Winner','makes the call'], loser_picks:['Last place','has to decide'], loser_does:['Last place','does it'], custom:['Last place','owes: ' + d.custom]}[d.stake];
 return `<div class="cf-out"><div class="o2"><span>${o[0]}</span><b>${esc(o[1])}</b></div></div>`;
}
function ffaRanking(d) {
 const r = d.rounds[0];
 const dir = HIGH_WINS[d.game] ? -1 : 1;
 return [...d.players].sort((a, b) => dir * (r.picks[a] - r.picks[b]) || (r.order.indexOf(a) - r.order.indexOf(b)));
}
function resolveFFA(d) {
 const r = d.rounds[0]; if (!d.players.every(p => has(r, p))) return;
 const rk = ffaRanking(d), wp = rk[0], lp = rk[rk.length - 1];
 d.result = {wp, lp, ranking: rk, judge: caseJudge(d), stamp: 'VERDICT', quote: `Last place: ${nm(lp)}. Court is adjourned.`, terms: ffaTerms(d, wp, lp), ref: `Re: “${d.q}” · Case #${d.no} · ${d.players.length} players`};
 d.phase = 'verdict'; autoPin(d);
}
function ffaDocHTML(d) {
 const h = houses.find(x => x.id === d.house) || {members: d.players};
 const n = Object.keys(d.sig || {}).length, all = d.players.length;
 const stamp = n >= all ? '<div class="cf-stamp ok">APPROVED</div>' : n >= 1 ? '<div class="cf-stamp">FILED</div>' : '';
 const chips = d.players.map(p => `<span style="background:${avColor(h, p)}">${esc(nm(p))}</span>`).join('');
 const sigs = d.players.map(p => `<div><div class="cf-sig">${d.sig?.[p] ? `<img alt="${esc(nm(p))}'s signature" src="${d.sig[p]}">` : ''}</div><span>${esc(nm(p))}</span></div>`).join('');
 const how = {qd:'one shot each, fastest wins', bar:'one shot each, closest to center wins', tap:'one go each, most taps wins', mem:'one go each, longest pattern wins', egg:'one egg each, most points wins', card:'one card each, highest wins'}[d.game];
 return `<div class="cf-tab">GROUP CASE</div><div class="cf-sheet">${CLIP}${stamp}
  <div class="cf-no">CASE #${esc(d.no)}</div><div class="cf-court">${esc(h.name || 'Court')}</div><div class="ffa-list">${chips}</div>
  <dl class="cf-f"><dt>The dispute</dt><dd>${esc(d.q)}</dd><dt>The trial</dt><dd>${gameName(d.game)} · ${how}</dd></dl>
  ${ffaOutcomeHTML(d)}
  <div class="cf-foot"><div class="cf-fine">Everyone plays once, on their own time. Ties go to whoever played first. Group rulings are final. Just for fun, not legally binding.</div><div class="cf-sticky">${JD.svg(caseJudge(d))}<div><b>Presiding</b>${esc(JD.list[caseJudge(d)].name)}<i>"Order in the court!"</i></div></div></div>
  <div class="cf-sigs" style="grid-template-columns:repeat(2,minmax(0,1fr))">${sigs}</div></div>`;
}
function openGroupCase(r) {
 const d = r.data; pending = null;
 if (d.phase === 'match' && !d.sig[me.id]) { renderContract(d, 'ffaReview'); return go('contract'); }
 if (d.phase === 'match') { go('match'); return renderMatch(); }
 const fresh = Date.now() - new Date(r.updated_at || 0).getTime() < 30 * 60 * 1000;
 if (d.phase === 'verdict' && fresh && !LS.get('ss_seen_' + r.id + '_ffa', false)) { go('match'); return renderMatch(); }
 if (d.phase === 'verdict') { renderVerdict(d); return go('verdict'); }
 if (d.phase === 'rejected') { $('rejMsg').textContent = d.rejectedBy === me.id ? 'You tore it up' : `${nm(d.rejectedBy)} tore it up`; return go('rejected'); }
}
async function ffaSign() {
 if (!pad.has()) return hint();
 const sig = pad.data();
 const row = await mutate(cur, d => { if (d.phase !== 'match' || d.sig[me.id]) return false; d.sig[me.id] = sig; });
 if (!row) return openSquabble(cur);
 SFX.stamp(); $('paperBody').innerHTML = ffaDocHTML(row.data); await wait(600); openSquabble(cur);
}
async function ffaReject() {
 const row = await mutate(cur, d => { if (d.phase !== 'match') return false; d.phase = 'rejected'; d.rejectedBy = me.id; });
 if (row) openSquabble(cur);
}
async function renderGroupMatch(row) {
 const d = row.data, g = d.game, r = d.rounds[0];
 showBoard(false); setBench(caseJudge(d));
 $('scene').className = 'scene court'; $('howPop').hidden = true;
 $('nYou').textContent = 'You'; $('nThem').textContent = `${d.players.length - 1} other${d.players.length === 2 ? '' : 's'}`;
 $('pYou').innerHTML = ''; $('pThem').innerHTML = ''; vsAvatars(d.players.filter(p => p !== me.id));
 $('roundLbl').textContent = 'One shot each';
 $('topic').textContent = d.q;
 const key = 'ss_seen_' + row.id + '_ffa';
 if (d.phase === 'verdict' && !LS.get(key, false)) {
  animating = true; lockPicks(true);
  await playGroupReveal(d); LS.set(key, true);
  await judgeBang(); animating = false;
  return openSquabble(cur);
 }
 if (d.phase !== 'match') return openSquabble(cur);
 resetHands(g);
 showPanel(g); $('arena').hidden = true; $('lineup').hidden = false; drawLineup(d, false); showBoard(false); requestAnimationFrame(fitStage);
 $('scene').classList.toggle('hasTray', g === 'mem');
 if (g === 'bar' && !has(r, me.id)) { $('lineup').hidden = true; showBoard(true); }
 stopMinigames();
 if (has(r, me.id)) {
  const left = d.players.filter(p => !has(r, p));
  $('pickMsg').textContent = `You: ${fmtMove(g, r.picks[me.id])}. Scores stay secret till everyone plays.`;
  waitingOn(left, `You got ${fmtMove(g, r.picks[me.id])}. Hang tight!`);
  setPanel(g, 'done', fmtMove(g, r.picks[me.id]));
 } else {
  $('pickMsg').textContent = YOUR_TURN[g] || 'Your turn';
  setPanel(g, 'idle');
  showHow(g, 'ss_how_' + row.id + '_ffa', 'One shot each. Last place gets squashed.');
 }
}
function drawLineup(d, revealing) {
 const h = houses.find(x => x.id === d.house) || {members: d.players}, r = d.rounds[0];
 $('lineup').innerHTML = d.players.map(p => {
  const played = has(r, p);
  const sc = revealing ? `<span class="sc hidden">–</span>` : `<span class="sc ${played ? 'ok' : 'wait'}">${played ? '✔ played' : '…'}</span>`;
  return `<div class="tok" data-p="${esc(p)}">${sc}<span class="av${avOf(p) ? ' pic' : ''}" style="background:${avColor(h, p)}">${avFace(p)}</span><span class="nm">${p === me.id ? 'You' : esc(nm(p))}</span></div>`;
 }).join('');
}
async function playGroupReveal(d) {
 const g = d.game, rk = d.result.ranking, r = d.rounds[0];
 $('arena').hidden = true; $('lineup').hidden = false; drawLineup(d, true);
 const tok = p => $('lineup').querySelector(`.tok[data-p="${CSS.escape(p)}"]`);
 say('The results are in…'); SFX.tick(); await wait(1000); $('call').innerHTML = '';
 for (let i = rk.length - 1; i >= 0; i--) {
  const t = tok(rk[i]), sc = t.querySelector('.sc');
  sc.textContent = fmtMove(g, r.picks[rk[i]]); sc.className = 'sc pop';
  t.insertAdjacentHTML('beforeend', `<span class="pl">${i + 1}</span>`);
  i === 0 ? SFX.win() : SFX.tick(); await wait(i === rk.length - 1 ? 900 : 650);
 }
 // gavel flies to last place
 const lt = tok(d.result.lp), av = lt.querySelector('.av'), sc = $('scene'), gv = $('gavelFx'), im = $('impact');
 const sr = sc.getBoundingClientRect(), ar = av.getBoundingClientRect(), x = ar.left + ar.width / 2 - sr.left;
 const reach = 103, side = x + reach < sr.width - 8 ? 'left' : 'right';
 gv.style.left = (side === 'left' ? x + reach : x - reach) + 'px';
 gv.style.bottom = (sr.bottom - (ar.top + ar.height / 2) - 4) + 'px';
 gv.className = 'gavelFx'; void gv.offsetWidth; gv.classList.add(side); SFX.whoosh();
 lt.classList.add('flat');
 await wait(650);
 SFX.bonk(); SFX.squish(.04);
 puffAt(x, ar.top + ar.height / 2 - sr.top);
 setTimeout(() => gv.classList.add('gone'), 110);   // same poof as the 1v1 games
 sc.classList.remove('shake'); void sc.offsetWidth; sc.classList.add('shake');
 await wait(500);
 tok(d.result.wp).classList.add('win');
 $('pickMsg').textContent = `${nm(d.result.lp)} came in last. ${nm(d.result.wp)} wins!`;
 await wait(1200);
 gv.style.left = ''; gv.style.bottom = ''; im.style.bottom = '';
}
function renderGroupVerdict(d) {
 const r = d.result, rk = r.ranking, rd = d.rounds[0];
 { const gk = JD.list[r.judge] ? r.judge : 'right'; $('vJudge').innerHTML = JD.svg(gk); $('vQuote').textContent = `${JD.list[gk].short}: “${r.quote}”`; }
 $('vWin').textContent = nm(r.wp); $('vTerms').textContent = r.terms; $('vRef').textContent = r.ref;
 const st = $('stamp'); st.textContent = 'VERDICT'; st.style.animation = 'none'; void st.offsetWidth; st.style.animation = '';
 $('vBrag').innerHTML = `<ol class="rank">${rk.map((p, i) => `<li class="${i === 0 ? 'first' : i === rk.length - 1 ? 'last' : ''}"><span>${i + 1}. ${esc(nm(p))}${p === me.id ? ' (you)' : ''}</span><span>${fmtMove(d.game, rd.picks[p])}</span></li>`).join('')}</ol>`;
 $('appealBtn').style.display = 'none'; const fn = $('finalNote'); fn.style.display = 'block'; fn.textContent = 'Group rulings are final.'; setPinBtn(d);
 const bb = $('bragBtn'); bb.style.display = r.wp === me.id ? '' : 'none';
 const text = `⚖️ Case #${d.no}: I came in 1st out of ${rk.length} on "${d.q}" (${fmtMove(d.game, rd.picks[me.id])}). ${nm(r.lp)} came last! Squabble Squasher: ${location.origin + location.pathname}`;
 bb.onclick = async () => { try { await navigator.clipboard.writeText(text); toast('Brag copied. Paste it anywhere!'); } catch { toast('Could not copy on this phone.'); } };
 const seenKey = 'ss_v_' + cur + '_ffa';
 const box = $('verdictBox'); box.classList.add('court'); box.querySelectorAll('.conf').forEach(x => x.remove());
 if (!LS.get(seenKey, false)) { LS.set(seenKey, true); SFX.knock(.35); SFX.knock(.6); SFX.stamp(.4); if (r.wp === me.id) SFX.win(); }
}

/* ================= pinned stakes (IOUs) ================= */
const debtorOf = d => d.ffa ? d.result.lp : d.players.find(p => p !== d.result.wp);
function setPinBtn(d) {
 const b = $('pinBtn'), pin = d.pin;
 b.style.display = '';
 if (!pin) { b.disabled = false; b.textContent = '📌 Pin until honored'; }
 else if (pin.status === 'done') { b.disabled = true; b.textContent = '✅ Honored'; }
 else { b.disabled = false; b.textContent = '📌 Pinned · tap to unpin'; }
}
$('pinBtn').onclick = async () => {
 const row = get(cur); if (!row) return;
 const pinned = !!row.data.pin && row.data.pin.status !== 'done';
 const r = await mutate(cur, d => { if (d.phase !== 'verdict') return false; if (pinned) delete d.pin; else d.pin = {by: me.id, at: new Date().toISOString(), status: 'open'}; });
 if (!r) return;
 toast(pinned ? 'Unpinned. Settled it in person?' : 'Pinned to your main page until it is honored.'); SFX.knock();
 setPinBtn(r.data);
};
function renderPins() {
 const list = rows.filter(x => x.data.phase === 'verdict' && x.data.pin && x.data.pin.status !== 'done' && (x.data.players || []).includes(me.id));
 if (!list.length) { $('pins').innerHTML = ''; return; }
 $('pins').innerHTML = `<div class="sec">Pinned stakes</div>` + list.map(x => {
  const d = x.data, debtor = debtorOf(d), winner = d.result.wp, iOwe = debtor === me.id, owed = winner === me.id, claimed = d.pin.status === 'claimed';
  const head = iOwe ? `You owe ${esc(nm(winner))}` : owed ? `${esc(nm(debtor))} owes you` : `${esc(nm(debtor))} owes ${esc(nm(winner))}`;
  let acts = '';
  if (iOwe && !claimed) acts = `<button class="btn teal" data-pin="did" data-id="${x.id}">I did it</button>`;
  if (iOwe && claimed) acts = `<span style="font-weight:800">Waiting for ${esc(nm(winner))} to confirm…</span>`;
  if (owed && claimed) acts = `<button class="btn teal" data-pin="ok" data-id="${x.id}">Honored ✓</button><button class="btn ghost" data-pin="no" data-id="${x.id}">Not yet</button>`;
  if (owed && !claimed) acts = `<button class="btn teal" data-pin="ok" data-id="${x.id}">Mark honored ✓</button>`;
  return `<div class="pin${claimed ? ' claimed' : ''}"><b>${head}</b><p>${esc(d.result.terms)}</p><small>Case #${esc(d.no)} · “${esc(d.q)}” · pinned ${esc(whenStr(d.pin.at))}${claimed ? ' · says it’s done' : ''}</small><div class="pacts">${acts}<button class="link" data-pin="open" data-id="${x.id}" style="min-height:40px">Open case</button></div></div>`;
 }).join('');
}
$('pins').onclick = async e => {
 const b = e.target.closest('[data-pin]'); if (!b) return; const id = b.dataset.id, act = b.dataset.pin;
 if (act === 'open') return openSquabble(id);
 const r = await mutate(id, d => { if (!d.pin) return false;
  if (act === 'did') d.pin.status = BOTS.includes(d.result.wp) ? 'done' : 'claimed';   // bots take your word for it
  if (act === 'ok') { d.pin.status = 'done'; d.pin.doneAt = new Date().toISOString(); d.pin.doneBy = me.id; }
  if (act === 'no') d.pin.status = 'open'; });
 if (!r) return;
 if (act === 'ok') { SFX.stamp(); SFX.win(); toast('Stake honored. Case fully closed!'); }
 else if (act === 'did') { SFX.knock(); toast(`Sent to ${nm(r.data.result.wp)} to confirm.`); }
 else toast('Back on the board.');
 renderRivals();
};

/* ================= the fine print ================= */
let aboutReturn = 'rivals', aboutAfter = null;
function openAbout(from, firstRun) { aboutReturn = from; $('aboutOk').hidden = !firstRun; $('aboutBack').hidden = !!firstRun; go('about'); }
$('aboutBack').onclick = () => { if (aboutReturn === 'profile') return openProfile(); if (aboutReturn === 'auth') return go('auth'); renderRivals(); go('rivals'); };
$('aboutOk').onclick = () => { LS.set('ss_fine_' + me.id, true); const f = aboutAfter; aboutAfter = null; if (f) return f(); renderRivals(); go('rivals'); };
$('openAbout').onclick = () => openAbout('profile');
$('authAbout').onclick = () => openAbout('auth');

/* ================= profile & settings ================= */
function openProfile() { renderProfile(); go('profile'); }
$('profBtn').onclick = openProfile;
$('profBack').onclick = () => { renderRivals(); go('rivals'); };
function renderProfile() {
 $('profAv').innerHTML = avFace(me.id); $('profAv').classList.toggle('pic', !!avOf(me.id)); $('profName').value = me.name;
 renderAvPick();
 sb?.auth.getSession().then(({data}) => { $('profEmail').textContent = data?.session?.user?.email ? 'Signed in as ' + data.session.user.email : ''; });
 const mine = rows.filter(x => !x.data.lab && x.data.phase === 'verdict' && (x.data.players || []).includes(me.id));
 const w = mine.filter(x => x.data.result.wp === me.id).length;
 const pinsOwed = rows.filter(x => x.data.pin && x.data.pin.status !== 'done' && x.data.phase === 'verdict' && x.data.result.wp === me.id).length;
 $('profStats').innerHTML = `<label class="l">Your record</label><div class="pstats"><div><b>${mine.length}</b><span>${mine.length === 1 ? 'case' : 'cases'} closed</span></div><div><b>${w}</b><span>wins</span></div><div><b>${mine.length ? Math.round(w * 100 / mine.length) : 0}%</b><span>win rate</span></div></div>${pinsOwed ? `<p class="note">${pinsOwed} pinned stake${pinsOwed === 1 ? ' is' : 's are'} still owed to you.</p>` : ''}`;
 renderPushSetting();
 $('setSound').classList.toggle('on', SFX.isOn()); $('setSound').setAttribute('aria-checked', SFX.isOn());
 $('setExit').classList.toggle('on', LS.get('ss_askexit', true)); $('setExit').setAttribute('aria-checked', LS.get('ss_askexit', true));
 const dg = RETIRED.includes(LS.get('ss_defgame', 'rps')) ? 'rps' : LS.get('ss_defgame', 'rps');
 $('setGame').innerHTML = LIVE_GAMES.map(([k, n]) => `<option value="${k}"${k === dg ? ' selected' : ''}>${n}</option>`).join('');
}
/* ---------- avatar picker ---------- */
function renderAvPick() {
 const cur = avOf(me.id);
 $('avGrid').innerHTML = AVATARS.map(([k, n]) => `<button class="avOpt${k === cur ? ' on' : ''}" data-av="${k}" aria-label="${esc(n)}" aria-pressed="${k === cur}"><img src="img/av/${k}.webp" alt=""><span>${esc(n.split(' ').slice(1).join(' '))}</span></button>`).join('');
 $('avHint').textContent = cur ? AVATARS.find(a => a[0] === cur)[1] : 'Pick who you are in court.';
}
$('avGrid').onclick = async e => {
 const b = e.target.closest('[data-av]'); if (!b) return;
 const k = b.dataset.av; if (k === me.avatar) return;
 const prev = me.avatar; me.avatar = k; LS.set('ss_av_' + me.id, k); SFX.knock();
 renderProfile(); renderRivals();
 if (!sb) return;
 const {error} = await sb.from('profiles').update({avatar: k}).eq('id', me.id);
 if (error) {
  if (/avatar|column|schema/i.test(error.message)) toast('Saved on this phone. Others will see it once the avatar setup is in Supabase.');
  else if (isNet(error)) toast("Saved on this phone. It'll sync when you're back online.");
  else { me.avatar = prev; LS.set('ss_av_' + me.id, prev); renderProfile(); renderRivals(); toast('Could not save: ' + error.message); }
 }
};
/* ---------- push notifications ---------- */
const pushOK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function pushSub() { if (!pushOK()) return null; const reg = await navigator.serviceWorker.ready; return reg.pushManager.getSubscription(); }
async function pushOn() {
 if (!pushOK()) { toast(isIOS ? 'On iPhone, add the app to your home screen first, then turn this on.' : "This browser can't do notifications."); return false; }
 const perm = await Notification.requestPermission();
 if (perm !== 'granted') { toast(perm === 'denied' ? 'Notifications are blocked. Allow them in your phone settings for this app.' : 'No problem. You can turn them on in your profile.'); return false; }
 try {
  await pushSync();
  LS.set('ss_push_' + me.id, true); toast("Notifications on. We'll ping you when it's your move.");
  return true;
 } catch (e) {
  console.warn('push setup', e);
  toast(/save_push|function|schema/i.test(e.message || '') || e instanceof TypeError ? 'Notifications need the push setup in Supabase first.' : 'Could not turn on notifications: ' + (e.message || e));
  return false;
 }
}
async function pushOff(quiet) {
 try { const sub = await pushSub(); if (sub) { if (sb && me) await sb.rpc('drop_push', {endpoint: sub.endpoint}); await sub.unsubscribe(); } } catch {}
 if (me) LS.set('ss_push_' + me.id, false);
 if (!quiet) toast('Notifications off.');
}
async function renderPushSetting() {
 const t = $('setPush'), note = $('pushNote');
 if (!pushOK()) { t.disabled = true; t.classList.remove('on'); note.textContent = isIOS ? 'iPhone: add to home screen first' : 'Not supported in this browser'; return; }
 const on = Notification.permission === 'granted' && !!(await pushSub()) && LS.get('ss_push_' + me.id, false);
 t.disabled = false; t.classList.toggle('on', on); t.setAttribute('aria-checked', on);
 note.textContent = Notification.permission === 'denied' ? 'Blocked in phone settings' : on ? 'Your move, new terms, verdicts' : '';
}
$('setPush').onclick = async () => { $('setPush').disabled = true; if ($('setPush').classList.contains('on')) await pushOff(); else await pushOn(); renderPushSetting(); };
function renderPushNudge() {
 const show = pushOK() && Notification.permission === 'default' && !LS.get('ss_push_' + me.id, false) && !LS.get('ss_pushnudge_' + me.id, false) && rivals.some(r => r.player_b && !r.practice) ;
 $('pushNudge').hidden = !show;
}
$('pushYes').onclick = async () => { $('pushNudge').hidden = true; await pushOn(); };
$('pushNo').onclick = () => { LS.set('ss_pushnudge_' + me.id, true); $('pushNudge').hidden = true; toast('You can turn notifications on anytime in your profile.'); };
// subscribe with the server's current key (re-subscribe if the key changed) and save it for whoever is signed in
async function pushSync() {
 const r = await fetch(window.SQUABBLE_CONFIG.url + '/functions/v1/push'); const key = (await r.json()).publicKey;
 if (!key) throw new Error('no key');
 const reg = await navigator.serviceWorker.ready;
 let sub = await reg.pushManager.getSubscription();
 if (sub && LS.get('ss_vapid', '') !== key) { try { await sb.rpc('drop_push', {endpoint: sub.endpoint}); } catch {} await sub.unsubscribe(); sub = null; }
 if (!sub) sub = await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: b64u(key)});
 LS.set('ss_vapid', key);
 const j = sub.toJSON();
 const {error} = await sb.rpc('save_push', {endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth});
 if (error) throw error;
}
async function pushRefresh() { try { if (pushOK() && Notification.permission === 'granted' && LS.get('ss_push_' + me.id, false)) await pushSync(); } catch (e) { console.warn('push refresh', e); } }
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', async ev => {
 const m = ev.data || {}; if (!me) return;
 if (m.type === 'open' && m.case) { try { if (!get(m.case)) await fetchRow(m.case); } catch {} if (get(m.case)) openSquabble(m.case); }
 if (m.type === 'push' && m.case !== cur && m.title) { SFX.paper(); toast(m.title); }
});

$('setSound').onclick = () => { const on = SFX.toggle(); $('setSound').classList.toggle('on', on); $('setSound').setAttribute('aria-checked', on); };
$('setExit').onclick = () => { const on = !LS.get('ss_askexit', true); LS.set('ss_askexit', on); $('setExit').classList.toggle('on', on); $('setExit').setAttribute('aria-checked', on); };
$('setGame').onchange = () => { LS.set('ss_defgame', $('setGame').value); toast('Default game saved.'); };
$('profSave').onclick = async () => {
 const n = $('profName').value.trim(); if (!n) { toast('Your name can’t be blank.'); return; }
 const {error} = await sb.from('profiles').update({name: n}).eq('id', me.id);
 if (error) return toast('Could not save: ' + error.message);
 me.name = n; renderProfile(); toast('Name saved. Everyone you squabble with will see it next time they open the app.');
};
$('clearPractice').onclick = () => {
 const b = $('clearPractice');
 if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Tap again to clear all practice games'; setTimeout(() => { delete b.dataset.armed; b.textContent = 'Clear practice games'; }, 3000); return; }
 rows = rows.filter(r => r.rivalry !== PRACTICE && r.household !== PH); LS.del(prKey()); LS.del(prKey() + '_appeals');
 delete b.dataset.armed; b.textContent = 'Clear practice games'; toast('Practice games cleared.');
};

/* ---------- Android back button: go to the previous screen, confirm before closing ---------- */
const BACK = {house:'houseBack', draft:'draftBack', appeal:'apBack', contract:'cBack', home:'homeBack', match:'mBack', verdict:'vHome', rejected:'rejHome', denied:'denBack', binding:'toMatch'};
let exitOpen = false;
const arm = () => { try { history.pushState({trap: 1}, ''); } catch {} };
function showExit() { exitOpen = true; $('exitModal').hidden = false; }
function hideExit() { exitOpen = false; $('exitModal').hidden = true; }
addEventListener('popstate', () => {
 if (exitOpen) { hideExit(); history.back(); return; }          // second back while asking = close
 if (!$('reportModal').hidden) { $('reportModal').hidden = true; arm(); return; }
 if (!$('askModal').hidden) { $('askNo').click(); arm(); return; }
 if (screen === 'rivals' || screen === 'auth' || screen === 'config') { if (!LS.get('ss_askexit', true)) { history.back(); return; } showExit(); return; }
 if (screen === 'profile') { $('profBack').click(); arm(); return; }
 if (screen === 'about') { if (!$('aboutBack').hidden) $('aboutBack').click(); arm(); return; }
 const b = BACK[screen];
 if (b && $(b) && !$(b).disabled) $(b).click();
 arm();
});
$('exitStay').onclick = () => { hideExit(); arm(); };
$('exitGo').onclick = () => { hideExit(); history.back(); setTimeout(() => { try { window.close(); } catch {} }, 150);
 setTimeout(() => { if (document.visibilityState === 'visible') toast('Swipe back once more to close.'); }, 700); };
$('exitModal').onclick = e => { if (e.target === $('exitModal')) { hideExit(); arm(); } };
try { history.replaceState({root: 1}, ''); } catch {}
arm();

boot();
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
