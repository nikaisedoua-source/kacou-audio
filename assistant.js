'use strict';
// L'assistant : il lit le texte, range les espaces, propose de fermer une parenthèse et montre les noms à bien prononcer.
// Il ne touche à aucun mot ni à aucune ponctuation. Tout se fait sur l'appareil, sans crédit.
const trouves = (re, t) => [...t.matchAll(re)].map(m => m[0]);
const serre = t => t.replace(/\s+/g, '');
const debutDe = l => l.slice(0, 6).join(', ') + (l.length > 6 ? '…' : '');

/// Ajoute seulement le signe qui manque, à la fin de la phrase. Rien s'il n'y a rien à fermer, ou si ce n'est pas clair.
function fermerParenthese(t) {
  const c = [...t], pile = [];
  for (const [i, x] of c.entries()) { if (x === '(' || x === '[') pile.push(i); else if (x === ')' || x === ']') { const o = pile.pop(); if (o == null || c[o] !== (x === ')' ? '(' : '[')) return null; } }
  if (pile.length !== 1) return null;
  const o = pile[0], borne = i => c[i] === '\n' || '.!?…'.includes(c[i]) && (i + 1 === c.length || /\s/.test(c[i + 1]));
  let f = o + 1; while (f < c.length && !borne(f)) f++;
  while (f > o + 1 && /\s/.test(c[f - 1])) f--;
  if (f <= o + 1 || c.slice(o + 1).some(x => '()[]'.includes(x))) return null;
  const signe = c[o] === '(' ? ')' : ']';
  return { texte: c.slice(0, f).join('') + signe + c.slice(f).join(''), debut: f - o > 60 ? '… ' + c.slice(f - 50, f).join('') : c.slice(o, f).join(''), fin: signe };
}
function parentheses(doc) {
  return doc.unites.flatMap((u, k) => {
    const x = fermerParenthese(u.t), p = /[()[\]]/.exec(doc.unites[k + 1]?.t || '')?.[0];
    return !x || p === ')' || p === ']' ? [] : [{ ...x, avant: u.t, nom: nomUnite(doc, k) }];
  });
}
const nomUnite = (doc, k) => doc.vrai ? T('verset %lld', doc.unites[k].n) : T('paragraphe %lld', k + 1);

