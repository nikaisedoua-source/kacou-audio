'use strict';
// Dec Studio Audio Vidéo (créé par Decassan Nikaise), version Web. Rien ne passe par un serveur à nous : le texte et la clé vont seulement au service choisi.
const LANGUES_APP = { fr: 'Français', en: 'English', es: 'Español', pt: 'Português' };
const LANGUES_VOIX = [...new Set([...mots('af am ar as az be bg bn bs ca ceb cs cy da de el en es et eu fa fi fil fr ga gl gu ha he hi hr hu hy id ig is it ja jv ka kk km kn ko ky la lb ln lo lt lv mg mk ml mn mr ms my ne nl no or pa pl ps pt ro ru rw sd si sk sl sm sn so sq sr st su sv sw ta te tg th ti tk tn tr ts tt uk ur uz vi wo xh yo yue zh zu bm bci dyu ee ewo ff fon kg lg lu lua sg ace gcf ast ban ba bew bhb bik doi fan ilo jam kab kam ks kok luy mak mt mi mfe oc ryu pap sas ckb suk bo ug zza ny')])];
// Des langues qu'ElevenLabs lit, mais que certains navigateurs ne savent pas nommer.
const LANGUES_OUBLIEES = { gcf: ['Créole antillais', 'Antillean Creole', 'Criollo antillano', 'Crioulo antilhano'], jam: ['Créole jamaïcain', 'Jamaican Creole', 'Criollo jamaicano', 'Crioulo jamaicano'], ryu: ['Okinawaïen', 'Okinawan', 'Okinawense', 'Okinawano'], bhb: ['Bhili'], bew: ['Betawi'], bci: ['Baoulé'], fon: ['Fon'], dyu: ['Dioula', 'Dyula', 'Diula', 'Diúla'], ewo: ['Éwondo', 'Ewondo', 'Ewondo', 'Ewondo'], ff: ['Peul', 'Fula', 'Fula', 'Fula'], kg: ['Kikongo'], lu: ['Luba-katanga', 'Luba-Katanga', 'Luba-katanga', 'Luba-catanga'], lua: ['Tshiluba (luba-kasaï)', 'Tshiluba (Luba-Lulua)', 'Chiluba (luba-lulua)', 'Tshiluba (luba-lulua)'], sg: ['Sango'], ace: ['Aceh', 'Acehnese', 'Achenés', 'Achém'], ban: ['Balinais', 'Balinese', 'Balinés', 'Balinês'], ba: ['Bachkir', 'Bashkir', 'Baskir', 'Bashkir'], bik: ['Bikol', 'Bikol', 'Bicolano', 'Bikol'], fan: ['Fang'], kab: ['Kabyle', 'Kabyle', 'Cabileño', 'Cabila'], kam: ['Kamba'], ks: ['Cachemiri', 'Kashmiri', 'Cachemiro', 'Caxemira'], luy: ['Louhya', 'Luhya', 'Luhya', 'Luhya'], mak: ['Makassar', 'Makasar', 'Macasar', 'Makasar'], mfe: ['Créole mauricien', 'Morisyen', 'Criollo mauriciano', 'Crioulo mauriciano'], pap: ['Papiamento'], sas: ['Sasak'], suk: ['Soukouma', 'Sukuma', 'Sukuma', 'Sukuma'], bo: ['Tibétain', 'Tibetan', 'Tibetano', 'Tibetano'], zza: ['Zazaki', 'Zaza', 'Zazaki', 'Zazaki'], ckb: ['Kurde sorani', 'Sorani Kurdish', 'Kurdo sorani', 'Curdo sorani'] };
const lire = (k, d, o = localStorage) => { try { return JSON.parse(o.getItem(k)) ?? d; } catch { return d; } };
const ecrire = (k, v, o = localStorage) => o.setItem(k, JSON.stringify(v));
let memoire = {};                                        // clés gardées seulement jusqu'à la fermeture de la page
const etat = { page: 'audios', source: 'elevenlabs', langue: 'fr', langueApp: '', reg: {}, mots: [], regles: ['espaces'], entete: true, taille: 3000, pistes: [], nom: '', brouillon: '', fiches: [], reference: false, nomsBons: [], reponses: {}, ...lire('kacou.etat', {}) };
const JOURNAL = 'kacou.depenses';
const auto = () => { for (const l of navigator.languages || []) { const c = code(l); if (LANGUES_APP[c]) return c; } return 'en'; };
const lng = () => LANGUES_APP[etat.langueApp] ? etat.langueApp : auto();
function T(k, ...a) { let i = 0; const s = (window.LANGUES?.[lng()] || {})[k] || k; return a.length ? s.replace(/%(?:(\d+)\$)?(@|lld)|%%/g, (m, n) => m === '%%' ? '%' : String(a[n ? n - 1 : i++] ?? '')) : s; }
const nb = n => Math.round(n).toLocaleString(lng()), jour = m => new Date(m).toLocaleDateString(lng(), { dateStyle: 'long' }), argent = n => (+n).toLocaleString(lng(), { style: 'currency', currency: 'USD' });
const nomLangue = l => { const o = LANGUES_OUBLIEES[code(l)]; if (o) return o[['fr', 'en', 'es', 'pt'].indexOf(lng())] || o[0]; try { const n = new Intl.DisplayNames([lng()], { type: 'language' }).of(code(l)); return n[0].toLocaleUpperCase() + n.slice(1); } catch { return l; } };
const S = () => SERVICES[etat.source] || SERVICES.elevenlabs;
const reg = id => etat.reg[id] ||= { voix: '', nomVoix: '', modele: '', plafond: null, parJour: null, parFois: null, frein: false, arret: true, reserve: 0, credit: null, creditLe: 0, formule: '', region: '', boutons: {}, format: '' };
const cle = id => memoire[id] || lire('kacou.cle.' + id, '');
const sauver = () => ecrire('kacou.etat', { ...etat, page: undefined });
const vivant = { compte: null, modeles: [], voix: [], panne: '', charge: false, refus: '', info: '', occupe: false, stop: false, cherche: '', genre: '', joue: '' };
const gratuit = () => !!S().gratuit?.(reg(etat.source).modele);
const journal = () => { let j; try { j = JSON.parse(localStorage.getItem(JOURNAL) ?? '[]'); } catch {} if (!Array.isArray(j)) throw new Refus(T('Carnet illisible : les dépenses sont bloquées.')); return j; };
const depenses = (s, depuis) => journal().filter(e => e.s === s && e.d >= depuis).reduce((t, e) => t + e.n, 0);
const debut = u => { const d = new Date(); d.setHours(0, 0, 0, 0); if (u === 'mois') d.setDate(1); return +d; };
const tarifGoogle = (m, d = Date.now()) => (/lite/.test(m) ? 16 : 23) * (['zh', 'ja', 'ko', 'yue'].includes(code(etat.langue)) ? 3 : 1) * (d >= 1798761600000 ? 2 : 1);
const dollars = () => { const r = reg('google'); return r.credit == null ? null : r.credit - journal().filter(e => e.s === 'google' && e.d >= r.creditLe).reduce((t, e) => t + e.n * tarifGoogle(e.m || '', e.d), 0) / 1e6; };
function solde() {
  const s = S(), r = reg(s.id); if (vivant.compte?.solde != null) return vivant.compte.solde;
  if (s.id === 'google') { const d = r.formule === 'paye' ? dollars() : null; return d == null ? null : Math.max(0, d) * 1e6 / tarifGoogle(r.modele); }
  return r.credit == null ? null : r.credit - depenses(s.id, r.creditLe);
}
function refus(pire, prevu) {
  const s = S(), r = reg(s.id), mois = depenses(s.id, debut('mois')), j = depenses(s.id, debut('jour')), u = T(s.unite), so = solde();
  if (r.frein) return T("Le frein d'urgence est serré. Desserrez-le dans Compteur pour dépenser.");
  if (r.plafond == null) return T("Fixez d'abord votre plafond dans Compteur.");
  if (r.parJour != null && j + pire > r.parJour) return T("Plafond du jour atteint : déjà %@ sur %@ %@ aujourd'hui, et cet audio peut en coûter %@.", nb(j), nb(r.parJour), u, nb(pire));
  if (mois + pire > r.plafond) return T("Plafond atteint : déjà %@ sur %@ %@ ce mois-ci, et cet audio peut en coûter %@.", nb(mois), nb(r.plafond), u, nb(pire));
  if (r.arret && s.id === 'google' && !r.formule) return T("Dites d'abord dans Compteur si votre compte Google est gratuit ou payant.");
  if (r.arret && so == null && (s.exigeCredit || s.id === 'google' && r.formule === 'paye')) return T("Écrivez d'abord votre crédit dans Compteur : l'application s'arrêtera à zéro.");
  if (r.arret && so != null && pire > so - (r.reserve || 0)) return r.reserve ? T('Votre réserve de %@ %@ serait entamée.', nb(r.reserve), u) : T('Il reste %@ %@, et cet audio peut en coûter %@.', nb(Math.max(0, so)), u, nb(pire));
  if (prevu != null && prevu < 0) return T("Le montant que vous avez accepté (%@ %@) serait dépassé. J'arrête ici.", nb(vivant.accepte), u);
  return '';
}
// Les audios restent sur l'appareil, dans la base du navigateur.
const base = new Promise((f, e) => { const q = indexedDB.open('kacou', 1); q.onupgradeneeded = () => q.result.createObjectStore('audios'); q.onsuccess = () => f(q.result); q.onerror = () => e(q.error); });
const bd = async (mode, fn) => { const b = await base; return new Promise((f, e) => { const t = b.transaction('audios', mode), q = fn(t.objectStore('audios')); t.oncomplete = () => f(q?.result); t.onerror = t.onabort = () => e(t.error); }); };
const audios = { mettre: (id, v) => bd('readwrite', o => o.put(v, id)), ote: id => bd('readwrite', o => o.delete(id)), lire: id => bd('readonly', o => o.get(id)) };
const MIME = { mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac' }, liens = {};
const lien = async p => { if (liens[p.id]) return liens[p.id]; const a = await audios.lire(p.id); return a ? liens[p.id] = URL.createObjectURL(new Blob([a.octets], { type: MIME[a.ext] })) : ''; };
const fichier = (p, ext) => p.nom.replace(/[\/\\:*?"<>|\u0000-\u001f]/g, ' ').trim() + '.' + ext;
function telecharger(blob, nom) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
// Safari efface les données d'un site après 7 jours sans visite, sauf si la page est sur l'écran d'accueil ou dans le Dock.
// https://webkit.org/tracking-prevention/
const iphone = /iP(hone|ad|od)/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
const fragile = () => (iphone || /^((?!chrome|chromium|android|edg|electron).)*safari/i.test(navigator.userAgent)) && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
const aPrendre = l => l.filter(p => p.ext && !p.pris);
/// Remet les audios à la personne. Sur iPhone et iPad : la fenêtre de partage, d'où l'on enregistre dans Fichiers.
async function prendre(l) {
  const r = [], eu = []; vivant.refus = '';
  try {
    for (const p of l) { const a = await audios.lire(p.id); if (a) { let nom = fichier(p, a.ext); for (let i = 2; r.some(x => x.nom === nom); i++) nom = fichier({ nom: `${p.nom} (${i})` }, a.ext); r.push({ nom, octets: a.octets, mime: MIME[a.ext] }); eu.push(p); } }
    if (!r.length) throw new Refus(T("Cet audio n'est plus dans l'application."));
    const f = iphone && navigator.canShare ? r.map(x => new File([x.octets], x.nom, { type: x.mime })) : null; let remis = false;
    if (f && navigator.canShare({ files: f })) try { await navigator.share({ files: f }); remis = true; } catch (e) { if (e.name === 'AbortError') return; }
    if (!remis) r.length === 1 ? telecharger(new Blob([r[0].octets], { type: r[0].mime }), r[0].nom) : telecharger(zip(r), (etat.nom || 'Dec Studio Audio Vidéo') + '.zip');
    for (const p of eu) p.pris = true; sauver();
  } catch (e) { vivant.refus = e.message; }
  peindre();
}
// Toute la cassette en un seul MP3 (44 100 Hz, stéréo, 256 kbit/s constant), fabriqué sur l'appareil par LAME (lame.sourceforge.net, licence LGPL).
const chargerLame = () => window.lamejs?.Mp3Encoder ? Promise.resolve() : new Promise((f, e) => { const s = document.createElement('script'); s.src = 'lame.min.js'; s.onload = () => f(); s.onerror = () => { s.remove(); e(new Refus(T("L'outil MP3 n'a pas pu être chargé. Vérifiez Internet."))); }; document.head.append(s); });
async function fusionner(l) {
  if (vivant.occupe || !l.length) return;
  vivant.occupe = true; vivant.stop = false; vivant.refus = ''; vivant.info = ''; peindre();
  try {
    await chargerLame();
    const e = new lamejs.Mp3Encoder(2, 44100, 256), morceaux = [], lecteur = new OfflineAudioContext(2, 1, 44100), pas = 1152;
    const garder = o => { if (o.length) morceaux.push(new Uint8Array(o.buffer, o.byteOffset, o.length).slice()); };
    const entiers = (x, n) => { const r = new Int16Array(n); for (let i = 0; i < x.length; i++) { const v = Math.max(-1, Math.min(1, x[i])); r[i] = v < 0 ? v * 32768 : v * 32767; } return r; };
    for (const [k, p] of l.entries()) {
      if (vivant.stop) throw new Refus('');
      vivant.info = T('Fusion %lld sur %lld', k + 1, l.length); etatBas();
      const a = await audios.lire(p.id); if (!a) throw new Refus(T("Cet audio n'est plus dans l'application."));
      const o = a.octets, b = await lecteur.decodeAudioData(o instanceof ArrayBuffer ? o.slice(0) : o.buffer.slice(o.byteOffset, o.byteOffset + o.byteLength));
      const n = b.length + (k < l.length - 1 ? 22050 : 0), g = entiers(b.getChannelData(0), n), d = b.numberOfChannels > 1 ? entiers(b.getChannelData(1), n) : g;
      for (let i = 0; i < n; i += pas) { garder(e.encodeBuffer(g.subarray(i, i + pas), d.subarray(i, i + pas))); if (i % (pas * 300) === 0) await new Promise(r => setTimeout(r)); }
    }
    garder(e.flush());
    const nom = fichier({ nom: (etat.nom || 'Dec Studio Audio Vidéo') + ' – ' + T('complet') }, 'mp3'), blob = new Blob(morceaux, { type: 'audio/mpeg' }), f = iphone && navigator.canShare ? [new File([blob], nom, { type: 'audio/mpeg' })] : null;
    let remis = false;
    if (f && navigator.canShare({ files: f })) try { await navigator.share({ files: f }); remis = true; } catch (x) { if (x.name === 'AbortError') remis = true; }
    if (!remis) telecharger(blob, nom);
    vivant.info = T('Pistes fusionnées : %lld, en un seul fichier.', l.length);
  } catch (x) { vivant.refus = x instanceof Refus ? x.message : T("Impossible de lire cet audio : %@", x.message || x); vivant.info = ''; }
  vivant.occupe = false; vivant.stop = false; peindre();
}
const conseilSafari = () => fragile() && h('p', { className: 'n' }, T('Safari peut effacer vos audios après 7 jours sans visite.') + (iphone ? ' ' + T("Pour les prochains, ajoutez cette page à l'écran d'accueil : Partager, puis « Sur l'écran d'accueil ».") : ''));

const modele = () => vivant.modeles.find(m => m.id === reg(etat.source).modele) || vivant.modeles[0];
// Du moins cher au plus cher, entre modèles d'un même service.
const cherte = m => m.rang ?? m.prix ?? 1;
function moinsCher(m) { const l = vivant.modeles.filter(offert), bas = Math.min(...l.map(cherte)); return l.includes(m) && !(etat.source === 'google' && reg('google').formule === 'gratuit') && cherte(m) === bas && vivant.modeles.some(x => cherte(x) > bas); }
function prendreModele(id) { const r = reg(etat.source), v = vivant.voix.find(x => x.id === r.voix); r.modele = id; if (v?.modeles.length && !v.modeles.includes(id)) { r.voix = ''; r.nomVoix = ''; } sauver(); peindre(); }
function ChoixModele() {
  const x = Sel(vivant.modeles.map(m => [m.id, T(m.nom) + (etat.source === 'elevenlabs' ? ` (${(m.probable * (vivant.compte?.rapport ?? 1)).toLocaleString(lng(), { maximumFractionDigits: 2 })} ${T('crédit/car.')})` : '') + (moinsCher(m) ? ' · ' + T('le moins cher') : '')]), reg(etat.source).modele, prendreModele);
  x.disabled = vivant.occupe; x.id = 'modele'; return Ch(T('Modèle'), parle(modele()) ? '' : T("Ce modèle n'annonce pas le %@.", nomLangue(etat.langue)), x);
}
// Un modèle qui lit la langue et qui a au moins une voix.
const offert = m => parle(m) && (!vivant.voix.length || vivant.voix.some(v => !v.modeles.length || v.modeles.includes(m.id) && [v.langue, ...(v.autres || [])].some(l => !l || code(l) === code(etat.langue))));
const parle = m => !m?.langues || m.langues.some(l => code(l) === code(etat.langue));
async function connecter() {
  const s = S(), id = s.id, r = reg(id), mien = connecter.tour = (connecter.tour || 0) + 1, encore = () => mien === connecter.tour;
  Object.assign(vivant, { compte: null, modeles: [], voix: [], panne: '', charge: !!cle(id) }); if (!cle(id)) return peindre(); peindre();
  try {
    const c = await s.compte(); if (!encore()) return; vivant.compte = c; verifierRecharge(id, c);
    const m = await s.modeles(); if (!encore()) return; vivant.modeles = m.sort((a, b) => cherte(a) - cherte(b)); const neuf = !m.some(x => x.id === r.modele); if (neuf) r.modele = (m.find(parle) || m[0])?.id || '';
    const v = await s.voix(); if (!encore()) return; for (const x of r.clones || []) if (!v.some(y => y.id === x.id)) v.unshift(V(x.id, x.nom, { detail: T('voix clonée') })); vivant.voix = v; if (neuf) r.modele = m.find(offert)?.id || r.modele; if (r.voix && !v.some(x => x.id === r.voix)) { r.voix = ''; r.nomVoix = ''; }
    sauver();
  } catch (e) { if (encore()) vivant.panne = e.message; }
  if (encore()) { vivant.charge = false; peindre(); }
}
async function parler(texte, v) {
  const s = S(), r = reg(s.id), m = modele(), f = r.format && s.formats.some(x => x[0] === r.format) ? r.format : '';
  const lire = (k, d) => { const b = s.boutons.find(x => x.id === k), n = r.boutons[k]; return n == null || !b ? (b?.def ?? d) : Math.min(b.max, Math.max(b.min, n)); };
  return s.parler({ texte, voix: v, modele: m.id, langue: etat.langue, connue: !!m.langues && parle(m), format: f, renfort: r.renfort, vitesse: lire('vitesse', 1), r: lire, jeu: vivant.jeu || null });
}
/// Met les boutons comme sur le site, pour la voix choisie. Gratuit.
async function reprendreReglages() {
  const s = S(), r = reg(s.id), v = r.voix; if (!s.reglages || !v) return;
  vivant.refus = '';
  try { const g = await s.reglages(v); if (S() !== s || r.voix !== v || vivant.occupe) return; Object.assign(r.boutons, g.boutons); r.renfort = g.renfort; vivant.repris = v; sauver(); } catch (e) { vivant.refus = e.message; }
  peindre();
}
/// Crée une voix clonée sur le compte de la personne, puis la choisit. Aucun audio n'est fabriqué.
const EQUIPE = { nom: 'Matthäus custom', fichier: 'matthaus.mp3' };       // la voix de l'équipe, jointe à l'application
async function cloner(nom, prendre) {
  const s = S(), r = reg(s.id); if (!s.cloner || vivant.occupe) return; vivant.refus = '';
  if (!await demander(T('Cloner « %@ »', nom), T("La voix sera créée sur votre compte ElevenLabs. Cela ne fabrique aucun audio. Continuez seulement si la personne qui parle a donné son accord."), T("Oui, j'ai son accord"))) return;
  vivant.occupe = true; vivant.info = T('Création de la voix…'); peindre();
  try {
    const n = await s.cloner(nom, await prendre());
    (r.clones ||= []).push({ id: n.id, nom }); r.voix = n.id; r.nomVoix = nom; sauver();
    if (S() === s) vivant.voix.unshift(V(n.id, nom, { detail: T('voix clonée') }));
    if (n.aVerifier) vivant.refus = T("La voix est créée, mais ElevenLabs demande de la vérifier sur son site avant de l'utiliser.");
  } catch (e) { vivant.refus = e.message; }
  vivant.occupe = false; vivant.info = ''; peindre();
}
let equipeLa = false; fetch(EQUIPE.fichier, { method: 'HEAD' }).then(x => { equipeLa = x.ok; if (equipeLa) peindre(); }).catch(() => {});
const jointe = async () => { const x = await fetch(EQUIPE.fichier).catch(() => null); if (!x?.ok) throw new Refus(T('Problème de connexion.')); return new File([await x.blob()], EQUIPE.fichier, { type: 'audio/mpeg' }); };
function CarteClone(s, r) {
  if (!s.cloner || !vivant.modeles.length) return null;
  const non = vivant.compte?.formule === T('Gratuit'), v = vivant.voix.find(x => x.nom === EQUIPE.nom);
  return P(T('Voix clonée'), (equipeLa || v) && h('div', { className: 'l' }, h('strong', { className: 'e' }, EQUIPE.nom), v ? r.voix === v.id ? h('span', { className: 'ok' }, '✓ ' + T('choisie')) : Bt(T('Choisir'), () => { r.voix = v.id; r.nomVoix = v.nom; sauver(); peindre(); }, '', vivant.occupe) : Bt(T('Ajouter à mon compte'), () => cloner(EQUIPE.nom, jointe), 'o', non || vivant.occupe)),
    h('p', { className: non ? 'err' : 'n' }, non ? T('Ce compte ElevenLabs ne permet pas de cloner une voix : il faut une formule payante, à partir de Starter.') : T("La voix est créée sur votre compte ElevenLabs : vos audios utilisent vos crédits, jamais ceux d'une autre personne.")),
    h('p', {}, Bt(T('Cloner une autre voix…'), () => { const i = h('input', { type: 'file', accept: '.mp3,.wav,.m4a,.flac' }); i.onchange = () => { const f = i.files[0]; if (f) cloner(f.name.replace(/\.[^.]+$/, ''), async () => f); }; i.click(); }, '', non || vivant.occupe)));
}
/// La seule porte vers une dépense : réserver, envoyer, puis inscrire le vrai prix.
async function payer(nom, texte) {
  const s = S(), r = reg(s.id), m = modele(), libre = gratuit();
  if (!m || !r.voix) throw new Refus(T("Choisissez une voix. Rien n'a été dépensé."));
  texte = textePourVoix(texte);
  const t = (m.octets ? x => new TextEncoder().encode(x).length : x => [...x].length), parts = couper(texte, m.max || 5000, t), pire = libre ? 0 : parts.reduce((n, x) => n + s.pire(x, m), 0);
  if (parts.length > 1 && /flac/i.test(r.format)) throw new Refus(T('Ce texte est trop long pour le format FLAC. Choisissez MP3 ou WAV.'));
  if (!libre) { const non = refus(pire, vivant.accepte == null ? null : vivant.accepte - vivant.engage - pire); if (non) throw new Refus(non); }
  const e = { id: crypto.randomUUID(), s: s.id, d: Date.now(), a: nom, m: m.id, n: pire, attente: true };
  const noter = fn => { const j = journal(); fn(j); ecrire(JOURNAL, j); };
  if (!libre) noter(j => j.push(e));
  const sons = []; let vrai = 0;
  try { for (const x of parts) { const q = await parler(x, r.voix); vrai += q.cout ?? (libre ? 0 : s.pire(x, m)); if (!type(q.son)) throw new Refus(T("%@ n'a pas renvoyé d'audio.", s.nom), true); sons.push(q.son); } }
  catch (x) {
    const sur = x instanceof Refus && !x.incertain;
    if (!libre) { noter(j => { const i = j.findIndex(y => y.id === e.id); if (i < 0) return; if (sur && !vrai) j.splice(i, 1); else { if (sur) j[i].n = vrai; j[i].attente = false; } }); }
    throw sur ? x : new Refus(x.message + '\n' + (libre ? '' : T("L'envoi a échoué sans certitude : la dépense est comptée par prudence.")), true);
  }
  if (!libre) { noter(j => { const i = j.find(y => y.id === e.id); if (i) { i.n = vrai; i.attente = false; } }); vivant.engage += vrai; if (vivant.compte?.solde != null) vivant.compte.solde -= vrai; }
  let u; try { u = recoller(sons); } catch (x) { u = sons[0]; vivant.refus = x.message; }
  return { octets: u, ext: type(u), trop: !libre && vrai > pire ? [vrai, pire] : null };
}
/// Les voix de la langue de lecture d'abord ; celles qui viennent d'une autre langue, seulement sur demande.
function rangerVoix(l, choisie, tout) {
  const loinDIci = v => { const o = [].concat(v.origine || []); return v.dernier || o.length > 0 && !o.some(x => code(x) === code(etat.langue)); };
  const loin = l.filter(v => loinDIci(v) && v.id !== choisie), ici = l.filter(v => !loin.includes(v)), seules = !l.some(v => !loinDIci(v));
  return { ici: [...ici.filter(loinDIci), ...ici.filter(v => !loinDIci(v))], loin, seules: seules && loin.length > 0, montre: (tout || seules) && loin.length > 0 };
}
const seul = async f => navigator.locks ? navigator.locks.request('kacou', { ifAvailable: true }, l => l ? f() : Promise.reject(new Refus(T('Une génération est déjà en cours avec ce profil.')))) : f();
async function enregistrer(l) {
  const s = S(), m = modele(); l = l.filter(p => !p.ext && p.texte.trim());
  if (!cle(s.id) || !m) { etat.page = 'voix'; return peindre(); }
  if (!l.length) return;
  const pire = gratuit() ? 0 : l.reduce((n, p) => n + s.pire(textePourVoix(p.texte), m) + (s.id === 'cartesia' ? 10 * Math.ceil(p.texte.length / 4500) : 0), 0), r = reg(s.id), max = r.parFois != null ? Math.min(pire, r.parFois) : pire;
  const non = pire && refus(0); if (non) { vivant.refus = non; return peindre(); }
  const oui = await demander(T('Pistes à enregistrer : %lld', l.length), gratuit() ? T('gratuit') : T('Jamais plus de') + ' ' + nb(max) + ' ' + T(s.unite) + (parle(m) ? '' : '\n' + T("Ce modèle n'annonce pas le %@.", nomLangue(etat.langue))), T('Enregistrer')); if (!oui) return;
  // Vérifié AVANT de payer : le navigateur accepte-t-il de garder un audio ?
  try { await audios.mettre('place', { octets: new Uint8Array(1) }); await audios.ote('place'); } catch { vivant.refus = T("Ce navigateur ne peut pas garder d'audio. Rien n'a été dépensé."); return peindre(); }
  navigator.storage?.persist?.(); const neufs = [];
  Object.assign(vivant, { occupe: true, stop: false, refus: '', accepte: max, engage: 0 }); peindre();
  try {
    await seul(async () => {
      if (s.id === 'elevenlabs') vivant.compte = await s.compte();
      const tri = [...l].sort((a, b) => a.texte.length - b.texte.length);   // le plus petit d'abord : il sert d'essai
      for (const [i, p] of tri.entries()) {
        if (vivant.stop) break; vivant.info = T('Enregistrement %lld sur %lld : %@', i + 1, l.length, p.nom); etatBas();
        const x = await payer(p.nom, p.texte);
        try { await audios.mettre(p.id, x); } catch { telecharger(new Blob([x.octets], { type: MIME[x.ext] }), fichier(p, x.ext)); throw new Refus(T("Plus de place sur cet appareil : l'audio payé a été téléchargé. Libérez de la place avant de continuer.")); }
        p.ext = x.ext; p.pris = false; delete p.son; delete p.bon; oublierAudio(p); neufs.push(p); sauver(); peindre();
        if (x.trop) throw new Refus(T("%@ a coûté %@ %@ au lieu de %@ au maximum. J'arrête pour protéger votre compte.", p.nom, nb(x.trop[0]), T(s.unite), nb(x.trop[1])));
        if (s.id === 'elevenlabs') { const a = vivant.compte.solde, c = await taire(s.compte()); if (c) { vivant.compte = c; if (c.solde < a - Math.max(5, a * .02) && i + 1 < l.length) throw new Refus(T('Le solde a baissé de %@ crédits sans cette application : une autre personne ou un autre site utilise ce compte. J\'arrête par sécurité.', nb(a - c.solde))); } }
      }
    });
    vivant.info = T('Dépensé : %@ %@.', nb(vivant.engage), T(s.unite));
    if (neufs.length) { const depense = vivant.info; vivant.info = T('Contrôle des audios'); etatBas(); await controler(neufs); const l = neufs.filter(p => soucis(p).length); vivant.info = depense + ' ' + (l.length ? T('À réécouter : %@.', l.map(p => p.nom).join(', ')) : T('Contrôle : tout est bon.')); }
  } catch (e) { vivant.refus = e.message; }
  vivant.occupe = false; vivant.accepte = null; peindre();
  if (neufs.length && await demander(T('Audios prêts : %lld', neufs.length), T("Téléchargez-les maintenant : ils ne sont gardés que dans cette application.") + (fragile() ? '\n' + T('Safari peut effacer vos audios après 7 jours sans visite.') : ''), T('Télécharger'), T('Plus tard'))) prendre(neufs);
}
// Écouter une voix avant de la choisir
const lecteur = new Audio(); lecteur.onended = lecteur.onerror = () => { vivant.joue = ''; peindre(); };
const jouer = src => { lecteur.src = src; return lecteur.play(); };
async function ecouter(v) {
  if (vivant.joue === v.id) { lecteur.pause(); vivant.joue = ''; return peindre(); }
  const s = S(); vivant.joue = v.id; vivant.refus = ''; peindre();
  try { if (s.extrait && (s.id === 'cartesia' || !v.apercu)) { const u = await s.extrait(v, modele()?.id); if (vivant.joue === v.id) await jouer(URL.createObjectURL(new Blob([u]))); } else await jouer(v.apercu); }
  catch (e) { vivant.joue = ''; if (e.name === 'AbortError') return peindre(); v.muet = !(e instanceof Refus) || e.message.includes('(404)'); vivant.refus = v.muet ? T("Cette voix n'a pas d'extrait gratuit. Cliquez sur son bouton orange : le prix sera annoncé avant.") : e.message; peindre(); }
}
const PHRASES = { fr: 'Bonjour, voici ma voix.', en: 'Hello, this is my voice.', es: 'Hola, esta es mi voz.', pt: 'Olá, esta é a minha voz.', de: 'Hallo, das ist meine Stimme.', it: 'Ciao, questa è la mia voce.', af: 'Hallo, dit is my stem.', nl: 'Hallo, dit is mijn stem.', ar: 'مرحبا، هذا صوتي.', ru: 'Привет, это мой голос.', zh: '你好，这是我的声音。', hi: 'नमस्ते, यह मेरी आवाज़ है।', id: 'Halo, ini suara saya.', ja: 'こんにちは、これが私の声です。', ko: '안녕하세요, 제 목소리입니다.', tr: 'Merhaba, bu benim sesim.', sw: 'Habari, hii ni sauti yangu.' };
async function ecouterIci(v) {
  const s = S(), r = reg(s.id), m = modele(), id = ['extrait', s.id, m.id, v.id, etat.langue].join('|'); let a = await audios.lire(id);
  if (!a) {
    const premiere = etat.pistes[0]?.texte.split(/(?<=[.!?])\s/)[0] || '', t = PHRASES[code(etat.langue)] || (premiere && premiere.length < 160 ? premiere : PHRASES.en);
    if (!gratuit() && !await demander(v.nom, T('%@ va lire « %@ ». Coût : au plus %@ %@, une seule fois. Ensuite, la réécouter est gratuit.', v.nom, t, nb(s.pire(t, m)), T(s.unite)), T('Écouter'))) return;
    const avant = r.voix; vivant.accepte = null; vivant.engage = 0;
    try { await seul(async () => { r.voix = v.id; a = await payer('Essai ' + v.nom, t); await audios.mettre(id, a); }); } catch (e) { vivant.refus = e.message; } finally { r.voix = avant; }
    if (!a) return peindre();
  }
  vivant.joue = v.id; await jouer(URL.createObjectURL(new Blob([a.octets], { type: MIME[a.ext] }))); peindre();
}
async function adresse() {
  const h = location.hash; if (!h.includes('text=') && !h.includes('raw=')) return; history.replaceState(null, '', location.pathname);
  const q = Object.fromEntries(h.slice(1).split('&').map(x => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)]; }));
  try { let t = q.raw ? decodeURIComponent(q.raw) : ''; if (q.text) { const b = Uint8Array.from(atob(q.text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); t = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); } if (t && t.length < 4e6) { etat.brouillon = t; etat.nom = decodeURIComponent(q.from || '').slice(0, 40) || etat.nom; etat.page = 'texte'; peindre(); } } catch {}
}

