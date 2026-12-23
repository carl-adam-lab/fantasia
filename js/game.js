/* ==========================================================================
   Fantasia — Main Game Controller (v2)
   3 Reading Tiers, direct drag mirror aiming, Moon-Shroom keepsakes,
   reactive canal frogs, evolving ambient harmony, and localStorage memory.
   ========================================================================== */

(function () {
  const SAVE_KEY = 'fantasia_world_v1';
  const KEEPSAKE_KEY = 'fantasia_keepsakes_v1';
  const WALK_SPEED = 240; // logical px per second
  const CAST_RANGE = 240;

  const { WorldGen, Audio, Stage } = window.Fantasia;

  const dom = {
    svg: document.getElementById('world-svg'),
    canvas: document.getElementById('fx-canvas'),
    seedPill: document.getElementById('seed-pill'),
    gems: Array.from(document.querySelectorAll('#moon-gems .gem')),
    btnTier: document.getElementById('btn-tier'),
    tierLabel: document.getElementById('tier-label'),
    btnNewSeed: document.getElementById('btn-new-seed'),
    btnChimes: document.getElementById('btn-chimes'),
    chimesLabel: document.getElementById('chimes-label'),
    btnReset: document.getElementById('btn-reset'),
    toast: document.getElementById('status-toast'),
    worldLabel: document.getElementById('world-label'),
    cluePlaque: document.getElementById('clue-plaque'),
    clueSource: document.getElementById('clue-source'),
    clueHint: document.getElementById('clue-hint'),
    clueWords: document.getElementById('clue-words'),
    wandBtns: Array.from(document.querySelectorAll('#wand-bar .wand-btn')),
    titleOverlay: document.getElementById('title-overlay'),
    btnBegin: document.getElementById('btn-begin'),
    completeDialog: document.getElementById('complete-dialog'),
    completeSummary: document.getElementById('complete-summary')
  };

  const stage = Stage.createStage({ svg: dom.svg, canvas: dom.canvas });

  let spec = null;
  let state = null;
  let keepsakes = { hasStarCharm: false, hasBabyMoth: false, readingTier: 'explorer' };
  let hasSaveOnBoot = false;
  let toastTimer = null;
  let labelTimer = null;
  let activeLabelState = null;
  let lastWordTap = { word: '', time: 0 };
  let bellTimer = null;
  let prismSolveTimer = null;
  let footstepAccum = 0;
  let walkTime = 0;
  let totalTime = 0;
  let blinkTimer = 3.2;
  let blinkClosed = false;
  let pendingAction = null;
  let targetWalkX = null;
  let heroFacing = 1;
  let activeClueKey = '';
  let lastZoneId = -1;
  let cameraSmoothedX = 0;
  let cameraSmoothedY = 0;
  let started = false;
  let lastFrameMs = performance.now();
  let frogCooldowns = [0, 0];
  let flightFinishTimer = null;

  // Pointer drag state for mirror sweeping, lever pulling & starlight wand ribbon
  let mirrorDrag = null;
  let leverDrag = null;
  let ribbonDrag = null;
  let flightPointerDown = false;
  let suppressWandClick = false;

  function loadKeepsakes() {
    try {
      const raw = localStorage.getItem(KEEPSAKE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        keepsakes.hasStarCharm = Boolean(parsed.hasStarCharm);
        keepsakes.hasBabyMoth = Boolean(parsed.hasBabyMoth);
        const validIds = WorldGen.READING_TIERS.map((t) => t.id);
        if (validIds.includes(parsed.readingTier)) {
          keepsakes.readingTier = parsed.readingTier;
        }
      }
    } catch (_) {
      // Ignore storage errors
    }
  }

  function saveKeepsakes() {
    try {
      localStorage.setItem(KEEPSAKE_KEY, JSON.stringify(keepsakes));
    } catch (_) {
      // Ignore storage errors
    }
  }

  function currentClues() {
    return WorldGen.getClues(spec, keepsakes.readingTier);
  }

  function solvedCount() {
    return (
      (state.puzzle1Solved ? 1 : 0) +
      (state.puzzle2Solved ? 1 : 0) +
      (state.puzzle3Solved ? 1 : 0)
    );
  }

  function createFreshState(seed) {
    spec = WorldGen.createWorldSpec(seed);
    return {
      seed: spec.seed,
      heroX: 152,
      levers: { moon: false, leaf: false, owl: false },
      puzzle1Solved: false,
      lensColor: spec.puzzle2.initialColor,
      mirrorTarget: spec.puzzle2.initialReceiver,
      puzzle2Solved: false,
      bellsSolved: false,
      mossBloomed: false,
      lanternLit: false,
      shroomsBloomed: keepsakes.hasStarCharm,
      puzzle3Solved: false,
      areaComplete: false,
      chimesEnabled: Audio.isEnabled(),
      // permanent keepsake mirrors for stage rendering
      hasStarCharm: keepsakes.hasStarCharm,
      hasBabyMoth: keepsakes.hasBabyMoth,
      readingTier: keepsakes.readingTier,
      // transient UI state
      activeSpell: null,
      bellBuffer: [],
      bellEvaluating: false,
      mirrorDragY: null,
      flightActive: false,
      flightX: 2125,
      flightY: 445,
      flightVX: 0,
      flightTargetX: 1920,
      flightTargetY: -95,
      flightStarsLit: [false, false, false, false, false, false]
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.seed) return null;
      hasSaveOnBoot = true;
      spec = WorldGen.createWorldSpec(parsed.seed);
      const savedChimes = typeof parsed.chimesEnabled === 'boolean' ? parsed.chimesEnabled : Audio.isEnabled();
      Audio.setEnabled(savedChimes);
      return {
        seed: spec.seed,
        heroX: clampHeroX(Number(parsed.heroX) || 168, parsed),
        levers: {
          moon: Boolean(parsed.levers && parsed.levers.moon),
          leaf: Boolean(parsed.levers && parsed.levers.leaf),
          owl: Boolean(parsed.levers && parsed.levers.owl)
        },
        puzzle1Solved: Boolean(parsed.puzzle1Solved),
        lensColor: parsed.lensColor || spec.puzzle2.initialColor,
        mirrorTarget: parsed.mirrorTarget || spec.puzzle2.initialReceiver,
        puzzle2Solved: Boolean(parsed.puzzle2Solved),
        bellsSolved: Boolean(parsed.bellsSolved),
        mossBloomed: Boolean(parsed.mossBloomed),
        lanternLit: Boolean(parsed.lanternLit),
        shroomsBloomed: Boolean(parsed.shroomsBloomed || keepsakes.hasStarCharm),
        puzzle3Solved: Boolean(parsed.puzzle3Solved),
        areaComplete: Boolean(parsed.areaComplete),
        chimesEnabled: savedChimes,
        hasStarCharm: keepsakes.hasStarCharm,
        hasBabyMoth: keepsakes.hasBabyMoth,
        readingTier: keepsakes.readingTier,
        activeSpell: null,
        bellBuffer: [],
        bellEvaluating: false,
        mirrorDragY: null,
        flightActive: false,
        flightX: 2125,
        flightY: 445,
        flightVX: 0,
        flightTargetX: 1920,
        flightTargetY: -95,
        flightStarsLit: [false, false, false, false, false, false]
      };
    } catch (_) {
      return null;
    }
  }

  function saveState() {
    if (!state) return;
    try {
      const toSave = {
        seed: state.seed,
        heroX: Math.round(state.heroX),
        levers: state.levers,
        puzzle1Solved: state.puzzle1Solved,
        lensColor: state.lensColor,
        mirrorTarget: state.mirrorTarget,
        puzzle2Solved: state.puzzle2Solved,
        bellsSolved: state.bellsSolved,
        mossBloomed: state.mossBloomed,
        lanternLit: state.lanternLit,
        shroomsBloomed: state.shroomsBloomed,
        puzzle3Solved: state.puzzle3Solved,
        areaComplete: state.areaComplete,
        chimesEnabled: state.chimesEnabled
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(toSave));
    } catch (_) {
      // Ignore storage quota / private mode failures
    }
  }

  function clampHeroX(x, st = state) {
    let max = 525;
    if (st && st.puzzle1Solved) max = 1265;
    if (st && st.puzzle2Solved) max = 2240;
    return Math.max(85, Math.min(max, x));
  }

  function showObjectLabel(wx, wy, text, duration = 1900) {
    if (!dom.worldLabel) return;
    activeLabelState = { wx, wy, text };
    dom.worldLabel.textContent = text;
    dom.worldLabel.hidden = false;
    positionWorldLabel();
    window.clearTimeout(labelTimer);
    labelTimer = window.setTimeout(() => {
      activeLabelState = null;
      dom.worldLabel.hidden = true;
    }, duration);
  }

  function positionWorldLabel() {
    if (!activeLabelState || !dom.worldLabel || dom.worldLabel.hidden) return;
    const pos = stage.worldToScreen(activeLabelState.wx, activeLabelState.wy);
    const maxX = Math.max(80, window.innerWidth - 80);
    const clampedX = Math.max(80, Math.min(maxX, pos.x));
    const clampedY = Math.max(90, pos.y);
    dom.worldLabel.style.left = `${clampedX.toFixed(1)}px`;
    dom.worldLabel.style.top = `${clampedY.toFixed(1)}px`;
  }

  function glimmerNounInWorld(rawWord) {
    const clean = rawWord.toLowerCase().replace(/[^a-z]/g, '');
    const map = {
      moon:      { zone: 1, key: 'lever-moon', x: 308, y: 360, label: 'Moon Lever' },
      moons:     { zone: 1, key: 'lever-moon', x: 308, y: 360, label: 'Moon Lever' },
      moonlight: { zone: 1, key: 'lever-moon', x: 308, y: 360, label: 'Moon Lever' },
      leaf:      { zone: 1, key: 'lever-leaf', x: 404, y: 360, label: 'Leaf Lever' },
      leaves:    { zone: 1, key: 'lever-leaf', x: 404, y: 360, label: 'Leaf Lever' },
      sprout:    { zone: 1, key: 'lever-leaf', x: 404, y: 360, label: 'Leaf Lever' },
      owl:       { zone: 1, key: 'lever-owl',  x: 500, y: 360, label: 'Owl Lever' },
      bird:      { zone: 1, key: 'lever-owl',  x: 500, y: 360, label: 'Owl Lever' },
      birds:     { zone: 1, key: 'lever-owl',  x: 500, y: 360, label: 'Owl Lever' },
      gate:      { zone: 1, key: 'sluiceLock', x: 568, y: 440, label: 'Gate Lock' },
      lock:      { zone: 1, key: 'sluiceLock', x: 568, y: 440, label: 'Gate Lock' },
      mushrooms: { zone: 1, key: 'shrooms',    x: 102, y: 495, label: 'Moon-Shrooms' },
      star:      { zone: 2, key: 'arch',       x: 1598, y: 245, label: 'Star Arch' },
      arch:      { zone: 2, key: 'arch',       x: 1598, y: 245, label: 'Star Arch' },
      frog:      { zone: 2, key: 'frogStatue', x: 1598, y: 448, label: 'Frog Statue' },
      tall:      { zone: 3, key: 'bellTall',   x: 1775, y: 332, label: 'Tall Gold Bell' },
      round:     { zone: 3, key: 'bellRound',  x: 1865, y: 344, label: 'Round Silver Bell' },
      moss:      { zone: 3, key: 'moss',       x: 1955, y: 422, label: 'Star Moss' },
      lantern:   { zone: 3, key: 'lantern',    x: 2042, y: 392, label: 'Dark Lantern' },
      lamp:      { zone: 3, key: 'lantern',    x: 2042, y: 392, label: 'Dark Lantern' }
    };
    let entry = map[clean];
    // Context-aware Owl: in Zone 2 highlight Owl Statue, in Zone 1 highlight Owl Lever
    if (clean === 'owl' && state.heroX >= 780) {
      entry = { zone: 2, key: 'owlStatue', x: 1618, y: 360, label: 'Owl Statue' };
    }
    if (!entry) return false;
    stage.pulseElement(entry.key);
    stage.spawnRing(entry.x, entry.y + 30, '#f5cf76', 58);
    showObjectLabel(entry.x, entry.y, entry.label, 2100);
    return true;
  }

  function showToast(msg, duration = 2600) {
    if (!dom.toast) return;
    dom.toast.textContent = msg;
    dom.toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      dom.toast.hidden = true;
    }, duration);
  }

  function setActiveSpell(spell) {
    state.activeSpell = state.activeSpell === spell ? null : spell;
    dom.wandBtns.forEach((btn) => {
      const isMatch = btn.dataset.spell === state.activeSpell;
      btn.setAttribute('aria-pressed', String(isMatch));
    });
    if (state.activeSpell) {
      Audio.spellSelect(state.activeSpell);
      dom.clueHint.textContent = `Tap something to cast ${state.activeSpell}`;
    } else {
      dom.clueHint.textContent = 'Tap words as you read';
    }
  }

  function clearSpell() {
    state.activeSpell = null;
    dom.wandBtns.forEach((btn) => btn.setAttribute('aria-pressed', 'false'));
    dom.clueHint.textContent = 'Tap words as you read';
  }

  function renderClue(sourceLabel, sentence, key) {
    if (activeClueKey === key) return;
    activeClueKey = key;
    dom.clueSource.textContent = sourceLabel;
    dom.clueWords.innerHTML = '';

    const words = sentence.trim().split(/\s+/);
    const spellWords = new Set(['LIGHT', 'BLOOM', 'LIFT']);
    words.forEach((word, index) => {
      const clean = word.replace(/[^A-Z]/g, '');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'word-chip';
      if (spellWords.has(clean) && word === word.toUpperCase()) {
        btn.classList.add('is-spell-word');
      }
      btn.textContent = word;
      let holdTimer = null;
      btn.addEventListener('pointerdown', () => {
        holdTimer = window.setTimeout(() => {
          Audio.unlock();
          if (glimmerNounInWorld(word)) Audio.wordTap(index + 2);
        }, 450);
      });
      const cancelHold = () => {
        window.clearTimeout(holdTimer);
      };
      btn.addEventListener('pointerup', cancelHold);
      btn.addEventListener('pointerleave', cancelHold);
      btn.addEventListener('pointercancel', cancelHold);
      btn.addEventListener('click', () => {
        Audio.unlock();
        Audio.wordTap(index);
        dom.clueWords.querySelectorAll('.word-chip').forEach((w) => w.classList.remove('is-highlighted'));
        btn.classList.add('is-highlighted');
        window.setTimeout(() => btn.classList.remove('is-highlighted'), 680);

        const now = Date.now();
        if (lastWordTap.word === word && now - lastWordTap.time < 900) {
          glimmerNounInWorld(word);
          lastWordTap = { word: '', time: 0 };
        } else {
          lastWordTap = { word, time: now };
        }
      });
      dom.clueWords.appendChild(btn);
    });

    dom.cluePlaque.classList.remove('is-updated');
    void dom.cluePlaque.offsetWidth;
    dom.cluePlaque.classList.add('is-updated');
    window.setTimeout(() => dom.cluePlaque.classList.remove('is-updated'), 650);
  }

  function syncZoneClue(force = false) {
    if (force) activeClueKey = '';
    const clues = currentClues();
    const x = state.heroX;
    if (x < 780) {
      if (!state.puzzle1Solved) {
        const leversOk = WorldGen.leversMatch(state.levers, spec.puzzle1.targetLevers);
        if (leversOk) {
          renderClue('Gate Pedestal', clues.lockClue, `p1-lock-${keepsakes.readingTier}`);
        } else {
          renderClue('Mossy Stone', clues.leverClue, `p1-levers-${keepsakes.readingTier}`);
        }
      } else {
        renderClue('Sluice Bridge', 'Walk east to the prism courtyard.', 'p1-done');
      }
    } else if (x < 1580) {
      if (!state.puzzle2Solved) {
        renderClue('Spirit Shrine', clues.prismClue, `p2-prism-${keepsakes.readingTier}`);
      } else {
        renderClue('Crystal Moonbridge', 'Cross the bridge to the sanctuary.', 'p2-done');
      }
    } else {
      if (!state.bellsSolved) {
        renderClue('Sanctuary Altar', clues.bellClue, `p3-bells-${keepsakes.readingTier}`);
      } else if (!state.puzzle3Solved) {
        renderClue('Sanctuary Altar', clues.spellClue, `p3-spell-${keepsakes.readingTier}`);
      } else {
        renderClue('Lunar Moth', 'Touch the moth or arch to fly!', 'p3-done');
      }
    }
  }

  function updateHud() {
    dom.seedPill.textContent = `Seed ${state.seed}`;
    dom.gems[0].classList.toggle('is-solved', state.puzzle1Solved);
    dom.gems[1].classList.toggle('is-solved', state.puzzle2Solved);
    dom.gems[2].classList.toggle('is-solved', state.puzzle3Solved);
    dom.btnChimes.setAttribute('aria-pressed', String(state.chimesEnabled));
    dom.chimesLabel.textContent = state.chimesEnabled ? 'Sound On' : 'Sound Off';
    const tierDef = WorldGen.READING_TIERS.find((t) => t.id === keepsakes.readingTier) || WorldGen.READING_TIERS[1];
    if (dom.tierLabel) dom.tierLabel.textContent = tierDef.label;
    Audio.setWorldHarmony(solvedCount());
  }

  function checkZoneArrival() {
    const zoneId = state.heroX < 780 ? 1 : state.heroX < 1580 ? 2 : 3;
    if (zoneId !== lastZoneId) {
      lastZoneId = zoneId;
      syncZoneClue(true);
      if (zoneId === 2) stage.pulseElement('clue2');
      if (zoneId === 3) stage.pulseElement('clue3');
    }
  }

  function walkTo(x, actionAfter = null) {
    const destX = clampHeroX(x);
    if (Math.abs(destX - state.heroX) < 6) {
      targetWalkX = null;
      if (actionAfter) actionAfter();
      return;
    }
    targetWalkX = destX;
    pendingAction = actionAfter;
  }

  function faceToward(worldX) {
    if (Math.abs(worldX - state.heroX) > 4) {
      heroFacing = worldX >= state.heroX ? 1 : -1;
    }
  }

  function castVisual(spell, targetX, targetY, success) {
    faceToward(targetX);
    stage.triggerCastPose(spell);
    const color = Stage.SPELL_COLORS[spell] || '#f5cf76';
    const wandTipX = state.heroX + heroFacing * 44;
    const wandTipY = Stage.getGroundY(state.heroX) - 74;
    stage.spawnCastArc(wandTipX, wandTipY, targetX, targetY, color);
    Audio.spellCast(success);
  }

  function checkSanctuaryCompletion() {
    if (state.puzzle3Solved) return;
    if (!state.bellsSolved) return;
    const targetOk =
      (spec.puzzle3.sanctuaryTarget === 'moss' && state.mossBloomed) ||
      (spec.puzzle3.sanctuaryTarget === 'lantern' && state.lanternLit);
    if (!targetOk) return;

    state.puzzle3Solved = true;
    const unlockedNewCompanion = !keepsakes.hasBabyMoth;
    if (unlockedNewCompanion) {
      keepsakes.hasBabyMoth = true;
      state.hasBabyMoth = true;
      saveKeepsakes();
    }
    saveState();
    updateHud();
    syncZoneClue(true);
    Audio.puzzleSolve();
    stage.spawnAwakeningWave(2125, 440, '#f5cf76');
    stage.spawnBurst(2125, 435, '#cde3d8', 26, 120);
    stage.spawnBurst(2245, 385, '#94d5ee', 28, 130);
    showToast(
      unlockedNewCompanion
        ? 'The ruins glow golden — touch the moth to fly!'
        : 'The Lunar Moth wakes — touch it to fly!'
    );
  }

  function checkPrismSolve() {
    window.clearTimeout(prismSolveTimer);
    if (state.puzzle2Solved) return;
    const matches =
      state.lensColor === spec.puzzle2.targetColor &&
      state.mirrorTarget === spec.puzzle2.targetReceiver;
    if (!matches) return;

    prismSolveTimer = window.setTimeout(() => {
      if (state.puzzle2Solved) return;
      if (
        state.lensColor === spec.puzzle2.targetColor &&
        state.mirrorTarget === spec.puzzle2.targetReceiver
      ) {
        state.puzzle2Solved = true;
        saveState();
        updateHud();
        syncZoneClue(true);
        Audio.puzzleSolve();
        const colorObj = WorldGen.LENS_COLORS.find((c) => c.id === state.lensColor);
        const colHex = colorObj ? colorObj.hex : '#6ecff6';
        stage.spawnAwakeningWave(1430, 490, colHex);
        stage.spawnBurst(1355, 495, colHex, 18, 95);
        stage.spawnBurst(1430, 490, '#e6f5ff', 22, 115);
        stage.spawnBurst(1505, 495, colHex, 18, 95);
        showToast('The Crystal Moonbridge shimmers solid!');
      }
    }, 260);
  }

  function evaluateBells() {
    if (state.bellsSolved) return;
    const count = state.bellBuffer.length;
    const allRightBell =
      count > 0 && state.bellBuffer.every((entry) => entry.bell === spec.puzzle3.targetBell);

    state.bellEvaluating = false;
    if (allRightBell && count === spec.puzzle3.targetCount) {
      state.bellsSolved = true;
      state.bellBuffer = [];
      saveState();
      updateHud();
      syncZoneClue(true);
      Audio.puzzleSolve();
      stage.spawnBurst(1820, 310, '#7ad8f5', 22, 100);
      stage.spawnBurst(2125, 435, '#9fd8b5', 16, 85);
      showToast('The moth opens its emerald eyes!');
      checkSanctuaryCompletion();
    } else if (count > 0) {
      state.bellBuffer = [];
      Audio.softReset();
      showToast('Listen closely — try counting the bell rings.');
    }
  }

  function startMothFlight() {
    window.clearTimeout(flightFinishTimer);
    clearSpell();
    targetWalkX = null;
    pendingAction = null;
    state.flightActive = true;
    state.flightX = 2125;
    state.flightY = 445;
    state.flightVX = 0;
    state.flightTargetX = 1920;
    state.flightTargetY = -95;
    state.flightStarsLit = [false, false, false, false, false, false];
    Audio.puzzleSolve();
    stage.spawnAwakeningWave(2125, 435, '#cde3d8');
    stage.spawnBurst(2125, 445, '#ffd86b', 24, 130);
    renderClue('Starlight Flight', 'Touch the sky stars to fly there!', 'flight-clue');
    showToast('Light up all 6 sky stars with the moth!', 3200);
  }

  function openCompleteDialog() {
    if (dom.completeDialog.open) return;
    state.areaComplete = true;
    saveState();
    Audio.areaComplete();
    dom.completeSummary.textContent =
      `You lit the sky constellation on Seed ${state.seed}! Try a new seed to rewire the levers, light beam, bells, and reading clues — your keepsakes stay with you.`;
    dom.completeDialog.showModal();
  }

  function flipLever(leverId, forcedState = null) {
    const leverDef = WorldGen.LEVER_DEFS.find((d) => d.id === leverId);
    if (!leverDef) return;

    const leverLabels = { moon: 'Moon Lever', leaf: 'Leaf Lever', owl: 'Owl Lever' };
    showObjectLabel(leverDef.x, 358, leverLabels[leverId] || `${leverDef.label} Lever`);

    const performFlip = () => {
      if (state.activeSpell) {
        castVisual(state.activeSpell, leverDef.x, 488, false);
        clearSpell();
        return;
      }
      const nextVal = forcedState === null ? !state.levers[leverId] : Boolean(forcedState);
      if (state.levers[leverId] === nextVal) return;
      state.levers[leverId] = nextVal;
      Audio.leverFlip(nextVal);
      stage.spawnBurst(leverDef.x, 398, nextVal ? '#f5cf76' : '#94a3b8', 10, 58);

      if (!state.puzzle1Solved) {
        const matched = WorldGen.leversMatch(state.levers, spec.puzzle1.targetLevers);
        if (matched) {
          Audio.stoneLatch();
          stage.pulseElement('sluiceLock');
          renderClue('Gate Pedestal', currentClues().lockClue, `p1-lock-${keepsakes.readingTier}`);
          showToast('The gate stone glows with magic!');
        } else {
          syncZoneClue(true);
        }
      }
      saveState();
    };

    if (Math.abs(state.heroX - leverDef.x) > 165) {
      walkTo(leverDef.x - 28, performFlip);
    } else {
      faceToward(leverDef.x);
      performFlip();
    }
  }

  function closestReceiverForY(y) {
    let best = WorldGen.MIRROR_TARGETS[0];
    let bestDist = Infinity;
    for (const t of WorldGen.MIRROR_TARGETS) {
      const d = Math.abs(t.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return best;
  }

  function cycleMirrorReceiver() {
    showObjectLabel(1145, 376, 'Mirror');
    const performMirror = () => {
      if (state.activeSpell) {
        castVisual(state.activeSpell, 1145, 435, false);
        clearSpell();
        return;
      }
      const ids = WorldGen.MIRROR_TARGETS.map((t) => t.id);
      const nextIdx = (ids.indexOf(state.mirrorTarget) + 1) % ids.length;
      state.mirrorTarget = ids[nextIdx];
      Audio.mirrorTurn(nextIdx);
      stage.pulseElement('mirror');
      const target = WorldGen.MIRROR_TARGETS[nextIdx];
      const colorObj = WorldGen.LENS_COLORS.find((c) => c.id === state.lensColor);
      stage.spawnBurst(target.x, target.y, colorObj ? colorObj.hex : '#f5cf76', 10, 62);
      saveState();
      checkPrismSolve();
    };

    if (Math.abs(state.heroX - 1145) > 220) {
      walkTo(1110, performMirror);
    } else {
      faceToward(1145);
      performMirror();
    }
  }

  function nearestSpellTarget(worldPt, maxDist = 95) {
    const candidates = [
      { action: 'secret-shrooms', x: 102, y: 518, done: state.shroomsBloomed || state.hasStarCharm },
      { action: 'sluice-lock',    x: 568, y: 478, done: state.puzzle1Solved },
      { action: 'target-moss',    x: 1955, y: 458, done: state.mossBloomed },
      { action: 'target-lantern', x: 2042, y: 440, done: state.lanternLit }
    ];
    let best = null;
    let bestDist = maxDist;
    for (const c of candidates) {
      if (c.done) continue;
      const d = Math.hypot(worldPt.x - c.x, worldPt.y - c.y);
      if (d <= bestDist) {
        bestDist = d;
        best = c.action;
      }
    }
    return best;
  }

  function handleWorldAction(action, worldPt) {
    Audio.unlock();

    if (!action) {
      // Calm interactive canal water — tap to ripple & call the glowing koi!
      if (!state.activeSpell && worldPt.y >= 622) {
        stage.attractKoi(worldPt.x, worldPt.y);
        Audio.frogHop();
        return;
      }
      // Forgiving wand casting: snap near-miss taps within 95px to spell targets,
      // and NEVER silently cancel an armed wand spell when walking!
      if (state.activeSpell) {
        const snappedAction = nearestSpellTarget(worldPt);
        if (snappedAction) {
          handleWorldAction(snappedAction, worldPt);
          return;
        }
      }
      walkTo(worldPt.x);
      return;
    }

    /* --- Inspectable Zone 2 Statues (shows clear floating label) --- */
    if (action === 'inspect-arch') {
      stage.pulseElement('arch');
      Audio.wordTap(5);
      showObjectLabel(1598, 245, 'Star Arch');
      return;
    }
    if (action === 'inspect-owl') {
      stage.pulseElement('owlStatue');
      Audio.wordTap(4);
      showObjectLabel(1618, 360, 'Owl Statue');
      return;
    }
    if (action === 'inspect-frog') {
      stage.pulseElement('frogStatue');
      Audio.frogHop();
      showObjectLabel(1598, 448, 'Frog Statue');
      return;
    }

    /* --- Ambient Canal Frogs --- */
    if (action === 'canal-frog-0' || action === 'canal-frog-1') {
      const idx = action === 'canal-frog-0' ? 0 : 1;
      stage.hopFrog(idx);
      Audio.frogHop();
      return;
    }

    /* --- Optional Secret: Tiny Moon-Shrooms --- */
    if (action === 'secret-shrooms') {
      showObjectLabel(102, 488, 'Moon-Shrooms');
      const actShrooms = () => {
        if (state.activeSpell === 'BLOOM') {
          castVisual('BLOOM', 102, 525, true);
          clearSpell();
          const firstTime = !keepsakes.hasStarCharm;
          state.shroomsBloomed = true;
          keepsakes.hasStarCharm = true;
          state.hasStarCharm = true;
          saveKeepsakes();
          saveState();
          Audio.secretCharm();
          stage.spawnBurst(102, 515, '#8ddbf5', 18, 88);
          stage.spawnBurst(state.heroX, Stage.getGroundY(state.heroX) - 88, '#f5cf76', 18, 72);
          showToast(firstTime ? 'You found the Starlight Hat Charm!' : 'The moon mushrooms sparkle warmly.');
        } else if (state.activeSpell) {
          castVisual(state.activeSpell, 102, 525, false);
          clearSpell();
          renderClue('Moon-Shrooms', 'Cast BLOOM on the tiny mushrooms.', 'shrooms-hint');
          showToast('Try a different wand word on the mushrooms.');
        } else {
          stage.pulseElement('shrooms');
          Audio.wordTap(1);
          renderClue('Moon-Shrooms', 'Cast BLOOM on the tiny mushrooms.', 'shrooms-read-' + Date.now());
        }
      };

      if (Math.abs(state.heroX - 102) > 200) {
        walkTo(155, actShrooms);
      } else {
        faceToward(102);
        actShrooms();
      }
      return;
    }

    /* --- Zone 1 --- */
    if (action === 'clue-zone1') {
      activeClueKey = '';
      renderClue('Mossy Stone', currentClues().leverClue, 'p1-levers-manual-' + Date.now());
      stage.pulseElement('clue1');
      Audio.wordTap(0);
      if (state.activeSpell) {
        castVisual(state.activeSpell, 215, 488, false);
        clearSpell();
      }
      return;
    }

    if (action.startsWith('lever-')) {
      flipLever(action.slice(6), null);
      return;
    }

    if (action === 'sluice-lock') {
      showObjectLabel(568, 434, 'Gate Lock');
      const clues = currentClues();
      const performLock = () => {
        const leversOk = WorldGen.leversMatch(state.levers, spec.puzzle1.targetLevers);
        if (state.puzzle1Solved) {
          if (state.activeSpell) {
            castVisual(state.activeSpell, 565, 468, true);
            clearSpell();
          } else {
            stage.pulseElement('sluiceLock');
            Audio.wordTap(4);
          }
          return;
        }

        if (!leversOk) {
          if (state.activeSpell) {
            castVisual(state.activeSpell, 565, 468, false);
            clearSpell();
          } else {
            Audio.softReset();
          }
          stage.pulseElement('clue1');
          renderClue('Mossy Stone', clues.leverClue, 'p1-levers-hint-' + Date.now());
          showToast('Check the levers on the Mossy Stone first.');
          return;
        }

        if (state.activeSpell === spec.puzzle1.lockSpell) {
          castVisual(state.activeSpell, 565, 468, true);
          clearSpell();
          state.puzzle1Solved = true;
          saveState();
          updateHud();
          syncZoneClue(true);
          Audio.puzzleSolve();
          stage.spawnAwakeningWave(568, 480, '#7ad8f5');
          stage.spawnBurst(666, 545, '#7ad8f5', 22, 115);
          showToast('The sluice gate opens and stepping stones rise!');
        } else if (state.activeSpell) {
          castVisual(state.activeSpell, 565, 468, false);
          clearSpell();
          renderClue('Gate Pedestal', clues.lockClue, 'p1-lock-hint-' + Date.now());
          showToast('Try a different wand word on the gate stone.');
        } else {
          stage.pulseElement('sluiceLock');
          Audio.wordTap(3);
          renderClue('Gate Pedestal', clues.lockClue, 'p1-lock-read-' + Date.now());
        }
      };

      if (Math.abs(state.heroX - 520) > 130) {
        walkTo(515, performLock);
      } else {
        faceToward(565);
        performLock();
      }
      return;
    }

    /* --- Zone 2 --- */
    if (action === 'clue-zone2') {
      if (!state.puzzle1Solved) {
        showToast('Open the sluice gate first.');
        walkTo(525);
        return;
      }
      renderClue('Spirit Shrine', currentClues().prismClue, 'p2-manual-' + Date.now());
      stage.pulseElement('clue2');
      Audio.wordTap(1);
      if (state.activeSpell) {
        castVisual(state.activeSpell, 895, 454, false);
        clearSpell();
      }
      return;
    }

    if (action === 'lens-wheel') {
      showObjectLabel(995, 384, 'Color Wheel');
      const performLens = () => {
        if (state.activeSpell) {
          castVisual(state.activeSpell, 995, 435, false);
          clearSpell();
          return;
        }
        const ids = WorldGen.LENS_COLORS.map((c) => c.id);
        const nextIdx = (ids.indexOf(state.lensColor) + 1) % ids.length;
        state.lensColor = ids[nextIdx];
        Audio.lensTurn(nextIdx);
        stage.pulseElement('lens');
        stage.spawnBurst(995, 435, WorldGen.LENS_COLORS[nextIdx].hex, 12, 68);
        saveState();
        checkPrismSolve();
      };

      if (Math.abs(state.heroX - 995) > 220) {
        walkTo(965, performLens);
      } else {
        faceToward(995);
        performLens();
      }
      return;
    }

    if (action === 'mirror-turn') {
      showObjectLabel(1145, 380, 'Mirror');
      cycleMirrorReceiver();
      return;
    }

    /* --- Zone 3 --- */
    if (action === 'clue-zone3') {
      const clues = currentClues();
      const text = state.bellsSolved ? clues.spellClue : clues.bellClue;
      renderClue('Sanctuary Altar', text, 'p3-manual-' + Date.now());
      stage.pulseElement('clue3');
      Audio.wordTap(2);
      if (state.activeSpell) {
        castVisual(state.activeSpell, 1665, 448, false);
        clearSpell();
      }
      return;
    }

    if (action === 'bell-tall' || action === 'bell-round') {
      const bellId = action === 'bell-tall' ? 'tall' : 'round';
      const bellX = bellId === 'tall' ? 1775 : 1865;
      showObjectLabel(bellX, 326, bellId === 'tall' ? 'Tall Gold Bell' : 'Round Silver Bell');

      const ringIt = () => {
        if (state.activeSpell) {
          castVisual(state.activeSpell, bellX, 392, false);
          clearSpell();
          return;
        }
        stage.swingBell(bellId);
        if (state.bellsSolved) {
          Audio.bellRing(bellId, 1);
          return;
        }
        if (state.bellBuffer.length < 4) {
          state.bellBuffer.push({ bell: bellId });
        } else {
          state.bellBuffer.push({ bell: bellId });
          state.bellBuffer = state.bellBuffer.slice(-4);
        }
        state.bellEvaluating = true;
        Audio.bellRing(bellId, state.bellBuffer.length);
        window.clearTimeout(bellTimer);
        bellTimer = window.setTimeout(evaluateBells, 1500);
      };

      if (Math.abs(state.heroX - bellX) > 240) {
        walkTo(bellX - 65, ringIt);
      } else {
        faceToward(bellX);
        ringIt();
      }
      return;
    }

    if (action === 'target-moss' || action === 'target-lantern') {
      const isMoss = action === 'target-moss';
      const tx = isMoss ? 1955 : 2042;
      const ty = isMoss ? 452 : 440;
      showObjectLabel(tx, isMoss ? 416 : 386, isMoss ? 'Star Moss' : 'Dark Lantern');

      const act = () => {
        const clues = currentClues();
        if (!state.activeSpell) {
          stage.pulseElement(isMoss ? 'moss' : 'lantern');
          Audio.wordTap(isMoss ? 3 : 5);
          renderClue('Sanctuary Altar', state.bellsSolved ? clues.spellClue : clues.bellClue, 'p3-prop-' + Date.now());
          showToast('Pick a wand word below to cast a spell.');
          return;
        }

        const chosen = state.activeSpell;
        if (isMoss && chosen === 'BLOOM') {
          castVisual(chosen, tx, ty, true);
          clearSpell();
          state.mossBloomed = true;
          saveState();
          checkSanctuaryCompletion();
        } else if (!isMoss && chosen === 'LIGHT') {
          castVisual(chosen, tx, ty, true);
          clearSpell();
          state.lanternLit = true;
          saveState();
          checkSanctuaryCompletion();
        } else {
          castVisual(chosen, tx, ty, false);
          clearSpell();
          showToast(`Try a different wand word on the ${isMoss ? 'star moss' : 'dark lantern'}.`);
        }
      };

      if (Math.abs(state.heroX - tx) > CAST_RANGE) {
        walkTo(tx - 115, act);
      } else {
        faceToward(tx);
        act();
      }
      return;
    }

    if (action === 'lunar-moth') {
      if (state.puzzle3Solved && !state.flightActive) {
        startMothFlight();
      } else if (state.activeSpell) {
        castVisual(state.activeSpell, 2125, 442, state.puzzle3Solved);
        clearSpell();
      } else {
        stage.spawnRing(2125, 442, state.puzzle3Solved ? '#cde3d8' : '#9aaac9', 72);
        Audio.wordTap(state.puzzle3Solved ? 6 : 0);
        if (!state.bellsSolved) {
          showToast('The moth is sleeping. Try the bells!');
        } else if (!state.puzzle3Solved) {
          showToast('Almost awake — read the Sanctuary Altar.');
        }
      }
      return;
    }

    if (action === 'sanctuary-arch') {
      if (state.puzzle3Solved && !state.flightActive) {
        walkTo(2125, startMothFlight);
      } else if (!state.puzzle3Solved) {
        walkTo(Math.min(2120, clampHeroX(2120)));
        showToast('Awaken the Lunar Moth to open the arch.');
      }
    }
  }

  function resetWorld(newSeed) {
    window.clearTimeout(bellTimer);
    window.clearTimeout(prismSolveTimer);
    window.clearTimeout(flightFinishTimer);
    pendingAction = null;
    targetWalkX = null;
    mirrorDrag = null;
    leverDrag = null;
    ribbonDrag = null;
    flightPointerDown = false;
    stage.clearRibbon();
    dom.svg.classList.remove('is-dragging');
    state = createFreshState(newSeed);
    state.chimesEnabled = Audio.isEnabled();
    lastZoneId = -1;
    activeClueKey = '';
    cameraSmoothedX = 0;
    cameraSmoothedY = 0;
    stage.setCamera(0, 0);
    clearSpell();
    saveState();
    updateHud();
    syncZoneClue(true);
    if (dom.completeDialog.open) {
      dom.completeDialog.close();
    }
    stage.spawnBurst(215, 488, '#f5cf76', 14, 72);
  }

  function bindEvents() {
    // Stage pointerdown with flight steering, mirror/lever drag, and ribbon cast support
    dom.svg.addEventListener('pointerdown', (e) => {
      if (!started) return;
      Audio.unlock();
      const worldPt = stage.screenToWorld(e.clientX, e.clientY);

      if (state.flightActive) {
        flightPointerDown = true;
        steerFlightTo(worldPt);
        stage.spawnBurst(worldPt.x, worldPt.y, '#ffd86b', 8, 52);
        return;
      }

      const hitEl = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      const action = hitEl ? hitEl.getAttribute('data-action') : null;

      if (action === 'mirror-turn' && !state.activeSpell) {
        const curTarget =
          WorldGen.MIRROR_TARGETS.find((t) => t.id === state.mirrorTarget) ||
          WorldGen.MIRROR_TARGETS[0];
        mirrorDrag = {
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startWorldY: worldPt.y,
          startTargetY: curTarget.y,
          moved: false,
          lastSnapId: curTarget.id
        };
        dom.svg.setPointerCapture(e.pointerId);
        dom.svg.classList.add('is-dragging');
        faceToward(1145);
        return;
      }

      if (action && action.startsWith('lever-') && !state.activeSpell) {
        leverDrag = {
          pointerId: e.pointerId,
          leverId: action.slice(6),
          startClientX: e.clientX,
          startClientY: e.clientY,
          moved: false
        };
        dom.svg.setPointerCapture(e.pointerId);
        return;
      }

      if (state.activeSpell) {
        ribbonDrag = {
          pointerId: e.pointerId,
          spell: state.activeSpell,
          startClientX: e.clientX,
          startClientY: e.clientY,
          moved: false,
          fromButton: false
        };
        return;
      }

      handleWorldAction(action, worldPt);
    });

    function steerFlightTo(worldPt) {
      const viewW = stage.getViewWidth();
      state.flightTargetX = Math.max(cameraSmoothedX + 70, Math.min(cameraSmoothedX + viewW - 70, worldPt.x));
      state.flightTargetY = Math.max(-255, Math.min(220, worldPt.y));
    }

    function updateRibbonPointer(e) {
      if (!ribbonDrag || e.pointerId !== ribbonDrag.pointerId) return;
      const dist = Math.hypot(e.clientX - ribbonDrag.startClientX, e.clientY - ribbonDrag.startClientY);
      if (dist > 10) {
        if (!ribbonDrag.moved) {
          ribbonDrag.moved = true;
          state.activeSpell = ribbonDrag.spell;
          dom.wandBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.spell === state.activeSpell)));
          Audio.spellSelect(ribbonDrag.spell);
          dom.clueHint.textContent = `Release onto an object to cast ${ribbonDrag.spell}`;
        }
        const worldPt = stage.screenToWorld(e.clientX, e.clientY);
        const col = Stage.SPELL_COLORS[ribbonDrag.spell] || '#f5cf76';
        const wandX = state.heroX + heroFacing * 44;
        const wandY = Stage.getGroundY(state.heroX) - 74;
        stage.pushRibbonPoint(worldPt.x, worldPt.y, col, ribbonDrag.fromButton ? null : wandX, ribbonDrag.fromButton ? null : wandY);

        const near = nearestSpellTarget(worldPt);
        if (near) {
          const map = {
            'secret-shrooms': { x: 102, y: 488, text: 'Moon-Shrooms' },
            'sluice-lock': { x: 568, y: 434, text: 'Gate Lock' },
            'target-moss': { x: 1955, y: 416, text: 'Star Moss' },
            'target-lantern': { x: 2042, y: 386, text: 'Dark Lantern' }
          };
          const info = map[near];
          if (info) showObjectLabel(info.x, info.y, info.text, 600);
        }
      }
    }

    window.addEventListener('pointermove', (e) => {
      if (state.flightActive && flightPointerDown) {
        steerFlightTo(stage.screenToWorld(e.clientX, e.clientY));
        return;
      }
      if (ribbonDrag && e.pointerId === ribbonDrag.pointerId) {
        updateRibbonPointer(e);
      }
    });

    function finishRibbonDrag(e) {
      flightPointerDown = false;
      if (!ribbonDrag || e.pointerId !== ribbonDrag.pointerId) return;
      const drag = ribbonDrag;
      ribbonDrag = null;
      stage.clearRibbon();

      if (drag.moved) {
        if (drag.fromButton) {
          suppressWandClick = true;
          window.setTimeout(() => { suppressWandClick = false; }, 120);
        }
        const worldPt = stage.screenToWorld(e.clientX, e.clientY);
        const topEl = document.elementFromPoint(e.clientX, e.clientY);
        const hitEl = topEl && topEl.closest ? topEl.closest('[data-action]') : null;
        const directAction = hitEl ? hitEl.getAttribute('data-action') : null;
        const nearAction = nearestSpellTarget(worldPt, 108);
        const targetAction = directAction || nearAction;
        if (targetAction) {
          handleWorldAction(targetAction, worldPt);
        }
      } else if (!drag.fromButton) {
        const worldPt = stage.screenToWorld(e.clientX, e.clientY);
        const hitEl = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
        handleWorldAction(hitEl ? hitEl.getAttribute('data-action') : null, worldPt);
      }
    }

    window.addEventListener('pointerup', finishRibbonDrag);
    window.addEventListener('pointercancel', finishRibbonDrag);

    dom.svg.addEventListener('pointermove', (e) => {
      if (mirrorDrag && e.pointerId === mirrorDrag.pointerId) {
        const dist = Math.hypot(
          e.clientX - mirrorDrag.startClientX,
          e.clientY - mirrorDrag.startClientY
        );
        if (dist > 8) {
          mirrorDrag.moved = true;
          const worldPt = stage.screenToWorld(e.clientX, e.clientY);
          // Dragging over the mirror itself uses comfortable 2.2x vertical offset;
          // dragging across the chasm aims directly at the tower Y coordinate.
          const rawAimY =
            worldPt.x >= 1350
              ? worldPt.y
              : mirrorDrag.startTargetY + (worldPt.y - mirrorDrag.startWorldY) * 2.2;
          state.mirrorDragY = Math.max(255, Math.min(505, rawAimY));

          const nearest = closestReceiverForY(state.mirrorDragY);
          if (nearest.id !== mirrorDrag.lastSnapId) {
            mirrorDrag.lastSnapId = nearest.id;
            const snapIdx = WorldGen.MIRROR_TARGETS.findIndex((t) => t.id === nearest.id);
            Audio.mirrorSweepTick(snapIdx);
            const labelMap = { arch: 'Star Arch', owl: 'Owl Statue', frog: 'Frog Statue' };
            showObjectLabel(nearest.x, nearest.y - 34, labelMap[nearest.id] || nearest.label, 1400);
          }
        }
        return;
      }

      if (leverDrag && e.pointerId === leverDrag.pointerId) {
        const dx = e.clientX - leverDrag.startClientX;
        const dy = e.clientY - leverDrag.startClientY;
        if (Math.hypot(dx, dy) > 12) {
          leverDrag.moved = true;
          const onGesture = Math.abs(dx) >= Math.abs(dy) ? dx > 0 : dy > 0;
          flipLever(leverDrag.leverId, onGesture);
          leverDrag = null;
        }
      }
    });

    function finishPointerDrag(e) {
      if (mirrorDrag && e.pointerId === mirrorDrag.pointerId) {
        const drag = mirrorDrag;
        mirrorDrag = null;
        dom.svg.classList.remove('is-dragging');
        if (drag.moved && typeof state.mirrorDragY === 'number') {
          const snapped = closestReceiverForY(state.mirrorDragY);
          state.mirrorTarget = snapped.id;
          state.mirrorDragY = null;
          const snapIdx = WorldGen.MIRROR_TARGETS.findIndex((t) => t.id === snapped.id);
          Audio.mirrorTurn(snapIdx);
          stage.pulseElement('mirror');
          const colorObj = WorldGen.LENS_COLORS.find((c) => c.id === state.lensColor);
          stage.spawnBurst(snapped.x, snapped.y, colorObj ? colorObj.hex : '#f5cf76', 12, 65);
          saveState();
          checkPrismSolve();
        } else {
          state.mirrorDragY = null;
          cycleMirrorReceiver();
        }
        return;
      }

      if (leverDrag && e.pointerId === leverDrag.pointerId) {
        const drag = leverDrag;
        leverDrag = null;
        if (!drag.moved) {
          flipLever(drag.leverId, null);
        }
      }
    }

    dom.svg.addEventListener('pointerup', finishPointerDrag);
    dom.svg.addEventListener('pointercancel', finishPointerDrag);

    // Wand buttons (tap toggles spell; drag pulls a starlight ribbon!)
    dom.wandBtns.forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        if (!started || state.flightActive) return;
        Audio.unlock();
        ribbonDrag = {
          pointerId: e.pointerId,
          spell: btn.dataset.spell,
          startClientX: e.clientX,
          startClientY: e.clientY,
          moved: false,
          fromButton: true
        };
      });
      btn.addEventListener('click', () => {
        if (suppressWandClick) return;
        Audio.unlock();
        setActiveSpell(btn.dataset.spell);
      });
    });

    // Reading tier cycle button (Sprout -> Explorer -> Storyteller)
    if (dom.btnTier) {
      dom.btnTier.addEventListener('click', () => {
        Audio.unlock();
        const ids = WorldGen.READING_TIERS.map((t) => t.id);
        const nextIdx = (ids.indexOf(keepsakes.readingTier) + 1) % ids.length;
        const nextTier = WorldGen.READING_TIERS[nextIdx];
        keepsakes.readingTier = nextTier.id;
        state.readingTier = nextTier.id;
        saveKeepsakes();
        updateHud();
        syncZoneClue(true);
        Audio.wordTap(5);
        showToast(`Reading Tier: ${nextTier.label}`);
      });
    }

    // HUD buttons
    dom.btnNewSeed.addEventListener('click', () => {
      Audio.unlock();
      const nextSeed = WorldGen.createRandomSeed(state.seed);
      resetWorld(nextSeed);
      Audio.wordTap(4);
      showToast(`New World Seed ${nextSeed} — keepsakes stay with you!`);
    });

    dom.btnReset.addEventListener('click', () => {
      Audio.unlock();
      resetWorld(state.seed);
      Audio.softReset();
      showToast(`Reset Seed ${state.seed} back to the start.`);
    });

    dom.btnChimes.addEventListener('click', () => {
      const enabled = Audio.toggle();
      state.chimesEnabled = enabled;
      saveState();
      updateHud();
    });

    // Title overlay entry (first gesture unlocks calm generative Web Audio)
    dom.btnBegin.addEventListener('click', () => {
      Audio.unlock();
      Audio.startAmbient();
      Audio.setWorldHarmony(solvedCount());
      Audio.wordTap(3);
      started = true;
      dom.titleOverlay.classList.add('is-hidden');
      window.setTimeout(() => {
        dom.titleOverlay.style.display = 'none';
      }, 480);
      syncZoneClue(true);
    });

    // Native <dialog> close handling (read & clear returnValue)
    dom.completeDialog.addEventListener('close', () => {
      const val = dom.completeDialog.returnValue;
      dom.completeDialog.returnValue = '';
      if (val === 'new-seed') {
        const nextSeed = WorldGen.createRandomSeed(state.seed);
        resetWorld(nextSeed);
        showToast(`New World Seed ${nextSeed} ready!`);
      } else if (val === 'fly-again') {
        startMothFlight();
      }
    });

    // Resize sync
    window.addEventListener('resize', () => {
      stage.resize();
      updateCamera(1);
    });
  }

  function updateCamera(dt) {
    const viewW = stage.getViewWidth();
    const desiredX = state.flightActive
      ? Stage.WORLD_W - viewW
      : Math.max(0, Math.min(Stage.WORLD_W - viewW, state.heroX - viewW * 0.36));
    const desiredY = state.flightActive ? -295 : 0;
    const lerp = dt >= 1 ? 1 : 1 - Math.exp(-(state.flightActive ? 2.6 : 5.2) * dt);
    cameraSmoothedX += (desiredX - cameraSmoothedX) * lerp;
    cameraSmoothedY += (desiredY - cameraSmoothedY) * lerp;
    stage.setCamera(cameraSmoothedX, cameraSmoothedY);
  }

  function tick(nowMs) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    totalTime += dt;

    frogCooldowns[0] = Math.max(0, frogCooldowns[0] - dt);
    frogCooldowns[1] = Math.max(0, frogCooldowns[1] - dt);

    // Walking movement
    let walking = false;
    if (targetWalkX !== null) {
      const dx = targetWalkX - state.heroX;
      const step = WALK_SPEED * dt;
      if (Math.abs(dx) <= step) {
        state.heroX = targetWalkX;
        targetWalkX = null;
        saveState();
        checkZoneArrival();
        if (pendingAction) {
          const fn = pendingAction;
          pendingAction = null;
          fn();
        }
      } else {
        heroFacing = dx > 0 ? 1 : -1;
        state.heroX += Math.sign(dx) * step;
        walking = true;
        footstepAccum += dt;
        if (footstepAccum >= 0.28) {
          footstepAccum = 0;
          Audio.footstep();
        }
        checkZoneArrival();

        // Reactive canal frogs hop as Lyra walks nearby
        if (frogCooldowns[0] <= 0 && Math.abs(state.heroX - 272) < 28) {
          frogCooldowns[0] = 6;
          stage.hopFrog(0);
          Audio.frogHop();
        }
        if (frogCooldowns[1] <= 0 && Math.abs(state.heroX - 1225) < 28) {
          frogCooldowns[1] = 6;
          stage.hopFrog(1);
          Audio.frogHop();
        }
      }
    }

    // Interactive Giant Lunar Moth Sky-Flight Finale!
    if (state.flightActive) {
      const dx = state.flightTargetX - state.flightX;
      const dy = state.flightTargetY - state.flightY;
      const dist = Math.hypot(dx, dy);
      const speed = 340;
      if (dist > 6) {
        const step = Math.min(dist, speed * dt);
        state.flightVX = (dx / dist) * speed;
        state.flightX += (dx / dist) * step;
        state.flightY += (dy / dist) * step;
      } else {
        state.flightVX *= 0.85;
      }

      if (Math.random() < 0.5) {
        stage.spawnBurst(state.flightX, state.flightY + 12, '#cde3d8', 1, 24);
      }

      // Check starlight constellation pickups
      let litCount = state.flightStarsLit.filter(Boolean).length;
      const newlyAllLitBefore = litCount === Stage.SKY_STARS.length;
      Stage.SKY_STARS.forEach((st, idx) => {
        if (state.flightStarsLit[idx]) return;
        const sd = Math.hypot(state.flightX - st.x, state.flightY - 35 - st.y);
        if (sd < 82) {
          state.flightStarsLit[idx] = true;
          litCount += 1;
          Audio.wordTap(litCount);
          stage.spawnBurst(st.x, st.y, '#ffd86b', 22, 110);
          stage.spawnRing(st.x, st.y, '#fff6db', 68);
        }
      });

      if (!newlyAllLitBefore && litCount === Stage.SKY_STARS.length) {
        Audio.secretCharm();
        stage.spawnAwakeningWave(1900, -140, '#ffd86b');
        showToast('You lit the whole constellation!', 2000);
        window.clearTimeout(flightFinishTimer);
        flightFinishTimer = window.setTimeout(() => {
          state.flightActive = false;
          state.heroX = 2110;
          openCompleteDialog();
        }, 1200);
      }
    } else if (started && state.puzzle3Solved && state.heroX >= 2180 && !state.areaComplete && !dom.completeDialog.open) {
      // Automatic Moth Flight launch when walking through the open arch
      startMothFlight();
    }

    // Natural eye blinking
    blinkTimer -= dt;
    if (blinkTimer <= 0) {
      if (blinkClosed) {
        blinkClosed = false;
        blinkTimer = 3.2 + Math.random() * 2.4;
      } else {
        blinkClosed = true;
        blinkTimer = 0.14;
      }
    }

    walkTime += dt;
    updateCamera(dt);
    positionWorldLabel();
    stage.updateWorldState(state, spec, totalTime);
    stage.updateHero({
      x: state.heroX,
      y: Stage.getGroundY(state.heroX),
      facing: heroFacing,
      walking,
      walkTime,
      activeSpell: state.activeSpell,
      blinkClosed,
      hasStarCharm: keepsakes.hasStarCharm,
      hasBabyMoth: keepsakes.hasBabyMoth,
      flightActive: state.flightActive
    });
    stage.renderCanvas(dt, totalTime);

    window.requestAnimationFrame(tick);
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && /^https?:/.test(window.location.protocol)) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Offline SW optional if blocked by local env
      });
    }
  }

  // Boot
  loadKeepsakes();
  state = loadState() || createFreshState(1042);
  if (hasSaveOnBoot) {
    dom.btnBegin.textContent = 'Continue Journey';
  }
  stage.resize();
  cameraSmoothedX = Math.max(0, Math.min(Stage.WORLD_W - stage.getViewWidth(), state.heroX - stage.getViewWidth() * 0.36));
  stage.setCamera(cameraSmoothedX);
  updateHud();
  syncZoneClue(true);
  bindEvents();
  registerServiceWorker();
  window.requestAnimationFrame(tick);
})();
