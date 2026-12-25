const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const racine = path.resolve(__dirname, '..');
const contexte = vm.createContext({
  etat: { source: 'elevenlabs', langue: 'zh', reg: { elevenlabs: { modele: 'eleven_v4_turbo' } } },
  code: l => String(l).split(/[-_]/)[0].toLowerCase()
});
vm.runInContext(fs.readFileSync(path.join(racine, 'texte.js'), 'utf8'), contexte);
const note = '[编者注 : 会众说 : « 阿门 ! »].';
contexte.note = note;
const transforme = s => vm.runInContext('textePourVoix(' + JSON.stringify(s) + ')', contexte);
const resultat = transforme('不要叫醒。' + note + '你们明白吗？');
assert(resultat.includes('[excited] 会众说：“阿门！” [calm]'));
assert.equal(transforme(resultat), resultat);
assert.equal(transforme(note + note).split('[excited]').length, 3);
contexte.etat.tonAmen = false;
assert.equal(transforme(note), note);
contexte.etat.tonAmen = true;
contexte.etat.reg.elevenlabs.modele = 'eleven_multilingual_v2';
assert.equal(transforme(note), note);
contexte.etat.reg.elevenlabs.modele = 'eleven_v4_turbo';
contexte.etat.source = 'microsoft';
assert.equal(transforme(note), note);
contexte.etat.source = 'elevenlabs';
contexte.etat.langue = 'fr';
assert.equal(transforme(note), note);
console.log('Tests de diction réussis.');