// ---------- L'écran
const h = (b, a = {}, ...f) => { const e = document.createElement(b); for (const [k, v] of Object.entries(a || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e[k] = v; else if (k in e && !k.startsWith('aria') && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v); } e.append(...f.flat(9).filter(x => x != null && x !== false && x !== '')); return e; };
const Bt = (t, f, c = '', non = false) => h('button', { type: 'button', className: 'b ' + c, onclick: f, disabled: non }, t);
const P = (titre, ...f) => h('section', { className: 'p' }, titre && h('h2', {}, titre), ...f);
const Ch = (nom, aide, ...f) => h('label', { className: 'l' }, h('span', { className: 'e' }, nom, aide && h('br'), aide && h('small', {}, aide)), ...f);
const Num = (o, k, max = 1e9) => h('input', { type: 'number', min: 0, max, value: o[k] ?? '', placeholder: '—', onchange: e => { o[k] = e.target.value === '' ? null : Math.max(0, Math.floor(+e.target.value) || 0); sauver(); } });
const Coche = (nom, aide, v, f) => Ch(nom, aide, h('input', { type: 'checkbox', checked: v, onchange: e => { f(e.target.checked); sauver(); } }));
const Sel = (l, v, f) => h('select', { style: 'width:auto;max-width:100%', onchange: e => f(e.target.value) }, l.map(([a, b]) => h('option', { value: a, selected: a === v }, b)));
const Seg = (l, v, f) => h('span', { className: 'seg' }, l.map(([a, b]) => h('button', { type: 'button', 'aria-pressed': String(a === v), onclick: () => f(a) }, b)));
const ext = (u, t) => h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, t + ' ↗');
function demander(titre, texte, oui, non = T('Annuler')) { return new Promise(f => { const d = h('dialog', {}, h('h2', {}, titre), h('p', { style: 'white-space:pre-line' }, texte), h('div', { className: 'l' }, h('span', { className: 'e' }), Bt(non, () => d.close('')), Bt(oui, () => d.close('oui'), 'o'))); d.onclose = () => { d.remove(); f(d.returnValue === 'oui'); }; document.body.append(d); d.showModal(); }); }
const pret = l => l.filter(p => p.ext).length;
// Le menu, rangé par espace puis par groupe, avec un accueil par espace et l'aide toujours en bas (18/12/2026).
// [page, nom, icône, phrase de l'accueil]
const MENU = {
  audios: [['Créer', [['studio', 'Studio', '🎙️', 'Ajoutez un texte pour créer votre première cassette.'], ['texte', 'Texte', '📄', 'Déposez un document Word ou collez un texte. Il est coupé en pistes.'], ['versets', 'Versets', '📖', 'Mettez à jour un ou plusieurs versets : chaque verset devient un audio séparé.']]],
    ['Réglages', [['voix', 'Voix', '🎚️', 'Choisissez un service, connectez votre compte, puis votre voix.'], ['compteur', 'Compteur', '⏱️', "L'aiguille ne dépasse jamais votre plafond."]]]],
  videos: [['Créer', [['videosia', 'Créer une vidéo', '✨', 'Décrivez ce que vous voulez voir : une IA le filme.'], ['traduire', 'Traduire une vidéo', '🌍', "Votre vidéo parle une autre langue, avec la même image et la même musique. Dans l'application Mac : gratuit, ou avec l'IA et les voix de votre choix."], ['voixoff', 'Voix off', '🎬', 'Votre texte, lu comme dans une vidéo : récit, cinéma, documentaire…']]]],
  images: [['Créer', [['imagesia', 'Créer une image', '🖼️', 'Décrivez ce que vous voulez voir : une IA le dessine.']]]]
};
const PAGES = [['audios', 'Accueil'], ['videos', 'Accueil'], ['images', 'Accueil'], ...Object.values(MENU).flatMap(g => g.flatMap(([, l]) => l)), ['guide', 'Aide et réglages']];
// Trois grandes portes : Audios (les sermons), Vidéos et Images. Chacune montre seulement ses outils (demandé le 13/12/2026).
const ESPACES = [['audios', 'Audios', '🎙️'], ['videos', 'Vidéos', '🎬'], ['images', 'Images', '🖼️']];
const espaceDe = p => p === 'guide' ? (etat.espace || 'audios') : MENU[p] ? p : Object.keys(MENU).find(k => MENU[k].some(([, l]) => l.some(([q]) => q === p))) || 'audios';
function aller(p) { if (p !== 'guide') { etat.espace = espaceDe(p); (etat.dernieres ||= {})[etat.espace] = p; } etat.page = p; vivant.refus = ''; peindre(); scrollTo(0, 0); }
let cadre = false; function peindre() { if (!cadre) { cadre = true; requestAnimationFrame(() => { cadre = false; dessiner(); }); } }
function dessiner() {
  document.documentElement.lang = lng(); 
  // Deux apparences, comme sur Mac : Aurore (sombre, verre, une couleur par espace) ou Papier et encre (clair, vermillon) (18/12/2026).
  const ap = apparence(), de = document.documentElement; de.dataset.apparence = ap; de.dataset.espace = espaceDe(etat.page);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', ap === 'papier' ? '#f4efe4' : '#0a0b10');
  const f = document.activeElement, id = f?.id, pos = [f?.selectionStart, f?.selectionEnd], defile = document.querySelector('.liste')?.scrollTop;
  const esp = espaceDe(etat.page), s = S(), so = cle(s.id) ? s.id === 'google' ? (reg('google').formule === 'gratuit' ? T('gratuit') : dollars() == null ? T('branché') : '≈ ' + argent(Math.max(0, dollars()))) : solde() == null ? T('branché') : nb(Math.max(0, solde())) + ' ' + T(s.unite) : T('à connecter'), recharge = cle(s.id) && !gratuit() && vivant.compte?.retour > Date.now() && T('recharge le %@', new Date(vivant.compte.retour).toLocaleDateString(lng(), { day: 'numeric', month: 'long' }));
  document.getElementById('app').replaceChildren(
    h('nav', {}, h('div', { className: 'marque' }, h('i', {}, [1, 2, 3, 4, 5].map(() => h('b'))), h('span', {}, h('strong', {}, 'Dec Studio'), h('small', {}, T('Audio · Vidéo · Image')))),
      h('div', { className: 'espaces', role: 'tablist' }, ESPACES.map(([k, n, i]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(esp === k), disabled: vivant.occupe && esp !== k, onclick: () => aller(etat.dernieres?.[k] || k) }, h('b', {}, i), T(n)))),
      Entree(esp, '🏠', T('Accueil')),
      MENU[esp].map(([g, l]) => h('div', { className: 'groupe' }, h('small', {}, T(g)), l.map(([k, n, i]) => Entree(k, i, T(n), k === 'traduire' && 'Mac')))),
      esp !== 'audios' && h('p', { className: 'n note-espace' }, T('Rien ici ne touche vos sermons.')),
      h('div', { className: 'pied' }, ChoixApparence('apparence'), Entree('guide', '❔', T('Aide et réglages')),
        esp === 'audios' ? h('div', { className: 'bas' }, h('strong', {}, s.nom), h('br'), so, recharge && h('br'), recharge && h('small', { style: 'color:var(--ambre)' }, recharge))
          : h('div', { className: 'bas' }, h('strong', {}, T('Images et vidéos')), h('br'), mediaEtat().plafond == null ? T('Plafond du mois : à fixer') : T('Ce mois-ci : %@ sur %@', usd(moisM()), usd(mediaEtat().plafond))))),
    h('main', { className: /^(videos|images)ia$/.test(etat.page) || MENU[etat.page] ? 'large' : '', 'data-kicker': etat.page === 'guide' ? '' : T(ESPACES.find(x => x[0] === esp)[1]).toLocaleUpperCase(lng()) }, VUES[etat.page](), vivant.refus && !/^(videos|images)ia$/.test(etat.page) && h('p', { className: 'err', role: 'alert' }, vivant.refus)),
    h('div', { id: 'etat', role: 'status', hidden: !vivant.occupe }, h('span', { className: 'e', style: 'flex:1' }, vivant.info), Bt(vivant.stop ? T("Arrêt après l'audio en cours") : T('Arrêter'), () => { vivant.stop = true; peindre(); }, 'r', vivant.stop)));
  if (id) { const n = document.getElementById(id); if (n) { n.focus(); try { n.setSelectionRange(...pos); } catch {} } }
  if (defile) { const l = document.querySelector('.liste'); if (l) l.scrollTop = defile; }
}
// Le guide détaillé (guide.js). Les mots entre accolades sont des boutons de l'application.
const g4 = o => (o?.[lng()] || o?.en || o?.fr || '').replace(/\{([^{}]+)\}/g, (m, k) => T(k));
const chapitre = c => h('details', { className: 'chap', open: !!chapitre.ouverts[c.titre.fr], ontoggle: e => chapitre.ouverts[c.titre.fr] = e.target.open }, h('summary', {}, h('strong', {}, g4(c.titre)), h('small', {}, g4(c.resume))),
  h('ol', { className: 'guide' }, c.etapes.map(e => h('li', {}, g4(e)))), c.astuce && h('p', { className: 'n' }, '💡 ' + g4(c.astuce)), c.page && h('p', {}, Bt(T('Ouvrir cette page'), () => aller(c.page))));
