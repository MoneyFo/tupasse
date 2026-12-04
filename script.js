/* tupasse — calcul de la note à viser pour valider un semestre (règles du RGE de l'UPF).
 *
 * Organisation du fichier :
 *   1. données des licences (viennent de licences.js) et blocs
 *   2. état de l'application (S), sauvegarde dans le navigateur, migration des anciennes sauvegardes
 *   3. lecture et affichage des nombres
 *   4. calcul : note d'une matière, puis d'un bloc (note à viser), conditions pour valider
 *   5. affichage : accueil, liste des matières, carte résultat
 *   6. sauvegarde / restauration par code court, thème
 *   7. événements (clics et saisies)
 *
 * Vocabulaire des données d'une matière (une « ligne », r) :
 *   b bloc (DS, TS…) · n nom · e ECTS · cc notes des CC (texte saisi) · k nombre de CC (sinon S.ncc)
 *   w pourcentages saisis · pw pourcentages affichés · ra rattrapage · rt « je repasse » forcé (true/false/null)
 *   sc cas de seconde chance de la matière ('max' cas 1, 'half' cas 2 ; sinon le cas par défaut S.rule)
 *   va matière déjà validée · o options possibles · oc option choisie · ex notes d'exemple, pas encore touchées
 */

/* ---------- 1. licences et blocs ---------- */

const INFO = LICENCES.info.P;
// « autre licence » : mêmes semestres qu'Informatique, mais sans matières
const EMPTY = Object.fromEntries(Object.entries(INFO).map(([k, v]) => [k, [v[0], []]]));
const LIC = { ...LICENCES, perso: { n: 'Autre licence (maquette vide à remplir)', P: EMPTY } };
// ordre du menu déroulant, rangé par domaine
const GROUPS = [
  ['Sciences et technologies', ['info', 'maths', 'lspi', 'sv-bio', 'sv-chimie', 'sv-env', 'las', 'stes']],
  ['Droit, économie, gestion', ['droit', 'droit-exc', 'ap', 'eco-mci', 'eco-cca']],
  ['Lettres, langues, sciences humaines', ['geo', 'histoire', 'lettres', 'lea-esp', 'lea-man', 'llcer-ang', 'llcer-lp', 'llcer-pppe']],
  ['Licence professionnelle', ['erme']],
  ['Autre', ['perso']],
];
// semestres de la licence choisie : { S1: ['L1 · S1', [[bloc, nom, ects, options?], …]], … }
const P = () => (LIC[S.lic] ? LIC[S.lic].P : INFO);

// blocs standard : intitulé, couleur, icône (tracé SVG)
const B = {
  DS: ['compétences disciplinaires', 'var(--teal)', '<path d="M8 6 3 12l5 6M16 6l5 6-5 6M14 4l-4 16"/>'],
  TS: ['compétences transversales', 'var(--yellow)', '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>'],
  LS: ['compétences linguistiques', 'var(--lav)', '<path d="M4 5h16v11H9l-5 4z"/>'],
  ES: ['compétences préprofessionnelles', 'var(--pink)', '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3M3 13h18"/>'],
};
const PAL = ['var(--teal)', 'var(--yellow)', 'var(--lav)', 'var(--pink)', 'var(--coral)'];
// infos d'affichage d'un bloc ; une licence peut renommer ses blocs (DS-A en éco-gestion, UE 1… en licence pro)
const BI = k => {
  const o = ((LIC[S.lic] || {}).blocs || {})[k], d = B[k.slice(0, 2)];
  return {
    code: o ? o[0] : k,
    name: o ? o[1] : (d ? d[0] : k),
    col: d ? d[1] : PAL[(parseInt(k.replace(/\D/g, '')) || 0) % PAL.length],
    ico: d ? d[2] : '<path d="M4 6h16M4 12h16M4 18h10"/>',
  };
};
// blocs à afficher, dans l'ordre des matières ; en mode édition on montre aussi les blocs vides
// (ceux de la maquette d'origine, et les 4 standard pour une licence sans blocs propres)
const order = () => {
  const o = [];
  const add = k => { if (!o.includes(k)) o.push(k); };
  rows().forEach(r => add(r.b));
  if (S.edit) {
    (P()[S.sem] ? P()[S.sem][1] : []).forEach(x => add(x[0]));
    if (!(LIC[S.lic] || {}).blocs) ['DS', 'TS', 'LS', 'ES'].forEach(add);
  }
  return o;
};

/* ---------- 2. état, sauvegarde, migration ---------- */

const KEY = 'ma-moyenne-v2';
const $ = id => document.getElementById(id);
// matières d'un semestre de la maquette, sans notes
const fresh = (s, lic = S.lic) => LIC[lic].P[s][1].map(([b, n, e, o]) => ({ b, n, e, cc: [], ra: '', rt: null, va: false, ...(o ? { o } : {}) }));

// vraie saisie de l'étudiant sur une matière (les notes d'exemple n'en sont pas)
const noted = r => !!r.va || (!r.ex && [...(r.cc || []), r.ra].some(x => String(x ?? '').trim() !== ''));

// reprend la maquette actuelle d'un semestre en gardant les saisies : une matière se retrouve par son nom,
// sinon (byPlace) par sa place si le nombre de matières n'a pas changé. lost : une saisie n'a pas retrouvé sa matière
function sync(key, byPlace) {
  const [lic, sem] = key.split(':'), list = S.data[key], next = fresh(sem, lic), left = new Set(list), got = [];
  const take = (i, r) => { if (!got[i] && left.delete(r)) got[i] = r; };
  next.forEach((x, i) => take(i, list.find(r => left.has(r) && r.n === x.n && r.b === x.b)));
  next.forEach((x, i) => take(i, list.find(r => left.has(r) && r.n === x.n)));
  if (byPlace && list.length === next.length) next.forEach((x, i) => take(i, list[i]));
  return {
    rows: next.map((x, i) => (got[i] ? { ...x, ...got[i], b: x.b, n: x.n, e: x.e, o: x.o } : x)),
    lost: [...left].some(noted),
  };
}

// notes d'exemple du S1 d'Informatique, pour montrer le site en marche au premier passage
const EX1 = [9, 8, 11, 10, 12, 8, 13, 12, 11, 14], EX2 = { 1: 7, 3: 10, 6: 12, 7: 11, 8: 12, 9: 15 };
const exCC = i => [String(EX1[i]), EX2[i] != null ? String(EX2[i]) : ''];

// S : tout ce qui est enregistré. data = { 'info:S1': [matières…], … } · mod = { 'info:S1': true } : maquette modifiée par l'étudiant
let S = null;
try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* stockage indisponible : on repart de zéro */ }
if (!S || !S.data) {
  S = { lic: 'info', sem: 'S1', rule: 'max', ncc: 2, annual: false, edit: false, data: {}, mod: {} };
  S.data['info:S1'] = fresh('S1').map((r, i) => ({ ...r, cc: exCC(i), ex: true }));
}

