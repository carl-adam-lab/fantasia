/* ==========================================================================
   Fantasia — Deterministic Seeded World & Clue Generator (v2)
   3 reading tiers (Sprout, Explorer, Storyteller) with meaning-critical
   prepositions, exclusions, and poetic wishes — strictly 4–8 words each.
   ========================================================================== */

(function () {
  const READING_TIERS = [
    { id: 'sprout', label: 'Sprout' },
    { id: 'explorer', label: 'Explorer' },
    { id: 'storyteller', label: 'Storyteller' }
  ];

  const LENS_COLORS = [
    { id: 'gold', label: 'gold', hex: '#f5cf76', glow: 'rgba(245, 207, 118, 0.48)' },
    { id: 'blue', label: 'blue', hex: '#6ecff6', glow: 'rgba(110, 207, 246, 0.48)' },
    { id: 'rose', label: 'rose', hex: '#f28fa8', glow: 'rgba(242, 143, 168, 0.48)' }
  ];

  const MIRROR_TARGETS = [
    { id: 'arch', label: 'star arch', x: 1598, y: 282 },
    { id: 'owl', label: 'owl stone', x: 1618, y: 392 },
    { id: 'frog', label: 'frog stone', x: 1598, y: 478 }
  ];

  const LEVER_DEFS = [
    { id: 'moon', label: 'moon', x: 308 },
    { id: 'leaf', label: 'leaf', x: 404 },
    { id: 'owl', label: 'owl', x: 500 }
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
    const invalid = [];
    for (const tierDef of READING_TIERS) {
      const tier = spec.cluesByTier && spec.cluesByTier[tierDef.id];
      if (!tier) {
        invalid.push(`Missing tier "${tierDef.id}"`);
        continue;
      }
      const entries = [
        [`${tierDef.id}.leverClue`, tier.leverClue],
        [`${tierDef.id}.lockClue`, tier.lockClue],
        [`${tierDef.id}.prismClue`, tier.prismClue],
        [`${tierDef.id}.bellClue`, tier.bellClue],
        [`${tierDef.id}.spellClue`, tier.spellClue]
      ];
      for (const [key, text] of entries) {
        const n = countWords(text);
        if (n < 4 || n > 8) {
          invalid.push(`${key} (${n} words): "${text}"`);
        }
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

  function leverKey(targetLevers) {
    return targetLevers.slice().sort().join('+');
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
    const lKey = leverKey(targetLevers);

    const leverClueSprout = useTwo
      ? `Pull ${targetLevers[0]} and ${targetLevers[1]} up.`
      : `Pull the ${targetLevers[0]} lever up.`;

    const explorerLeverMap = {
      'moon+owl': pick(rng, [
        'Pull every lever except the leaf.',
        'Pull both levers beside the leaf.'
      ]),
      'leaf+moon': pick(rng, [
        'Pull every lever except the owl.',
        'Pull the two left stone levers.'
      ]),
      'leaf+owl': pick(rng, [
        'Pull every lever except the moon.',
        'Pull the two right stone levers.'
      ]),
      moon: 'Pull the lever left of leaf.',
      leaf: 'Pull the lever between moon and owl.',
      owl: 'Pull the lever right of leaf.'
    };
    const storytellerLeverMap = {
      'moon+owl': 'Night birds and moons open the sluice.',
      'leaf+moon': 'Moonlight and green leaves wake the water.',
      'leaf+owl': 'The owl and green leaf guard this.',
      moon: 'Only the pale moon wakes the river.',
      leaf: 'Only the green sprout opens the gate.',
      owl: 'Only the night bird knows the way.'
    };

    const lockSpell = pick(rng, ['LIFT', 'LIGHT']);
    const lockClueSprout = `Cast ${lockSpell} on the lock.`;
    const lockClueExplorer =
      lockSpell === 'LIFT'
        ? 'Use LIFT to raise the gate.'
        : 'Wake the gate lock with LIGHT.';
    const lockClueStoryteller =
      lockSpell === 'LIFT'
        ? 'Whisper LIFT so sunken stones rise.'
        : 'Give the sleeping gate warm LIGHT.';

    /* --- Puzzle 2: Prism Courtyard (Lens Color + Mirror Target) --- */
    const targetColorObj = pick(rng, LENS_COLORS);
    const targetReceiverObj = pick(rng, MIRROR_TARGETS);

    const otherColors = LENS_COLORS.filter((c) => c.id !== targetColorObj.id);
    const otherReceivers = MIRROR_TARGETS.filter((t) => t.id !== targetReceiverObj.id);
    const initialColorObj = pick(rng, otherColors);
    const initialReceiverObj = pick(rng, otherReceivers);

    const c = targetColorObj.label;
    const prismClueSprout = `Shine ${c} on the ${targetReceiverObj.label}.`;
    const explorerPrismMap = {
      arch: pick(rng, [
        `Send ${c} light above the owl.`,
        `Shine ${c} light on the top star.`
      ]),
      owl: pick(rng, [
        `Send ${c} light under the top star.`,
        `Shine ${c} light above the frog.`
      ]),
      frog: pick(rng, [
        `Send ${c} light under the owl.`,
        `Shine ${c} light down by the frog.`
      ])
    };
    const storytellerPrismMap = {
      arch: `Send ${c} beams high to the star.`,
      owl: `Give the perched owl ${c} light.`,
      frog: `Bathe the water frog in ${c} light.`
    };

    /* --- Puzzle 3: Moth Sanctuary (Bell Ritual + Sanctuary Spell) --- */
    const targetBellObj = pick(rng, BELL_DEFS);
    const targetCount = rng() < 0.5 ? 2 : 3;
    const cw = COUNT_WORDS[targetCount];

    const bellClueSprout = `Ring ${targetBellObj.label} bell ${cw} times.`;
    const bellClueExplorer = `Ring only the ${targetBellObj.label} bell ${cw} times.`;
    const bellClueStoryteller =
      targetBellObj.id === 'tall'
        ? `Wake me with ${cw} deep tall chimes.`
        : `Sing ${cw} bright chimes on round bronze.`;

    const sanctuaryOptions = [
      {
        spell: 'BLOOM',
        target: 'moss',
        sprout: 'Cast BLOOM on star moss.',
        explorer: 'Help the star moss wake with BLOOM.',
        storyteller: 'My garden sleeps; bless moss with BLOOM.'
      },
      {
        spell: 'LIGHT',
        target: 'lantern',
        sprout: 'Cast LIGHT on the lantern.',
        explorer: 'Fill the dark lantern with LIGHT.',
        storyteller: 'My wings feel cold; LIGHT my lantern.'
      }
    ];
    const sanctuaryChoice = pick(rng, sanctuaryOptions);

    const cluesByTier = {
      sprout: {
        leverClue: leverClueSprout,
        lockClue: lockClueSprout,
        prismClue: prismClueSprout,
        bellClue: bellClueSprout,
        spellClue: sanctuaryChoice.sprout
      },
      explorer: {
        leverClue: explorerLeverMap[lKey],
        lockClue: lockClueExplorer,
        prismClue: explorerPrismMap[targetReceiverObj.id],
        bellClue: bellClueExplorer,
        spellClue: sanctuaryChoice.explorer
      },
      storyteller: {
        leverClue: storytellerLeverMap[lKey],
        lockClue: lockClueStoryteller,
        prismClue: storytellerPrismMap[targetReceiverObj.id],
        bellClue: bellClueStoryteller,
        spellClue: sanctuaryChoice.storyteller
      }
    };

    const spec = {
      seed,
      areaTitle: 'The Sunken Moonbridge',
      chapterLabel: 'Chapter I',
      cluesByTier,
      puzzle1: {
        targetLevers,
        leverClue: cluesByTier.explorer.leverClue,
        lockSpell,
        lockClue: cluesByTier.explorer.lockClue
      },
      puzzle2: {
        targetColor: targetColorObj.id,
        targetReceiver: targetReceiverObj.id,
        initialColor: initialColorObj.id,
        initialReceiver: initialReceiverObj.id,
        clue: cluesByTier.explorer.prismClue
      },
      puzzle3: {
        targetBell: targetBellObj.id,
        targetCount,
        bellClue: cluesByTier.explorer.bellClue,
        sanctuarySpell: sanctuaryChoice.spell,
        sanctuaryTarget: sanctuaryChoice.target,
        spellClue: cluesByTier.explorer.spellClue
      }
    };

    validateClueWordCounts(spec);
    return spec;
  }

  function getClues(spec, tierId) {
    if (!spec || !spec.cluesByTier) return null;
    return spec.cluesByTier[tierId] || spec.cluesByTier.explorer;
  }

  function leversMatch(leverState, targetLevers) {
    const activeIds = LEVER_DEFS.filter((d) => Boolean(leverState[d.id])).map((d) => d.id);
    if (activeIds.length !== targetLevers.length) return false;
    return targetLevers.every((id) => activeIds.includes(id));
  }

  window.Fantasia = window.Fantasia || {};
  window.Fantasia.WorldGen = {
    READING_TIERS,
    LENS_COLORS,
    MIRROR_TARGETS,
    LEVER_DEFS,
    BELL_DEFS,
    normalizeSeed,
    createRandomSeed,
    createWorldSpec,
    getClues,
    leversMatch,
    countWords,
    validateClueWordCounts
  };
})();
