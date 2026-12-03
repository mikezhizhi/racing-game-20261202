// Every sound is synthesised with WebAudio: an engine hum that follows speed, tyre
// skids, countdown beeps and a lap fanfare. No audio files, nothing fetched. The context
// starts on the first gesture, so browsers never block it.

/** The sound engine; every method is a no-op until the player first interacts. */
export function createAudio() {
  let context = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineFilter = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let muted = false;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc2 = context.createOscillator();
      engineOsc2.type = 'square';
      engineFilter = context.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 900;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      engineOsc2.start();
      const noiseLength = context.sampleRate;
      const buffer = context.createBuffer(1, noiseLength, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < noiseLength; i += 1) data[i] = Math.random() * 2 - 1;
      skidSource = context.createBufferSource();
      skidSource.buffer = buffer;
      skidSource.loop = true;
      const skidFilter = context.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 900;
      skidGain = context.createGain();
      skidGain.gain.value = 0;
      skidSource.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(master);
      skidSource.start();
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, dur, type, gainValue, when = 0) {
    if (!context || muted) return;
    try {
      const osc = context.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      const gain = context.createGain();
      const t = context.currentTime + when;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(gainValue, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    } catch {
      // Sound is garnish: a failure here never stops the game.
    }
  }

  return {
    /** Start the context (call from a key or pointer gesture). */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    /** The engine note follows speed: rpm 0..1 sets pitch and loudness. */
    engine(rpm, running) {
      if (!context || muted) return;
      const t = context.currentTime;
      const target = running ? 0.05 + rpm * 0.075 : 0;
      engineGain.gain.setTargetAtTime(target, t, 0.08);
      engineOsc.frequency.setTargetAtTime(55 + rpm * 165, t, 0.06);
      engineOsc2.frequency.setTargetAtTime(110 + rpm * 330, t, 0.06);
      engineFilter.frequency.setTargetAtTime(500 + rpm * 1600, t, 0.1);
    },
    /** Tyre skid while drifting or sliding on grass; 0 silences it. */
    skid(amount) {
      if (!context || muted) return;
      skidGain.gain.setTargetAtTime(Math.min(0.16, amount * 0.16), context.currentTime, 0.05);
    },
    /** A short beep: the countdown and the gate chime. */
    beep(freq = 880) {
      tone(freq, 0.14, 'square', 0.12);
    },
    /** The GO beep, higher and longer. */
    go() {
      tone(1320, 0.3, 'square', 0.16);
    },
    /** A bump thud when cars touch. */
    bump() {
      tone(110, 0.12, 'triangle', 0.2);
    },
    /** A rising arpeggio when a lap is completed. */
    fanfare() {
      [523, 659, 784, 1047].forEach((freq, i) => tone(freq, 0.22, 'triangle', 0.14, i * 0.09));
    },
    /** Mute or unmute everything; returns the new muted state. */
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
