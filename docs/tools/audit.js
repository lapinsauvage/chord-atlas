// Audit: compare chords-db (human-curated) shapes with the engine's current voicings for all 420 chords.
const E = require(require('path').join(__dirname, '../../App/web/chord-engine.js'));
const db = require(process.argv[2]);
const KEYS = { 0:'C',1:'C#',2:'D',3:'Eb',4:'E',5:'F',6:'F#',7:'G',8:'Ab',9:'A',10:'Bb',11:'B' };
const keyName = k => db.chords[k] ? k : db.chords[k.replace('#','sharp')] ? k.replace('#','sharp') : null;
const SUF = { maj:'major', m:'minor', dim:'dim', aug:'aug', sus2:'sus2', sus4:'sus4', '5':null, b5:null, add9:'add9', madd9:'madd9',
  '6':'6', m6:'m6', '69':'69', maj7:'maj7', '7':'7', m7:'m7', mMaj7:'mmaj7', m7b5:'m7b5', dim7:'dim7', '7sus4':'7sus4', aug7:'aug7',
  'maj7#5':'maj7#5', '7b5':'7b5', maj9:'maj9', '9':'9', m9:'m9', '11':'11', m11:'m11', '13':'13', maj13:'maj13', 'maj7#11':null,
  '7b9':'7b9', '7#9':'7#9', '7#11':null, '7alt':'alt' };
const abs = p => p.frets.map(f => f < 0 ? null : f === 0 ? 0 : f + p.baseFret - 1);
const tab = f => { const big = f.some(v => v !== null && v > 9); return f.map(v => v === null ? 'x' : String(v)).join(big ? '-' : ''); };
const out = { perQuality: {}, rejected: {}, examples: [] };
let total = 0, withDb = 0, firstMatches = 0, oldInDb = 0, oldCount = 0;
for (let pc = 0; pc < 12; pc++) for (const q of E.QUALITIES) {
  total++;
  const kn = keyName(KEYS[pc]); const suf = SUF[q.id];
  const entry = kn && suf ? db.chords[kn].find(c => c.suffix === suf) : null;
  const pos = entry ? entry.positions.map(p => ({ f: abs(p), p })) : [];
  const ok = pos.filter(x => E.checkVoicing(x.f, pc, q.id));
  pos.filter(x => !E.checkVoicing(x.f, pc, q.id)).forEach(x => {
    const bassPc = x.f.find((v, i) => v !== null) ; const s = x.f.findIndex(v => v !== null);
    const why = E.mod(E.OPEN_STR[s] + x.f[s]) !== pc ? 'bass is not the root (inversion)' : 'notes differ from our formula';
    (out.rejected[q.id] = out.rejected[q.id] || {})[why] = ((out.rejected[q.id] || {})[why] || 0) + 1;
  });
  const pq = out.perQuality[q.id] = out.perQuality[q.id] || { chords: 0, withDb: 0, dbShapes: 0 };
  pq.chords++; if (ok.length) { pq.withDb++; withDb++; } pq.dbShapes += ok.length;
  const old = E.voicings(pc, q.id).map(v => v.tab);
  const dbTabs = ok.map(x => tab(x.f));
  oldCount += old.length; oldInDb += old.filter(t => dbTabs.includes(t)).length;
  if (ok.length && old[0] === dbTabs[0]) firstMatches++;
  if (['2:m9','0:maj9','9:m7b5','7:13','4:7#9','5:maj'].includes(pc + ':' + q.id)) out.examples.push({ chord: E.chordInfo(pc, q.id).symbol, old, db: dbTabs });
}
console.log(JSON.stringify({ total, withDb, firstShapeSameAsDb: firstMatches, oldShapes: oldCount, oldShapesFoundInDb: oldInDb }, null, 0));
console.log('per quality (chords with ≥1 curated shape / 12, curated shapes):');
console.log(Object.entries(out.perQuality).map(([k, v]) => `${k}:${v.withDb}/12(${v.dbShapes})`).join('  '));
console.log('rejected curated shapes:', JSON.stringify(out.rejected));
out.examples.forEach(e => console.log(e.chord.padEnd(7), 'app now:', e.old.join(' '), '| curated:', e.db.join(' ')));
