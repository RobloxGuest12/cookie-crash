// Procedural cartoon SFX via WebAudio - no assets, no copyright.
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.55;
  }

  private blip(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.4, slideTo?: number) {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo !== undefined) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol = 0.4, lowpass = 1200) {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lowpass;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  throw() {
    this.blip(500, 0.14, 'sine', 0.25, 900);
  }
  impact() {
    this.noise(0.22, 0.5, 900);
    this.blip(150, 0.18, 'triangle', 0.4, 70);
  }
  wallBreak() {
    this.noise(0.5, 0.6, 700);
    this.blip(300, 0.4, 'square', 0.2, 60);
  }
  hitByOther() {
    this.blip(400, 0.25, 'sawtooth', 0.3, 120);
  }
  jar() {
    this.blip(700, 0.15, 'sine', 0.3, 1200);
  }
  roll() {
    this.noise(0.08, 0.08, 500);
  }
  countdown(n: number) {
    if (n <= 0) this.blip(1320, 0.35, 'square', 0.25);
    else this.blip(440 + n * 40, 0.18, 'square', 0.2);
  }
  win() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((f, i) => setTimeout(() => this.blip(f, 0.25, 'triangle', 0.35), i * 120));
  }
  ui() {
    this.blip(800, 0.06, 'sine', 0.15);
  }
}