/// Les noms propres, du plus fréquent au plus rare : c'est là que la voix se trompe le plus.
function nomsPropres(t) {
  const n = new Map();
  if (code(etat.langue) !== 'de') {                      // en allemand, tous les noms communs ont une majuscule
    const petits = new Set(trouves(/(?<![\p{L}\p{M}])\p{Ll}[\p{L}\p{M}'’-]+/gu, t));
    for (const x of trouves(/(?<=[\p{Ll}\p{M},;] )\p{Lu}[\p{Ll}\p{M}][\p{L}\p{M}'’-]*/gu, t)) { const y = x.replace(/['’-]+$/, ''); if (!petits.has(y.toLowerCase())) n.set(y, (n.get(y) || 0) + 1); }
  }
  const kc = trouves(/(?<![\p{L}\p{Nd}])Kc\./gu, t).length; if (kc) { n.delete('Kc'); n.set('Kc.', kc); }
  const connus = new Set(etat.mots.filter(m => m.par).flatMap(m => [m.de.trim(), m.par.trim()])), bons = new Set(etat.nomsBons);
  return [...n].filter(([k]) => !connus.has(k) && !bons.has(k)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(x => x[0]);
}

const PETITS = Object.fromEntries(Object.entries({
  af: 'die van het nie en in is wat vir dat hy sy ek jy hulle ons om te met sal was aan daar maar ook as julle sê op uit hierdie',
  nl: 'de het een van en in is niet dat zijn ik je hij zij wij met voor op te die maar ook aan als wat er zou deze',
  de: 'der die das und ist nicht ein eine ich du er sie wir ihr mit für auf zu dass dem den von im auch als wie aber es war sind',
  fr: 'le la les de des du et est que qui dans un une pas pour je vous il elle nous sur avec ce cette ne au aux par mais son sa ses',
  en: 'the and of to is that you he was for are with his they this not but have from be it in a i we',
  es: 'el la los las de que y en un una no es por con para se su lo como pero más yo él del al sus está',
  pt: 'o a os as de que e em um uma não é por com para se seu do da no na mas eu ele dos das ao está são',
  it: 'il la di che e un una non è per con si lo gli del della sono ma anche come nel' }).map(([k, v]) => [k, new Set(v.split(' '))]));
const motsDe = t => t.toLowerCase().match(/\p{L}+/gu) || [], part = (m, l) => m.length ? m.filter(x => PETITS[l].has(x)).length / m.length : 0;
/// La langue que le texte semble avoir, si elle est bien plus proche que celle de la lecture. Muet pour une langue inconnue.
function autreLangue(t, propre) {
  const m = motsDe(t); if (m.length < 8 || !PETITS[propre]) return '';
  const l = Object.keys(PETITS).sort((a, b) => part(m, b) - part(m, a))[0];
  return l !== propre && part(m, l) >= .22 && part(m, propre) < part(m, l) / 2 ? l : '';
}
const PERMIS = new Set('nous vous die der das dat had that sie wie baie gou kort amen heilig holy saint santo'.split(' '));

function diagnostic(brut, doc) {
  const d = { corrections: [], regards: [], bons: [], noms: [] }, t = nettoyer(brut), propre = code(etat.langue), U = doc.unites.map((u, k) => ({ nom: nomUnite(doc, k), t: u.t }));
  const regard = (titre, l, n = l.length) => { if (n) d.regards.push({ titre, detail: debutDe(l) }); };
  const coupures = trouves(/(?<=[\p{L}\p{Nd},;])[ \t]*\n+[ \t]*(?=\p{Ll})/gu, t).length, blancs = trouves(/[ \t]{2,}|[ \t]+\n|\n{4,}/g, t).length;
  if (coupures > 1 && !etat.regles.includes('recoller')) d.corrections.push({ id: 'recoller', n: coupures });
  if (blancs && !etat.regles.includes('espaces')) d.corrections.push({ id: 'espaces', n: blancs });
  // La promesse : aucun mot ni aucune ponctuation changés, sauf la lecture choisie dans le dictionnaire.
  const touches = U.filter(u => serre(preparer(u.t, [])) !== serre(nettoyer(u.t)));
  regard(T('Vos réglages de Diction changent le texte écrit.'), touches.map(u => u.nom));
  const l = autreLangue(t, propre);
  if (l) d.regards.push({ titre: T('Ce texte semble être en %@, mais votre profil est en %@.', nomLangue(l).toLowerCase(), nomLangue(propre).toLowerCase()), detail: '' });
  else regard(T('Des passages semblent écrits dans une autre langue.'), U.flatMap(u => { const x = u.t.length >= 50 && autreLangue(u.t, propre); return x ? [`${u.nom} (${nomLangue(x).toLowerCase()})`] : []; }));
  regard(T('Des versets manquent dans le texte.'), doc.manque);
  const vus = new Map(), jumeaux = [];
  for (const u of U) { const k = u.t.replace(/\s+/g, ' ').trim().toLowerCase(); if (k.length >= 40) vus.has(k) ? jumeaux.push(vus.get(k) + ' = ' + u.nom) : vus.set(k, u.nom); }
  regard(T('Le même texte est écrit deux fois : il serait payé deux fois.'), jumeaux);
  regard(T("Une parenthèse ou un guillemet n'est pas fermé."), U.filter(u => ['()', '[]', '«»', '“”'].some(p => u.t.split(p[0]).length !== u.t.split(p[1]).length)).map(u => u.nom));
  regard(T('Un mot est écrit deux fois de suite.'), [...new Set(U.flatMap(u => trouves(/(?<![\p{L}\p{M}'’])(\p{L}{3,}) \1(?![\p{L}\p{M}'’])/gu, u.t)).filter(x => !PERMIS.has(x.split(' ')[0].toLowerCase())))].map(x => `« ${x} »`));
  const ch = [...new Set(U.flatMap(u => preparer(u.t).match(/\S*\p{Nd}\S*/gu) || []).map(x => x.replace(/^\p{P}+|\p{P}+$/gu, '')))];
  regard(T('Des chiffres seront lus tels quels.'), ch);
  d.noms = nomsPropres(U.map(u => u.t).join('\n'));
  if (!touches.length) d.bons.push(T('Mots et ponctuation gardés'));
  if (doc.vrai && !doc.manque.length) d.bons.push(T('Versets %@ à %@ : aucun ne manque', doc.unites[0].n, doc.unites.at(-1).n));
  if (!jumeaux.length) d.bons.push(T('Aucun texte en double'));
  if (!ch.length) d.bons.push(T('Aucun chiffre à lire'));
  return d;
}

/// Le panneau de l'assistant, dans la page Texte.
function PanneauAssistant(brut, doc) {
  const d = diagnostic(brut, doc), ps = parentheses(doc.origine), tous = vivant.tousNoms, noms = tous ? d.noms : d.noms.slice(0, 24);
  const fixer = (p, v) => { v == null ? delete etat.reponses[p.avant] : etat.reponses[p.avant] = v; sauver(); peindre(); };
  return P(T("L'assistant peut ranger ce texte"), h('p', { className: 'n' }, '🔒 ' + T('Seuls les espaces et les parenthèses oubliées sont corrigés. Vos mots et votre ponctuation ne changent jamais.')),
    d.corrections.length > 0 && h('div', { className: 'l' }, h('div', { className: 'e' }, d.corrections.map(c => h('div', {}, T(REGLES.find(r => r[0] === c.id)[1]), ' ', h('small', {}, '× ' + c.n)))), Bt(T('Tout préparer'), () => { for (const c of d.corrections) etat.regles.push(c.id); sauver(); peindre(); }, 'o')),
    ps.length > 0 && [h('h3', { className: 'h' }, T('Parenthèses à fermer : à vous de dire oui ou non')), ps.map(p => { const r = etat.reponses[p.avant]; return h('div', { className: 'l' }, h('div', { className: 'e' }, h('small', {}, p.nom), h('br'), p.debut, h('b', { className: r === false ? 'n' : 'ajout' }, p.fin)),
      r == null ? [Bt(T('Refuser'), () => fixer(p, false)), Bt(T('Accepter'), () => fixer(p, true), 'o')] : [h('span', { className: r ? 'ok' : 'n' }, T(r ? 'acceptée' : 'refusée')), Bt(T("Changer d'avis"), () => fixer(p, null))]); })],
    d.noms.length > 0 && [h('div', { className: 'l', style: 'margin-top:14px' }, h('h3', { className: 'h e' }, T('Noms à bien prononcer')), Bt(T('Essayer ces noms avec ma voix'), () => essayerNoms(d.noms.slice(0, 30)), '', vivant.occupe || !cle(S().id)), Bt(T('Tous sont bons'), () => nomsBons(d.noms))),
      h('div', { className: 'puces' }, noms.map(n => h('button', { type: 'button', className: 'puce', onclick: () => choisirNom(n) }, n))),
      d.noms.length > 24 && h('p', {}, h('button', { type: 'button', className: 'puce', 'aria-expanded': String(!!tous), onclick: () => { vivant.tousNoms = !tous; peindre(); } }, tous ? T('Montrer moins de noms') : T('Montrer les %lld noms', d.noms.length)))],
    d.regards.length > 0 && [h('h3', { className: 'h' }, T("À regarder vous-même : rien n'est changé")), d.regards.map(r => h('p', { className: 'regard' }, r.titre, r.detail && h('br'), r.detail && h('small', { className: 'n' }, r.detail)))],
    d.bons.length > 0 && h('p', { className: 'ok bons' }, d.bons.map(b => h('span', {}, '✓ ' + b))));
}
const nomsBons = l => { etat.nomsBons = [...new Set([...etat.nomsBons, ...l])]; sauver(); peindre(); };
function reglerNom(n, lu) { if (lu) { const m = { de: n, par: lu }; n.endsWith('.') ? etat.mots.unshift(m) : etat.mots.push(m); } else etat.mots.push({ de: n, par: '' }); sauver(); peindre(); }
const voixGratuite = () => window.speechSynthesis?.getVoices().find(v => code(v.lang) === code(etat.langue) && v.localService);
/// Une petite fenêtre avec un choix par ligne.
function choix(titre, l) { const d = h('dialog', {}, h('h2', {}, titre), h('div', { className: 'choix' }, l.filter(Boolean).map(([n, f, c]) => Bt(n, () => { d.close(); f(); }, c))), h('p', {}, Bt(T('Annuler'), () => d.close()))); d.onclose = () => d.remove(); document.body.append(d); d.showModal(); }
function choisirNom(n) {
  const lu = { Kacou: 'Kakou', 'Kc.': 'Kacou ' }[n], v = voixGratuite();
  choix(n, [lu && [T('Lire « %@ »', lu.trim()), () => reglerNom(n, lu), 'o'], v && [T('Écouter gratuitement'), () => { const u = new SpeechSynthesisUtterance(n); u.voice = v; u.lang = v.lang; speechSynthesis.speak(u); }],
    [T('La prononciation est bonne'), () => nomsBons([n])], [T('Écrire comment le lire…'), () => { reglerNom(n, ''); setTimeout(() => { const x = [...document.querySelectorAll('.dico input')].at(-1); x?.scrollIntoView({ block: 'center' }); x?.focus(); }, 80); }]]);
}
/// Un seul petit audio avec tous les noms, avec la vraie voix. Le prix est annoncé avant.
async function essayerNoms(l) {
  const s = S(), m = modele(), t = preparer(l.map(x => x.endsWith('.') ? x : x + '.').join(' ')); if (!m || !reg(s.id).voix) return aller('voix');
  if (!gratuit() && !await demander(T('Essayer ces noms avec ma voix'), t + '\n\n' + T('Jamais plus de') + ' ' + nb(s.pire(t, m)) + ' ' + T(s.unite), T('Écouter'))) return;
  vivant.accepte = null; vivant.engage = 0; vivant.refus = '';
  try { let a; await seul(async () => { a = await payer('Essai', t); }); await jouer(URL.createObjectURL(new Blob([a.octets], { type: MIME[a.ext] }))); } catch (e) { vivant.refus = e.message; }
  peindre();
}

// ---------- Plusieurs documents à la fois
const TITRE = /^.{1,40}?\p{Nd}+(?=\s*[:：])/u;
async function recevoirFichiers(l) { vivant.file = [...(vivant.file || []), ...l]; vivant.refus = ''; if (!etat.brouillon.trim()) await documentSuivant(); else if (l.length === 1) { etat.brouillon = ''; vivant.file = [...l]; await documentSuivant(); } peindre(); }
async function documentSuivant() {
  const rates = [];
  while (vivant.file?.length) {
    const f = vivant.file.shift();
    try { const t = await lireFichier(f); if (!t.trim()) throw 0; etat.brouillon = t; if (!vivant.nomTape) etat.nom = cassette(TITRE.exec(nettoyer(t).split('\n').find(x => x.trim())?.trim() || '')?.[0] || f.name.replace(/\.[^.]+$/, '')); vivant.nomTape = false; break; } catch { rates.push(f.name); }
  }
  if (rates.length) vivant.refus = T('Documents impossibles à lire : %@', rates.join(', ')); sauver();
}
function ajouterPistes(x) { etat.pistes.push(...x.pistes); for (const u of x.doc.origine.unites) delete etat.reponses[u.t]; etat.brouillon = ''; vivant.nomTape = false; sauver(); }
async function ajouterEtSuivre(x, tous) {
  ajouterPistes(x); const r = [];
  while (vivant.file?.length) { await documentSuivant(); if (vivant.refus) r.push(vivant.refus); vivant.refus = ''; if (!tous || !etat.brouillon.trim()) break; ajouterPistes(pistes(etat.brouillon, etat.nom.trim() || T('Texte'))); }
  if (!etat.brouillon.trim()) aller('studio'); vivant.refus = r.join('\n'); peindre(); scrollTo(0, 0);
}

// ---------- Le dictionnaire partagé : les mots reçus ne sont que des propositions
const dictionnaireEnTexte = () => etat.mots.filter(m => m.de && m.par).map(m => `${m.de} = ${m.par}`).join('\n') + '\n';
function motsRecus(t) {
  const vus = new Set();
  return t.split(/\r?\n/).flatMap(l => {
    const s = [' = ', '\t', ';', '=', ','].find(x => l.includes(x)); if (!s) return [];
    const i = l.indexOf(s), de = l.slice(0, i).trim().replace(/^\uFEFF/, ''); let par = l.slice(i + s.length).trim(); if (de.endsWith('.') && par && l.endsWith(' ')) par += ' ';
    const a = etat.mots.find(m => m.de === de)?.par; if (!de || !par || vus.has(de) || a === par) return []; vus.add(de); return [{ de, par, a, oui: null }];
  });
}
function recevoirMots(t) {
  const l = motsRecus(t); if (!l.length) { vivant.refus = T('Aucun mot nouveau.'); return peindre(); }
  const d = h('dialog', { style: 'max-width:600px' }), dessin = () => { const n = l.filter(x => x.oui).length; d.replaceChildren(h('h2', {}, T('Mots reçus')), h('p', { className: 'n' }, T("Rien n'entre dans votre dictionnaire sans votre accord. Le texte écrit ne change pas : seule la voix lit le mot autrement.")),
    h('div', { className: 'l' }, h('span', { className: 'e' }), Bt(T('Tout accepter'), () => { l.forEach(x => x.oui = true); dessin(); }), Bt(T('Tout refuser'), () => { l.forEach(x => x.oui = false); dessin(); })),
    h('div', { className: 'liste' }, l.map(x => h('div', { className: 'l', style: 'padding:8px 0' }, h('div', { className: 'e' }, h('strong', {}, `${x.de} → ${x.par}`), x.a && h('br'), x.a && h('small', {}, T('Le vôtre : %@', x.a))), Seg([[false, T('Refuser')], [true, T('Accepter')]], x.oui, v => { x.oui = v; dessin(); })))),
    h('div', { className: 'l', style: 'margin-top:14px' }, h('span', { className: 'e' }), Bt(T('Annuler'), () => d.close()), Bt(T('Ajouter les mots acceptés : %lld', n), () => { for (const x of l.filter(y => y.oui)) { const m = etat.mots.find(y => y.de === x.de); if (m) m.par = x.par; else x.de.endsWith('.') ? etat.mots.unshift({ de: x.de, par: x.par }) : etat.mots.push({ de: x.de, par: x.par }); } sauver(); d.close(); peindre(); }, 'o', !n))); };
  dessin(); d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}
const BoutonsDico = () => h('p', { className: 'l' }, Bt(T('Ajouter un mot'), () => { etat.mots.push({ de: '', par: '' }); peindre(); }),
  Bt(T('Recevoir'), () => choix(T('Recevoir'), [[T('Choisir un fichier…'), () => { const i = h('input', { type: 'file', accept: '.txt,.csv' }); i.onchange = async () => { if (i.files[0]) recevoirMots(await i.files[0].text()); }; i.click(); }], [T('Coller les mots reçus'), async () => { let t = ''; try { t = await navigator.clipboard.readText(); } catch { vivant.refus = T("Copiez d'abord un texte."); return peindre(); } recevoirMots(t); }]])),
  Bt(T('Partager'), () => choix(T('Partager'), [[T('Enregistrer dans un fichier…'), () => telecharger(new Blob([dictionnaireEnTexte()], { type: 'text/plain' }), 'Dictionnaire Kacou.txt')], [T("Copier, pour l'envoyer dans un message"), async () => { try { await navigator.clipboard.writeText(dictionnaireEnTexte()); vivant.dico = true; setTimeout(() => { vivant.dico = false; peindre(); }, 4000); } catch (e) { vivant.refus = e.message; } peindre(); }]]), '', !etat.mots.some(m => m.de && m.par)),
  vivant.dico && h('span', { className: 'ok', role: 'status' }, T('Dictionnaire copié.')));

// ---------- Le contrôle des audios : gratuit, sur l'appareil. On signale, on ne réenregistre jamais tout seul.
class Son {
  constructor(x, rate) {
    const pas = Math.floor(rate / 100); this.duree = x.length / rate; this.v = [];
    for (let i = 0; i < x.length; i += pas) { let s = 0, n = Math.min(pas, x.length - i); for (let j = i; j < i + n; j++) s += x[j] * x[j]; this.v.push(Math.sqrt(s / n)); }
    this.haut = [...this.v].sort((a, b) => a - b)[Math.floor(this.v.length * .9)] || 0;
  }
  parole() { const s = Math.max(.002, this.v.reduce((a, b) => Math.max(a, b), 0) * .05), a = this.v.findIndex(x => x > s), b = this.v.findLastIndex(x => x > s); return a < 0 ? null : [Math.max(0, a / 100 - .03), Math.min(this.duree, (b + 1) / 100 + .06)]; }
  pauses() {
    if (!this.haut) return []; const s = Math.max(.002, this.haut * .09), r = []; let a = -1;
    for (let i = 0; i <= this.v.length; i++) { if (i < this.v.length && this.v[i] < s) { if (a < 0) a = i; } else if (a >= 0) { if (i - a >= 13) r.push([a / 100, i / 100]); a = -1; } } return r;
  }
}
function decouperPhrases(t) {
  const r = [];
  for (const x of t.replace(/^\s*\[[^\]\n]{1,120}\]\s*/, '').replace(/([.!?…]+["»”’')\]]*)\s+|([。！？।؟]+["」』”]*)\s*|\n+/g, (m, a = '', b = '') => a + b + '\u0001').split('\u0001').map(y => y.trim()).filter(Boolean))
    if ((x.match(/[\p{L}\p{Nd}]/gu) || []).length < 3 && r.length) r[r.length - 1] += ' ' + x; else r.push(x);
  return r;
}
/// Les phrases d'une piste, avec leur verset quand il y a un paragraphe par verset.
function phrasesDe(p) {
  const l = p.texte.replace(/^\s*\[[^\]\n]{1,120}\]\s*/, '').split('\n\n').filter(x => /[\p{L}\p{Nd}]/u.test(x)), n = /v(\d+(?:-\d+)*)$/.exec(p.nom)?.[1].split('-') || [];
  return l.flatMap((x, k) => decouperPhrases(x).map(t => ({ t, v: n.length === l.length ? n[k] : n.length === 1 ? n[0] : '' })));
}
/// Les limites de chaque phrase, devinées avec les pauses de la voix.
function reperer(l, son) {
  if (!l.length) return [0, son.duree];
  const [a, b] = son.parole() || [0, son.duree], poids = l.map(x => Math.max(3, [...x.replace(/\s/g, '')].length) + 2), total = poids.reduce((x, y) => x + y), u = poids.map(x => x / total * (b - a));
  const ps = son.pauses().filter(p => p[0] > a + .1 && p[1] < b - .1), c = [a, ...ps.map(p => (p[0] + p[1]) / 2), b], long = [0, ...ps.map(p => p[1] - p[0]), 0], m = c.length;
  const prorata = () => { let s = a; return [a, ...u.map((x, k) => { s += x; if (k === u.length - 1) return s; const q = c.slice(1, -1).sort((x, y) => Math.abs(x - s) - Math.abs(y - s))[0]; return q != null && Math.abs(q - s) < 2 ? q : s; })]; };
  if (m <= l.length) return prorata();
  let cout = Array(m).fill(Infinity); cout[0] = 0; const venu = [];
  for (const uk of u) { const neuf = Array(m).fill(Infinity), de = Array(m).fill(-1);
    for (let j = 1; j < m; j++) for (let i = 0; i < j; i++) if (cout[i] < Infinity) { const e = (c[j] - c[i] - uk) / (.25 * uk + .35), x = cout[i] + e * e - 4 * Math.min(1, long[j]); if (x < neuf[j]) { neuf[j] = x; de[j] = i; } }
    venu.push(de); cout = neuf; }
  if (cout[m - 1] === Infinity) return prorata();
  const r = [c[m - 1]]; let j = m - 1; for (const de of venu.reverse()) { j = de[j]; r.push(c[j]); } return r.reverse();
}
function mesurer(son, p) {
  const pa = son.parole(); if (!(son.haut > .002) || !pa || pa[1] <= pa[0]) return { muet: true };
  const ph = phrasesDe(p), lim = reperer(ph.map(x => x.t), son), ps = son.pauses(), [a, b] = pa;
  const t = p.texte.replace(/\[[^\]\n]{1,120}\]/g, ''), n = (t.match(/\p{Alphabetic}/gu) || []).length;
  return { coupe: son.v.length > 20 && Math.max(...son.v.slice(-4)) > son.haut * .3, silence: ps.find(x => x[1] - x[0] >= 3.5 && x[0] > a && x[1] < b)?.[0],
    collee: ph.length > 1 ? lim.slice(1, -1).find(x => !ps.some(q => q[0] - .05 <= x && x <= q[1] + .05)) : undefined,
    vitesse: n >= 60 && !/[\u3040-\u9FFF\uAC00-\uD7AF]/.test(t) ? n / (b - a) : undefined, limites: lim.map(x => Math.round(x * 100) / 100) };
}
const minutes = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function soucis(p) {
  const m = p.son; if (!m || p.bon || m.illisible) return []; if (m.muet) return [T("On n'entend rien.")];
  const v = etat.pistes.map(x => x.ext && x.son?.vitesse).filter(Boolean).sort((a, b) => a - b), u = v.length >= 4 ? v[v.length >> 1] : 0, r = [];
  if (m.vitesse > (u ? u * 1.45 : 24)) r.push(T('Audio trop court : des mots manquent peut-être.'));
  if (m.vitesse < (u ? u * .62 : 6.5)) r.push(T('Audio trop long : un passage est peut-être répété.'));
  if (m.silence != null) r.push(T('Long silence à %@.', minutes(m.silence)));
  if (m.collee != null) r.push(T('Une fin de phrase sans pause, vers %@.', minutes(m.collee)));
  if (m.coupe) r.push(T('La fin semble coupée.'));
  return r;
}
let controle = Promise.resolve();
/// Écoute les audios pas encore contrôlés, un par un.
function controler(l) {
  const aFaire = l.filter(p => p.ext && !p.son && !p.enControle); for (const p of aFaire) p.enControle = true;
  return controle = controle.then(async () => {
    for (const p of aFaire) {
      try { const a = await audios.lire(p.id), b = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(a.octets.slice().buffer); p.son = mesurer(new Son(b.getChannelData(0), b.sampleRate), p); } catch { p.son = { illisible: true }; }
      delete p.enControle;
    }
    if (aFaire.length) { sauver(); peindre(); }
  });
}
// ---------- Suivre le texte pendant l'écoute
const NOEUDS = {};
/// L'audio d'une piste et son texte. Gardé d'un dessin à l'autre : l'écoute ne s'arrête pas quand l'écran change.
function LecteurPiste(p) {
  const cleN = p.id + '|' + (p.son?.limites?.length || 0); if (NOEUDS[p.id]?.cle === cleN) return NOEUDS[p.id].e;
  const vieux = NOEUDS[p.id]?.a, a = vieux || h('audio', { controls: true, preload: 'none' }), ph = p.son?.limites ? phrasesDe(p) : [], lim = p.son?.limites || [];
  const boite = h('div', { className: 'lu', hidden: !vieux || vieux.paused }), lignes = ph.map((x, i) => h('button', { type: 'button', title: T("Écouter à partir d'ici"), onclick: () => { a.currentTime = lim[i] + .01; a.play(); } }, x.v && (i === 0 || ph[i - 1].v !== x.v) && h('b', {}, x.v), x.t));
  boite.append(...lignes); let ici = -1;
  const suivre = () => { if (lim.length !== ph.length + 1) return; let k = lim.findLastIndex(x => x <= a.currentTime + .05); k = Math.max(0, Math.min(ph.length - 1, k)); if (k === ici) return; lignes[ici]?.removeAttribute('aria-current'); ici = k; const e = lignes[k]; if (!e) return; e.setAttribute('aria-current', 'true'); boite.scrollTo({ top: e.offsetTop - boite.clientHeight / 2 + e.offsetHeight / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  a.ontimeupdate = suivre; a.onplay = () => { for (const x of Object.values(NOEUDS)) { if (x.a !== a) x.a.pause(); } if (lim.length === ph.length + 1 && ph.length) boite.hidden = false; suivre(); };
  const e = h('div', {}, a, boite); if (!vieux) lien(p).then(u => { if (u) a.src = u; else { delete NOEUDS[p.id]; e.replaceChildren(h('p', { className: 'n' }, T("Cet audio n'est plus dans l'application."))); } });
  NOEUDS[p.id] = { cle: cleN, a, e }; return e;
}
const Soucis = p => { const l = soucis(p); return l.length > 0 && h('div', { className: 'l', role: 'status' }, h('span', { className: 'e alerteAudio' }, '⚠ ' + l.join(' ')), Bt(T("J'ai écouté : l'audio est bon"), () => { p.bon = true; sauver(); peindre(); })); };

// ---------- Le rappel de recharge
function verifierRecharge(id, c) { const r = reg(id), d = c?.retour; if (!d) return; if (r.retour && r.retour <= Date.now() && d > r.retour) vivant.recharge = true; if (r.retour !== d) { r.retour = d; sauver(); } }
function rappel(d, service) {
  const x = new Date(d), j = `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, '0')}${String(x.getDate()).padStart(2, '0')}`, t = T('Crédits %@ rechargés', service);
  telecharger(new Blob([['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dec Studio Audio Vidéo//FR', 'BEGIN:VEVENT', `UID:recharge-${j}@kacou-audio`, `DTSTAMP:${j}T000000Z`, `DTSTART;VALUE=DATE:${j}`, 'SUMMARY:' + t, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT9H', 'DESCRIPTION:' + t, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n')], { type: 'text/calendar' }), 'Kacou Audio.ics');
}

// ---------- Voir et modifier le texte d'une piste
function oublierAudio(p) { NOEUDS[p.id]?.a.pause(); delete NOEUDS[p.id]; if (liens[p.id]) URL.revokeObjectURL(liens[p.id]); delete liens[p.id]; }
function ouvrirTexte(p) {
  const s = S(), m = modele(), net = t => t.replace(/\s+/g, ' ').trim(), fini = () => { sauver(); d.close(); peindre(); };
  const zone = h('textarea', { value: p.texte, 'aria-label': T('Texte de la piste'), style: 'min-height:46vh', oninput: () => maj() }), aide = h('p', { className: 'n' }), lu = h('p', { className: 'ajout' }), bas = h('div', { className: 'l' });
  const d = h('dialog', { className: 'large' }, h('h2', {}, T('Texte de la piste')), h('p', { className: 'n' }, p.nom), zone, lu, aide, bas);
  const refaire = async t => { const a = await audios.lire(p.id); if (a) { await audios.mettre('avant|' + p.id, a); p.avant = { ext: p.ext, texte: p.texte, pris: p.pris, son: p.son, bon: p.bon }; await audios.ote(p.id); } oublierAudio(p); delete p.ext; delete p.son; delete p.bon; p.texte = t; vivant.info = T('Texte gardé. Cliquez sur « Enregistrer » pour refaire cette piste.'); fini(); };
  const revenir = async () => { const a = await audios.lire('avant|' + p.id); if (a) { await audios.mettre(p.id, a); await audios.ote('avant|' + p.id); Object.assign(p, p.avant); } delete p.avant; oublierAudio(p); vivant.info = T("L'audio d'avant est revenu."); fini(); };
  function maj() {
    const brut = zone.value, change = net(brut) && net(brut) !== net(p.texte), t = change ? preparer(brut) : p.texte, bouge = change && net(t) !== net(p.texte), prix = m && !gratuit() ? ' (≤ ' + nb(s.pire(t, m)) + ' ' + T(s.unite) + ')' : '';
    const mots = change && net(t) !== net(brut) ? etat.mots.filter(x => x.de && x.par && brut.includes(x.de)).slice(0, 5).map(x => `${x.de} → ${x.par}`) : [];
    lu.hidden = !mots.length; lu.textContent = T('Sera lu :') + ' ' + mots.join('   ');
    aide.textContent = p.ext ? bouge ? T("L'audio dit encore l'ancien texte. L'audio d'avant sera gardé.") : T("C'est le texte lu dans cet audio. Modifiez-le ici : rien n'est payé sans votre accord.") : T("Modifiez le texte ici. C'est gratuit tant que la piste n'est pas enregistrée.");
    bas.replaceChildren(...[!bouge && !p.ext && p.avant && Bt(T("Revenir à l'audio d'avant"), revenir), h('span', { className: 'e' }), Bt(bouge ? T('Annuler') : T('Fermer'), () => d.close()), bouge && (p.ext ? Bt(T('Refaire toute la piste') + prix, () => refaire(t), 'o') : Bt(T('Garder'), () => { p.texte = t; fini(); }, 'o'))].filter(Boolean));
  }
  maj(); d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}