// met à niveau les anciennes sauvegardes : clés sans licence, notes c1/c2, matières sans leurs options,
// notes d'exemple signalées pour tout le semestre (sample) au lieu de chaque matière (ex)
function migrate() {
  if (!LIC[S.lic]) S.lic = 'info';
  if (!(S.ncc >= 1)) S.ncc = 2;
  // anciennes règles de rattrapage : « moyenne avec le rattrapage » devient le cas 2 du RGE, les autres le cas 1
  S.rule = S.rule === 'moy3' || S.rule === 'half' ? 'half' : 'max';
  for (const k of Object.keys(S.data)) if (!k.includes(':')) { S.data['info:' + k] = S.data[k]; delete S.data[k]; }
  for (const [k, list] of Object.entries(S.data)) {
    const [lic, sem] = k.split(':'), pre = LIC[lic]?.P?.[sem]?.[1] || [];
    for (const r of list) {
      if (!Array.isArray(r.cc)) { r.cc = [r.c1 ?? '', r.c2 ?? '']; delete r.c1; delete r.c2; }
      if (!r.o) { const m = pre.find(x => x[1] === r.n && x[3]); if (m) r.o = m[3]; }
    }
  }
  if (S.sample) (S.data['info:S1'] || []).forEach((r, i) => { if (!r.ra && String(r.cc) === String(exCC(i))) r.ex = true; });
  delete S.sample;
  // maquette corrigée depuis : on la reprend, sauf si l'étudiant a modifié la sienne ou si une note serait perdue.
  // sauvegarde sans « mod » : un semestre différent de la maquette compte comme modifié
  const old = !S.mod;
  if (old) S.mod = {};
  for (const [k, list] of Object.entries(S.data)) {
    const [lic, sem] = k.split(':'), pre = LIC[lic]?.P?.[sem]?.[1];
    if (!pre) continue;
    if (old && (list.length !== pre.length || list.some((r, i) => r.b !== pre[i][0] || r.n !== pre[i][1] || String(r.e) !== String(pre[i][2])))) S.mod[k] = true;
    if (S.mod[k]) continue;
    const t = sync(k, true);
    if (!t.lost) S.data[k] = t.rows;
  }
}
migrate();

const dkey = (sem = S.sem) => S.lic + ':' + sem;
const rowsOf = sem => S.data[dkey(sem)] || (S.data[dkey(sem)] = fresh(sem));
const rows = () => rowsOf(S.sem);
// page affichée ; sur l'accueil : licence choisie pendant cette visite ? semestre coché ? (rien de pré-choisi à l'arrivée)
let view = 'welcome', licPicked = false, pick = null;
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* stockage plein ou bloqué */ }
  if (!$('io').hidden) ioFill();   // panneau ouvert : le code suit les notes
};

/* ---------- 3. nombres ---------- */

// texte → nombre positif (virgule ou point) ; NaN pour tout le reste (« 12abc »)
const dec = v => { const s = String(v ?? '').trim().replace(',', '.'); return /^(\d+\.?\d*|\.\d+)$/.test(s) ? +s : NaN; };
// note saisie → nombre entre 0 et 20 ; null si vide, NaN si invalide (« 21 », « abc »)
const num = v => {
  if (v == null || String(v).trim() === '') return null;
  const x = dec(v);
  return x <= 20 ? x : NaN;
};
const ok = x => x != null && !isNaN(x);
// pas d'arrondi : valeur exacte jusqu'à 3 décimales (9,875), au-delà on coupe sans arrondir (9,333…)
const milli = x => Math.round(x * 1e9) / 1e6;   // x × 1000, débarrassé du bruit des flottants
const fmt = x => (Math.trunc(milli(x)) / 1000).toFixed(3).replace('.', ',').replace(/(,\d*?)0+$/, '$1').replace(/,$/, '');
// note à viser : jamais affichée en dessous de la vraie valeur
const ceil = x => Math.ceil(milli(x)) / 1000;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ects = r => dec(r.e) || 0;

/* ---------- 4. calcul ---------- */

// une matière a N notes (N = 1 : une seule note), chacune avec un pourcentage
const MAXCC = 6;
const K = r => Math.min(MAXCC, Math.max(1, +(r.k ?? S.ncc) || 2));
const ccs = r => { const a = (r.cc || []).slice(0, K(r)); while (a.length < K(r)) a.push(''); return a; };
// pourcentage de chaque note : la valeur saisie ; les cases vides se partagent le reste jusqu'à 100 %.
// les poids sont ensuite ramenés à leur total (60 + 30 = 90 → 66,7 % / 33,3 %)
const wts = r => {
  const k = K(r);
  const raw = Array.from({ length: k }, (_, j) => {
    const x = r.w ? dec(r.w[j]) : NaN;
    return x <= 100 ? x : null;
  });
  const set = raw.filter(x => x != null), free = k - set.length;
  const rest = free ? Math.max(0, 100 - set.reduce((s, x) => s + x, 0)) / free : 0;
  const w = raw.map(x => x ?? rest);
  return w.some(x => x > 0) ? w : w.map(() => 100 / k);   // tout à 0 : parts égales
};

// prépare une matière une seule fois pour tous les calculs : notes, poids, moyenne des CC (null s'il en manque)
function prep(r) {
  const v = ccs(r).map(num), w = wts(r), T = w.reduce((s, x) => s + x, 0);
  let m = 0;
  for (let j = 0; j < v.length; j++) {
    if (!w[j]) continue;                         // une note à 0 % ne compte pas, même vide
    if (!ok(v[j])) { m = null; break; }
    m += w[j] * v[j];
  }
  return { r, e: ects(r), v, w, T, m: m == null ? null : m / T };
}
const ccAvg = r => prep(r).m;

// matière préparée, avec x à la place des notes qui manquent
function fill(p, x) {
  const v = p.v.map(y => (ok(y) ? y : x));
  return { ...p, v, m: v.reduce((s, y, j) => s + p.w[j] * y, 0) / p.T };
}

// cas de seconde chance d'une matière : choisi par l'enseignant de l'UE (RGE UPF 2025-2026, art. 5.2),
// réglable sur la matière ; sinon le cas par défaut de « règles de calcul »
const scOf = r => r.sc || S.rule;
// note de la matière avec un rattrapage ra ; dans les deux cas il ne peut pas la faire baisser
function withRa(p, ra) {
  const { m } = p;
  if (!ok(ra) || m == null) return m;
  return Math.max(m, scOf(p.r) === 'half' ? (m + ra) / 2 : ra);   // cas 2 : 50 % · cas 1 : remplace la moyenne des CC
}
const rated = (r, ra) => withRa(prep(r), ra);

