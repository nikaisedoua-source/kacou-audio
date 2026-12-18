'use strict';
// Images et vidéos par IA : un espace à part, sans lien avec les sermons, les voix ni les cassettes.
// Rien n'est partagé avec le reste : ses clés (kacou.cle.media-…), son carnet de dépenses (kacou.medias.depenses),
// son plafond et sa base de fichiers (kacou-medias) sont à lui. Seule exception : il peut reprendre la clé Google
// ou MiniMax déjà connectée dans Voix, pour ne pas la demander deux fois.
// Chaque clé part seulement vers son propre service (adresse vérifiée avant l'envoi).
// Avant chaque création : le plafond du mois est vérifié, puis le prix est annoncé et la personne dit oui.
// Les services et leurs modèles sont dans catalogue.js (fabriqué par source/catalogue.py, le même que sur Mac) :
// prix et fonctions lus dans la documentation officielle de chaque service le 18 décembre 2026. La liste est triée
// du moins cher au plus cher. Les services qui refusent les sites web (Alibaba, Ideogram, FLUX, Runway) ne marchent
// que dans l'application Mac. Les sites sans API ouverte à tous ont un simple lien.


const FORMATS_M = { carre: '1:1', paysage: '16:9', portrait: '9:16' };
const CARNET_M = 'kacou.medias.depenses';
// Les services et leurs modèles viennent de catalogue.js (fabriqué par source/catalogue.py, le même pour le Mac).
const MEDIA = {}, MODELES_M = {};
for (const [id, s] of Object.entries(CATALOGUE_M.services)) MEDIA[id] = { ...s, id, mac: !s.web, modeles: { image: [], video: [] } };
for (const mo of CATALOGUE_M.modeles) { MODELES_M[mo.id] = mo; MEDIA[mo.service].modeles[mo.type].push(mo); }
const ENTETES_M = { google: k => ({ 'x-goog-api-key': k, 'Api-Revision': '2026-05-20' }), fal: k => ({ Authorization: 'Key ' + k }) };
const entetesM = s => (ENTETES_M[s.id] || (k => ({ Authorization: 'Bearer ' + k })))(cleM(s.id));

const mediaEtat = () => { const m = etat.medias ||= { format: 'paysage', duree: 5, plafond: null, creations: [] }; m.service ||= { image: 'recraft', video: 'xai' }; m.creations ||= [];
  m.idee ||= { image: m.invite || '', video: m.invite || '' }; m.ingr ||= { image: {}, video: {} }; m.formats ||= { image: m.format || 'paysage', video: m.format || 'paysage' };
  // Avant le 18/12/2026, on choisissait un service ; maintenant un modèle. On reprend le moins cher du service choisi.
  m.modele ||= {}; m.res ||= {}; m.son ??= false;
  for (const t of ['image', 'video']) if (!MODELES_M[m.modele[t]] || MODELES_M[m.modele[t]].type !== t) m.modele[t] = (MEDIA[m.service[t]]?.modeles[t][0] || CATALOGUE_M.modeles.find(x => x.type === t)).id;
  return m; };
const cleM = id => memoire['media-' + id] || lire('kacou.cle.media-' + id, '') || (MEDIA[id]?.cleVoix ? cle(MEDIA[id].cleVoix) : '');
const cleVoixM = id => !memoire['media-' + id] && !lire('kacou.cle.media-' + id, '') && !!MEDIA[id]?.cleVoix && !!cle(MEDIA[id].cleVoix);
const carnetM = () => { let j; try { j = JSON.parse(localStorage.getItem(CARNET_M) ?? '[]'); } catch {} return Array.isArray(j) ? j : null; };
const moisM = (s) => (carnetM() || []).filter(e => e.d >= debut('mois') && (!s || e.s === s)).reduce((t, e) => t + e.n, 0);
const noterM = (s, n) => { const j = carnetM() || []; j.push({ s, n, d: Date.now() }); localStorage.setItem(CARNET_M, JSON.stringify(j.slice(-2000))); };
const usd = n => (+n).toLocaleString(lng(), { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: Math.abs(n) >= 1 ? 2 : 4 });
const attendre = ms => new Promise(f => setTimeout(f, ms));

// ——— Le modèle choisi et ses réglages ———
const modeleM = (m, type) => MODELES_M[m.modele[type]];
const svcM = mo => MEDIA[mo.service];
const resM = (m, mo) => mo.res.find(r => r[0] === m.res[mo.id]) || mo.res[0];
const sonM = (m, mo) => mo.son === 'inclus' || (!!mo.son && !!m.son);
const dureeM = (m, mo) => mo.durees.includes(m.duree) ? m.duree : mo.durees.reduce((a, b) => Math.abs(b - m.duree) < Math.abs(a - m.duree) ? b : a);
const prixSecM = (m, mo, r = resM(m, mo)) => sonM(m, mo) && r[2] != null ? r[2] : r[1];
const coutM = (m, type, mo = modeleM(m, type)) => type === 'image' ? mo.prix : prixSecM(m, mo) * dureeM(m, mo);
const estimeM = (m, mo) => !!mo.estime || mo.type === 'video' && (mo.estimeRes || []).includes(resM(m, mo)[0]);
const nomResM = r => r === 'auto' ? T('Auto') : r.toUpperCase().replace(/(\d)P$/, '$1p');
const formatsM = mo => mo.formats || [];
// Ce que le modèle sait faire, pour les badges et les filtres.
const capM = mo => { const i = mo.img || {};
  return { texte: !i.oblig, image: !!(i.debut || i.refs), fin: !!i.fin, refs: i.refs ? i.refs[1] : 0, son: mo.type === 'video' && !!mo.son,
    max: mo.type === 'video' ? Math.max(...mo.durees) : 0, res: mo.type === 'video' ? mo.res[mo.res.length - 1][0] : '', offert: !!svcM(mo).offert }; };

// ——— Les images de référence : elles restent sur l'appareil et partent seulement avec la création ———
const refsM = type => (vivant.refsM ||= {})[type] ||= { debut: null, fin: null, refs: [] };
/// Ce qui partira vraiment, selon ce que le modèle accepte.
function envoiImagesM(type, mo) {
  const R = refsM(type), i = mo.img || {};
  if (type === 'image') { const n = i.refs ? i.refs[1] : i.debut ? 1 : 0; return { debut: null, fin: null, refs: R.refs.slice(0, n) }; }
  const refs = i.refs ? R.refs.slice(0, i.refs[1]) : [], debutOk = i.debut && !(i.exclusif && refs.length);
  return { debut: debutOk ? R.debut : null, fin: debutOk && i.fin && R.debut ? R.fin : null, refs };
}
const nbImagesM = type => { const R = refsM(type); return !!R.debut + !!R.fin + R.refs.length; };
const nbEnvoyeesM = (type, mo) => { const e = envoiImagesM(type, mo); return !!e.debut + !!e.fin + e.refs.length; };
/// Une image réduite (1536 px au plus), en JPEG, prête à partir.
async function imageRefM(source) {
  const b = await createImageBitmap(source), k = Math.min(1, 1536 / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k)); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close?.();
  return c.toDataURL('image/jpeg', 0.9);
}
const b64M = u => u.slice(u.indexOf(',') + 1), mimeDeM = u => u.slice(5, u.indexOf(';'));
const empreinteM = l => l.filter(Boolean).map(u => u.length + ':' + u.slice(-24)).join(',');

// Les fichiers créés restent sur l'appareil, dans une base à eux.
let baseM = null;
const bdM = async (mode, fn) => { baseM ||= new Promise((f, e) => { const q = indexedDB.open('kacou-medias', 1); q.onupgradeneeded = () => q.result.createObjectStore('fichiers'); q.onsuccess = () => f(q.result); q.onerror = () => e(q.error); });
  const b = await baseM; return new Promise((f, e) => { const t = b.transaction('fichiers', mode), q = fn(t.objectStore('fichiers')); t.oncomplete = () => f(q?.result); t.onerror = t.onabort = () => e(t.error); }); };
const fichiersM = { mettre: (id, v) => bdM('readwrite', o => o.put(v, id)), ote: id => bdM('readwrite', o => o.delete(id)), lire: id => bdM('readonly', o => o.get(id)) };
const liensM = {};

