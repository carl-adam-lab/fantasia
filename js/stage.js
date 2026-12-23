/* ==========================================================================
   Fantasia — Unified Panoramic SVG Stage + Ambient Canvas FX
   Logical world: 2400 x 768. Camera pans horizontally inside 1024x768+ view.
   ========================================================================== */

(function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const WORLD_W = 2400;
  const WORLD_H = 768;

  const SKY_STARS = [
    { id: 0, x: 1580, y: -60 },
    { id: 1, x: 1700, y: -165 },
    { id: 2, x: 1850, y: -215 },
    { id: 3, x: 2010, y: -195 },
    { id: 4, x: 2145, y: -120 },
    { id: 5, x: 2235, y: -35 }
  ];

  const SPELL_COLORS = {
    LIGHT: '#f5cf76',
    BLOOM: '#9fd8b5',
    LIFT: '#7ad8f5'
  };

  function el(tag, attrs = {}, parent = null) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function getGroundY(x) {
    if (x <= 780) return 545;
    if (x >= 850) return 495;
    const t = (x - 780) / (850 - 780);
    return 545 - t * 50;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function createStage({ svg, canvas }) {
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let cameraX = 0;
    let cameraY = 0;
    let viewW = 1024;
    let lastSpec = null;
    let lastHeroSnap = { x: 152, color: '#f5e1a4' };
    let lastWaterState = { lensHex: '#f5cf76', lanternLit: false };

    const refs = {};

    // Build SVG defs and scene graph
    const defs = el('defs', {}, svg);
    buildDefs(defs);

    const layerSky = el('g', { id: 'layer-sky' }, svg);
    const layerFar = el('g', { id: 'layer-far' }, svg);
    const layerMid = el('g', { id: 'layer-mid' }, svg);
    const layerWater = el('g', { id: 'layer-water' }, svg);
    const layerArch = el('g', { id: 'layer-architecture' }, svg);
    const layerProps = el('g', { id: 'layer-props' }, svg);
    const layerBeam = el('g', { id: 'prism-beam' }, svg);
    const layerHero = el('g', { id: 'layer-hero' }, svg);
    const layerFore = el('g', { id: 'layer-fore', 'pointer-events': 'none' }, svg);
    const layerFx = el('g', { id: 'layer-svg-fx' }, svg);

    buildSky(layerSky);
    buildFarRuins(layerFar);
    buildMidRuins(layerMid);
    buildWater(layerWater);
    buildArchitecture(layerArch);
    buildZone1Props(layerProps, refs);
    buildZone2Props(layerProps, layerBeam, refs);
    buildZone3Props(layerProps, refs);
    buildCanalFrogs(layerProps, refs);
    buildHero(layerHero, refs);
    buildForegroundFrame(layerFore);

    // Ambient Canvas particle & burst system
    const ctx = canvas.getContext('2d');
    let canvasW = 1024;
    let canvasH = 768;
    let dpr = 1;
    const motes = [];
    const bursts = [];
    const rings = [];
    const waves = [];
    const ribbonPoints = [];
    let ribbonTether = null;
    const koi = [
      { x: 420, y: 672, vx: 22, vy: 0, targetX: null, targetY: null, color: '#f5cf76', phase: 0.4 },
      { x: 1320, y: 696, vx: -19, vy: 0, targetX: null, targetY: null, color: '#7ad8f5', phase: 2.3 }
    ];

    for (let i = 0; i < 28; i++) {
      motes.push({
        x: Math.random() * WORLD_W,
        y: 60 + Math.random() * 590,
        r: 1.1 + Math.random() * 2.1,
        vx: (Math.random() - 0.5) * 8,
        vy: -5 - Math.random() * 8,
        alpha: 0.16 + Math.random() * 0.34,
        phase: Math.random() * Math.PI * 2,
        color: i % 5 === 0 ? '#f5cf76' : i % 3 === 0 ? '#8ddbf5' : '#e6eef9'
      });
    }

    function resize() {
      const rect = svg.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const ratio = rect.width / rect.height;
      viewW = clamp(Math.round(WORLD_H * ratio), 960, 1440);
      cameraX = clamp(cameraX, 0, Math.max(0, WORLD_W - viewW));
      cameraY = clamp(cameraY, -340, 0);
      svg.setAttribute('viewBox', `${cameraX.toFixed(1)} ${cameraY.toFixed(1)} ${viewW} ${WORLD_H}`);

      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvasW = rect.width;
      canvasH = rect.height;
      canvas.width = Math.round(canvasW * dpr);
      canvas.height = Math.round(canvasH * dpr);
    }

    function screenToWorld(clientX, clientY) {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const ctm = svg.getScreenCTM();
      if (!ctm) return { x: cameraX + viewW * 0.5, y: 500 };
      const worldPt = pt.matrixTransform(ctm.inverse());
      return { x: worldPt.x, y: worldPt.y };
    }

    function worldToCanvas(wx, wy) {
      return {
        x: ((wx - cameraX) / viewW) * canvasW,
        y: ((wy - cameraY) / WORLD_H) * canvasH
      };
    }

    function worldToScreen(wx, wy) {
      return worldToCanvas(wx, wy);
    }

    function setCamera(targetX, targetY = 0) {
      cameraX = clamp(targetX, 0, Math.max(0, WORLD_W - viewW));
      cameraY = clamp(targetY, -340, 0);
      svg.setAttribute('viewBox', `${cameraX.toFixed(1)} ${cameraY.toFixed(1)} ${viewW} ${WORLD_H}`);
      layerFar.setAttribute('transform', `translate(${(cameraX * 0.35).toFixed(1)}, 0)`);
      layerMid.setAttribute('transform', `translate(${(cameraX * 0.16).toFixed(1)}, 0)`);
      layerFore.setAttribute('transform', `translate(${(-cameraX * 0.18).toFixed(1)}, 0)`);
      // Keep distant sky & moon subtly drifting
      refs.moonGroup.setAttribute('transform', `translate(${(cameraX * 0.72).toFixed(1)}, 0)`);
    }

    function getCameraX() {
      return cameraX;
    }

    function getViewWidth() {
      return viewW;
    }

    function spawnBurst(wx, wy, color = '#f5cf76', count = 16, speed = 85) {
      if (prefersReducedMotion) return;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const mag = speed * (0.45 + Math.random() * 0.8);
        bursts.push({
          x: wx,
          y: wy,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag - 18,
          r: 2 + Math.random() * 3,
          life: 0,
          maxLife: 0.7 + Math.random() * 0.45,
          color
        });
      }
    }

    function spawnRing(wx, wy, color = '#f5cf76', maxR = 88) {
      if (prefersReducedMotion) return;
      rings.push({
        x: wx,
        y: wy,
        r: 10,
        maxR,
        life: 0,
        maxLife: 0.95,
        color
      });
    }

    function spawnAwakeningWave(wx, wy, color = '#7ad8f5') {
      if (prefersReducedMotion) return;
      waves.push({
        x: wx,
        y: wy,
        r: 24,
        maxR: 920,
        life: 0,
        maxLife: 2.2,
        color
      });
      spawnBurst(wx, wy, color, 24, 150);
    }

    function pushRibbonPoint(wx, wy, color = '#f5cf76', fromX = null, fromY = null) {
      if (prefersReducedMotion) return;
      ribbonPoints.push({ x: wx, y: wy, life: 0, maxLife: 0.55, color });
      if (ribbonPoints.length > 36) ribbonPoints.shift();
      if (fromX !== null && fromY !== null) {
        ribbonTether = { fromX, fromY, toX: wx, toY: wy, color };
      }
      if (Math.random() < 0.45) {
        bursts.push({
          x: wx + (Math.random() - 0.5) * 10,
          y: wy + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 32,
          vy: -14 - Math.random() * 24,
          r: 1.8 + Math.random() * 2.2,
          life: 0,
          maxLife: 0.48,
          color
        });
      }
    }

    function clearRibbon() {
      ribbonTether = null;
    }

    function attractKoi(wx, wy) {
      const clampedY = clamp(wy, 642, 728);
      let nearest = koi[0];
      let bestDist = Infinity;
      for (const k of koi) {
        const d = Math.abs(k.x - wx);
        if (d < bestDist) {
          bestDist = d;
          nearest = k;
        }
      }
      nearest.targetX = clamp(wx, 120, WORLD_W - 120);
      nearest.targetY = clampedY;
      spawnRing(wx, clampedY, nearest.color, 54);
    }

    function spawnCastArc(fromX, fromY, toX, toY, color) {
      const midX = (fromX + toX) * 0.5;
      const midY = Math.min(fromY, toY) - 68;
      const d = `M ${fromX.toFixed(1)} ${fromY.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${toX.toFixed(1)} ${toY.toFixed(1)}`;
      const arcOuter = el(
        'path',
        {
          d,
          fill: 'none',
          stroke: color,
          'stroke-width': 10,
          'stroke-linecap': 'round',
          opacity: 0.42,
          class: 'cast-arc'
        },
        layerFx
      );
      const arcInner = el(
        'path',
        {
          d,
          fill: 'none',
          stroke: '#ffffff',
          'stroke-width': 3,
          'stroke-linecap': 'round',
          opacity: 0.92,
          class: 'cast-arc'
        },
        layerFx
      );
      spawnBurst(toX, toY, color, 20, 105);
      spawnRing(toX, toY, color, 74);
      window.setTimeout(() => {
        arcOuter.remove();
        arcInner.remove();
      }, 650);
    }

    function pulseElement(key) {
      const node = refs.pulseTargets[key];
      if (!node) return;
      node.classList.remove('is-pulsing');
      void node.getBoundingClientRect();
      node.classList.add('is-pulsing');
      window.setTimeout(() => node.classList.remove('is-pulsing'), 950);
    }

    function swingBell(bellId) {
      const node = bellId === 'tall' ? refs.bellTallSwing : refs.bellRoundSwing;
      if (!node) return;
      node.classList.remove('is-ringing');
      void node.getBoundingClientRect();
      node.classList.add('is-ringing');
      const bx = bellId === 'tall' ? 1775 : 1865;
      const by = bellId === 'tall' ? 390 : 400;
      spawnRing(bx, by, '#f5cf76', 96);
      window.setTimeout(() => node.classList.remove('is-ringing'), 1050);
    }

    function triggerCastPose(spell) {
      refs.heroGroup.classList.remove('is-casting');
      void refs.heroGroup.getBoundingClientRect();
      refs.heroGroup.classList.add('is-casting');
      const color = SPELL_COLORS[spell] || '#f5cf76';
      refs.wandGlow.setAttribute('fill', color);
      window.setTimeout(() => refs.heroGroup.classList.remove('is-casting'), 520);
    }

    function hopFrog(index) {
      const frog = refs.canalFrogs && refs.canalFrogs[index];
      if (!frog) return;
      frog.node.classList.remove('is-hopping');
      void frog.node.getBoundingClientRect();
      frog.node.classList.add('is-hopping');
      spawnRing(frog.x, frog.y + 4, '#94d5ee', 46);
      window.setTimeout(() => frog.node.classList.remove('is-hopping'), 680);
    }

    function updateHero({ x, y, facing, walking, walkTime, activeSpell, blinkClosed, hasStarCharm, hasBabyMoth, flightActive }) {
      const wandColor = activeSpell ? SPELL_COLORS[activeSpell] || '#f5cf76' : '#f5e1a4';
      lastHeroSnap = { x, color: wandColor };

      if (flightActive) {
        refs.heroGroup.setAttribute('opacity', '0');
        refs.heroShadow.setAttribute('opacity', '0');
        if (refs.heroAura) refs.heroAura.setAttribute('opacity', '0');
        if (refs.companionGroup) refs.companionGroup.setAttribute('opacity', '0');
        return;
      }

      refs.heroGroup.setAttribute('opacity', '1');
      refs.heroShadow.setAttribute('opacity', '1');

      const bob = walking && !prefersReducedMotion ? Math.abs(Math.sin(walkTime * 8.5)) * 5.5 : Math.sin(walkTime * 1.9) * 1.4;
      const tilt = walking && !prefersReducedMotion ? Math.sin(walkTime * 8.5) * 2.2 : 0;
      const scaleX = facing < 0 ? -1 : 1;
      refs.heroGroup.setAttribute(
        'transform',
        `translate(${x.toFixed(1)}, ${(y - bob).toFixed(1)}) scale(${scaleX}, 1) rotate(${tilt.toFixed(2)})`
      );
      refs.heroShadow.setAttribute(
        'transform',
        `translate(${x.toFixed(1)}, ${y.toFixed(1)})`
      );
      const legSwing = walking && !prefersReducedMotion ? Math.sin(walkTime * 8.5) * 7 : 0;
      refs.heroFootL.setAttribute('transform', `translate(${-legSwing.toFixed(1)}, 0)`);
      refs.heroFootR.setAttribute('transform', `translate(${legSwing.toFixed(1)}, 0)`);

      refs.wandStar.setAttribute('fill', wandColor);
      refs.wandGlow.setAttribute('fill', wandColor);
      refs.wandGlow.setAttribute('opacity', activeSpell ? '0.68' : '0.28');
      refs.wandGlow.setAttribute('r', activeSpell ? '15' : '9');

      // Soft ambient light halo around Lyra
      if (refs.heroAura) {
        refs.heroAura.setAttribute('cx', x.toFixed(1));
        refs.heroAura.setAttribute('cy', (y - 58).toFixed(1));
        refs.heroAura.setAttribute('opacity', activeSpell ? '0.32' : '0.16');
        refs.heroAuraStop.setAttribute('stop-color', wandColor);
      }

      // Starlight Hat Charm keepsake
      if (refs.heroHatCharm) {
        refs.heroHatCharm.setAttribute('opacity', hasStarCharm ? '1' : '0');
      }

      // Baby Luna Moth companion keepsake
      if (refs.companionGroup) {
        if (hasBabyMoth) {
          const cx = x - facing * 42 + (prefersReducedMotion ? 0 : Math.sin(walkTime * 1.8) * 6);
          const cy = y - 104 + (prefersReducedMotion ? 0 : Math.sin(walkTime * 2.9) * 8);
          const beat = prefersReducedMotion ? 1 : 0.85 + Math.sin(walkTime * 7.5) * 0.18;
          refs.companionGroup.setAttribute('opacity', '0.96');
          refs.companionGroup.setAttribute('transform', `translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`);
          refs.companionWingL.setAttribute('transform', `scale(${beat.toFixed(2)}, 1)`);
          refs.companionWingR.setAttribute('transform', `scale(${beat.toFixed(2)}, 1)`);
        } else {
          refs.companionGroup.setAttribute('opacity', '0');
        }
      }

      // Eye blink
      const eyeRy = blinkClosed ? '0.9' : '4.2';
      refs.heroEyeL.setAttribute('ry', eyeRy);
      refs.heroEyeR.setAttribute('ry', eyeRy);
      refs.heroPupilL.setAttribute('opacity', blinkClosed ? '0' : '1');
      refs.heroPupilR.setAttribute('opacity', blinkClosed ? '0' : '1');
    }

    function updateWorldState(state, spec, timeSec) {
      lastSpec = spec;
      const { WorldGen } = window.Fantasia;

      /* --- Puzzle 1: Levers, Conduit, Lock, Pillars --- */
      const leversMatched = WorldGen.leversMatch(state.levers, spec.puzzle1.targetLevers);
      for (const def of WorldGen.LEVER_DEFS) {
        const isOn = Boolean(state.levers[def.id]);
        const arm = refs.leverArms[def.id];
        const glow = refs.leverGlows[def.id];
        if (arm) {
          arm.setAttribute('transform', `rotate(${isOn ? 32 : -32} ${def.x} 525)`);
        }
        if (glow) {
          glow.setAttribute('opacity', isOn ? '0.95' : '0.22');
          glow.setAttribute('fill', isOn ? '#f5cf76' : '#64748b');
        }
        if (refs.leverConduits[def.id]) {
          refs.leverConduits[def.id].setAttribute('stroke', isOn ? '#f5cf76' : '#2f3d5e');
          refs.leverConduits[def.id].setAttribute('opacity', isOn ? '0.92' : '0.55');
        }
      }

      // Gate Padlock & shackle state
      if (state.puzzle1Solved) {
        refs.padlockShackle.setAttribute('transform', 'translate(0, -10)');
        refs.padlockKeyhole.setAttribute('fill', '#7ad8f5');
        refs.sluiceLockGlow.setAttribute('opacity', '0.78');
        refs.sluiceLockGlow.setAttribute('fill', '#7ad8f5');
        refs.sluiceGate.setAttribute('transform', 'translate(0, 128)');
        refs.steppingPillars.forEach((p, idx) => {
          p.setAttribute('transform', 'translate(0, 0)');
          p.setAttribute('data-raised', 'true');
          refs.steppingRunes[idx].setAttribute('opacity', '0.9');
        });
      } else {
        const readyGlow = leversMatched ? 0.65 + Math.sin(timeSec * 3.2) * 0.22 : 0.14;
        refs.padlockShackle.setAttribute('transform', 'translate(0, 0)');
        refs.padlockKeyhole.setAttribute('fill', leversMatched ? '#f5cf76' : '#1e2538');
        refs.sluiceLockGlow.setAttribute('opacity', readyGlow.toFixed(2));
        refs.sluiceLockGlow.setAttribute('fill', '#f5cf76');
        refs.sluiceGate.setAttribute('transform', 'translate(0, 0)');
        refs.steppingPillars.forEach((p, idx) => {
          p.setAttribute('transform', 'translate(0, 118)');
          refs.steppingRunes[idx].setAttribute('opacity', '0.15');
        });
      }

      /* --- Puzzle 2: 3-Gem Color Wheel, Silver Mirror, Live Light Beam, Moonbridge --- */
      const colorIds = WorldGen.LENS_COLORS.map((c) => c.id);
      const colorIdx = Math.max(0, colorIds.indexOf(state.lensColor));
      const colorObj = WorldGen.LENS_COLORS[colorIdx];
      const targetObj = WorldGen.MIRROR_TARGETS.find((t) => t.id === state.mirrorTarget) || WorldGen.MIRROR_TARGETS[0];

      // Rotate 3-gem wheel so active gem sits directly in the beam path (bottom=0, top-right=-120, top-left=-240)
      if (refs.colorWheelSpin) {
        refs.colorWheelSpin.setAttribute('transform', `rotate(${(-colorIdx * 120).toFixed(1)} 995 435)`);
      }
      refs.lensCrystal.setAttribute('fill', colorObj.hex);
      refs.lensAura.setAttribute('fill', colorObj.hex);
      refs.lensAura.setAttribute('opacity', '0.32');

      // Continuous beam endpoint while dragging, snapped endpoint at rest
      const isDraggingMirror = typeof state.mirrorDragY === 'number';
      let aimX = targetObj.x;
      let aimY = targetObj.y;
      if (isDraggingMirror) {
        aimY = clamp(state.mirrorDragY, 255, 505);
        // Smooth piecewise curve through arch(1598,282) -> owl(1618,392) -> frog(1598,478)
        if (aimY <= 392) {
          const t = clamp((aimY - 282) / (392 - 282), 0, 1);
          aimX = 1598 + t * (1618 - 1598);
        } else {
          const t = clamp((aimY - 392) / (478 - 392), 0, 1);
          aimX = 1618 + t * (1598 - 1618);
        }
      }

      // Angle mirror face smoothly toward live aim point
      const dx = aimX - 1145;
      const dy = aimY - 435;
      const beamAngleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const mirrorTilt = clamp(-28 + beamAngleDeg * 0.55, -54, 10);
      refs.mirrorHead.setAttribute('transform', `rotate(${mirrorTilt.toFixed(1)} 1145 435)`);
      if (isDraggingMirror) {
        refs.mirrorHead.style.transition = 'none';
      } else {
        refs.mirrorHead.style.transition = '';
      }

      // Live beam paths
      const skyToLens = 'M 995 0 L 995 435';
      const lensToMirror = 'M 995 435 L 1145 435';
      const mirrorToTarget = `M 1145 435 L ${aimX.toFixed(1)} ${aimY.toFixed(1)}`;

      refs.beamSky.setAttribute('d', skyToLens);
      refs.beamBounceOuter.setAttribute('d', `${lensToMirror} ${mirrorToTarget}`);
      refs.beamBounceOuter.setAttribute('stroke', colorObj.hex);
      refs.beamBounceCore.setAttribute('d', `${lensToMirror} ${mirrorToTarget}`);
      refs.beamImpact.setAttribute('cx', aimX.toFixed(1));
      refs.beamImpact.setAttribute('cy', aimY.toFixed(1));
      refs.beamImpact.setAttribute('fill', colorObj.hex);

      // Highlight active receiver glow (or closest within 42px while sweeping)
      WorldGen.MIRROR_TARGETS.forEach((t) => {
        const isLit = isDraggingMirror ? Math.abs(aimY - t.y) <= 42 : t.id === state.mirrorTarget;
        const isGoal = state.puzzle2Solved && t.id === spec.puzzle2.targetReceiver;
        refs.receiverGlows[t.id].setAttribute('fill', isLit ? colorObj.hex : '#475569');
        refs.receiverGlows[t.id].setAttribute('opacity', isGoal ? '0.98' : isLit ? '0.82' : '0.18');
      });

      // Optional Moon-Shrooms curiosity glow
      if (refs.shroomCaps && refs.shroomGlow) {
        const litShrooms = Boolean(state.shroomsBloomed || state.hasStarCharm);
        refs.shroomGlow.setAttribute('opacity', litShrooms ? (0.48 + Math.sin(timeSec * 2.4) * 0.14).toFixed(2) : '0');
        refs.shroomCaps.forEach((cap, idx) => {
          cap.setAttribute('fill', litShrooms ? (idx === 1 ? '#f5cf76' : '#8ddbf5') : '#4d4170');
        });
        refs.shroomSpots.setAttribute('opacity', litShrooms ? '0.95' : '0.18');
      }

      // Crystal Moonbridge
      if (state.puzzle2Solved) {
        refs.bridgeOutline.setAttribute('opacity', '0.18');
        refs.bridgeSolid.setAttribute('opacity', '1');
        refs.bridgeSolid.setAttribute('transform', 'translate(0, 0)');
        refs.bridgeGlowLine.setAttribute('stroke', colorObj.hex);
      } else {
        refs.bridgeOutline.setAttribute('opacity', '0.72');
        refs.bridgeSolid.setAttribute('opacity', '0');
        refs.bridgeSolid.setAttribute('transform', 'translate(0, 14)');
      }

      /* --- Puzzle 3: Bells, Moss, Lantern, Lunar Moth, Great Arch --- */
      const ringMarks = state.bellsSolved ? spec.puzzle3.targetCount : state.bellBuffer.length;
      refs.bellStars.forEach((star, idx) => {
        const lit = idx < ringMarks;
        const settled = state.bellsSolved;
        star.setAttribute('fill', settled ? '#7ad8f5' : lit ? '#f5cf76' : '#313d59');
        star.setAttribute('opacity', settled || lit ? '1' : '0.52');
        star.setAttribute('transform', lit && !settled ? 'scale(1.18)' : 'scale(1)');
      });

      // Bell beam glow if evaluating
      const evaluating = !state.bellsSolved && state.bellEvaluating;
      refs.bellBeamAccent.setAttribute(
        'stroke',
        state.bellsSolved ? '#7ad8f5' : evaluating ? '#f5cf76' : '#4b5c85'
      );

      // Dormant Star-Moss Planter (buds visible before BLOOM; big star-flowers open after)
      refs.mossBlooms.setAttribute('opacity', state.mossBloomed ? '1' : '0');
      refs.mossBlooms.setAttribute('transform', state.mossBloomed ? 'translate(0, 0)' : 'translate(0, 8)');
      if (refs.mossBuds) {
        refs.mossBuds.setAttribute('opacity', state.mossBloomed ? '0' : '1');
      }
      refs.mossTargetAura.setAttribute(
        'opacity',
        state.bellsSolved && !state.puzzle3Solved && spec.puzzle3.sanctuaryTarget === 'moss'
          ? (0.28 + Math.sin(timeSec * 3) * 0.14).toFixed(2)
          : state.mossBloomed
          ? '0.42'
          : '0'
      );

      // Clear-glass Candle Lantern
      refs.lanternFlame.setAttribute('opacity', state.lanternLit ? '1' : '0');
      refs.lanternGlass.setAttribute('fill', state.lanternLit ? 'rgba(255, 224, 130, 0.34)' : 'rgba(195, 220, 245, 0.16)');
      refs.lanternAura.setAttribute(
        'opacity',
        state.bellsSolved && !state.puzzle3Solved && spec.puzzle3.sanctuaryTarget === 'lantern'
          ? (0.3 + Math.sin(timeSec * 3) * 0.14).toFixed(2)
          : state.lanternLit
          ? '0.52'
          : '0'
      );

      // Spell-receptive shimmer rings shown whenever a wand spell is armed
      if (refs.spellRings) {
        const spellColor = state.activeSpell ? SPELL_COLORS[state.activeSpell] || '#f5cf76' : '#f5cf76';
        refs.spellRings.forEach((item) => {
          const visible = Boolean(state.activeSpell) && !item.isDone(state);
          item.el.setAttribute('opacity', visible ? '0.9' : '0');
          item.el.setAttribute('stroke', spellColor);
        });
      }

      // Giant Lunar Moth (grounded or interactive sky-flight!)
      lastWaterState = { lensHex: colorObj.hex, lanternLit: Boolean(state.lanternLit) };
      layerFore.setAttribute('opacity', state.flightActive ? '0' : '1');

      if (state.flightActive) {
        const fx = Number(state.flightX) || 2125;
        const fy = Number(state.flightY) || 440;
        const bank = clamp((Number(state.flightVX) || 0) * 0.04, -14, 14);
        const wingBeat = prefersReducedMotion ? 1 : 0.8 + Math.sin(timeSec * 8.2) * 0.24;
        refs.mothGroup.setAttribute('transform', `translate(${fx.toFixed(1)}, ${fy.toFixed(1)}) rotate(${bank.toFixed(1)})`);
        refs.mothWingsClosed.setAttribute('opacity', '0');
        refs.mothWingsOpen.setAttribute('opacity', '1');
        refs.mothWingL.setAttribute('transform', `scale(${wingBeat.toFixed(3)}, 1)`);
        refs.mothWingR.setAttribute('transform', `scale(${wingBeat.toFixed(3)}, 1)`);
        refs.mothEyes.setAttribute('opacity', '1');
        if (refs.mothRider) refs.mothRider.setAttribute('opacity', '1');
        if (refs.mothRiderCharm) refs.mothRiderCharm.setAttribute('opacity', state.hasStarCharm ? '1' : '0');
      } else {
        const mothBob = state.puzzle3Solved && !prefersReducedMotion ? Math.sin(timeSec * 2.1) * 9 - 22 : 0;
        refs.mothGroup.setAttribute('transform', `translate(2125, ${(485 + mothBob).toFixed(1)})`);
        if (refs.mothRider) refs.mothRider.setAttribute('opacity', '0');
        if (state.puzzle3Solved) {
          const wingBeat = prefersReducedMotion ? 1 : 0.92 + Math.sin(timeSec * 3.4) * 0.1;
          refs.mothWingsClosed.setAttribute('opacity', '0');
          refs.mothWingsOpen.setAttribute('opacity', '1');
          refs.mothWingL.setAttribute('transform', `scale(${wingBeat.toFixed(3)}, 1)`);
          refs.mothWingR.setAttribute('transform', `scale(${wingBeat.toFixed(3)}, 1)`);
          refs.mothEyes.setAttribute('opacity', '1');
        } else if (state.bellsSolved) {
          refs.mothWingsClosed.setAttribute('opacity', '0.92');
          refs.mothWingsOpen.setAttribute('opacity', '0.28');
          refs.mothEyes.setAttribute('opacity', '1');
        } else {
          refs.mothWingsClosed.setAttribute('opacity', '1');
          refs.mothWingsOpen.setAttribute('opacity', '0');
          refs.mothEyes.setAttribute('opacity', '0.18');
        }
      }

      // GRIS-style permanent world awakening layers
      if (refs.awakenedWaterfalls) refs.awakenedWaterfalls.setAttribute('opacity', state.puzzle1Solved ? '0.52' : '0');
      if (refs.awakenedLotuses) refs.awakenedLotuses.setAttribute('opacity', state.puzzle1Solved ? '0.95' : '0');
      if (refs.awakenedAurora) refs.awakenedAurora.setAttribute('opacity', state.puzzle2Solved ? (0.24 + Math.sin(timeSec * 0.9) * 0.04).toFixed(2) : '0');
      if (refs.awakenedBridgeConstellation) refs.awakenedBridgeConstellation.setAttribute('opacity', state.puzzle2Solved ? '0.9' : '0');
      if (refs.awakenedDawn) refs.awakenedDawn.setAttribute('opacity', state.puzzle3Solved ? '0.36' : '0');
      if (refs.awakenedArchVines) refs.awakenedArchVines.setAttribute('opacity', state.puzzle3Solved ? '1' : '0');

      // Sky constellation for interactive Moth Flight
      if (refs.skyConstellation) {
        const litArr = state.flightStarsLit || [];
        const anyLit = litArr.some(Boolean);
        refs.skyConstellation.setAttribute('opacity', state.flightActive || anyLit ? '1' : '0');
        refs.skyStarNodes.forEach((node, idx) => {
          const isLit = Boolean(litArr[idx]);
          node.core.setAttribute('fill', isLit ? '#fffbe6' : '#8aa0c7');
          node.glow.setAttribute('opacity', isLit ? '0.95' : (state.flightActive ? (0.28 + Math.sin(timeSec * 3.1 + idx) * 0.14).toFixed(2) : '0'));
          node.ring.setAttribute('opacity', isLit ? '0' : (state.flightActive ? '0.72' : '0'));
          node.shape.setAttribute('fill', isLit ? '#ffd86b' : '#415278');
          node.shape.setAttribute('transform', isLit ? 'scale(1.22)' : 'scale(1)');
        });
        refs.skyStarLinks.forEach((line, idx) => {
          const bothLit = Boolean(litArr[idx] && litArr[idx + 1]);
          line.setAttribute('stroke', bothLit ? '#ffd86b' : '#6c80a8');
          line.setAttribute('opacity', bothLit ? '0.95' : (state.flightActive ? '0.36' : '0'));
          line.setAttribute('stroke-width', bothLit ? '3.5' : '2');
        });
      }

      // Great Sanctuary Arch
      refs.archPortal.setAttribute('opacity', state.puzzle3Solved ? '0.96' : '0.14');
      refs.archSeal.setAttribute('opacity', state.puzzle3Solved ? '0' : '0.82');
      refs.archGlow.setAttribute(
        'opacity',
        state.puzzle3Solved ? (0.45 + Math.sin(timeSec * 2.2) * 0.14).toFixed(2) : '0'
      );

      // Clue stone soft shimmer when player hasn't solved that zone yet
      refs.stoneGlow1.setAttribute('opacity', !state.puzzle1Solved ? '0.8' : '0.28');
      refs.stoneGlow2.setAttribute('opacity', state.puzzle1Solved && !state.puzzle2Solved ? '0.88' : '0.28');
      refs.stoneGlow3.setAttribute('opacity', state.puzzle2Solved && !state.puzzle3Solved ? '0.88' : '0.28');
    }

    function renderCanvas(dt, timeSec) {
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, canvasW, canvasH);

      // Shimmering live canal reflections & bioluminescent koi
      if (cameraY > -150) {
        const reflections = [
          { wx: 615 + cameraX * 0.72, color: '#f5f1e2', w: 54, alpha: 0.12 },
          { wx: lastHeroSnap.x, color: '#a78bfa', w: 28, alpha: 0.15 },
          { wx: 1065, color: lastWaterState.lensHex, w: 68, alpha: 0.14 }
        ];
        if (lastWaterState.lanternLit) {
          reflections.push({ wx: 2042, color: '#ffcb6b', w: 46, alpha: 0.2 });
        }
        reflections.forEach((rf, idx) => {
          for (let row = 0; row < 4; row++) {
            const wy = 636 + row * 19;
            const shift = prefersReducedMotion ? 0 : Math.sin(timeSec * 1.9 + row * 1.3 + idx) * 6;
            const p = worldToCanvas(rf.wx + shift, wy);
            if (p.x < -80 || p.x > canvasW + 80) continue;
            ctx.globalAlpha = rf.alpha * (1 - row * 0.2);
            ctx.fillStyle = rf.color;
            ctx.beginPath();
            ctx.roundRect(p.x - (rf.w * (1 - row * 0.14)) * 0.5, p.y, rf.w * (1 - row * 0.14), 3.2, 2);
            ctx.fill();
          }
        });

        // Two calm bioluminescent Koi gliding beneath the canal surface
        for (const k of koi) {
          if (!prefersReducedMotion) {
            if (k.targetX !== null && k.targetY !== null) {
              const dx = k.targetX - k.x;
              const dy = k.targetY - k.y;
              const dist = Math.hypot(dx, dy);
              if (dist < 16) {
                k.targetX = null;
                k.targetY = null;
              } else {
                const spd = 85;
                k.vx += ((dx / dist) * spd - k.vx) * Math.min(1, dt * 3);
                k.vy += ((dy / dist) * spd - k.vy) * Math.min(1, dt * 3);
              }
            } else {
              const baseSpd = k.vx >= 0 ? 22 : -22;
              k.vx += (baseSpd - k.vx) * Math.min(1, dt * 1.5);
              k.vy += (Math.sin(timeSec * 0.9 + k.phase) * 7 - k.vy) * Math.min(1, dt * 2);
            }
            k.x += k.vx * dt;
            k.y = clamp(k.y + k.vy * dt, 646, 726);
            if (k.x < 90) k.vx = Math.abs(k.vx);
            if (k.x > WORLD_W - 90) k.vx = -Math.abs(k.vx);
          }

          if (k.x < cameraX - 40 || k.x > cameraX + viewW + 40) continue;
          const kp = worldToCanvas(k.x, k.y);
          const angle = Math.atan2(k.vy, k.vx);
          const tailWag = prefersReducedMotion ? 0 : Math.sin(timeSec * 7 + k.phase) * 4;
          ctx.save();
          ctx.translate(kp.x, kp.y);
          ctx.rotate(angle);
          // Soft under-water glow
          ctx.globalAlpha = 0.2;
          ctx.fillStyle = k.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, 18, 9, 0, 0, Math.PI * 2);
          ctx.fill();
          // Koi body + waving tail
          ctx.globalAlpha = 0.72;
          ctx.beginPath();
          ctx.ellipse(2, 0, 11, 4.4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(-7, 0);
          ctx.lineTo(-17, -4.5 + tailWag * 0.5);
          ctx.lineTo(-17, 4.5 + tailWag * 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // GRIS-style expanding Color Awakening waves
      for (let i = waves.length - 1; i >= 0; i--) {
        const w = waves[i];
        w.life += dt;
        const t = w.life / w.maxLife;
        if (t >= 1) {
          waves.splice(i, 1);
          continue;
        }
        const p = worldToCanvas(w.x, w.y);
        const rad = (w.r + (w.maxR - w.r) * (1 - Math.pow(1 - t, 2.5))) * (canvasH / WORLD_H);
        ctx.globalAlpha = (1 - t) * 0.44;
        ctx.strokeStyle = w.color;
        ctx.lineWidth = 22 * (1 - t * 0.65);
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Ambient drifting spores / light motes
      for (const m of motes) {
        if (!prefersReducedMotion) {
          m.x += m.vx * dt + Math.sin(timeSec * 0.6 + m.phase) * 4 * dt;
          m.y += m.vy * dt;
          if (m.y < 30) {
            m.y = 660;
            m.x = Math.random() * WORLD_W;
          }
          if (m.x < 0) m.x += WORLD_W;
          if (m.x > WORLD_W) m.x -= WORLD_W;
        }
        if (m.x < cameraX - 20 || m.x > cameraX + viewW + 20) continue;
        const p = worldToCanvas(m.x, m.y);
        const twinkle = 0.72 + Math.sin(timeSec * 1.4 + m.phase) * 0.28;
        ctx.globalAlpha = m.alpha * twinkle;
        ctx.fillStyle = m.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Expanding chime / spell rings
      for (let i = rings.length - 1; i >= 0; i--) {
        const rg = rings[i];
        rg.life += dt;
        const t = rg.life / rg.maxLife;
        if (t >= 1) {
          rings.splice(i, 1);
          continue;
        }
        const p = worldToCanvas(rg.x, rg.y);
        const radius = rg.r + (rg.maxR - rg.r) * (1 - Math.pow(1 - t, 3));
        ctx.globalAlpha = (1 - t) * 0.55;
        ctx.strokeStyle = rg.color;
        ctx.lineWidth = 2.4 * (1 - t * 0.5);
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius * (canvasH / WORLD_H), 0, Math.PI * 2);
        ctx.stroke();
      }

      // Burst sparkles
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.life += dt;
        const t = b.life / b.maxLife;
        if (t >= 1) {
          bursts.splice(i, 1);
          continue;
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.vy += 42 * dt;
        const p = worldToCanvas(b.x, b.y);
        ctx.globalAlpha = (1 - t) * 0.92;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, b.r * (1 - t * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }

      // Silky Starlight Wand Ribbon trail + active tether
      for (let i = ribbonPoints.length - 1; i >= 0; i--) {
        ribbonPoints[i].life += dt;
        if (ribbonPoints[i].life >= ribbonPoints[i].maxLife) {
          ribbonPoints.splice(i, 1);
        }
      }
      if (ribbonPoints.length >= 2) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 1; i < ribbonPoints.length; i++) {
          const prev = ribbonPoints[i - 1];
          const curr = ribbonPoints[i];
          const alpha = Math.max(0, 1 - curr.life / curr.maxLife);
          const p0 = worldToCanvas(prev.x, prev.y);
          const p1 = worldToCanvas(curr.x, curr.y);
          ctx.globalAlpha = alpha * 0.36;
          ctx.strokeStyle = curr.color;
          ctx.lineWidth = 13 * alpha + 2;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();

          ctx.globalAlpha = alpha * 0.92;
          ctx.strokeStyle = '#fffbe8';
          ctx.lineWidth = 3.5 * alpha + 0.8;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }
      if (ribbonTether) {
        const f = worldToCanvas(ribbonTether.fromX, ribbonTether.fromY);
        const t = worldToCanvas(ribbonTether.toX, ribbonTether.toY);
        ctx.globalAlpha = 0.28;
        ctx.strokeStyle = ribbonTether.color;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(f.x, f.y);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
    }

    function buildDefs(d) {
      // Twilight sky gradient (calm GRIS/Hollow Knight matte slate-indigo)
      const skyGrad = el('linearGradient', { id: 'sky-grad', x1: 0, y1: 0, x2: 0, y2: 1 }, d);
      el('stop', { offset: '0%', 'stop-color': '#131a2c' }, skyGrad);
      el('stop', { offset: '54%', 'stop-color': '#1f2b47' }, skyGrad);
      el('stop', { offset: '100%', 'stop-color': '#2b3e56' }, skyGrad);

      // Smooth moon halo gradient (replaces hard ring)
      const moonHalo = el('radialGradient', { id: 'moon-halo-grad', cx: '50%', cy: '50%', r: '50%' }, d);
      el('stop', { offset: '0%', 'stop-color': '#f5f1e2', 'stop-opacity': '0.28' }, moonHalo);
      el('stop', { offset: '55%', 'stop-color': '#cfd9ef', 'stop-opacity': '0.10' }, moonHalo);
      el('stop', { offset: '100%', 'stop-color': '#1f2b47', 'stop-opacity': '0' }, moonHalo);

      // Hero wand light aura gradient
      const auraGrad = el('radialGradient', { id: 'hero-aura-grad', cx: '50%', cy: '50%', r: '50%' }, d);
      refs.heroAuraStop = el('stop', { offset: '0%', 'stop-color': '#f5e1a4', 'stop-opacity': '0.68' }, auraGrad);
      el('stop', { offset: '60%', 'stop-color': '#cfd9ef', 'stop-opacity': '0.14' }, auraGrad);
      el('stop', { offset: '100%', 'stop-color': '#1f2b47', 'stop-opacity': '0' }, auraGrad);

      // Moon gradient
      const moonGrad = el('radialGradient', { id: 'moon-grad', cx: '45%', cy: '45%', r: '55%' }, d);
      el('stop', { offset: '0%', 'stop-color': '#f5f1e2' }, moonGrad);
      el('stop', { offset: '70%', 'stop-color': '#dfd8c3' }, moonGrad);
      el('stop', { offset: '100%', 'stop-color': '#c7c1b0', 'stop-opacity': '0.92' }, moonGrad);

      // Canal water gradient
      const waterGrad = el('linearGradient', { id: 'water-grad', x1: 0, y1: 0, x2: 0, y2: 1 }, d);
      el('stop', { offset: '0%', 'stop-color': '#1f4454' }, waterGrad);
      el('stop', { offset: '45%', 'stop-color': '#183344' }, waterGrad);
      el('stop', { offset: '100%', 'stop-color': '#102130' }, waterGrad);

      // Skylight shaft gradient
      const shaftGrad = el('linearGradient', { id: 'shaft-grad', x1: 0, y1: 0, x2: 0, y2: 1 }, d);
      el('stop', { offset: '0%', 'stop-color': '#e8eef7', 'stop-opacity': '0.26' }, shaftGrad);
      el('stop', { offset: '100%', 'stop-color': '#e8eef7', 'stop-opacity': '0.02' }, shaftGrad);

      // Portal gradient
      const portalGrad = el('radialGradient', { id: 'portal-grad', cx: '50%', cy: '55%', r: '62%' }, d);
      el('stop', { offset: '0%', 'stop-color': '#fff6db' }, portalGrad);
      el('stop', { offset: '55%', 'stop-color': '#94d5ee' }, portalGrad);
      el('stop', { offset: '100%', 'stop-color': '#495a8f', 'stop-opacity': '0.2' }, portalGrad);

      // Stone wall gradient
      const stoneGrad = el('linearGradient', { id: 'stone-grad', x1: 0, y1: 0, x2: 0, y2: 1 }, d);
      el('stop', { offset: '0%', 'stop-color': '#445373' }, stoneGrad);
      el('stop', { offset: '100%', 'stop-color': '#232d46' }, stoneGrad);

      // Soft glow filter for runes & beams
      const glow = el('filter', { id: 'soft-glow', x: '-40%', y: '-40%', width: '180%', height: '180%' }, d);
      el('feGaussianBlur', { stdDeviation: '5', result: 'blur' }, glow);
      const merge = el('feMerge', {}, glow);
      el('feMergeNode', { in: 'blur' }, merge);
      el('feMergeNode', { in: 'SourceGraphic' }, merge);

      // Subtle aurora & dawn awakening gradients
      const auroraGrad = el('linearGradient', { id: 'aurora-grad', x1: 0, y1: 0, x2: 1, y2: 0 }, d);
      el('stop', { offset: '0%', 'stop-color': '#6ecff6', 'stop-opacity': '0.1' }, auroraGrad);
      el('stop', { offset: '38%', 'stop-color': '#6ecff6', 'stop-opacity': '0.9' }, auroraGrad);
      el('stop', { offset: '66%', 'stop-color': '#b794f4', 'stop-opacity': '0.85' }, auroraGrad);
      el('stop', { offset: '100%', 'stop-color': '#f5cf76', 'stop-opacity': '0.15' }, auroraGrad);

      const dawnGrad = el('radialGradient', { id: 'dawn-grad', cx: '50%', cy: '60%', r: '55%' }, d);
      el('stop', { offset: '0%', 'stop-color': '#f5cf76', 'stop-opacity': '0.85' }, dawnGrad);
      el('stop', { offset: '55%', 'stop-color': '#f29b8f', 'stop-opacity': '0.45' }, dawnGrad);
      el('stop', { offset: '100%', 'stop-color': '#1f2b47', 'stop-opacity': '0' }, dawnGrad);

      // Subtle beam glow
      const beamGlow = el('filter', { id: 'beam-glow', x: '-30%', y: '-30%', width: '160%', height: '160%' }, d);
      el('feGaussianBlur', { stdDeviation: '6', result: 'blur' }, beamGlow);
      const bMerge = el('feMerge', {}, beamGlow);
      el('feMergeNode', { in: 'blur' }, bMerge);
      el('feMergeNode', { in: 'SourceGraphic' }, bMerge);
    }

    function buildSky(g) {
      el('rect', { x: 0, y: -420, width: WORLD_W, height: WORLD_H + 420, fill: 'url(#sky-grad)' }, g);

      // Calm tiny stars + upper sky stars for Moth Flight
      const starSeeds = [
        [95, 72], [220, 128], [380, 62], [540, 108], [690, 56], [835, 118],
        [1080, 74], [1230, 134], [1390, 68], [1560, 116], [1710, 60], [1890, 102],
        [2045, 76], [2180, 138], [2310, 82], [310, 198], [760, 210], [1480, 195],
        [1970, 184], [1165, 224], [610, 178], [1795, 206],
        // Upper sky flight stars
        [1360, -80], [1490, -195], [1630, -255], [1780, -90], [1920, -295],
        [2070, -255], [2210, -210], [2325, -135], [1520, -110], [1880, -118], [2110, -45]
      ];
      starSeeds.forEach(([sx, sy], i) => {
        el('circle', {
          cx: sx,
          cy: sy,
          r: i % 4 === 0 ? 2.1 : 1.35,
          fill: i % 3 === 0 ? '#f5ecd2' : '#dbe7f7',
          opacity: (0.4 + (i % 5) * 0.1).toFixed(2)
        }, g);
      });

      // Awakened Dawn Horizon Glow (Puzzle 3)
      refs.awakenedDawn = el('ellipse', {
        cx: 2160,
        cy: 470,
        rx: 460,
        ry: 290,
        fill: 'url(#dawn-grad)',
        opacity: 0,
        class: 'smooth-pillar'
      }, g);

      // Awakened Aurora Ribbon (Puzzle 2)
      refs.awakenedAurora = el('g', { opacity: 0, class: 'smooth-pillar' }, g);
      el('path', {
        d: 'M 1050 185 Q 1240 62 1420 132 T 1790 88 L 1790 158 Q 1600 185 1410 198 T 1050 232 Z',
        fill: 'url(#aurora-grad)',
        filter: 'url(#soft-glow)'
      }, refs.awakenedAurora);

      // Awakened Bridge Constellation (Puzzle 2)
      refs.awakenedBridgeConstellation = el('g', { opacity: 0, class: 'smooth-pillar', filter: 'url(#soft-glow)' }, g);
      const bcPts = [[1265, 138], [1335, 92], [1410, 118], [1488, 78], [1565, 124], [1508, 170], [1395, 165]];
      for (let i = 0; i < bcPts.length - 1; i++) {
        el('line', { x1: bcPts[i][0], y1: bcPts[i][1], x2: bcPts[i + 1][0], y2: bcPts[i + 1][1], stroke: '#9ee0f7', 'stroke-width': 1.8, opacity: 0.72 }, refs.awakenedBridgeConstellation);
      }
      bcPts.forEach(([bx, by]) => {
        el('circle', { cx: bx, cy: by, r: 3.4, fill: '#fff8de' }, refs.awakenedBridgeConstellation);
      });

      // Interactive 6-Star Constellation for Giant Lunar Moth Sky-Flight
      refs.skyConstellation = el('g', { opacity: 0, class: 'smooth-mech', 'pointer-events': 'none' }, g);
      refs.skyStarLinks = [];
      for (let i = 0; i < SKY_STARS.length - 1; i++) {
        const a = SKY_STARS[i];
        const b = SKY_STARS[i + 1];
        refs.skyStarLinks.push(el('line', {
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          stroke: '#6c80a8',
          'stroke-width': 2,
          'stroke-dasharray': '7 8',
          opacity: 0.36,
          class: 'smooth-mech'
        }, refs.skyConstellation));
      }
      refs.skyStarNodes = SKY_STARS.map((st) => {
        const sg = el('g', { transform: `translate(${st.x}, ${st.y})` }, refs.skyConstellation);
        const glow = el('circle', { cx: 0, cy: 0, r: 32, fill: '#ffd86b', opacity: 0.25, filter: 'url(#soft-glow)' }, sg);
        const ring = el('circle', { cx: 0, cy: 0, r: 24, fill: 'none', stroke: '#cbd5f5', 'stroke-width': 2, 'stroke-dasharray': '6 6', opacity: 0.72 }, sg);
        const shape = el('polygon', {
          points: '0,-18 5,-6 18,-5 8,4 11,17 0,10 -11,17 -8,4 -18,-5 -5,-6',
          fill: '#415278',
          stroke: '#fff7d6',
          'stroke-width': 1.4,
          class: 'smooth-mech'
        }, sg);
        const core = el('circle', { cx: 0, cy: 0, r: 4, fill: '#8aa0c7' }, sg);
        return { glow, ring, shape, core };
      });

      // Soft pale moon (drifts gently with parallax)
      refs.moonGroup = el('g', {}, g);
      el('circle', { cx: 615, cy: 158, r: 145, fill: 'url(#moon-halo-grad)' }, refs.moonGroup);
      el('circle', { cx: 615, cy: 158, r: 58, fill: 'url(#moon-grad)' }, refs.moonGroup);
      // Soft veil cloud
      el('path', {
        d: 'M 465 186 Q 535 168 615 180 Q 695 190 770 176 Q 715 204 615 202 Q 520 202 465 186 Z',
        fill: '#23324f',
        opacity: 0.42
      }, refs.moonGroup);
    }

    function buildFarRuins(g) {
      // Distant Monument Valley-inspired misty arches & slender cypress silhouettes
      el('path', {
        d: 'M -120 620 L -120 340 L 180 340 Q 250 280 320 340 L 580 340 L 580 280 L 660 280 L 660 340 L 1160 340 Q 1240 250 1320 340 L 1780 340 L 1780 620 Z',
        fill: '#1b2640',
        opacity: 0.72
      }, g);

      // Far viaduct arches
      const archXs = [210, 420, 720, 930, 1140, 1410, 1610];
      archXs.forEach((ax) => {
        el('path', {
          d: `M ${ax} 620 L ${ax} 430 A 42 42 0 0 1 ${ax + 84} 430 L ${ax + 84} 620 Z`,
          fill: '#253552',
          opacity: 0.42
        }, g);
      });

      // Slender cypress spires
      [90, 140, 520, 860, 1340, 1520, 1740].forEach((cx, i) => {
        const h = i % 2 === 0 ? 110 : 84;
        el('path', {
          d: `M ${cx} 350 Q ${cx - 10} ${350 - h * 0.5} ${cx} ${350 - h} Q ${cx + 10} ${350 - h * 0.5} ${cx} 350 Z`,
          fill: '#232f4a',
          opacity: 0.78
        }, g);
      });

      // Awakened silver-cyan viaduct waterfalls (Puzzle 1)
      refs.awakenedWaterfalls = el('g', { opacity: 0, class: 'smooth-pillar' }, g);
      [252, 462, 762].forEach((wx) => {
        el('rect', { x: wx - 11, y: 430, width: 22, height: 190, rx: 4, fill: '#7fd8f5', opacity: 0.55 }, refs.awakenedWaterfalls);
        el('rect', { x: wx - 4, y: 430, width: 8, height: 190, fill: '#e6f8ff', opacity: 0.72 }, refs.awakenedWaterfalls);
        el('ellipse', { cx: wx, cy: 618, rx: 22, ry: 5, fill: '#d8f3ff', opacity: 0.75 }, refs.awakenedWaterfalls);
      });
    }

    function buildMidRuins(g) {
      // Midground sunken colonnades & muted plum-slate foliage
      const pillars = [150, 480, 780, 1080, 1390, 1690, 1980, 2240];
      pillars.forEach((px, i) => {
        const top = i % 2 === 0 ? 185 : 230;
        el('rect', { x: px, y: top, width: 32, height: 420 - (top - 185), fill: '#232e47', opacity: 0.62 }, g);
        el('rect', { x: px - 6, y: top, width: 44, height: 14, fill: '#303e5e', opacity: 0.66 }, g);
      });

      // Hanging calm vines
      [180, 505, 810, 1108, 1720, 2005].forEach((vx, idx) => {
        const len = 62 + (idx % 3) * 28;
        el('path', {
          d: `M ${vx} 0 Q ${vx + 10} ${len * 0.5} ${vx - 4} ${len}`,
          fill: 'none',
          stroke: '#3c3959',
          'stroke-width': 3.5,
          opacity: 0.55
        }, g);
      });

      // Distant muted plum canopy arcs
      el('path', {
        d: 'M -40 590 Q 120 440 310 510 Q 490 420 680 515 Q 920 435 1120 505 Q 1390 450 1620 520 Q 1860 440 2120 500 L 2380 590 Z',
        fill: '#2a2644',
        opacity: 0.45
      }, g);
    }

    function buildWater(g) {
      el('rect', { x: 0, y: 618, width: WORLD_W, height: 150, fill: 'url(#water-grad)' }, g);
      // Soft moonlight reflections & calm horizontal ripple lines
      el('ellipse', { cx: 680, cy: 655, rx: 140, ry: 12, fill: '#cde7f0', opacity: 0.08 }, g);
      el('ellipse', { cx: 1430, cy: 652, rx: 165, ry: 14, fill: '#94d5ee', opacity: 0.09 }, g);

      const ripples = [
        [120, 646, 86], [380, 668, 110], [640, 642, 72], [890, 676, 98],
        [1180, 650, 92], [1360, 672, 120], [1560, 646, 78], [1820, 664, 114], [2140, 648, 86]
      ];
      ripples.forEach(([rx, ry, rw]) => {
        el('line', {
          x1: rx,
          y1: ry,
          x2: rx + rw,
          y2: ry,
          stroke: '#8abec9',
          'stroke-width': 2,
          'stroke-linecap': 'round',
          opacity: 0.24
        }, g);
      });

      // Awakened glowing lotus pads & blossoms (Puzzle 1)
      refs.awakenedLotuses = el('g', { opacity: 0, class: 'smooth-pillar' }, g);
      [
        [190, 648], [440, 666], [665, 644], [1060, 658], [1420, 668]
      ].forEach(([lx, ly]) => {
        el('ellipse', { cx: lx, cy: ly, rx: 20, ry: 6, fill: '#4c9476', stroke: '#86c4a6', 'stroke-width': 1 }, refs.awakenedLotuses);
        el('polygon', {
          points: `${lx},${ly - 10} ${lx + 6},${ly - 3} ${lx + 10},${ly - 1} ${lx},${ly + 2} ${lx - 10},${ly - 1} ${lx - 6},${ly - 3}`,
          fill: '#f7dce4',
          filter: 'url(#soft-glow)'
        }, refs.awakenedLotuses);
        el('circle', { cx: lx, cy: ly - 3, r: 2.5, fill: '#f5cf76' }, refs.awakenedLotuses);
      });
    }

    function buildArchitecture(g) {
      // Zone 1: Sluice Terrace (x: 0..565, y: 545)
      el('rect', { x: 0, y: 545, width: 572, height: 223, fill: 'url(#stone-grad)' }, g);
      el('rect', { x: 0, y: 543, width: 574, height: 12, rx: 2, fill: '#cbd5e1' }, g);
      el('rect', { x: 0, y: 555, width: 574, height: 8, fill: '#6c7da1' }, g);
      // Carved masonry lines
      for (let x = 60; x < 560; x += 88) {
        el('line', { x1: x, y1: 563, x2: x, y2: 645, stroke: '#1b2439', 'stroke-width': 2, opacity: 0.5 }, g);
      }

      // Stone steps rising from x=780 (y=545) to x=850 (y=495)
      el('path', {
        d: 'M 775 545 L 795 545 L 795 528 L 820 528 L 820 511 L 850 511 L 850 495 L 1282 495 L 1282 768 L 775 768 Z',
        fill: 'url(#stone-grad)'
      }, g);
      // Crisp bright top ledges on steps and Zone 2 floor
      el('rect', { x: 775, y: 543, width: 22, height: 8, fill: '#cbd5e1' }, g);
      el('rect', { x: 795, y: 526, width: 27, height: 8, fill: '#cbd5e1' }, g);
      el('rect', { x: 820, y: 509, width: 32, height: 8, fill: '#cbd5e1' }, g);
      el('rect', { x: 850, y: 493, width: 432, height: 12, rx: 2, fill: '#cbd5e1' }, g);
      el('rect', { x: 850, y: 505, width: 432, height: 8, fill: '#6c7da1' }, g);
      // Zone 2 masonry seams
      for (let x = 900; x < 1265; x += 92) {
        el('line', { x1: x, y1: 513, x2: x, y2: 630, stroke: '#1b2439', 'stroke-width': 2, opacity: 0.45 }, g);
      }

      // Zone 3: Moth Sanctuary (x: 1580..2400, y: 495)
      el('rect', { x: 1578, y: 495, width: 822, height: 273, fill: 'url(#stone-grad)' }, g);
      el('rect', { x: 1578, y: 493, width: 822, height: 12, rx: 2, fill: '#cbd5e1' }, g);
      el('rect', { x: 1578, y: 505, width: 822, height: 8, fill: '#6c7da1' }, g);
      // Calm carved floor blocks
      for (let x = 1640; x < 2350; x += 96) {
        el('line', { x1: x, y1: 513, x2: x, y2: 635, stroke: '#1b2439', 'stroke-width': 2, opacity: 0.45 }, g);
      }
      // Subtle muted plum bushes on sanctuary edges
      el('path', {
        d: 'M 44 545 C 40 500, 92 496, 108 545 Z',
        fill: '#47365e',
        opacity: 0.72
      }, g);
      el('path', {
        d: 'M 118 545 C 122 512, 162 510, 166 545 Z',
        fill: '#394660',
        opacity: 0.75
      }, g);
      el('path', {
        d: 'M 2295 495 C 2292 440, 2368 440, 2376 495 Z',
        fill: '#463861',
        opacity: 0.78
      }, g);
    }

    function buildZone1Props(g, out) {
      out.pulseTargets = {};
      out.leverArms = {};
      out.leverGlows = {};
      out.leverConduits = {};
      out.steppingPillars = [];
      out.steppingRunes = [];
      out.spellRings = [];

      // Floor rune conduits from levers to Gate Padlock
      const { LEVER_DEFS } = window.Fantasia.WorldGen;
      LEVER_DEFS.forEach((def, idx) => {
        const yOff = 562 + idx * 9;
        out.leverConduits[def.id] = el(
          'path',
          {
            d: `M ${def.x} 545 L ${def.x} ${yOff} L 568 ${yOff} L 568 545`,
            fill: 'none',
            stroke: '#2f3d5e',
            'stroke-width': 4,
            'stroke-linejoin': 'round',
            opacity: 0.55
          },
          g
        );
      });

      // Open Spellbook Lectern (Clue Book for Zone 1, x: 206, y: 545)
      out.stoneGlow1 = buildOpenBookLectern(g, 206, 545, 'clue1', 'clue-zone1', 'Spellbook clue lectern', out);

      // Optional curiosity prop: Tiny Moon-Shrooms (x: 102, y: 545)
      const shroomG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.shrooms = shroomG;
      out.shroomGlow = el('circle', { cx: 102, cy: 525, r: 44, fill: '#8ddbf5', opacity: 0, filter: 'url(#soft-glow)' }, shroomG);
      out.shroomCaps = [];
      [
        { x: 84, y: 531, w: 11, h: 14 },
        { x: 102, y: 518, w: 15, h: 27 },
        { x: 121, y: 534, w: 10, h: 11 }
      ].forEach((m) => {
        el('rect', { x: m.x - 3, y: m.y, width: 6, height: 545 - m.y, rx: 2, fill: '#e2e8f0' }, shroomG);
        const cap = el('path', {
          d: `M ${m.x - m.w} ${m.y + 4} Q ${m.x} ${m.y - m.w * 0.95} ${m.x + m.w} ${m.y + 4} Z`,
          fill: '#4d4170',
          stroke: '#8a7ab5',
          'stroke-width': 1.2,
          class: 'smooth-mech'
        }, shroomG);
        out.shroomCaps.push(cap);
      });
      out.shroomSpots = el('g', { opacity: 0.18, class: 'smooth-mech' }, shroomG);
      el('circle', { cx: 102, cy: 512, r: 2.6, fill: '#fff8de' }, out.shroomSpots);
      el('circle', { cx: 96, cy: 518, r: 1.8, fill: '#e6f5ff' }, out.shroomSpots);
      el('circle', { cx: 84, cy: 529, r: 2, fill: '#fff8de' }, out.shroomSpots);
      el('circle', { cx: 121, cy: 532, r: 1.8, fill: '#fff8de' }, out.shroomSpots);
      const shroomRing = el('circle', { cx: 102, cy: 518, r: 44, fill: 'none', stroke: '#9fd8b5', 'stroke-width': 2.5, 'stroke-dasharray': '7 7', opacity: 0, class: 'spell-ring' }, g);
      out.spellRings.push({ el: shroomRing, isDone: (st) => Boolean(st.shroomsBloomed || st.hasStarCharm) });
      el('rect', { x: 60, y: 452, width: 84, height: 104, fill: 'transparent', class: 'world-hit', 'data-action': 'secret-shrooms', 'aria-label': 'Tiny moon mushrooms' }, g);

      // 3 Full-Color Storybook Lever Medallions (moon=308, leaf=404, owl=500, cy=394, r=28)
      LEVER_DEFS.forEach((def) => {
        const lg = el('g', { class: 'world-prop' }, g);
        out.pulseTargets[`lever-${def.id}`] = lg;
        // Slender carved stem linking medallion to lever base
        el('line', { x1: def.x, y1: 422, x2: def.x, y2: 522, stroke: '#3a496b', 'stroke-width': 5, 'stroke-linecap': 'round' }, lg);
        // Active outer halo ring
        out.leverGlows[def.id] = el('circle', { cx: def.x, cy: 394, r: 32, fill: '#64748b', opacity: 0.22, filter: 'url(#soft-glow)' }, lg);
        // Medallion backing plate
        el('circle', { cx: def.x, cy: 394, r: 28, fill: '#1e2740', stroke: '#7f95bd', 'stroke-width': 2.4 }, lg);

        if (def.id === 'moon') {
          // Unmistakable golden crescent moon + two twinkling white stars
          el('path', {
            d: `M ${def.x + 2} 377 C ${def.x - 20} 377, ${def.x - 20} 411, ${def.x + 2} 411 C ${def.x - 8} 406, ${def.x - 8} 382, ${def.x + 2} 377 Z`,
            fill: '#ffd56b',
            stroke: '#fff3bf',
            'stroke-width': 1.2
          }, lg);
          el('polygon', {
            points: `${def.x + 11},379 ${def.x + 13},384 ${def.x + 18},386 ${def.x + 13},388 ${def.x + 11},393 ${def.x + 9},388 ${def.x + 4},386 ${def.x + 9},384`,
            fill: '#fffbe6'
          }, lg);
          el('polygon', {
            points: `${def.x + 15},395 ${def.x + 16.5},399 ${def.x + 20.5},400.5 ${def.x + 16.5},402 ${def.x + 15},406 ${def.x + 13.5},402 ${def.x + 9.5},400.5 ${def.x + 13.5},399`,
            fill: '#dbeafe'
          }, lg);
        } else if (def.id === 'leaf') {
          // Tilted lush green storybook leaf with curved stem & light-green veins
          const leafG = el('g', { transform: `rotate(-22 ${def.x} 394)` }, lg);
          el('path', { d: `M ${def.x - 1} 410 Q ${def.x - 6} 418 ${def.x - 11} 416`, fill: 'none', stroke: '#3e8c58', 'stroke-width': 3, 'stroke-linecap': 'round' }, leafG);
          el('path', {
            d: `M ${def.x} 411 C ${def.x - 17} 402, ${def.x - 15} 379, ${def.x} 372 C ${def.x + 15} 379, ${def.x + 17} 402, ${def.x} 411 Z`,
            fill: '#4bc276',
            stroke: '#2a7a49',
            'stroke-width': 2
          }, leafG);
          el('line', { x1: def.x, y1: 376, x2: def.x, y2: 410, stroke: '#b9f2cb', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, leafG);
          el('line', { x1: def.x, y1: 390, x2: def.x - 7, y2: 384, stroke: '#b9f2cb', 'stroke-width': 1.8, 'stroke-linecap': 'round' }, leafG);
          el('line', { x1: def.x, y1: 398, x2: def.x + 8, y2: 391, stroke: '#b9f2cb', 'stroke-width': 1.8, 'stroke-linecap': 'round' }, leafG);
        } else {
          // Warm brown & cream perched owl with ear tufts, golden eyes & orange beak
          el('ellipse', { cx: def.x, cy: 398, rx: 14, ry: 15.5, fill: '#9c6b49', stroke: '#5c3c28', 'stroke-width': 1.4 }, lg);
          el('ellipse', { cx: def.x, cy: 403, rx: 8.5, ry: 9.5, fill: '#f3e3c6' }, lg);
          // Ear tufts
          el('polygon', { points: `${def.x - 12},388 ${def.x - 11},375 ${def.x - 3},384`, fill: '#825638' }, lg);
          el('polygon', { points: `${def.x + 12},388 ${def.x + 11},375 ${def.x + 3},384`, fill: '#825638' }, lg);
          // Folded wing arcs
          el('path', { d: `M ${def.x - 13} 394 Q ${def.x - 16} 404 ${def.x - 9} 409`, fill: 'none', stroke: '#6b452d', 'stroke-width': 2.5, 'stroke-linecap': 'round' }, lg);
          el('path', { d: `M ${def.x + 13} 394 Q ${def.x + 16} 404 ${def.x + 9} 409`, fill: 'none', stroke: '#6b452d', 'stroke-width': 2.5, 'stroke-linecap': 'round' }, lg);
          // Big bright golden eyes + dark pupils
          el('circle', { cx: def.x - 5.5, cy: 390, r: 5, fill: '#f7c948', stroke: '#5c3c28', 'stroke-width': 1 }, lg);
          el('circle', { cx: def.x + 5.5, cy: 390, r: 5, fill: '#f7c948', stroke: '#5c3c28', 'stroke-width': 1 }, lg);
          el('circle', { cx: def.x - 5.5, cy: 390, r: 2.2, fill: '#1a2033' }, lg);
          el('circle', { cx: def.x + 5.5, cy: 390, r: 2.2, fill: '#1a2033' }, lg);
          // Orange triangle beak
          el('polygon', { points: `${def.x - 3},394 ${def.x + 3},394 ${def.x},400`, fill: '#f08c3a' }, lg);
        }

        // Lever arm & knob
        const arm = el('g', { transform: `rotate(-32 ${def.x} 525)`, class: 'smooth-mech' }, lg);
        el('line', { x1: def.x, y1: 525, x2: def.x, y2: 486, stroke: '#c7d2e6', 'stroke-width': 6, 'stroke-linecap': 'round' }, arm);
        el('circle', { cx: def.x, cy: 484, r: 9.5, fill: '#f2cf7e', stroke: '#4c3e26', 'stroke-width': 2 }, arm);
        out.leverArms[def.id] = arm;

        // Lever base housing
        el('path', {
          d: `M ${def.x - 20} 545 L ${def.x - 16} 522 L ${def.x + 16} 522 L ${def.x + 20} 545 Z`,
          fill: '#3c4c70',
          stroke: '#7588ad',
          'stroke-width': 1.5
        }, lg);

        // Generous hit rect (84x186)
        el('rect', {
          x: def.x - 42,
          y: 364,
          width: 84,
          height: 186,
          fill: 'transparent',
          class: 'world-hit',
          'data-action': `lever-${def.id}`,
          'aria-label': `${def.label} lever`
        }, g);
      });

      // Giant Brass Padlock & Keyhole chained to Sluice Gate (x: 568, y: 545)
      const lockG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.sluiceLock = lockG;
      // Chain link bar connecting padlock to gate frame
      el('line', { x1: 582, y1: 482, x2: 604, y2: 482, stroke: '#9aaac9', 'stroke-width': 6, 'stroke-linecap': 'round' }, lockG);
      // Stone plinth beneath padlock
      el('rect', { x: 548, y: 500, width: 40, height: 45, rx: 4, fill: '#354361', stroke: '#6c80a8', 'stroke-width': 2 }, lockG);
      out.sluiceLockGlow = el('circle', { cx: 568, cy: 480, r: 30, fill: '#f5cf76', opacity: 0.14, filter: 'url(#soft-glow)' }, lockG);
      // Steel padlock shackle (lifts open when unlocked!)
      out.padlockShackle = el('g', { class: 'smooth-mech' }, lockG);
      el('path', {
        d: 'M 556 468 L 556 452 A 12 12 0 0 1 580 452 L 580 468',
        fill: 'none',
        stroke: '#cbd5e1',
        'stroke-width': 6,
        'stroke-linecap': 'round'
      }, out.padlockShackle);
      // Rounded brass padlock body
      el('rect', { x: 549, y: 466, width: 38, height: 34, rx: 8, fill: '#c99f59', stroke: '#fff0c7', 'stroke-width': 1.8 }, lockG);
      // Classic keyhole
      out.padlockKeyhole = el('g', { fill: '#1e2538' }, lockG);
      el('circle', { cx: 568, cy: 480, r: 5 }, out.padlockKeyhole);
      el('polygon', { points: '565,482 571,482 573,493 563,493' }, out.padlockKeyhole);
      const lockRing = el('circle', { cx: 568, cy: 478, r: 40, fill: 'none', stroke: '#f5cf76', 'stroke-width': 2.5, 'stroke-dasharray': '7 7', opacity: 0, class: 'spell-ring' }, g);
      out.spellRings.push({ el: lockRing, isDone: (st) => Boolean(st.puzzle1Solved) });
      el('rect', {
        x: 528,
        y: 428,
        width: 82,
        height: 124,
        fill: 'transparent',
        class: 'world-hit',
        'data-action': 'sluice-lock',
        'aria-label': 'Gate padlock'
      }, g);

      // Sluice Water Gate + 3 Rising Stepping Pillars (x: 605, 665, 725)
      const gateFrame = el('g', {}, g);
      el('rect', { x: 586, y: 392, width: 14, height: 158, fill: '#2c3954' }, gateFrame);
      el('rect', { x: 750, y: 392, width: 14, height: 158, fill: '#2c3954' }, gateFrame);
      el('rect', { x: 578, y: 382, width: 194, height: 18, rx: 3, fill: '#3e4e70' }, gateFrame);

      out.sluiceGate = el('g', { class: 'smooth-pillar' }, g);
      for (let gx = 610; gx <= 730; gx += 30) {
        el('rect', { x: gx, y: 400, width: 9, height: 150, rx: 3, fill: '#6c7c9e', opacity: 0.85 }, out.sluiceGate);
      }
      el('rect', { x: 598, y: 462, width: 154, height: 11, fill: '#4c5e82' }, out.sluiceGate);

      [608, 666, 724].forEach((px) => {
        const pillar = el('g', { transform: 'translate(0, 118)', class: 'smooth-pillar' }, g);
        el('rect', { x: px - 22, y: 545, width: 44, height: 170, fill: '#3b4a69', stroke: '#607399', 'stroke-width': 1.5 }, pillar);
        el('rect', { x: px - 25, y: 543, width: 50, height: 12, rx: 2, fill: '#cbd5e1' }, pillar);
        const rune = el('rect', { x: px - 11, y: 564, width: 22, height: 5, rx: 2.5, fill: '#7ad8f5', opacity: 0.15 }, pillar);
        out.steppingPillars.push(pillar);
        out.steppingRunes.push(rune);
      });
    }

    function buildZone2Props(g, beamG, out) {
      out.receiverGlows = {};

      // Soft skylight shaft onto Color Lens Wheel
      el('polygon', {
        points: '945,0 1045,0 1058,500 932,500',
        fill: 'url(#shaft-grad)'
      }, g);

      // Open Spellbook Lectern (Clue Book for Zone 2, x: 895, y: 495)
      out.stoneGlow2 = buildOpenBookLectern(g, 895, 495, 'clue2', 'clue-zone2', 'Spellbook clue lectern', out);

      // 3-Gem Color Wheel (x: 995, y: 495) — visibly shows Gold, Blue, and Rose gems!
      const lensG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.lens = lensG;
      el('rect', { x: 983, y: 460, width: 24, height: 35, fill: '#384664', stroke: '#6c7fa6', 'stroke-width': 1.5 }, lensG);
      el('rect', { x: 969, y: 486, width: 52, height: 9, rx: 2, fill: '#4a5a7d' }, lensG);
      out.lensAura = el('circle', { cx: 995, cy: 435, r: 44, fill: '#f5cf76', opacity: 0.28, filter: 'url(#soft-glow)' }, lensG);
      // Outer static brass rim
      el('circle', { cx: 995, cy: 435, r: 34, fill: 'none', stroke: '#c9a66b', 'stroke-width': 4 }, lensG);
      // Rotating 3-spoke gem wheel (active color aligns at top/beam)
      out.colorWheelSpin = el('g', { class: 'smooth-mech' }, lensG);
      const wheelGems = [
        { angle: 0, hex: '#f5cf76' },   // gold
        { angle: 120, hex: '#6ecff6' }, // blue
        { angle: 240, hex: '#f28fa8' }  // rose
      ];
      wheelGems.forEach((wg) => {
        const rad = ((wg.angle - 90) * Math.PI) / 180;
        const gx = 995 + Math.cos(rad) * 28;
        const gy = 435 + Math.sin(rad) * 28;
        el('line', { x1: 995, y1: 435, x2: gx.toFixed(1), y2: gy.toFixed(1), stroke: '#d6b779', 'stroke-width': 3 }, out.colorWheelSpin);
        el('circle', { cx: gx.toFixed(1), cy: gy.toFixed(1), r: 10, fill: wg.hex, stroke: '#fff7e0', 'stroke-width': 1.6 }, out.colorWheelSpin);
      });
      // Center active lens crystal
      out.lensCrystal = el('circle', { cx: 995, cy: 435, r: 13, fill: '#f5cf76', opacity: 0.94, stroke: '#ffffff', 'stroke-width': 2 }, lensG);
      el('rect', { x: 948, y: 378, width: 94, height: 124, fill: 'transparent', class: 'world-hit', 'data-action': 'lens-wheel', 'aria-label': 'Color gem wheel' }, g);

      // Framed Tilting Silver Mirror in Brass U-Yoke (x: 1145, y: 495)
      const mirG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.mirror = mirG;
      el('rect', { x: 1134, y: 462, width: 22, height: 33, fill: '#3c4966', stroke: '#6c7fa6', 'stroke-width': 1.5 }, mirG);
      el('rect', { x: 1118, y: 486, width: 54, height: 9, rx: 2, fill: '#4c5b7c' }, mirG);
      // Curved brass U-yoke cradle
      el('path', { d: 'M 1116 436 A 29 29 0 0 0 1174 436', fill: 'none', stroke: '#d6b779', 'stroke-width': 5, 'stroke-linecap': 'round' }, mirG);
      // Up/down tilt arrows inviting vertical drag
      el('path', { d: 'M 1188 408 A 46 46 0 0 1 1188 462', fill: 'none', stroke: '#f2cf7e', 'stroke-width': 2.5, 'stroke-linecap': 'round', opacity: 0.72 }, mirG);
      el('polygon', { points: '1188,401 1182,412 1194,412', fill: '#f2cf7e', opacity: 0.9 }, mirG);
      el('polygon', { points: '1188,469 1182,458 1194,458', fill: '#f2cf7e', opacity: 0.9 }, mirG);
      // Mirror plate with reflective sky-silver glass & diagonal sheen lines
      out.mirrorHead = el('g', { transform: 'rotate(-18 1145 435)', class: 'smooth-mech' }, mirG);
      el('rect', { x: 1135, y: 396, width: 20, height: 78, rx: 8, fill: '#c9a66b', stroke: '#5c4b2d', 'stroke-width': 2 }, out.mirrorHead);
      el('rect', { x: 1142, y: 401, width: 10, height: 68, rx: 4, fill: '#d8eeff', stroke: '#8bb8de', 'stroke-width': 1.2 }, out.mirrorHead);
      el('line', { x1: 1143, y1: 416, x2: 1151, y2: 408, stroke: '#ffffff', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, out.mirrorHead);
      el('line', { x1: 1143, y1: 444, x2: 1151, y2: 434, stroke: '#ffffff', 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.8 }, out.mirrorHead);
      el('rect', { x: 1094, y: 374, width: 108, height: 132, fill: 'transparent', class: 'world-hit mirror-hit', 'data-action': 'mirror-turn', 'aria-label': 'Tilting silver mirror — tap or drag to aim light' }, g);

      // Live Geometric Light Beam Layer
      out.beamSky = el('path', { d: 'M 995 0 L 995 435', stroke: '#f0f4ff', 'stroke-width': 11, opacity: 0.36, 'stroke-linecap': 'round' }, beamG);
      out.beamBounceOuter = el('path', { d: 'M 995 435 L 1145 435 L 1598 282', fill: 'none', stroke: '#f5cf76', 'stroke-width': 13, opacity: 0.56, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', filter: 'url(#beam-glow)' }, beamG);
      out.beamBounceCore = el('path', { d: 'M 995 435 L 1145 435 L 1598 282', fill: 'none', stroke: '#ffffff', 'stroke-width': 3.5, opacity: 0.94, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, beamG);
      out.beamImpact = el('circle', { cx: 1598, cy: 282, r: 14, fill: '#f5cf76', opacity: 0.85, filter: 'url(#soft-glow)' }, beamG);

      // Crystal Moonbridge Span (x: 1280..1580, y: 495)
      out.bridgeOutline = el('path', {
        d: 'M 1282 496 Q 1430 472 1578 496',
        fill: 'none',
        stroke: '#94d5ee',
        'stroke-width': 3,
        'stroke-dasharray': '7 10',
        opacity: 0.72
      }, g);

      out.bridgeSolid = el('g', { opacity: 0, transform: 'translate(0, 14)', class: 'smooth-pillar' }, g);
      el('polygon', { points: '1280,494 1580,494 1572,516 1288,516', fill: '#4c658f', opacity: 0.92 }, out.bridgeSolid);
      el('rect', { x: 1280, y: 492, width: 300, height: 10, rx: 3, fill: '#e6f5ff' }, out.bridgeSolid);
      out.bridgeGlowLine = el('line', { x1: 1284, y1: 511, x2: 1576, y2: 511, stroke: '#6ecff6', 'stroke-width': 4, filter: 'url(#soft-glow)' }, out.bridgeSolid);
      // Geometric arch lattice under bridge
      [1330, 1380, 1430, 1480, 1530].forEach((bx) => {
        el('polygon', { points: `${bx - 22},516 ${bx},540 ${bx + 22},516`, fill: '#79a8cc', opacity: 0.48 }, out.bridgeSolid);
      });

      // Stepped Sanctuary Statues (all cleanly above the y=495 walkway — no skinny pole!)
      // Background stepped masonry corbels
      el('rect', { x: 1580, y: 312, width: 68, height: 183, fill: '#26324b', opacity: 0.85 }, g);
      el('rect', { x: 1586, y: 416, width: 58, height: 10, rx: 2, fill: '#6c80a8' }, g);

      // 1) High Star Arch (x:1598, y:282) — actual carved stone archway framing a big gold star
      const archTargetG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.arch = archTargetG;
      out.receiverGlows.arch = el('circle', { cx: 1598, cy: 282, r: 28, fill: '#475569', opacity: 0.2, filter: 'url(#soft-glow)' }, archTargetG);
      el('path', {
        d: 'M 1570 314 L 1570 282 A 28 28 0 0 1 1626 282 L 1626 314 L 1616 314 L 1616 282 A 18 18 0 0 0 1580 282 L 1580 314 Z',
        fill: '#8b9ec2',
        stroke: '#cbd5e1',
        'stroke-width': 1.5
      }, archTargetG);
      el('polygon', {
        points: '1598,262 1604,276 1619,277 1608,286 1611,301 1598,293 1585,301 1588,286 1577,277 1592,276',
        fill: '#f5cf76',
        stroke: '#fff7d6',
        'stroke-width': 1.2
      }, archTargetG);
      el('rect', { x: 1564, y: 248, width: 70, height: 70, fill: 'transparent', class: 'world-hit', 'data-action': 'inspect-arch', 'aria-label': 'Star arch' }, g);

      // 2) Middle Owl Statue (x:1618, y:392) — full carved brown/cream owl perched on stone ledge
      const owlTargetG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.owlStatue = owlTargetG;
      out.receiverGlows.owl = el('circle', { cx: 1618, cy: 392, r: 28, fill: '#475569', opacity: 0.2, filter: 'url(#soft-glow)' }, owlTargetG);
      el('ellipse', { cx: 1618, cy: 396, rx: 16, ry: 19, fill: '#9c6b49', stroke: '#e8d7be', 'stroke-width': 1.5 }, owlTargetG);
      el('ellipse', { cx: 1618, cy: 403, rx: 9.5, ry: 11, fill: '#f3e3c6' }, owlTargetG);
      el('polygon', { points: '1604,384 1606,370 1614,380', fill: '#825638' }, owlTargetG);
      el('polygon', { points: '1632,384 1630,370 1622,380', fill: '#825638' }, owlTargetG);
      el('circle', { cx: 1612, cy: 388, r: 5.5, fill: '#f7c948', stroke: '#5c3c28', 'stroke-width': 1 }, owlTargetG);
      el('circle', { cx: 1624, cy: 388, r: 5.5, fill: '#f7c948', stroke: '#5c3c28', 'stroke-width': 1 }, owlTargetG);
      el('circle', { cx: 1612, cy: 388, r: 2.3, fill: '#1a2033' }, owlTargetG);
      el('circle', { cx: 1624, cy: 388, r: 2.3, fill: '#1a2033' }, owlTargetG);
      el('polygon', { points: '1615,392 1621,392 1618,399', fill: '#f08c3a' }, owlTargetG);
      el('rect', { x: 1584, y: 362, width: 68, height: 64, fill: 'transparent', class: 'world-hit', 'data-action': 'inspect-owl', 'aria-label': 'Owl statue' }, g);

      // 3) Ground Frog Statue (x:1598, y:478) — jade-green frog on a lily-pad plinth ABOVE the walkway!
      const frogTargetG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.frogStatue = frogTargetG;
      out.receiverGlows.frog = el('circle', { cx: 1598, cy: 478, r: 28, fill: '#475569', opacity: 0.2, filter: 'url(#soft-glow)' }, frogTargetG);
      // Lily-pad stone plinth resting squarely on y=495
      el('ellipse', { cx: 1598, cy: 492, rx: 28, ry: 7, fill: '#467a63', stroke: '#86c4a6', 'stroke-width': 1.2 }, frogTargetG);
      // Chunky jade-green frog body & legs
      el('ellipse', { cx: 1581, cy: 486, rx: 9, ry: 6, fill: '#4b8c6e' }, frogTargetG);
      el('ellipse', { cx: 1615, cy: 486, rx: 9, ry: 6, fill: '#4b8c6e' }, frogTargetG);
      el('ellipse', { cx: 1598, cy: 480, rx: 19, ry: 13, fill: '#5ca382', stroke: '#bce6d0', 'stroke-width': 1.4 }, frogTargetG);
      el('ellipse', { cx: 1598, cy: 485, rx: 12, ry: 6, fill: '#a9dec2', opacity: 0.75 }, frogTargetG);
      // Raised frog eyes
      el('circle', { cx: 1589, cy: 467, r: 6.5, fill: '#6ab893', stroke: '#bce6d0', 'stroke-width': 1.2 }, frogTargetG);
      el('circle', { cx: 1607, cy: 467, r: 6.5, fill: '#6ab893', stroke: '#bce6d0', 'stroke-width': 1.2 }, frogTargetG);
      el('circle', { cx: 1589, cy: 467, r: 2.8, fill: '#1a2033' }, frogTargetG);
      el('circle', { cx: 1607, cy: 467, r: 2.8, fill: '#1a2033' }, frogTargetG);
      el('path', { d: 'M 1591 479 Q 1598 483 1605 479', fill: 'none', stroke: '#2b5943', 'stroke-width': 2, 'stroke-linecap': 'round' }, frogTargetG);
      el('rect', { x: 1564, y: 452, width: 68, height: 52, fill: 'transparent', class: 'world-hit', 'data-action': 'inspect-frog', 'aria-label': 'Frog statue' }, g);
    }

    function buildZone3Props(g, out) {
      out.bellStars = [];

      // Open Spellbook Lectern (Clue Book for Zone 3, x: 1665, y: 495)
      out.stoneGlow3 = buildOpenBookLectern(g, 1665, 495, 'clue3', 'clue-zone3', 'Spellbook clue lectern', out);

      // Carved Bell Beam (x: 1730..1910, y: 315)
      el('rect', { x: 1732, y: 315, width: 14, height: 180, fill: '#354361' }, g);
      el('rect', { x: 1894, y: 315, width: 14, height: 180, fill: '#354361' }, g);
      el('rect', { x: 1720, y: 304, width: 200, height: 18, rx: 4, fill: '#47577a', stroke: '#7b8eb3', 'stroke-width': 1.5 }, g);
      out.bellBeamAccent = el('line', { x1: 1732, y1: 313, x2: 1908, y2: 313, stroke: '#4b5c85', 'stroke-width': 3 }, g);

      // Ring-counter stars above beam (4 slots)
      [1784, 1808, 1832, 1856].forEach((sx) => {
        const starWrap = el('g', { transform: `translate(${sx}, 282)` }, g);
        const s = el('polygon', {
          points: '0,-10 3,-3 10,0 3,3 0,10 -3,3 -10,0 -3,-3',
          fill: '#313d59',
          opacity: 0.52,
          class: 'smooth-mech'
        }, starWrap);
        out.bellStars.push(s);
      });

      // Tall Slender GOLD Bell (x: 1775, 96px tall: y=342..438)
      out.bellTallSwing = el('g', { class: 'bell-swing', style: 'transform-origin: 1775px 322px;' }, g);
      el('line', { x1: 1775, y1: 322, x2: 1775, y2: 342, stroke: '#c9a66b', 'stroke-width': 3.5 }, out.bellTallSwing);
      el('path', {
        d: 'M 1762 342 L 1788 342 L 1794 424 L 1804 438 L 1746 438 L 1756 424 Z',
        fill: '#e3ba62',
        stroke: '#fff3c4',
        'stroke-width': 2
      }, out.bellTallSwing);
      el('line', { x1: 1768, y1: 350, x2: 1762, y2: 422, stroke: '#fff7d6', 'stroke-width': 2.5, 'stroke-linecap': 'round', opacity: 0.65 }, out.bellTallSwing);
      el('circle', { cx: 1775, cy: 442, r: 6.5, fill: '#f5cf76', stroke: '#8f6928', 'stroke-width': 1.2 }, out.bellTallSwing);
      out.pulseTargets.bellTall = out.bellTallSwing;
      el('rect', { x: 1735, y: 332, width: 80, height: 126, fill: 'transparent', class: 'world-hit', 'data-action': 'bell-tall', 'aria-label': 'Tall gold bell' }, g);

      // Compact ROUND SILVER-BLUE Bell (x: 1865, 50px tall: y=366..416)
      out.bellRoundSwing = el('g', { class: 'bell-swing', style: 'transform-origin: 1865px 322px;' }, g);
      el('line', { x1: 1865, y1: 322, x2: 1865, y2: 366, stroke: '#9aaac9', 'stroke-width': 3.5 }, out.bellRoundSwing);
      el('circle', { cx: 1865, cy: 391, r: 24, fill: '#bfd4eb', stroke: '#f0f7ff', 'stroke-width': 2 }, out.bellRoundSwing);
      el('path', { d: 'M 1844 398 Q 1865 406 1886 398', fill: 'none', stroke: '#526885', 'stroke-width': 3, 'stroke-linecap': 'round' }, out.bellRoundSwing);
      el('circle', { cx: 1865, cy: 416, r: 5.5, fill: '#e8eef7', stroke: '#526885', 'stroke-width': 1.2 }, out.bellRoundSwing);
      el('path', { d: 'M 1852 380 A 14 14 0 0 1 1865 373', fill: 'none', stroke: '#ffffff', 'stroke-width': 2.5, 'stroke-linecap': 'round', opacity: 0.72 }, out.bellRoundSwing);
      out.pulseTargets.bellRound = out.bellRoundSwing;
      el('rect', { x: 1825, y: 332, width: 80, height: 120, fill: 'transparent', class: 'world-hit', 'data-action': 'bell-round', 'aria-label': 'Round silver bell' }, g);

      // Lush Terracotta Star-Moss Planter (x: 1955, y: 495) — clearly green moss + closed buds before BLOOM!
      const mossG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.moss = mossG;
      out.mossTargetAura = el('circle', { cx: 1955, cy: 458, r: 42, fill: '#9fd8b5', opacity: 0, filter: 'url(#soft-glow)' }, mossG);
      // Warm terracotta bowl
      el('path', { d: 'M 1923 495 L 1930 468 L 1980 468 L 1987 495 Z', fill: '#785749', stroke: '#b58b77', 'stroke-width': 1.8 }, mossG);
      el('rect', { x: 1925, y: 465, width: 60, height: 8, rx: 3, fill: '#946c5a' }, mossG);
      // Plump emerald-green moss cushions
      el('circle', { cx: 1939, cy: 465, r: 11, fill: '#3b8c62' }, mossG);
      el('circle', { cx: 1955, cy: 461, r: 13, fill: '#55ad7f' }, mossG);
      el('circle', { cx: 1971, cy: 465, r: 11, fill: '#3b8c62' }, mossG);
      // Closed flower buds visible BEFORE BLOOM is cast
      out.mossBuds = el('g', { class: 'smooth-mech' }, mossG);
      [
        [1940, 449],
        [1955, 440],
        [1970, 450]
      ].forEach(([bx, by]) => {
        el('line', { x1: bx, y1: 462, x2: bx, y2: by, stroke: '#72cf9a', 'stroke-width': 2.6, 'stroke-linecap': 'round' }, out.mossBuds);
        el('ellipse', { cx: bx, cy: by - 3, rx: 4.2, ry: 6, fill: '#b8a2db', stroke: '#e8def7', 'stroke-width': 1 }, out.mossBuds);
      });
      // Luminous open star-flowers (after BLOOM)
      out.mossBlooms = el('g', { opacity: 0, style: 'transform-origin: 1955px 468px;', class: 'smooth-mech' }, mossG);
      [
        [1938, 438, '#c4a8ff'],
        [1955, 422, '#f5cf76'],
        [1972, 440, '#9fd8b5']
      ].forEach(([fx, fy, fc]) => {
        el('line', { x1: fx, y1: 462, x2: fx, y2: fy, stroke: '#88c9a1', 'stroke-width': 3 }, out.mossBlooms);
        el('polygon', {
          points: `${fx},${fy - 12} ${fx + 4.5},${fy - 4.5} ${fx + 12},${fy} ${fx + 4.5},${fy + 4.5} ${fx},${fy + 12} ${fx - 4.5},${fy + 4.5} ${fx - 12},${fy} ${fx - 4.5},${fy - 4.5}`,
          fill: fc,
          filter: 'url(#soft-glow)'
        }, out.mossBlooms);
      });
      const mossRing = el('circle', { cx: 1955, cy: 458, r: 46, fill: 'none', stroke: '#9fd8b5', 'stroke-width': 2.5, 'stroke-dasharray': '7 7', opacity: 0, class: 'spell-ring' }, g);
      out.spellRings.push({ el: mossRing, isDone: (st) => Boolean(st.mossBloomed) });
      el('rect', { x: 1915, y: 405, width: 82, height: 98, fill: 'transparent', class: 'world-hit', 'data-action': 'target-moss', 'aria-label': 'Star moss planter' }, g);

      // Wrought-Iron Clear-Glass Candle Lantern (x: 2042, y: 495) — unmistakably a lantern with candle & wick!
      const lanG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.lantern = lanG;
      out.lanternAura = el('circle', { cx: 2042, cy: 440, r: 46, fill: '#ffcb6b', opacity: 0, filter: 'url(#soft-glow)' }, lanG);
      // Post & base
      el('rect', { x: 2037, y: 464, width: 10, height: 31, fill: '#2c354f', stroke: '#6c7fa6', 'stroke-width': 1.2 }, lanG);
      el('rect', { x: 2026, y: 487, width: 32, height: 8, rx: 2, fill: '#3d4a69' }, lanG);
      // Clear glass housing (NEVER a solid dark circle!)
      out.lanternGlass = el('rect', { x: 2025, y: 420, width: 34, height: 42, rx: 4, fill: 'rgba(195, 220, 245, 0.16)', stroke: '#8da4c7', 'stroke-width': 2.2 }, lanG);
      // Cream wax candle + dark wick inside glass
      el('rect', { x: 2037, y: 444, width: 10, height: 17, rx: 1.5, fill: '#f2ead9', stroke: '#c9bc9f', 'stroke-width': 1 }, lanG);
      el('line', { x1: 2042, y1: 444, x2: 2042, y2: 438, stroke: '#1e2538', 'stroke-width': 2, 'stroke-linecap': 'round' }, lanG);
      // Dark wrought-iron frame bars across glass
      el('line', { x1: 2034, y1: 420, x2: 2034, y2: 462, stroke: '#313d57', 'stroke-width': 2 }, lanG);
      el('line', { x1: 2050, y1: 420, x2: 2050, y2: 462, stroke: '#313d57', 'stroke-width': 2 }, lanG);
      // Bottom tray + pitched iron roof cap + hanging ring
      el('rect', { x: 2021, y: 460, width: 42, height: 6, rx: 2, fill: '#3d4a69', stroke: '#7b8eb3', 'stroke-width': 1 }, lanG);
      el('path', { d: 'M 2019 422 L 2042 402 L 2065 422 Z', fill: '#3d4a69', stroke: '#8da4c7', 'stroke-width': 1.5 }, lanG);
      el('circle', { cx: 2042, cy: 398, r: 5, fill: 'none', stroke: '#8da4c7', 'stroke-width': 2.2 }, lanG);
      // Warm amber-gold teardrop flame (after LIGHT)
      out.lanternFlame = el('g', { opacity: 0, filter: 'url(#soft-glow)', class: 'smooth-mech' }, lanG);
      el('path', { d: 'M 2042 424 C 2048 432, 2049 441, 2042 442 C 2035 441, 2036 432, 2042 424 Z', fill: '#ff9f43' }, out.lanternFlame);
      el('path', { d: 'M 2042 429 C 2045 434, 2045 439, 2042 440 C 2039 439, 2039 434, 2042 429 Z', fill: '#fff5c0' }, out.lanternFlame);
      const lanRing = el('circle', { cx: 2042, cy: 440, r: 44, fill: 'none', stroke: '#f5cf76', 'stroke-width': 2.5, 'stroke-dasharray': '7 7', opacity: 0, class: 'spell-ring' }, g);
      out.spellRings.push({ el: lanRing, isDone: (st) => Boolean(st.lanternLit) });
      el('rect', { x: 2002, y: 392, width: 78, height: 112, fill: 'transparent', class: 'world-hit', 'data-action': 'target-lantern', 'aria-label': 'Dark candle lantern' }, g);

      // Giant Lunar Moth (x: 2125, y: 485)
      el('rect', { x: 2088, y: 478, width: 74, height: 17, rx: 4, fill: '#3c4b6e', stroke: '#6d81a8', 'stroke-width': 1.5 }, g);
      out.mothGroup = el('g', { transform: 'translate(2125, 485)', class: 'smooth-mech', 'pointer-events': 'none' }, g);

      // Open wings (revealed when awakened)
      out.mothWingsOpen = el('g', { opacity: 0, class: 'smooth-mech' }, out.mothGroup);
      out.mothWingL = el('g', { style: 'transform-origin: 0px -36px;' }, out.mothWingsOpen);
      el('path', {
        d: 'M -4 -44 C -42 -98, -104 -74, -84 -24 C -68 6, -34 2, -4 -22 Z',
        fill: '#cde3d8',
        stroke: '#f5f1e2',
        'stroke-width': 2,
        opacity: 0.94
      }, out.mothWingL);
      el('circle', { cx: -50, cy: -48, r: 9, fill: '#f5cf76', opacity: 0.78 }, out.mothWingL);
      el('path', { d: 'M -10 -24 C -48 -14, -56 26, -30 40 C -18 22, -10 8, -4 -10 Z', fill: '#b7d4c8', opacity: 0.9 }, out.mothWingL);

      out.mothWingR = el('g', { style: 'transform-origin: 0px -36px;' }, out.mothWingsOpen);
      el('path', {
        d: 'M 4 -44 C 42 -98, 104 -74, 84 -24 C 68 6, 34 2, 4 -22 Z',
        fill: '#cde3d8',
        stroke: '#f5f1e2',
        'stroke-width': 2,
        opacity: 0.94
      }, out.mothWingR);
      el('circle', { cx: 50, cy: -48, r: 9, fill: '#f5cf76', opacity: 0.78 }, out.mothWingR);
      el('path', { d: 'M 10 -24 C 48 -14, 56 26, 30 40 C 18 22, 10 8, 4 -10 Z', fill: '#b7d4c8', opacity: 0.9 }, out.mothWingR);

      // Folded resting wings
      out.mothWingsClosed = el('g', {}, out.mothGroup);
      el('path', {
        d: 'M 0 -54 C -36 -38, -46 6, -24 14 C -8 10, 0 0, 0 -54 Z',
        fill: '#b9cfc5',
        stroke: '#e8efe9',
        'stroke-width': 1.6
      }, out.mothWingsClosed);
      el('path', {
        d: 'M 0 -54 C 36 -38, 46 6, 24 14 C 8 10, 0 0, 0 -54 Z',
        fill: '#c8ddd3',
        stroke: '#e8efe9',
        'stroke-width': 1.6
      }, out.mothWingsClosed);

      // Fluffy moth body, head, antennae & emerald eyes
      el('ellipse', { cx: 0, cy: -28, rx: 14, ry: 22, fill: '#ede8da' }, out.mothGroup);
      el('circle', { cx: 0, cy: -52, r: 12, fill: '#f5f1e2' }, out.mothGroup);
      el('path', { d: 'M -6 -62 Q -18 -80 -28 -74', fill: 'none', stroke: '#f5e7c1', 'stroke-width': 2.5, 'stroke-linecap': 'round' }, out.mothGroup);
      el('path', { d: 'M 6 -62 Q 18 -80 28 -74', fill: 'none', stroke: '#f5e7c1', 'stroke-width': 2.5, 'stroke-linecap': 'round' }, out.mothGroup);
      out.mothEyes = el('g', { opacity: 0.18 }, out.mothGroup);
      el('circle', { cx: -5, cy: -52, r: 3.2, fill: '#2fb872' }, out.mothEyes);
      el('circle', { cx: 5, cy: -52, r: 3.2, fill: '#2fb872' }, out.mothEyes);

      // Lyra riding on the Giant Lunar Moth during Sky-Flight Finale!
      out.mothRider = el('g', { opacity: 0, transform: 'translate(0, -34)', class: 'smooth-mech' }, out.mothGroup);
      el('path', { d: 'M -10 -12 L 10 -12 L 15 16 L -14 16 Z', fill: '#60449c', stroke: '#312054', 'stroke-width': 1.2 }, out.mothRider);
      el('ellipse', { cx: 0, cy: -22, rx: 11, ry: 10.5, fill: '#fdeee4' }, out.mothRider);
      el('path', { d: 'M -13 -26 C -18 -14, -14 -4, -9 -2', fill: 'none', stroke: '#f4d47c', 'stroke-width': 5, 'stroke-linecap': 'round' }, out.mothRider);
      el('circle', { cx: -3, cy: -22, r: 2.4, fill: '#29a864' }, out.mothRider);
      el('circle', { cx: 5, cy: -22, r: 2.4, fill: '#29a864' }, out.mothRider);
      el('ellipse', { cx: 0, cy: -31, rx: 22, ry: 5.5, fill: '#473073', stroke: '#312054', 'stroke-width': 1.2 }, out.mothRider);
      el('path', { d: 'M -12 -32 L -1 -62 Q 4 -72 17 -60 Q 9 -56 8 -50 L 12 -32 Z', fill: '#553c8b', stroke: '#312054', 'stroke-width': 1.2 }, out.mothRider);
      el('path', { d: 'M -11 -33 Q 0 -29 12 -33', fill: 'none', stroke: '#f2cf7e', 'stroke-width': 3.2 }, out.mothRider);
      out.mothRiderCharm = el('polygon', { points: '5,-41 6.5,-37 10.5,-35.5 6.5,-34 5,-30 3.5,-34 -0.5,-35.5 3.5,-37', fill: '#fff6db', opacity: 0, filter: 'url(#soft-glow)' }, out.mothRider);
      el('line', { x1: 12, y1: -4, x2: 28, y2: -28, stroke: '#8c6642', 'stroke-width': 3, 'stroke-linecap': 'round' }, out.mothRider);
      el('polygon', { points: '28,-36 30,-30 36,-28 30,-26 28,-20 26,-26 20,-28 26,-30', fill: '#ffd86b', filter: 'url(#soft-glow)' }, out.mothRider);

      el('rect', { x: 2082, y: 392, width: 86, height: 108, fill: 'transparent', class: 'world-hit', 'data-action': 'lunar-moth', 'aria-label': 'Lunar moth' }, g);

      // Great Sanctuary Arch (x: 2225, y: 495)
      const archG = el('g', {}, g);
      out.archGlow = el('ellipse', { cx: 2245, cy: 388, rx: 78, ry: 112, fill: '#94d5ee', opacity: 0, filter: 'url(#soft-glow)' }, archG);
      // Outer carved stone archway
      el('path', {
        d: 'M 2180 495 L 2180 342 A 65 82 0 0 1 2310 342 L 2310 495 L 2288 495 L 2288 345 A 43 60 0 0 0 2202 345 L 2202 495 Z',
        fill: '#47577a',
        stroke: '#90a3c7',
        'stroke-width': 2
      }, archG);
      // Awakened climbing star-vines on Great Arch (Puzzle 3)
      out.awakenedArchVines = el('g', { opacity: 0, class: 'smooth-pillar' }, archG);
      el('path', { d: 'M 2182 494 Q 2172 420 2186 355 Q 2208 278 2245 270', fill: 'none', stroke: '#55ad7f', 'stroke-width': 4, 'stroke-linecap': 'round' }, out.awakenedArchVines);
      el('path', { d: 'M 2308 494 Q 2318 420 2304 355 Q 2282 278 2245 270', fill: 'none', stroke: '#55ad7f', 'stroke-width': 4, 'stroke-linecap': 'round' }, out.awakenedArchVines);
      [[2180, 440, '#f5cf76'], [2188, 368, '#c4a8ff'], [2245, 270, '#ffd86b'], [2302, 368, '#9fd8b5'], [2310, 440, '#f5cf76']].forEach(([vx, vy, vc]) => {
        el('circle', { cx: vx, cy: vy, r: 5, fill: vc, filter: 'url(#soft-glow)' }, out.awakenedArchVines);
      });
      // Open luminous portal interior
      out.archPortal = el('path', {
        d: 'M 2202 495 L 2202 345 A 43 60 0 0 1 2288 345 L 2288 495 Z',
        fill: 'url(#portal-grad)',
        opacity: 0.14,
        class: 'smooth-mech'
      }, archG);
      // Closed moonstone seal bars
      out.archSeal = el('g', { opacity: 0.82, class: 'smooth-mech' }, archG);
      el('line', { x1: 2245, y1: 288, x2: 2245, y2: 495, stroke: '#6c7ea1', 'stroke-width': 3 }, out.archSeal);
      el('circle', { cx: 2245, cy: 392, r: 16, fill: '#2c3954', stroke: '#9aaac9', 'stroke-width': 2 }, out.archSeal);
      el('rect', { x: 2178, y: 270, width: 134, height: 230, fill: 'transparent', class: 'world-hit', 'data-action': 'sanctuary-arch', 'aria-label': 'Great sanctuary arch' }, g);
    }

    function buildOpenBookLectern(g, x, groundY, pulseKey, action, ariaLabel, out) {
      const lg = el('g', { class: 'world-prop' }, g);
      out.pulseTargets[pulseKey] = lg;
      // Warm carved wood lectern stand
      el('rect', { x: x - 20, y: groundY - 9, width: 40, height: 9, rx: 3, fill: '#47332b' }, lg);
      el('rect', { x: x - 5, y: groundY - 68, width: 10, height: 61, fill: '#5c4338', stroke: '#3a2922', 'stroke-width': 1 }, lg);
      el('rect', { x: x - 31, y: groundY - 72, width: 62, height: 9, rx: 2, fill: '#6b4d40' }, lg);
      // Open leather cover rim
      el('path', {
        d: `M ${x - 28} ${groundY - 71} L ${x - 22} ${groundY - 96} L ${x + 22} ${groundY - 96} L ${x + 28} ${groundY - 71} Z`,
        fill: '#7a4b3a',
        stroke: '#40261d',
        'stroke-width': 1.4
      }, lg);
      // Open cream-parchment left & right pages
      el('path', {
        d: `M ${x} ${groundY - 73} Q ${x - 12} ${groundY - 78} ${x - 24} ${groundY - 73} L ${x - 19} ${groundY - 93} Q ${x - 9} ${groundY - 97} ${x} ${groundY - 92} Z`,
        fill: '#f4ead2',
        stroke: '#d9caa7',
        'stroke-width': 1
      }, lg);
      el('path', {
        d: `M ${x} ${groundY - 73} Q ${x + 12} ${groundY - 78} ${x + 24} ${groundY - 73} L ${x + 19} ${groundY - 93} Q ${x + 9} ${groundY - 97} ${x} ${groundY - 92} Z`,
        fill: '#efe3c6',
        stroke: '#d9caa7',
        'stroke-width': 1
      }, lg);
      // Gold bookmark ribbon
      el('path', {
        d: `M ${x + 2} ${groundY - 73} L ${x + 2} ${groundY - 58} L ${x + 6} ${groundY - 62} L ${x + 10} ${groundY - 58} L ${x + 10} ${groundY - 73} Z`,
        fill: '#f2cf7e'
      }, lg);
      // Glowing magical rune lines floating above open book
      const glow = el('g', { filter: 'url(#soft-glow)' }, lg);
      el('line', { x1: x - 16, y1: groundY - 88, x2: x - 4, y2: groundY - 88, stroke: '#5c4b8a', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, glow);
      el('line', { x1: x - 17, y1: groundY - 82, x2: x - 5, y2: groundY - 82, stroke: '#d49d3b', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, glow);
      el('line', { x1: x + 4, y1: groundY - 88, x2: x + 15, y2: groundY - 88, stroke: '#5c4b8a', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, glow);
      el('line', { x1: x + 4, y1: groundY - 82, x2: x + 17, y2: groundY - 82, stroke: '#5c4b8a', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, glow);
      el('rect', { x: x - 40, y: groundY - 112, width: 80, height: 118, fill: 'transparent', class: 'world-hit', 'data-action': action, 'aria-label': ariaLabel }, g);
      return glow;
    }

    function buildCanalFrogs(g, out) {
      const specs = [
        { idx: 0, x: 272, y: 616, action: 'canal-frog-0' },
        { idx: 1, x: 1225, y: 616, action: 'canal-frog-1' }
      ];
      out.canalFrogs = [];
      specs.forEach((s) => {
        const fg = el('g', { class: 'world-prop' }, g);
        el('ellipse', { cx: s.x, cy: s.y + 6, rx: 22, ry: 7, fill: '#354b5c', opacity: 0.9 }, fg);
        const hopG = el('g', { class: 'canal-frog', style: `transform-origin: ${s.x}px ${s.y}px;` }, fg);
        el('ellipse', { cx: s.x, cy: s.y - 2, rx: 11, ry: 7.5, fill: '#6da392' }, hopG);
        el('circle', { cx: s.x - 5, cy: s.y - 9, r: 4, fill: '#88baa8' }, hopG);
        el('circle', { cx: s.x + 5, cy: s.y - 9, r: 4, fill: '#88baa8' }, hopG);
        el('circle', { cx: s.x - 5, cy: s.y - 9, r: 1.6, fill: '#102130' }, hopG);
        el('circle', { cx: s.x + 5, cy: s.y - 9, r: 1.6, fill: '#102130' }, hopG);
        el('rect', {
          x: s.x - 36,
          y: s.y - 42,
          width: 72,
          height: 72,
          fill: 'transparent',
          class: 'world-hit',
          'data-action': s.action,
          'aria-label': 'Little canal frog'
        }, g);
        out.canalFrogs.push({ x: s.x, y: s.y, node: hopG });
      });
    }

    function buildForegroundFrame(g) {
      // Subtle edge framing reeds & distant upper spandrel silhouettes
      const reedXs = [60, 420, 880, 1480, 1980, 2540];
      reedXs.forEach((rx, i) => {
        const h = i % 2 === 0 ? 118 : 96;
        el('path', {
          d: `M ${rx - 18} 768 Q ${rx - 4} ${768 - h} ${rx + 12} 768 Z`,
          fill: '#0d1322',
          opacity: 0.42
        }, g);
        el('path', {
          d: `M ${rx + 10} 768 Q ${rx + 28} ${768 - h * 0.72} ${rx + 36} 768 Z`,
          fill: '#131c30',
          opacity: 0.36
        }, g);
      });
      // Soft top stone arch corner silhouettes
      [0, 1080, 2120].forEach((ax) => {
        el('path', {
          d: `M ${ax} 0 L ${ax + 120} 0 Q ${ax + 38} 18 ${ax} 68 Z`,
          fill: '#0e1424',
          opacity: 0.46
        }, g);
      });
    }

    function buildHero(g, out) {
      // Soft ambient lantern/wand aura behind hero
      out.heroAura = el('circle', { cx: 168, cy: 487, r: 96, fill: 'url(#hero-aura-grad)', opacity: 0.16, 'pointer-events': 'none' }, g);

      out.heroShadow = el('g', { transform: 'translate(168, 545)' }, g);
      el('ellipse', { cx: 0, cy: 1, rx: 24, ry: 6, fill: '#0b1020', opacity: 0.48 }, out.heroShadow);

      // Baby Luna Moth companion keepsake (unlocks permanently when Puzzle 3 solved)
      out.companionGroup = el('g', { transform: 'translate(126, 442)', opacity: 0, 'pointer-events': 'none' }, g);
      out.companionWingL = el('g', { style: 'transform-origin: 0px 0px;' }, out.companionGroup);
      el('path', { d: 'M -1 -2 C -14 -14, -22 -4, -14 5 C -8 8, -2 4, -1 0 Z', fill: '#cde3d8', opacity: 0.92 }, out.companionWingL);
      out.companionWingR = el('g', { style: 'transform-origin: 0px 0px;' }, out.companionGroup);
      el('path', { d: 'M 1 -2 C 14 -14, 22 -4, 14 5 C 8 8, 2 4, 1 0 Z', fill: '#cde3d8', opacity: 0.92 }, out.companionWingR);
      el('circle', { cx: 0, cy: 0, r: 4.5, fill: '#fff8e2', filter: 'url(#soft-glow)' }, out.companionGroup);

      out.heroGroup = el('g', { transform: 'translate(168, 545)', class: 'hero-actor' }, g);

      // Feet / boots
      out.heroFootL = el('ellipse', { cx: -8, cy: -3, rx: 7, ry: 4.5, fill: '#2a2040' }, out.heroGroup);
      out.heroFootR = el('ellipse', { cx: 9, cy: -3, rx: 7, ry: 4.5, fill: '#2a2040' }, out.heroGroup);

      // Purple cloak back drape
      el('path', {
        d: 'M -8 -60 C -26 -42, -30 -18, -22 -8 L 16 -8 C 20 -26, 12 -48, 8 -60 Z',
        fill: '#463073'
      }, out.heroGroup);

      // Purple robe dress
      el('path', {
        d: 'M -12 -64 L 12 -64 L 22 -8 L -18 -8 Z',
        fill: '#60449c',
        stroke: '#3a2763',
        'stroke-width': 1.4
      }, out.heroGroup);
      // Warm gold hem trim
      el('path', { d: 'M -17 -13 L 21 -13', stroke: '#f2cf7e', 'stroke-width': 2.5 }, out.heroGroup);
      // Purple shawl/cape collar
      el('path', {
        d: 'M -16 -62 Q 0 -46 18 -60 L 13 -68 L -12 -68 Z',
        fill: '#7556b5'
      }, out.heroGroup);

      // Golden-blonde wavy hair behind face
      el('path', {
        d: 'M -18 -82 C -26 -68, -24 -48, -14 -44 L 16 -44 C 24 -52, 24 -70, 18 -84 Z',
        fill: '#dfb653'
      }, out.heroGroup);

      // Pale face
      el('ellipse', { cx: 2, cy: -74, rx: 14.5, ry: 14, fill: '#fdeee4' }, out.heroGroup);
      // Rosy soft cheeks
      el('circle', { cx: -4, cy: -70, r: 3.1, fill: '#f2b5b5', opacity: 0.45 }, out.heroGroup);
      el('circle', { cx: 10, cy: -70, r: 3.1, fill: '#f2b5b5', opacity: 0.45 }, out.heroGroup);

      // Bright emerald-green eyes
      out.heroEyeL = el('ellipse', { cx: -2, cy: -74.5, rx: 3.1, ry: 4.2, fill: '#29a864' }, out.heroGroup);
      out.heroEyeR = el('ellipse', { cx: 8, cy: -74.5, rx: 3.1, ry: 4.2, fill: '#29a864' }, out.heroGroup);
      out.heroPupilL = el('circle', { cx: -1, cy: -76, r: 1.35, fill: '#ffffff' }, out.heroGroup);
      out.heroPupilR = el('circle', { cx: 9, cy: -76, r: 1.35, fill: '#ffffff' }, out.heroGroup);

      // Gentle smile
      el('path', { d: 'M 0.5 -66 Q 3.5 -63.5 6.5 -66', fill: 'none', stroke: '#9f6b64', 'stroke-width': 1.5, 'stroke-linecap': 'round' }, out.heroGroup);

      // Blonde bangs & side locks framing face
      el('path', {
        d: 'M -14 -82 Q -4 -92 14 -84 Q 10 -76 4 -81 Q -4 -74 -12 -74 Z',
        fill: '#f4d47c'
      }, out.heroGroup);
      el('path', {
        d: 'M -13 -80 C -20 -66, -16 -54, -10 -48',
        fill: 'none',
        stroke: '#f4d47c',
        'stroke-width': 5.5,
        'stroke-linecap': 'round'
      }, out.heroGroup);

      // Pointed curved purple witch hat
      el('ellipse', { cx: 1, cy: -85, rx: 28, ry: 6.5, fill: '#473073', stroke: '#312054', 'stroke-width': 1.5 }, out.heroGroup);
      el('path', {
        d: 'M -15 -86 L -2 -124 Q 4 -138 22 -124 Q 12 -119 10 -111 L 16 -86 Z',
        fill: '#553c8b',
        stroke: '#312054',
        'stroke-width': 1.5
      }, out.heroGroup);
      // Gold hat band
      el('path', { d: 'M -14 -87 Q 1 -82 15 -87', fill: 'none', stroke: '#f2cf7e', 'stroke-width': 4 }, out.heroGroup);
      // Optional Starlight Hat Charm keepsake
      out.heroHatCharm = el('polygon', {
        points: '6,-96 8,-91 13,-89 8,-87 6,-82 4,-87 -1,-89 4,-91',
        fill: '#fff6db',
        stroke: '#f2cf7e',
        'stroke-width': 1,
        opacity: 0,
        filter: 'url(#soft-glow)',
        class: 'smooth-mech'
      }, out.heroGroup);

      // Front arm + wooden star-tipped wand
      const wandArm = el('g', { class: 'wand-arm', style: 'transform-origin: 10px -54px;' }, out.heroGroup);
      el('path', { d: 'M 8 -54 Q 18 -46 25 -51', fill: 'none', stroke: '#6f52ad', 'stroke-width': 8, 'stroke-linecap': 'round' }, wandArm);
      el('circle', { cx: 26, cy: -52, r: 4.5, fill: '#fdeee4' }, wandArm);
      el('line', { x1: 26, y1: -52, x2: 45, y2: -74, stroke: '#8c6642', 'stroke-width': 3.5, 'stroke-linecap': 'round' }, wandArm);
      out.wandGlow = el('circle', { cx: 46, cy: -76, r: 9, fill: '#f5e1a4', opacity: 0.28, filter: 'url(#soft-glow)' }, wandArm);
      out.wandStar = el('polygon', {
        points: '46,-84 48.5,-78 55,-76 48.5,-73.5 46,-67.5 43.5,-73.5 37,-76 43.5,-78',
        fill: '#f5e1a4'
      }, wandArm);
    }

    return {
      WORLD_W,
      WORLD_H,
      getGroundY,
      resize,
      screenToWorld,
      worldToScreen,
      setCamera,
      getCameraX,
      getViewWidth,
      updateHero,
      updateWorldState,
      renderCanvas,
      spawnBurst,
      spawnRing,
      spawnAwakeningWave,
      spawnCastArc,
      pushRibbonPoint,
      clearRibbon,
      attractKoi,
      pulseElement,
      swingBell,
      triggerCastPose,
      hopFrog
    };
  }

  window.Fantasia = window.Fantasia || {};
  window.Fantasia.Stage = { createStage, getGroundY, WORLD_W, WORLD_H, SPELL_COLORS, SKY_STARS };
})();