/* calcule un bloc (liste de matières) et renvoie :
 *   phase 1 : il reste des CC à passer → inconnues = CC vides
 *   phase 2 : tous les CC sont là → si pas validé, inconnues = rattrapages des matières repassées
 *   need : note à avoir sur chaque inconnue pour que le bloc ait 10 (0 = déjà bon, 21 = impossible)
 *   cur : moyenne actuelle · fin : moyenne finale quand il n'y a plus d'inconnue
 *   f(x) : moyenne du bloc si on a x partout · inR(r) : la matière est-elle repassée ? */
function calc(list) {
  const L = list.filter(r => ects(r) > 0 && !r.va).map(prep);   // matière validée ou à 0 ECTS = hors calcul
  const E = L.reduce((s, p) => s + p.e, 0), T0 = 10 - 1e-9;
  const o = { E, phase: 1, n: 0, need: null, cur: null, fin: null, valid: false, miss: new Set(), inR: () => false, f: () => 0 };
  if (!E) return o;
  if (L.some(p => p.m == null)) {
    // phase 1 : Kn = points acquis (rattrapages déjà passés compris), U = poids des CC vides
    let Kn = 0, U = 0;
    for (const p of L) {
      if (p.m != null) { Kn += p.e * withRa(p, num(p.r.ra)); continue; }
      p.v.forEach((y, i) => {
        if (!p.w[i]) return;
        const f = p.w[i] / p.T;
        if (ok(y)) Kn += p.e * f * y;
        else { U += p.e * f; o.n++; o.miss.add(p.v.length === 1 ? 'note' : 'CC' + (i + 1)); }
      });
    }
    o.cur = E - U > 1e-9 ? Kn / (E - U) : null;
    o.f = x => L.reduce((s, p) => s + p.e * withRa(p.m == null ? fill(p, x) : p, num(p.r.ra)), 0) / E;
  } else {
    o.phase = 2;
    const base = L.reduce((s, p) => s + p.e * withRa(p, num(p.r.ra)), 0) / E;
    o.cur = base;
    if (base >= T0) { o.valid = true; o.fin = base; return o; }
    // repassée : pas encore de note de rattrapage, et cochée (ou, par défaut, moyenne des CC sous 10)
    o.inR = r => ects(r) > 0 && !r.va && !ok(num(r.ra)) && ccAvg(r) != null && (r.rt != null ? r.rt : ccAvg(r) < 10);
    const R = L.filter(p => o.inR(p.r));
    o.n = R.length;
    const fixed = L.filter(p => !o.inR(p.r)).reduce((s, p) => s + p.e * withRa(p, num(p.r.ra)), 0);
    o.f = x => (fixed + R.reduce((s, p) => s + p.e * withRa(p, x), 0)) / E;
  }
  if (!o.n) { o.fin = o.f(0); o.valid = o.fin >= T0; return o; }
  if (o.f(0) >= T0) o.need = 0;
  else if (o.f(20) < T0) o.need = 21;
  else {
    // f est croissante : on cherche la plus petite note qui donne 10, par dichotomie
    // (avec un rattrapage, la règle « garde le meilleur » n'est pas linéaire)
    let lo = 0, hi = 20;
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (o.f(m) >= T0) hi = m; else lo = m; }
    o.need = hi;
  }
  return o;
}
const grp = list => { const g = {}; for (const r of list) (g[r.b] = g[r.b] || []).push(r); return g; };
// épreuve visée : « au CC2 », « à l'examen », « aux épreuves restantes », « au rattrapage »
const epl = R => R.phase === 2 ? 'au rattrapage'
  : R.miss.size === 1 ? ([...R.miss][0] === 'note' ? 'à l’examen' : 'au ' + [...R.miss][0]) : 'aux épreuves restantes';
// compensation annuelle : S1+S2, S3+S4, S5+S6 (si l'autre semestre existe dans la licence)
const partner = () => { const n = +S.sem.slice(1), k = 'S' + (n % 2 ? n + 1 : n - 1); return P()[k] ? k : null; };
const annualOn = () => !!(S.annual && partner());
// matières à compter : les notes d'exemple de l'autre semestre ne comptent pas, elles ne sont pas visibles depuis celui-ci
const counted = sem => (sem === S.sem ? rowsOf(sem) : rowsOf(sem).map(r => (r.ex ? { ...r, cc: [], ra: '' } : r)));

/* conditions pour valider (RGE UPF 2025-2026, art. 12.1) :
 *   - chaque bloc disciplinaire (DS, DS-A, DS-B) à 10 : il n'est pas compensable ;
 *   - la moyenne générale à 10 : les autres blocs se compensent entre eux et avec le bloc disciplinaire.
 * en compensation annuelle, le bloc disciplinaire doit être à 10 dans chacun des deux semestres,
 * et c'est la moyenne de l'année qui doit être à 10. une licence sans bloc DS (licence pro) n'a que la moyenne.
 * renvoie [{ k: bloc ou '*' pour la moyenne, sem, p: calc(…) }, …], la moyenne en dernier */
const isDS = k => /^DS/.test(k);
function goals(annual = annualOn()) {
  const sems = annual ? [S.sem, partner()].sort() : [S.sem], out = [];
  for (const sem of sems) {
    const g = grp(counted(sem));
    for (const k in g) if (isDS(k)) out.push({ k, sem, p: calc(g[k]) });
  }
  out.push({ k: '*', p: calc(sems.flatMap(counted)) });
  return out;
}
const isOk = p => p.valid || !p.E;   // condition remplie (ou rien à calculer)
// difficulté d'une condition : la note à viser (-99 : remplie, 99 : rattrapage à choisir)
const score = p => (isOk(p) ? -99 : p.need == null ? 99 : p.need);
const hardness = G => Math.max(...G.map(x => score(x.p)));
// conditions retenues : en compensation annuelle, le semestre peut aussi passer seul (art. 10 et 12.1) ;
// on garde le chemin le plus facile, le semestre seul à égalité
function bestGoals() {
  const solo = goals(false);
  if (!annualOn()) return { G: solo, annual: false };
  const year = goals(true);
  return hardness(year) < hardness(solo) ? { G: year, annual: true } : { G: solo, annual: false };
}

/* ---------- 5. affichage ---------- */

