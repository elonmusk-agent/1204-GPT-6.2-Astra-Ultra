// All sounds are synthesized locally. The AudioContext is opened by a gesture.
export function createAudio() {
  let context, master, noiseBuffer, ambience;
  let running = true;
  let desiredAmbient = false;
  let disposed = false;
  let ambientRequest = 0;

  async function activate() {
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Context || disposed) return false;
    try {
      if (!context) {
        context = new Context();
        master = context.createGain();
        master.gain.value = 0.72;
        master.connect(context.destination);
      }
      if (context.state !== 'running') await context.resume();
      return !disposed && context.state === 'running';
    } catch {
      return false;
    }
  }

  function getNoise() {
    if (noiseBuffer) return noiseBuffer;
    const frames = Math.ceil(context.sampleRate * 4.7);
    noiseBuffer = context.createBuffer(1, frames, context.sampleRate);
    const samples = noiseBuffer.getChannelData(0);
    // A mix of white and correlated noise keeps the surf soft in headphones.
    let previous = 0;
    for (let i = 0; i < samples.length; i++) {
      const white = Math.random() * 2 - 1;
      previous = previous * 0.91 + white * 0.22;
      samples[i] = white * 0.39 + previous * 0.8;
    }
    return noiseBuffer;
  }

  function startAmbience() {
    const now = context.currentTime;
    const output = context.createGain();
    output.gain.setValueAtTime(0, now);
    output.gain.linearRampToValueAtTime(1, now + 0.55);
    output.connect(master);
    const sources = [],
      nodes = [output];

    function noiseBand(type, hz, resonance, volume, offset) {
      const source = context.createBufferSource();
      source.buffer = getNoise();
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = hz;
      filter.Q.value = resonance;
      const level = context.createGain();
      level.gain.value = volume;
      source.connect(filter).connect(level).connect(output);
      source.start(now, offset);
      sources.push(source);
      nodes.push(source, filter, level);
      return { level, filter };
    }

    function modulate(parameter, hz, depth) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = hz;
      gain.gain.value = depth;
      oscillator.connect(gain).connect(parameter);
      oscillator.start(now);
      sources.push(oscillator);
      nodes.push(oscillator, gain);
    }

    const wash = noiseBand('lowpass', 1420, 0.4, 0.107, 0);
    modulate(wash.level.gain, 0.135, 0.064);
    modulate(wash.level.gain, 0.192, 0.023);
    modulate(wash.filter.frequency, 0.137, 780);
    const breeze = noiseBand('bandpass', 660, 0.52, 0.057, 1.92);
    modulate(breeze.level.gain, 0.071, 0.024);
    const rolling = noiseBand('lowpass', 230, 0.48, running ? 0.045 : 0, 3.16);
    return {
      rollingGain: rolling.level.gain,
      stop() {
        const t = context.currentTime;
        output.gain.cancelScheduledValues(t);
        output.gain.setTargetAtTime(0, t, 0.04);
        sources[0].onended = () => nodes.forEach((node) => node.disconnect());
        sources.forEach((node) => node.stop(t + 0.25));
      },
    };
  }

  async function setAmbient(enabled) {
    const request = ++ambientRequest;
    desiredAmbient = Boolean(enabled);
    if (desiredAmbient) {
      if (!(await activate())) {
        if (request === ambientRequest) desiredAmbient = false;
        return Boolean(ambience);
      }
      if (disposed || request !== ambientRequest) return Boolean(ambience);
      if (!ambience) ambience = startAmbience();
    } else if (ambience) {
      ambience.stop();
      ambience = undefined;
    }
    return Boolean(ambience);
  }

  async function bell() {
    if (!(await activate())) return false;
    const t = context.currentTime + 0.01;
    // Inharmonic partials and two unequal strikes suggest a sprung bicycle bell.
    const partials = [
      [1182, 0.135, 0.67],
      [2395, 0.047, 0.39],
      [3178, 0.031, 0.3],
      [4527, 0.012, 0.18],
    ];
    for (const [delay, force, detune] of [
      [0, 1, 0],
      [0.158, 0.78, -9],
    ]) {
      const strike = t + delay;
      for (const [frequency, amplitude, decay] of partials) {
        const tone = context.createOscillator();
        const level = context.createGain();
        tone.frequency.value = frequency;
        tone.detune.value = detune;
        level.gain.setValueAtTime(0.00001, strike);
        level.gain.exponentialRampToValueAtTime(amplitude * force, strike + 0.003);
        level.gain.exponentialRampToValueAtTime(0.00002, strike + decay);
        tone.connect(level).connect(master);
        tone.onended = () => {
          tone.disconnect();
          level.disconnect();
        };
        tone.start(strike);
        tone.stop(strike + decay + 0.015);
      }
    }
    return true;
  }

  function setRunning(on) {
    running = Boolean(on);
    if (ambience) ambience.rollingGain.setTargetAtTime(running ? 0.045 : 0, context.currentTime, 0.09);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    ++ambientRequest;
    desiredAmbient = false;
    ambience?.stop();
    ambience = undefined;
    if (context && context.state !== 'closed') context.close().catch(() => {});
    noiseBuffer = undefined;
  }

  return { setAmbient, bell, setRunning, dispose };
}