chapitre.ouverts = {};
const SORTIE = 'https://github.com/nikaisedoua-source/kacou-audio/releases/latest/download/', installee = location.protocol === 'app:';
const etatBas = () => { const e = document.querySelector('#etat span'); if (e) e.textContent = vivant.info; };
const APPARENCES = [['aurore', 'Aurore', 'Sombre, verre et lumière. Chaque espace a sa couleur.'], ['papier', 'Papier et encre', 'Clair, comme un beau magazine. Une seule couleur : le vermillon.']];
const apparence = () => etat.apparence === 'papier' ? 'papier' : 'aurore';
const ChoixApparence = cl => h('div', { className: cl, role: 'radiogroup', 'aria-label': T('Apparence') }, h('small', {}, T('Apparence')), h('span', {}, APPARENCES.map(([k, n, d]) =>
  h('button', { type: 'button', role: 'radio', 'aria-checked': String(apparence() === k), title: T(d), onclick: () => { etat.apparence = k; sauver(); peindre(); } }, T(n)))));
// Le numéro de chaque page dans le menu (Papier et encre) : 00 pour l'accueil, puis 01, 02…
const numero = k => MENU[k] ? '00' : k === 'guide' ? '?' : String((Object.values(MENU).map(g => g.flatMap(([, l]) => l.map(([q]) => q))).find(a => a.includes(k)) || []).indexOf(k) + 1).padStart(2, '0');
const Entree = (k, i, n, badge) => h('button', { type: 'button', 'data-n': numero(k), 'aria-current': etat.page === k ? 'page' : null, onclick: () => aller(k) }, h('b', { className: 'ic', 'aria-hidden': 'true' }, i), h('span', {}, n), badge && h('em', { className: 'badge-nav' }, badge));
// L'accueil de chaque espace : de grandes cartes « Que voulez-vous faire ? »
const TITRES_ESP = { audios: ['Vos audios', 'Vos documents deviennent des audios, dans votre langue.'], videos: ['Vos vidéos', 'Créer, traduire et mettre une voix sur vos vidéos.'], images: ['Vos images', "Des images créées par l'IA, au prix annoncé avant de créer."] };
function Accueil(e) {
  return [h('h1', {}, T(TITRES_ESP[e][0])), h('p', { className: 'sous' }, T(TITRES_ESP[e][1])), h('h2', { className: 'q-accueil' }, T('Que voulez-vous faire ?')),
    MENU[e].map(([g, l]) => h('section', { className: 'accueil' }, h('small', { className: 'etiq' }, T(g)), h('div', { className: 'cartes-accueil' }, l.map(([k, n, i, d]) =>
      h('button', { type: 'button', className: 'carte-accueil', onclick: () => aller(k) }, h('i', { className: 'num', 'aria-hidden': 'true' }, numero(k)), h('b', { 'aria-hidden': 'true' }, i), h('strong', {}, T(n), k === 'traduire' && h('em', { className: 'badge-nav' }, 'Mac')), h('span', {}, T(d)), h('u', { className: 'fleche', 'aria-hidden': 'true' }, h('em', {}, T('Ouvrir')), ' →')))))),
    e !== 'audios' && h('p', { className: 'n' }, T('Rien ici ne touche vos sermons.'))];
}
// « Traduire une vidéo » est dans l'application Mac : la dictée, la voix d'origine enlevée et le montage se font sur le Mac.
// La traduction et les voix peuvent être gratuites (Apple, IA sur le Mac, voix du Mac) ou passer par le compte de la personne.
function PageTraduire() {
  return [h('h1', {}, T('Traduire une vidéo')), h('p', { className: 'sous' }, T("Votre vidéo parle une autre langue, avec la même image et la même musique. Dans l\'application Mac : gratuit, ou avec l\'IA et les voix de votre choix.")),
    P(T('Comment ça marche'), [
      ['👂', 'Le Mac écoute la vidéo', "La dictée d'Apple note chaque phrase, son heure exacte et qui parle (jusqu'à 6 personnes)."],
      ['🔇', "La voix d'origine est enlevée", 'La musique et les bruits restent. Gratuit, sans Internet.'],
      ['🌍', 'Chaque phrase est traduite', "Gratuit avec Apple ou une IA installée sur le Mac (Ollama, LM Studio). Ou avec votre clé : Gemini, DeepL, Microsoft (formules gratuites), OpenAI, Claude, Mistral… Les phrases arrivent une à une, et vos noms à garder ne bougent pas."],
      ['✍️', 'Vous relisez', "L'application signale une phrase vide, trop longue pour son temps, un nom ou un nombre absent. C'est vous qui écrivez."],
      ['🎙️', 'Une voix pour chaque personne', 'Les voix du Mac (gratuites) ou une voix IA de votre compte : ElevenLabs, Gemini, Microsoft… Un service différent par personne si vous voulez. Le prix est annoncé avant.'],
      ['🎬', 'La vidéo parle votre langue', "Chaque phrase à son heure, la même image au pixel près, et des sous-titres en plus."]].map(([i, a, b], n) =>
      h('div', { className: 'l' }, h('b', { className: 'ic-etape', 'aria-hidden': 'true' }, i), h('span', { className: 'e' }, h('strong', {}, (n + 1) + '. ' + T(a)), h('br'), h('small', {}, T(b)))))),
    P(T('Où ça marche'), h('p', {}, T("Pour l'instant, dans l'application Mac (macOS 26 ou plus récent) : l'écoute de la vidéo, la voix d'origine enlevée et le montage se font sur le Mac. Sur Windows et sur le site web, ce n'est pas encore possible.")),
      installee && !/Mac/.test(navigator.platform) ? h('p', { className: 'n' }, T("Ouvrez l'application sur un Mac.")) : h('a', { className: 'b o', href: SORTIE + 'Dec-Audio-Studio-Mac.dmg' }, T('Pour Mac')))];
}
const VUES = {
  audios: () => Accueil('audios'), videos: () => Accueil('videos'), images: () => Accueil('images'), traduire: PageTraduire,
  voixoff: () => PageVoixOff(),
  videosia: () => PageMedias('video'),
  imagesia: () => PageMedias('image'),
  studio() {
    const l = etat.pistes, s = S(), m = modele(), faire = l.filter(p => !p.ext), mal = l.filter(p => p.ext && soucis(p).length).length;
    if (!vivant.occupe) controler(l);
    return [h('h1', {}, T('Studio')), h('p', { className: 'sous' }, l.length ? T('%lld audios prêts sur %lld', pret(l), l.length) + (mal ? ' · ' + T('À réécouter : %lld', mal) : '') : T('Ajoutez un texte pour créer votre première cassette.')),
      P('', h('div', { className: 'l' }, h('span', { className: 'e' }, s.nom + (reg(s.id).nomVoix ? ', ' + reg(s.id).nomVoix : '')), Bt(T('Changer de voix'), () => aller('voix'), '', vivant.occupe)), vivant.modeles.length > 0 && ChoixModele()),
      !l.length ? Bt(T('Ajouter un texte'), () => aller('texte'), 'o') : [
        h('div', { className: 'l' }, pret(l) > 0 && Bt(T('Tout télécharger'), () => prendre(l.filter(p => p.ext))), pret(l) > 1 && Bt(T('Un seul MP3 256'), () => fusionner(l.filter(p => p.ext)), '', vivant.occupe),
          faire.length > 0 && Bt(T('Enregistrer') + ' · ' + faire.length, () => enregistrer(l), 'o', vivant.occupe)),
        vivant.info && !vivant.occupe && h('p', { className: 'ok' }, vivant.info),
        vivant.recharge && h('section', { className: 'p alerte', role: 'status' }, h('div', { className: 'l' }, h('strong', { className: 'e' }, '⚡ ' + T('Vos crédits sont rechargés.') + (faire.length ? ' ' + T('Pistes en attente : %lld', faire.length) : '')), Bt('OK', () => { vivant.recharge = false; peindre(); }))),
        aPrendre(l).length ? h('section', { className: 'p alerte', role: 'status' }, h('div', { className: 'l' }, h('div', { className: 'e' }, h('strong', {}, T('Audios pas encore téléchargés : %lld', aPrendre(l).length)), h('p', { className: 'n' }, T("Téléchargez-les maintenant : ils ne sont gardés que dans cette application.")), conseilSafari()), Bt(T('Télécharger'), () => prendre(aPrendre(l)), 'o', vivant.occupe))) : pret(l) > 0 && conseilSafari(),
        P('', l.map(p => h('div', { className: 'piste' }, h('div', { className: 'l' }, h('strong', { className: 'e' }, p.nom), h('small', {}, p.ext ? h('span', { className: 'ok' }, p.ext.toUpperCase()) : T('%@ car.', nb([...p.texte].length)) + (m && !gratuit() ? ' · ≤ ' + nb(s.pire(p.texte, m)) + ' ' + T(s.unite) : '')),
          p.ext && Bt(T('Télécharger'), () => prendre([p])), Bt('✎ ' + T('Texte'), () => ouvrirTexte(p), '', vivant.occupe), !p.ext && Bt(T('Enregistrer'), () => enregistrer([p]), '', vivant.occupe),
          h('button', { type: 'button', className: 'rond', title: T('Supprimer'), 'aria-label': T('Supprimer') + ' ' + p.nom, disabled: vivant.occupe, onclick: async () => { if (p.ext && !await demander(T('Supprimer') + ' ?', p.nom, T('Supprimer'))) return; await audios.ote(p.id); await audios.ote('avant|' + p.id); oublierAudio(p); etat.pistes = etat.pistes.filter(x => x !== p); sauver(); peindre(); } }, '×')),
          p.ext ? [Soucis(p), LecteurPiste(p)] : h('p', { className: 'n debut' }, p.texte.replace(/\s+/g, ' ').slice(0, 160)))))]];
  },
  texte() {
    const x = etat.brouillon.trim() ? pistes(etat.brouillon, etat.nom.trim() || T('Texte')) : null, file = vivant.file || [];
    return [h('h1', {}, T('Texte')), h('p', { className: 'sous' }, T('Déposez un document Word ou collez un texte. Il est coupé en pistes.')),
      P('', h('div', { className: 'depot', style: 'padding:14px', ondragover: e => { e.preventDefault(); e.currentTarget.classList.add('sur'); }, ondragleave: e => e.currentTarget.classList.remove('sur'), ondrop: e => { e.preventDefault(); const f = [...e.dataTransfer.files]; if (f.length) recevoirFichiers(f); } },
        h('div', { className: 'l' }, Bt(T('Un fichier texte ou Word'), () => { const i = h('input', { type: 'file', accept: '.docx,.txt,.md', multiple: true }); i.onchange = () => i.files.length && recevoirFichiers([...i.files]); i.click(); }, 'o'), h('input', { id: 'nom', className: 'e', type: 'text', placeholder: T('Nom de la cassette'), value: etat.nom, oninput: e => { etat.nom = e.target.value; vivant.nomTape = !!etat.nom.trim(); sauver(); }, onchange: () => peindre() })),
        file.length > 0 && h('div', { className: 'l', style: 'margin-top:12px' }, h('span', { className: 'e', style: 'color:var(--ambre)' }, T('Documents en attente : %lld', file.length), h('br'), h('small', {}, file.map(f => f.name).join(', '))), x && Bt(T('Passer ce document'), async () => { etat.brouillon = ''; vivant.nomTape = false; await documentSuivant(); peindre(); })),
        h('textarea', { id: 'brouillon', style: 'margin-top:12px', placeholder: T('Votre texte, votre voix'), value: etat.brouillon, onchange: e => { etat.brouillon = e.target.value; sauver(); peindre(); } }))),
      x && PanneauAssistant(etat.brouillon, x.doc),
      P(T('Diction'), REGLES.map(([k, n]) => Coche(T(n), '', etat.regles.includes(k), v => { etat.regles = v ? [...etat.regles, k] : etat.regles.filter(y => y !== k); peindre(); })),
        code(etat.langue) === 'zh' && Coche(T('Accentuer « Amen »'), T('Le même lecteur prononce « 会众说：阿门 » avec une intonation marquée. Disponible avec ElevenLabs v3 et v4.'), etat.tonAmen !== false, v => { etat.tonAmen = v; peindre(); }),
        Ch(T("Longueur d'un audio"), '', h('input', { type: 'number', min: 300, max: 10000, step: 100, value: etat.taille, onchange: e => { etat.taille = Math.min(10000, Math.max(300, +e.target.value || 3000)); sauver(); peindre(); } }))),
      h('div', { className: 'dico' }, P(T('Dictionnaire de prononciation'), h('p', { className: 'n' }, T("Un mot mal lu ? Écrivez-le comme il s'entend : Kacou → Kakou.")),
        etat.mots.map((w, i) => h('div', { className: 'l' }, h('input', { className: 'e', type: 'text', 'aria-label': T('écrit'), placeholder: T('écrit'), value: w.de, onchange: e => { w.de = e.target.value; sauver(); peindre(); } }), '→', h('input', { className: 'e', type: 'text', 'aria-label': T('se lit'), placeholder: T('se lit'), value: w.par, onchange: e => { w.par = e.target.value; sauver(); peindre(); } }), h('button', { type: 'button', className: 'rond', 'aria-label': T('Enlever'), onclick: () => { etat.mots.splice(i, 1); sauver(); peindre(); } }, '×'))),
        BoutonsDico())),
      x && P(T('Ce qui sera lu'),
        h('div', { className: 'liste' }, x.pistes.map(p => h('div', { className: 'piste' }, h('strong', {}, p.nom), ' ', h('small', { className: 'n' }, T('%@ car.', nb([...p.texte].length))), h('div', { style: 'white-space:pre-line' }, p.texte)))),
        h('p', { className: 'l' }, file.length > 0 && Bt(T('Ajouter les %lld documents', file.length + 1), () => ajouterEtSuivre(x, true)), Bt(file.length ? T('Ajouter et voir le suivant') : T('Ajouter au studio') + ' · ' + x.pistes.length, () => ajouterEtSuivre(x, false), 'o')))];
  },
  versets() {
    if (!etat.fiches.length) etat.fiches = [fiche()];
    const coller = t => { const l = lireVersets(t); if (!l.length) return; etat.fiches = [...etat.fiches.filter(f => f.texte.trim() || f.chapitre.trim() || f.verset.trim()), ...l]; vivant.refus = ''; sauver(); peindre(); };
    const pleines = () => etat.fiches.filter(f => f.texte.trim()), doubles = f => nomFiche(f) && etat.fiches.filter(x => nomFiche(x) === nomFiche(f)).length > 1;
    const bon = () => pleines().length > 0 && pleines().every(f => nomFiche(f) && !doubles(f)), vues = [];
    const ok = Bt('', () => {
      if (!bon() || vivant.occupe) return;
      for (const f of pleines()) { const n = nomFiche(f), x = etat.pistes.find(p => p.nom === n && !p.ext); if (x) x.texte = lecture(f); else etat.pistes.push({ id: crypto.randomUUID(), nom: n, texte: lecture(f) }); }
      etat.fiches = [fiche()]; sauver(); aller('studio');
    }, 'o');
    const maj = () => { sauver(); for (const v of vues) v(); ok.textContent = T('Ajouter au studio') + ' · ' + pleines().length; ok.disabled = !bon() || vivant.occupe; };
    const carte = f => {
      const msg = h('span', { className: 'e' }), n = h('small', {});
      vues.push(() => {
        const ch = lecture(f).match(/\S*\p{Nd}\S*/gu) || [], nom = nomFiche(f), vide = !f.texte.trim() && !f.chapitre.trim() && !f.verset.trim();
        const non = doubles(f) ? T('Ce verset est noté deux fois.') : vide || nom ? '' : cassette(f.chapitre) ? T('Notez le verset : 12, ou 12-14 pour plusieurs.') : T('Notez le chapitre.');
        msg.textContent = non || nom; msg.className = 'e ' + (non ? 'err' : 'ok'); n.textContent = (ch.length ? '# ' + ch.slice(0, 3).join('  ') + ' · ' : '') + T('%@ car.', nb([...lecture(f)].length)); n.title = ch.length ? T('Ces chiffres seront lus tels quels. Corrigez-les si besoin.') : '';
      });
      return P('', h('div', { className: 'l' },
        h('input', { id: 'c' + f.id, type: 'text', style: 'width:150px', 'aria-label': T('Chapitre'), placeholder: T('Chapitre'), value: f.chapitre, oninput: e => { f.chapitre = e.target.value; maj(); } }),
        h('input', { id: 'v' + f.id, type: 'text', style: 'width:90px', 'aria-label': T('Verset'), placeholder: T('Verset'), value: f.verset, oninput: e => { f.verset = e.target.value; maj(); } }), msg, n,
        h('button', { type: 'button', className: 'rond', title: T('Enlever ce verset'), 'aria-label': T('Enlever ce verset'), onclick: () => { etat.fiches = etat.fiches.filter(x => x !== f); sauver(); peindre(); } }, '×')),
        h('textarea', { id: 't' + f.id, style: 'margin-top:12px;min-height:100px;height:100px', 'aria-label': T('Texte du verset'), placeholder: T('Texte du verset'), value: f.texte, oninput: e => {
          f.texte = e.target.value; const l = lireVersets(f.texte);
          if (l.length && l.every(x => x.texte) && (l.length > 1 ? l.every(x => x.chapitre) : l[0].verset && (l[0].chapitre || !f.verset.trim()))) { l[0].id = f.id; for (const x of l) x.chapitre ||= f.chapitre; etat.fiches.splice(etat.fiches.indexOf(f), 1, ...l); sauver(); return peindre(); }
          maj();
        } }));
    };
    const vue = [h('h1', {}, T('Versets')), h('p', { className: 'sous' }, T('Mettez à jour un ou plusieurs versets : chaque verset devient un audio séparé.')),
      h('div', { className: 'l', style: 'margin-bottom:16px' }, h('span', { className: 'n e' }, T("Collez vos versets tels quels, par exemple : « Kc.151, 12 Texte du verset ». Le texte n'est ni coupé ni raccourci.")),
        Bt(T('Coller'), async () => { try { coller(await navigator.clipboard.readText()); } catch { vivant.refus = T("Copiez d'abord un texte."); peindre(); } }),
        Bt(T('Ajouter un verset'), () => { etat.fiches.push(fiche(etat.fiches.at(-1)?.chapitre)); sauver(); peindre(); })),
      P('', Coche(T('Lire aussi le chapitre et le verset'), '', etat.reference, v => { etat.reference = v; maj(); })),
      etat.fiches.map(carte), h('p', {}, ok)];
    maj(); return vue;
  },
  voix() {
    const s = S(), r = reg(s.id), fam = [['gratuit', 'Gratuit chaque mois, puis payant'], ['payant', 'Abonnement ou crédits']];
    const choisir = id => { if (vivant.occupe) return; etat.source = id; Object.assign(vivant, { refus: '', cherche: '', genre: '', ailleurs: false }); sauver(); connecter(); };
    const q = vivant.cherche.toLocaleLowerCase(), l = vivant.voix.filter(v => (!q || (v.nom + ' ' + v.detail).toLocaleLowerCase().includes(q)) && (!vivant.genre || v.genre === vivant.genre) && (!v.modeles.length || v.modeles.includes(r.modele)) && (!v.langue || [v.langue, ...v.autres].some(x => code(x) === code(etat.langue))));
    const d = rangerVoix(l, r.voix, vivant.ailleurs || !!q);
    const carte = v => h('div', { className: 'v', 'data-on': r.voix === v.id },
          (v.apercu || s.extrait) && !v.muet && h('button', { type: 'button', className: 'rond', title: T('Écouter, gratuit'), 'aria-label': T('Écouter %@', v.nom), onclick: () => ecouter(v) }, vivant.joue === v.id ? '■' : '▶'),
          h('button', { type: 'button', className: 'rond a', title: T('Écouter, quelques caractères'), 'aria-label': T('Écouter %@', v.nom) + ' ' + nomLangue(etat.langue), disabled: vivant.occupe, onclick: () => ecouterIci(v) }, code(etat.langue).toUpperCase()),
          h('div', { className: 'e' }, v.nom, h('small', {}, v.detail)), r.voix === v.id ? h('span', { className: 'ok' }, '✓ ' + T('choisie')) : Bt(T('Choisir'), () => { r.voix = v.id; r.nomVoix = v.nom; sauver(); peindre(); }, '', vivant.occupe));
    const suite = (x, n = 200) => [x.slice(0, n).map(carte), x.length > n && h('p', { className: 'n' }, T('Et %lld autres : utilisez la recherche.', x.length - n))];
    return [h('h1', {}, T('Voix')), h('p', { className: 'sous' }, T('Choisissez un service, connectez votre compte, puis votre voix.')),
      fam.map(([k, n]) => [h('h2', {}, T(n)), h('div', { className: 'g', style: 'margin-bottom:18px' }, Object.values(SERVICES).filter(x => x.famille === k).map(x => { const non = x.langues && !x.langues.some(y => code(y) === code(etat.langue)); return h('button', { type: 'button', className: 's', 'aria-pressed': String(x === s), 'data-non': non, onclick: () => choisir(x.id) }, h('strong', {}, x.nom), h('small', {}, non ? T('sans %@', nomLangue(etat.langue)) : cle(x.id) ? T('connecté') : T('à connecter'))); }))]),
      P(T('Langue de lecture'), Sel(LANGUES_VOIX.map(x => [x, nomLangue(x)]).sort((a, b) => a[1].localeCompare(b[1], lng())), etat.langue, v => { etat.langue = v; sauver(); connecter(); })),
      cle(s.id) ? null : VUES.cle(s, r), vivant.charge && h('p', {}, T('Recherche des voix…')), vivant.panne && h('p', { className: 'err' }, vivant.panne),
      CarteClone(s, r), vivant.voix.length > 0 && P(T('Cabine de voix'), h('div', { className: 'l' }, h('input', { id: 'cherche', className: 'e', type: 'search', placeholder: T('Chercher une voix'), value: vivant.cherche, oninput: e => { vivant.cherche = e.target.value; peindre(); } }), Seg([['', T('Toutes')], ['f', T('Femmes')], ['h', T('Hommes')]], vivant.genre, v => { vivant.genre = v; peindre(); })),
        h('div', { className: 'liste', style: 'margin-top:12px' }, l.length ? [suite(d.ici), d.seules && h('p', { className: 'n' }, T("Aucune voix n'est faite spécialement pour cette langue. Celles-ci peuvent la lire.")), d.montre && !d.seules && h('h3', {}, T("Voix d'autres langues")), d.montre && suite(d.loin)] : h('p', { className: 'n' }, T('%@ n\'a pas de voix en %@ pour ce modèle.', s.nom, nomLangue(etat.langue)))),
        d.loin.length > 0 && !d.seules && !q && h('p', {}, Bt(vivant.ailleurs ? T('Cacher les autres langues') : T("Voir les voix d'autres langues (%lld)", d.loin.length), () => { vivant.ailleurs = !vivant.ailleurs; peindre(); }))),
      vivant.modeles.length > 0 && P(T('Table de mixage'), ChoixModele(),
        s.id === 'elevenlabs' && h('p', { className: 'l' }, ...[
          ['Sage ancien posé', .80, .10, .78], ['Sage ancien solennel', .68, .30, .80], ['Sage ancien conteur', .62, .20, .88]
        ].map(([nom, stabilite, style, vitesse]) => Bt(T(nom), () => { Object.assign(r.boutons, { stabilite, style, vitesse }); sauver(); peindre(); }, '', !r.voix || vivant.occupe))),
        s.reglages && h('p', {}, Bt(T('Reprendre mes réglages ElevenLabs'), reprendreReglages, '', !r.voix || vivant.occupe), ' ', h('small', { className: 'n' }, !r.voix ? T("Choisissez d'abord une voix.") : vivant.repris === r.voix ? T('✓ Réglages repris.') : T('Ceux de cette voix, lus sur votre compte. Gratuit.'))),
        s.boutons.map(b => { const o = h('output', { className: 'num', style: 'min-width:52px;text-align:end' }, String(r.boutons[b.id] ?? b.def)); return Ch(T(b.nom), '', h('input', { type: 'range', min: b.min, max: b.max, step: b.pas, value: r.boutons[b.id] ?? b.def, oninput: e => { r.boutons[b.id] = +e.target.value; o.textContent = e.target.value; }, onchange: sauver }), o); }),
        Ch(T('Format du fichier'), '', Sel(s.formats.map(([a, b]) => [a, T(b)]), r.format, v => { r.format = v; sauver(); }))),
      cle(s.id) && P(T('Ma clé'), h('p', { className: 'n' }, T('Envoyée seulement à') + ' ' + (s.region ? r.region + '.tts.speech.microsoft.com' : s.hote)), Bt(T('Supprimer la clé'), () => { delete memoire[s.id]; localStorage.removeItem('kacou.cle.' + s.id); connecter(); }))];
  },
  cle(s, r) {
    let garde = false; const c = h('input', { id: 'cle', type: 'password', autocomplete: 'off', spellcheck: false, placeholder: T('Collez-la ici'), 'aria-label': T('Votre clé') });
    const ok = () => { const k = c.value.trim().replace(/^(Basic|Bearer|Token) /, ''); if (!k) { vivant.refus = T('Cette clé est vide.'); return peindre(); } if (!/^[\x21-\x7e]+$/.test(k)) { vivant.refus = T('Clé refusée : elle est incorrecte ou expirée.'); return peindre(); } c.value = ''; vivant.refus = ''; if (garde) ecrire('kacou.cle.' + s.id, k); else memoire[s.id] = k; connecter(); };
    return P(T('Connecter %@', s.nom), h('ol', { className: 'guide' }, h('li', {}, ext(s.page, T('Ouvrez le site')), h('br'), h('span', { className: 'n' }, T(s.conseil))), h('li', {}, T('Copiez votre clé')), h('li', {}, T('Collez-la ici'), s.region && h('input', { type: 'text', style: 'margin:8px 0', placeholder: T('Région, par exemple westeurope'), value: r.region, onchange: e => { r.region = e.target.value.trim().toLowerCase(); sauver(); } }), c)),
      Coche(T('Se souvenir de ma clé sur cet appareil'), T('Ne cochez pas cette case sur un appareil partagé.'), false, v => garde = v), h('p', {}, Bt(T('Connecter'), ok, 'o')), h('p', { className: 'n' }, T("Vos textes et vos clés restent sur cet appareil. Ils ne sont envoyés qu'au service de voix choisi.")));
  },
  compteur() {
    const s = S(), r = reg(s.id), u = T(s.unite), m = depenses(s.id, debut('mois')), part = r.plafond ? Math.min(100, m / r.plafond * 100) : 0, j = journal().filter(e => e.s === s.id).slice(-30).reverse(), c = vivant.compte;
    const Credit = k => [c?.solde == null && s.id === 'google' && [Ch(T('Mon compte Google'), r.formule === 'gratuit' ? T("Compte gratuit : Google ne facture rien, il n'y a donc pas de crédit à afficher. Quand la limite gratuite est atteinte, il refuse et il faut attendre. Google peut utiliser vos textes pour améliorer ses produits.") : r.formule ? '' : T("Gratuit si vous n'avez jamais donné de carte bancaire à Google pour cette clé."), Seg([['gratuit', T('Gratuit')], ['paye', T('Payant')]], r.formule, v => { r.formule = v; sauver(); peindre(); })), r.formule === 'paye' && Saisie(T('Mon crédit actuel, en dollars'), T("Google ne transmet pas votre crédit aux applications. Écrivez-le une fois : l'application retire chaque dépense, comptée au prix officiel et un peu large, et s'arrête à zéro."), .01)],
      c?.solde == null && s.id !== 'google' && s.id !== 'elevenlabs' && Saisie(T('Mon crédit actuel') + ' (' + u + ')', T("%@ ne transmet pas votre crédit aux applications. Écrivez-le une fois : l'application retire chaque dépense et s'arrête à zéro.", s.nom), 1)];
    const Saisie = (n, a, pas) => Ch(n, a, h('input', { type: 'number', min: 0, step: pas, value: r.credit ?? '', onchange: e => { r.credit = e.target.value === '' ? null : Math.max(0, +e.target.value || 0); r.creditLe = Date.now(); sauver(); peindre(); } }));
    const reste = s.id === 'google' ? (r.formule === 'paye' && dollars() != null ? '≈ ' + argent(Math.max(0, dollars())) : null) : solde() == null ? null : nb(Math.max(0, solde())) + ' ' + u;
    return [h('h1', {}, T('Compteur')), h('p', { className: 'sous' }, T("L'aiguille ne dépasse jamais votre plafond.")),
      P(T('DÉPENSE DU MOIS') + ', ' + s.nom, h('div', { className: 'grand' }, nb(m) + ' / ' + (r.plafond == null ? '—' : nb(r.plafond)) + ' ' + u), h('div', { className: 'jauge' + (part >= 80 ? ' x' : ''), style: 'margin:12px 0' }, h('i', { style: `width:${part}%` })), r.plafond == null && h('p', { className: 'err' }, T('aucun plafond fixé')), reste && h('p', {}, T('Crédits restants') + ' : ' + reste)),
      P(T('Mes limites'), Ch(T('Plafond par mois') + ' (' + u + ')', T('Vide : aucun audio payant'), Num(r, 'plafond')), Ch(T('Plafond par jour') + ' (' + u + ')', T('Vide : pas de limite'), Num(r, 'parJour')), Ch(T('Plafond par enregistrement') + ' (' + u + ')', T('Vide : pas de limite'), Num(r, 'parFois')), Ch(T('Crédits à garder') + ' (' + u + ')', T('Jamais touchés : évite de déclencher une recharge automatique.'), Num(r, 'reserve')),
        Coche(T('Arrêt à zéro crédit'), T("Jamais de dépassement payant : sans crédit, l'application n'envoie plus rien."), r.arret, v => r.arret = v), Coche(T("Frein d'urgence"), T("Plus aucune dépense tant qu'il est serré."), r.frein, v => r.frein = v), h('p', {}, Bt(T('Valider'), () => { sauver(); vivant.info = ''; peindre(); }, 'o'))),
      P(T('Mon abonnement'), cle(s.id) ? [c?.formule && h('div', { className: 'grand' }, c.formule), vivant.panne && h('p', { className: 'err' }, vivant.panne), (c?.details || []).map(([a, b]) => h('div', { className: 'l' }, h('span', { className: 'e n' }, a), h('strong', {}, b))), c?.retour > Date.now() && h('p', {}, Bt(T('Me le rappeler dans Calendrier'), () => rappel(c.retour, s.nom))), Credit()] : Bt(T('Connecter mon compte'), () => aller('voix'))),
      P(T('CARNET DE DÉPENSES'), j.length ? j.map(e => h('div', { className: 'l' }, h('span', { className: 'e' }, e.a + (e.attente ? ' ?' : ''), h('br'), h('small', {}, jour(e.d))), h('strong', { className: 'num' }, nb(e.n) + ' ' + u))) : h('p', { className: 'n' }, T('Aucune dépense.')))];
  },
  guide() {
    const e = [['1. Branchez une voix', "Choisissez un service, ouvrez son site, copiez votre clé et collez-la."], ['2. Fixez votre plafond', "Écrivez combien vous acceptez de dépenser par mois, puis Valider. L'application s'arrête avant de le dépasser."], ['3. Ajoutez un texte', 'Déposez un document Word ou collez un texte. Il est coupé en pistes.'], ['4. Soignez la lecture', "Un mot mal lu ? Écrivez-le comme il s'entend : Kacou → Kakou."], ['5. Enregistrez', 'Le prix est affiché avant.']];
    return [h('img', { src: 'icon-192.png', alt: '', width: 72, height: 72, style: 'display:block;margin:0 0 8px -6px' }), h('h1', {}, 'Dec Studio Audio Vidéo'), h('p', { className: 'sous' }, T('Transformez vos documents en audios, dans votre langue.')), h('p', { className: 'n', style: 'margin-top:-6px' }, T('Créé par Decassan Nikaise')),
      !installee && P(T("Installer l'application"), h('div', { className: 'l' }, h('a', { className: 'b o', href: SORTIE + 'Dec-Audio-Studio-Windows.exe' }, T('Pour Windows')), h('a', { className: 'b o', href: SORTIE + 'Dec-Audio-Studio-Mac.dmg' }, T('Pour Mac'))), h('p', { className: 'n' }, T('Windows 10 ou plus récent') + ' · ' + T('macOS 14 ou plus récent')), h('p', { className: 'n' }, T("Sur téléphone ou tablette : ajoutez cette page à l'écran d'accueil."))),
      P(T('Apparence'), ChoixApparence('apparence-page'), h('p', { className: 'n' }, T(APPARENCES.find(x => x[0] === apparence())[2]))),
      P(T("Langue de l'application"), Sel([['', T('Automatique')], ...Object.entries(LANGUES_APP)], etat.langueApp, v => { etat.langueApp = v; sauver(); connecter(); })),
      P(T('Votre premier audio en cinq étapes.'), e.map(([a, b], i) => h('div', { className: 'l' }, h('span', { className: 'e' }, h('strong', {}, T(a)), h('br'), h('small', {}, T(b))), Bt(T('Ouvrir %@', T(PAGES.find(x => x[0] === ['voix', 'compteur', 'texte', 'texte', 'studio'][i])[1])), () => aller(PAGES.find(x => x[0] === ['voix', 'compteur', 'texte', 'texte', 'studio'][i])[0]), i ? '' : 'o')))),
      P(T('Pas à pas'), (window.GUIDE || []).map(chapitre)),
      P(T('Questions'), h('p', {}, h('strong', {}, T('Puis-je être facturé plus que prévu ?')), h('br'), T("L'application compte avant chaque audio et refuse dès que votre plafond serait dépassé. « Arrêt à zéro crédit » empêche tout dépassement payant.")), h('p', {}, h('strong', {}, T('Avec ou sans perte ?')), h('br'), T('MP3 : petit fichier, parfait pour écouter et partager. WAV ou FLAC : qualité entière, pour le montage. Le choix est dans Voix, « Format du fichier ».')), h('p', { className: 'n' }, T("Vos textes et vos clés restent sur cet appareil. Ils ne sont envoyés qu'au service de voix choisi.")))];
  }
};
if (etat.pistes.length) etat.page = 'studio';
if (!VUES[etat.page]) etat.page = etat.page === 'medias' ? 'imagesia' : 'studio';
addEventListener('beforeunload', e => { if (vivant.occupe) e.preventDefault(); });
addEventListener('hashchange', adresse);
navigator.storage?.persist?.(); if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
dessiner(); connecter(); adresse();
