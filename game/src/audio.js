// EMBERWOOD — Survive the Wild
// Tiny WebAudio synth: every sound effect is generated, no audio assets
// and no network. The context is created lazily on the first user
// gesture so browsers allow playback. Nothing here ever throws.

let ctx = null;

// Create (or resume) the audio context on first gesture.
// Guarded: if the browser has no WebAudio, play stays silent.
export function unlockAudio() {
  try {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
  } catch (_err) {
    // Audio is cosmetic; a failure must never break the game.
  }
}

// Internal tone helper: one oscillator with an exponential gain ramp
// down to near-zero so notes end cleanly instead of clicking.
// freq slides to slideTo when given; every step is guarded.
function tone(freq, duration, type, gain, slideTo) {
  try {
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== undefined && slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), now + duration);
    }
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch (_err) {
    // Silent failure: the game must keep running without sound.
  }
}

// Play a tone after a short delay, used for multi-note jingles.
function toneAt(delay, freq, duration, type, gain, slideTo) {
  setTimeout(() => tone(freq, duration, type, gain, slideTo), delay);
}

export const sfx = {
  gather() { tone(520, 0.09, 'triangle', 0.12, 760); },
  chop() { tone(190, 0.08, 'square', 0.08, 120); },
  build() {
    tone(240, 0.12, 'square', 0.12, 180);
    toneAt(110, 360, 0.1, 'triangle', 0.1, 480);
  },
  eat() { tone(660, 0.08, 'sine', 0.12, 880); },
  hurt() { tone(140, 0.22, 'sawtooth', 0.16, 70); },
  wolfDie() { tone(320, 0.18, 'sawtooth', 0.1, 90); },
  swing() { tone(300, 0.07, 'sine', 0.06, 180); },
  win() {
    tone(523, 0.16, 'triangle', 0.12);
    toneAt(140, 659, 0.16, 'triangle', 0.12);
    toneAt(280, 784, 0.24, 'triangle', 0.12);
  },
  lose() { tone(220, 0.3, 'sawtooth', 0.1, 110); },
};
