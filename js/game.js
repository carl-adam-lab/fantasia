/* ==========================================================================
   Fantasia — Main Game Controller, Reading Clue Plaque, Wand Spells & Save
   ========================================================================== */

(function () {
  const SAVE_KEY = 'fantasia_world_v1';
  const WALK_SPEED = 240; // logical px per second
  const CAST_RANGE = 240;

  const { WorldGen, Audio, Stage } = window.Fantasia;

  const dom = {
    svg: document.getElementById('world-svg'),
    canvas: document.getElementById('fx-canvas'),
    seedPill: document.getElementById('seed-pill'),
    gems: Array.from(document.querySelectorAll('#moon-gems .gem')),
    btnNewSeed: document.getElementById('btn-new-seed'),
    btnChimes: document.getElementById('btn-chimes'),
    chimesLabel: document.getElementById('chimes-label'),
    btnReset: document.getElementById('btn-reset'),
    toast: document.getElementById('status-toast'),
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
  let hasSaveOnBoot = false;
  let toastTimer = null;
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
  let started = false;
  let lastFrameMs = performance.now();

  function createFreshState(seed) {
    spec = WorldGen.createWorldSpec(seed);
    return {
      seed: spec.seed,
      heroX: 140,
      levers: { moon: false, leaf: false, owl: false },
      puzzle1Solved: false,
      lensColor: spec.puzzle2.initialColor,
      mirrorTarget: spec.puzzle2.initialReceiver,
      puzzle2Solved: false,
      bellsSolved: false,
      mossBloomed: false,
      lanternLit: false,
      puzzle3Solved: false,
      areaComplete: false,
      chimesEnabled: Audio.isEnabled(),
      // transient UI state
      activeSpell: null,
      bellBuffer: [],
      bellEvaluating: false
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
        heroX: clampHeroX(Number(parsed.heroX) || 140, parsed),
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
        puzzle3Solved: Boolean(parsed.puzzle3Solved),
        areaComplete: Boolean(parsed.areaComplete),
        chimesEnabled: savedChimes,
        activeSpell: null,
        bellBuffer: [],
        bellEvaluating: false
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
      btn.addEventListener('click', () => {
        Audio.unlock();
        Audio.wordTap(index);
        dom.clueWords.querySelectorAll('.word-chip').forEach((w) => w.classList.remove('is-highlighted'));
        btn.classList.add('is-highlighted');
        window.setTimeout(() => btn.classList.remove('is-highlighted'), 680);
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
    const x = state.heroX;
    if (x < 780) {
      if (!state.puzzle1Solved) {
        const leversOk = WorldGen.leversMatch(state.levers, spec.puzzle1.targetLevers);
        if (leversOk) {
          renderClue('Gate Pedestal', spec.puzzle1.lockClue, 'p1-lock');
        } else {
          renderClue('Mossy Stone', spec.puzzle1.leverClue, 'p1-levers');
        }
      } else {
        renderClue('Sluice Bridge', 'Walk east to the prism courtyard.', 'p1-done');
      }
    } else if (x < 1580) {
      if (!state.puzzle2Solved) {
        renderClue('Spirit Shrine', spec.puzzle2.clue, 'p2-prism');
      } else {
        renderClue('Crystal Moonbridge', 'Cross the bridge to the sanctuary.', 'p2-done');
      }
    } else {
      if (!state.bellsSolved) {
        renderClue('Sanctuary Altar', spec.puzzle3.bellClue, 'p3-bells');
      } else if (!state.puzzle3Solved) {
        renderClue('Sanctuary Altar', spec.puzzle3.spellClue, 'p3-spell');
      } else {
        renderClue('Great Arch', 'Step through the glowing arch.', 'p3-done');
      }
    }
  }

  function updateHud() {
    dom.seedPill.textContent = `Seed ${state.seed}`;
    dom.gems[0].classList.toggle('is-solved', state.puzzle1Solved);
    dom.gems[1].classList.toggle('is-solved', state.puzzle2Solved);
    dom.gems[2].classList.toggle('is-solved', state.puzzle3Solved);
    dom.btnChimes.setAttribute('aria-pressed', String(state.chimesEnabled));
    dom.chimesLabel.textContent = state.chimesEnabled ? 'Chimes On' : 'Chimes Off';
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
    saveState();
    updateHud();
    syncZoneClue(true);
    Audio.puzzleSolve();
    stage.spawnBurst(2125, 435, '#cde3d8', 26, 120);
    stage.spawnBurst(2245, 385, '#94d5ee', 28, 130);
    showToast('The Lunar Moth wakes and the Great Arch opens!');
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

  function openCompleteDialog() {
    if (dom.completeDialog.open) return;
    state.areaComplete = true;
    saveState();
    Audio.areaComplete();
    dom.completeSummary.textContent =
      `You solved Seed ${state.seed} and opened the Great Arch. Try a new seed to rewire the levers, light beam, bells, and reading clues.`;
    dom.completeDialog.showModal();
  }

  function handleWorldAction(action, worldPt) {
    Audio.unlock();

    // Direct tap on sky/ground -> walk there
    if (!action) {
      if (state.activeSpell) {
        // Gentle sparkle where tapped if walking
        clearSpell();
      }
      walkTo(worldPt.x);
      return;
    }

    /* --- Zone 1 --- */
    if (action === 'clue-zone1') {
      activeClueKey = '';
      renderClue('Mossy Stone', spec.puzzle1.leverClue, 'p1-levers-manual');
      stage.pulseElement('clue1');
      Audio.wordTap(0);
      if (state.activeSpell) {
        castVisual(state.activeSpell, 215, 488, false);
        clearSpell();
      }
      return;
    }

    if (action.startsWith('lever-')) {
      const leverId = action.slice(6);
      const leverDef = WorldGen.LEVER_DEFS.find((d) => d.id === leverId);
      if (!leverDef) return;

      const performFlip = () => {
        if (state.activeSpell) {
          castVisual(state.activeSpell, leverDef.x, 488, false);
          clearSpell();
          return;
        }
        state.levers[leverId] = !state.levers[leverId];
        Audio.leverFlip(state.levers[leverId]);
        stage.spawnBurst(leverDef.x, 452, state.levers[leverId] ? '#f5cf76' : '#94a3b8', 10, 58);

        if (!state.puzzle1Solved) {
          const matched = WorldGen.leversMatch(state.levers, spec.puzzle1.targetLevers);
          if (matched) {
            Audio.stoneLatch();
            stage.pulseElement('sluiceLock');
            renderClue('Gate Pedestal', spec.puzzle1.lockClue, 'p1-lock');
            showToast('The gate stone glows with magic!');
          } else {
            syncZoneClue(true);
          }
        }
        saveState();
      };

      if (Math.abs(state.heroX - leverDef.x) > 155) {
        walkTo(leverDef.x - 28, performFlip);
      } else {
        faceToward(leverDef.x);
        performFlip();
      }
      return;
    }

    if (action === 'sluice-lock') {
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
          renderClue('Mossy Stone', spec.puzzle1.leverClue, 'p1-levers-hint');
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
          stage.spawnBurst(666, 545, '#7ad8f5', 22, 115);
          showToast('The sluice gate opens and stepping stones rise!');
        } else if (state.activeSpell) {
          castVisual(state.activeSpell, 565, 468, false);
          clearSpell();
          renderClue('Gate Pedestal', spec.puzzle1.lockClue, 'p1-lock-hint');
          showToast('Try a different wand word on the gate stone.');
        } else {
          stage.pulseElement('sluiceLock');
          Audio.wordTap(3);
          renderClue('Gate Pedestal', spec.puzzle1.lockClue, 'p1-lock-read');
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
      renderClue('Spirit Shrine', spec.puzzle2.clue, 'p2-manual-' + Date.now());
      stage.pulseElement('clue2');
      Audio.wordTap(1);
      if (state.activeSpell) {
        castVisual(state.activeSpell, 895, 454, false);
        clearSpell();
      }
      return;
    }

    if (action === 'lens-wheel') {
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
      return;
    }

    /* --- Zone 3 --- */
    if (action === 'clue-zone3') {
      const text = state.bellsSolved ? spec.puzzle3.spellClue : spec.puzzle3.bellClue;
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
      const tx = isMoss ? 1960 : 2040;
      const ty = isMoss ? 452 : 445;

      const act = () => {
        if (!state.activeSpell) {
          stage.pulseElement(isMoss ? 'moss' : 'lantern');
          Audio.wordTap(isMoss ? 3 : 5);
          renderClue('Sanctuary Altar', state.bellsSolved ? spec.puzzle3.spellClue : spec.puzzle3.bellClue, 'p3-prop-' + Date.now());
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
      if (state.activeSpell) {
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
      if (state.puzzle3Solved) {
        walkTo(2215, openCompleteDialog);
      } else {
        walkTo(Math.min(2120, clampHeroX(2120)));
        showToast('Awaken the Lunar Moth to open the arch.');
      }
    }
  }

  function resetWorld(newSeed) {
    window.clearTimeout(bellTimer);
    window.clearTimeout(prismSolveTimer);
    pendingAction = null;
    targetWalkX = null;
    state = createFreshState(newSeed);
    state.chimesEnabled = Audio.isEnabled();
    lastZoneId = -1;
    activeClueKey = '';
    cameraSmoothedX = 0;
    stage.setCamera(0);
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
    // Stage pointerdown (SVG coordinate accurate via getScreenCTM().inverse())
    dom.svg.addEventListener('pointerdown', (e) => {
      if (!started) return;
      const worldPt = stage.screenToWorld(e.clientX, e.clientY);
      const hitEl = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      const action = hitEl ? hitEl.getAttribute('data-action') : null;
      handleWorldAction(action, worldPt);
    });

    // Wand buttons
    dom.wandBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        Audio.unlock();
        setActiveSpell(btn.dataset.spell);
      });
    });

    // HUD buttons
    dom.btnNewSeed.addEventListener('click', () => {
      Audio.unlock();
      const nextSeed = WorldGen.createRandomSeed(state.seed);
      resetWorld(nextSeed);
      Audio.wordTap(4);
      showToast(`New World Seed ${nextSeed} — all clues & puzzles rewired!`);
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

    // Title overlay entry (first gesture unlocks calm Web Audio)
    dom.btnBegin.addEventListener('click', () => {
      Audio.unlock();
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
    const desired = Math.max(0, Math.min(Stage.WORLD_W - viewW, state.heroX - viewW * 0.36));
    const lerp = dt >= 1 ? 1 : 1 - Math.exp(-5.2 * dt);
    cameraSmoothedX += (desired - cameraSmoothedX) * lerp;
    stage.setCamera(cameraSmoothedX);
  }

  function tick(nowMs) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    totalTime += dt;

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
      }
    }

    // Automatic celebration entry when walking through open arch
    if (started && state.puzzle3Solved && state.heroX >= 2180 && !state.areaComplete && !dom.completeDialog.open) {
      openCompleteDialog();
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
    stage.updateWorldState(state, spec, totalTime);
    stage.updateHero({
      x: state.heroX,
      y: Stage.getGroundY(state.heroX),
      facing: heroFacing,
      walking,
      walkTime,
      activeSpell: state.activeSpell,
      blinkClosed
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