// accueil : menu des licences, grille des semestres, bouton calculer
function welcome() {
  $('licSel').innerHTML = (licPicked ? '' : '<option value="" selected disabled>choisis ta licence…</option>')
    + GROUPS.map(([g, ks]) => `<optgroup label="${esc(g)}">${ks.filter(k => LIC[k])
      .map(k => `<option value="${k}"${licPicked && k === S.lic ? ' selected' : ''}>${esc(LIC[k].n)}</option>`).join('')}</optgroup>`).join('');
  if (pick && !P()[pick]) pick = null;
  $('calcBtn').disabled = !pick;
  $('calcBtn').textContent = pick ? `calculer mon ${P()[pick][0].split(' · ')[1]} →` : licPicked ? 'choisis un semestre' : 'choisis ta licence';
  if (!licPicked) { $('semGrid').innerHTML = '<p class="hint">choisis d’abord ta licence.</p>'; return; }
  const yrs = {};
  for (const k of Object.keys(P())) { const y = P()[k][0].split(' · ')[0]; (yrs[y] = yrs[y] || []).push(k); }
  const col = { L1: 'var(--teal)', L2: 'var(--lav)', L3: 'var(--pink)' };
  $('semGrid').innerHTML = Object.entries(yrs).map(([y, ks]) => `<div class="yr"><b>${y}</b>${ks.map(k => {
    const n = (S.data[S.lic + ':' + k] || P()[k][1]).length;
    return `<button class="go" role="radio" data-go="${k}" style="--c:${col[y] || 'var(--yellow)'}" aria-checked="${k === pick}">${P()[k][0].split(' · ')[1]}<small>${n ? n + ' matières' : 'à remplir'}</small></button>`;
  }).join('')}</div>`).join('');
}

// lien « une erreur dans la maquette ? » : issue GitHub pré-remplie
function bugHref() {
  const lic = LIC[S.lic].n, sem = P()[S.sem] ? P()[S.sem][0] : S.sem;
  const body = `Licence : ${lic}\nSemestre : ${sem}\n\nCe qui est faux (matière, ECTS, bloc…) :\n\n\nCe qu'il faudrait (avec la source si possible) :\n`;
  return 'https://github.com/MoneyFo/tupasse/issues/new?title=' + encodeURIComponent(`Erreur de maquette : ${lic} · ${sem}`) + '&body=' + encodeURIComponent(body);
}

// sélecteur pour retrouver, après reconstruction, l'élément de la liste qui avait le focus (navigation au clavier)
function focusSel() {
  const a = document.activeElement;
  if (!a || !$('list').contains(a)) return null;
  const at = (el, ...ks) => ks.filter(k => k in el.dataset).map(k => `[data-${k}="${CSS.escape(el.dataset[k])}"]`).join('');
  const up = a.closest('[data-i]') || a.closest('[data-b]');
  return `#list ${up ? at(up, 'i', 'b') + ' ' : ''}${at(a, 'act', 'f', 'j')}`;
}

