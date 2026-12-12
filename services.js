// Les services de voix. Chaque clé part uniquement vers son propre service.
'use strict';
const mots = s => s.split(' ');
const code = l => String(l || '').split(/[-_]/)[0].toLowerCase();
const enc = encodeURIComponent;
class Refus extends Error { constructor(m, incertain = false) { super(m); this.incertain = incertain; } }
const CJK = t => [...t].filter(c => { const v = c.codePointAt(0); return v >= 0x3040 && v <= 0x30FF || v >= 0x3400 && v <= 0x9FFF || v >= 0xAC00 && v <= 0xD7AF; }).length;
const b64 = (s, nom) => { if (typeof s !== 'string' || !s) throw new Refus(T("%@ n'a pas renvoyé d'audio.", nom), true); const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const https = u => { try { return new URL(u).protocol === 'https:' ? u : ''; } catch { return ''; } };
const genre = g => /^f/i.test(g || '') ? 'f' : /^m/i.test(g || '') ? 'h' : '';
const taire = p => p.catch(() => null);

async function appel(s, chemin, { corps, brut, entetes = {}, paye = false } = {}) {
  const u = new URL('https://' + s.hote + chemin);
  if (u.host !== s.hote) throw new Refus(T('Adresse invalide.'));
  const o = { method: corps !== undefined || brut !== undefined ? 'POST' : 'GET', headers: { ...s.entetes(), ...entetes }, redirect: 'error', referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store' };
  if (corps !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(corps); }
  if (brut !== undefined) o.body = brut;
  for (let n = 0; ; n++) {
    let r;
    // Une connexion coupée en plein envoi : impossible de savoir si c'est facturé. On ne renvoie jamais.
    try { r = await fetch(u, o); } catch (e) { throw new Refus(T('Problème de connexion.'), paye && navigator.onLine); }
    if (r.ok) return r;
    const t = await r.text().catch(() => ''); let m = t.slice(0, 160);
    try { const j = JSON.parse(t); m = j.error?.message || j.detail?.message || j.message || j.errorMessage || j.err_msg || (typeof j.detail === 'string' ? j.detail : '') || m; } catch {}
    if (r.status === 429 && n < 3) { await new Promise(f => setTimeout(f, 2000 * 2 ** n)); continue; }
    if (r.status === 401 || r.status === 403 || r.status === 400 && /api key/i.test(m)) throw new Refus(T("%@ a refusé la clé. Vérifiez qu'elle est complète et autorisée.\n%@", s.nom, String(m).slice(0, 200)));
    if (r.status === 402) throw new Refus(T('Votre crédit %@ est épuisé.', s.nom));
    if (r.status === 429) throw new Refus(T('%@ demande de patienter : trop de demandes, ou limite atteinte.', s.nom));
    throw new Refus(T('%@ a refusé (%@) : %@', s.nom, r.status, String(m).slice(0, 250)), paye && r.status >= 500);
  }
}
const lireJ = async (s, c, o) => (await appel(s, c, o)).json();
const octets = async (s, c, o) => new Uint8Array(await (await appel(s, c, { ...o, paye: true })).arrayBuffer());
const payeJ = async (s, c, o) => { const r = await appel(s, c, { ...o, paye: true }); try { return await r.json(); } catch { throw new Refus(T('Réponse illisible du service.'), true); } };

const V = (id, nom, plus) => ({ id, nom: nom || id, detail: '', langue: '', autres: [], apercu: '', genre: '', modeles: [], ...plus });
const B = (id, nom, min, max, def, pas) => ({ id, nom, min, max, def, pas: pas || (max - min) / 100 });
const vit = (a, b) => B('vitesse', 'Vitesse', a, b, 1, 0.05);
const MP3 = 'Avec perte : MP3, léger', WAV = 'Sans perte : WAV', FLAC = 'Sans perte : FLAC';
// ElevenLabs, par l'API : crédits de l'abonnement divisés par ses caractères « v4 » (elevenlabs.io/pricing et /pricing/api, 11 décembre 2026).
const RAPPORTS = { starter: 30 / 75, creator: 121 / 275, pro: 600 / 1238, growing_business: 1800 / 3738, scale: 1800 / 3738, business: 6000 / 12375 };
const Eleven = t => ({ free: T('Gratuit'), growing_business: 'Scale', trial: T('Essai') })[t] || String(t).replace(/_\d.*$/, '').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());

const SERVICES = {
  elevenlabs: {
    nom: 'ElevenLabs', hote: 'api.elevenlabs.io', page: 'https://elevenlabs.io/app/developers/api-keys', famille: 'payant', unite: 'crédits', resume: 'Les voix les plus naturelles. Payé en crédits.',
    conseil: "Cliquez sur « Créer une clé ». Autorisez la synthèse vocale, et la lecture des voix, des modèles, de l'historique et du compte.",
    entetes() { return { 'xi-api-key': cle('elevenlabs') }; },
    pire: (t, m) => Math.ceil([...t].length * (m?.prix || 1)),
    boutons: [B('stabilite', 'Stabilité', 0, 1, .63), B('similarite', 'Similarité', 0, 1, .75), B('style', 'Style', 0, 1, 0), vit(.7, 1.2)],
    formats: [['', MP3], ['wav_24000', 'Sans perte : WAV 24 kHz'], ['wav_44100', 'Sans perte : WAV 44 kHz (formule Pro)'], ['mp3_44100_192', 'MP3 192, plus fin (formule Creator)']],
    async compte() {
      const j = await lireJ(this, '/v1/user/subscription'); if (!Number.isFinite(j.character_limit)) throw new Refus(T('Solde illisible.'));
      const d = []; const f = j.next_invoice;
      if (f?.next_payment_attempt_unix) d.push([T('Renouvellement'), jour(f.next_payment_attempt_unix * 1000)]);
      if (j.pending_change?.timestamp_seconds) d.push([T('Expire le'), jour(j.pending_change.timestamp_seconds * 1000)]);
      if (j.next_character_count_reset_unix) d.push([T('Crédits rechargés le'), jour(j.next_character_count_reset_unix * 1000)]);
      return { solde: j.character_limit - j.character_count, total: j.character_limit, formule: Eleven(j.tier), rapport: RAPPORTS[j.tier] ?? 1, details: d, retour: (j.next_character_count_reset_unix || 0) * 1000 };
    },
    async modeles() {
      const l = await lireJ(this, '/v1/models');
      return l.filter(m => m.can_do_text_to_speech !== false && /^[\w-]+$/.test(m.model_id)).map(m => { const p = m.model_rates?.character_cost_multiplier ?? 1, r = m.model_rates?.cost_discount_multiplier ?? 1; return { id: m.model_id, nom: m.name, prix: p * Math.max(1, r), probable: p * r, max: m.maximum_text_length_per_request || 5000, langues: (m.languages || []).map(x => x.language_id) }; })
        .sort((a, b) => (b.id === 'eleven_v4_turbo') - (a.id === 'eleven_v4_turbo'));
    },
    async voix() {
      const r = []; let suite = '';
      for (let i = 0; i < 10; i++) {
        // Si la clé n'a pas le droit « Voix », les voix standard se lisent sans clé, gratuitement.
        const j = await lireJ(this, '/v2/voices?page_size=100&include_custom_rates=false' + suite).catch(async e => {
          const p = r.length ? null : await taire(fetch('https://api.elevenlabs.io/v1/voices').then(x => x.json()));
          if (!p?.voices) throw e;
          return { voices: p.voices.filter(v => v.category === 'premade') };
        });
        for (const v of j.voices || []) if (/^\w+$/.test(v.voice_id)) r.push(V(v.voice_id, v.name, { detail: [v.labels?.gender, v.labels?.age, v.labels?.accent].filter(Boolean).join(', '), apercu: https(v.preview_url), origine: [v.labels?.language, ...(v.verified_languages || []).map(x => x.language)].filter(Boolean), genre: genre(v.labels?.gender) }));
        if (!j.has_more || !j.next_page_token) break; suite = '&next_page_token=' + enc(j.next_page_token);
      }
      return r;
    },
    // Crée une voix clonée sur le compte de cette clé. elevenlabs.io/docs/api-reference/voices/ivc/create
    async cloner(nom, fichier) {
      if (fichier.size > 10e6) throw new Refus(T('Ce fichier est trop gros : 10 Mo au maximum. Une ou deux minutes de voix suffisent.'));
      const f = new FormData(); f.append('name', nom); f.append('files', fichier, fichier.name || 'voix.mp3');
      let j; try { j = await payeJ(this, '/v1/voices/add', { brut: f }); }
      catch (e) {
        if (/instant.voice.cloning/i.test(e.message)) throw new Refus(T('Ce compte ElevenLabs ne permet pas de cloner une voix : il faut une formule payante, à partir de Starter.'));
        throw e.incertain ? new Refus(e.message + '\n' + T('Avant de recommencer, regardez sur le site ElevenLabs si la voix est déjà créée.')) : e;
      }
      if (!/^\w+$/.test(j.voice_id || '')) throw new Refus(T('Réponse illisible du service.'));
      return { id: j.voice_id, aVerifier: !!j.requires_verification };
    },
    // Les réglages de cette voix enregistrés sur le compte. Simple lecture : gratuit.
    async reglages(voix) {
      const j = await lireJ(this, `/v1/voices/${enc(voix)}/settings`), n = (x, d) => typeof x === 'number' ? x : d;
      return { boutons: { stabilite: n(j.stability, .5), similarite: n(j.similarity_boost, .75), style: n(j.style, 0), vitesse: n(j.speed, 1) }, renfort: j.use_speaker_boost !== false };
    },
    async parler(d) {
      const c = { text: d.texte, model_id: d.modele, voice_settings: { stability: d.r('stabilite', .63), similarity_boost: d.r('similarite', .75) } };
      if (d.r('style', 0) > 0) c.voice_settings.style = d.r('style', 0); if (d.vitesse !== 1) c.voice_settings.speed = d.vitesse;
      if (d.renfort === false) c.voice_settings.use_speaker_boost = false;
      if (d.connue && d.modele !== 'eleven_multilingual_v2') c.language_code = code(d.langue);
      const r = await appel(this, `/v1/text-to-speech/${enc(d.voix)}?output_format=${d.format || 'mp3_44100_128'}`, { corps: c, paye: true });
      return { son: new Uint8Array(await r.arrayBuffer()), cout: parseInt(r.headers.get('character-cost')) || null };
    }
  },
  cartesia: {
    nom: 'Cartesia', hote: 'api.cartesia.ai', page: 'https://play.cartesia.ai/keys', famille: 'payant', unite: 'crédits', resume: '37 langues, voix rapides et vivantes.', exigeCredit: true,
    langues: mots('en de es fr ja pt zh hi ko it nl pl ru sv tr tl bg ro ar cs el fi hr ms sk da ta uk hu no vi bn th he ka id te gu kn ml mr pa or ur'),
    entetes() { return { Authorization: 'Bearer ' + cle('cartesia'), 'Cartesia-Version': '2026-08-14' }; },
    pire: t => { const n = [...t].length; return n + Math.floor(n / 10) + 10; }, boutons: [vit(.6, 1.5), B('volume', 'Volume', .5, 2, 1)], formats: [['', MP3], ['wav', WAV]],
    async compte() { if (/^sk_car_admin/.test(cle('cartesia'))) throw new Refus(T("C'est une clé administrateur : elle ne peut pas faire d'audio. Mettez ici une clé normale, et celle-ci dans Compteur.")); await lireJ(this, '/voices?limit=1'); return {}; },
    async modeles() { return [{ id: 'sonic-3.6', nom: 'Sonic 3.6', max: 5000, langues: this.langues }]; },
    async voix() {
      const r = []; let suite = '';
      for (let i = 0; i < 12; i++) {
        const j = await lireJ(this, '/voices?limit=100&expand%5B%5D=preview_file_url' + suite), l = j.data || [];
        for (const v of l) r.push(V(v.id, v.name, { detail: (v.tagline || v.description || '').slice(0, 60), langue: v.language || '', apercu: https(v.preview_file_url), genre: genre(v.gender) }));
        if (!j.has_more || !l.length) break; suite = '&starting_after=' + enc(l.at(-1).id);
      }
      return r;
    },
    async extrait(v) {
      const u = new URL(v.apercu), o = { referrerPolicy: 'no-referrer', credentials: 'omit' };
      if (/(^|\.)cartesia\.ai$/.test(u.host)) o.headers = this.entetes();
      const r = await fetch(u, o); if (!r.ok) throw new Refus(T('Extrait indisponible pour cette voix.')); return new Uint8Array(await r.arrayBuffer());
    },
    async parler(d) {
      const c = { model_id: d.modele, transcript: d.texte, voice: d.voix, output_format: d.format === 'wav' ? { container: 'wav', encoding: 'pcm_s16le', sample_rate: 44100 } : { container: 'mp3', sample_rate: 44100, bit_rate: 128000 }, generation_config: { speed: d.vitesse, volume: d.r('volume', 1) } };
      if (d.connue) c.language = code(d.langue);
      return { son: await octets(this, '/tts/bytes', { corps: c }) };
    }
  },
  google: {
    nom: 'Google Gemini', hote: 'generativelanguage.googleapis.com', page: 'https://aistudio.google.com/api-keys', famille: 'gratuit', unite: 'caractères', resume: 'Plus de 100 langues, avec un palier gratuit.',
    entetes() { return { 'x-goog-api-key': cle('google') }; }, boutons: [], formats: [['', WAV]],
    async compte() { await lireJ(this, '/v1beta/models?pageSize=1'); return {}; },
    async modeles() { return [{ id: 'gemini-3.8-flash-lite-tts', nom: 'Gemini 3.8 Flash-Lite', max: 5000, rang: 16 }, { id: 'gemini-3.8-flash-tts', nom: 'Gemini 3.8 Flash', max: 5000, rang: 23 }]; },
    async voix() { return mots('Zephyr Puck Charon Kore Fenrir Leda Orus Aoede Callirrhoe Autonoe Enceladus Iapetus Umbriel Algieba Despina Erinome Algenib Rasalgethi Laomedeia Achernar Alnilam Schedar Gacrux Pulcherrima Achird Zubenelgenubi Vindemiatrix Sadachbia Sadaltager Sulafat').sort().map(n => V(n, n)); },
    async parler(d) {
      const j = await payeJ(this, '/v1beta/interactions', { corps: { model: d.modele, input: [{ type: 'user_input', content: [{ type: 'text', text: d.texte, ...(d.jeu ? { annotations: [{ type: 'speech_metadata', style: d.jeu }] } : {}) }] }], response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: d.voix }] } } });
      const l = (j.steps || []).filter(x => x.type === 'model_output').flatMap(x => x.content || []).filter(x => x.type === 'audio' && x.data);
      return { son: b64(l.at(-1)?.data, this.nom) };
    }
  },
  googlecloud: {
    nom: 'Google Cloud', hote: 'texttospeech.googleapis.com', page: 'https://console.cloud.google.com/apis/credentials', famille: 'gratuit', unite: 'caractères', resume: "Jusqu'à 4 millions de caractères gratuits.",
    conseil: "Activez d'abord « Cloud Text-to-Speech API » dans votre projet, puis « Créer des identifiants », « Clé API ».",
    gammes: [['Chirp3-HD', 'Chirp 3 HD', 30], ['Neural2', 'Neural2', 16], ['Wavenet', 'WaveNet', 4], ['Standard', 'Standard', 4], ['Studio', 'Studio', 160]],
    entetes() { return { 'x-goog-api-key': cle('googlecloud') }; }, boutons: [vit(.25, 2), B('hauteur', 'Hauteur', -20, 20, 0, 1), B('volume', 'Volume', -16, 16, 0, 1)], formats: [['', MP3], ['LINEAR16', WAV]],
    async compte() { await this.voix(); return {}; },
    async modeles() { return this.gammes.map(([id, nom, rang]) => ({ id, nom, rang, max: 4000, octets: true })); },
    async voix() {
      const j = await lireJ(this, '/v1/voices');
      return (j.voices || []).flatMap(v => { const g = this.gammes.find(x => v.name.includes('-' + x[0] + '-')); return g ? [V(v.name, g[0] + ' ' + v.name.split('-' + g[0] + '-').at(-1), { detail: v.languageCodes[0], langue: v.languageCodes[0], autres: v.languageCodes.slice(1), genre: genre(v.ssmlGender), modeles: [g[0]] })] : []; });
    },
    async parler(d) {
      const a = { audioEncoding: d.format || 'MP3' }; if (d.vitesse !== 1) a.speakingRate = d.vitesse; if (d.r('hauteur', 0)) a.pitch = d.r('hauteur', 0); if (d.r('volume', 0)) a.volumeGainDb = d.r('volume', 0);
      const j = await payeJ(this, '/v1/text:synthesize', { corps: { input: { text: d.texte }, voice: { languageCode: d.voix.split('-').slice(0, 2).join('-'), name: d.voix }, audioConfig: a } });
      return { son: b64(j.audioContent, this.nom) };
    }
  },
  microsoft: {
    nom: 'Microsoft Azure', page: 'https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeechServices', famille: 'gratuit', unite: 'caractères', resume: '500 000 caractères gratuits.', region: true,
    conseil: "Créez une ressource « Speech », puis ouvrez « Clés et point de terminaison ». Copiez la clé et notez la région.",
    get hote() { const g = reg('microsoft').region; if (!/^[a-z0-9]{3,30}$/.test(g || '')) throw new Refus(T('Indiquez votre région Azure, par exemple « westeurope ».')); return g + '.tts.speech.microsoft.com'; },
    entetes() { return { 'Ocp-Apim-Subscription-Key': cle('microsoft') }; },
    pire: t => [...t].length + CJK(t), boutons: [vit(.5, 2), B('hauteur', 'Hauteur', -50, 50, 0, 1)], formats: [['', MP3], ['audio-48khz-192kbitrate-mono-mp3', 'MP3 192, plus fin'], ['riff-48khz-16bit-mono-pcm', WAV]],
    async compte() { await this.voix(); return {}; },
    async modeles() { return [{ id: 'neural', nom: T('Voix neuronales'), max: 6000 }]; },
    async voix() { return (await lireJ(this, '/cognitiveservices/voices/list')).map(v => V(v.ShortName, v.LocalName, { detail: [v.Gender, v.Locale].join(', '), langue: v.Locale, genre: genre(v.Gender) })); },
    async parler(d) {
      const x = d.texte.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), p = (n, v) => { v = Math.round(v); return v ? ` ${n}='${v > 0 ? '+' : ''}${v}%'` : ''; };
      if (!/^[\w-]+$/.test(d.voix)) throw new Refus(T("Choisissez une voix. Rien n'a été dépensé."));
      const pr = p('rate', (d.vitesse - 1) * 100) + p('pitch', d.r('hauteur', 0));
      // Voix off : un style de jeu (mstts:express-as). Une voix qui ne connaît pas ce style l'ignore.
      const [st, force] = String(d.jeu || '').split('|'), jeu = /^[\w-]+$/.test(st || '') ? ` style='${st}'${+force ? ` styledegree='${Math.min(2, Math.max(.01, +force))}'` : ''}` : '';
      let c = pr ? `<prosody${pr}>${x}</prosody>` : x; if (jeu) c = `<mstts:express-as${jeu}>${c}</mstts:express-as>`;
      return { son: await octets(this, '/cognitiveservices/v1', { brut: `<speak version='1.0'${jeu ? " xmlns='http://www.w3.org/2001/10/synthesis' xmlns:mstts='https://www.w3.org/2001/mstts'" : ''} xml:lang='${d.voix.split('-').slice(0, 2).join('-')}'><voice name='${d.voix}'>${c}</voice></speak>`, entetes: { 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': d.format || 'audio-24khz-96kbitrate-mono-mp3' } }) };
    }
  },
  inworld: {
    nom: 'Inworld', hote: 'api.inworld.ai', page: 'https://platform.inworld.ai/api-keys', famille: 'gratuit', unite: 'caractères', resume: 'Près de 500 langues, formule gratuite.', conseil: 'Créez une clé, puis copiez la version « Basic (Base64) ».',
    langues: mots('ar zh nl en fr de he hi it ja ko pl pt ru es af sq am hy as az eu be bn bg my yue ca ceb hr cs da et fil fi gl ka el gu ht hu is id jv kn kk lo lv lt lb mk mg ms ml mr mn ne uz nb or ps fa pa ro sr sd si sk sl sw sv ta te th tr uk ur vi cy'),
    entetes() { return { Authorization: 'Basic ' + cle('inworld') }; }, boutons: [vit(.5, 1.5)], formats: [['', MP3], ['LINEAR16', WAV]],
    async compte() { await lireJ(this, '/voices/v1/voices?pageSize=1'); return {}; },
    async modeles() { return [['inworld-tts-2-flash', 'Inworld TTS 2 Flash', 15], ['inworld-tts-2', 'Inworld TTS 2', 25]].map(([id, nom, rang]) => ({ id, nom, rang, max: 2000, langues: this.langues })); },
    async voix() { const j = await lireJ(this, '/voices/v1/voices?pageSize=2000'); return (j.voices || []).map(v => V(v.voiceId, v.displayName, { detail: [nomLangue(v.languageCode), ...(v.tags || []).slice(0, 3)].join(', '), origine: v.languageCode || '', genre: genre(v.gender) })); },
    async extrait(v, m) { return b64((await lireJ(this, `/tts/v1/voice:preview?voice_id=${enc(v.id)}&model_id=${enc(m)}`)).audioContent, this.nom); },
    async parler(d) { const j = await payeJ(this, '/tts/v1/voice', { corps: { text: d.texte, voiceId: d.voix, modelId: d.modele, language: d.langue, audioConfig: { audioEncoding: d.format || 'MP3', speakingRate: d.vitesse } } }); return { son: b64(j.audioContent, this.nom), cout: j.usage?.processedCharactersCount }; }
  },
  minimax: {
    nom: 'MiniMax', hote: 'api.minimax.io', page: 'https://platform.minimax.io/console/keys', famille: 'payant', unite: 'caractères', resume: '40 langues, voix très expressives.',
    noms: { zh: 'Chinese', yue: 'Chinese,Yue', en: 'English', ar: 'Arabic', ru: 'Russian', es: 'Spanish', fr: 'French', pt: 'Portuguese', de: 'German', tr: 'Turkish', nl: 'Dutch', uk: 'Ukrainian', vi: 'Vietnamese', id: 'Indonesian', ja: 'Japanese', it: 'Italian', ko: 'Korean', th: 'Thai', pl: 'Polish', ro: 'Romanian', el: 'Greek', cs: 'Czech', fi: 'Finnish', hi: 'Hindi', bg: 'Bulgarian', da: 'Danish', he: 'Hebrew', ms: 'Malay', fa: 'Persian', sk: 'Slovak', sv: 'Swedish', hr: 'Croatian', fil: 'Filipino', hu: 'Hungarian', no: 'Norwegian', sl: 'Slovenian', ca: 'Catalan', ta: 'Tamil', af: 'Afrikaans' },
    get langues() { return Object.keys(this.noms); },
    entetes() { return { Authorization: 'Bearer ' + cle('minimax') }; },
    pire: t => [...t].length + CJK(t), boutons: [vit(.5, 2), B('hauteur', 'Hauteur', -12, 12, 0, 1), B('volume', 'Volume', .1, 10, 1)], formats: [['', MP3], ['flac', FLAC]],
    verifier(j, paye) { const b = j.base_resp || {}; if (!b.status_code) return j; if ([1004, 2049].includes(b.status_code)) throw new Refus(T("%@ a refusé la clé. Vérifiez qu'elle est complète et autorisée.\n%@", this.nom, '')); if (b.status_code === 1008) throw new Refus(T('Votre crédit %@ est épuisé.', this.nom)); throw new Refus(T('MiniMax a refusé (%@) : %@', b.status_code, b.status_msg || ''), paye && [1000, 1001].includes(b.status_code)); },
    async compte() { await this.voix(); return {}; },
    async modeles() { return [['speech-2.8-turbo', 'Speech 2.8 Turbo', 60], ['speech-2.8-hd', 'Speech 2.8 HD', 100]].map(([id, nom, rang]) => ({ id, nom, rang, max: 9000, langues: this.langues })); },
    async voix() { const j = this.verifier(await lireJ(this, '/v1/get_voice', { corps: { voice_type: 'all' } })), ici = this.noms[code(etat.langue)] || '?'; return ['system_voice', 'voice_cloning', 'voice_generation'].flatMap(c => (j[c] || []).map(v => V(v.voice_id, v.voice_name, { detail: (v.description?.[0] || '').slice(0, 60), langue: v.voice_id.startsWith(ici) ? etat.langue : '', dernier: !v.voice_id.startsWith(ici), genre: /emale|oman/.test(v.voice_id) ? 'f' : /ale/.test(v.voice_id) ? 'h' : '' }))); },
    async parler(d) {
      const j = this.verifier(await payeJ(this, '/v1/t2a_v2', { corps: { model: d.modele, text: d.texte, stream: false, output_format: 'hex', language_boost: this.noms[code(d.langue)] || 'auto', voice_setting: { voice_id: d.voix, speed: d.vitesse, vol: d.r('volume', 1), pitch: Math.round(d.r('hauteur', 0)) }, audio_setting: { sample_rate: 32000, bitrate: 128000, format: d.format || 'mp3', channel: 1 } } }), true);
      const h = j.data?.audio; if (!h || h.length % 2 || /[^0-9a-f]/i.test(h)) throw new Refus(T("%@ n'a pas renvoyé d'audio.", this.nom), true);
      const u = new Uint8Array(h.length / 2); for (let i = 0; i < u.length; i++) u[i] = parseInt(h.substr(i * 2, 2), 16); return { son: u, cout: j.extra_info?.usage_characters };
    }
  },
  speechify: {
    nom: 'Speechify', hote: 'api.speechify.ai', page: 'https://platform.speechify.ai', famille: 'payant', unite: 'caractères', resume: '48 langues, voix de livres audio.',
    langues: mots('ar be bn bs my ca zh hr cs da nl en fi fr ka de el gu he hi hu id it ja kk ko la ms mr no fa pl pt ro ru sr sk sl es sv tl ta te th tr uk ur vi'),
    entetes() { return { Authorization: 'Bearer ' + cle('speechify') }; }, boutons: [], formats: [['', MP3], ['wav', WAV]],
    async compte() { const j = await taire(lireJ(this, '/v1/workspaces/current/balance')); if (!j) { await lireJ(this, '/v1/voices?limit=1'); return {}; } return { details: j.available_usd != null ? [[T('Crédit restant'), argent(j.available_usd)]] : [] }; },
    async modeles() { return [{ id: 'simba-3.5', nom: 'Simba 3.5', max: 2000, langues: this.langues }]; },
    async voix() { const r = []; let s = ''; for (let i = 0; i < 12; i++) { const j = await lireJ(this, '/v1/voices?limit=200' + s); for (const v of j.voices || j.data || []) r.push(V(v.id, v.display_name, { detail: v.locale, langue: v.locale, apercu: https(v.preview_audio), genre: genre(v.gender) })); if (!j.has_more || !j.next_cursor) break; s = '&cursor=' + enc(j.next_cursor); } return r; },
    async parler(d) { const j = await payeJ(this, '/v1/audio/speech', { corps: { input: d.texte, voice_id: d.voix, model: d.modele, audio_format: d.format || 'mp3' } }); return { son: b64(j.audio_data, this.nom), cout: j.billable_characters_count }; }
  },
  fish: {
    nom: 'Fish Audio', hote: 'api.fish.audio', page: 'https://fish.audio/app/api-keys/', famille: 'gratuit', unite: 'octets', resume: '68 langues, un modèle gratuit.',
    langues: mots('en ja de ko es ru ar fr pt hi zh bn tr id vi th el pl nl it cs az sr hr bs sq he fa ur da ta sv te uk ml ca ne mr pa cy am kn or tl gu ro fi yue no sk ms hu lt lv gl jv uz hy bg mk eu sl ug et km si mi as my la'),
    entetes() { return { Authorization: 'Bearer ' + cle('fish') }; }, pire: t => new TextEncoder().encode(t).length,
    gratuit: m => m === 's3-pro-free', boutons: [vit(.5, 2), B('temperature', 'Température', 0, 1, .7), B('topp', 'Top P', 0, 1, .7), B('volume', 'Volume', -20, 20, 0, 1)], formats: [['', MP3], ['wav', WAV]],
    async compte() { const j = await lireJ(this, '/wallet/self/api-credit'), v = j.available_credit ?? j.credit; return { details: v != null ? [[T('Crédit restant'), argent(v)]] : [] }; },
    async modeles() { return [['s3-pro-free', 'S3 Pro gratuit', 0], ['s3-pro', 'S3 Pro', 15], ['drama-3', 'Drama 3', 50]].map(([id, nom, rang]) => ({ id, nom, rang, max: 5000, langues: this.langues })); },
    async voix() { const r = []; for (const f of ['&self=true', '&language=' + enc(code(etat.langue))]) for (const v of (await lireJ(this, '/model?page_size=100' + f)).items || []) if (!r.some(x => x.id === v._id)) r.push(V(v._id, v.title, { detail: (v.description || '').slice(0, 60), langue: f.includes('self') ? '' : v.languages?.[0] || '', autres: v.languages || [], apercu: https(v.samples?.[0]?.audio) })); return r; },
    async parler(d) { const c = { text: d.texte, reference_id: d.voix, format: d.format || 'mp3', mp3_bitrate: 128, temperature: d.r('temperature', .7), top_p: d.r('topp', .7), prosody: { speed: d.vitesse, volume: d.r('volume', 0) } }; if (d.connue) c.language = code(d.langue); return { son: await octets(this, '/v1/tts', { corps: c, entetes: { model: d.modele } }) }; }
  },
  murf: {
    nom: 'Murf', hote: 'api.murf.ai', page: 'https://murf.ai/api/api-keys', famille: 'payant', unite: 'caractères', resume: 'Voix de studio pour la narration.',
    entetes() { return { 'api-key': cle('murf') }; }, boutons: [B('vitesse', 'Vitesse', -50, 50, 0, 1), B('hauteur', 'Hauteur', -50, 50, 0, 1), B('variation', 'Variation', 0, 5, 1, 1)], formats: [['', MP3], ['WAV', WAV], ['FLAC', FLAC]],
    async compte() { await lireJ(this, '/v1/speech/voices?model=gen3'); return {}; },
    async modeles() { return [{ id: 'GEN3', nom: 'Murf Gen 3', max: 3000 }]; },
    async voix() { return (await lireJ(this, '/v1/speech/voices?model=gen3')).flatMap(v => { const s = v.supportedLocales || {}, k = Object.keys(s).sort(); return (k.length ? k : [v.locale || '']).map(l => V(v.voiceId + '|' + l, v.displayName, { detail: s[l]?.detail || l, langue: l, genre: genre(v.gender) })); }); },
    async parler(d) { const [id, l] = d.voix.split('|'), c = { text: d.texte, voiceId: id, format: d.format || 'MP3', modelVersion: d.modele, encodeAsBase64: true, rate: Math.round(d.r('vitesse', 0)), pitch: Math.round(d.r('hauteur', 0)), variation: Math.round(d.r('variation', 1)) }; if (l) c.locale = l; const j = await payeJ(this, '/v1/speech/generate', { corps: c }); return { son: b64(j.encodedAudio, this.nom) }; }
  },
  deepgram: {
    nom: 'Deepgram', hote: 'api.deepgram.com', page: 'https://console.deepgram.com', famille: 'payant', unite: 'caractères', resume: '7 langues. 200 $ offerts au départ.', conseil: 'Ouvrez « API Keys », créez une clé et copiez-la.', langues: ['en', 'es', 'de', 'fr', 'it', 'nl', 'ja'],
    noms: mots('agathe-fr hector-fr agustina-es alvaro-es antonia-es aquila-es carina-es celeste-es diana-es estrella-es gloria-es javier-es luciano-es nestor-es olivia-es selena-es silvia-es sirio-es valerio-es aurelia-de elara-de fabian-de julius-de kara-de lara-de viktoria-de beatrix-nl cornelia-nl daphne-nl hestia-nl lars-nl leda-nl rhea-nl roman-nl sander-nl cesare-it cinzia-it demetra-it dionisio-it elio-it flavio-it livia-it maia-it melia-it ama-ja ebisu-ja fujin-ja izanami-ja uzume-ja amalthea-en andromeda-en apollo-en arcas-en aries-en asteria-en athena-en atlas-en aurora-en callista-en cora-en cordelia-en delia-en draco-en electra-en harmonia-en helena-en hera-en hermes-en hyperion-en iris-en janus-en juno-en jupiter-en luna-en mars-en minerva-en neptune-en odysseus-en ophelia-en orion-en orpheus-en pandora-en phoebe-en pluto-en saturn-en selene-en thalia-en theia-en vesta-en zeus-en'),
    entetes() { return { Authorization: 'Token ' + cle('deepgram') }; }, boutons: [vit(.7, 1.5)], formats: [['', MP3], ['wav', WAV]],
    async compte() { const j = await lireJ(this, '/v1/projects'), p = j.projects?.[0]?.project_id, b = p && await taire(lireJ(this, `/v1/projects/${enc(p)}/balances`)); return { details: b?.balances ? [[T('Crédit restant'), argent(b.balances.reduce((s, x) => s + (x.amount || 0), 0))]] : [] }; },
    async modeles() { return [{ id: 'aura-2', nom: 'Aura 2', max: 2000, langues: this.langues }]; },
    async voix() { return this.noms.map(n => { const [a, l] = n.split('-'); return V('aura-2-' + n, a[0].toUpperCase() + a.slice(1), { detail: nomLangue(l), langue: l }); }); },
    async parler(d) { const r = await appel(this, `/v1/speak?model=${enc(d.voix)}&encoding=${d.format === 'wav' ? 'linear16&container=wav' : 'mp3'}${d.vitesse === 1 ? '' : '&speed=' + d.vitesse}`, { corps: { text: d.texte }, paye: true }); return { son: new Uint8Array(await r.arrayBuffer()), cout: parseInt(r.headers.get('dg-char-count')) || null }; }
  },
  mistral: {
    nom: 'Mistral', hote: 'api.mistral.ai', page: 'https://console.mistral.ai/api-keys', famille: 'payant', unite: 'caractères', resume: '36 langues, service français.',
    langues: mots('ar bg ca zh hr cs da nl en tl fi fr de el hi hu is id it ja ko lv lb no pl pt ro ru sk sl es sv ta th tr uk ur vi'),
    entetes() { return { Authorization: 'Bearer ' + cle('mistral') }; }, boutons: [], formats: [['', MP3], ['wav', WAV], ['flac', FLAC]],
    async compte() { await lireJ(this, '/v2/audio/voices?page_size=1'); return {}; },
    async modeles() { return [{ id: 'voxtral-mini-tts-3-0', nom: 'Voxtral TTS', max: 5000, langues: this.langues }]; },
    officiels: { Sheila: 'English-American-Sheila.mp3', Margaret: 'English-American-Margaret.m4a', Rob: 'English-American-Rob.m4a', James: 'English-American-James.m4a', Mary: 'English-British-Mary.m4a', Sky: 'English-British-Sky.mp3', David: 'English-British-David.m4a', Harriet: 'English-British-Harriet.m4a', Fred: 'English-British-Fred.m4a', Hugo: 'English-British-Hugo.m4a', Howard: 'English-British-Howard.m4a', Marie: 'French-France-Marie.m4a', Manon: 'French-France-Manon.m4a', Lea: 'French-France-Lea.m4a', Camille: 'French-France-Camille.mp3', Elena: 'Spanish-Spain-Elena.mp3', Heidi: 'German-German-Heidi.mp3', Lorenzo: 'Italian-default-Lorenzo.mp3', Gabriela: 'Portuguese-Brazilian-Gabriela.mp3', Maryam: 'Arabic-default.m4a', Jordi: 'Catalan-default-Jordi.mp3', Ananya: 'Hindi-default-Ananya.mp3', Himanshu: 'Hindi-default-Himanshu.m4a', Olivia: 'Hungarian-default.m4a', Haruto: 'Japanese-default-Haruto.mp3', Sung: 'Korean-default-Sung.m4a', Jin: 'Korean-default-Jin.mp3', Lotte: 'Dutch-default-Lotte.mp3', Lars: 'Norwegian-default-Lars.mp3', Leon: 'Polish-default.m4a', Irina: 'Romanian-default-Irina.m4a', Tatiana: 'Russian-default.m4a', Oran: 'Turkish-default-Oran.mp3', Taras: 'Ukrainian-default-Taras.mp3', Huong: 'Vietnamese-default-Huong.mp3', Mei: 'Chinese-Beijing-Mei.mp3' },
    async voix() { const r = []; let s = ''; for (let i = 0; i < 12; i++) { const j = await lireJ(this, '/v2/audio/voices?page_size=100' + s); for (const v of j.data || j.items || j.voices || []) { const l = (v.languages || []).map(x => x.replace('_', '-')); const u = v.type !== 'custom' && Object.hasOwn(this.officiels, v.name) ? 'https://docs.mistral.ai/audio/voxtral-3/voices/' + this.officiels[v.name] : ''; r.push(V(v.slug || v.id, v.name, { apercu: u, detail: l.slice(0, 4).map(x => nomLangue(code(x))).join(', '), langue: l[0] || '', autres: l.slice(1), genre: genre(v.gender) })); } if (!j.next_page_token) break; s = '&page_token=' + enc(j.next_page_token); } return r; },
    async extrait(v) { const u = new Uint8Array(await (await appel(this, `/v1/audio/voices/${enc(v.id)}/sample`)).arrayBuffer()); return u[0] === 34 ? b64(JSON.parse(new TextDecoder().decode(u)).split('base64,').at(-1), this.nom) : u; },
    async parler(d) { const j = await payeJ(this, '/v1/audio/speech', { corps: { model: d.modele, input: d.texte, voice_id: d.voix, response_format: d.format || 'mp3' } }); return { son: b64(j.audio_data, this.nom) }; }
  }
};
for (const [id, s] of Object.entries(SERVICES)) { s.id = id; s.pire ||= t => Math.max([...t].length, t.length); s.conseil ||= 'Cliquez sur le bouton qui crée une clé, puis copiez-la.'; }
