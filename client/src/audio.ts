/** Tiny procedural WebAudio sound bank — no external assets. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  enabled = true;

  ensure(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 0.32 : 0;
  }

  private noiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (!this.noise) {
      const len = Math.floor(this.ctx.sampleRate * 0.35);
      const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = b;
    }
    return this.noise;
  }

  private burst(duration: number, gain: number, filter: number, kind: BiquadFilterType): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    if (!src.buffer) return;
    const biquad = this.ctx.createBiquadFilter();
    biquad.type = kind;
    biquad.frequency.value = filter;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
    src.connect(biquad).connect(g).connect(this.master);
    src.start();
    src.stop(this.ctx.currentTime + duration + 0.02);
  }

  private tone(freq: number, duration: number, gain: number, type: OscillatorType, slide = 0): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, this.ctx.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), this.ctx.currentTime + duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
    o.connect(g).connect(this.master);
    o.start();
    o.stop(this.ctx.currentTime + duration + 0.02);
  }

  shot(): void {
    this.burst(0.14, 0.55, 1800, 'lowpass');
    this.tone(110, 0.1, 0.22, 'square', -70);
  }

  turret(): void {
    this.burst(0.07, 0.22, 2400, 'lowpass');
    this.tone(160, 0.06, 0.1, 'square', -90);
  }

  heavy(): void {
    this.burst(0.22, 0.7, 700, 'lowpass');
    this.tone(72, 0.18, 0.3, 'sawtooth', -40);
  }

  hit(): void {
    this.burst(0.06, 0.3, 3200, 'bandpass');
  }

  kill(): void {
    this.burst(0.18, 0.35, 900, 'lowpass');
    this.tone(90, 0.14, 0.12, 'sawtooth', -50);
  }

  deny(): void {
    this.tone(120, 0.09, 0.16, 'square');
    this.tone(90, 0.12, 0.12, 'square');
  }

  build(): void {
    this.tone(420, 0.08, 0.16, 'square');
    this.tone(620, 0.12, 0.14, 'square');
  }

  pickup(): void {
    this.tone(660, 0.08, 0.16, 'square');
    this.tone(990, 0.12, 0.14, 'square');
  }

  wave(): void {
    this.tone(180, 0.22, 0.2, 'sawtooth', 180);
    this.tone(270, 0.3, 0.14, 'sawtooth', 90);
  }

  strength(): void {
    this.tone(90, 0.5, 0.2, 'sawtooth', -40);
    this.tone(64, 0.6, 0.14, 'square', 20);
  }

  gameover(): void {
    this.tone(180, 0.6, 0.22, 'sawtooth', -120);
    this.tone(120, 0.9, 0.18, 'square', -60);
  }

  victory(): void {
    this.tone(330, 0.16, 0.16, 'square');
    this.tone(440, 0.16, 0.16, 'square');
    this.tone(660, 0.4, 0.16, 'square');
  }
}
