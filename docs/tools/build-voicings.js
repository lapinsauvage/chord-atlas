// Builds App/web/voicings-db.js from chords-db (MIT): curated, root-position shapes that pass the engine's note check.
const fs = require('fs');
const E = require(require('path').join(__dirname, '../../App/web/chord-engine.js'));
const db = require(process.argv[2]);
const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const SUF = { maj: 'major', m: 'minor', dim: 'dim', aug: 'aug', sus2: 'sus2', sus4: 'sus4', add9: 'add9', madd9: 'madd9', '6': '6', m6: 'm6', '69': '69',
  maj7: 'maj7', '7': '7', m7: 'm7', mMaj7: 'mmaj7', m7b5: 'm7b5', dim7: 'dim7', '7sus4': '7sus4', aug7: 'aug7', 'maj7#5': 'maj7#5', '7b5': '7b5',
  maj9: 'maj9', '9': '9', m9: 'm9', '11': '11', m11: 'm11', '13': '13', maj13: 'maj13', '7b9': '7b9', '7#9': '7#9', '7alt': 'alt' };
const out = {}; let n = 0;
for (let pc = 0; pc < 12; pc++) for (const q of E.QUALITIES) {
  const suf = SUF[q.id]; if (!suf) continue;
  const k = db.chords[KEYS[pc]] ? KEYS[pc] : KEYS[pc].replace('#', 'sharp');
  const entry = (db.chords[k] || []).find(c => c.suffix === suf); if (!entry) continue;
  const list = [];
  entry.positions.forEach(p => {
    const frets = p.frets.map(f => f < 0 ? null : f === 0 ? 0 : f + p.baseFret - 1);
    if (!E.checkVoicing(frets, pc, q.id)) return;
    const fingers = p.fingers.map((g, i) => frets[i] === null || frets[i] === 0 ? 0 : g);
    const barres = (p.barres || []).map(b => b + p.baseFret - 1);
    list.push([frets.map(f => f === null ? -1 : f), fingers, barres]);
  });
  if (list.length) { out[pc + ':' + q.id] = list; n += list.length; }
}
const header = `/*! voicings-db.js — curated guitar shapes (root position) generated from chords-db
 * https://github.com/tombatossals/chords-db  (MIT License, Copyright (c) 2016 David Rubert)
 * Each shape was re-checked by chord-engine.js: only chord tones, root in the bass, essential tones present.
 * Format: "pc:quality" -> [[frets low E..high e (-1 = muted)], [fingers (0 = none)], [barre frets]]
 * Regenerate with docs/tools/build-voicings.js. */\n`;
const body = `(function (root) {\n  var DB = ${JSON.stringify(out)};\n  if (typeof module === 'object' && module.exports) module.exports = DB;\n  if (typeof window !== 'undefined') window.ChordVoicingsDB = DB;\n})(this);\n`;
fs.writeFileSync(require('path').join(__dirname, '../../App/web/voicings-db.js'), header + body);
console.log('chords with curated shapes:', Object.keys(out).length, ' shapes:', n, ' bytes:', (header + body).length);
