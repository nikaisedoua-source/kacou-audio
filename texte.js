'use strict';
// Préparer le texte : les mêmes règles que sur le Mac, sans rien ajouter ni retirer.
const nettoyer = t => t.replace(/\r\n?/g, '\n').replace(/[\u200B\uFEFF\u00AD\uFFFC]/g, '').replace(/\u2028/g, '\n').replace(/\u00A0/g, ' ');
const REGLES = [
  ['espaces', 'Enlever les espaces en trop'], ['recoller', 'Recoller les phrases coupées en deux lignes'], ['point', 'Finir chaque paragraphe par un point'],
  ['guillemets', 'Simplifier les guillemets et les points répétés'], ['majuscules', 'Écrire les MOTS EN MAJUSCULES normalement'], ['parentheses', 'Lire les parenthèses comme une petite pause']];
function regle(id, t, l) {
  switch (id) {
    case 'espaces': return t.replace(/(?<=[\p{Ll}\p{Nd}][:;!?])(?=\p{Lu})/gu, ' ').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');
    case 'recoller': return t.replace(/(?<=[\p{L}\p{Nd},;])[ \t]*\n+[ \t]*(?=\p{Ll})/gu, ' ');
    case 'point': { const f = /[\u3040-\u9FFF]/.test(t) ? '。' : /[\u0900-\u0DFF]/.test(t) ? '।' : /[\u1200-\u137F]/.test(t) ? '።' : '.'; return t.replace(/(?<=[\p{L}\p{M}\p{Nd}])[ \t]*$/gmu, f); }
    case 'guillemets': return t.replace(/[«‹][ \u202F]?|[ \u202F]?[»›]|[“”„‟]/g, '"').replace(/\.{3,}/g, '…').replace(/!{2,}/g, '!').replace(/\?{2,}/g, '?');
    case 'majuscules': return t.replace(/(?<![\p{L}\p{M}])\p{Lu}{4,}(?![\p{L}\p{M}])/gu, m => m[0] + m.slice(1).toLocaleLowerCase(l));
    case 'parentheses': return t.replace(/[ \t]*\(([^()\n]{1,200})\)/g, ', $1,').replace(/,+(?=[ \t]*([.,;:!?…]|$|\n))/g, '');
  } return t;
}
const echap = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Règle pour tous : « Kc », « Kc. », « KC.180 » se lisent « Kacou » (« Kc.94 » → « Kacou 94 »).
const kacou = t => t.replace(/(?<![\p{L}\p{M}\p{Nd}])[Kk][Cc][.:]?[ \t]*(?=\p{Nd})/gu, 'Kacou ').replace(/(?<![\p{L}\p{M}\p{Nd}])[Kk][Cc](?![\p{L}\p{M}\p{Nd}])/gu, 'Kacou');
// Une indication locale de ton, réservée à la copie envoyée à ElevenLabs.
function textePourVoix(t) {
  const modele = etat.reg.elevenlabs?.modele || '';
  if (etat.tonAmen === false || code(etat.langue) !== 'zh' || etat.source !== 'elevenlabs' || !/v[34]/.test(modele)) return t;
  return t.replace(/\[\s*编者注\s*[:：]\s*会众说\s*[:：]\s*[«“"]\s*阿门\s*[!！]\s*[»”"]\s*\]\s*[.。]?/gu, '[excited] 会众说：“阿门！” [calm] ');
}
function preparer(t, mots = etat.mots) {
  let r = nettoyer(t); const on = id => etat.regles.includes(id);
  for (const i of ['espaces', 'recoller']) if (on(i)) r = regle(i, r, etat.langue);
  r = kacou(r);
  // Un mot pas encore réglé (« se lit » vide) reste comme écrit. Le bord ne se vérifie qu'à côté d'une lettre : « Kc. » se trouve aussi dans « Kc.94 ».
  const lettre = c => /[\p{L}\p{M}\p{Nd}]/u.test(c || ''), bord = de => [lettre([...de][0]) ? '(?<![\\p{L}\\p{M}\\p{Nd}])' : '', lettre([...de].at(-1)) ? '(?![\\p{L}\\p{M}\\p{Nd}])' : ''];
  for (const { de, par, entier } of mots) if (de && par) { const [a, b] = entier === false ? ['', ''] : bord(de); r = r.replace(new RegExp(a + echap(de) + b, 'gu'), () => par); }
  if (mots.length && on('espaces')) r = regle('espaces', r, etat.langue);
  for (const i of ['guillemets', 'majuscules', 'parentheses']) if (on(i)) r = regle(i, r, etat.langue);
  r = r.trim(); return on('point') ? regle('point', r, etat.langue) : r;
}
/// Coupe un texte en pistes, par versets si le texte en a, sans jamais couper un verset.
function lireDocument(texte) {
  const lignes = (etat.regles.includes('recoller') ? regle('recoller', nettoyer(texte)) : nettoyer(texte)).split('\n').map(x => x.trim()).filter(Boolean), ver = [], avant = [], manque = [];
  for (const l of lignes) {
    const m = /^(\p{Nd}{1,3})[.):]?\s+(\S.*)$/u.exec(l), n = m ? +m[1] : 0, d = ver.at(-1)?.n || 0;
    if (n > d && n <= d + 5) { for (let i = d + 1; i < n; i++) manque.push(i); ver.push({ n, t: m[2] }); }
    else if (ver.length) ver.at(-1).t += '\n\n' + l; else avant.push(l);
  }
  const vrai = ver.length > 1, origine = { vrai, unites: vrai ? ver : lignes.map(t => ({ t })) };
  // Une parenthèse oubliée n'est fermée que si la personne a dit oui.
  const unites = origine.unites.map(u => ({ ...u, t: etat.reponses[u.t] === true ? fermerParenthese(u.t)?.texte ?? u.t : u.t }));
  return { vrai, unites, origine, avant, manque: vrai ? manque : [] };
}
function pistes(texte, titre) {
  const doc = lireDocument(texte), { vrai, avant } = doc, r = []; let cur = '', nums = [];
  const fermer = () => { if (cur) r.push({ id: crypto.randomUUID(), nom: vrai ? `${titre}v${nums.join('-')}` : `${titre} ${r.length + 1}`, texte: cur }); cur = ''; nums = []; };
  const liste = vrai ? doc.unites.map((v, i) => ({ n: v.n, t: i || !avant.length || !etat.entete ? v.t : avant.join('\n\n') + '\n\n' + v.t })) : doc.unites;
  for (const { n, t } of liste) { const p = preparer(t); if (cur && [...cur].length + [...p].length + 2 > etat.taille || nums.length >= 40) fermer(); cur += (cur ? '\n\n' : '') + p; if (n) nums.push(n); }
  fermer(); return { pistes: r, doc };
}
// Versets à mettre à jour : chapitre, verset, texte. Aucun mot n'est perdu : seules les références quittent le texte.
const suiteVersets = s => { if (!/^\s*\d{1,3}(\s*[-–,]\s*\d{1,3})*\s*$/.test(s)) return ''; const n = s.match(/\d+/g).map(Number); if (n[0] < 1 || n.some((x, i) => i && x <= n[i - 1])) return '';
  return (!s.includes(',') && n.length === 2 && n[1] - n[0] < 40 ? Array.from({ length: n[1] - n[0] + 1 }, (_, i) => n[0] + i) : n).join('-'); };
