'use strict';
// Voix off : un texte pour une vidéo, lu dans un style vivant. Sans lien avec les sermons.
// Les indications de jeu suivent la documentation de chaque service :
// ElevenLabs v3/v4 : consignes entre crochets ; ElevenLabs v2/Flash : <break time="x.xs" /> ;
// Gemini : style dans speech_metadata, pauses <short pause>/<long pause> ; Microsoft : mstts:express-as.
// On s'inspire des grands styles sans imiter une personne réelle. L'IA ne doit rien inventer ; la personne relit.
const STYLES_VO = [
  { id: 'recit', nom: 'Récit captivant', resume: "Mystère et suspense : une voix grave qui accroche dès la première phrase.", icone: '🌙',
    balises: ['[low, grave voice]', '[measured pace, building tension]', '[hushed, curious]', '[slow, serious]'], lent: true,
    gemini: 'grave, intimate and mysterious storytelling, with suspense and measured pauses', microsoft: 'serious|1.3',
    ia: 'a captivating mystery storytelling video essay: intrigue, suspense, measured revelations, a grave and intimate narrator speaking directly to the viewer' },
  { id: 'cinema', nom: 'Bande-annonce cinéma', resume: 'Phrases courtes, voix profonde, tension qui monte : comme au cinéma.', icone: '🎬',
    balises: ['[deep, epic trailer voice]', '[intense, dramatic]', '[low voice, questioning]', '[powerful, slow]'], lent: true,
    gemini: 'deep, epic movie-trailer voice, intense and dramatic, slow and powerful', microsoft: 'serious|1.8',
    ia: 'an epic movie-trailer narration: very short punchy lines, high stakes, dramatic build-up, a solemn final line' },
  { id: 'documentaire', nom: 'Documentaire', resume: 'Clair, calme et curieux : on apprend en écoutant.', icone: '🌍',
    balises: ['[warm, informative narration]', '[calm, interested]', '[curious]', '[thoughtful]'],
    gemini: 'warm, clear documentary narration, calm, informative and curious', microsoft: 'documentary-narration|1.2',
    ia: 'a documentary narration: clear, calm, informative and curious, vivid concrete details, steady progression' },
  { id: 'motivation', nom: 'Motivation', resume: "Direct et énergique : l'élan monte jusqu'à l'appel final.", icone: '🔥',
    balises: ['[intense, determined]', '[building energy]', '[direct, questioning]', '[powerful, inspiring]'],
    gemini: 'intense, determined motivational speaker, with rising energy', microsoft: 'excited|1.3',
    ia: 'a motivational speech: speaks directly to the viewer, rising energy, strong verbs, repetition for impact, an inspiring call to action at the end' },
  { id: 'publicite', nom: 'Publicité', resume: "Vif et souriant : l'essentiel d'abord, puis l'appel à agir.", icone: '📣',
    balises: ['[excited, upbeat]', '[energetic, friendly]', '[curious, playful]', '[confident, upbeat]'],
    gemini: 'upbeat, energetic and friendly advertisement voice', microsoft: 'advertisement_upbeat|1.3',
    ia: 'a dynamic advertisement: upbeat and friendly, benefits first, short sentences, a clear call to action' },
  { id: 'confidence', nom: 'Confidence', resume: "Chaleureux et sincère : comme si l'on parlait à une seule personne.", icone: '🤍',
    balises: ['[warm, intimate narration]', '[soft, sincere]', '[gentle, questioning]', '[warmer, hopeful]'],
    gemini: 'warm, soft and sincere, like an intimate confidence', microsoft: 'gentle|1.2',
    ia: 'an intimate testimony: warm, sincere and personal, gentle rhythm, a hopeful ending' },
];
const vo = () => etat.vo ||= { texte: '', script: '', style: 'recit', reecrire: true, pour: '', pistes: [] };
const styleVO = () => STYLES_VO.find(s => s.id === vo().style) || STYLES_VO[0];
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
  const p = paragraphesVO(nuVO(texte)), [accroche, corps, question, fin] = st.balises, sortie = []; let derniere = '', pauses = 0;
  p.forEach((x, i) => {
    let l = x;
    if (jeu === 'balises') {
      const tag = i === 0 ? accroche : i === p.length - 1 && p.length >= 3 ? fin : x.endsWith('?') ? question : corps;
      if (tag !== derniere) { l = tag + ' ' + x; derniere = tag; }      // une consigne seulement quand le ton change
    }
    if (i < p.length - 1 && pauses < 10) {
      if (jeu === 'pauses') { l += ` <break time="${i === 0 ? (st.lent ? '1.2' : '0.9') : (st.lent ? '0.8' : '0.5')}s" />`; pauses++; }
      if (jeu === 'gemini') { l += i === 0 || st.lent ? ' <long pause>' : ' <short pause>'; pauses++; }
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
  const v = vo(), st = styleVO(), d = new Date(), p = { id: crypto.randomUUID(), nom: `${T('Voix off')} ${d.toLocaleDateString(lng())} ${d.toLocaleTimeString(lng(), { hour: '2-digit', minute: '2-digit' })} – ${T(st.nom)}`, texte: v.script.trim() };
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
  return [h('h1', {}, T('Voix off')), h('p', { className: 'sous' }, T('Votre texte, lu comme dans une vidéo : récit, cinéma, documentaire…')),
    P(T('Style'), h('div', { className: 'styles' }, STYLES_VO.map(x => h('button', { type: 'button', className: 'style', 'aria-pressed': String(x === st), onclick: () => { v.style = x.id; sauver(); peindre(); } },
      h('span', { className: 'ic', 'aria-hidden': 'true' }, x.icone), h('span', {}, h('strong', {}, T(x.nom)), h('br'), h('small', {}, T(x.resume))))))),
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
