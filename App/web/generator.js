/*!
 * generator.js — turns any set of chords into playable progression options.
 * Uses chord-engine.js for every musical judgement (next-chord tiers, keys, spelling).
 * Works in the browser (window.ProgGen) and in Node (require) for testing.
 */
(function (root, factory) {
  var E = typeof module === 'object' && module.exports ? require('./chord-engine.js') : root.ChordEngine;
  var api = factory(E);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.ProgGen = api;
})(this, function (E) {
  'use strict';
  var mod = E.mod, Q = E.Q;

  /* ---------------- basic chord helpers ---------------- */
  function mk(pc, q, name) {
    var c = E.ch(pc, q, name);
    return { pc: c.pc, q: c.q, name: c.name, sym: c.sym };
  }
  function same(a, b) { return a.pc === b.pc && a.q === b.q; }
  // coarse class: M major, D dominant, m minor, d diminished, A augmented, S sus, P power
  function cls(q) {
    var f = Q[q].fam;
    return { major: 'M', dominant: 'D', minor: 'm', dim: 'd', hdim: 'd', dim7: 'd', aug: 'A', sus: 'S', power: 'P', other: 'D' }[f] || 'M';
  }
  function compatible(qa, qb) {
    var a = cls(qa), b = cls(qb);
    if (a === b) return true;
    var pair = a + b;
    return /^(MD|DM|PM|MP|Pm|mP|PD|DP|SM|MS|SD|DS)$/.test(pair);
  }
  function corePcs(c) { // triad + 6th/7th, no upper extensions
    return Q[c.q].iv.filter(function (i) { return i < 12; }).map(function (i) { return mod(c.pc + i); });
  }
  function allPcs(c) { return Q[c.q].pcs.map(function (i) { return mod(c.pc + i); }); }

  /* ---------------- analysis cache ---------------- */
  var cache = {};
  function an(c) {
    var k = c.pc + ':' + c.q;
    return cache[k] || (cache[k] = E.analyze(c.pc, c.q, { level: 'auto', name: c.name }));
  }
  var TIER_PTS = { 1: 10, 2: 7, 3: 4.5, 4: 2.5 };

  // How natural is the move a → b?  {score 0-12, tier, why}
  var tcache = {};
  function trans(a, b) {
    var key = a.pc + ':' + a.q + '>' + b.pc + ':' + b.q;
    if (tcache[key]) return tcache[key];
    var res;
    if (same(a, b)) res = { score: 3, tier: 2, why: 'Same chord repeated: lets the harmony breathe.' };
    else {
      var best = null, bestPts = 0;
      an(a).ranked.forEach(function (r) {
        if (r.pc !== b.pc) return;
        var pts = 0;
        if (r.q === b.q) pts = TIER_PTS[Math.min(4, r.tier)];
        else if (compatible(r.q, b.q)) pts = TIER_PTS[Math.min(4, r.tier)] - 1.5;
        if (pts > bestPts) { bestPts = pts; best = r; }
      });
      // common tones help a little either way
      var pa = allPcs(a), pb = allPcs(b), common = pb.filter(function (x) { return pa.indexOf(x) >= 0; }).length;
      var rootMove = mod(b.pc - a.pc);
      var bonus = common * 0.35 + (rootMove === 5 ? 0.8 : 0);
      if (best) res = { score: bestPts + bonus, tier: best.tier, why: describeReason(best.reasons[0]) };
      else res = { score: Math.min(2.4, bonus), tier: 5, why: roughWhy(a, b, common) };
      // textbook floors the ranking can understate
      var ka = cls(a.q), kb = cls(b.q);
      if ((ka === 'D' || ka === 'S' && Q[a.q].fam === 'dominant') && rootMove === 5 && /[MmD]/.test(kb) && res.score < 9.5)
        res = { score: 9.5, tier: 1, why: 'Dominant falling a 5th (V7 → ' + (kb === 'm' ? 'i' : 'I') + '): the strongest resolution in tonal music.' };
      else if (ka === 'd' && rootMove === 1 && /[Mm]/.test(kb) && res.score < 8.5)
        res = { score: 8.5, tier: 1, why: 'Diminished chord resolving up a semitone, like a leading tone to its home.' };
      else if (rootMove === 5 && res.score < 6)
        res = { score: 6, tier: 2, why: res.why.indexOf('Unusual') === 0 ? 'Root falls a 5th (circle-of-fifths motion): natural and directional, even with the colour change.' : res.why };
    }
    tcache[key] = res; return res;
  }
  function describeReason(r) { return r ? r.replace(/\s+/g, ' ') : ''; }
  function roughWhy(a, b, common) {
    var iv = mod(b.pc - a.pc);
    var names = { 0: 'same root, new colour', 1: 'root slides up a semitone', 2: 'root steps up a tone', 3: 'root jumps up a minor 3rd', 4: 'root jumps up a major 3rd',
      5: 'root moves up a 4th', 6: 'root jumps a tritone', 7: 'root moves up a 5th', 8: 'root drops a major 3rd', 9: 'root drops a minor 3rd', 10: 'root drops a tone', 11: 'root slides down a semitone' };
    return 'Unusual move (' + names[iv] + (common ? ', ' + common + ' shared note' + (common > 1 ? 's' : '') : ', no shared notes') + ') — it surprises the ear.';
  }

  /* ---------------- key detection ---------------- */
  var KEYSYS = [
    { sys: 'major', scales: ['major'], tq: 'maj' },
    { sys: 'minor', scales: ['natural', 'harmonic'], tq: 'm' }
  ];
  function fitsKey(c, t, ks) {
    var p = corePcs(c);
    return ks.scales.some(function (s) { return E.fitsScale(p, E.SCALES[s], t); });
  }
  function detectKey(chords) {
    var best = null;
    for (var t = 0; t < 12; t++) KEYSYS.forEach(function (ks) {
      var fit = 0, tonicHere = false;
      chords.forEach(function (c) {
        if (fitsKey(c, t, ks)) fit++;
        if (c.pc === t && (cls(c.q) === (ks.tq === 'm' ? 'm' : 'M') || (ks.tq === 'maj' && cls(c.q) === 'D' && false))) tonicHere = true;
      });
      var hasV = chords.some(function (c) { return c.pc === mod(t + 7) && /[MD]/.test(cls(c.q)); });
      var hasIV = chords.some(function (c) { return c.pc === mod(t + 5); });
      var score = fit * 3 + (tonicHere ? 2.5 : 0) + (hasV ? 1 : 0) + (hasIV ? 0.5 : 0) + (ks.sys === 'major' ? 0.2 : 0) +
        (chords[0] && chords[0].pc === t ? 0.6 : 0);
      if (!best || score > best.score) best = { score: score, tonic: t, sys: ks.sys, tq: ks.tq, fit: fit, ks: ks };
    });
    var tonicChord = chords.filter(function (c) { return c.pc === best.tonic && cls(c.q) === (best.tq === 'm' ? 'm' : 'M'); })[0];
    var tonicName = tonicChord ? tonicChord.name : E.rootName(best.tonic, best.tq);
    return { tonic: best.tonic, sys: best.sys, name: tonicName + ' ' + best.sys, tonicName: tonicName, fit: best.fit, total: chords.length,
      tonicChord: tonicChord || null, ks: best.ks };
  }
  function roleIn(c, key) {
    var off = mod(c.pc - key.tonic);
    var r = E.romanFor(off, c.q);
    // nicer accidentals for degrees that are diatonic in this key
    var dia = key.sys === 'major' ? { 2: 'II', 4: 'III', 9: 'VI', 11: 'VII' } : { 3: 'bIII', 8: 'bVI', 10: 'bVII', 2: 'II', 7: 'V' };
    void dia;
    return { roman: r, diatonic: fitsKey(c, key.tonic, key.ks), off: off };
  }

  /* ---------------- ordering ---------------- */
  function permutations(n) {
    var out = [], a = [], used = [];
    (function rec() {
      if (a.length === n) { out.push(a.slice()); return; }
      for (var i = 0; i < n; i++) if (!used[i]) { used[i] = 1; a.push(i); rec(); a.pop(); used[i] = 0; }
    })();
    return out;
  }
  function flow(seq, loop) {
    var s = 0;
    for (var i = 0; i < seq.length - 1; i++) s += trans(seq[i], seq[i + 1]).score;
    if (loop && seq.length > 2) s += trans(seq[seq.length - 1], seq[0]).score * 0.7;
    return s;
  }
  function voiceDist(a, b) { // smallest total semitone movement, each note of b from its nearest note of a
    var pa = corePcs(a), pb = corePcs(b), d = 0;
    pb.forEach(function (x) { var m = 12; pa.forEach(function (y) { var k = Math.abs(x - y); k = Math.min(k, 12 - k); if (k < m) m = k; }); d += m; });
    return d / pb.length;
  }
  function vlCost(seq, loop) {
    var s = 0; for (var i = 0; i < seq.length - 1; i++) s += voiceDist(seq[i], seq[i + 1]);
    if (loop) s += voiceDist(seq[seq.length - 1], seq[0]);
    return s;
  }
  function isTonic(c, key) { return c.pc === key.tonic && cls(c.q) === (key.sys === 'minor' ? 'm' : 'M'); }
  function isDominantOf(c, key) { return (c.pc === mod(key.tonic + 7) && /[MDSP]/.test(cls(c.q))) || (c.pc === mod(key.tonic + 11) && cls(c.q) === 'd'); }
  function cadence(seq, key) {
    var s = 0, n = seq.length;
    if (isTonic(seq[0], key)) s += 4;
    if (isTonic(seq[n - 1], key)) s += 8;
    if (n > 1 && isDominantOf(seq[n - 2], key) && isTonic(seq[n - 1], key)) s += 6;
    else if (n > 1 && seq[n - 2].pc === mod(key.tonic + 5) && isTonic(seq[n - 1], key)) s += 3;
    return s;
  }
  function tension(c, key) {
    var t = 0;
    if (!fitsKey(c, key.tonic, key.ks)) t += 2;
    var k = cls(c.q); if (k === 'D') t += 1.2; if (k === 'd' || k === 'A') t += 1.6; if (k === 'S') t += 0.6;
    var off = mod(c.pc - key.tonic), fifths = Math.min(mod(off * 7), 12 - mod(off * 7));
    t += fifths * 0.35;
    if (isTonic(c, key)) t -= 2;
    return t;
  }
  function rotateToTonic(seq, key) {
    for (var i = 0; i < seq.length; i++) if (isTonic(seq[i], key)) return seq.slice(i).concat(seq.slice(0, i));
    return seq;
  }

  /* ---------------- connectors ---------------- */
  function connectorCandidates(a, b, level) {
    var out = [], k = cls(b.q), resolvable = /[MmDP]/.test(k);
    var dom = level >= 1 ? '7' : '7';
    function c(pc, q, deg, label) { out.push({ c: mk(pc, q, E.relName(b.name, mod(pc - b.pc), deg, q)), label: label }); }
    if (resolvable) {
      c(b.pc + 7, dom, 5, 'V7 of ' + b.sym + ' (secondary dominant): pulls straight into it');
      c(b.pc + 11, 'dim7', 7, 'passing diminished a half step below ' + b.sym + ': the bass climbs into it');
      c(b.pc + 1, '7', 2, 'tritone-sub dominant: slides down a half step into ' + b.sym);
      c(b.pc + 5, k === 'm' ? 'm' : 'maj', 4, 'plagal approach (a 4th above ' + b.sym + ')');
      c(b.pc + 7, '7sus4', 5, 'suspended dominant of ' + b.sym + ': soft, open pull');
    }
    // pivot chords: things a goes to naturally that also lead to b
    an(a).ranked.slice(0, 30).forEach(function (r) { if (r.tier <= 2) out.push({ c: mk(r.pc, r.q, r.name), label: 'pivot chord: a natural step from ' + a.sym + ' that also leads to ' + b.sym }); });
    return out;
  }
  function bestConnector(a, b, level) {
    var best = null;
    connectorCandidates(a, b, level).forEach(function (cand) {
      var x = cand.c; if (same(x, a) || same(x, b)) return;
      var s1 = trans(a, x).score, s2 = trans(x, b).score;
      var s = Math.min(s1, s2) * 1.4 + s1 + s2;
      if (!best || s > best.s) best = { s: s, chord: x, label: cand.label, s1: s1, s2: s2 };
    });
    return best;
  }
  function twoFive(b) {
    var minor = cls(b.q) === 'm';
    var ii = mk(b.pc + 2, minor ? 'm7b5' : 'm7', E.relName(b.name, 2, 2, minor ? 'm7b5' : 'm7'));
    var v = mk(b.pc + 7, minor ? '7b9' : '7', E.relName(b.name, 7, 5, '7'));
    return [ii, v];
  }

  /* ---------------- mood ---------------- */
  function moodOf(seq, key, loop) {
    var tags = [], notes = [], genres = [];
    var n = seq.length, counts = { M: 0, m: 0, D: 0, d: 0, A: 0, S: 0, P: 0 }, ext = 0;
    seq.forEach(function (c) { counts[cls(c.q)]++; if (Q[c.q].lvl >= 1 && c.q !== '6' && c.q !== 'm6') ext++; });
    var minorKey = key.sys === 'minor';
    var brightShare = (counts.M + counts.D * 0.8 + counts.S * 0.6 + counts.P * 0.5) / n, darkShare = (counts.m + counts.d) / n;
    var avg = 0; for (var i = 0; i < n - 1; i++) avg += trans(seq[i], seq[i + 1]).score; avg = n > 1 ? avg / (n - 1) : 10;
    var resolves = isTonic(seq[n - 1], key) && n > 1;
    var strongCad = n > 1 && isDominantOf(seq[n - 2], key) && resolves;
    // root motion profile
    var down = 0, up = 0, steps = 0, mediant = 0, tritone = 0, semis = 0;
    for (var j = 0; j < n - 1; j++) {
      var iv = mod(seq[j + 1].pc - seq[j].pc);
      if (iv === 1 || iv === 2) { up++; steps++; } if (iv === 10 || iv === 11) { down++; steps++; }
      if (iv === 1 || iv === 11) semis++;
      if ((iv === 3 || iv === 4 || iv === 8 || iv === 9) && cls(seq[j].q) === cls(seq[j + 1].q) && !fitsKey(seq[j + 1], key.tonic, key.ks)) mediant++;
      if (iv === 6) tritone++;
    }
    var borrowed = seq.filter(function (c) { return !fitsKey(c, key.tonic, key.ks); });
    var off = function (c) { return mod(c.pc - key.tonic); };
    var hasBVI = !minorKey && seq.some(function (c) { return off(c) === 8 && cls(c.q) === 'M'; });
    var hasBVII = !minorKey && seq.some(function (c) { return off(c) === 10 && /[MP]/.test(cls(c.q)); });
    var hasIvMinor = !minorKey && seq.some(function (c) { return off(c) === 5 && cls(c.q) === 'm'; });
    var hasBII = seq.some(function (c) { return off(c) === 1 && cls(c.q) === 'M'; });

    if (minorKey) { tags.push(darkShare > 0.5 ? 'melancholic' : 'moody'); notes.push('Centred on ' + key.name + ', so the overall colour is darker and more introspective.'); genres.push('ballad', 'indie'); }
    else if (brightShare >= 0.55) { tags.push('bright', 'warm'); notes.push('Built around ' + key.name + ' with mostly major colours, so it sounds open and positive.'); genres.push('pop', 'folk'); }
    else { tags.push('bittersweet'); notes.push('Mixes major and minor colours around ' + key.name + ', so it sits between happy and wistful.'); genres.push('pop', 'singer-songwriter'); }
    if (hasIvMinor) { tags.push('nostalgic'); notes.push('The minor iv borrowed from the parallel minor adds a tender, "something lost" sigh.'); }
    if (hasBVI && hasBVII) { tags.push('epic'); notes.push('bVI and bVII together give the heroic, cinematic lift heard in film and game themes.'); genres.push('film score', 'rock anthem'); }
    else if (hasBVII) { tags.push('rocky'); notes.push('The flat-seven chord gives a confident classic-rock / Mixolydian swagger.'); genres.push('rock'); }
    if (hasBII) { tags.push('exotic'); notes.push('A major chord a semitone above the tonic brings a Spanish / Phrygian drama.'); genres.push('flamenco', 'metal'); }
    if (mediant) { tags.push('cinematic'); notes.push('Chromatic third-jumps between same-type chords create that sudden "magic" shift used in film scores.'); genres.push('film score'); }
    if (tritone) { tags.push('unsettling'); notes.push('A root jump of a tritone is the most distant move possible: tense and eerie.'); }
    if (counts.d + counts.A) { tags.push('tense'); notes.push('Diminished/augmented chords add suspense — they want to move on.'); }
    if (counts.S) { tags.push('airy'); notes.push('Suspended chords leave the 3rd out, so they float without committing to happy or sad.'); }
    if (counts.P >= n / 2) { tags.push('driving', 'heavy'); notes.push('Power chords keep it raw and loud-friendly.'); genres.push('punk', 'metal'); }
    if (ext / n >= 0.5) { tags.push('smooth', 'jazzy'); notes.push('Seventh and extended chords soften every change and add sophistication.'); genres.push('jazz', 'neo-soul', 'lo-fi'); }
    if (counts.D >= 2 && ext / n >= 0.5) genres.push('blues');
    if (down >= 2 && down > up) { tags.push('wistful'); notes.push('The bass mostly steps downward, which sounds reflective, like a sigh.'); }
    if (up >= 2 && up > down) { tags.push('uplifting'); notes.push('The bass climbs step by step, building hope and momentum.'); }
    if (strongCad) { tags.push('resolved'); notes.push('It ends with a dominant falling into the tonic — a clear, satisfying "full stop".'); }
    else if (resolves) { tags.push('settled'); notes.push('It finishes on the home chord, so it feels complete.'); }
    else if (loop) { tags.push('looping'); notes.push('It never fully lands, so it loops naturally — great for verses, grooves and vamps.'); }
    if (avg >= 8.5) { tags.push('familiar'); notes.push('Every step is a common, well-worn move: instantly singable.'); }
    else if (avg < 4.5) { tags.push('adventurous'); notes.push('Several steps are unusual, so it sounds surprising and unpredictable.'); genres.push('experimental'); }
    var uniq = function (a) { return a.filter(function (v, i) { return a.indexOf(v) === i; }); };
    tags = uniq(tags).slice(0, 5); genres = uniq(genres).slice(0, 4);
    var bpm = tags.indexOf('driving') >= 0 || tags.indexOf('rocky') >= 0 ? 120 : tags.indexOf('melancholic') >= 0 || tags.indexOf('wistful') >= 0 ? 72 :
      tags.indexOf('jazzy') >= 0 ? 88 : tags.indexOf('bright') >= 0 ? 104 : 90;
    return { tags: tags, text: notes.slice(0, 4).join(' '), genres: genres, bpm: bpm, smooth: avg };
  }

  /* ---------------- public: build options ---------------- */
  function seqKey(seq) { return seq.map(function (c) { return c.sym; }).join(' '); }
  function stars(seq, loop) {
    var n = seq.length; if (n < 2) return 3;
    var avg = flow(seq, false) / (n - 1);
    return Math.max(1, Math.min(5, Math.round((avg / 10) * 5 + 0.4)));
  }
  function describeTransitions(seq, loop) {
    var t = [];
    for (var i = 0; i < seq.length - 1; i++) t.push(tr(seq[i], seq[i + 1]));
    if (loop && seq.length > 2) { var x = tr(seq[seq.length - 1], seq[0]); x.loopBack = true; t.push(x); }
    return t;
    function tr(a, b) { var r = trans(a, b); return { from: a.sym, to: b.sym, score: r.score, tier: r.tier, why: r.why, added: !!(a.added || b.added), connector: b.added ? b.addedWhy : null }; }
  }
  function option(id, title, blurb, seq, key, loop, kind) {
    var m = moodOf(seq, key, loop);
    var added = seq.filter(function (c) { return c.added; }).length;
    return {
      id: id, title: title, blurb: blurb, kind: kind, added: added, loop: loop, key: key.name,
      chords: seq.map(function (c) {
        var r = roleIn(c, key);
        return { pc: c.pc, q: c.q, name: c.name, sym: c.sym, added: !!c.added, addedWhy: c.addedWhy || null, roman: r.roman, diatonic: r.diatonic };
      }),
      transitions: describeTransitions(seq, loop), mood: m, stars: stars(seq, loop), bpm: m.bpm
    };
  }

  function create(input, opts) {
    opts = opts || {};
    var chords = input.map(function (c) { return mk(c.pc, c.q, c.name); });
    if (!chords.length) return { key: null, options: [] };
    var key = detectKey(chords);
    var level = chords.some(function (c) { return Q[c.q].lvl >= 1; }) ? 1 : 0;
    var options = [], seen = {};
    function push(o) { var k = seqKey(o.chords); if (seen[k]) return; seen[k] = 1; options.push(o); }

    var n = chords.length;
    var perms = n <= 8 ? permutations(n) : [chords.map(function (_, i) { return i; })];
    var bestLoop = null, bestCad = null, bestVL = null, bestArc = null;
    perms.forEach(function (p) {
      var seq = p.map(function (i) { return chords[i]; });
      var f = flow(seq, true), fo = flow(seq, false), c = cadence(seq, key), v = vlCost(seq, true);
      var sLoop = f + (isTonic(seq[0], key) ? 1.5 : 0);
      if (!bestLoop || sLoop > bestLoop.s) bestLoop = { s: sLoop, seq: seq };
      var sCad = fo + c * 1.2;
      if (!bestCad || sCad > bestCad.s) bestCad = { s: sCad, seq: seq };
      var sVL = -v * 3 + f * 0.25;
      if (!bestVL || sVL > bestVL.s) bestVL = { s: sVL, seq: seq };
      // arc: tension should rise then fall back at the end
      var arc = 0; for (var i = 0; i < seq.length - 1; i++) arc += (i < seq.length - 2 ? 1 : -1) * (tension(seq[i + 1], key) - tension(seq[i], key));
      var sArc = arc * 2 + fo * 0.4 + (isTonic(seq[0], key) ? 3 : 0);
      if (!bestArc || sArc > bestArc.s) bestArc = { s: sArc, seq: seq };
    });

    // 1. as picked
    push(option('asis', 'Your order', 'Exactly as you picked them, with notes on how each change sounds.', chords, key, true, 'mine'));
    // 2. smoothest loop
    push(option('loop', 'Smoothest loop', 'Your chords reordered so every change is as natural as possible, and the last chord flows back to the first.',
      rotateToTonic(bestLoop.seq, key), key, true, 'mine'));
    // 3. strong ending
    push(option('cadence', 'Strong ending', 'Ordered to start and finish on the home chord with the strongest possible approach to the final chord.', bestCad.seq, key, false, 'mine'));
    // 4. voice leading
    push(option('voice', 'Smoothest voice leading', 'Ordered so the fewest notes have to move between chords — great for fingerpicking and singing over.',
      rotateToTonic(bestVL.seq, key), key, true, 'mine'));
    // 5. arc
    if (n >= 3) push(option('arc', 'Tension & release', 'Starts calm, builds towards the most tense chord, then releases at the end.', bestArc.seq, key, false, 'mine'));
    // 6. tonic return: only-mine but ending back on the tonic by repeating it
    var tc = key.tonicChord;
    if (tc && n >= 2) {
      var base = bestCad.seq.slice(); if (!isTonic(base[base.length - 1], key)) base = base.concat([tc]);
      if (!isTonic(base[0], key)) base = [tc].concat(base);
      push(option('home', 'There and back again', 'Begins and ends on ' + tc.sym + ' (the home chord), visiting your other chords in between.', base, key, false, 'mine'));
    }

    // ---- with connecting chords ----
    function smoothWith(seqIn, loop, maxAdd) {
      var out = [seqIn[0]], added = 0;
      var len = seqIn.length + (loop ? 1 : 0);
      for (var i = 1; i < len; i++) {
        var a = seqIn[i - 1], b = seqIn[i % seqIn.length];
        var direct = trans(a, b).score;
        if (direct < 6.5 && added < maxAdd) {
          var bc = bestConnector(a, b, level);
          if (bc && Math.min(bc.s1, bc.s2) > direct + 1.5) {
            var x = Object.assign({}, bc.chord, { added: true, addedWhy: bc.label });
            out.push(x); added++;
          }
        }
        if (i < seqIn.length) out.push(b);
      }
      return { seq: out, added: added };
    }
    var sm = smoothWith(bestLoop.seq.length ? rotateToTonic(bestLoop.seq, key) : chords, true, Math.max(2, Math.ceil(n / 2) + 1));
    if (sm.added) push(option('bridged', 'Smoothed with connecting chords', 'Your best loop, with a connecting chord added only where a jump sounded rough. Added chords are marked.', sm.seq, key, true, 'added'));
    var sm2 = smoothWith(chords, false, Math.max(2, Math.ceil(n / 2) + 1));
    if (sm2.added) push(option('bridged-asis', 'Your order, bridged', 'Keeps your order and slips a connecting chord into each rough change.', sm2.seq, key, false, 'added'));

    // jazz: ii–V into each weak arrival
    var jz = [bestCad.seq[0]], jzAdded = 0;
    for (var i = 1; i < bestCad.seq.length; i++) {
      var a = bestCad.seq[i - 1], b = bestCad.seq[i];
      if (trans(a, b).score < 7 && /[Mm]/.test(cls(b.q)) && jzAdded < 6) {
        twoFive(b).forEach(function (x, k) { jz.push(Object.assign({}, x, { added: true, addedWhy: (k === 0 ? 'ii' : 'V') + ' of ' + b.sym + ' (jazz two-five set-up)' })); jzAdded++; });
      }
      jz.push(b);
    }
    if (jzAdded) push(option('jazz', 'Jazz two-fives', 'Every awkward arrival is prepared with its own ii–V, the classic jazz way to reach any chord.', jz, key, false, 'added'));

    // full cadence home
    var homeChord = tc || mk(key.tonic, key.sys === 'minor' ? 'm' : 'maj', key.tonicName);
    var endSeq = bestLoop.seq.slice();
    var last = endSeq[endSeq.length - 1];
    var cadAdd = [];
    if (!isTonic(last, key)) {
      if (!isDominantOf(last, key)) {
        var V = mk(key.tonic + 7, key.sys === 'minor' ? '7b9' : '7', E.relName(homeChord.name, 7, 5, '7'));
        cadAdd.push(Object.assign({}, V, { added: true, addedWhy: 'V7 of the key: sets up the final resolution' }));
      }
      cadAdd.push(tc ? homeChord : Object.assign({}, homeChord, { added: true, addedWhy: 'the home chord (tonic) of ' + key.name }));
      push(option('resolve', 'Resolves home', 'Your smoothest loop, finished with a cadence that lands on ' + homeChord.sym + '.', endSeq.concat(cadAdd), key, false, 'added'));
    }

    options.forEach(function (o, i) { o.rank = i; });
    return { key: key, level: level, options: options };
  }

  // Random chords (not necessarily related). mode: 'simple' | 'sevenths' | 'any'
  var POOLS = {
    simple: ['maj', 'maj', 'm', 'm', 'maj', 'm', 'sus4', 'sus2'],
    sevenths: ['maj', 'm', 'maj7', 'm7', '7', 'm7', 'maj7', '6', 'm7b5', 'sus4', 'add9'],
    any: E.QUALITIES.map(function (q) { return q.id; })
  };
  function random(count, mode, sameKey, rng) {
    rng = rng || Math.random;
    var pool = POOLS[mode] || POOLS.simple, out = [];
    var tonic = Math.floor(rng() * 12), scale = E.SCALES.major;
    var guard = 0;
    while (out.length < count && guard++ < 500) {
      var pc, q;
      if (sameKey) {
        var deg = Math.floor(rng() * 7); pc = mod(tonic + scale[deg]);
        q = E.stackQuality(scale, scale[deg], mode === 'simple' ? 0 : (rng() < 0.6 ? 1 : 0));
        if (deg === 6 && mode === 'simple') q = 'dim';
      } else { pc = Math.floor(rng() * 12); q = pool[Math.floor(rng() * pool.length)]; }
      if (!q) continue;
      var c = mk(pc, q);
      if (out.some(function (o) { return o.pc === c.pc && cls(o.q) === cls(c.q); })) continue;
      out.push(c);
    }
    return out;
  }

  /* ================= SONG-SECTION BUILDER =================
   * "These are my chorus chords — build me a verse" (or pre-chorus, bridge, intro, outro).
   * Pool = the key's own chords + chords borrowed from chosen modes on the same tonic (+ optional passing chords).
   * Beam search scores each candidate on: smooth moves (engine tiers), the section's job (where it starts/ends),
   * the requested feel, the requested amount of modal colour, contrast with your section, and how well the two
   * sections join in song order. */
  var ROLES = ['intro', 'verse', 'prechorus', 'chorus', 'bridge', 'outro'];
  var ROLE_NAME = { intro: 'intro', verse: 'verse', prechorus: 'pre-chorus', chorus: 'chorus', bridge: 'bridge', outro: 'outro' };
  var MODE_INFO = {
    parallel: { label: function (k) { return k.sys === 'major' ? 'the parallel minor' : 'the parallel major'; },
      mood: function (k) { return k.sys === 'major' ? 'a bittersweet, darker shade' : 'a sudden ray of light'; } },
    dorian: { scale: 'dorian', label: function (k) { return k.tonicName + ' Dorian'; }, mood: function () { return 'hopeful, soulful minor colour'; } },
    mixolydian: { scale: 'mixolydian', label: function (k) { return k.tonicName + ' Mixolydian'; }, mood: function () { return 'bluesy, classic-rock swagger'; } },
    lydian: { scale: 'lydian', label: function (k) { return k.tonicName + ' Lydian'; }, mood: function () { return 'dreamy, floating brightness'; } },
    phrygian: { scale: 'phrygian', label: function (k) { return k.tonicName + ' Phrygian'; }, mood: function () { return 'dark, Spanish drama'; } },
    harmonic: { scale: 'harmonic', label: function (k) { return k.tonicName + ' harmonic minor'; }, mood: function () { return 'dramatic, classical pull'; } }
  };
  // start / end preferences per section, by offset from the tonic (separate tables for major and minor keys)
  var START = {
    major: { chorus: { 0: 3, 5: 2.5, 9: 1 }, verse: { 0: 2, 9: 2, 2: 1 }, prechorus: { 5: 2.5, 2: 2, 9: 1.5, 4: 1, 0: -2 },
      bridge: { 5: 2, 9: 2, 4: 1.5, 2: 1.5, 8: 2, 0: -2 }, intro: { 0: 2, 5: 1 }, outro: { 0: 1, 5: 1 } },
    minor: { chorus: { 0: 2, 8: 3, 3: 1.5, 5: 1 }, verse: { 0: 3, 8: 1 }, prechorus: { 5: 2.5, 8: 2, 3: 1, 0: -2 },
      bridge: { 8: 2, 3: 2, 5: 1.5, 10: 1, 0: -2 }, intro: { 0: 2, 8: 1 }, outro: { 0: 1, 8: 1 } }
  };
  var END = {
    major: { chorus: { 7: 2, 0: 2, 5: 1 }, verse: { 7: 1.5, 5: 1, 0: 0.5 }, prechorus: { 7: 4, 2: 1 }, bridge: { 7: 3, 5: 1 }, intro: { 7: 2, 0: 1 }, outro: { 0: 6 } },
    minor: { chorus: { 7: 2, 0: 2, 10: 1.5, 8: 1 }, verse: { 7: 1.5, 10: 1.5, 8: 1 }, prechorus: { 7: 4, 10: 2 }, bridge: { 7: 3, 10: 1.5 }, intro: { 7: 2, 0: 1 }, outro: { 0: 6 } }
  };
  var START_WORD = { 0: 'Home-base', 2: 'Rolling', 3: 'Bold', 4: 'Wistful', 5: 'Lift-off', 7: 'Urgent', 8: 'Cinematic', 9: 'Heartfelt', 10: 'Rock', 1: 'Spanish', 6: 'Restless', 11: 'Edgy' };

  function rngFrom(seed) { var a = (seed >>> 0) || 1; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function sectionPool(key, level, modes, passing) {
    var home = key.sys === 'major' ? ['major'] : ['natural', 'harmonic'];
    var homeScale = E.SCALES[key.sys === 'major' ? 'major' : 'natural'];
    var pool = [], seen = {};
    function add(c, kind, extra) { var k = c.pc + ':' + c.q; if (seen[k]) return; seen[k] = 1; pool.push(Object.assign(c, { kind: kind }, extra || {})); }
    homeScale.forEach(function (off, i) {
      var q = E.stackQuality(homeScale, off, level) || E.stackQuality(homeScale, off, 0);
      if (!q) return;
      if (key.sys === 'minor' && off === 7) q = level ? '7' : 'maj'; // the minor key's usual major V (harmonic minor)
      add(mk(key.tonic + off, q, E.relName(key.tonicName, off, i + 1, q)), 'diatonic');
    });
    var fitsHome = function (c) { var p = corePcs(c); return home.some(function (s) { return E.fitsScale(p, E.SCALES[s], key.tonic); }); };
    (modes || []).forEach(function (m) {
      var info = MODE_INFO[m]; if (!info) return;
      var scName = info.scale || (key.sys === 'major' ? 'natural' : 'major');
      if (m === 'harmonic' && key.sys === 'minor') return; // already part of a minor key
      var sc = E.SCALES[scName];
      sc.forEach(function (off, i) {
        var q = E.stackQuality(sc, off, level) || E.stackQuality(sc, off, 0);
        if (!q || /dim|aug|b5|m7b5|maj7#5/.test(q)) return;
        var c = mk(key.tonic + off, q, E.relName(key.tonicName, off, i + 1, q));
        if (fitsHome(c)) return;
        add(c, 'borrowed', { from: info.label(key), fromMood: info.mood(key) });
      });
    });
    if (passing) {
      pool.filter(function (c) { return c.kind === 'diatonic' && cls(c.q) !== 'd'; }).forEach(function (t) {
        var v = mk(t.pc + 7, '7', E.relName(t.name, 7, 5, '7'));
        if (!fitsHome(v)) add(v, 'passing', { target: t, why: 'V7 of ' + t.sym + ' (secondary dominant): it pulls straight into ' + t.sym });
        var d = mk(t.pc + 11, 'dim7', E.relName(t.name, 11, 7, 'dim7'));
        if (!fitsHome(d)) add(d, 'passing', { target: t, why: 'passing diminished a half step below ' + t.sym + ': the bass climbs into it' });
      });
    }
    return pool;
  }

  function buildSection(input, o, seed) {
    o = o || {};
    var src = input.map(function (c) { return mk(c.pc, c.q, c.name); });
    if (!src.length) return { key: null, options: [] };
    var from = o.from || 'verse', to = o.to || 'chorus', n = Math.max(2, Math.min(8, o.count || 4));
    var key = detectKey(src);
    var avgLvl = src.reduce(function (s, c) { return s + Q[c.q].lvl; }, 0) / src.length;
    var level = o.size === 0 || o.size === 1 || o.size === 2 ? o.size : (avgLvl >= 1.5 ? 2 : avgLvl >= 0.5 ? 1 : 0);
    var colour = o.colour || 0, feel = o.feel || 'same';
    var modes = colour ? (o.modes && o.modes.length ? o.modes : ['parallel', 'mixolydian', 'dorian']) : [];
    var pool = sectionPool(key, level, modes, !!o.passing);
    var rng = rngFrom(seed || 1);
    var sysT = key.sys === 'major' ? 'major' : 'minor';
    var off = function (c) { return mod(c.pc - key.tonic); };
    var before = ROLES.indexOf(to) < ROLES.indexOf(from); // the new section comes before yours in the song
    var targetBorrowed = colour === 0 ? 0 : colour === 1 ? Math.max(1, Math.round(n / 4)) : Math.max(2, Math.round(n / 2));
    var srcKeys = src.map(function (c) { return c.pc + ':' + c.q; });
    var srcBright = src.filter(function (c) { return /[MDPS]/.test(cls(c.q)); }).length / src.length;

    function partial(seq) {
      var s = 0, nb = 0, np = 0, last = seq[seq.length - 1];
      for (var i = 0; i < seq.length - 1; i++) {
        s += trans(seq[i], seq[i + 1]).score;
        if (same(seq[i], seq[i + 1])) s -= 5;
        if (seq[i].kind === 'passing') s += same(seq[i + 1], seq[i].target) ? 3 : -8;
      }
      seq.forEach(function (c) { if (c.kind === 'borrowed') nb++; if (c.kind === 'passing') np++; });
      if (nb > targetBorrowed) s -= 4 * (nb - targetBorrowed);
      if (np > Math.max(1, Math.floor(n / 3))) s -= 5;
      var counts = {}; seq.forEach(function (c) { var k = c.pc + ':' + c.q; counts[k] = (counts[k] || 0) + 1; });
      Object.keys(counts).forEach(function (k) { if (counts[k] > 2) s -= 3 * (counts[k] - 2); });
      s += (START[sysT][to][off(seq[0])] || 0) * 2;
      if (seq[0].kind === 'passing') s -= 4;
      return s + rng() * (seed > 1 ? 3.5 : 1.2); // "More ideas" (seed > 1) explores further from the top picks
    }
    function full(seq) {
      var s = partial(seq), last = seq[seq.length - 1];
      s += (END[sysT][to][off(last)] || 0) * 2;
      if (last.kind === 'passing') s -= 6;
      var nb = seq.filter(function (c) { return c.kind === 'borrowed'; }).length;
      s -= 3 * Math.abs(nb - targetBorrowed);
      var hasTonic = seq.some(function (c) { return isTonic(c, key); });
      if (to === 'chorus' && hasTonic) s += 2;
      if (to === 'bridge') s -= 1.5 * seq.filter(function (c, i) { return isTonic(c, key) && i < seq.length - 1; }).length;
      if (to === 'outro' && seq.length > 1) { var pen = off(seq[seq.length - 2]); s += ({ 7: 2, 5: 2, 10: 1.5, 8: 1 })[pen] || 0; }
      if (to === 'prechorus') for (var i = 0; i < seq.length - 1; i++) { var iv = mod(seq[i + 1].pc - seq[i].pc); if (iv === 1 || iv === 2) s += 0.8; }
      // feel
      var bright = seq.filter(function (c) { return /[MDPS]/.test(cls(c.q)); }).length / seq.length;
      if (feel === 'brighter') s += 6 * bright + (off(seq[0]) === 0 || off(seq[0]) === 5 ? 1.5 : 0);
      else if (feel === 'darker') s += 6 * (1 - bright) + seq.filter(function (c) { return c.kind === 'borrowed' && /m/.test(cls(c.q)); }).length;
      else if (feel === 'tense') s += 2 * seq.filter(function (c) { return /[Dd]/.test(cls(c.q)) || cls(c.q) === 'S'; }).length + (off(last) === 7 ? 2 : 0);
      else s -= 6 * Math.abs(bright - srcBright);
      // contrast with your section (not for intro/outro, which may quote it)
      var keys = seq.map(function (c) { return c.pc + ':' + c.q; });
      if (keys.join() === srcKeys.join()) s -= 12;
      if (to !== 'intro' && to !== 'outro') {
        if (keys[0] === srcKeys[0]) s -= 2;
        var fresh = keys.filter(function (k) { return srcKeys.indexOf(k) < 0; }).length;
        s += fresh * (to === 'bridge' ? 1.2 : 0.5);
      }
      // joins in song order
      if (before) { s += 0.9 * trans(last, src[0]).score + (to === 'outro' ? 0 : 0.3 * trans(src[src.length - 1], seq[0]).score); }
      else { s += 0.9 * trans(src[src.length - 1], seq[0]).score + (to === 'outro' ? 0 : 0.3 * trans(last, src[0]).score); }
      return s;
    }
    // beam search
    var beam = [[]], W = 160;
    for (var step = 0; step < n; step++) {
      var next = [];
      beam.forEach(function (seq) { pool.forEach(function (c) { var s2 = seq.concat([c]); next.push({ seq: s2, s: step === n - 1 ? full(s2) : partial(s2) }); }); });
      next.sort(function (a, b) { return b.s - a.s; });
      beam = next.slice(0, W).map(function (x) { return x.seq; });
      if (step === n - 1) beam = next.slice(0, W);
    }
    // pick distinct options (at least 2 chords different from every option already chosen)
    var picked = [];
    var distinct = function (x) { return picked.every(function (p) { var d = 0; for (var i = 0; i < n; i++) if (!same(p.seq[i], x.seq[i])) d++; return d >= Math.min(2, n); }); };
    beam.forEach(function (x) { // first pass: up to 3 options that start on different chords
      if (picked.length >= 3 || x.s < beam[0].s - 12) return;
      if (picked.some(function (p) { return same(p.seq[0], x.seq[0]); })) return;
      if (distinct(x)) picked.push(x);
    });
    beam.forEach(function (x) { if (picked.length < 5 && picked.indexOf(x) < 0 && distinct(x)) picked.push(x); });
    picked.sort(function (a, b) { return b.s - a.s; });
    var titles = {};
    var options = picked.map(function (x, i) {
      var seq = x.seq, last = seq[seq.length - 1];
      var t = (off(seq[0]) === 0 && !isTonic(seq[0], key) ? (cls(seq[0].q) === 'm' ? 'Shadowed' : 'Sunlit') : (START_WORD[off(seq[0])] || 'Fresh')) + ' ' + ROLE_NAME[to];
      titles[t] = (titles[t] || 0) + 1; if (titles[t] > 1) t += ' ' + ['', '', 'II', 'III', 'IV', 'V'][titles[t]];
      var m = moodOf(seq, key, to !== 'outro');
      var why = [];
      why.push(startSentence(seq[0], key, to));
      seq.forEach(function (c) {
        if (c.kind === 'borrowed') why.push(c.sym + ' (' + E.romanFor(off(c), c.q) + ') is borrowed from ' + c.from + ': ' + c.fromMood + '.');
        if (c.kind === 'passing') why.push(c.sym + ' is a passing chord — ' + c.why + '.');
      });
      why.push(endSentence(last, key, to, before, src[0]));
      why = why.filter(function (w, k) { return why.indexOf(w) === k; });
      var j = before ? trans(last, src[0]) : trans(src[src.length - 1], seq[0]);
      j = { why: reasonIn(before ? last : src[src.length - 1], before ? src[0] : seq[0], key) || j.why, tier: j.tier };
      var jFrom = before ? last : src[src.length - 1], jTo = before ? src[0] : seq[0];
      var song = before ? seq.concat(src) : src.concat(seq);
      return {
        id: 'sec' + i, title: t, to: to, from: from, key: key.name, bpm: m.bpm, stars: stars(seq, false),
        chords: seq.map(function (c) {
          return { pc: c.pc, q: c.q, name: c.name, sym: c.sym, kind: c.kind, from: c.from || null,
            roman: c.kind === 'passing' ? (c.q === '7' ? 'V7' : 'vii°7') + '/' + E.romanFor(off(c.target), cls(c.target.q) === 'm' ? 'm' : 'maj') : E.romanFor(off(c), c.q) };
        }),
        explanation: why.join(' '), mood: m,
        transitions: describeTransitions(seq, false).map(function (t, k) { var r = reasonIn(seq[k], seq[k + 1], key); if (r) t.why = r; return t; }),
        junction: { from: jFrom.sym, to: jTo.sym, why: j.why, tier: j.tier, before: before },
        song: song.map(function (c) { return { pc: c.pc, q: c.q, name: c.name }; }), songSplit: before ? seq.length : src.length
      };
    });
    return { key: key, level: level, pool: pool.length, options: options };
  }
  // the engine's reason for a → b that is stated in this key, if there is one
  function reasonIn(a, b, key) {
    if (!a || !b) return null;
    var hit = null, ranked = an(a).ranked;
    [true, false].forEach(function (exact) {
      ranked.forEach(function (r) {
        if (hit || r.pc !== b.pc || (exact ? r.q !== b.q : !compatible(r.q, b.q))) return;
        hit = r.reasons.filter(function (x) { return x.indexOf(' in ' + key.name) >= 0; })[0] || null;
      });
    });
    return hit;
  }
  function startSentence(c, key, role) {
    var o = mod(c.pc - key.tonic), r = ROLE_NAME[role], R = E.romanFor(o, c.q);
    if (o === 0 && !isTonic(c, key)) return 'Opens on ' + R + ', the home root in the opposite mode — an unexpected, ' + (cls(c.q) === 'm' ? 'darker' : 'brighter') + ' start.';
    var map = {
      0: 'Opens on the home chord (' + R + '), so the ' + r + ' feels grounded' + (role === 'chorus' ? ' — like arriving.' : '.'),
      5: 'Opens on ' + R + ', a step away from home that gives the ' + r + ' an instant lift.',
      9: 'Opens on the relative minor (' + R + ') for a more emotional, heartfelt ' + r + '.',
      2: 'Opens on ' + R + ', a gentle predominant that keeps the ' + r + ' moving forward.',
      4: 'Opens on ' + R + ', a soft, wistful colour.',
      7: 'Opens on ' + R + ' for urgency — it wants to resolve straight away.',
      8: 'Opens on ' + R + ' for a big, cinematic lift.',
      3: 'Opens on ' + R + ', the relative major, which brightens the ' + r + '.',
      10: 'Opens on ' + R + ' for a bold, rock-flavoured ' + r + '.',
      1: 'Opens on ' + R + ' — a dramatic semitone above home.'
    };
    return map[o] || ('Opens on ' + R + ' for a fresh colour.');
  }
  function endSentence(c, key, role, before, next) {
    var o = mod(c.pc - key.tonic), R = E.romanFor(o, c.q), r = ROLE_NAME[role];
    if (role === 'outro') return o === 0 ? (isTonic(c, key) ? 'Ends on the home chord, so the song closes with a full stop.' : cls(c.q) === 'm' ? 'Ends on the home root turned minor — a dark, haunting last chord.' : 'Ends on the home root turned major — a bright Picardy-third finish.') : 'Ends away from home, so the song fades out unresolved.';
    if (o === 0 && !isTonic(c, key)) return cls(c.q) === 'm' ? 'Ends on the home root turned minor — a dark twist that leaves an ache.' : 'Ends on the home root turned major (a Picardy third) — a bright, hopeful arrival.';
    if (o === 7 && cls(c.q) === 'm') return 'Ends on ' + R + ', a soft minor dominant that leans towards ' + (before ? 'your ' + next.sym : 'what comes next') + ' without forcing it.';
    if (o === 7) return 'Ends on ' + R + ', the dominant, so it pulls hard into ' + (before ? 'your ' + next.sym : 'what comes next') + '.';
    if (o === 0) return 'Ends on the home chord, so the ' + r + ' feels complete.';
    if (o === 10 && key.sys === 'minor') return 'Ends on ' + R + ', which leads naturally back to the minor home chord.';
    return 'Ends on ' + R + ', leaving the ' + r + ' open so it flows on.';
  }

  return { create: create, random: random, transition: trans, detectKey: detectKey, mood: moodOf, cls: cls, mk: mk, analysis: an,
    buildSection: buildSection, ROLES: ROLES, ROLE_NAME: ROLE_NAME, MODES: Object.keys(MODE_INFO) };
});
