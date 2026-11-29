// Test des calculs de tupasse, sans navigateur ni dépendance : `node tests/calc.test.js`.
// Charge licences.js et script.js dans un faux DOM minimal, puis compare les résultats
// à des valeurs calculées à la main.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..');

// --- faux DOM : juste ce que script.js touche au chargement
const el = () => ({ innerHTML: '', textContent: '', value: '', hidden: false, disabled: false, href: '', placeholder: '',
  dataset: {}, style: {}, classList: { toggle() {}, add() {}, remove() {} },
  setAttribute() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], select() {}, closest: () => null });
const els = {};
const store = {};
const ctx = vm.createContext({
  document: { getElementById: id => els[id] || (els[id] = el()), querySelector: () => null, querySelectorAll: () => [],
    addEventListener() {}, body: { dataset: {} }, documentElement: { dataset: {} } },
  localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  window: { scrollTo() {} }, CSS: { escape: s => s }, navigator: {},
  btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary'),
  escape, unescape, console,
});
for (const f of ['licences.js', 'script.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
const run = code => vm.runInContext(code, ctx);

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg} : ${a} au lieu de ${b}`);
let n = 0;
const test = (name, fn) => { run(`S.data={};S.lic='info';S.sem='S1';S.rule='max';S.ncc=2;S.annual=false;`); fn(); n++; console.log('ok -', name); };
// notes d'exemple du S1 d'Informatique (les mêmes que celles pré-remplies sur le site)
const sample = `(()=>{const r=rows();const c1=[9,8,11,10,12,8,13,12,11,14],c2={1:7,3:10,6:12,7:11,8:12,9:15};
  r.forEach((x,i)=>{x.cc=[String(c1[i]),c2[i]!=null?String(c2[i]):'']})})()`;
const ds = () => run(`calc(grp(rows()).DS)`);
// conditions de validation : [{k, sem, need}], la moyenne générale ('*') en dernier
const goals = () => run(`goals().map(x=>({k:x.k,sem:x.sem,need:x.p.need,valid:x.p.valid,ok:isOk(x.p)}))`);

test('affichage sans arrondi', () => {
  assert.strictEqual(run(`fmt((8.5+11.25)/2)`), '9,875');
  assert.strictEqual(run(`fmt(28/3)`), '9,333');
  assert.strictEqual(run(`fmt(ceil(28/3))`), '9,334');
  assert.strictEqual(run(`fmt(10)`), '10');
});

test('note à viser au CC2 (exemple du S1)', () => {
  run(sample);
  near(ds().need, (220 - 147) / 6, 'DS');           // 12,1666…
});

test('1 note et 3 CC', () => {
  run(sample);
  run(`rows()[0].k=1;rows()[3].k=3`);
  near(ds().need, 12.5, 'DS');                       // (220-145)/6
});

test('pourcentages 60/40 et 25/65/(10)', () => {
  run(sample);
  run(`rows()[1].w=['60','40'];rows()[3].k=3;rows()[3].w=['25','65',''];rows()[3].cc=['10','10','']`);
  near(run(`ccAvg(rows()[1])`), 7.6, 'moyenne 8 (60 %) / 7 (40 %)');
  near(ds().need, (220 - 141.4) / 6.6, 'DS');        // 11,909…
});

test('conditions du semestre : bloc DS à 10 et moyenne à 10 (exemple du S1)', () => {
  run(sample);
  const g = goals();
  assert.strictEqual(g.map(x => x.k).join(), 'DS,*');
  near(g[0].need, (220 - 147) / 6, 'DS');           // 12,1666… : c'est lui qui décide
  near(g[1].need, (300 - 245) / 6, 'moyenne');      // 9,1666… (TS 37,5 + ES 60,5 + DS 147)
});

test('les blocs TS, LS, ES se compensent, pas le bloc DS', () => {
  // DS à 12, TS à 6, ES à 10 : semestre validé malgré TS sous 10
  run(`rows().forEach(x=>{const n=x.b==='DS'?'12':x.b==='TS'?'6':'10';x.cc=[n,n]})`);
  assert.ok(goals().every(x => x.ok), 'validé par compensation');
  // DS à 9,5, le reste à 18 : moyenne largement au-dessus de 10, mais DS pas compensable
  run(`rows().forEach(x=>{const n=x.b==='DS'?'9.5':'18';x.cc=[n,n]})`);
  const g = goals();
  assert.ok(!g[0].ok && g[1].ok, 'DS sous 10 : pas validé');
});

test('compensation annuelle S1 + S2', () => {
  run(sample);
  run(`S.annual=true`);
  const g = goals();
  assert.strictEqual(g.map(x => x.k + (x.sem || '')).join(), 'DSS1,DSS2,*');
  near(g[0].need, (220 - 147) / 6, 'DS du S1');      // toujours à 10 dans son semestre
  near(g[1].need, 10, 'DS du S2, encore vide');
  near(g[2].need, (600 - 245) / 36, 'moyenne de l’année'); // 9,861…
});

test('seconde chance : cas 1 et cas 2 du RGE, avec pourcentages', () => {
  const r = `({k:2,cc:['8','14'],w:['60','40']})`;   // moyenne des CC : 10,4
  run(`S.rule='max'`); near(run(`rated(${r},12)`), 12, 'cas 1 : remplace la moyenne');
  near(run(`rated(${r},9)`), 10.4, 'cas 1 : garde la moyenne des CC si elle est meilleure');
  run(`S.rule='half'`); near(run(`rated(${r},12)`), 11.2, 'cas 2 : 50 / 50');
  near(run(`rated(${r},9)`), 10.4, 'cas 2 : garde la moyenne des CC si elle est meilleure');
});

test('cas de seconde chance réglé sur la matière', () => {
  run(`S.rule='max'`);
  near(run(`rated({k:2,cc:['8','14'],w:['60','40'],sc:'half'},12)`), 11.2, 'cas 2 sur la matière, cas 1 par défaut');
  run(`S.rule='half'`);
  near(run(`rated({k:2,cc:['8','14'],w:['60','40'],sc:'max'},12)`), 12, 'cas 1 sur la matière, cas 2 par défaut');
  near(run(`rated({k:2,cc:['8','14'],w:['60','40']},12)`), 11.2, 'sans réglage : le cas par défaut');
});

test('compensation annuelle : le semestre peut aussi passer seul', () => {
  run(`S.sem='S5';S.annual=true;rows().forEach(x=>{x.cc=['12','12']})`);   // S5 validé seul, S6 encore vide
  let b = run(`(()=>{const o=bestGoals();return {annual:o.annual,ok:o.G.every(x=>isOk(x.p))}})()`);
  assert.ok(!b.annual && b.ok, 'S5 validé seul, même si le S6 n’a pas de notes');
  // S5 : DS à 10 mais le reste à 5 (moyenne 8,67) ; S6 à 14 partout : la compensation annuelle valide
  run(`rows().forEach(x=>{const n=x.b==='DS'?'10':'5';x.cc=[n,n]});rowsOf('S6').forEach(x=>{x.cc=['14','14']})`);
  b = run(`(()=>{const o=bestGoals();return {annual:o.annual,ok:o.G.every(x=>isOk(x.p))}})()`);
  assert.ok(b.annual && b.ok, 'validé par la compensation annuelle');
});

test('anciennes règles de rattrapage converties', () => {
  run(`S.rule='moy3';migrate()`); assert.strictEqual(run(`S.rule`), 'half');
  run(`S.rule='cc';migrate()`); assert.strictEqual(run(`S.rule`), 'max');
});

test('note à viser au rattrapage (phase 2)', () => {
  const v = [8, 7, 12, 9, 11, 8, 12, 12, 13, 14];
  run(`rows().forEach((x,i)=>{x.cc=[String(${JSON.stringify(v)}[i]),String(${JSON.stringify(v)}[i])]})`);
  const p = ds();
  assert.strictEqual(p.phase, 2);
  near(p.need, 29 / 3, 'DS, garde le meilleur');     // 9,6666…
});

test('matière validée hors calcul', () => {
  run(sample);
  run(`rows()[1].va=true`);
  near(ds().need, (180 - 117) / 6, 'DS sans la matière validée'); // 10,5
});

test('un code de restauration faux ne touche pas aux notes', () => {
  run(sample);
  const before = run(`JSON.stringify(S.data)`);
  const bad = 'tupasse:' + Buffer.from(JSON.stringify({ data: { 'info:S1': 'abc' } })).toString('base64');
  assert.strictEqual(run(`readSave(${JSON.stringify(bad)})`), null);
  assert.strictEqual(run(`JSON.stringify(S.data)`), before);
  const good = run(`enc({v:3,rule:'cc',ncc:3,annual:true,data:S.data})`);
  const o = run(`readSave(${JSON.stringify(good)})`);
  assert.ok(o && o.data['info:S1'].length === 10, 'un vrai code est accepté');
});

console.log(`\n${n} tests passés`);
