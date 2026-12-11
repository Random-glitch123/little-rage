class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  enabled = true;

  ensure(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 0.5 : 0;
  }

  private buf(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (!this.noiseBuf) {
      const len = Math.floor(this.ctx.sampleRate * 0.4);
      const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
    }
    return this.noiseBuf;
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    slideTo?: number,
  ): void {
    this.ensure();
    if (!this.ctx || !this.master || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private noise(dur: number, gain: number, cutoff: number): void {
    this.ensure();
    if (!this.ctx || !this.master || !this.enabled) return;
    const b = this.buf();
    if (!b) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  shoot(vol = 1, pitch = 220): void {
    if (!this.enabled) return;
    this.noise(0.09, 0.22 * vol, 1600);
    this.tone(pitch, 0.07, 'square', 0.05 * vol, Math.max(60, pitch * 0.5));
  }

  hit(vol = 1): void {
    if (!this.enabled) return;
    this.noise(0.05, 0.12 * vol, 700);
  }

  kill(vol = 1): void {
    if (!this.enabled) return;
    this.noise(0.13, 0.16 * vol, 500);
    this.tone(140, 0.16, 'sawtooth', 0.03 * vol, 60);
  }

  reload(): void {
    this.tone(340, 0.05, 'square', 0.04);
    window.setTimeout(() => this.tone(260, 0.06, 'square', 0.04), 90);
  }

  empty(): void {
    this.tone(900, 0.03, 'square', 0.03);
  }

  buy(): void {
    this.tone(520, 0.08, 'triangle', 0.06);
    window.setTimeout(() => this.tone(780, 0.1, 'triangle', 0.06), 80);
  }

  deny(): void {
    this.tone(160, 0.12, 'square', 0.06, 90);
  }

  levelup(): void {
    this.tone(440, 0.1, 'triangle', 0.07);
    window.setTimeout(() => this.tone(660, 0.1, 'triangle', 0.07), 90);
    window.setTimeout(() => this.tone(880, 0.16, 'triangle', 0.07), 180);
  }

  powerup(): void {
    this.tone(600, 0.08, 'sine', 0.07);
    window.setTimeout(() => this.tone(900, 0.08, 'sine', 0.07), 80);
    window.setTimeout(() => this.tone(1200, 0.12, 'sine', 0.06), 160);
  }

  down(): void {
    this.tone(220, 0.35, 'sawtooth', 0.07, 60);
  }

  revive(): void {
    this.tone(300, 0.12, 'sine', 0.07);
    window.setTimeout(() => this.tone(500, 0.18, 'sine', 0.07), 100);
  }

  wave(): void {
    this.tone(110, 0.3, 'sawtooth', 0.05, 80);
    window.setTimeout(() => this.tone(164, 0.4, 'sawtooth', 0.05, 120), 160);
  }

  gameover(): void {
    this.tone(180, 0.6, 'sawtooth', 0.08, 50);
    window.setTimeout(() => this.tone(120, 0.8, 'sawtooth', 0.07, 40), 220);
  }

  chain(): void {
    this.noise(0.12, 0.1, 6000);
    this.tone(1900, 0.08, 'square', 0.03, 520);
    window.setTimeout(() => this.tone(1400, 0.07, 'square', 0.025, 380), 45);
  }

  fire(): void {
    this.noise(0.28, 0.07, 900);
    this.tone(90, 0.2, 'sawtooth', 0.03, 140);
  }

  gravity(): void {
    this.tone(70, 0.5, 'sine', 0.07, 42);
    this.tone(140, 0.4, 'triangle', 0.03, 90);
  }

  toxic(): void {
    this.noise(0.4, 0.08, 420);
    this.tone(160, 0.3, 'sine', 0.04, 110);
  }

  lifesteal(): void {
    this.tone(420, 0.18, 'sine', 0.04, 760);
  }

  vote(): void {
    this.tone(520, 0.09, 'square', 0.05);
    window.setTimeout(() => this.tone(700, 0.09, 'square', 0.05), 80);
    window.setTimeout(() => this.tone(940, 0.14, 'square', 0.045), 160);
  }

  hardcoreDeath(): void {
    this.noise(0.5, 0.14, 320);
    this.tone(90, 0.9, 'sawtooth', 0.08, 32);
    window.setTimeout(() => this.tone(55, 1.1, 'sawtooth', 0.07, 24), 260);
  }
}

export const sfx = new Sfx();