function octetsM(s, nom) { if (typeof s !== 'string' || !s) throw new Refus(T("%@ n'a rien renvoyé. Réessayez.", nom), true); const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

/// Un envoi vers un service. L'adresse est vérifiée : la clé ne part jamais ailleurs.
async function envoiM(s, url, { corps, entetes = {}, paye = false } = {}) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !s.hotes.includes(u.host)) throw new Refus(T('Adresse invalide.'));
  const o = { method: corps !== undefined ? 'POST' : 'GET', headers: { ...entetesM(s), ...entetes }, redirect: 'error', referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store' };
  if (corps !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(corps); }
  for (let n = 0; ; n++) {
    let r;
    // Une connexion coupée en plein envoi : impossible de savoir si c'est facturé. On ne renvoie jamais.
    try { r = await fetch(u, o); } catch { throw new Refus(T('Problème de connexion.'), paye && navigator.onLine); }
    if (r.ok) { try { return await r.json(); } catch { throw new Refus(T('Réponse illisible du service.'), paye); } }
    const t = await r.text().catch(() => ''); let m = t.slice(0, 200);
    try { const j = JSON.parse(t); m = j.error?.message || j.detail?.message || (Array.isArray(j.detail) ? j.detail.map(x => x.msg).join(' · ') : '') || j.message || j.error || (typeof j.detail === 'string' ? j.detail : '') || j.base_resp?.status_msg || m; } catch {}
    if (r.status === 429 && !paye && n < 3) { await attendre(2000 * 2 ** n); continue; }
    if (r.status === 401 || r.status === 403 || r.status === 400 && /api.?key/i.test(m)) throw new Refus(T("%@ a refusé la clé. Vérifiez qu'elle est complète et autorisée.\n%@", s.nom, String(m).slice(0, 200)));
    if (r.status === 402) throw new Refus(T('Votre crédit %@ est épuisé.', s.nom));
    if (r.status === 429) throw new Refus(T('%@ demande de patienter : trop de demandes, ou limite atteinte.', s.nom));
    throw new Refus(T('%@ a refusé (%@) : %@', s.nom, r.status, String(m).slice(0, 250)), paye && r.status >= 500);
  }
}
/// MiniMax répond parfois « 200 » avec une erreur à l'intérieur.
const minimaxOk = (s, j) => { if (j?.base_resp?.status_code) throw new Refus(T('%@ a refusé (%@) : %@', s.nom, j.base_resp.status_code, j.base_resp.status_msg || '')); return j; };
/// Le fichier d'une adresse temporaire. Si le navigateur ne peut pas le lire, on garde le lien.
async function recupererM(url, mime) {
  if (!https(url)) throw new Refus(T('Réponse illisible du service.'), true);
  try { const r = await fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit' }); if (r.ok) { const b = await r.blob(); if (b.size) return { octets: new Uint8Array(await b.arrayBuffer()), mime: b.type && b.type !== 'application/octet-stream' ? b.type : mime }; } } catch {}
  return { url, mime };
}
/// Une création prend du temps : on demande des nouvelles toutes les 5 secondes, 15 minutes au plus.
async function suivreM(s, lireEtat) {
  const debutM = Date.now();
  while (Date.now() - debutM < 15 * 60e3) {
    await attendre(5000);
    vivant.minutesM = Math.floor((Date.now() - debutM) / 60e3);
    const r = await lireEtat(); if (r) return r;
  }
  throw new Refus(T('%@ met trop de temps. La création sera peut-être prête plus tard sur son site.', s.nom), true);
}
const illisibleM = () => new Refus(T('Réponse illisible du service.'), true);

// Les appels, un par service. o = { format, duree, res, son, debut, fin, refs } ; ils rendent { octets, mime } ou { url, mime }.
const APPELS_M = {
  async recraft(s, mo, p, o) {
    const j = await envoiM(s, 'https://external.api.recraft.ai/v1/images/generations', { corps: { prompt: p, model: mo.m, size: FORMATS_M[o.format], response_format: 'b64_json', image_format: 'png' }, paye: true });
    return { octets: octetsM(j.data?.[0]?.b64_json, s.nom), mime: 'image/png' };
  },
  async openai(s, mo, p) {
    const j = await envoiM(s, 'https://api.openai.com/v1/images/generations', { corps: { model: mo.m, prompt: p, size: '1024x1024', quality: 'low', n: 1, output_format: 'png' }, paye: true });
    return { octets: octetsM(j.data?.[0]?.b64_json, s.nom), mime: 'image/png' };
  },
  async xai(s, mo, p, o) {
    if (mo.type === 'image') {
      const j = await envoiM(s, 'https://api.x.ai/v1/images/generations', { corps: { model: mo.m, prompt: p, aspect_ratio: FORMATS_M[o.format], response_format: 'b64_json' }, paye: true });
      const d = j.data?.[0] || {}; return d.b64_json ? { octets: octetsM(d.b64_json, s.nom), mime: d.mime_type || 'image/jpeg' } : recupererM(d.url, 'image/jpeg');
    }
    const c = { model: mo.m, prompt: p, duration: o.duree, aspect_ratio: FORMATS_M[o.format], resolution: o.res };
    // Les images de référence se citent dans l'idée : <IMAGE_0>, <IMAGE_1>…
    if (o.refs.length) { c.reference_images = o.refs.map(url => ({ url })); c.prompt = p + ' ' + T('Références :') + ' ' + o.refs.map((_, i) => `<IMAGE_${i}>`).join(' '); }
    else if (o.debut) c.image = { url: o.debut };
    const j = await envoiM(s, 'https://api.x.ai/v1/videos/generations', { corps: c, paye: true });
    if (!/^[\w-]+$/.test(j.request_id || '')) throw illisibleM();
    const url = await suivreM(s, async () => {
      const e = await envoiM(s, 'https://api.x.ai/v1/videos/' + j.request_id);
      if (e.status === 'failed') throw new Refus(T('%@ a refusé (%@) : %@', s.nom, e.error?.code || '—', e.error?.message || ''));
      return e.status === 'done' ? e.video?.url || null : null;
    });
    return recupererM(url, 'video/mp4');
  },
  async minimax(s, mo, p, o) {
    if (mo.type === 'image') {
      const j = minimaxOk(s, await envoiM(s, 'https://api.minimax.io/v1/images/generations', { corps: { model: mo.m, prompt: p, aspect_ratio: FORMATS_M[o.format], area: '1K', n: 1, response_format: 'b64_json' }, paye: true }));
      const d = j.data?.[0] || {}; return d.b64_json ? { octets: octetsM(d.b64_json, s.nom), mime: 'image/jpeg' } : recupererM(d.url, 'image/jpeg');
    }
    const img = (url, role) => ({ type: 'image_url', image_url: { url }, role });
    const content = [{ type: 'text', text: p }, o.debut && img(o.debut, 'first_frame'), o.fin && img(o.fin, 'last_frame'), ...o.refs.map(u => img(u, 'reference_image'))].filter(Boolean);
    // Avec une image de départ, MiniMax garde la forme de l'image (« adaptive »).
    const j = minimaxOk(s, await envoiM(s, 'https://api.minimax.io/v2/video_generation', { corps: { model: mo.m, content, resolution: o.res, duration: o.duree, ratio: o.debut ? 'adaptive' : FORMATS_M[o.format] }, paye: true }));
    const id = String(j.task_id || j.task?.id || ''); if (!/^\w+$/.test(id)) throw illisibleM();
    const url = await suivreM(s, async () => {
      const t = minimaxOk(s, await envoiM(s, 'https://api.minimax.io/v2/query/video_generation/' + id)).task || {};
      if (t.status === 'failed' || t.status === 'cancelled') throw new Refus(T('%@ a refusé (%@) : %@', s.nom, t.error?.code || t.status, t.error?.message || ''));
      return t.status === 'succeeded' ? t.content?.url || null : null;
    });
    return recupererM(url, 'video/mp4');
  },
  async google(s, mo, p, o) {
    const bloc = (j, type) => { const b = (j.steps || []).filter(x => x.type === 'model_output').flatMap(x => x.content || []).find(x => x.type === type); if (!b) throw new Refus(T("%@ n'a rien renvoyé. Réessayez.", s.nom), true); return b; };
    const URL_I = 'https://generativelanguage.googleapis.com/v1beta/interactions';
    if (mo.type === 'image') {
      const j = await envoiM(s, URL_I, { corps: { model: mo.m, input: [{ type: 'text', text: p }], response_format: { type: 'image', aspect_ratio: FORMATS_M[o.format] } }, paye: true });
      const b = bloc(j, 'image'); return { octets: octetsM(b.data, s.nom), mime: b.mime_type || 'image/png' };
    }
    vivant.minutesM = 0;
    // Image de départ, puis image de fin, puis l'idée (documentation « Gemini Omni »).
    const imgs = [o.debut, o.fin].filter(Boolean).map(u => ({ type: 'image', data: b64M(u), mime_type: mimeDeM(u) }));
    const j = await envoiM(s, URL_I, { corps: { model: mo.m, input: imgs.length ? [...imgs, { type: 'text', text: p }] : p, response_format: { type: 'video', aspect_ratio: FORMATS_M[o.format], resolution: o.res, duration: o.duree + 's' } }, paye: true });
    const b = bloc(j, 'video');
    if (b.data) return { octets: octetsM(b.data, s.nom), mime: b.mime_type || 'video/mp4' };
    const id = String(b.uri || '').match(/files\/([\w-]+)/)?.[1]; if (!id) throw illisibleM();
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/files/' + id + ':download?alt=media', { headers: entetesM(s), referrerPolicy: 'no-referrer', credentials: 'omit' }).catch(() => null);
    if (!r?.ok) throw new Refus(T('La vidéo est faite, mais elle n\'a pas pu être téléchargée. Réessayez plus tard.'), true);
    return { octets: new Uint8Array(await r.arrayBuffer()), mime: 'video/mp4' };
  },
  // fal.ai : une file d'attente. On envoie, on suit l'adresse « status_url », puis on lit « response_url ».
  async fal(s, mo, p, o) {
    const i = mo.img || {}, avecImage = !!(o.debut || o.refs.length), id = Array.isArray(mo.m) ? mo.m[avecImage ? 1 : 0] : mo.m, c = { prompt: p };
    if (!id) throw new Refus(T('Ce modèle a besoin d’une image de départ.'));
    if (mo.type === 'video') {
      c.duration = mo.duree === 'str' ? String(o.duree) : mo.duree === 's' ? o.duree + 's' : o.duree;
      if (!mo.sansRes) c.resolution = o.res;
      if (!o.debut && mo.formats) c.aspect_ratio = FORMATS_M[o.format];
      if (mo.son && mo.son !== 'inclus') c[mo.son] = !!o.son;
      if (o.debut) c[i.debut] = o.debut;
      if (o.fin && i.fin) c[i.fin] = o.fin;
    } else if (i.refs) c[i.refs[0]] = o.refs; else if (i.debut) c[i.debut] = o.refs[0];
    const j = await envoiM(s, 'https://queue.fal.run/' + id, { corps: c, paye: true });
    if (!j.status_url || !j.response_url) throw illisibleM();
    const r = await suivreM(s, async () => {
      const e = await envoiM(s, j.status_url);
      if (e.status !== 'COMPLETED') return null;
      if (e.error) throw new Refus(T('%@ a refusé (%@) : %@', s.nom, e.error_type || '—', String(e.error).slice(0, 250)));
      return envoiM(s, j.response_url);
    });
    return recupererM(mo.type === 'image' ? r.images?.[0]?.url : r.video?.url, mo.type === 'image' ? 'image/png' : 'video/mp4');
  }
};
/// Le solde, quand le service sait le dire (lecture gratuite, rien n'est créé).
async function soldeM(s) {
  vivant.soldeM ||= {};
  try {
    if (s.id !== 'fal') return;
    const j = await envoiM(s, 'https://api.fal.ai/v1/account/billing?expand=credits'), n = j.credits?.current_balance;
    vivant.soldeM[s.id] = { ok: typeof n === 'number', t: typeof n === 'number' ? usd(n) : T('Réponse illisible du service.'), d: Date.now() };
  } catch (e) { vivant.soldeM[s.id] = { ok: false, t: /clé/.test(e.message) ? T("Cette clé ne peut pas lire le solde. Sur fal.ai, donnez-lui l'autorisation « Billing » ou regardez le solde sur le site.") : e.message, d: Date.now() }; }
  peindre();
}
const servicesM = type => Object.values(MEDIA).filter(s => s.modeles[type].length);

// Les sites, du plus connu au moins connu. Ils n'ont pas d'API ouverte à tous : on y va avec son propre compte.
const SITES_M = {
  image: [['ChatGPT', 'https://chatgpt.com', 'Gratuit, limité'], ['Google Gemini', 'https://gemini.google.com', 'Gratuit, limité'], ['Meta AI', 'https://www.meta.ai', 'Voir sur le site'],
    ['Canva', 'https://www.canva.com', 'Pro : 18 $ par mois'], ['Bing Image Creator', 'https://www.bing.com/images/create', 'Gratuit : 15 images rapides par jour'], ['Midjourney', 'https://www.midjourney.com', 'Payant : dès 10 $ par mois'],
    ['SeaArt', 'https://www.seaart.ai', 'Voir sur le site'], ['Leonardo', 'https://leonardo.ai', 'Gratuit : 150 jetons par jour'], ['Adobe Firefly', 'https://firefly.adobe.com', 'Gratuit, limité · dès 9,99 $ par mois'],
    ['Ideogram', 'https://ideogram.ai', 'Gratuit, images publiques'], ['Krea', 'https://www.krea.ai', 'Gratuit : environ 5 images par jour'], ['Stability AI', 'https://stability.ai', '25 crédits offerts']],
  video: [['Google Flow (Veo)', 'https://labs.google/flow', 'Gratuit, limité · dès 4,99 $ par mois'], ['Kling', 'https://kling.ai', 'Dès 6,99 $ le premier mois'], ['CapCut Dreamina (Seedance)', 'https://dreamina.capcut.com', 'Crédits gratuits chaque jour · dès 15 $ par mois'],
    ['Runway', 'https://runwayml.com', '125 crédits offerts une fois'], ['Grok Imagine', 'https://grok.com', 'Dès 30 $ par mois'], ['Hailuo', 'https://hailuoai.video', 'Voir sur le site'],
    ['Pika', 'https://pika.art', 'Gratuit, sans filigrane · dès 10 $ par mois'], ['Luma Dream Machine', 'https://lumalabs.ai', 'Dès 30 $ par mois'], ['Higgsfield', 'https://higgsfield.ai', 'Gratuit très limité · dès 19 $ par mois'],
    ['Adobe Firefly', 'https://firefly.adobe.com', 'Gratuit, limité'], ['PixVerse', 'https://pixverse.ai', 'Voir sur le site'], ['Vidu', 'https://www.vidu.com', 'Voir sur le site'],
    ['Wan (Alibaba)', 'https://github.com/Wan-Video/Wan2.2', 'Gratuit et libre, pour ordinateur puissant'], ['Krea', 'https://www.krea.ai', 'Voir sur le site'],
    ['LTX Studio', 'https://ltx.studio', 'Voir sur le site'], ['Hedra', 'https://www.hedra.com', 'Voir sur le site'], ['Freepik', 'https://www.freepik.com', 'Voir sur le site'],
    ['Leonardo', 'https://leonardo.ai', 'Voir sur le site'], ['Canva', 'https://www.canva.com', 'Voir sur le site'], ['Invideo', 'https://invideo.io', 'Voir sur le site']]
};
// Répertoire d'API officielles. Ces liens ne sont pas des intégrations dans l'atelier :
// chaque API a son propre format de demande, ses tarifs et ses conditions d'accès.
const API_M = {
  image: [
    ['OpenAI API', 'https://developers.openai.com/api/docs/guides/image-generation'],
    ['Google Gemini API', 'https://ai.google.dev/gemini-api/docs/image-generation'],
    ['Adobe Firefly Services', 'https://developer.adobe.com/firefly-services/docs/firefly-api/'],
    ['Stability AI API', 'https://platform.stability.ai/docs/api-reference/'],
    ['Black Forest Labs · FLUX', 'https://docs.bfl.ai/'],
    ['Recraft API', 'https://www.recraft.ai/docs'],
    ['Ideogram API', 'https://developer.ideogram.ai/'],
    ['Replicate · plusieurs modèles', 'https://replicate.com/docs'],
    ['fal.ai · plusieurs modèles', 'https://fal.ai/docs'],
    ['Segmind · plusieurs modèles', 'https://docs.segmind.com/']
  ],
  video: [
    ['Google Gemini Omni', 'https://aistudio.google.com/docs/omni'],
    ['xAI · Grok Imagine', 'https://docs.grok.com/developers/model-capabilities/video/generation'],
    ['Alibaba Model Studio · Wan', 'https://www.alibabacloud.com/help/en/model-studio/wan3-video-generation-api-reference'],
    ['Runway Dev API', 'https://docs.dev.runwayml.com/api/'],
    ['Luma API', 'https://docs.lumalabs.ai/'],
    ['Kling API', 'https://kling.ai/document-api/guides/get-started/quick-start'],
    ['MiniMax API', 'https://platform.minimax.io/docs/guides/video-generation'],
    ['Vidu API', 'https://platform.vidu.com'],
    ['BytePlus ModelArk · Seedance', 'https://www.byteplus.com/en/product/modelark'],
    ['Amazon Bedrock', 'https://aws.amazon.com/bedrock/'],
    ['Replicate · plusieurs modèles', 'https://replicate.com/docs'],
    ['fal.ai · plusieurs modèles', 'https://fal.ai/docs'],
    ['Segmind · plusieurs modèles', 'https://docs.segmind.com/']
  ]
};

// ——— L'atelier de création ———
// Tout ce qui aide à réussir du premier coup est gratuit et reste sur l'appareil : les ingrédients, la clarté de l'idée,
// l'aperçu de l'ambiance et du mouvement, la liste « prêt à créer ». On ne paie qu'au moment de « Créer », après un oui.

// Les ingrédients : affichés dans la langue de la personne, envoyés en anglais (les IA d'images le suivent mieux).
// [identifiant, nom affiché, mots envoyés, pastille (dégradé) ou petit signe]
const INGR_M = {
  style: { nom: 'Style', pour: ['image', 'video'], l: [
    ['photo', 'Photo réaliste', 'photorealistic photograph', 'linear-gradient(135deg,#6b8caf,#d9c7a7)'],
    ['cinema', 'Cinéma', 'cinematic film still, anamorphic lens, film grain', 'linear-gradient(135deg,#0f2a3d,#d98b3a)'],
    ['huile', "Peinture à l'huile", 'oil painting, visible brush strokes', 'linear-gradient(135deg,#7a3b1d,#e3b65c)'],
    ['aquarelle', 'Aquarelle', 'soft watercolor painting', 'linear-gradient(135deg,#a8d8ea,#f6c6d0)'],
    ['illustration', 'Illustration', 'detailed digital illustration', 'linear-gradient(135deg,#5b4bdb,#ff8a65)'],
    ['3d', '3D', '3D render, soft global illumination', 'linear-gradient(135deg,#3a7bd5,#a1ffce)'],
    ['anime', 'Dessin animé', 'colorful animated film style', 'linear-gradient(135deg,#ff6fb5,#ffd36e)'],
    ['crayon', 'Croquis au crayon', 'pencil sketch, graphite on paper', 'linear-gradient(135deg,#d6d6d6,#5e5e5e)'],
    ['wax', 'Motifs wax', 'vibrant African wax print patterns', 'linear-gradient(135deg,#e85d04,#2a9d8f)'],
    ['pop', 'Pop art', 'pop art, bold flat colors, halftone dots', 'linear-gradient(135deg,#ff3d3d,#ffe600)'],
    ['nb', 'Noir et blanc', 'black and white photography, high contrast', 'linear-gradient(135deg,#0d0d0d,#e8e8e8)'],
    ['mini', 'Minimaliste', 'minimalist composition, clean negative space', 'linear-gradient(135deg,#f1ede4,#b9b1a2)']] },
  lumiere: { nom: 'Lumière', pour: ['image', 'video'], l: [
    ['doree', 'Heure dorée', 'golden hour light', 'linear-gradient(135deg,#ff9a3c,#ffd56b)'],
    ['aube', 'Lever du soleil', 'sunrise, soft morning light', 'linear-gradient(135deg,#ffb3a7,#7fb7e6)'],
    ['midi', 'Plein soleil', 'bright midday sun, crisp shadows', 'linear-gradient(135deg,#fff2a8,#4fb3ff)'],
    ['nuit', 'Nuit étoilée', 'starry night, moonlight', 'linear-gradient(135deg,#0b1340,#4b3f9e)'],
    ['neon', 'Néons', 'neon lights, glowing reflections', 'linear-gradient(135deg,#ff2ea6,#21e6ff)'],
    ['douce', 'Lumière douce', 'soft diffused light', 'linear-gradient(135deg,#f3e9dc,#cdd8e6)'],
    ['contre', 'Contre-jour', 'backlit silhouette, rim light', 'linear-gradient(135deg,#1b1b1b,#ffb347)'],
    ['bougie', 'Bougies', 'warm candlelight', 'linear-gradient(135deg,#3a1a05,#ff9f43)'],
    ['studio', 'Studio', 'professional studio lighting', 'linear-gradient(135deg,#2c2c2c,#f5f5f5)']] },
  cadrage: { nom: 'Cadrage', pour: ['image', 'video'], l: [
    ['gros', 'Gros plan', 'close-up shot', '◎'], ['portrait', 'Plan rapproché', 'medium shot', '◍'], ['large', 'Plan large', 'wide establishing shot', '▭'],
    ['ciel', 'Vue du ciel', 'aerial top-down view', '⊙'], ['bas', 'Contre-plongée', 'low-angle shot', '△'], ['sym', 'Symétrique', 'symmetrical centered composition', '◫']] },
  mouvement: { nom: 'Mouvement de caméra', pour: ['video'], l: [
    ['fixe', 'Plan fixe', 'static camera, locked-off shot', '▣'], ['avant', 'Travelling avant', 'slow dolly-in toward the subject', '⊕'], ['arriere', 'Travelling arrière', 'slow dolly-out revealing the scene', '⊖'],
    ['pano', 'Panoramique', 'smooth pan from left to right', '⇄'], ['drone', 'Vue de drone', 'aerial drone shot rising', '⇡'], ['autour', 'Tourne autour', 'camera orbiting around the subject', '⟳'],
    ['epaule', "Caméra à l'épaule", 'handheld camera, natural movement', '〰'], ['ralenti', 'Ralenti', 'slow motion', '◔']] },
  ambiance: { nom: 'Ambiance', pour: ['image', 'video'], l: [
    ['paisible', 'Paisible', 'peaceful, calm mood', '☾'], ['joyeuse', 'Joyeuse', 'joyful, festive mood', '✺'], ['mystere', 'Mystérieuse', 'mysterious, misty mood', '◌'],
    ['epique', 'Épique', 'epic, grand scale', '▲'], ['chaleur', 'Chaleureuse', 'warm, cozy mood', '♨'], ['nostalgie', 'Nostalgique', 'nostalgic, vintage feel', '❦'], ['recueil', 'Recueillie', 'serene, reverent atmosphere', '✧']] },
  couleurs: { nom: 'Couleurs', pour: ['image', 'video'], l: [
    ['chaudes', 'Chaudes', 'warm color palette', 'linear-gradient(135deg,#d7263d,#f9a03f)'], ['froides', 'Froides', 'cool color palette', 'linear-gradient(135deg,#1e3c72,#5ee7df)'],
    ['pastel', 'Pastel', 'pastel colors', 'linear-gradient(135deg,#fbc2eb,#a6c1ee)'], ['vives', 'Vives', 'vivid saturated colors', 'linear-gradient(135deg,#f72585,#4cc9f0)'],
    ['terre', 'Terre et ocre', 'earthy ochre tones', 'linear-gradient(135deg,#8c4a1c,#d9a35b)'], ['sepia', 'Sépia', 'sepia tones', 'linear-gradient(135deg,#5b3a1e,#d8b98c)']] }
};
const ingrM = (k, id) => INGR_M[k]?.l.find(x => x[0] === id);
const pastilleM = x => typeof x === 'string' && x.startsWith('linear');

// Des idées toutes prêtes, pour démarrer. Jamais une personne réelle.
const IDEES_M = {
  image: ["Un marché coloré au bord d'un fleuve, au petit matin, avec des pirogues et des étals de fruits", 'Une bibliothèque cachée dans un baobab géant, avec des lanternes accrochées aux branches',
    'Un phare sur une falaise pendant une tempête, les vagues frappent les rochers', 'Une rue de village après la pluie, des enfants jouent dans les flaques qui reflètent le ciel',
    'Une table de fête garnie de plats traditionnels, vue d\'en haut', 'Une montagne au-dessus des nuages, un petit sentier mène à une cabane éclairée',
    "Les mains d'un potier façonnent un vase d'argile dans un atelier baigné de lumière", 'Une ville du futur construite en terre rouge, avec des jardins suspendus'],
  video: ['Le soleil se lève sur la savane, des girafes marchent lentement à l\'horizon', 'Des pirogues glissent sur un fleuve calme au lever du jour, la brume se dissipe',
    "Une bougie s'allume dans une pièce sombre et éclaire peu à peu un vieux livre ouvert", 'Des vagues viennent mourir sur une plage de sable, les palmiers bougent dans le vent',
    'Un champ de blé ondule sous le vent, un orage approche au loin', 'Des lanternes en papier montent lentement dans un ciel de nuit',
    'Une goutte d\'eau tombe sur une feuille verte', 'Une rue animée au crépuscule, les lumières des boutiques s\'allument une à une']
};

/// Ce qui part vraiment chez le service : l'idée, puis les ingrédients choisis.
const recetteM = (m, type) => {
  const d = (m.idee[type] || '').trim().replace(/[\s.!?…]+$/, ''), i = m.ingr[type] || {};
  const mots = Object.keys(INGR_M).filter(k => INGR_M[k].pour.includes(type) && i[k]).map(k => ingrM(k, i[k])?.[2]).filter(Boolean);
  return d ? d + '.' + (mots.length ? ' ' + mots.join(', ') + '.' : '') : '';
};
/// Les réglages qui partent avec la création.
const optionsM = (m, type, mo) => ({ format: m.formats[type], duree: type === 'video' ? dureeM(m, mo) : null, res: type === 'video' ? resM(m, mo)[0] : null, son: type === 'video' && sonM(m, mo), ...envoiImagesM(type, mo) });
const sigM = (m, type, mo) => { const o = optionsM(m, type, mo); return [recetteM(m, type), mo.id, o.format, o.duree ?? '', o.res ?? '', o.son ? 1 : 0, empreinteM([o.debut, o.fin, ...o.refs])].join('|'); };
const clarteM = (m, type) => {
  const mots = (m.idee[type] || '').trim().split(/\s+/).filter(Boolean).length, i = m.ingr[type] || {}, vue = type === 'video' ? i.mouvement : i.cadrage;
  const pts = (mots >= 4) + (mots >= 10) + !!i.style + !!i.lumiere + !!vue;
  const conseil = mots < 4 ? T('Dites qui ou quoi, où, et ce qui se passe.') : !i.style ? T('Choisissez un style.') : !i.lumiere ? T('Choisissez une lumière.')
    : !vue ? (type === 'video' ? T('Choisissez un mouvement de caméra.') : T('Choisissez un cadrage.')) : mots < 10 ? T('Ajoutez quelques détails : couleurs, matières, personnages.') : T('Idée bien décrite.');
  return { pts, conseil };
};
const chronoTexte = () => { const s = Math.max(0, Math.floor((Date.now() - (vivant.debutM || Date.now())) / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
function chronoM() { clearInterval(vivant.chronoM); vivant.chronoM = setInterval(() => { const e = document.getElementById('m-chrono'); if (e) e.textContent = chronoTexte(); }, 1000); }

/// Les conditions pour créer, dans l'ordre où la personne les règle.
function conditionsM(m, type, mo) {
  const s = svcM(mo), prix = coutM(m, type, mo), mois = moisM(), e = envoiImagesM(type, mo), i = mo.img || {};
  const l = [[!!(m.idee[type] || '').trim(), T('Idée décrite')]];
  if (i.oblig) l.push([!!(e.debut || e.refs.length), type === 'image' ? T('Image à retoucher ajoutée') : T('Image de départ ajoutée')]);
  if (i.finMax && e.fin) l.push([dureeM(m, mo) <= i.finMax, T('Avec une image de fin : %@ s au plus', i.finMax)]);
  l.push([!s.mac && !!cleM(s.id), s.mac ? T('Ce service marche seulement sur Mac') : T('Clé %@ connectée', s.nom)],
    [m.plafond != null, T('Plafond du mois fixé')], [m.plafond != null && mois + prix <= m.plafond + 1e-9, T('Dans votre plafond')]);
  return l;
}

async function creerM(type) {
  const m = mediaEtat(), mo = modeleM(m, type), s = svcM(mo), prix = coutM(m, type, mo), invite = recetteM(m, type), o = optionsM(m, type, mo);
  if (!mo || s.mac || !invite || !cleM(s.id) || vivant.creeM || !conditionsM(m, type, mo).every(x => x[0])) return;
  vivant.refus = '';
  if (carnetM() === null) { vivant.refus = T('Carnet illisible : les dépenses sont bloquées.'); return peindre(); }
  if (m.plafond == null) { vivant.refus = T("Fixez d'abord votre plafond du mois, plus bas."); return peindre(); }
  if (moisM() + prix > m.plafond) { vivant.refus = T('Plafond atteint : déjà %@ sur %@ ce mois-ci, et cette création peut coûter %@.', usd(moisM()), usd(m.plafond), usd(prix)); return peindre(); }
  const quoi = type === 'image' ? T('une image') : T('une vidéo de %@ secondes', o.duree), sig = sigM(m, type, mo), deja = m.creations.find(c => c.sig === sig), n = nbEnvoyeesM(type, mo);
  const detail = type === 'video' ? [nomResM(o.res), mo.son ? (o.son ? T('avec son') : T('sans son')) : ''].filter(Boolean).join(' · ') : '';
  const texte = T('Service : %@ (%@)\nPrix : %@%@, payé sur votre compte %@.\nDéjà dépensé ce mois-ci : %@ sur %@.', s.nom, mo.nom + (detail ? ' · ' + detail : ''), estimeM(m, mo) ? '≈ ' : '', usd(prix), s.nom, usd(moisM()), usd(m.plafond))
    + (n ? '\n' + T('%@ image(s) envoyée(s) avec l’idée.', n) : '')
    + (deja ? '\n\n⚠️ ' + T('Vous avez déjà créé exactement la même chose le %@. La refaire coûtera encore %@.', new Date(deja.d).toLocaleDateString(lng(), { day: 'numeric', month: 'long' }), usd(prix)) : '');
  if (!await demander(T('Créer %@ ?', quoi), texte, T('Créer'))) return;
  vivant.creeM = type; vivant.debutM = Date.now(); vivant.minutesM = 0; chronoM(); peindre();
  try {
    const r = await APPELS_M[s.id](s, mo, invite, o);
    noterM(s.id, prix);
    const d = new Date(), c = { id: crypto.randomUUID(), type, service: s.nom, serviceId: s.id, modele: mo.id, modeleNom: mo.nom, invite, idee: m.idee[type].trim(), ingr: { ...m.ingr[type] }, d: +d, prix, mime: r.mime, url: r.url || '',
      format: o.debut || type === 'image' && n ? null : o.format, duree: o.duree, res: o.res, son: o.son, images: n, sig,
      nom: `${type === 'image' ? T('Image') : T('Vidéo')} ${d.toLocaleDateString(lng())} ${d.toLocaleTimeString(lng(), { hour: '2-digit', minute: '2-digit' }).replace(/:/g, 'h')} – ${mo.nom}` };
    if (r.octets) await fichiersM.mettre(c.id, new Blob([r.octets], { type: r.mime }));
    m.creations.unshift(c); (vivant.vueM ||= {})[type] = c.id; vivant.nouveauM = c.id; sauver();
  } catch (e) {
    vivant.refus = e.message + (e.incertain ? '\n' + T('Attention : cette création a peut-être été payée. Regardez sur le site du service avant de recommencer.') : '');
  } finally { vivant.creeM = false; clearInterval(vivant.chronoM); peindre(); if (vivant.refus) setTimeout(() => document.querySelector('.pret-bloc-m .err')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60); }
}
const extM = mime => ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm' })[mime] || (/video/.test(mime) ? 'mp4' : 'png');
async function lienM(c) { if (liensM[c.id] !== undefined) return liensM[c.id]; const b = await fichiersM.lire(c.id).catch(() => null); liensM[c.id] = b ? URL.createObjectURL(b) : ''; return liensM[c.id]; }
// Les images et les vidéos sont gardées d'un dessin à l'autre : une vidéo qui joue continue de jouer.
const noeudsM = {};
function noeudM(c, ou) {
  const k = ou + c.id; if (noeudsM[k]) return noeudsM[k];
  const u = c.url && !liensM[c.id] ? c.url : liensM[c.id];
  if (u === undefined) { lienM(c).then(() => peindre()); return h('div', { className: 'charge-m' }); }
  if (!u) return h('div', { className: 'perdu-m' }, T('Fichier introuvable sur cet appareil.'));
  const e = c.type === 'image' ? h('img', { src: u, alt: c.idee || c.invite, loading: ou === 'vignette' ? 'lazy' : 'eager', decoding: 'async' })
    : ou === 'scene' ? h('video', { src: u, controls: true, playsInline: true, loop: true, preload: 'metadata' })
    : h('video', { src: u, muted: true, playsInline: true, loop: true, preload: 'metadata', onmouseenter: e => e.target.play().catch(() => {}), onmouseleave: e => { e.target.pause(); e.target.currentTime = 0; } });
  e.classList.add('media-m'); return noeudsM[k] = e;
}
async function prendreM(c) {
  const b = await fichiersM.lire(c.id).catch(() => null);
  if (b) return telecharger(b, fichier(c, extM(c.mime)));
  if (c.url) window.open(c.url, '_blank', 'noopener,noreferrer');
}
async function oterM(m, type, c) {
  if (!await demander(T('Supprimer') + ' ?', c.nom, T('Supprimer'))) return;
  await fichiersM.ote(c.id).catch(() => {}); if (liensM[c.id]) URL.revokeObjectURL(liensM[c.id]);
  delete liensM[c.id]; delete noeudsM['scene' + c.id]; delete noeudsM['vignette' + c.id]; delete noeudsM['mini' + c.id];
  if (vivant.vueM?.[type] === c.id) vivant.vueM[type] = null;
  m.creations = m.creations.filter(x => x !== c); sauver(); peindre();
}
function reprendreM(m, type, c) {
  m.idee[type] = c.idee ?? c.invite; m.ingr[type] = { ...(c.ingr || {}) };
  if (c.format) m.formats[type] = c.format; if (c.duree) m.duree = c.duree;
  if (c.modele && MODELES_M[c.modele]) { m.modele[type] = c.modele; if (c.res) m.res[c.modele] = c.res; if (c.son != null) m.son = c.son; }
  else if (c.serviceId && MEDIA[c.serviceId]?.modeles[type][0]) m.modele[type] = MEDIA[c.serviceId].modeles[type][0].id;
  vivant.vueM[type] = null; sauver(); peindre(); scrollTo({ top: 0, behavior: 'smooth' });
}
/// Une image créée devient l'image de départ d'une vidéo, ou l'image à retoucher.
async function servirM(c, ou) {
  const b = await fichiersM.lire(c.id).catch(() => null); if (!b) { vivant.refus = T('Fichier introuvable sur cet appareil.'); return peindre(); }
  const u = await imageRefM(b), m = mediaEtat();
  // Si le modèle choisi ne prend pas d'image, on prend le moins cher qui en prend une.
  const prend = (mo, t) => t === 'video' ? !!mo.img?.debut : capM(mo).image;
  if (!prend(modeleM(m, ou), ou)) { const x = CATALOGUE_M.modeles.filter(y => y.type === ou && MEDIA[y.service].web && prend(y, ou)).sort((a, b) => coutM(m, ou, a) - coutM(m, ou, b))[0]; if (x) m.modele[ou] = x.id; }
  if (ou === 'video') { refsM('video').debut = u; sauver(); aller('videosia'); }
  else { const R = refsM('image'); R.refs = [u, ...R.refs.filter(x => x !== u)].slice(0, 10); vivant.vueM.image = null; sauver(); peindre(); }
}
function CleM(s) {
  if (s.mac) return h('p', { className: 'n avis-m' }, T("%@ refuse les appels venus d'un site web : il marche seulement dans l'application Mac. Vous pouvez aussi utiliser son site.", s.nom), ' ', ext(s.page, T('Ouvrir le site')));
  if (cleM(s.id)) return h('div', { className: 'l cle-m' }, h('span', { className: 'e ok' }, '✓ ' + (cleVoixM(s.id) ? T('Clé reprise de Voix') : T('Clé connectée')), h('br'), h('small', {}, T('Envoyée seulement à') + ' ' + s.hotes[0])),
    !cleVoixM(s.id) && Bt(T('Supprimer la clé'), () => { delete memoire['media-' + s.id]; localStorage.removeItem('kacou.cle.media-' + s.id); delete vivant.soldeM?.[s.id]; peindre(); }, '', !!vivant.creeM));
  const c = h('input', { type: 'password', id: 'm-cle', autocomplete: 'off', spellcheck: false, placeholder: T('Collez votre clé %@', s.nom) });
  const ok = () => { const k = c.value.trim().replace(/^(Basic|Bearer|Token|Key) /, ''); if (!k) { vivant.refus = T('Cette clé est vide.'); return peindre(); } if (!/^[\x21-\x7e]+$/.test(k)) { vivant.refus = T('Clé refusée : elle est incorrecte ou expirée.'); return peindre(); } c.value = ''; vivant.refus = ''; ecrire('kacou.cle.media-' + s.id, k); peindre(); };
  c.onkeydown = e => { if (e.key === 'Enter') ok(); };
  return h('div', { className: 'cle-m' }, h('div', { className: 'l' }, c, Bt(T('Connecter'), ok, 'o')), h('p', { className: 'n' }, T('Pas encore de clé ?'), ' ', ext(s.page, T('Obtenir une clé %@', s.nom)), ' · ', T('La clé reste sur cet appareil et part seulement chez %@.', s.nom)));
}

// ——— Les morceaux de l'atelier ———
const Clarte = (m, type) => { const c = clarteM(m, type); return h('div', { className: 'clarte-m', id: 'm-clarte' }, h('div', { className: 'barres-m', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4].map(i => h('i', { className: i < c.pts ? 'on' : '' }))), h('small', {}, h('strong', {}, T("Clarté de l'idée") + ' · '), c.conseil)); };
const Recette = (m, type) => h('p', { className: 'recette-m', id: 'm-recette' }, recetteM(m, type) || T('Votre idée apparaîtra ici, avec les ingrédients choisis.'));
const Story = (m, type) => { const i = m.ingr[type] || {}, d = (m.idee[type] || '').trim();
  return h('div', { className: 'story-m', id: 'm-story' }, h('p', { className: d ? '' : 'vide' }, d ? '« ' + d + ' »' : T('Votre scène prend forme ici…')),
    h('div', {}, Object.keys(INGR_M).filter(k => INGR_M[k].pour.includes(type) && i[k]).map(k => h('span', {}, T(ingrM(k, i[k])?.[1] || '')))));
};
function Pret(m, type, mo) {
  const prix = coutM(m, type, mo), autre = vivant.creeM && vivant.creeM !== type, deja = m.creations.find(c => c.sig === sigM(m, type, mo)), l = conditionsM(m, type, mo);
  const ok = l.every(x => x[0]) && !vivant.creeM, perdues = nbImagesM(type) - nbEnvoyeesM(type, mo);
  return h('div', { id: 'm-pret', className: 'pret-bloc-m' },
    h('div', { className: 'pret-ligne-m' }, h('ul', { className: 'pret-m', 'aria-label': T('Prêt à créer ?') }, l.map(([v, t]) => h('li', { className: v ? 'ok' : '' }, h('b', {}, v ? '✓' : ''), t))),
      h('div', { className: 'pret-action-m' }, h('button', { type: 'button', className: 'creer-m', id: 'm-creer', disabled: !ok, onclick: () => creerM(type) },
        vivant.creeM === type ? h('span', {}, T('Création en cours…')) : [h('span', {}, '✦ ' + T('Créer')), h('strong', {}, (estimeM(m, mo) ? '≈ ' : '') + usd(prix))]),
        h('p', { className: 'n centre-m' }, T("Rien n'est payé sans votre oui : le prix est redit avant.")))),
    perdues > 0 && h('p', { className: 'n avis-m' }, T('%@ n’utilise pas toutes vos images : %@ ne partira pas.', mo.nom, perdues)),
    deja && h('p', { className: 'n avis-m' }, T("Déjà créé à l'identique. Changez un détail, ou revoyez l'ancienne dans vos créations.")),
    autre && h('p', { className: 'n avis-m' }, T('Une autre création est en cours. Attendez la fin.')),
    vivant.refus && h('p', { className: 'err', role: 'alert' }, vivant.refus));
}
function majM(type) { const m = mediaEtat(), mo = modeleM(m, type); for (const [id, f] of [['m-clarte', Clarte], ['m-recette', Recette], ['m-story', Story], ['m-pret', (a, b) => Pret(a, b, mo)]]) document.getElementById(id)?.replaceWith(f(m, type)); }

/// Les images de référence : déposer, choisir un fichier, ou reprendre une image déjà créée. Rien ne part avant « Créer ».
function Refs(m, type, mo) {
  const R = refsM(type), i = mo.img || {}, bloque = !!vivant.creeM;
  const lireFichiers = async (fichiers, ou) => {
    const l = [...fichiers].filter(f => /^image\//.test(f.type)).slice(0, 10); if (!l.length) return;
    try { const u = await Promise.all(l.map(imageRefM)); if (ou === 'refs') R.refs = [...R.refs, ...u].slice(0, 10); else R[ou] = u[0]; vivant.refus = ''; }
    catch { vivant.refus = T('Cette image ne peut pas être lue. Essayez un JPEG ou un PNG.'); }
    peindre();
  };
  const choisir = ou => { const f = h('input', { type: 'file', accept: 'image/*', multiple: ou === 'refs' }); f.onchange = () => lireFichiers(f.files, ou); f.click(); };
  const case_ = (ou, titre, aide, u, actif) => h('div', { className: 'case-m' + (u ? ' pleine' : '') + (actif ? '' : ' eteinte'), role: 'group', 'aria-label': titre,
      ondragover: e => { e.preventDefault(); e.currentTarget.classList.add('survol'); }, ondragleave: e => e.currentTarget.classList.remove('survol'),
      ondrop: e => { e.preventDefault(); e.currentTarget.classList.remove('survol'); if (!bloque) lireFichiers(e.dataTransfer.files, ou); } },
    u ? [h('img', { src: u, alt: titre }), h('button', { type: 'button', className: 'ote-m', title: T('Enlever'), 'aria-label': T('Enlever') + ' · ' + titre, disabled: bloque, onclick: () => { R[ou] = null; peindre(); } }, '×')]
      : h('button', { type: 'button', className: 'vide-case-m', disabled: bloque, onclick: () => choisir(ou) }, h('b', {}, '＋'), h('span', {}, titre), h('small', {}, aide)));
  const mesImages = m.creations.filter(c => c.type === 'image' && !c.url).slice(0, 8);
  const nRefs = type === 'image' ? (i.refs ? i.refs[1] : i.debut ? 1 : 0) : i.refs ? i.refs[1] : 0;
  return h('div', { className: 'refs-m' },
    h('div', { className: 'tete-m' }, h('strong', {}, type === 'image' ? T('Images de référence') : T('Images pour guider la vidéo')),
      h('small', { className: 'n' }, type === 'image' ? (nRefs ? T('%@ accepte %@ image(s).', mo.nom, nRefs) : T('%@ ne prend pas d’image.', mo.nom)) : i.debut || i.refs ? '' : T('%@ ne prend pas d’image.', mo.nom))),
    type === 'video' && h('div', { className: 'cases-m' },
      case_('debut', T('Image de départ'), i.oblig ? T('Obligatoire pour ce modèle') : T('La vidéo commence ici'), R.debut, !!i.debut),
      case_('fin', T('Image de fin'), i.fin ? T('La vidéo finit ici') : T('Pas avec ce modèle'), R.fin, !!i.fin)),
    (type === 'image' || i.refs || R.refs.length > 0) && h('div', { className: 'bande-refs-m' }, R.refs.map((u, k) => h('div', { className: 'mini-m' + (k < nRefs ? '' : ' eteinte') }, h('img', { src: u, alt: T('Référence %@', k + 1) }),
        h('button', { type: 'button', className: 'ote-m', disabled: bloque, 'aria-label': T('Enlever') + ' · ' + T('Référence %@', k + 1), onclick: () => { R.refs.splice(k, 1); peindre(); } }, '×'))),
      R.refs.length < 10 && h('button', { type: 'button', className: 'mini-m ajout-m', disabled: bloque, title: T('Ajouter des images de référence'), onclick: () => choisir('refs'),
        ondragover: e => e.preventDefault(), ondrop: e => { e.preventDefault(); if (!bloque) lireFichiers(e.dataTransfer.files, 'refs'); } }, '＋', h('small', {}, T('Référence')))),
    mesImages.length > 0 && h('details', { className: 'mes-m' }, h('summary', {}, T('Prendre une de mes images')),
      h('div', { className: 'bande-refs-m' }, mesImages.map(c => h('button', { type: 'button', className: 'mini-m', title: c.idee || c.invite, disabled: bloque, onclick: async () => {
        const b = await fichiersM.lire(c.id).catch(() => null); if (!b) return; const u = await imageRefM(b);
        if (type === 'video' && i.debut && !R.debut) R.debut = u; else R.refs = [...R.refs, u].slice(0, 10); peindre(); } }, noeudM(c, 'mini'))))),
    h('p', { className: 'n' }, T('Glissez vos images ici. Elles restent sur cet appareil et partent seulement avec la création, chez le service choisi.')));
}

function Idee(m, type, mo) {
  const groupes = Object.entries(INGR_M).filter(([, g]) => g.pour.includes(type));
  return h('section', { className: 'idee-m pm' },
    h('div', { className: 'tete-m' }, h('h2', {}, h('b', {}, '1'), T('Votre idée')),
      Bt('🎲 ' + T('Surprise'), () => { const l = IDEES_M[type].map(x => T(x)).filter(x => x !== m.idee[type]), st = INGR_M.style.l, lu = INGR_M.lumiere.l; m.idee[type] = l[Math.floor(Math.random() * l.length)];
        m.ingr[type] = { ...m.ingr[type], style: st[Math.floor(Math.random() * st.length)][0], lumiere: lu[Math.floor(Math.random() * lu.length)][0] }; sauver(); peindre(); }, 'petit-m', !!vivant.creeM)),
    h('textarea', { id: 'm-idee', rows: 4, value: m.idee[type], disabled: vivant.creeM === type, 'aria-label': T('Votre idée'),
      placeholder: type === 'image' ? T('Par exemple : un lever de soleil sur un village, avec des enfants qui courent, style peinture') : T('Par exemple : la caméra avance lentement dans une forêt au lever du soleil'),
      oninput: e => { m.idee[type] = e.target.value; majM(type); }, onchange: () => sauver(), onkeydown: e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') document.getElementById('m-creer')?.click(); } }),
    h('p', { className: 'n' }, T("Décrivez la scène, les couleurs, la lumière et le style. N'imitez pas une personne réelle.")),
    Refs(m, type, mo),
    h('div', { className: 'tete-m', style: 'margin-top:18px' }, h('h2', {}, h('b', {}, '2'), T('Ingrédients')), Object.keys(m.ingr[type]).length > 0 && Bt(T('Tout enlever'), () => { m.ingr[type] = {}; sauver(); peindre(); }, 'petit-m', !!vivant.creeM)),
    h('p', { className: 'n', style: 'margin:0' }, T("Touchez pour ajouter, touchez encore pour enlever. C'est gratuit : rien n'est envoyé.")),
    groupes.map(([k, g]) => h('div', { className: 'groupe-m' }, h('small', {}, T(g.nom)), h('div', { className: 'puces-m' }, g.l.map(([id, n, , x]) => h('button', { type: 'button', id: `m-p-${k}-${id}`, className: 'puce-m', 'aria-pressed': String(m.ingr[type][k] === id), disabled: !!vivant.creeM,
      onclick: () => { if (m.ingr[type][k] === id) delete m.ingr[type][k]; else m.ingr[type][k] = id; sauver(); peindre(); } }, pastilleM(x) ? h('i', { style: 'background:' + x }) : h('em', {}, x), T(n)))))),
    Clarte(m, type),
    h('details', { className: 'envoi-m' }, h('summary', {}, T('Ce qui sera envoyé')), Recette(m, type)),
    type === 'video' && (() => { const min = Math.min(...CATALOGUE_M.modeles.filter(x => x.type === 'image' && MEDIA[x.service].web && !x.img?.oblig).map(x => x.prix));
      return h('div', { className: 'essai-m' }, h('strong', {}, '💡 ' + T("Vérifiez le décor en image d'abord")), h('p', { className: 'n' }, T("Une image coûte à partir de %@, cette vidéo %@. Si l'image vous plaît, créez la vidéo.", usd(min), usd(coutM(m, 'video', mo)))),
        Bt(T('Essayer en image'), () => { const { mouvement, ...reste } = m.ingr.video; m.idee.image = m.idee.video; m.ingr.image = reste; m.formats.image = m.formats.video; sauver(); aller('imagesia'); }, '', !!vivant.creeM)); })());
}

function Scene(m, type, mo) {
  const vue = vivant.creeM === type ? null : m.creations.find(c => c.id === vivant.vueM?.[type] && c.type === type), R = refsM(type), e = envoiImagesM(type, mo);
  const image = type === 'video' ? e.debut : e.refs[0], f = vue ? vue.format || 'paysage' : m.formats[type];
  const i = m.ingr[type] || {}, teintes = ['couleurs', 'lumiere', 'style'].map(k => i[k] && ingrM(k, i[k])?.[3]).filter(Boolean);
  const fond = teintes[0] || (type === 'video' ? 'linear-gradient(135deg,#2a1f5c,#0d4f63)' : 'linear-gradient(135deg,#5a3214,#5c1f3a)');
  const t = performance.now() / 1000, mv = type === 'video' ? i.mouvement || 'aucun' : 'aucun', d = type === 'video' ? dureeM(m, mo) : 8;
  const brouillon = () => [h('div', { className: 'camera-m cam-' + mv }, h('div', { className: 'aurore-m' + (image ? ' avec-image' : ''), style: `--fond:${fond};--fond2:${teintes[1] || teintes[0] || fond}` },
      image && h('img', { className: 'fond-image-m', src: image, alt: '' }), h('i'), h('i'), h('i'))),
    h('span', { className: 'apercu-tag-m' }, image ? (type === 'video' ? T('Image de départ') : T('Image à retoucher')) : T("Aperçu de l'ambiance")),
    type === 'video' && [h('span', { className: 'coins-m' }), h('span', { className: 'tc-m' }, '00:00 / 00:' + String(d).padStart(2, '0')), h('i', { className: 'lecture-m' })],
    Story(m, type)];
  let dedans;
  if (vivant.creeM === type) dedans = [brouillon(), h('div', { className: 'fabrique-m', role: 'status' }, h('div', { className: 'anneau-m' }, h('span', { id: 'm-chrono' }, chronoTexte())),
    h('strong', {}, type === 'image' ? T("L'image se dessine…") : T('La vidéo se tourne…')), h('small', {}, T('Gardez cette page ouverte : la création continue.')))];
  else if (vue) { dedans = noeudM(vue, 'scene'); if (vivant.nouveauM === vue.id) setTimeout(() => { vivant.nouveauM = null; }, 1600); }
  else dedans = brouillon();
  const formats = formatsM(mo), libre = !formats.length || (type === 'video' && !!e.debut && mo.service !== 'google'), choix = (fn) => () => { fn(); if (vivant.vueM) vivant.vueM[type] = null; sauver(); peindre(); };
  const r = type === 'video' && resM(m, mo);
  return h('section', { className: 'scene-m' },
    h('div', { className: 'outils-m' },
      h('div', { className: 'formats-m', role: 'group', 'aria-label': T('Format') }, [['carre', 'Carré'], ['paysage', 'Paysage'], ['portrait', 'Portrait']].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(!vue && !libre && m.formats[type] === k), disabled: libre || !formats.includes(k) || !!vivant.creeM,
        title: libre ? T('Le format suit votre image.') : formats.includes(k) ? T(n) : T('%@ ne fait pas ce format.', mo.nom), onclick: choix(() => { m.formats[type] = k; }) }, h('i', { className: 'r-' + k }), T(n)))),
      type === 'video' && mo.res.length > 1 && h('div', { className: 'durees-m res-m', role: 'group', 'aria-label': T('Définition') }, mo.res.map(x => h('button', { type: 'button', 'aria-pressed': String(!vue && x[0] === r[0]), disabled: !!vivant.creeM,
        onclick: choix(() => { m.res[mo.id] = x[0]; }) }, h('strong', {}, nomResM(x[0])), h('small', {}, T('%@/s', usd(prixSecM(m, mo, x))))))),
      type === 'video' && h('div', { className: 'durees-m', role: 'group', 'aria-label': T('Durée') }, mo.durees.map(x => h('button', { type: 'button', 'aria-pressed': String(!vue && dureeM(m, mo) === x), disabled: !!vivant.creeM || (mo.img?.finMax && e.fin && x > mo.img.finMax),
        onclick: choix(() => { m.duree = x; }) }, h('strong', {}, T('%@ s', x)), h('small', {}, usd(prixSecM(m, mo) * x))))),
      type === 'video' && mo.son && mo.son !== 'inclus' && h('button', { type: 'button', className: 'son-m', role: 'switch', 'aria-checked': String(sonM(m, mo)), disabled: !!vivant.creeM, onclick: choix(() => { m.son = !m.son; }) },
        h('i'), mo.sonGratuit || r[2] == null ? T('Son') : T('Son · %@/s', usd(r[2]))),
      type === 'video' && mo.son === 'inclus' && h('span', { className: 'son-inclus-m' }, '♪ ' + T('Son inclus')),
      vue && Bt('⤢ ' + T('Plein écran'), () => noeudsM['scene' + vue.id]?.requestFullscreen?.(), 'petit-m plein-m')),
    h('div', { className: 'plateau-m', style: `--dt:-${(t % 600).toFixed(2)}s;--d:${d}s` }, h('div', { className: 'cadre-m r-' + (libre && !vue ? 'paysage' : f) + (vue && vivant.nouveauM === vue.id ? ' revele-m' : '') }, dedans)),
    vue ? h('div', { className: 'infos-m' }, h('div', { className: 'e' }, h('p', { className: 'idee-vue-m' }, '« ' + (vue.idee || vue.invite) + ' »'),
        h('small', { className: 'n' }, [vue.modeleNom || vue.service, vue.res && nomResM(vue.res), usd(vue.prix || 0), new Date(vue.d).toLocaleString(lng(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · ')),
        vue.url && !liensM[vue.id] && h('small', { className: 'avis-m', style: 'display:block' }, T("Lien temporaire : téléchargez vite, le service l'efface après quelques heures."))),
      h('div', { className: 'l' }, Bt('↓ ' + T('Télécharger'), () => prendreM(vue), 'o'),
        type === 'image' && !vue.url && Bt('▶ ' + T('Animer en vidéo'), () => servirM(vue, 'video')),
        type === 'image' && !vue.url && Bt('✎ ' + T('Retoucher'), () => servirM(vue, 'image')),
        Bt('↺ ' + T("Reprendre l'idée"), () => reprendreM(m, type, vue)), Bt('＋ ' + T('Nouvelle idée'), () => { vivant.vueM[type] = null; peindre(); }),
        h('button', { type: 'button', className: 'rond', title: T('Supprimer'), 'aria-label': T('Supprimer') + ' ' + vue.nom, onclick: () => oterM(m, type, vue) }, '×')))
      : [h('p', { className: 'legende-m' }, vivant.creeM === type ? '' : T("Cet aperçu montre l'ambiance et le mouvement choisis, pas encore le résultat. Il est gratuit.")), Pret(m, type, mo)]);
}

// Les filtres du choix de modèle.
const FILTRES_M = { video: [['tous', 'Tous'], ['texte', 'Texte → vidéo'], ['image', 'Anime une image'], ['fin', 'Début + fin'], ['refs', 'Références'], ['son', 'Avec son'], ['offert', 'Offert']],
  image: [['tous', 'Tous'], ['texte', 'Texte → image'], ['image', 'Retouche'], ['refs', 'Références']] };
const filtreOkM = (mo, f) => { const c = capM(mo); return f === 'tous' || (f === 'texte' ? c.texte : f === 'image' ? c.image : f === 'fin' ? c.fin : f === 'refs' ? c.refs > 0 : f === 'son' ? c.son : f === 'offert' ? c.offert : true); };
function badgesM(mo, type) {
  const c = capM(mo), l = [];
  if (type === 'video') {
    l.push(c.texte && T('Texte'), c.image && T('Image de départ'), c.fin && T('Début + fin'), c.refs && T('Réf. ×%@', c.refs), mo.son === 'inclus' ? '♪ ' + T('Son inclus') : mo.son && '♪ ' + T('Son en option'),
      T('%@ s max', c.max), c.res !== 'auto' && nomResM(c.res));
  } else l.push(c.texte && T('Texte → image'), c.refs && T('Réf. ×%@', c.refs), !c.refs && c.image && T('Retouche'));
  return l.filter(Boolean);
}

function Modeles(m, type, mo) {
  const f = (vivant.filtreM ||= {})[type] || 'tous', tous = CATALOGUE_M.modeles.filter(x => x.type === type);
  const tri = tous.filter(x => filtreOkM(x, f)).sort((a, b) => coutM(m, type, a) - coutM(m, type, b) || a.nom.localeCompare(b.nom));
  const max = Math.max(...tri.map(x => coutM(m, type, x)), 0.0001), moinsCher = [...tous].filter(x => !svcM(x).mac && x.type === type && capM(x).texte).sort((a, b) => coutM(m, type, a) - coutM(m, type, b))[0];
  return h('div', {},
    h('div', { className: 'filtres-m', role: 'group', 'aria-label': T('Filtrer les modèles') }, FILTRES_M[type].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(f === k), onclick: () => { vivant.filtreM[type] = k; peindre(); } },
      T(n), h('small', {}, String(tous.filter(x => filtreOkM(x, k)).length))))),
    h('div', { className: 'services-m modeles-m', role: 'radiogroup', 'aria-label': T('Modèle') }, tri.length ? tri.map(x => { const c = coutM(m, type, x), s = svcM(x);
      return h('button', { type: 'button', role: 'radio', id: 'm-mo-' + x.id.replace('.', '-'), className: 'service-m', 'aria-checked': String(x.id === mo.id), disabled: !!vivant.creeM, onclick: () => { m.modele[type] = x.id; if (vivant.vueM) vivant.vueM[type] = null; sauver(); peindre(); } },
        h('span', { className: 'sn-m' }, h('strong', {}, x.nom), h('small', {}, s.nom + (x.note ? ' · ' + T(x.note) : ''))),
        h('span', { className: 'sp-m' }, (estimeM(m, x) ? '≈ ' : '') + usd(c)),
        h('i', { className: 'barre-m' }, h('b', { style: `width:${Math.max(6, c / max * 100)}%` })),
        h('span', { className: 'badges-m' }, x === moinsCher && h('em', { className: 'badge-m' }, T('Le moins cher')), s.offert && h('em', { className: 'badge-m offert' }, '🎁 ' + T('Offert')),
          !s.mac && cleM(s.id) && h('em', { className: 'badge-m cle' }, '✓ ' + T('clé')), s.mac && h('em', { className: 'badge-m mac' }, T('Sur Mac seulement')),
          badgesM(x, type).map(b => h('em', { className: 'badge-m cap' }, b)))); }) : h('p', { className: 'n' }, T('Aucun modèle pour ce filtre.'))),
    h('p', { className: 'n' }, type === 'image' ? T('Prix par image.') : T('Prix pour %@ secondes (ou la durée la plus proche que le modèle sait faire).', m.duree), ' ', T("Payé à l'usage, sur votre propre compte.")));
}

/// La plateforme du modèle choisi : ce qu'elle sait faire, son solde ou ce qui a été dépensé, et sa clé.
function Plateforme(m, type, mo) {
  const s = svcM(mo), so = vivant.soldeM?.[s.id], ici = moisM(s.id), tout = (carnetM() || []).filter(e => e.s === s.id).reduce((t, e) => t + e.n, 0);
  return h('div', { className: 'plateforme-m' },
    h('div', { className: 'tete-m' }, h('strong', {}, s.nom), ext(s.tarif, T('Tarif officiel'))),
    h('ul', { className: 'fonctions-m' }, (s.fonctions || []).map(x => h('li', {}, T(x)))),
    s.offert && h('p', { className: 'offert-m' }, '🎁 ', T(s.offert.texte), h('br'), h('small', {}, T("Le reste se voit dans la console du service ; l'application compte ce qu'elle a créé."))),
    h('div', { className: 'compteurs-m' },
      h('div', {}, h('small', {}, T('Créé ici ce mois-ci')), h('strong', {}, usd(ici))),
      h('div', {}, h('small', {}, T('Depuis le début')), h('strong', {}, usd(tout))),
      s.solde && h('div', {}, h('small', {}, T('Solde du compte')), so?.ok ? h('strong', {}, so.t) : s.mac ? h('strong', {}, T('Sur Mac')) : Bt(T('Voir'), () => soldeM(s), 'petit-m', !cleM(s.id) || !!vivant.creeM))),
    so && !so.ok && h('p', { className: 'n avis-m' }, so.t),
    !s.solde && !s.mac && h('p', { className: 'n' }, T("%@ ne donne pas son solde aux applications : regardez-le sur son site.", s.nom), ' ', ext(s.page, T('Ouvrir'))),
    CleM(s));
}

function Production(m, type, mo) {
  const prix = coutM(m, type, mo), mois = moisM(), cap = m.plafond, pc = x => cap ? Math.min(100, x / cap * 100) : 0;
  return h('section', { className: 'prod-m pm' },
    h('h2', {}, h('b', {}, '3'), T('Modèle')),
    Modeles(m, type, mo),
    Plateforme(m, type, mo),
    h('h2', { style: 'margin-top:20px' }, h('b', {}, '4'), T('Budget')),
    h('div', { className: 'budget-m' },
      h('div', { className: 'l' }, h('span', { className: 'e' }, T('Plafond du mois (en dollars)'), h('br'), h('small', {}, T('Seulement pour les images et les vidéos.'))),
        h('input', { type: 'number', id: 'm-plafond', min: 0, step: 0.5, value: cap ?? '', placeholder: '—', 'aria-label': T('Plafond du mois (en dollars)'), onchange: e => { m.plafond = e.target.value === '' ? null : Math.max(0, +e.target.value || 0); sauver(); peindre(); } })),
      cap != null && h('div', { className: 'jauge-m' + (mois + prix > cap + 1e-9 ? ' x' : ''), 'aria-hidden': 'true' }, h('b', { style: `width:${pc(mois)}%` }), h('i', { style: `width:${Math.max(0, pc(mois + prix) - pc(mois))}%` })),
      h('small', { className: 'n' }, cap == null ? T('Fixez un plafond : sans lui, rien ne peut être créé.') : T('Déjà %@ · cette création %@ · il restera %@', usd(mois), usd(prix), usd(Math.max(0, cap - mois - prix))))));
}

function Pellicule(m, type) {
  const l = m.creations.filter(c => c.type === type);
  return h('section', { className: 'pellicule-m pm' },
    h('div', { className: 'tete-m' }, h('h2', {}, type === 'image' ? T('Vos images') : T('Vos vidéos')), l.length > 0 && h('small', { className: 'n' }, T('%@ · %@ dépensés', l.length, usd(l.reduce((t, c) => t + (c.prix || 0), 0))))),
    l.length ? h('div', { className: 'bande-m' }, l.map(c => h('button', { type: 'button', className: 'vignette-m r-' + (c.format || 'paysage'), 'aria-pressed': String(vivant.vueM?.[type] === c.id && vivant.creeM !== type), title: c.idee || c.invite, 'aria-label': c.nom,
      onclick: () => { (vivant.vueM ||= {})[type] = c.id; peindre(); scrollTo({ top: 0, behavior: 'smooth' }); } }, noeudM(c, 'vignette'), type === 'video' && c.duree && h('span', { className: 'duree-m' }, T('%@ s', c.duree)))))
      : h('p', { className: 'vide-m' }, type === 'image' ? T('Vos images apparaîtront ici, comme sur une planche contact.') : T('Vos vidéos apparaîtront ici, comme sur une pellicule.')),
    h('p', { className: 'n', style: 'margin-bottom:0' }, T('Vos créations restent seulement sur cet appareil. Téléchargez celles que vous voulez garder.')));
}

function PageMedias(type) {
  const m = mediaEtat(), mo = modeleM(m, type), fs = formatsM(mo), nb = CATALOGUE_M.modeles.filter(x => x.type === type).length, nbS = servicesM(type).length;
  if (fs.length && !fs.includes(m.formats[type])) m.formats[type] = fs.includes('paysage') ? 'paysage' : fs[0];
  return h('div', { className: 'studio-m', 'data-type': type },
    h('header', { className: 'tete-studio-m' }, h('div', { className: 'logo-m', 'aria-hidden': 'true' }, type === 'image' ? '◐' : '▶'),
      h('div', { className: 'e' }, h('h1', {}, type === 'image' ? T('Créer une image') : T('Créer une vidéo')), h('p', { className: 'sous' }, type === 'image' ? T('Décrivez ce que vous voulez voir : une IA le dessine.') : T('Décrivez ce que vous voulez voir : une IA le filme.'))),
      h('span', { className: 'apart-m' }, T('%@ modèles · %@ services', nb, nbS)),
      m.plafond != null && h('span', { className: 'mois-m' }, T('Ce mois-ci : %@ sur %@', usd(moisM()), usd(m.plafond)))),
    h('div', { className: 'grille-m' }, Idee(m, type, mo), Scene(m, type, mo), Production(m, type, mo), Pellicule(m, type)),
    h('details', { className: 'sites-m pm' }, h('summary', {}, h('strong', {}, T('Plus de services, sur leur site')), h('small', {}, T('%@ services, du plus connu au moins connu. Prix lus sur leur site le 13 décembre 2026.', SITES_M[type].length))),
      h('div', { className: 'grille-sites-m' }, SITES_M[type].map(([n, u, p]) => h('div', { className: 'site-m l' }, h('span', { className: 'e' }, h('strong', {}, n), h('br'), h('small', {}, T(p))), ext(u, T('Ouvrir')))))),
    h('details', { className: 'sites-m pm api-sites-m' }, h('summary', {}, h('strong', {}, T('Services avec API')), h('small', {}, T('%@ liens officiels pour les développeurs.', API_M[type].length))),
      h('div', { className: 'grille-sites-m' }, API_M[type].map(([n, u]) => h('div', { className: 'site-m l' }, h('span', { className: 'e' }, h('strong', {}, n), h('br'), h('small', {}, T('Documentation officielle de l’API'))), ext(u, T('Ouvrir'))))),
      h('p', { className: 'n' }, T("Ces liens ouvrent les documentations des fournisseurs. Ils ne connectent pas encore ces API à la génération de l'atelier."))),
    conseilSafari());
}
