'use strict';
// Dec Studio Audio Vidéo (créé par Decassan Nikaise) pour Windows : la version Web dans une vraie fenêtre, avec les mises à jour.
const { app, BrowserWindow, Menu, dialog, net, protocol, session, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');

const ACCUEIL = 'app://kacou/index.html', WEB = path.join(__dirname, 'web'), ESSAI = process.env.KACOU_ESSAI || '';
// Le nom a changé (Kacou Audio → Dec Audio Studio) : les textes, les clés et les réglages restent dans l'ancien dossier.
app.setPath('userData', path.join(app.getPath('appData'), 'Kacou Audio'));
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

const MOTS = {
  fr: { neuf: 'Une nouvelle version de Dec Studio Audio Vidéo est prête : %', garde: 'Vos textes, vos audios et vos réglages sont gardés.', oui: 'Installer', non: 'Plus tard', encours: 'Un enregistrement est en cours', perdu: "Si vous quittez, l'audio en cours peut être payé sans être rangé.", rester: 'Rester', quitter: 'Quitter', copier: 'Copier', coller: 'Coller', couper: 'Couper', tout: 'Tout sélectionner', echec: "La mise à jour n'a pas pu s'installer. Réessayez plus tard." },
  en: { neuf: 'A new version of Dec Studio Audio Vidéo is ready: %', garde: 'Your texts, audio files and settings are kept.', oui: 'Install', non: 'Later', encours: 'A recording is in progress', perdu: 'If you quit, the current audio may be paid for without being saved.', rester: 'Stay', quitter: 'Quit', copier: 'Copy', coller: 'Paste', couper: 'Cut', tout: 'Select all', echec: 'The update could not be installed. Try again later.' },
  es: { neuf: 'Hay una nueva versión de Dec Studio Audio Vidéo: %', garde: 'Sus textos, audios y ajustes se conservan.', oui: 'Instalar', non: 'Más tarde', encours: 'Hay una grabación en curso', perdu: 'Si sale, el audio en curso puede cobrarse sin guardarse.', rester: 'Quedarse', quitter: 'Salir', copier: 'Copiar', coller: 'Pegar', couper: 'Cortar', tout: 'Seleccionar todo', echec: 'No se pudo instalar la actualización. Inténtelo más tarde.' },
  pt: { neuf: 'Há uma nova versão do Dec Studio Audio Vidéo: %', garde: 'Seus textos, áudios e ajustes são guardados.', oui: 'Instalar', non: 'Mais tarde', encours: 'Há uma gravação em andamento', perdu: 'Se sair, o áudio atual pode ser cobrado sem ser guardado.', rester: 'Ficar', quitter: 'Sair', copier: 'Copiar', coller: 'Colar', couper: 'Recortar', tout: 'Selecionar tudo', echec: 'Não foi possível instalar a atualização. Tente mais tarde.' }
};
let fenetre = null, langue = '', bilan = { version: app.getVersion(), erreurs: [], maj: [] };
const M = k => (MOTS[langue] || MOTS[app.getLocale().slice(0, 2)] || MOTS.en)[k];
const page = js => fenetre && !fenetre.isDestroyed() ? fenetre.webContents.executeJavaScript(js).catch(() => null) : Promise.resolve(null);
const noter = () => { if (ESSAI) fs.writeFileSync(ESSAI, JSON.stringify(bilan, null, 1)); };
const libre = (dir, nom) => { const { name, ext } = path.parse(nom); let p = path.join(dir, nom); for (let i = 2; fs.existsSync(p); i++) p = path.join(dir, `${name} (${i})${ext}`); return p; };
const dehors = u => { try { if (new URL(u).protocol === 'https:') shell.openExternal(u); } catch {} };

function ouvrir() {
  fenetre = new BrowserWindow({ width: 1240, height: 860, minWidth: 420, minHeight: 560, backgroundColor: '#161618', title: 'Dec Studio Audio Vidéo', autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  const w = fenetre.webContents;
  w.setWindowOpenHandler(({ url }) => { dehors(url); return { action: 'deny' }; });
  w.on('will-navigate', (e, u) => { if (!u.startsWith('app://kacou/')) { e.preventDefault(); dehors(u); } });
  w.on('will-prevent-unload', e => { if (dialog.showMessageBoxSync(fenetre, { type: 'warning', message: M('encours'), detail: M('perdu'), buttons: [M('rester'), M('quitter')], defaultId: 0, cancelId: 0 }) === 1) e.preventDefault(); });
  w.on('context-menu', (e, p) => { const l = []; if (p.isEditable) l.push({ role: 'cut', label: M('couper') }); if (p.selectionText) l.push({ role: 'copy', label: M('copier') }); if (p.isEditable) l.push({ role: 'paste', label: M('coller') }, { role: 'selectAll', label: M('tout') }); if (l.length) Menu.buildFromTemplate(l).popup({ window: fenetre }); });
  w.on('console-message', e => { if (e.level === 'error') bilan.erreurs.push(e.message); });
  w.on('did-finish-load', async () => { langue = String(await page('lng()') || '').slice(0, 2); });
  fenetre.on('closed', () => { fenetre = null; });
  fenetre.loadURL(ACCUEIL);
}

// Les audios arrivent dans Musique, dossier Dec Audio Studio, et le dossier s'ouvre.
// Les images et les vidéos de l'espace à part vont dans Images et Vidéos, pour ne pas les mélanger aux audios.
const rangement = nom => /\.(png|jpe?g|webp)$/i.test(nom) ? 'pictures' : /\.(mp4|webm|mov)$/i.test(nom) ? 'videos' : 'music';
function rangements() {
  let montre = null;
  session.defaultSession.on('will-download', (e, d) => {
    const r = rangement(d.getFilename()), dir = path.join(app.getPath(r), r === 'music' ? 'Dec Audio Studio' : 'Dec Studio Audio Vidéo'); fs.mkdirSync(dir, { recursive: true });
    const p = libre(dir, path.basename(d.getFilename())); d.setSavePath(p);
    d.once('done', (x, etat) => { if (etat !== 'completed') return; bilan.fichier = p; clearTimeout(montre); if (!ESSAI) montre = setTimeout(() => shell.showItemInFolder(p), 800); });
  });
}

// Les mises à jour : un message, et rien ne s'installe sans accord.
let refusee = '', demande = false;
function misesAJour() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = false; autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on('error', e => { bilan.maj.push('erreur : ' + e.message); noter(); });
  autoUpdater.on('update-not-available', i => { bilan.maj.push('à jour : ' + i.version); noter(); });
  autoUpdater.on('update-available', async i => {
    bilan.maj.push('nouvelle : ' + i.version); noter();
    if (demande || refusee === i.version) return; demande = true;
    try {
      while (await page('vivant.occupe')) await new Promise(f => setTimeout(f, 15000));      // jamais pendant un enregistrement
      if (!fenetre) return;
      if (!ESSAI) { const { response } = await dialog.showMessageBox(fenetre, { type: 'info', message: M('neuf').replace('%', i.version), detail: M('garde'), buttons: [M('oui'), M('non')], defaultId: 0, cancelId: 1 }); if (response !== 0) { refusee = i.version; return; } }
      await autoUpdater.downloadUpdate(); bilan.maj.push('téléchargée'); noter();
      fenetre?.setProgressBar(-1);
      while (await page('vivant.occupe')) await new Promise(f => setTimeout(f, 15000));
      autoUpdater.quitAndInstall(!!ESSAI, true);
    } catch (e) { fenetre?.setProgressBar(-1); bilan.maj.push('échec : ' + e.message); noter(); if (fenetre && !ESSAI) dialog.showMessageBox(fenetre, { type: 'warning', message: M('echec') }); } finally { demande = false; }
  });
  autoUpdater.on('download-progress', p => fenetre?.setProgressBar(p.percent / 100));
  const voir = () => autoUpdater.checkForUpdates().catch(() => {});
  voir(); setInterval(voir, 6 * 3600e3);
}

// Un contrôle automatique, sur la machine qui fabrique l'installateur : il écrit un bilan et ferme.
async function essai() {
  await new Promise(f => setTimeout(f, 5000));
  bilan.titre = await page('document.title');
  bilan.pages = await page(`(async () => { const r = {}; for (const p of ['studio', 'texte', 'voix', 'compteur', 'guide']) { aller(p); await new Promise(f => setTimeout(f, 400)); r[p] = document.querySelector('main').innerText.length; } return r; })()`);
  bilan.guide = await page(`document.querySelectorAll('.chap').length`);
  bilan.installer = await page(`document.querySelectorAll('a[href*="releases"]').length`);
  bilan.garde = await page(`(async () => { localStorage.setItem('essai', '1'); await audios.mettre('essai', { octets: new Uint8Array([1, 2, 3]), ext: 'mp3' }); const a = await audios.lire('essai'); await audios.ote('essai'); return localStorage.getItem('essai') === '1' && a.octets.length === 3; })()`);
  bilan.voix = await page(`fetch('matthaus.mp3').then(async r => r.ok && equipeLa ? (await r.blob()).size : 0)`);
  bilan.word = await page(`typeof DecompressionStream`);
  bilan.reseau = await page(`fetch('https://api.elevenlabs.io/v1/models', { headers: { 'xi-api-key': 'essai' } }).then(r => r.status, e => String(e))`);
  await page(`telecharger(new Blob(['ID3']), 'Essai.mp3'); 1`);
  await new Promise(f => setTimeout(f, 3000));
  bilan.range = !!bilan.fichier && fs.existsSync(bilan.fichier); bilan.fini = true; noter();
  if (!process.env.KACOU_ATTENDRE) app.quit();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (fenetre) { if (fenetre.isMinimized()) fenetre.restore(); fenetre.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    app.setAppUserModelId('local.kacou.audio');
    protocol.handle('app', q => {
      const u = new URL(q.url), f = path.normalize(path.join(WEB, decodeURIComponent(u.pathname)));
      if (u.host !== 'kacou' || !f.startsWith(WEB + path.sep) || !fs.existsSync(f)) return new Response('', { status: 404 });
      return net.fetch(pathToFileURL(f).toString());
    });
    session.defaultSession.setPermissionRequestHandler((w, p, f) => f(p === 'persistent-storage' || p === 'clipboard-sanitized-write'));
    rangements(); ouvrir(); misesAJour(); if (ESSAI) essai();
  });
}
