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
let click, answer = true, asked = 0;   // écouteur des clics de la page, réponse aux confirmations
const store = {};
const ctx = vm.createContext({
  document: { getElementById: id => els[id] || (els[id] = el()), querySelector: () => null, querySelectorAll: () => [],
    addEventListener(t, fn) { if (t === 'click') click = fn; }, body: { dataset: {} }, documentElement: { dataset: {} } },
  localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  window: { scrollTo() {} }, CSS: { escape: s => s }, navigator: {},
  btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary'),
  escape, unescape, console, confirm: () => { asked++; return answer; },
});
for (const f of ['licences.js', 'script.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
const run = code => vm.runInContext(code, ctx);
const first = run(`JSON.stringify(S)`);   // état d'un tout premier passage

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg} : ${a} au lieu de ${b}`);
let n = 0;
const test = (name, fn) => { run(`S.data={};S.lic='info';S.sem='S1';S.rule='max';S.ncc=2;S.annual=false;`); fn(); n++; console.log('ok -', name); };
// notes d'exemple du S1 d'Informatique (les mêmes que celles pré-remplies sur le site)
const sample = `(()=>{const r=rows();const c1=[9,8,11,10,12,8,13,12,11,14],c2={1:7,3:10,6:12,7:11,8:12,9:15};
  r.forEach((x,i)=>{x.cc=[String(c1[i]),c2[i]!=null?String(c2[i]):'']})})()`;
const ds = () => run(`calc(grp(rows()).DS)`);
// conditions pour valider, la moyenne générale ('*') en dernier
const goals = () => run(`goals().map(x=>({k:x.k,sem:x.sem,need:x.p.need,cur:x.p.cur,phase:x.p.phase,ok:isOk(x.p)}))`);
const best = () => run(`(()=>{const o=bestGoals();return {annual:o.annual,ok:o.G.every(x=>isOk(x.p))}})()`);
const byBlock = (d, t, rest) => run(`rows().forEach(x=>{const n=x.b==='DS'?'${d}':x.b==='TS'?'${t}':'${rest}';x.cc=[n,n]})`);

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

test('compensation annuelle S1 + S2', () => {
  run(sample);
  run(`S.annual=true`);
  const g = goals();
  assert.strictEqual(g.map(x => x.k + (x.sem || '')).join(), 'DSS1,DSS2,*');
  near(g[0].need, (220 - 147) / 6, 'DS du S1');      // toujours à 10 dans son semestre
  near(g[1].need, 10, 'DS du S2, encore vide');
  near(g[2].need, (600 - 245) / 36, 'moyenne de l’année'); // 9,861…
});

test('conditions du semestre : bloc DS à 10 et moyenne à 10', () => {
  run(sample);
  const g = goals();
  assert.strictEqual(g.map(x => x.k).join(), 'DS,*');
  near(g[0].need, (220 - 147) / 6, 'DS');            // 12,1666… : c'est lui qui décide
  near(g[1].need, (300 - 245) / 6, 'moyenne');       // 9,1666… (TS 37,5 + ES 60,5 + DS 147)
});

test('les blocs TS, LS, ES se compensent, pas le bloc DS', () => {
  byBlock('16', '8', '8');
  assert.ok(goals().every(x => x.ok), 'DS 16, le reste à 8 : validé');
  byBlock('9.5', '18', '18');
  assert.deepStrictEqual(Array.from(goals(), x => x.ok), [false, true], 'DS sous 10 : pas validé');
  byBlock('10', '5', '5');
  assert.deepStrictEqual(Array.from(goals(), x => x.ok), [true, false], 'moyenne sous 10 : pas validé');
});

test('licence pro : seule la moyenne compte', () => {
  run(`S.lic='erme';S.sem='S5';rows().forEach((r,i)=>{r.cc=i?['13','13']:['2','2']})`);
  const g = goals();
  assert.strictEqual(g.map(x => x.k + x.ok).join(), '*true');
});

test('bloc DS terminé avant les autres : rattrapage annoncé sans attendre', () => {
  byBlock('8', '10', '10');
  run(`rows().forEach(r=>{if(r.b==='ES')r.cc=['10','']})`);
  const g = goals();
  assert.strictEqual(g.map(x => x.phase).join(), '2,1');
  near(g[0].need, 10, 'DS au rattrapage');
});

test('compensation annuelle : le semestre peut aussi passer seul', () => {
  run(`S.sem='S5';S.annual=true;rows().forEach(x=>{x.cc=['12','12']})`);   // S6 encore vide
  let b = best();
  assert.ok(!b.annual && b.ok, 'S5 validé seul');
  byBlock('10', '5', '5');
  run(`rowsOf('S6').forEach(x=>{x.cc=['14','14']})`);
  b = best();
  assert.ok(b.annual && b.ok, 'validé par la compensation annuelle');
  run(`rowsOf('S6').forEach(x=>{if(x.b==='DS')x.cc=['9','9'];else x.cc=['20','20']})`);
  assert.ok(!best().ok, 'DS du S6 sous 10 : l’année ne compense pas');
});

test('règles de rattrapage avec pourcentages', () => {
  const r = `({k:2,cc:['8','14'],w:['60','40']})`;
  run(`S.rule='max'`); near(run(`rated(${r},12)`), 12, 'cas 1 : remplace la moyenne');
  near(run(`rated(${r},9)`), 10.4, 'cas 1 : garde la moyenne des CC si elle est meilleure');
  run(`S.rule='half'`); near(run(`rated(${r},12)`), 11.2, 'cas 2 : 50 / 50');
  near(run(`rated(${r},9)`), 10.4, 'cas 2 : garde la moyenne des CC si elle est meilleure');
  near(run(`rated({...${r},sc:'max'},12)`), 12, 'cas 1 choisi sur la matière');
  run(`S.rule='max'`); near(run(`rated({...${r},sc:'half'},12)`), 11.2, 'cas 2 choisi sur la matière');
});

test('anciennes règles de rattrapage converties, cas gardé dans le code', () => {
  run(`S.rule='moy3';migrate()`); assert.strictEqual(run(`S.rule`), 'half');
  run(`S.rule='cc';migrate()`); assert.strictEqual(run(`S.rule`), 'max');
  run(`rows()[0].sc='half';rows()[1].sc='<b>'`);
  assert.strictEqual(run(`readSave(enc(S)).data['info:S1'].slice(0,2).map(r=>r.sc).join()`), 'half,');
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

test('rattrapage déjà passé compté quand il reste des CC', () => {
  const all = `rows().forEach(r=>{r.cc=['8','8'];r.ra='14'});`;
  run(all + `S.annual=true`);                          // S2 vide
  const g = goals()[2];
  near(g.cur, 14, 'moyenne de l’année');
  near(g.need, (600 - 30 * 14) / 30, 'année');         // 6
  run(`S.annual=false;rows()[0].cc=['10','']`);        // 4 ECTS, CC2 manquant, rattrapage 14 gardé s'il est meilleur
  assert.strictEqual(ds().need, 0);
  run(`rows().forEach(r=>{r.cc=['8','8'];r.ra=''});rows()[0].cc=['8','']`);
  run(`rows()[1].ra='12'`);
  near(ds().cur, (14 * 8 + 4 * 12 + 2 * 8) / 20, 'moyenne DS actuelle');
  assert.strictEqual(ds().need, 21);                   // il faudrait 22 au CC2 : (220-176)/2
  run(`rows()[0].ra='14';S.rule='half'`);              // matière incomplète avec rattrapage : ((8 + x) / 2 + 14) / 2
  near(run(`calc([rows()[0]]).need`), 4, 'cas 2 sur une matière incomplète');
});

test("notes d'exemple ignorées depuis l'autre semestre", () => {
  run(`S=${first};S.sem='S2';S.annual=true`);
  const year = () => goals()[2];
  assert.strictEqual(year().cur, null);
  near(year().need, 10, 'année sans aucune vraie note');
  // une note saisie en S1 compte, les autres restent ignorées
  run(`S.sem='S1';onField({target:{value:'15',dataset:{f:'cc',j:'1'},classList:{toggle(){}},closest:()=>({dataset:{i:'0'}})}});S.sem='S2'`);
  near(year().cur, 12, 'seule la matière saisie compte (9 et 15)');
  // le code de sauvegarde garde l'information
  assert.deepStrictEqual(JSON.parse(run(`JSON.stringify(readSave(enc(S)).data['info:S1'].map(r=>!!r.ex))`)), [false, ...Array(9).fill(true)]);
  // ancienne sauvegarde : sample, sans ex
  run(`S=${first};S.sample=true;S.data['info:S1'].forEach(r=>{delete r.ex});S.data['info:S1'][0].cc=['9','15'];migrate();S.sem='S2';S.annual=true`);
  near(year().cur, 12, 'ancienne sauvegarde');
});

test('le code de sauvegarde affiché suit les notes', () => {
  run(`$('io').hidden=false;ioFill();rows()[0].cc=['17','18'];save()`);
  assert.strictEqual(run(`readSave($('ioOut').value).data['info:S1'][0].cc.join()`), '17,18');
});

test('une maquette corrigée arrive chez les anciens visiteurs, notes gardées', () => {
  const orig = run(`JSON.stringify(LIC.info.P.S1[1])`), fix = `(()=>{const p=LIC.info.P.S1[1];p[0][1]='Nom corrigé';p[1][2]=5})()`;
  const back = () => run(`LIC.info.P.S1[1]=${orig}`);
  const start = () => { back(); run(`S.data={};S.mod={};rows().forEach((r,i)=>{r.cc=[String(i),'']})`); };
  start(); run(fix + ';migrate()');
  assert.strictEqual(run(`rows()[0].n`), 'Nom corrigé');
  assert.strictEqual(run(`rows()[1].e`), 5);
  assert.strictEqual(run(`rows().map(r=>r.cc[0]).join()`), '0,1,2,3,4,5,6,7,8,9');
  // matière ajoutée au milieu : les notes suivent leur matière
  start(); run(`LIC.info.P.S1[1].splice(2,0,['DS','Nouvelle',2]);migrate()`);
  assert.strictEqual(run(`rows().map(r=>r.cc[0]??'').join()`), '0,1,,2,3,4,5,6,7,8,9');
  // matière notée retirée de la maquette : on ne touche à rien plutôt que de perdre la note
  start(); run(`LIC.info.P.S1[1].splice(2,1);migrate()`);
  assert.strictEqual(run(`rows().length`), 10);
  // maquette modifiée par l'étudiant : gardée telle quelle, y compris via un code ou une ancienne sauvegarde
  start(); run(`rows()[4].n='Ma matière';S.mod['info:S1']=true`); run(fix + ';migrate()');
  assert.strictEqual(run(`rows()[4].n+rows()[1].e`), 'Ma matière4');
  assert.deepStrictEqual(JSON.parse(run(`JSON.stringify(readSave(enc(S)).mod)`)), { 'info:S1': true });
  start(); run(`rows()[4].n='Ma matière';delete S.mod;migrate()`);
  assert.strictEqual(run(`S.mod['info:S1']`), true);
  start(); run(`delete S.mod;migrate()`);
  assert.strictEqual(run(`JSON.stringify(S.mod)`), '{}');
  back();
});

test('confirmation avant d’effacer', () => {
  const press = (id, dataset = {}) => { asked = 0; click({ target: { closest: () => ({ id, dataset, closest: () => ({ dataset: { i: '0' } }) }) } }); return asked; };
  run(`S.mod={}`);
  assert.strictEqual(press('clearBtn'), 0);             // rien à perdre : pas de question
  run(sample);
  answer = false;
  for (const a of [['clearBtn'], ['', { act: 'del' }], ['', { act: 'reset' }]]) assert.strictEqual(press(...a), 1, a.join());
  run(`$('ioIn').value=enc({data:{'info:S1':[]}})`);
  assert.strictEqual(press('ioLoad'), 1, 'restaurer');
  assert.strictEqual(run(`rows().length+rows()[0].cc[0]`), '109', 'refus : rien ne change');
  answer = true;
  press('', { act: 'del' });
  assert.strictEqual(run(`rows().length+'/'+S.mod['info:S1']`), '9/true');
  press('', { act: 'reset' });
  assert.strictEqual(run(`rows().length+'/'+S.mod['info:S1']+'/'+rows()[1].cc[0]`), '10/undefined/8', 'maquette remise, notes gardées');
  press('clearBtn');
  assert.ok(!run(`rows().some(noted)`), 'notes vidées');
});

test('saisies invalides et code sans notes refusés', () => {
  for (const v of ['12abc', '12/20', '-1', '21', 'abc', '1e1']) assert.ok(Number.isNaN(run(`num(${JSON.stringify(v)})`)), v);
  for (const [v, x] of [['12', 12], ['12,5', 12.5], [' 7. ', 7], [',5', 0.5]]) assert.strictEqual(run(`num(${JSON.stringify(v)})`), x, v);
  assert.strictEqual(run(`readSave(enc({data:null}))`), null);
});

console.log(`\n${n} tests passés`);