// reconstruit toute la page (après un clic) ; les saisies, elles, ne lancent que update()
function render() {
  document.body.dataset.view = view;
  if (view === 'welcome') { welcome(); return; }
  const [yr, se] = P()[S.sem][0].split(' · ');
  $('licName').textContent = LIC[S.lic].n;
  $('semPill').textContent = `${yr} · semestre ${se.slice(1)}`;
  document.querySelectorAll('[data-rule]').forEach(b => b.setAttribute('aria-pressed', b.dataset.rule === S.rule));
  const pa = partner();
  $('annRule').hidden = !pa;
  if (pa) {
    $('annYes').textContent = `oui : ${[S.sem, pa].sort().join(' + ')}`;
    document.querySelectorAll('[data-ann]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.ann === '1') === !!S.annual));
  }
  $('nccVal').textContent = S.ncc;
  $('editBtn').classList.toggle('on', S.edit);
  $('editBtn').textContent = S.edit ? 'terminer' : 'modifier la maquette';
  $('sample').hidden = !rows().some(r => r.ex);
  $('bugLink').href = bugHref();
  const g = {};
  rows().forEach((r, i) => (g[r.b] = g[r.b] || []).push([r, i]));   // i : position de la matière, pour les événements
  let h = order().map((k, bi) => {
    const { code, name, col, ico } = BI(k), it = g[k] || [];
    return `<section class="bloc ${bi === 0 ? 'main' : ''}" data-b="${esc(k)}"><div class="bh"><span class="ib" style="background:${col}"><svg viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ico}</svg></span>
      <div><h2>${esc(code)} · ${esc(name)}</h2><small data-tot="${esc(k)}"></small></div><span class="need" data-bneed="${esc(k)}"></span></div>
      ${it.map(([r, i]) => S.edit ? editRowHTML(r, i) : rowHTML(r, i)).join('')}
      ${S.edit ? `<button class="add" data-act="add">+ ajouter une matière</button>` : ''}</section>`;
  }).join('');
  if (S.edit) h += `<button class="btn cor" data-act="reset">remettre la maquette d'origine</button>`;
  const foc = focusSel();
  $('list').innerHTML = h;
  document.querySelectorAll('#list .in').forEach(check);
  update();
  if (foc) (document.querySelector(foc) || $('editBtn')).focus({ preventScroll: true });
}

// matière en mode « modifier la maquette » : nom, ECTS, supprimer
const editRowHTML = (r, i) => `<div class="row edit-row" data-i="${i}"><input class="in wide" data-f="n" value="${esc(r.n)}" aria-label="nom de la matière"><input class="in sm" data-f="e" inputmode="decimal" value="${esc(r.e)}" aria-label="ects"><button class="mini" data-act="del" aria-label="supprimer">×</button></div>`;

// matière en mode normal : nom et réglages en haut, notes en dessous, option à choisir tout en bas
function rowHTML(r, i) {
  const k = K(r), v = ccs(r), nm = j => (k === 1 ? 'note' : 'cc' + (j + 1));
  const opt = r.o ? `<label class="optw">ton option <select class="opt" data-f="oc"><option value="">à choisir…</option>${r.o.map(o => `<option${o === r.oc ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>` : '';
  const sel = `<select class="in nk" data-f="k" aria-label="nombre d'épreuves">${Array.from({ length: MAXCC }, (_, n) => n + 1).map(n => `<option value="${n}"${n === k ? ' selected' : ''}>${n === 1 ? '1 note' : n + ' CC'}</option>`).join('')}</select>`;
  const notes = v.map((x, j) => `<div class="f"><span>${nm(j)}</span><input class="in" data-f="cc" data-j="${j}" inputmode="decimal" placeholder="?" value="${esc(x)}" aria-label="${nm(j)}">${r.pw && k > 1 ? `<span class="pct-wrap"><input class="in pct" data-f="w" data-j="${j}" inputmode="decimal" placeholder="${fmt(100 / k)}" value="${esc((r.w || [])[j] ?? '')}" aria-label="pourcentage de ${nm(j)}">%</span>` : ''}</div>`).join('')
    + `<label class="f ra">rattrapage<input class="in" data-f="ra" inputmode="decimal" placeholder="—" value="${esc(r.ra)}"></label>`
    + `<button class="mini sc" data-act="sc" hidden aria-pressed="${scOf(r) === 'half'}" title="seconde chance de cette matière : cas 1, remplace la moyenne des CC si elle est meilleure ; cas 2, compte pour 50 % si c'est mieux">${scOf(r) === 'half' ? 'cas 2' : 'cas 1'}</button>`;
  const tools = r.va ? '' : sel
    + (k > 1 ? `<button class="mini pw" data-act="pw" aria-pressed="${!!r.pw}" title="modifier le pourcentage de chaque note">${r.pw ? '✓ %' : '%'}</button>` : '')
    + '<button class="mini" data-act="rt" hidden>rattrapage ?</button>';
  return `<div class="row${r.va ? ' acq' : ''}" data-i="${i}">
    <div class="rhead"><div class="nm">${esc(r.n)}</div><div class="meta"><span class="ects">${fmt(ects(r))} ects</span><span data-chip></span></div></div>
    <div class="rtools">${tools}
      <button class="mini va" data-act="va" aria-pressed="${!!r.va}" title="matière déjà validée (redoublement)">${r.va ? '✓ validée' : 'validée ?'}</button></div>
    ${r.va ? '' : `<div class="notes">${notes}</div>`}${r.pw && !r.va && k > 1 ? '<p class="pw-hint" data-pwhint></p>' : ''}${opt}</div>`;
}

// encadre en corail une saisie hors limites (note > 20, % > 100, ECTS > 60)
function check(el) {
  const f = el.dataset.f;
  if (f === 'n' || f === 'k' || f === 'oc') return;
  const v = el.value;
  el.classList.toggle('bad', v.trim() !== '' && !(dec(v) <= (f === 'e' ? 60 : f === 'w' ? 100 : 20)));
}

// statut court d'une condition, pour les en-têtes et la liste de la carte
const short = p => !p.E ? 'acquis' : p.valid ? '10 ✓' : p.need == null ? (p.phase === 2 ? 'à rattraper' : '–')
  : p.need <= 0 ? 'déjà ok' : p.need > 20 ? '&gt; 20' : `vise ${fmt(ceil(p.need))}${p.phase === 2 ? ' (ratt.)' : ''}`;

// met à jour les chiffres sans reconstruire la page (appelé à chaque saisie)
function update() {
  const ord = order(), gS = grp(rows()), perS = {};
  for (const k in gS) perS[k] = calc(gS[k]);   // chaque bloc du semestre seul, pour les en-têtes
  const { G, annual: ann } = bestGoals();      // ann : la carte parle de l'année
  const all = G[G.length - 1].p, done = G.every(x => isOk(x.p));
  const myDS = k => G.find(x => x.k === k && x.sem === S.sem);   // condition « bloc DS » de ce semestre
  for (const k of ord) {
    const t = document.querySelector(`[data-tot="${CSS.escape(k)}"]`), p = perS[k];
    if (t && p) t.textContent = `${fmt((gS[k] || []).reduce((s, r) => s + ects(r), 0))} ects`
      + (p.cur != null ? ` · moyenne ${fmt(p.cur)}` : '');
    const n = document.querySelector(`[data-bneed="${CSS.escape(k)}"]`), d = myDS(k);
    if (n) n.innerHTML = S.edit || !p || (p.E && !(d && isOk(d.p))) ? '' : `<span class="tag t">${p.E ? 'validé' : 'acquis'}</span>`;
  }
  // pastille de chaque matière (= note), bouton « rattrapage ? », total des pourcentages
  document.querySelectorAll('#list .row[data-i]').forEach(el => {
    const r = rows()[el.dataset.i], c = el.querySelector('[data-chip]'), bt = el.querySelector('[data-act=rt]');
    if (!c) return;                                                  // ligne du mode édition
    if (r.va) { c.innerHTML = '<span class="tag t">acquise · hors calcul</span>'; return; }
    if (!ects(r)) { c.innerHTML = '<span class="tag">0 ects · hors calcul</span>'; return; }
    const hint = el.querySelector('[data-pwhint]');
    if (hint) {
      const w = wts(r), t = w.reduce((s, x) => s + x, 0), is100 = Math.abs(t - 100) < 1e-6;
      el.querySelectorAll('[data-f=w]').forEach(x => { x.placeholder = fmt(w[+x.dataset.j]); });
      hint.textContent = is100 ? 'total : 100 %' : `total : ${fmt(t)} % · les pourcentages sont ramenés à 100 %`;
      hint.classList.toggle('warn', !is100);
    }
    // conditions où la matière compte et où tous les CC sont là : son bloc DS, la moyenne
    const late = [(myDS(r.b) || {}).p, all].filter(p => p && p.phase === 2), inR = late.some(p => p.inR(r)), avg = ccAvg(r);
    const m = avg == null || inR ? null : rated(r, num(r.ra));
    c.innerHTML = m == null ? '' : `<span class="tag ${late.length && m < 10 ? 'p' : ''}">= ${fmt(m)}</span>`;
    const sc = el.querySelector('[data-act=sc]');
    if (sc) sc.hidden = !inR && !ok(num(r.ra));
    if (bt) {
      bt.hidden = avg == null || ok(num(r.ra)) || !late.some(p => !isOk(p));
      bt.setAttribute('aria-pressed', inR);
      bt.textContent = inR ? '✓ rattrapage' : 'rattrapage ?';
    }
  });
  // carte résultat : la condition la plus serrée (pas remplie, note à viser la plus haute)
  const X = G.filter(x => x.p.E).reduce((w, x) => (!w || score(x.p) > score(w.p) ? x : w), null), R = X && X.p;
  // nom d'une condition : « bloc DS », « bloc DS · S6 » en mode annuel, « moyenne du semestre / de l'année »
  const period = ann ? 'de l’année' : 'du semestre', mean = X && X.k === '*';
  const name = !X ? '' : mean ? 'moyenne ' + period : `bloc ${BI(X.k).code}${ann ? ' · ' + X.sem : ''}`;
  const the = (mean ? 'la ' : 'le ') + name, ep = R ? epl(R) : '', where = mean ? period : 'de ce bloc';
  let s = '', big = '–', sub = '', lbl = `${name} · note à viser ${ep}`;   // s : couleur de la carte selon l'effort
  if (!R) { s = 'done'; lbl = 'note à viser'; sub = rows().length ? 'toutes les matières sont déjà validées.' : 'ajoute tes matières et leurs ects pour commencer.'; }
  else if (done) {
    s = 'ok'; lbl = ann ? 'année' : 'semestre'; big = 'validé';
    sub = (G.length > 1 ? `le bloc disciplinaire a 10${ann ? ' dans les deux semestres' : ''} et la ` : 'la ') + `moyenne ${period}`
      + (G.length > 1 ? ' aussi' : ' est à 10') + (all.phase === 2 ? ', pas besoin de rattrapage.' : '.');
  }
  else if (R.need == null) { s = 'no'; lbl = name + ' · après les CC'; big = fmt(R.fin) + '<small>/20</small>'; sub = `il manque ${fmt(10 - R.fin)} point(s) ${(mean ? 'à la ' : 'au ') + name}. appuie sur « rattrapage ? » pour les matières que tu passes au rattrapage.`; }
  else if (R.need <= 0) { s = 'ok'; big = '0<small>/20</small>'; sub = `même avec 0 ${ep}, ${ann ? 'l’année est validée' : 'le semestre est validé'}.`; }
  else if (R.need > 20) {
    s = 'no'; big = '&gt;20';
    sub = R.phase === 1 ? `même avec 20 ${ep}, ${the} plafonne à ${fmt(R.f(20))}. il restera le rattrapage.`
      : `même avec 20 au rattrapage sur ces ${R.n} matière(s), ${the} plafonne à ${fmt(R.f(20))}. ajoute des matières à repasser.`;
  } else {
    const n = ceil(R.need);
    s = n <= 10 ? '' : n <= 14 ? 'mid' : 'hard';
    big = fmt(n) + '<small>/20</small>';
    sub = (R.phase === 1 ? (R.n === 1 ? `sur la dernière épreuve ${where}` : `sur chacune des ${R.n} épreuves qui restent ${where}`)
      : R.n === 1 ? `au rattrapage de la matière repassée ${where}` : `sur chacune des ${R.n} matières repassées ${where}`)
      + (mean ? `, pour que ${the} soit à 10. les blocs se compensent entre eux.` : ', pour qu’il ait 10 : le bloc disciplinaire n’est pas compensable.');
  }
  if (R && annualOn() && !ann) sub += ' (la compensation annuelle n’aide pas ici : calcul sur le semestre seul.)';
  const card = $('card');
  card.dataset.s = s;
  $('lbl').textContent = lbl;
  $('big').innerHTML = big;
  $('big').classList.toggle('long', big.replace(/<small>.*$/, '').length > 4);   // 3 décimales : chiffre plus petit
  $('sub').textContent = sub;
  // sous le grand chiffre : les conditions (blocs DS, moyenne), puis les autres blocs du semestre, compensables
  const line = (code, col, p, st) => `<div><span class="bk" style="--c:${col}">${esc(code)}</span><span class="bm">${p.cur != null ? 'moyenne ' + fmt(p.cur) : p.E ? 'pas encore de note' : 'matières acquises'}</span><span class="bs">${st}</span></div>`;
  $('bl').innerHTML = !rows().length ? '' : G.map(x => (x.k === '*' ? line(ann ? 'année' : 'sem.', '#fff', x.p, short(x.p))
    : line(BI(x.k).code + (ann ? ' ' + x.sem : ''), BI(x.k).col, x.p, x.p.valid ? 'validé' : short(x.p)))).join('')
    + ord.filter(k => !isDS(k) && perS[k]).map(k => line(BI(k).code, BI(k).col, perS[k], perS[k].E ? 'compensable' : 'acquis')).join('');
}

/* ---------- 6. sauvegarde par code, thème ---------- */

/* code court : lettres et chiffres seulement, 2 derniers caractères de contrôle.
 * les données sont une suite de [valeur, nombre de valeurs possibles], tassée en un seul grand nombre écrit en base 62.
 * un semestre = l'empreinte de sa maquette (licence, semestre, noms) puis les notes dans l'ordre des matières :
 * si les noms ou l'ordre changent ensuite, le semestre est refusé plutôt que de mélanger les notes.
 * les matières sans saisie et les notes d'exemple ne sont pas gardées */
const AL = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const fnv = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h; };
const ctrl = s => { const h = fnv(s) % 3844; return AL[Math.floor(h / 62)] + AL[h % 62]; };
const PRINTS = 62 ** 3, MAXROWS = 128;
// empreinte d'une maquette ; accents, majuscules et ponctuation n'y changent rien
const finger = (lic, sem) => fnv(lic + sem + LIC[lic].P[sem][1].map(x => '|' + x[1].toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')).join('')) % PRINTS;
const RT = [null, true, false], SC = [undefined, 'max', 'half'];

// écriture : chaque fonction ajoute ses [valeur, base] à out
function wText(out, s) {
  const b = unescape(encodeURIComponent(String(s).slice(0, 900)));
  out.push([b.length, 3844], ...[...b].map(c => [c.charCodeAt(0), 256]));
}
// note : 0 à 40 = demi-points, 41 = vide, 42 = centièmes, 43 = texte
function wNote(out, v) {
  const s = String(v ?? '').trim(), x = dec(s), c = Math.round(x * 100);
  if (!s) out.push([41, 44]);
  else if (x <= 20 && Number.isInteger(x * 2)) out.push([x * 2, 44]);
  else if (x <= 20 && Math.abs(c - x * 100) < 1e-6) out.push([42, 44], [c, 2001]);
  else { out.push([43, 44]); wText(out, s); }
}
// pourcentage : dixièmes, 1001 = vide, 1002 = texte
function wPct(out, v) {
  const s = String(v ?? '').trim(), x = dec(s), c = Math.round(x * 10);
  if (!s) out.push([1001, 1003]);
  else if (x <= 100 && Math.abs(c - x * 10) < 1e-6) out.push([c, 1003]);
  else { out.push([1002, 1003]); wText(out, s); }
}
// ce qu'il faut garder d'une matière, et sa forme : 0 notes seules, 1 notes et rattrapage, 2 complète, 3 rien
function pack(r) {
  const cc = r.ex ? [] : (r.cc || []).slice(0, MAXCC), ra = r.ex ? '' : String(r.ra ?? '').trim();
  while (cc.length && !String(cc[cc.length - 1] ?? '').trim()) cc.pop();
  const a = Math.max(0, RT.indexOf(r.rt)) + 3 * Math.max(0, SC.indexOf(r.sc)) + (r.pw ? 9 : 0), b = (r.oc ? 1 : 0) + 2 * (r.k || 0);
  return { cc, ra, a, b, kind: r.va || a || b || cc.length > S.ncc ? 2 : ra ? 1 : cc.length ? 0 : 3 };
}
function wRow(out, r, p) {
  if (p.kind === 3) return;
  if (p.kind < 2) {
    for (let j = 0; j < S.ncc; j++) wNote(out, p.cc[j]);
    if (p.kind === 1) wNote(out, p.ra);
    return;
  }
  out.push([p.cc.length, 7], [r.va ? 1 : 0, 2], [p.ra ? 1 : 0, 2], [p.a, 18], [p.b, 14]);
  p.cc.forEach(x => wNote(out, x));
  if (p.ra) wNote(out, p.ra);
  if (r.oc) wText(out, r.oc);
  if (r.pw) { const w = (r.w || []).slice(0, MAXCC); out.push([w.length, 7]); w.forEach(x => wPct(out, x)); }
}
function saveCode() {
  const out = [[S.ncc - 1, MAXCC], [S.annual ? 1 : 0, 2], [S.rule === 'half' ? 1 : 0, 2]];
  for (const [key, list] of Object.entries(S.data)) {
    const [lic, sem] = key.split(':'), pre = LIC[lic]?.P?.[sem]?.[1], rs = list.slice(0, MAXROWS - 1), ps = rs.map(pack);
    if (!pre) continue;
    const at = rs.map((r, i) => { const same = x => x && x[0] === r.b && x[1] === r.n && String(x[2]) === String(r.e); return same(pre[i]) ? i : pre.findIndex(same); });
    const mod = S.mod[key] || rs.length !== pre.length || at.some((x, i) => x !== i);
    if (!mod && ps.every(p => p.kind === 3)) continue;
    const plain = ps.every(p => p.kind === 0);   // cas courant : pas besoin d'écrire la forme de chaque matière
    out.push([1, 2], [finger(lic, sem), PRINTS], [pre.length, MAXROWS], [mod ? 1 : 0, 2], [plain ? 1 : 0, 2]);
    if (mod) out.push([rs.length, MAXROWS]);
    rs.forEach((r, i) => {
      if (mod) {                                 // place dans la maquette, ou matière de l'étudiant en toutes lettres
        out.push([at[i] < 0 ? pre.length : at[i], pre.length + 1]);
        if (at[i] < 0) { wText(out, r.b); wText(out, r.n); wText(out, r.e); }
      }
      if (!plain) out.push([ps[i].kind, 4]);
      wRow(out, r, ps[i]);
    });
  }
  let n = 0n, s = '';
  for (const [v, base] of out.reverse()) n = n * BigInt(base) + BigInt(v);
  for (; n; n /= 62n) s = AL[Number(n % 62n)] + s;
  return s + ctrl(s);
}
const ioFill = () => { $('ioOut').value = saveCode(); $('ioMsg').textContent = ''; };

// lit un code court ; lance une erreur s'il est abîmé. lost : semestres dont la maquette a changé depuis
function readShort(code) {
  const body = code.slice(0, -2);
  if (!/^[0-9A-Za-z]{2,}$/.test(code) || ctrl(body) !== code.slice(-2)) throw new Error('code abîmé');
  let n = 0n;
  for (const c of body) n = n * 62n + BigInt(AL.indexOf(c));
  const int = base => { const v = Number(n % BigInt(base)); n /= BigInt(base); return v; };
  const times = (k, f) => Array.from({ length: k }, () => f());
  const text = () => decodeURIComponent(escape(times(int(3844), () => String.fromCharCode(int(256))).join('')));
  const note = () => { const c = int(44); return c <= 40 ? fmt(c / 2) : c === 41 ? '' : c === 42 ? fmt(int(2001) / 100) : text(); };
  const pct = () => { const c = int(1003); return c <= 1000 ? fmt(c / 10) : c === 1001 ? '' : text(); };
  const ncc = int(MAXCC) + 1, annual = !!int(2), rule = int(2) ? 'half' : 'max';
  const row = kind => {
    const r = { cc: [], ra: '', rt: null, va: false };
    if (kind < 2) { r.cc = times(ncc, note); while (r.cc.length && !r.cc[r.cc.length - 1]) r.cc.pop(); if (kind) r.ra = note(); }
    if (kind !== 2) return r;
    const len = int(7), va = int(2), ra = int(2), a = int(18), b = int(14), sc = SC[Math.floor(a / 3) % 3], k = b >> 1;
    Object.assign(r, { cc: times(len, note), ra: ra ? note() : '', rt: RT[a % 3], va: !!va });
    if (sc) r.sc = sc;
    if (k) r.k = k;
    if (b & 1) r.oc = text();
    if (a >= 9) { r.pw = true; const w = times(int(7), pct); if (w.length) r.w = w; }
    return r;
  };
  const sems = Object.keys(LIC).flatMap(lic => Object.keys(LIC[lic].P).map(sem => [lic, sem])), data = {}, mod = {};
  let lost = 0;
  while (int(2)) {
    const id = int(PRINTS), total = int(MAXROWS), isMod = int(2), plain = int(2);
    const items = times(isMod ? int(MAXROWS) : total, () => {
      const i = isMod ? int(total + 1) : 0, own = isMod && i === total ? { b: text(), n: text(), e: text() } : null;
      return { i, own, r: row(plain ? 0 : int(4)) };
    });
    const [lic, sem] = sems.find(([l, s]) => LIC[l].P[s][1].length === total && finger(l, s) === id) || [];
    if (!lic) { lost++; continue; }
    const base = fresh(sem, lic), key = lic + ':' + sem;
    data[key] = items.map(({ i, own, r }, j) => (own ? { ...r, ...own } : { ...base[isMod ? i : j], ...r }));
    if (isMod) mod[key] = true;
  }
  if (n) throw new Error('code trop long');
  return { data, mod, rule, annual, ncc, lost };
}

// lit un code collé par l'utilisateur ; renvoie des données propres, ou null si le code est abîmé.
// rien n'est modifié tant que tout le code n'a pas été vérifié (sinon un code faux effacerait les notes)
function readSave(code) {
  const c = String(code).replace(/\s+/g, '');
  let o;
  try { return readShort(c); } catch (e) { /* pas un code court */ }
  // anciens codes : « tupasse: » + JSON en base64
  try { o = JSON.parse(decodeURIComponent(escape(atob(c.replace(/^tupasse:/, ''))))); }
  catch (e) { return null; }
  if (!o || !o.data || typeof o.data !== 'object' || Array.isArray(o.data)) return null;
  const str = x => (x == null ? '' : String(x));
  const strs = a => (Array.isArray(a) ? a.slice(0, MAXCC).map(str) : undefined);
  const data = {};
  for (const [key, list] of Object.entries(o.data)) {
    if (!/^[\w-]+:S\d$/.test(key) || !Array.isArray(list)) return null;
    data[key] = [];
    for (const r of list) {
      if (!r || typeof r !== 'object' || typeof r.b !== 'string' || typeof r.n !== 'string') return null;
      const row = { b: r.b, n: r.n, e: str(r.e), cc: strs(r.cc) || [str(r.c1), str(r.c2)], ra: str(r.ra),
        rt: typeof r.rt === 'boolean' ? r.rt : null, va: !!r.va };
      if (Number.isInteger(r.k) && r.k >= 1 && r.k <= MAXCC) row.k = r.k;
      if (Array.isArray(r.w)) row.w = strs(r.w);
      if (r.pw) row.pw = true;
      if (r.ex === true) row.ex = true;
      if (r.sc === 'max' || r.sc === 'half') row.sc = r.sc;
      if (Array.isArray(r.o)) row.o = r.o.map(str);
      if (r.oc != null) row.oc = str(r.oc);
      data[key].push(row);
    }
  }
  return {
    data,
    rule: typeof o.rule === 'string' ? o.rule : 'max',   // ramenée à une règle connue par migrate()
    ncc: Number.isInteger(o.ncc) && o.ncc >= 1 && o.ncc <= MAXCC ? o.ncc : 2,
    annual: !!o.annual,
    mod: o.mod && typeof o.mod === 'object' ? Object.fromEntries(Object.keys(data).filter(k => o.mod[k] === true).map(k => [k, true])) : undefined,
  };
}

// thème : auto (suit le téléphone), clair, sombre ; mémorisé dans le navigateur
const THEMES = ['auto', 'clair', 'sombre'], TV = { clair: 'light', sombre: 'dark' };
let theme = 'auto';
try { theme = { light: 'clair', dark: 'sombre' }[localStorage.getItem('tupasse-theme')] || 'auto'; } catch (e) { /* pas de stockage */ }
function applyTheme() {
  if (TV[theme]) document.documentElement.dataset.theme = TV[theme]; else delete document.documentElement.dataset.theme;
  $('themeBtn').textContent = 'thème : ' + theme;
  try { if (TV[theme]) localStorage.setItem('tupasse-theme', TV[theme]); else localStorage.removeItem('tupasse-theme'); } catch (e) { /* pas de stockage */ }
}

/* ---------- 7. événements ---------- */

// un seul écouteur pour tous les boutons ; à la fin : enregistrer puis tout redessiner
document.addEventListener('click', e => {
  const t = e.target.closest('button');
  if (!t) return;
  // actions qui ne touchent pas aux notes
  if (t.dataset.go) { pick = t.dataset.go; welcome(); $('semGrid').querySelector('[aria-checked=true]').focus(); return; }
  if (t.id === 'themeBtn') { theme = THEMES[(THEMES.indexOf(theme) + 1) % 3]; applyTheme(); return; }
  if (t.id === 'ioBtn') { const o = $('io').hidden; $('io').hidden = !o; t.setAttribute('aria-expanded', o); if (o) ioFill(); return; }
  if (t.id === 'ioCopy') {
    navigator.clipboard.writeText($('ioOut').value).then(
      () => { $('ioMsg').textContent = 'code copié ✓'; },
      () => { $('ioOut').select(); $('ioMsg').textContent = 'sélectionne le code et copie-le (Ctrl/Cmd + C).'; });
    return;
  }
  if (t.id === 'ioLoad') {
    const { lost, ...o } = readSave($('ioIn').value) || {};
    if (!o.data) { $('ioMsg').textContent = 'ce code ne marche pas : vérifie que tu l’as copié en entier.'; return; }
    const gone = lost ? `${lost} semestre(s) du code ne peuvent pas être lus : leur maquette a changé depuis.` : '';
    if (lost && !Object.keys(o.data).length) { $('ioMsg').textContent = gone + ' tes notes n’ont pas changé.'; return; }
    if ((gone || Object.values(S.data).flat().some(noted)) && !confirm(`${gone} remplacer toutes les notes enregistrées dans ce navigateur ?`.trim())) return;
    Object.assign(S, o);
    migrate(); save(); render(); ioFill();
    $('ioIn').value = ''; $('ioMsg').textContent = 'notes restaurées ✓ ' + gone;
    return;
  }
  // actions qui changent l'état
  if (t.id === 'calcBtn') { if (!pick) return; S.sem = pick; view = 'app'; S.edit = !rows().length; window.scrollTo(0, 0); }
  else if (t.id === 'licBtn') { view = 'welcome'; licPicked = true; pick = null; window.scrollTo(0, 0); }   // on garde la licence, on re-choisit le semestre
  else if (t.dataset.rule) S.rule = t.dataset.rule;
  else if (t.dataset.ann) S.annual = t.dataset.ann === '1';
  else if (t.id === 'nccMinus' || t.id === 'nccPlus') S.ncc = Math.min(MAXCC, Math.max(1, S.ncc + (t.id === 'nccPlus' ? 1 : -1)));
  else if (t.id === 'editBtn') S.edit = !S.edit;
  else if (t.id === 'clearBtn') {
    if (rows().some(noted) && !confirm('vider toutes les notes de ce semestre ?')) return;
    rows().forEach(r => { r.cc = []; r.ra = ''; r.rt = null; delete r.ex; });
  }
  else if (t.dataset.act) {
    const a = t.dataset.act, row = t.closest('[data-i]'), r = row ? rows()[+row.dataset.i] : null;
    if (a === 'rt') r.rt = t.getAttribute('aria-pressed') !== 'true';
    else if (a === 'sc') r.sc = scOf(r) === 'half' ? 'max' : 'half';
    else if (a === 'pw') { r.pw = !r.pw; if (!r.pw) delete r.w; }      // décocher « % » = retour aux parts égales
    else if (a === 'va') r.va = !r.va;
    else if (a === 'del') {
      if (noted(r) && !confirm(`supprimer « ${r.n} » et ses notes ?`)) return;
      rows().splice(+row.dataset.i, 1); S.mod[dkey()] = true;
    }
    else if (a === 'add') { S.mod[dkey()] = true; rows().push({ b: t.closest('[data-b]').dataset.b, n: 'nouvelle matière', e: 2, cc: [], ra: '', rt: null, va: false }); }
    else if (a === 'reset') {
      const x = sync(dkey());
      if (!confirm('remettre la maquette d’origine ? ' + (x.lost ? 'les notes des matières qui n’y sont pas seront effacées.' : 'tes notes sont gardées.'))) return;
      S.data[dkey()] = x.rows; delete S.mod[dkey()];
    }
    else return;
  } else return;
  save();
  render();
});

// saisies dans la liste des matières : on enregistre et on recalcule sans redessiner (le curseur reste en place)
function onField(e) {
  const el = e.target, row = el.closest('[data-i]'), f = el.dataset.f;
  if (!row || !f) return;
  const r = rows()[+row.dataset.i], j = +el.dataset.j;
  const setAt = (key, v) => { const a = (r[key] || []).slice(); while (a.length <= j) a.push(''); a[j] = v; r[key] = a; };
  if (f === 'cc' || f === 'ra') delete r.ex;
  if (f === 'cc') setAt('cc', el.value);
  else if (f === 'w') setAt('w', el.value);
  else if (f === 'k') { r.k = +el.value; delete r.w; save(); render(); return; }   // autre nombre de CC : nouvelles cases
  else if (f === 'oc') { r.oc = el.value; save(); return; }                       // l'option ne change pas le calcul
  else {
    r[f] = el.value;
    if (f === 'n' || f === 'e') S.mod[dkey()] = true;
  }
  check(el);
  save();
  update();
}
$('list').addEventListener('input', onField);
$('licSel').addEventListener('change', e => { S.lic = e.target.value; licPicked = true; pick = null; save(); welcome(); });
applyTheme();
render();
