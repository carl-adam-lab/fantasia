/* ==========================================================================
   Fantasia — Calm Web Audio Synthesizer
   Zero speech synthesis, zero microphone recording. Unlocks on first tap.
   ========================================================================== */

(function () {
  const STORAGE_KEY = 'fantasia_audio_enabled_v1';
  const PENTATONIC = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99]; // D major pentatonic

  let ctx = null;
  let master = null;
  let enabled = true;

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
    if (ctx.state === 'suspended') {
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
    osc.stop(now + duration + 0.04);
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
    if (enabled) {
      ensureContext();
      wordTap(2);
    }
    return enabled;
  }

  function toggle() {
    return setEnabled(!enabled);
  }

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

  function bellRing(bellType, stepCount) {
    const lift = 1 + Math.min(3, Math.max(0, stepCount - 1)) * 0.025;
    if (bellType === 'tall') {
      // Deep warm bronze D3 + A3 + F#4
      playTone({ freq: 146.83 * lift, type: 'sine', duration: 1.55, gain: 0.11 });
      playTone({ freq: 220.0 * lift, type: 'sine', duration: 1.25, gain: 0.058 });
      playTone({ freq: 369.99 * lift, type: 'triangle', duration: 0.95, gain: 0.032 });
    } else {
      // Bright round bronze A3 + E4 + C#5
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
    isEnabled,
    setEnabled,
    toggle,
    wordTap,
    footstep,
    leverFlip,
    stoneLatch,
    lensTurn,
    mirrorTurn,
    bellRing,
    softReset,
    spellSelect,
    spellCast,
    puzzleSolve,
    areaComplete
  };
})();