const cassette = c => { const t = c.trim().replace(/\s+/g, ' '), m = /^(?:(?:kacou|kakou|kc)[ .]*)?(\d{1,4})$/i.exec(t); return m ? 'Kacou ' + +m[1] : t; };
const nomFiche = f => { const c = cassette(f.chapitre), v = suiteVersets(f.verset); return c && v ? `${c}v${v}` : ''; };
const fiche = (chapitre = '', verset = '', texte = '') => ({ id: crypto.randomUUID(), chapitre, verset, texte });
function lireVersets(t) {
  const r = []; let ch = '';
  for (const l of nettoyer(t).split('\n').map(x => x.trim()).filter(Boolean)) {
    const d = r.at(-1); let m = /^(?:(?:kacou|kakou|kc)[ .]*(\d{1,4})\s*(?:[,:]|v(?:ers\p{L}*)?\.?)|(\d{1,4})v)\s*(\d{1,3}(?:\s*[-–]\s*\d{1,3})*)(?!\d)\s*[.):,]?(?:\s+|$)(.*)$/iu.exec(l);
    if (m && suiteVersets(m[3])) { ch = 'Kacou ' + +(m[1] || m[2]); r.push(fiche(ch, m[3], m[4])); continue; }
    if (m = /^(?:kacou|kakou|kc)[ .]*(\d{1,4})\s*[.:]?$/i.exec(l)) { ch = 'Kacou ' + +m[1]; continue; }
    m = /^(\d{1,3}(?:\s*[-–]\s*\d{1,3})*)\s*[.):]?\s+([^\d\s].*)$/.exec(l);
    if (m && suiteVersets(m[1]) && (!d || d.chapitre !== ch || +(/\d+$/.exec(d.verset)?.[0]) === parseInt(m[1]) - 1)) { r.push(fiche(ch, m[1], m[2])); continue; }
    if (!d || d.chapitre !== ch) r.push(fiche(ch, '', l)); else d.texte += (d.texte ? '\n\n' : '') + l;
  }
  return r;
}
const lecture = f => preparer(etat.reference ? `${cassette(f.chapitre)}, ${f.verset.trim()}.\n\n${f.texte}` : f.texte);
/// Coupe un texte trop long pour le service, à la fin d'une phrase.
function couper(t, max, taille = x => [...x].length) {
  const r = []; let cur = '';
  const pousse = x => { if (cur && taille(cur + x) > max) { r.push(cur.trim()); cur = ''; } if (taille(x) <= max) { cur += x; return; }
    for (const m of x.split(/(?<=\s)/)) { if (taille(m) > max) { for (const c of m) { if (taille(cur + c) > max) { r.push(cur.trim()); cur = ''; } cur += c; } } else { if (cur && taille(cur + m) > max) { r.push(cur.trim()); cur = ''; } cur += m; } } };
  for (const s of t.split(/(?<=[.!?…。！？।])(?=\s|[\u3040-\u9FFF])|(?<=\n)/)) pousse(s);
  if (cur.trim()) r.push(cur.trim()); return r;
}
async function lireFichier(f) {
  if (f.size > 40e6) throw new Error(T('« %@ » est illisible.', f.name));
  if (!/\.docx$/i.test(f.name)) { const t = await f.text(); if (t.includes('\u0000')) throw new Error(T('« %@ » est illisible.', f.name)); return t; }
  try {
    const b = new Uint8Array(await f.arrayBuffer()), d = new DataView(b.buffer); let e = b.length - 22; while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--;
    let p = d.getUint32(e + 16, true);
    for (let n = d.getUint16(e + 10, true); n--;) {
      const nom = new TextDecoder().decode(b.subarray(p + 46, p + 46 + d.getUint16(p + 28, true)));
      if (nom === 'word/document.xml') {
        const o = d.getUint32(p + 42, true), q = o + 30 + d.getUint16(o + 26, true) + d.getUint16(o + 28, true), c = b.subarray(q, q + d.getUint32(p + 20, true));
        const x = d.getUint16(p + 10, true) ? await new Response(new Blob([c]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(c);
        const doc = new DOMParser().parseFromString(x, 'application/xml'), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
        return [...doc.getElementsByTagNameNS(W, 'p')].map(par => [...par.getElementsByTagNameNS(W, '*')].map(y => y.localName === 't' ? y.textContent : y.localName === 'tab' ? (y.parentNode.localName === 'tabs' ? '' : ' ') : y.localName === 'br' ? '\n' : '').join('')).join('\n');
      }
      p += 46 + d.getUint16(p + 28, true) + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
    }
  } catch {}
  throw new Error(T('« %@ » est illisible.', f.name));
}
// Fichiers audio
function type(u) { const s = String.fromCharCode(...u.subarray(0, 4)); return s === 'RIFF' ? 'wav' : s === 'fLaC' ? 'flac' : s.startsWith('ID3') || u[0] === 255 && (u[1] & 224) === 224 ? 'mp3' : ''; }
function wav(u) { const d = new DataView(u.buffer, u.byteOffset, u.length); for (let p = 12, f; p + 8 <= u.length;) { const n = String.fromCharCode(...u.subarray(p, p + 4)); let t = d.getUint32(p + 4, true); if (n === 'fmt ') f = u.slice(p + 8, p + 8 + t); if (n === 'data') return { f, son: u.subarray(p + 8, Math.min(u.length, p + 8 + t)) }; p += 8 + t + t % 2; } throw new Error(T("Impossible de recoller l'audio.")); }
function recoller(l) {
  if (l.length === 1) { if (type(l[0]) !== 'wav') return l[0]; }
  const t = type(l[0]); if (l.some(x => type(x) !== t)) throw new Error(T("Impossible de recoller l'audio."));
  const joint = a => { const r = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of a) { r.set(x, p); p += x.length; } return r; };
  if (t === 'mp3') return joint(l); if (t !== 'wav') throw new Error(T("Impossible de recoller l'audio."));
  const w = l.map(wav), son = joint(w.map(x => x.son)), h = new Uint8Array(28 + w[0].f.length), d = new DataView(h.buffer), e = (s, p) => [...s].forEach((c, i) => h[p + i] = c.charCodeAt(0)), k = w[0].f.length;
  e('RIFF', 0); d.setUint32(4, 20 + k + son.length, true); e('WAVEfmt ', 8); d.setUint32(16, k, true); h.set(w[0].f, 20); e('data', 20 + k); d.setUint32(24 + k, son.length, true); return joint([h, son]);
}
function zip(l) {
  const T32 = Array.from({ length: 256 }, (_, n) => { for (let k = 8; k--;) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; }), crc = u => { let c = ~0; for (const x of u) c = T32[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; };
  const parts = [], fin = []; let o = 0;
  for (const { nom, octets } of l) {
    const n = new TextEncoder().encode(nom), c = crc(octets), tete = (cd) => { const h = new Uint8Array((cd ? 46 : 30) + n.length), d = new DataView(h.buffer); let p = 0; const s = v => { d.setUint16(p, v, true); p += 2; }, w = v => { d.setUint32(p, v, true); p += 4; }; w(cd ? 0x02014b50 : 0x04034b50); if (cd) s(20); s(20); s(0x800); s(0); s(0); s(0x5C21); w(c); w(octets.length); w(octets.length); s(n.length); s(0); if (cd) { s(0); s(0); s(0); w(0); w(o); } h.set(n, p); return h; };
    const a = tete(false); fin.push(tete(true)); parts.push(a, octets); o += a.length + octets.length;
  }
  const t = fin.reduce((s, x) => s + x.length, 0), e = new Uint8Array(22), d = new DataView(e.buffer); d.setUint32(0, 0x06054b50, true); d.setUint16(8, l.length, true); d.setUint16(10, l.length, true); d.setUint32(12, t, true); d.setUint32(16, o, true);
  return new Blob([...parts, ...fin, e], { type: 'application/zip' });
}
