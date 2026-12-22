/* ==========================================================================
   Fantasia — Unified Panoramic SVG Stage + Ambient Canvas FX
   Logical world: 2400 x 768. Camera pans horizontally inside 1024x768+ view.
   ========================================================================== */

(function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const WORLD_W = 2400;
  const WORLD_H = 768;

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
    let viewW = 1024;
    let lastSpec = null;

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
    const layerFx = el('g', { id: 'layer-svg-fx' }, svg);

    const refs = {};

    buildSky(layerSky);
    buildFarRuins(layerFar);
    buildMidRuins(layerMid);
    buildWater(layerWater);
    buildArchitecture(layerArch);
    buildZone1Props(layerProps, refs);
    buildZone2Props(layerProps, layerBeam, refs);
    buildZone3Props(layerProps, refs);
    buildHero(layerHero, refs);

    // Ambient Canvas particle & burst system
    const ctx = canvas.getContext('2d');
    let canvasW = 1024;
    let canvasH = 768;
    let dpr = 1;
    const motes = [];
    const bursts = [];
    const rings = [];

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
      svg.setAttribute('viewBox', `${cameraX.toFixed(1)} 0 ${viewW} ${WORLD_H}`);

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
        y: (wy / WORLD_H) * canvasH
      };
    }

    function setCamera(targetX) {
      cameraX = clamp(targetX, 0, Math.max(0, WORLD_W - viewW));
      svg.setAttribute('viewBox', `${cameraX.toFixed(1)} 0 ${viewW} ${WORLD_H}`);
      layerFar.setAttribute('transform', `translate(${(cameraX * 0.35).toFixed(1)}, 0)`);
      layerMid.setAttribute('transform', `translate(${(cameraX * 0.16).toFixed(1)}, 0)`);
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

    function updateHero({ x, y, facing, walking, walkTime, activeSpell, blinkClosed }) {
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

      const wandColor = activeSpell ? SPELL_COLORS[activeSpell] || '#f5cf76' : '#f5e1a4';
      refs.wandStar.setAttribute('fill', wandColor);
      refs.wandGlow.setAttribute('fill', wandColor);
      refs.wandGlow.setAttribute('opacity', activeSpell ? '0.68' : '0.28');
      refs.wandGlow.setAttribute('r', activeSpell ? '15' : '9');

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

      // Sluice Lock glow
      if (state.puzzle1Solved) {
        refs.sluiceLockRune.setAttribute('fill', '#7ad8f5');
        refs.sluiceLockGlow.setAttribute('opacity', '0.72');
        refs.sluiceGate.setAttribute('transform', 'translate(0, 128)');
        refs.steppingPillars.forEach((p, idx) => {
          p.setAttribute('transform', `translate(0, 0)`);
          p.setAttribute('data-raised', 'true');
          refs.steppingRunes[idx].setAttribute('opacity', '0.9');
        });
      } else {
        const readyGlow = leversMatched ? 0.6 + Math.sin(timeSec * 3.2) * 0.2 : 0.14;
        refs.sluiceLockRune.setAttribute('fill', leversMatched ? '#f5cf76' : '#58698c');
        refs.sluiceLockGlow.setAttribute('opacity', readyGlow.toFixed(2));
        refs.sluiceGate.setAttribute('transform', 'translate(0, 0)');
        refs.steppingPillars.forEach((p, idx) => {
          p.setAttribute('transform', 'translate(0, 118)');
          refs.steppingRunes[idx].setAttribute('opacity', '0.15');
        });
      }

      /* --- Puzzle 2: Lens, Mirror, Live Light Beam, Moonbridge --- */
      const colorObj = WorldGen.LENS_COLORS.find((c) => c.id === state.lensColor) || WorldGen.LENS_COLORS[0];
      const targetObj = WorldGen.MIRROR_TARGETS.find((t) => t.id === state.mirrorTarget) || WorldGen.MIRROR_TARGETS[0];

      refs.lensCrystal.setAttribute('fill', colorObj.hex);
      refs.lensAura.setAttribute('fill', colorObj.hex);
      refs.lensAura.setAttribute('opacity', '0.32');

      // Angle mirror face smoothly toward selected receiver
      const dx = targetObj.x - 1145;
      const dy = targetObj.y - 435;
      const beamAngleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const mirrorTilt = clamp(-28 + beamAngleDeg * 0.55, -52, 8);
      refs.mirrorHead.setAttribute('transform', `rotate(${mirrorTilt.toFixed(1)} 1145 435)`);

      // Live beam paths
      const skyToLens = 'M 995 0 L 995 435';
      const lensToMirror = 'M 995 435 L 1145 435';
      const mirrorToTarget = `M 1145 435 L ${targetObj.x} ${targetObj.y}`;

      refs.beamSky.setAttribute('d', skyToLens);
      refs.beamBounceOuter.setAttribute('d', `${lensToMirror} ${mirrorToTarget}`);
      refs.beamBounceOuter.setAttribute('stroke', colorObj.hex);
      refs.beamBounceCore.setAttribute('d', `${lensToMirror} ${mirrorToTarget}`);
      refs.beamImpact.setAttribute('cx', String(targetObj.x));
      refs.beamImpact.setAttribute('cy', String(targetObj.y));
      refs.beamImpact.setAttribute('fill', colorObj.hex);

      // Highlight active receiver glow
      WorldGen.MIRROR_TARGETS.forEach((t) => {
        const isLit = t.id === state.mirrorTarget;
        const isGoal = state.puzzle2Solved && t.id === spec.puzzle2.targetReceiver;
        refs.receiverGlows[t.id].setAttribute('fill', isLit ? colorObj.hex : '#475569');
        refs.receiverGlows[t.id].setAttribute('opacity', isGoal ? '0.98' : isLit ? '0.78' : '0.18');
      });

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

      // Dormant Star-Moss Planter
      refs.mossBlooms.setAttribute('opacity', state.mossBloomed ? '1' : '0');
      refs.mossBlooms.setAttribute('transform', state.mossBloomed ? 'translate(0, 0)' : 'translate(0, 10)');
      refs.mossTargetAura.setAttribute(
        'opacity',
        state.bellsSolved && !state.puzzle3Solved && spec.puzzle3.sanctuaryTarget === 'moss'
          ? (0.28 + Math.sin(timeSec * 3) * 0.14).toFixed(2)
          : state.mossBloomed
          ? '0.42'
          : '0'
      );

      // Dark Sanctuary Lantern
      refs.lanternFlame.setAttribute('opacity', state.lanternLit ? '1' : '0');
      refs.lanternGlass.setAttribute('fill', state.lanternLit ? '#f5cf76' : '#2c354f');
      refs.lanternAura.setAttribute(
        'opacity',
        state.bellsSolved && !state.puzzle3Solved && spec.puzzle3.sanctuaryTarget === 'lantern'
          ? (0.3 + Math.sin(timeSec * 3) * 0.14).toFixed(2)
          : state.lanternLit
          ? '0.48'
          : '0'
      );

      // Giant Lunar Moth
      const mothBob = state.puzzle3Solved && !prefersReducedMotion ? Math.sin(timeSec * 2.1) * 9 - 22 : 0;
      refs.mothGroup.setAttribute('transform', `translate(2125, ${(485 + mothBob).toFixed(1)})`);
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

      ctx.globalAlpha = 1;
    }

    function buildDefs(d) {
      // Twilight sky gradient (calm GRIS/Hollow Knight matte slate-indigo)
      const skyGrad = el('linearGradient', { id: 'sky-grad', x1: 0, y1: 0, x2: 0, y2: 1 }, d);
      el('stop', { offset: '0%', 'stop-color': '#131a2c' }, skyGrad);
      el('stop', { offset: '54%', 'stop-color': '#1f2b47' }, skyGrad);
      el('stop', { offset: '100%', 'stop-color': '#2b3e56' }, skyGrad);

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

      // Subtle beam glow
      const beamGlow = el('filter', { id: 'beam-glow', x: '-30%', y: '-30%', width: '160%', height: '160%' }, d);
      el('feGaussianBlur', { stdDeviation: '6', result: 'blur' }, beamGlow);
      const bMerge = el('feMerge', {}, beamGlow);
      el('feMergeNode', { in: 'blur' }, bMerge);
      el('feMergeNode', { in: 'SourceGraphic' }, bMerge);
    }

    function buildSky(g) {
      el('rect', { x: 0, y: 0, width: WORLD_W, height: WORLD_H, fill: 'url(#sky-grad)' }, g);

      // Calm tiny stars
      const starSeeds = [
        [95, 72], [220, 128], [380, 62], [540, 108], [690, 56], [835, 118],
        [1080, 74], [1230, 134], [1390, 68], [1560, 116], [1710, 60], [1890, 102],
        [2045, 76], [2180, 138], [2310, 82], [310, 198], [760, 210], [1480, 195],
        [1970, 184], [1165, 224], [610, 178], [1795, 206]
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

      // Soft pale moon (drifts gently with parallax)
      refs.moonGroup = el('g', {}, g);
      el('circle', { cx: 615, cy: 158, r: 92, fill: '#f5f1e2', opacity: 0.08 }, refs.moonGroup);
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

      // Floor rune conduits from levers to Sluice Lock
      const { LEVER_DEFS } = window.Fantasia.WorldGen;
      LEVER_DEFS.forEach((def, idx) => {
        const yOff = 562 + idx * 9;
        out.leverConduits[def.id] = el(
          'path',
          {
            d: `M ${def.x} 545 L ${def.x} ${yOff} L 558 ${yOff} L 558 545`,
            fill: 'none',
            stroke: '#2f3d5e',
            'stroke-width': 4,
            'stroke-linejoin': 'round',
            opacity: 0.55
          },
          g
        );
      });

      // Mossy Clue Tablet (x: 215, y: 545)
      const tabletG = el('g', { class: 'world-prop', 'data-action': 'clue-zone1' }, g);
      out.pulseTargets.clue1 = tabletG;
      el('path', {
        d: 'M 183 545 L 183 472 Q 183 444 215 444 Q 247 444 247 472 L 247 545 Z',
        fill: '#384664',
        stroke: '#64769c',
        'stroke-width': 2
      }, tabletG);
      // Soft moss cap
      el('path', {
        d: 'M 186 462 Q 204 446 226 456 Q 238 450 245 466 Q 226 462 212 468 Q 198 460 186 462 Z',
        fill: '#56786b',
        opacity: 0.9
      }, tabletG);
      // Glowing etched rune lines
      out.stoneGlow1 = el('g', { filter: 'url(#soft-glow)' }, tabletG);
      el('line', { x1: 199, y1: 484, x2: 231, y2: 484, stroke: '#cbd5f5', 'stroke-width': 3, 'stroke-linecap': 'round' }, out.stoneGlow1);
      el('line', { x1: 199, y1: 499, x2: 225, y2: 499, stroke: '#f5cf76', 'stroke-width': 3, 'stroke-linecap': 'round' }, out.stoneGlow1);
      el('line', { x1: 199, y1: 514, x2: 229, y2: 514, stroke: '#cbd5f5', 'stroke-width': 3, 'stroke-linecap': 'round' }, out.stoneGlow1);
      // Generous hit rect (>= 80x110)
      el('rect', { x: 173, y: 432, width: 84, height: 120, fill: 'transparent', class: 'world-hit', 'data-action': 'clue-zone1', 'aria-label': 'Mossy clue stone' }, g);

      // 3 Rune Levers (moon=325, leaf=410, owl=495)
      LEVER_DEFS.forEach((def) => {
        const lg = el('g', { class: 'world-prop' }, g);
        // Stone medallion behind icon above lever
        el('circle', { cx: def.x, cy: 452, r: 22, fill: '#273350', stroke: '#5c6f96', 'stroke-width': 2 }, lg);
        out.leverGlows[def.id] = el('circle', { cx: def.x, cy: 452, r: 19, fill: '#64748b', opacity: 0.22 }, lg);

        // Distinct carved icon for each lever
        if (def.id === 'moon') {
          el('path', {
            d: `M ${def.x + 5} 440 A 12 12 0 1 0 ${def.x + 5} 464 A 9.5 9.5 0 1 1 ${def.x + 5} 440 Z`,
            fill: '#f1f5f9'
          }, lg);
        } else if (def.id === 'leaf') {
          el('path', {
            d: `M ${def.x} 466 C ${def.x - 13} 456, ${def.x - 10} 440, ${def.x} 438 C ${def.x + 10} 440, ${def.x + 13} 456, ${def.x} 466 Z`,
            fill: '#dbeee4'
          }, lg);
          el('line', { x1: def.x, y1: 441, x2: def.x, y2: 465, stroke: '#273350', 'stroke-width': 2 }, lg);
        } else {
          // Simple owl silhouette icon
          el('ellipse', { cx: def.x, cy: 454, rx: 9, ry: 11, fill: '#e8eef7' }, lg);
          el('polygon', { points: `${def.x - 8},445 ${def.x - 5},439 ${def.x - 1},444`, fill: '#e8eef7' }, lg);
          el('polygon', { points: `${def.x + 8},445 ${def.x + 5},439 ${def.x + 1},444`, fill: '#e8eef7' }, lg);
          el('circle', { cx: def.x - 3.5, cy: 450, r: 2, fill: '#273350' }, lg);
          el('circle', { cx: def.x + 3.5, cy: 450, r: 2, fill: '#273350' }, lg);
        }

        // Lever arm & knob
        const arm = el('g', { transform: `rotate(-32 ${def.x} 525)`, class: 'smooth-mech' }, lg);
        el('line', { x1: def.x, y1: 525, x2: def.x, y2: 486, stroke: '#c7d2e6', 'stroke-width': 6, 'stroke-linecap': 'round' }, arm);
        el('circle', { cx: def.x, cy: 484, r: 9, fill: '#f2cf7e', stroke: '#4c3e26', 'stroke-width': 2 }, arm);
        out.leverArms[def.id] = arm;

        // Lever base housing
        el('path', {
          d: `M ${def.x - 20} 545 L ${def.x - 16} 522 L ${def.x + 16} 522 L ${def.x + 20} 545 Z`,
          fill: '#3c4c70',
          stroke: '#7588ad',
          'stroke-width': 1.5
        }, lg);

        // Generous hit rect (80x120)
        el('rect', {
          x: def.x - 40,
          y: 428,
          width: 80,
          height: 124,
          fill: 'transparent',
          class: 'world-hit',
          'data-action': `lever-${def.id}`,
          'aria-label': `${def.label} lever`
        }, g);
      });

      // Sluice Lock Pedestal (x: 565, y: 545)
      const lockG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.sluiceLock = lockG;
      el('rect', { x: 545, y: 486, width: 40, height: 59, rx: 4, fill: '#354361', stroke: '#6c80a8', 'stroke-width': 2 }, lockG);
      out.sluiceLockGlow = el('circle', { cx: 565, cy: 468, r: 24, fill: '#f5cf76', opacity: 0.14, filter: 'url(#soft-glow)' }, lockG);
      out.sluiceLockRune = el('polygon', {
        points: '565,448 580,468 565,488 550,468',
        fill: '#58698c',
        stroke: '#e8eef7',
        'stroke-width': 1.5
      }, lockG);
      el('rect', {
        x: 525,
        y: 428,
        width: 80,
        height: 124,
        fill: 'transparent',
        class: 'world-hit',
        'data-action': 'sluice-lock',
        'aria-label': 'Gate stone lock'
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

      // Spirit Lantern Shrine (Clue Stone for Zone 2, x: 895, y: 495)
      const shrineG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.clue2 = shrineG;
      el('rect', { x: 874, y: 432, width: 42, height: 63, rx: 6, fill: '#384664', stroke: '#6c7fa6', 'stroke-width': 2 }, shrineG);
      el('path', { d: 'M 868 432 L 895 404 L 922 432 Z', fill: '#475778', stroke: '#7b8eb3', 'stroke-width': 1.5 }, shrineG);
      out.stoneGlow2 = el('g', { filter: 'url(#soft-glow)' }, shrineG);
      el('circle', { cx: 895, cy: 454, r: 9, fill: '#9ee0f7' }, out.stoneGlow2);
      el('line', { x1: 882, y1: 474, x2: 908, y2: 474, stroke: '#e8eef7', 'stroke-width': 3, 'stroke-linecap': 'round' }, out.stoneGlow2);
      el('rect', { x: 855, y: 392, width: 80, height: 112, fill: 'transparent', class: 'world-hit', 'data-action': 'clue-zone2', 'aria-label': 'Spirit lantern shrine' }, g);

      // Color Lens Wheel (x: 995, y: 495)
      const lensG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.lens = lensG;
      // Stand
      el('rect', { x: 983, y: 454, width: 24, height: 41, fill: '#384664', stroke: '#6c7fa6', 'stroke-width': 1.5 }, lensG);
      el('rect', { x: 969, y: 486, width: 52, height: 9, rx: 2, fill: '#4a5a7d' }, lensG);
      // Outer brass wheel ring
      out.lensAura = el('circle', { cx: 995, cy: 435, r: 38, fill: '#f5cf76', opacity: 0.28, filter: 'url(#soft-glow)' }, lensG);
      el('circle', { cx: 995, cy: 435, r: 29, fill: 'none', stroke: '#c9a66b', 'stroke-width': 6 }, lensG);
      out.lensCrystal = el('circle', { cx: 995, cy: 435, r: 22, fill: '#f5cf76', opacity: 0.88, stroke: '#fff7e0', 'stroke-width': 1.5 }, lensG);
      // Hit rect
      el('rect', { x: 950, y: 384, width: 90, height: 120, fill: 'transparent', class: 'world-hit', 'data-action': 'lens-wheel', 'aria-label': 'Color lens wheel' }, g);

      // Rotatable Brass Mirror (x: 1145, y: 495)
      const mirG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.mirror = mirG;
      el('rect', { x: 1134, y: 452, width: 22, height: 43, fill: '#3c4966', stroke: '#6c7fa6', 'stroke-width': 1.5 }, mirG);
      el('rect', { x: 1118, y: 486, width: 54, height: 9, rx: 2, fill: '#4c5b7c' }, mirG);
      // Small astrolabe dial ring
      el('circle', { cx: 1145, cy: 435, r: 34, fill: 'none', stroke: '#9aaac9', 'stroke-width': 2, 'stroke-dasharray': '4 6', opacity: 0.65 }, mirG);
      out.mirrorHead = el('g', { transform: 'rotate(-18 1145 435)', class: 'smooth-mech' }, mirG);
      el('rect', { x: 1137, y: 400, width: 14, height: 70, rx: 6, fill: '#d6b779', stroke: '#5c4b2d', 'stroke-width': 2 }, out.mirrorHead);
      el('rect', { x: 1146, y: 404, width: 6, height: 62, rx: 3, fill: '#e8f4ff' }, out.mirrorHead);
      el('rect', { x: 1098, y: 380, width: 94, height: 122, fill: 'transparent', class: 'world-hit', 'data-action': 'mirror-turn', 'aria-label': 'Brass mirror' }, g);

      // Live Geometric Light Beam Layer
      out.beamSky = el('path', { d: 'M 995 0 L 995 435', stroke: '#f0f4ff', 'stroke-width': 11, opacity: 0.36, 'stroke-linecap': 'round' }, beamG);
      out.beamBounceOuter = el('path', { d: 'M 995 435 L 1145 435 L 1595 295', fill: 'none', stroke: '#f5cf76', 'stroke-width': 13, opacity: 0.56, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', filter: 'url(#beam-glow)' }, beamG);
      out.beamBounceCore = el('path', { d: 'M 995 435 L 1145 435 L 1595 295', fill: 'none', stroke: '#ffffff', 'stroke-width': 3.5, opacity: 0.94, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, beamG);
      out.beamImpact = el('circle', { cx: 1595, cy: 295, r: 14, fill: '#f5cf76', opacity: 0.85, filter: 'url(#soft-glow)' }, beamG);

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

      // Receiver Tower at x=1590 holding all 3 distinct targets: arch (295), owl (405), frog (515)
      el('rect', { x: 1582, y: 268, width: 52, height: 228, rx: 4, fill: '#2c3954', stroke: '#56688e', 'stroke-width': 1.5 }, g);
      el('path', { d: 'M 1574 268 Q 1608 228 1642 268 Z', fill: '#3d4d70' }, g);

      // 1) High Star Arch receiver (x:1595, y:295)
      out.receiverGlows.arch = el('circle', { cx: 1595, cy: 295, r: 22, fill: '#475569', opacity: 0.2, filter: 'url(#soft-glow)' }, g);
      el('polygon', { points: '1595,274 1601,289 1616,295 1601,301 1595,316 1589,301 1574,295 1589,289', fill: '#e8eef7' }, g);

      // 2) Middle Owl Stone receiver (x:1615, y:405)
      out.receiverGlows.owl = el('circle', { cx: 1615, cy: 405, r: 22, fill: '#475569', opacity: 0.2, filter: 'url(#soft-glow)' }, g);
      el('ellipse', { cx: 1615, cy: 406, rx: 14, ry: 17, fill: '#94a3b8' }, g);
      el('polygon', { points: '1603,393 1607,383 1613,392', fill: '#cbd5e1' }, g);
      el('polygon', { points: '1627,393 1623,383 1617,392', fill: '#cbd5e1' }, g);
      el('circle', { cx: 1610, cy: 402, r: 3, fill: '#1e293b' }, g);
      el('circle', { cx: 1620, cy: 402, r: 3, fill: '#1e293b' }, g);

      // 3) Low Frog Stone receiver (x:1600, y:515)
      out.receiverGlows.frog = el('circle', { cx: 1600, cy: 515, r: 22, fill: '#475569', opacity: 0.2, filter: 'url(#soft-glow)' }, g);
      el('ellipse', { cx: 1600, cy: 518, rx: 17, ry: 11, fill: '#7f9b93' }, g);
      el('circle', { cx: 1593, cy: 506, r: 5.5, fill: '#a1bfb6' }, g);
      el('circle', { cx: 1607, cy: 506, r: 5.5, fill: '#a1bfb6' }, g);
      el('circle', { cx: 1593, cy: 506, r: 2.2, fill: '#1e293b' }, g);
      el('circle', { cx: 1607, cy: 506, r: 2.2, fill: '#1e293b' }, g);
    }

    function buildZone3Props(g, out) {
      out.bellStars = [];

      // Sanctuary Altar Tablet (x: 1665, y: 495)
      const altarG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.clue3 = altarG;
      el('path', {
        d: 'M 1640 495 L 1644 422 Q 1665 398 1686 422 L 1690 495 Z',
        fill: '#3c4a6b',
        stroke: '#7587ad',
        'stroke-width': 2
      }, altarG);
      out.stoneGlow3 = el('g', { filter: 'url(#soft-glow)' }, altarG);
      el('line', { x1: 1652, y1: 438, x2: 1678, y2: 438, stroke: '#f5cf76', 'stroke-width': 3, 'stroke-linecap': 'round' }, out.stoneGlow3);
      el('line', { x1: 1652, y1: 452, x2: 1674, y2: 452, stroke: '#e8eef7', 'stroke-width': 3, 'stroke-linecap': 'round' }, out.stoneGlow3);
      el('line', { x1: 1652, y1: 466, x2: 1678, y2: 466, stroke: '#e8eef7', 'stroke-width': 3, 'stroke-linecap': 'round' }, out.stoneGlow3);
      el('rect', { x: 1626, y: 392, width: 78, height: 112, fill: 'transparent', class: 'world-hit', 'data-action': 'clue-zone3', 'aria-label': 'Sanctuary altar' }, g);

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

      // Tall Bronze Bell (x: 1775, top pivot 322)
      out.bellTallSwing = el('g', { class: 'bell-swing', style: 'transform-origin: 1775px 322px;' }, g);
      el('line', { x1: 1775, y1: 322, x2: 1775, y2: 344, stroke: '#9aaac9', 'stroke-width': 3 }, out.bellTallSwing);
      el('path', {
        d: 'M 1762 344 L 1788 344 L 1796 420 L 1802 432 L 1748 432 L 1754 420 Z',
        fill: '#b8945e',
        stroke: '#f0d49b',
        'stroke-width': 1.8
      }, out.bellTallSwing);
      el('circle', { cx: 1775, cy: 436, r: 6, fill: '#f5cf76' }, out.bellTallSwing);
      el('rect', { x: 1735, y: 332, width: 80, height: 120, fill: 'transparent', class: 'world-hit', 'data-action': 'bell-tall', 'aria-label': 'Tall bronze bell' }, g);

      // Round Bronze Bell (x: 1865, top pivot 322)
      out.bellRoundSwing = el('g', { class: 'bell-swing', style: 'transform-origin: 1865px 322px;' }, g);
      el('line', { x1: 1865, y1: 322, x2: 1865, y2: 358, stroke: '#9aaac9', 'stroke-width': 3 }, out.bellRoundSwing);
      el('path', {
        d: 'M 1844 388 A 21 28 0 0 1 1886 388 L 1894 418 L 1836 418 Z',
        fill: '#a68268',
        stroke: '#e8cbb0',
        'stroke-width': 1.8
      }, out.bellRoundSwing);
      el('circle', { cx: 1865, cy: 422, r: 6, fill: '#f5cf76' }, out.bellRoundSwing);
      el('rect', { x: 1825, y: 332, width: 80, height: 120, fill: 'transparent', class: 'world-hit', 'data-action': 'bell-round', 'aria-label': 'Round bronze bell' }, g);

      // Dormant Star-Moss Planter (x: 1960, y: 495)
      const mossG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.moss = mossG;
      out.mossTargetAura = el('circle', { cx: 1960, cy: 462, r: 38, fill: '#9fd8b5', opacity: 0, filter: 'url(#soft-glow)' }, mossG);
      el('path', { d: 'M 1930 495 L 1936 468 L 1984 468 L 1990 495 Z', fill: '#3d4c6e', stroke: '#6c7da1', 'stroke-width': 2 }, mossG);
      el('path', { d: 'M 1934 468 Q 1948 456 1960 462 Q 1974 454 1986 468 Z', fill: '#4f6d63' }, mossG);
      out.mossBlooms = el('g', { opacity: 0, style: 'transform-origin: 1960px 468px;', class: 'smooth-mech' }, mossG);
      // Luminous lavender & gold star-flowers
      [
        [1944, 444, '#c4a8ff'],
        [1960, 430, '#f5cf76'],
        [1976, 446, '#9fd8b5']
      ].forEach(([fx, fy, fc]) => {
        el('line', { x1: fx, y1: 464, x2: fx, y2: fy, stroke: '#88c9a1', 'stroke-width': 3 }, out.mossBlooms);
        el('polygon', {
          points: `${fx},${fy - 11} ${fx + 4},${fy - 4} ${fx + 11},${fy} ${fx + 4},${fy + 4} ${fx},${fy + 11} ${fx - 4},${fy + 4} ${fx - 11},${fy} ${fx - 4},${fy - 4}`,
          fill: fc,
          filter: 'url(#soft-glow)'
        }, out.mossBlooms);
      });
      el('rect', { x: 1920, y: 405, width: 80, height: 98, fill: 'transparent', class: 'world-hit', 'data-action': 'target-moss', 'aria-label': 'Star moss planter' }, g);

      // Dark Sanctuary Lantern (x: 2040, y: 495)
      const lanG = el('g', { class: 'world-prop' }, g);
      out.pulseTargets.lantern = lanG;
      out.lanternAura = el('circle', { cx: 2040, cy: 446, r: 40, fill: '#f5cf76', opacity: 0, filter: 'url(#soft-glow)' }, lanG);
      el('rect', { x: 2033, y: 462, width: 14, height: 33, fill: '#354361' }, lanG);
      el('rect', { x: 2024, y: 486, width: 32, height: 9, rx: 2, fill: '#47577a' }, lanG);
      out.lanternGlass = el('rect', { x: 2025, y: 428, width: 30, height: 34, rx: 8, fill: '#2c354f', stroke: '#8aa0c7', 'stroke-width': 2 }, lanG);
      out.lanternFlame = el('circle', { cx: 2040, cy: 445, r: 10, fill: '#fff3c4', opacity: 0, filter: 'url(#soft-glow)' }, lanG);
      el('path', { d: 'M 2019 430 L 2040 410 L 2061 430 Z', fill: '#455475' }, lanG);
      el('rect', { x: 2002, y: 400, width: 76, height: 104, fill: 'transparent', class: 'world-hit', 'data-action': 'target-lantern', 'aria-label': 'Dark sanctuary lantern' }, g);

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

    function buildHero(g, out) {
      out.heroShadow = el('g', { transform: 'translate(135, 545)' }, g);
      el('ellipse', { cx: 0, cy: 1, rx: 24, ry: 6, fill: '#0b1020', opacity: 0.48 }, out.heroShadow);

      out.heroGroup = el('g', { transform: 'translate(135, 545)', class: 'hero-actor' }, g);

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
      setCamera,
      getCameraX,
      getViewWidth,
      updateHero,
      updateWorldState,
      renderCanvas,
      spawnBurst,
      spawnRing,
      spawnCastArc,
      pulseElement,
      swingBell,
      triggerCastPose
    };
  }

  window.Fantasia = window.Fantasia || {};
  window.Fantasia.Stage = { createStage, getGroundY, WORLD_W, WORLD_H, SPELL_COLORS };
})();
