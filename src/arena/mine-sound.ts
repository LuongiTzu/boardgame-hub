export function mineSoundEnabled() {
  return localStorage.getItem('arena.mineSound') !== 'off';
}

export function playMineSound(ctx: AudioContext, sound: 'flag' | 'dig' | 'hit') {
  if (!mineSoundEnabled() || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  if (sound === 'flag') {
    for (const [offset, pitch] of [[0, 310], [.055, 730]]) {
      const tone = ctx.createOscillator(), gain = ctx.createGain(), at = now + offset;
      tone.type = 'triangle';
      tone.frequency.setValueAtTime(pitch, at);
      gain.gain.setValueAtTime(.085, at);
      gain.gain.exponentialRampToValueAtTime(.001, at + .09);
      tone.connect(gain).connect(ctx.destination);
      tone.start(at); tone.stop(at + .1);
    }
    return;
  }
  const blast = sound === 'hit', duration = blast ? .54 : .14;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  noise.buffer = buffer;
  filter.type = blast ? 'lowpass' : 'bandpass';
  filter.frequency.setValueAtTime(blast ? 1900 : 2400, now);
  filter.frequency.exponentialRampToValueAtTime(blast ? 85 : 530, now + duration);
  gain.gain.setValueAtTime(blast ? .23 : .16, now);
  gain.gain.exponentialRampToValueAtTime(.001, now + duration);
  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start();
}
