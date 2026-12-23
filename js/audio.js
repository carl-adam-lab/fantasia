/* ==========================================================================
   Fantasia — Calm Generative Web Audio Soundscape (v2)
   Evolving GRIS-style ambient layers unlocked on first tap.
   Zero speech synthesis, zero microphone recording, zero external audio.
   ========================================================================== */

(function () {
  const STORAGE_KEY = 'fantasia_audio_enabled_v1';
  const PENTATONIC = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99]; // D major pentatonic

  let ctx = null;
  let master = null;
  let ambientGain = null;
  let enabled = true;
  let ambientStarted = false;
  let ambientTimer = null;
  let worldHarmonyLevel = 0; // 0..3
  let padOscA = null;
  let padOscB = null;
  let breatheLfo = null;

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'false') enabled = false;
  } catch (_) {
    // Ignore storage issues in restricted modes
  }

  function ensureContext() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 0.72;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      lp.Q.value = 0.6;
      master.connect(lp);
      lp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended' && !document.hidden) {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone({ freq, type = 'sine', duration = 0.45, gain = 0.08, delay = 0, slideTo = null }) {
    const c = ensureContext();
    if (!c || !master) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration * 0.9);
    }
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(Math.min(0.14, gain), now + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(env);
    env.connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  function playAmbientPulse() {
    if (!enabled || !ambientStarted || document.hidden || !ctx || ctx.state !== 'running') return;
    const lvl = Math.max(0, Math.min(3, worldHarmonyLevel));

    if (lvl === 0) {
      const f = Math.random() < 0.5 ? 440.0 : 369.99; // A4 or F#4
      playTone({ freq: f, type: 'sine', duration: 2.2, gain: 0.022 });
    } else if (lvl === 1) {
      playTone({ freq: 293.66, type: 'sine', duration: 2.1, gain: 0.026 });
      playTone({ freq: 440.0, type: 'sine', duration: 2.0, gain: 0.028, delay: 0.42 });
    } else if (lvl === 2) {
      const top = Math.random() < 0.5 ? 554.37 : 659.25; // C#5 or E5
      playTone({ freq: 293.66, type: 'sine', duration: 2.0, gain: 0.026 });
      playTone({ freq: 369.99, type: 'sine', duration: 1.9, gain: 0.028, delay: 0.36 });
      playTone({ freq: top, type: 'sine', duration: 2.2, gain: 0.032, delay: 0.78 });
    } else {
      playTone({ freq: 293.66, type: 'sine', duration: 2.4, gain: 0.028 });
      playTone({ freq: 440.0, type: 'sine', duration: 2.2, gain: 0.028, delay: 0.34 });
      playTone({ freq: 659.25, type: 'sine', duration: 2.1, gain: 0.032, delay: 0.72 });
      playTone({ freq: 739.99, type: 'sine', duration: 2.5, gain: 0.035, delay: 1.12 });
    }
  }

  function startAmbient() {
    ambientStarted = true;
    const c = ensureContext();
    if (!c || !master) return;

    if (!ambientGain) {
      ambientGain = c.createGain();
      ambientGain.gain.setValueAtTime(0.0001, c.currentTime);
      ambientGain.gain.linearRampToValueAtTime(enabled ? 0.022 : 0.0001, c.currentTime + 1.8);

      const padFilter = c.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 340;
      padFilter.Q.value = 0.5;

      // D2 + A2 warm soft pad
      padOscA = c.createOscillator();
      padOscA.type = 'sine';
      padOscA.frequency.value = 73.42;

      padOscB = c.createOscillator();
      padOscB.type = 'sine';
      padOscB.frequency.value = 110.0;

      const oscBGain = c.createGain();
      oscBGain.gain.value = 0.65;

      // Slow breathing amplitude modulation
      breatheLfo = c.createOscillator();
      breatheLfo.type = 'sine';
      breatheLfo.frequency.value = 0.09;
      const lfoDepth = c.createGain();
      lfoDepth.gain.value = 0.006;

      padOscA.connect(padFilter);
      padOscB.connect(oscBGain);
      oscBGain.connect(padFilter);
      padFilter.connect(ambientGain);
      ambientGain.connect(master);

      breatheLfo.connect(lfoDepth);
      lfoDepth.connect(ambientGain.gain);

      padOscA.start();
      padOscB.start();
      breatheLfo.start();
    } else if (enabled) {
      const target = 0.022 + worldHarmonyLevel * 0.004;
      ambientGain.gain.cancelScheduledValues(c.currentTime);
      ambientGain.gain.setValueAtTime(Math.max(0.0001, ambientGain.gain.value), c.currentTime);
      ambientGain.gain.linearRampToValueAtTime(target, c.currentTime + 0.9);
    }

    if (!ambientTimer) {
      ambientTimer = window.setInterval(playAmbientPulse, 3800);
      window.setTimeout(playAmbientPulse, 950);
    }
  }

  function setWorldHarmony(level) {
    worldHarmonyLevel = Math.max(0, Math.min(3, Math.floor(Number(level) || 0)));
    if (ctx && ambientGain && enabled && ambientStarted) {
      const target = 0.022 + worldHarmonyLevel * 0.005;
      ambientGain.gain.cancelScheduledValues(ctx.currentTime);
      ambientGain.gain.setValueAtTime(Math.max(0.0001, ambientGain.gain.value), ctx.currentTime);
      ambientGain.gain.linearRampToValueAtTime(target, ctx.currentTime + 1.2);
    }
  }

  function unlock() {
    ensureContext();
  }

  function isEnabled() {
    return enabled;
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    try {
      localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch (_) {
      // ignore
    }
    if (!enabled) {
      if (ctx && ambientGain) {
        ambientGain.gain.cancelScheduledValues(ctx.currentTime);
        ambientGain.gain.setValueAtTime(Math.max(0.0001, ambientGain.gain.value), ctx.currentTime);
        ambientGain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
      }
    } else {
      ensureContext();
      if (ambientStarted) {
        startAmbient();
      }
      wordTap(2);
    }
    return enabled;
  }

  function toggle() {
    return setEnabled(!enabled);
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden && ctx.state === 'running') {
      ctx.suspend().catch(() => {});
    } else if (!document.hidden && enabled && ambientStarted && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  });

  function wordTap(index) {
    const freq = PENTATONIC[Math.abs(index) % PENTATONIC.length];
    playTone({ freq, type: 'triangle', duration: 0.36, gain: 0.075 });
  }

  function footstep() {
    playTone({ freq: 112 + Math.random() * 24, type: 'sine', duration: 0.08, gain: 0.026, slideTo: 78 });
  }

  function leverFlip(isOn) {
    if (isOn) {
      playTone({ freq: 148, type: 'triangle', duration: 0.16, gain: 0.09, slideTo: 220 });
      playTone({ freq: 369.99, type: 'sine', duration: 0.32, gain: 0.055, delay: 0.05 });
    } else {
      playTone({ freq: 196, type: 'triangle', duration: 0.16, gain: 0.075, slideTo: 120 });
    }
  }

  function stoneLatch() {
    playTone({ freq: 185, type: 'triangle', duration: 0.35, gain: 0.08, slideTo: 140 });
    playTone({ freq: 293.66, type: 'sine', duration: 0.55, gain: 0.06, delay: 0.08 });
    playTone({ freq: 440, type: 'sine', duration: 0.7, gain: 0.05, delay: 0.16 });
  }

  function lensTurn(colorIndex) {
    const notes = [587.33, 659.25, 739.99];
    const base = notes[colorIndex % notes.length];
    playTone({ freq: base, type: 'sine', duration: 0.52, gain: 0.068 });
    playTone({ freq: base * 1.5, type: 'sine', duration: 0.38, gain: 0.032, delay: 0.03 });
  }

  function mirrorTurn(angleIndex) {
    const bases = [293.66, 329.63, 246.94];
    const f = bases[angleIndex % bases.length];
    playTone({ freq: f * 0.92, type: 'triangle', duration: 0.28, gain: 0.055, slideTo: f });
    playTone({ freq: f * 2, type: 'sine', duration: 0.35, gain: 0.032, delay: 0.04 });
  }

  function mirrorSweepTick(receiverIndex) {
    const ticks = [659.25, 587.33, 493.88];
    const f = ticks[Math.abs(receiverIndex) % ticks.length];
    playTone({ freq: f, type: 'sine', duration: 0.14, gain: 0.04 });
  }

  function frogHop() {
    playTone({ freq: 240, type: 'sine', duration: 0.14, gain: 0.05, slideTo: 390 });
    playTone({ freq: 180, type: 'sine', duration: 0.16, gain: 0.038, delay: 0.12, slideTo: 120 });
  }

  function secretCharm() {
    const sparkle = [587.33, 739.99, 880.0, 1174.66];
    sparkle.forEach((f, idx) => {
      playTone({ freq: f, type: 'sine', duration: 0.85, gain: 0.062, delay: idx * 0.085 });
    });
  }

  function bellRing(bellType, stepCount) {
    const lift = 1 + Math.min(3, Math.max(0, stepCount - 1)) * 0.025;
    if (bellType === 'tall') {
      playTone({ freq: 146.83 * lift, type: 'sine', duration: 1.55, gain: 0.11 });
      playTone({ freq: 220.0 * lift, type: 'sine', duration: 1.25, gain: 0.058 });
      playTone({ freq: 369.99 * lift, type: 'triangle', duration: 0.95, gain: 0.032 });
    } else {
      playTone({ freq: 220.0 * lift, type: 'sine', duration: 1.35, gain: 0.105 });
      playTone({ freq: 329.63 * lift, type: 'sine', duration: 1.05, gain: 0.052 });
      playTone({ freq: 554.37 * lift, type: 'triangle', duration: 0.8, gain: 0.028 });
    }
  }

  function softReset() {
    playTone({ freq: 329.63, type: 'sine', duration: 0.28, gain: 0.045, slideTo: 261.63 });
    playTone({ freq: 261.63, type: 'sine', duration: 0.36, gain: 0.035, delay: 0.11, slideTo: 220 });
  }

  function spellSelect(spell) {
    const freqMap = { LIGHT: 587.33, BLOOM: 493.88, LIFT: 659.25 };
    const freq = freqMap[spell] || 440;
    playTone({ freq, type: 'sine', duration: 0.32, gain: 0.062 });
  }

  function spellCast(success) {
    if (success) {
      [440, 587.33, 739.99, 880].forEach((f, idx) => {
        playTone({ freq: f, type: 'sine', duration: 0.72, gain: 0.065, delay: idx * 0.075 });
      });
    } else {
      playTone({ freq: 329.63, type: 'sine', duration: 0.26, gain: 0.05, slideTo: 293.66 });
      playTone({ freq: 246.94, type: 'sine', duration: 0.38, gain: 0.042, delay: 0.12 });
    }
  }

  function puzzleSolve() {
    const chord = [293.66, 369.99, 440.0, 587.33, 739.99];
    chord.forEach((f, i) => {
      playTone({ freq: f, type: 'sine', duration: 1.55, gain: 0.072 - i * 0.008, delay: i * 0.11 });
    });
  }

  function areaComplete() {
    const melody = [293.66, 440.0, 587.33, 554.37, 659.25, 739.99, 880.0];
    melody.forEach((f, i) => {
      playTone({ freq: f, type: 'sine', duration: 1.85, gain: 0.068, delay: i * 0.14 });
    });
  }

  window.Fantasia = window.Fantasia || {};
  window.Fantasia.Audio = {
    unlock,
    startAmbient,
    setWorldHarmony,
    isEnabled,
    setEnabled,
    toggle,
    wordTap,
    footstep,
    leverFlip,
    stoneLatch,
    lensTurn,
    mirrorTurn,
    mirrorSweepTick,
    frogHop,
    secretCharm,
    bellRing,
    softReset,
    spellSelect,
    spellCast,
    puzzleSolve,
    areaComplete
  };
})();
