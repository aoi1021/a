import type { WeaponId } from '../shared/types.ts';
import { loadAudioSettings, type AudioSettings } from './storage.ts';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private settings: AudioSettings = loadAudioSettings();

  private ensureContext(): AudioContext | null {
    if (!this.settings.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setSettings(settings: AudioSettings) {
    this.settings = settings;
  }

  getSettings(): AudioSettings {
    return this.settings;
  }

  private gain(mult = 1): number {
    return this.settings.volume * mult;
  }

  private noiseBuffer(ctx: AudioContext, duration: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const len = Math.max(1, Math.floor(sampleRate * duration));
    const buf = ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  playClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(280, ctx.currentTime + 0.045);
    g.gain.setValueAtTime(this.gain(0.16), ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.045);
    osc.connect(g).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.05);
  }

  playFire(weaponId?: WeaponId) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (weaponId === 'machine_gun') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(280 + Math.random() * 40, now);
      osc.frequency.exponentialRampToValueAtTime(90, now + 0.06);
      g.gain.setValueAtTime(this.gain(0.14), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
      return;
    }

    if (weaponId === 'heavy_rocket') {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer(ctx, 0.28);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(140, now + 0.26);
      const g = ctx.createGain();
      g.gain.setValueAtTime(this.gain(0.32), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      noise.connect(filter).connect(g).connect(ctx.destination);
      noise.start(now);
      return;
    }

    // Missile pod whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(ctx, 0.16);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1200, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.15);
    const g = ctx.createGain();
    g.gain.setValueAtTime(this.gain(0.22), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    noise.connect(filter).connect(g).connect(ctx.destination);
    noise.start(now);
  }

  playAdsToggle() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.06);
    g.gain.setValueAtTime(this.gain(0.09), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playDash() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(ctx, 0.22);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(1500, now + 0.08);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(this.gain(0.22), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    noise.connect(filter).connect(g).connect(ctx.destination);
    noise.start(now);
  }

  playHitArmor() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.07);
    g.gain.setValueAtTime(this.gain(0.14), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  playHitChassis() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.09);
    g.gain.setValueAtTime(this.gain(0.2), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playPartBreak() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(ctx, 0.24);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(750, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(this.gain(0.26), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    noise.connect(filter).connect(g).connect(ctx.destination);
    noise.start(now);

    const osc = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.19);
    g2.gain.setValueAtTime(this.gain(0.18), now);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g2).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  playExplosion() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(ctx, 0.55);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(650, now);
    filter.frequency.exponentialRampToValueAtTime(70, now + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(this.gain(0.38), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    noise.connect(filter).connect(g).connect(ctx.destination);
    noise.start(now);
  }

  playResult(victory: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = victory ? [440, 554, 659, 880] : [330, 294, 247, 196];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.1);
      g.gain.setValueAtTime(this.gain(0.16), now + i * 0.1);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.26);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + i * 0.1);
      osc.stop(now + i * 0.1 + 0.28);
    });
  }
}

export const sound = new SoundEngine();
