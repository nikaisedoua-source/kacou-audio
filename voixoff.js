'use strict';
// Voix off : un texte pour une vidéo, lu dans un style vivant. Sans lien avec les sermons.
// Les indications de jeu suivent la documentation de chaque service :
// ElevenLabs v3/v4 : consignes entre crochets ; ElevenLabs v2/Flash : <break time="x.xs" /> ;
// Gemini : style dans speech_metadata, pauses <short pause>/<long pause> ; Microsoft : mstts:express-as.
// On s'inspire des grands styles sans imiter une personne réelle. L'IA ne doit rien inventer ; la personne relit.
// Le catalogue des styles (noms en 4 langues, jeu pour chaque service) est dans stylesvo.js, écrit par source/styles.py.
const vo = () => { const v = etat.vo ||= { texte: '', script: '', style: 'recit', reecrire: true, pour: '', pistes: [] }; v.mesStyles ||= []; return v; };
const dit = o => (o && (o[lng()] || o.fr)) || '';
const tousVO = () => STYLES_VO.styles;
/// Un style de la personne : ElevenLabs et Microsoft suivent le style proche ; Gemini et la réécriture suivent aussi sa description.
function persoVO(m) {
  const b = tousVO().find(x => x.id === m.base) || tousVO()[0], d = (m.description || '').trim();
  return { ...b, id: m.id, famille: 'perso', emoji: '🎨', perso: true, nom: { fr: m.nom }, resume: { fr: d || dit(b.resume) }, rythme: m.rythme ?? 1,
    gemini: d ? b.gemini + '. Delivery asked by the author: ' + d : b.gemini,
    ia: d ? b.ia + '. The author describes the wanted style in their own words (follow it, but never invent anything): "' + d + '"' : b.ia };
}
const styleVO = () => { const v = vo(), m = v.mesStyles.find(x => x.id === v.style); return m ? persoVO(m) : tousVO().find(x => x.id === v.style) || tousVO().find(x => x.id === 'recit') || tousVO()[0]; };
/// Ce que la voix choisie comprend.
function jeuVO() {
  const m = reg(etat.source).modele || '';
  if (etat.source === 'elevenlabs') return /v3|v4/.test(m) ? 'balises' : 'pauses';
  return etat.source === 'google' ? 'gemini' : etat.source === 'microsoft' ? 'microsoft' : 'simple';
}
const optionVO = st => etat.source === 'google' ? st.gemini : etat.source === 'microsoft' ? st.microsoft : null;
const paragraphesVO = t => t.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
const nuVO = t => t.replace(/\[[^\]\n]{1,80}\]\s*/g, '').replace(/\s*<(break[^>]*|short pause|long pause)>\s*/g, ' ');
/// Le script prêt à lire, avec le jeu que la voix comprend. Les mots ne changent pas.
function preparerVO(texte, st, jeu) {
  const p = paragraphesVO(nuVO(texte)), [accroche, corps, question, fin] = st.balises, sortie = [], r = st.rythme ?? 1; let derniere = '', pauses = 0;
  p.forEach((x, i) => {
    let l = x;
    if (jeu === 'balises') {
      const tag = i === 0 ? accroche : i === p.length - 1 && p.length >= 3 ? fin : x.endsWith('?') ? question : corps;
      if (tag !== derniere) { l = tag + ' ' + x; derniere = tag; }      // une consigne seulement quand le ton change
    }
    if (i < p.length - 1 && pauses < 10) {
      if (jeu === 'pauses') { l += ` <break time="${i === 0 ? ['1.2', '0.9', '0.6'][r] : ['0.8', '0.5', '0.3'][r]}s" />`; pauses++; }
      if (jeu === 'gemini') { l += r === 0 || (i === 0 && r === 1) ? ' <long pause>' : ' <short pause>'; pauses++; }
    }
    sortie.push(l);
  });
  return sortie.join('\n\n');
}
const consignesVO = st => `You are a scriptwriter for video voice-overs. Rewrite the user's text into a spoken voice-over script, in the SAME language as the text.
The style is ${st.ia}.
Rules:
- Start with a strong hook in the first sentence: an intriguing statement, a question or a stake. Never start with a greeting or with "today we will".
- Short, natural spoken sentences. Isolated questions. One idea per paragraph. Separate paragraphs with a blank line.
- Build up progressively. Keep the strongest sentences for the turning points. End with a memorable closing line.
- Keep every claim, quote, name, number and reference of the author, with exactly the same meaning. Quotes stay word for word.
- Never invent facts, quotes, sources or numbers. Add no information that is not in the text.
- Keep about the same length as the text, never more than one third longer.
- Write only the script: no title, no markdown, no stage directions, no brackets, no notes, no comments before or after.`;
const propreVO = t => { let s = t.replace(/^\s*#+\s*/gm, '').replace(/\*\*|__/g, '').replace(/\[[^\]\n]{1,80}\]\s*/g, '').trim(); if (s.length > 2 && s[0] === '"' && s.at(-1) === '"') s = s.slice(1, -1); return s; };
/// Réécrire avec Google Gemini (la clé de la personne ; formule gratuite possible). Modèle stable, le moins cher.
async function reecrireVO(texte, st) {
  const j = await payeJ(SERVICES.google, '/v1beta/interactions', { corps: { model: 'gemini-3.5-flash-lite', system_instruction: consignesVO(st), input: texte }, entetes: { 'Api-Revision': '2026-05-20' } });
  const t = propreVO((j.steps || []).filter(x => x.type === 'model_output').flatMap(x => x.content || []).filter(x => x.type === 'text').map(x => x.text || '').join(''));
  if (!t) throw new Refus(T("Google n'a pas renvoyé de texte. Réessayez."));
  return t;
}
const voixVO = () => [etat.source, reg(etat.source).modele, reg(etat.source).voix].join('|');
async function preparerScriptVO() {
  const v = vo(), st = styleVO(), jeu = jeuVO(), pour = voixVO(); vivant.refus = '';
  if (!v.reecrire) { v.script = preparerVO(v.texte, st, jeu); v.pour = pour; sauver(); return peindre(); }
  vivant.prepare = true; peindre();
  try { const n = await reecrireVO(v.texte, st); v.script = preparerVO(n, st, jeu); v.pour = pour; sauver(); } catch (e) { vivant.refus = e.message; }
  vivant.prepare = false; peindre();
}
/// Le script devient un audio (plusieurs morceaux si besoin, recollés). Mêmes protections que le Studio.
async function creerVO() {
  const v = vo(), st = styleVO(), d = new Date(), p = { id: crypto.randomUUID(), nom: `${T('Voix off')} ${d.toLocaleDateString(lng())} ${d.toLocaleTimeString(lng(), { hour: '2-digit', minute: '2-digit' })} – ${dit(st.nom)}`, texte: v.script.trim() };
  v.pistes.unshift(p); sauver();
  vivant.jeu = optionVO(st);
  try { await enregistrer([p]); } finally { vivant.jeu = null; }
  if (!p.ext) { v.pistes = v.pistes.filter(x => x !== p); sauver(); peindre(); }
}
function conseilVO(jeu) {
  return { balises: T('Cette voix comprend les consignes de jeu entre [ ] : elles ne sont pas lues.'),
    pauses: T('Pour un jeu plus vivant, choisissez le modèle Eleven v3 ou v4 dans Voix. Ici, seules les pauses sont ajoutées.'),
    gemini: T('Gemini reçoit le style et les pauses : la voix suit le ton demandé.'),
    microsoft: T('Microsoft reçoit le style, si cette voix le connaît. Sinon, elle lit d\'un ton neutre.'),
    simple: T('Ce service ne reçoit pas de consignes de jeu : seuls le texte et les paragraphes comptent. Pour un jeu plus vivant, choisissez ElevenLabs v3 ou v4.') }[jeu];
}
function PageVoixOff() {
  const v = vo(), st = styleVO(), s = S(), jeu = jeuVO(), google = !!cle('google'), m = modele(), occupe = vivant.occupe || vivant.prepare;
  const peutReecrire = google, script = v.script.trim();
  return [h('h1', {}, T('Voix off pour vidéos')), h('p', { className: 'sous' }, T('Votre texte, lu comme dans une vidéo : récit, cinéma, documentaire…')),
    h('div', { className: 'apercu-apart', role: 'note' }, h('b', {}, '🎬'), h('div', {}, h('strong', {}, T('Espace à part : la voix de vos vidéos')), h('p', {}, T("Ce n'est pas pour les sermons. Vous écrivez le texte d'une vidéo, et une voix le lit dans un style. Vos sermons ne sont pas touchés : ces audios sont rangés à part.")))),
    StylesVO(v, st),
    P(T('Le texte'), Seg([[true, T('Réécrire pour la vidéo')], [false, T('Garder mon texte')]], v.reecrire, x => { v.reecrire = x; sauver(); peindre(); }),
      h('p', { className: 'n', style: v.reecrire && !peutReecrire ? 'color:var(--ambre)' : null }, v.reecrire ? (peutReecrire ? T('Réécrit par Google Gemini, avec votre clé. Relisez : l\'IA peut se tromper.') : T('Pour réécrire, connectez Google Gemini dans Voix (gratuit chaque mois).')) : T('Vos mots restent tels quels. Seuls le ton et les pauses sont ajoutés.')),
      h('textarea', { id: 'vo-texte', placeholder: T('Votre texte'), value: v.texte, oninput: e => { v.texte = e.target.value; const b = document.getElementById('vo-preparer'), c = document.getElementById('vo-compte'); if (b) b.disabled = occupe || !v.texte.trim() || (v.reecrire && !peutReecrire); if (c) c.textContent = T('%@ caractères', nb([...v.texte].length)); }, onchange: e => { v.texte = e.target.value; sauver(); peindre(); } }),
      h('div', { className: 'l', style: 'margin-top:10px' }, h('small', { className: 'e', id: 'vo-compte' }, T('%@ caractères', nb([...v.texte].length))),
        Object.assign(Bt(vivant.prepare ? T('Préparation…') : '✨ ' + T('Préparer le script'), preparerScriptVO, 'o', occupe || !v.texte.trim() || (v.reecrire && !peutReecrire)), { id: 'vo-preparer' }))),
    P(T('Voix'), h('div', { className: 'l' }, h('span', { className: 'e' }, h('strong', {}, reg(s.id).nomVoix || T('Aucune voix')), h('br'), h('small', {}, [s.nom, m && T(m.nom)].filter(Boolean).join(' · '))), Bt(T('Changer'), () => aller('voix'), '', occupe)),
      h('p', { className: 'n', style: jeu === 'balises' ? null : 'color:var(--ambre)' }, conseilVO(jeu))),
    v.script && P(T('Script à lire'),
      h('textarea', { id: 'vo-script', value: v.script, oninput: e => { v.script = e.target.value; const b = document.getElementById('vo-creer'); if (b) b.disabled = occupe || !v.script.trim(); }, onchange: e => { v.script = e.target.value; sauver(); peindre(); } }),
      v.pour !== voixVO() && h('p', { className: 'err' }, T('La voix a changé depuis la préparation : préparez à nouveau le script.')),
      h('div', { className: 'l', style: 'margin-top:10px' }, h('small', { className: 'e' }, m && !gratuit() ? '≤ ' + nb(s.pire(script, m)) + ' ' + T(s.unite) : ''),
        Bt(T('Copier'), () => navigator.clipboard?.writeText(v.script)), Object.assign(Bt('● ' + T("Créer l'audio"), creerVO, 'o', occupe || !script), { id: 'vo-creer' }))),
    v.pistes.length > 0 && P(T('Vos voix off'), v.pistes.map(p => h('div', { className: 'piste' }, h('div', { className: 'l' }, h('strong', { className: 'e' }, p.nom),
      p.ext && Bt(T('Télécharger'), () => prendre([p])),
      h('button', { type: 'button', className: 'rond', title: T('Supprimer'), 'aria-label': T('Supprimer') + ' ' + p.nom, disabled: vivant.occupe, onclick: async () => { if (p.ext && !await demander(T('Supprimer') + ' ?', p.nom, T('Supprimer'))) return; await audios.ote(p.id); oublierAudio(p); v.pistes = v.pistes.filter(x => x !== p); sauver(); peindre(); } }, '×')),
      p.ext && LecteurPiste(p)))),
    conseilSafari()];
}
/// Choisir un style : le style choisi et sa description, mes styles, puis le catalogue par familles.
function StylesVO(v, st) {
  const choisir = id => { v.style = id; sauver(); peindre(); };
  const carte = x => h('button', { type: 'button', className: 'style', title: dit(x.resume), 'aria-pressed': String(x.id === st.id), onclick: () => choisir(x.id) },
    h('span', { className: 'ic', 'aria-hidden': 'true' }, x.emoji), h('span', {}, dit(x.nom)));
  const mien = v.mesStyles.find(x => x.id === st.id), ed = vivant.styleVO;
  return P(T('Style'),
    h('div', { className: 'choisi' }, h('span', { className: 'ic', 'aria-hidden': 'true' }, st.emoji), h('span', { className: 'e' }, h('strong', {}, dit(st.nom)), h('br'), h('small', {}, dit(st.resume)),
      mien && [h('br'), h('small', {}, T('Proche de : %@', dit((tousVO().find(x => x.id === mien.base) || tousVO()[0]).nom)))]),
      mien && Bt(T('Modifier'), () => { vivant.styleVO = { ...mien }; peindre(); })),
    h('div', { className: 'l', style: 'margin-top:14px' }, h('h3', { className: 'e famille' }, T('Mes styles')),
      Bt('+ ' + T('Créer un style'), () => { vivant.styleVO = { id: 'perso-' + crypto.randomUUID(), nom: '', description: '', base: mien ? mien.base : st.id, rythme: 1, nouveau: true }; peindre(); })),
    ed ? EditionStyleVO(v, ed) : v.mesStyles.length ? h('div', { className: 'styles' }, v.mesStyles.map(m => carte(persoVO(m))))
      : h('p', { className: 'n' }, T('Créez votre propre style : décrivez avec vos mots comment la voix doit lire.')),
    STYLES_VO.familles.map(f => [h('h3', { className: 'famille' }, dit(f.nom)), h('div', { className: 'styles' }, tousVO().filter(x => x.famille === f.id).map(carte))]));
}
function EditionStyleVO(v, ed) {
  if (!tousVO().some(x => x.id === ed.base)) ed.base = 'recit';   // style retiré du catalogue
  const fermer = () => { vivant.styleVO = null; peindre(); };
  const garder = () => { const nom = ed.nom.trim(); if (!nom) return; const m = { id: ed.id, nom, description: ed.description.trim(), base: ed.base, rythme: ed.rythme };
    const i = v.mesStyles.findIndex(x => x.id === m.id); if (i >= 0) v.mesStyles[i] = m; else v.mesStyles.push(m); v.style = m.id; vivant.styleVO = null; sauver(); peindre(); };
  const ok = () => { const b = document.getElementById('vo-garder'); if (b) b.disabled = !ed.nom.trim(); };
  return h('div', { className: 'edition' }, h('h3', {}, ed.nouveau ? T('Créer un style') : T('Modifier mon style')),
    h('label', {}, T('Nom'), h('input', { value: ed.nom, placeholder: T('Par exemple : Mes histoires du soir'), oninput: e => { ed.nom = e.target.value; ok(); } })),
    h('label', {}, T('Comment la voix doit-elle lire ?'), h('textarea', { value: ed.description, style: 'min-height:80px', oninput: e => { ed.description = e.target.value; } })),
    h('p', { className: 'n' }, T('Avec vos mots. Par exemple : voix grave et calme, qui ralentit sur les secrets et sourit à la fin.')),
    h('label', {}, T('Proche de'), h('select', { onchange: e => { ed.base = e.target.value; } }, STYLES_VO.familles.map(f => h('optgroup', { label: dit(f.nom) },
      tousVO().filter(x => x.famille === f.id).map(x => h('option', { value: x.id, selected: x.id === ed.base }, dit(x.nom))))))),
    h('p', { className: 'n' }, T('Les voix ElevenLabs et Microsoft suivent ce style proche. Gemini et la réécriture suivent aussi votre description.')),
    h('div', { style: 'margin:10px 0' }, h('small', { style: 'display:block;margin-bottom:6px;color:var(--gris)' }, T('Rythme')),
      Seg([[0, T('Lent')], [1, T('Normal')], [2, T('Vif')]], ed.rythme, x => { ed.rythme = x; peindre(); })),
    h('div', { className: 'l' }, !ed.nouveau && Bt(T('Supprimer'), async () => { if (!await demander(T('Supprimer ce style ?'), ed.nom, T('Supprimer'))) return;
        v.mesStyles = v.mesStyles.filter(x => x.id !== ed.id); if (v.style === ed.id) v.style = 'recit'; vivant.styleVO = null; sauver(); peindre(); }),
      h('span', { className: 'e' }), Bt(T('Annuler'), fermer), Object.assign(Bt(T('Enregistrer ce style'), garder, 'o', !ed.nom.trim()), { id: 'vo-garder' })));
}
