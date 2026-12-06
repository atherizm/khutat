/* اختبار سريع للحسابات: node test/smoke.test.js */
global.DATA = require('../assets/data.js');
const E = require('../assets/engine.js');
let fails = 0;
function ok(cond, name) { if (!cond) { fails++; console.log('FAIL', name); } else console.log('ok  ', name); }

const p = { name: 't', sex: 'male', age: 21, height: 170, weight: 150, goal: 'lose', activity: 'light', daysPerWeek: 3, tracks: ['strength', 'endurance', 'martial'], diet: 'balanced', conditions: [] };
const t = E.targets(p);
ok(t.bmi > 50, 'bmi');
ok(t.kcal < t.tdee && t.kcal >= 1600, 'safe deficit');
ok(t.protein > 0 && t.water <= 4.5, 'protein and water');
ok(E.safety(Object.assign({}, p, { age: 15 })).blocked, 'blocks under 16');
ok(E.safety(Object.assign({}, p, { conditions: ['pregnant'] })).blocked, 'blocks pregnancy');
ok(E.safety(Object.assign({}, p, { weight: 50 })).blocked, 'blocks underweight');
ok(E.targets(Object.assign({}, p, { conditions: ['pregnant'] })).kcal === null, 'no numbers when blocked');

const w = E.schedule(p);
ok(w.length === 7, 'week has 7 days');
ok(w.filter(d => d.type === 'rest').length >= 1, 'at least one rest day');
ok(w.filter(d => d.type === 'session').length === 3, '3 sessions');

const prof = { progress: {} };
const s0 = E.sessionFor(prof, 'strength').exercises[0].reps;
E.applyFeedback(prof, 'strength', 'easy');
E.applyFeedback(prof, 'strength', 'easy');
ok(E.sessionFor(prof, 'strength').exercises[0].reps === s0 + 1, 'progression adds a rep');
for (let i = 0; i < 12; i++) E.applyFeedback(prof, 'strength', 'easy');
ok(E.trackState(prof, 'strength').level >= 1, 'level up after enough easy sessions');

const m = E.measureAnalysis([
  { date: '2026-11-07', waist: 128, chest: 124, hips: 132, arm: 38, thigh: 66 },
  { date: '2026-11-21', waist: 124, chest: 123, hips: 130, arm: 38, thigh: 66 },
  { date: '2026-12-05', waist: 120, chest: 122, hips: 128, arm: 38.5, thigh: 67 }
]);
ok(m.rows[0].vs4w === -8, 'four week waist delta');
ok(m.advice.length > 0, 'gives advice');

Object.keys(DATA.diets).forEach(k => {
  const d = DATA.diets[k];
  ok(d.slots.length >= 3 && d.week.length === 7, 'diet complete: ' + k);
});
Object.keys(DATA.tracks).forEach(k => {
  ok(DATA.tracks[k].levels.length >= 3, 'track levels: ' + k);
});

console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);

/* ---- بوابة الأمان: الحالات الممنوعة لازم متطلعش خطة ---- */
const base = { name: 't', sex: 'male', age: 30, height: 175, weight: 95, goal: 'lose', activity: 'light', daysPerWeek: 3, tracks: ['strength', 'endurance', 'martial'], diet: 'balanced', conditions: [] };
function withCond(c, extra) { return Object.assign({}, base, { conditions: [c] }, extra || {}); }

const preg = Engine.buildPlan(withCond('pregnant', { sex: 'female', weight: 79 }));
ok(preg.safety.blocked === true, 'pregnancy is blocked');
ok(preg.targets.kcal === null && preg.targets.protein === null && preg.targets.water === null, 'blocked: no numbers');
ok(preg.week === null && preg.diet === null, 'blocked: no week, no diet');
ok(Engine.sessionFor(withCond('pregnant'), 'strength') === null, 'blocked: no session');

const kid = Engine.buildPlan(Object.assign({}, base, { age: 15 }));
ok(kid.safety.blocked === true && kid.week === null && kid.diet === null, 'under 16 fails closed');

const thin = Engine.buildPlan(Object.assign({}, base, { weight: 50 }));
ok(thin.safety.blocked === true && thin.targets.kcal === null, 'underweight fails closed');

const heart = Engine.buildPlan(withCond('heart'));
ok(heart.safety.blocked === false, 'heart is not fully blocked');
ok(heart.week === null && Engine.sessionFor(withCond('heart'), 'strength') === null, 'heart: no workout');
ok(heart.targets.kcal > 0 && heart.diet !== null, 'heart: diet still computed');
ok(heart.tracks.indexOf('martial') === -1, 'heart: no martial track');

const kidney = Engine.buildPlan(withCond('kidney'));
ok(kidney.targets.kcal === null && kidney.targets.protein === null && kidney.targets.water === null, 'kidney: no calories/protein/water');
ok(kidney.diet === null, 'kidney: no diet template');
ok(kidney.week !== null, 'kidney: walking/strength plan still allowed');

const joint = Engine.buildPlan(withCond('joint'));
ok(joint.tracks.indexOf('martial') === -1, 'joint: no martial arts');
ok(Engine.sessionFor(withCond('joint'), 'martial') === null, 'joint: no martial session');
ok(Engine.sessionFor(withCond('joint'), 'strength').level === 1, 'joint: capped at level 1');
ok(Engine.maxLevelIndex(withCond('joint'), 'strength') === 0, 'joint: cannot progress past level 1');

const normal = Engine.buildPlan(base);
ok(normal.targets.kcal > 0 && normal.diet !== null && normal.week !== null, 'normal adult gets a full plan');
ok(normal.tracks.indexOf('martial') !== -1, 'normal adult keeps martial track');
