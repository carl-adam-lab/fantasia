/* ==========================================================================
   Fantasia — Deterministic Seeded World & Clue Generator
   Hand-crafted spatial stages + seeded puzzle bindings & 4–8 word clues.
   ========================================================================== */

(function () {
  const LENS_COLORS = [
    { id: 'gold', label: 'gold', hex: '#f5cf76', glow: 'rgba(245, 207, 118, 0.48)' },
    { id: 'blue', label: 'blue', hex: '#6ecff6', glow: 'rgba(110, 207, 246, 0.48)' },
    { id: 'rose', label: 'rose', hex: '#f28fa8', glow: 'rgba(242, 143, 168, 0.48)' }
  ];

  const MIRROR_TARGETS = [
    { id: 'arch', label: 'star arch', x: 1595, y: 295 },
    { id: 'owl', label: 'owl stone', x: 1615, y: 405 },
    { id: 'frog', label: 'frog stone', x: 1600, y: 515 }
  ];

  const LEVER_DEFS = [
    { id: 'moon', label: 'moon', x: 325 },
    { id: 'leaf', label: 'leaf', x: 410 },
    { id: 'owl', label: 'owl', x: 495 }
  ];

  const BELL_DEFS = [
    { id: 'tall', label: 'tall', x: 1775 },
    { id: 'round', label: 'round', x: 1865 }
  ];

  const COUNT_WORDS = { 2: 'two', 3: 'three' };

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pick(rng, list) {
    return list[Math.floor(rng() * list.length)];
  }

  function countWords(sentence) {
    return sentence
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
  }

  function validateClueWordCounts(spec) {
    const clues = [
      ['puzzle1.leverClue', spec.puzzle1.leverClue],
      ['puzzle1.lockClue', spec.puzzle1.lockClue],
      ['puzzle2.clue', spec.puzzle2.clue],
      ['puzzle3.bellClue', spec.puzzle3.bellClue],
      ['puzzle3.spellClue', spec.puzzle3.spellClue]
    ];
    const invalid = [];
    for (const [key, text] of clues) {
      const n = countWords(text);
      if (n < 4 || n > 8) {
        invalid.push(`${key} (${n} words): "${text}"`);
      }
    }
    if (invalid.length > 0) {
      throw new Error(`Clue word-count rule violated: ${invalid.join('; ')}`);
    }
    return true;
  }

  function normalizeSeed(raw) {
    const num = Number(raw);
    if (!Number.isFinite(num)) return 1042;
    const intVal = Math.abs(Math.floor(num));
    if (intVal >= 1000 && intVal <= 9999) return intVal;
    return (intVal % 9000) + 1000;
  }

  function createRandomSeed(excludeSeed) {
    let next = Math.floor(Math.random() * 9000) + 1000;
    if (excludeSeed && next === excludeSeed) {
      next = ((next - 1000 + 137) % 9000) + 1000;
    }
    return next;
  }

  function createWorldSpec(rawSeed) {
    const seed = normalizeSeed(rawSeed);
    const rng = mulberry32(seed);

    /* --- Puzzle 1: Sluice Terrace (Levers + Gate Lock Spell) --- */
    const twoLeverCombos = [
      ['moon', 'owl'],
      ['moon', 'leaf'],
      ['owl', 'leaf']
    ];
    const oneLeverCombos = [['moon'], ['leaf'], ['owl']];
    const useTwo = rng() < 0.72;
    const targetLevers = useTwo ? pick(rng, twoLeverCombos).slice() : pick(rng, oneLeverCombos).slice();
    const leverClue = useTwo
      ? `Pull the ${targetLevers[0]} and ${targetLevers[1]} levers.`
      : `Pull only the ${targetLevers[0]} stone lever.`;

    const lockSpell = pick(rng, ['LIFT', 'LIGHT']);
    const lockClue = `Cast ${lockSpell} on the gate stone.`;

    /* --- Puzzle 2: Prism Courtyard (Lens Color + Mirror Target) --- */
    const targetColorObj = pick(rng, LENS_COLORS);
    const targetReceiverObj = pick(rng, MIRROR_TARGETS);

    const otherColors = LENS_COLORS.filter((c) => c.id !== targetColorObj.id);
    const otherReceivers = MIRROR_TARGETS.filter((t) => t.id !== targetReceiverObj.id);
    const initialColorObj = pick(rng, otherColors);
    const initialReceiverObj = pick(rng, otherReceivers);

    const useShine = rng() < 0.5;
    const prismClue = useShine
      ? `Shine ${targetColorObj.label} light on the ${targetReceiverObj.label}.`
      : `Send ${targetColorObj.label} light to the ${targetReceiverObj.label}.`;

    /* --- Puzzle 3: Moth Sanctuary (Bell Ritual + Sanctuary Spell) --- */
    const targetBellObj = pick(rng, BELL_DEFS);
    const targetCount = rng() < 0.5 ? 2 : 3;
    const bellClue = `Ring the ${targetBellObj.label} bell ${COUNT_WORDS[targetCount]} times.`;

    const sanctuaryOptions = [
      { spell: 'BLOOM', target: 'moss', clue: 'Cast BLOOM on the star moss.' },
      { spell: 'LIGHT', target: 'lantern', clue: 'Cast LIGHT on the dark lantern.' }
    ];
    const sanctuaryChoice = pick(rng, sanctuaryOptions);

    const spec = {
      seed,
      areaTitle: 'The Sunken Moonbridge',
      chapterLabel: 'Chapter I',
      puzzle1: {
        targetLevers,
        leverClue,
        lockSpell,
        lockClue
      },
      puzzle2: {
        targetColor: targetColorObj.id,
        targetReceiver: targetReceiverObj.id,
        initialColor: initialColorObj.id,
        initialReceiver: initialReceiverObj.id,
        clue: prismClue
      },
      puzzle3: {
        targetBell: targetBellObj.id,
        targetCount,
        bellClue,
        sanctuarySpell: sanctuaryChoice.spell,
        sanctuaryTarget: sanctuaryChoice.target,
        spellClue: sanctuaryChoice.clue
      }
    };

    validateClueWordCounts(spec);
    return spec;
  }

  function leversMatch(leverState, targetLevers) {
    const activeIds = LEVER_DEFS.filter((d) => Boolean(leverState[d.id])).map((d) => d.id);
    if (activeIds.length !== targetLevers.length) return false;
    return targetLevers.every((id) => activeIds.includes(id));
  }

  window.Fantasia = window.Fantasia || {};
  window.Fantasia.WorldGen = {
    LENS_COLORS,
    MIRROR_TARGETS,
    LEVER_DEFS,
    BELL_DEFS,
    normalizeSeed,
    createRandomSeed,
    createWorldSpec,
    leversMatch,
    countWords,
    validateClueWordCounts
  };
})();
