/**
 * Fully synthesised sound effects (Web Audio API): no audio files, no network.
 * Putt strikes, AC / wall clacks, wooden-bridge roll, fan whoosh, boost, water splash,
 * cup drop and a score-dependent fanfare.
 */

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private woodGain: GainNode | null = null;
  private muted = false;

  get isMuted(): boolean {
    return this.muted;
  }

  init(): void {
    if (this.ctx || typeof window === "undefined") return;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      this.master.connect(this.ctx.destination);
      // shared white-noise buffer
      const len = Math.floor(this.ctx.sampleRate * 1.5);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let seed = 987654321;
      for (let i = 0; i < len; i += 1) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = (seed / 4294967296) * 2 - 1;
      }
      this.noise = buf;
      // looping wood roll bed (gain driven by the engine while the ball rolls on planks)
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const lp = this.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 420;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      src.connect(lp).connect(g).connect(this.master);
      src.start();
      this.woodGain = g;
    } catch {
      this.ctx = null;
    }
  }

  /** Must be called from a user gesture on iOS/Safari. */
  resume(): void {
    this.init();
    if (this.ctx?.state === "suspended") void this.ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.02);
    }
  }

  private tone(
    freq: number,
    endFreq: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    delay = 0,
  ): void {
    if (!this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noiseBurst(
    dur: number,
    freq: number,
    gain: number,
    delay = 0,
    type: BiquadFilterType = "bandpass",
    endFreq?: number,
    q = 1.2,
  ): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (endFreq) filter.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t0 + dur);
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.03);
  }

  /* ---------------- game sounds ---------------- */

  putt(power: number): void {
    this.resume();
    const p = Math.min(1, Math.max(0, power));
    this.tone(210 + p * 60, 70, 0.11, "triangle", 0.32 + p * 0.22);
    this.noiseBurst(0.05, 2400 + p * 800, 0.2 + p * 0.15, 0, "highpass");
  }

  wall(kind: string, speed: number): void {
    const v = Math.min(1, speed / 14);
    if (v < 0.06) return;
    if (kind === "ac") {
      // metallic clang on the air-conditioner bounce board
      this.tone(560, 380, 0.16, "square", 0.09 + v * 0.1);
      this.tone(1180, 900, 0.12, "triangle", 0.07 + v * 0.08, 0.004);
      this.noiseBurst(0.08, 3200, 0.12 + v * 0.12, 0, "bandpass", 1800, 2.2);
    } else if (kind === "wood") {
      this.tone(190, 120, 0.09, "triangle", 0.14 + v * 0.18);
      this.noiseBurst(0.06, 700, 0.1 + v * 0.12, 0, "lowpass");
    } else if (kind === "neon") {
      this.tone(720, 540, 0.14, "sine", 0.1 + v * 0.12);
      this.tone(1440, 1100, 0.1, "sine", 0.05 + v * 0.06, 0.01);
    } else {
      this.tone(150, 90, 0.07, "sine", 0.12 + v * 0.16);
      this.noiseBurst(0.045, 900, 0.08 + v * 0.1, 0, "bandpass", 500, 1);
    }
  }

  circle(speed: number): void {
    const v = Math.min(1, speed / 12);
    if (v < 0.06) return;
    this.tone(330, 260, 0.14, "sine", 0.12 + v * 0.14);
    this.tone(660, 520, 0.1, "triangle", 0.06 + v * 0.08, 0.005);
  }

  fan(speed: number): void {
    const v = Math.min(1, speed / 12);
    if (v < 0.06) return;
    this.noiseBurst(0.16, 500, 0.16 + v * 0.18, 0, "bandpass", 1400, 0.9);
    this.tone(140, 260, 0.12, "sawtooth", 0.06 + v * 0.08);
  }

  boost(): void {
    this.tone(320, 980, 0.26, "sawtooth", 0.1);
    this.tone(640, 1600, 0.24, "sine", 0.08, 0.02);
    this.noiseBurst(0.28, 800, 0.18, 0, "bandpass", 3200, 1.1);
  }

  oob(kind: "water" | "void"): void {
    if (kind === "water") {
      this.noiseBurst(0.5, 1400, 0.34, 0, "lowpass", 180, 0.8);
      this.tone(420, 90, 0.28, "sine", 0.2, 0.02);
      this.noiseBurst(0.22, 900, 0.16, 0.12, "bandpass", 300, 0.9);
    } else {
      this.tone(620, 95, 0.6, "sine", 0.2);
      this.noiseBurst(0.4, 1200, 0.1, 0.05, "bandpass", 240, 0.8);
    }
  }

  woodRoll(level: number): void {
    if (!this.woodGain || !this.ctx) return;
    this.woodGain.gain.setTargetAtTime(Math.min(0.16, Math.max(0, level) * 0.16), this.ctx.currentTime, 0.08);
  }

  cup(heat: number): void {
    // ball drops in the cup
    this.tone(170, 70, 0.14, "sine", 0.34);
    this.noiseBurst(0.12, 800, 0.24, 0, "lowpass");
    this.tone(300, 120, 0.1, "triangle", 0.2, 0.05);
    // fanfare arpeggio, bigger for better scores
    const notes = heat >= 0.99 ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : heat >= 0.7 ? [523.25, 659.25, 783.99, 1046.5] : heat >= 0.45 ? [523.25, 659.25, 783.99] : [392, 523.25];
    notes.forEach((f, i) => {
      this.tone(f, f, 0.22, "triangle", 0.16, 0.16 + i * 0.1);
      this.tone(f * 2, f * 2, 0.16, "sine", 0.05, 0.16 + i * 0.1);
    });
    if (heat >= 0.99) {
      this.noiseBurst(0.5, 5000, 0.08, 0.42, "highpass");
    }
  }

  holeSwitch(): void {
    this.tone(440, 660, 0.14, "sine", 0.12);
    this.tone(660, 880, 0.16, "sine", 0.1, 0.08);
  }

  ui(): void {
    this.tone(700, 900, 0.05, "triangle", 0.07);
  }

  penalty(): void {
    this.tone(300, 180, 0.18, "square", 0.08);
    this.tone(220, 140, 0.22, "square", 0.06, 0.1);
  }
}
