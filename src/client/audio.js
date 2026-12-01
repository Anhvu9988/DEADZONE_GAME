/**
 * Zero-dependency Web Audio API procedural sound engine for CS:GO gunfeel & survival SFX.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.noiseBuf = null;
    this.muted = false;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();

    // Create 1-second white noise buffer for gun cracks, footsteps & explosions
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, len);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  playGunshot(weaponId) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuf) return;

    const now = this.ctx.currentTime;
    const isShotgun = weaponId === 'shotgun';
    const isSniper = weaponId === 'sniper';
    const isPistol = weaponId === 'pistol';
    const isAxe = weaponId === 'axe';

    if (isAxe) {
      // Whoosh melee swing
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(900, now);
      flt.frequency.exponentialRampToValueAtTime(260, now + 0.16);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.26, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      src.connect(flt).connect(gain).connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.2);
      return;
    }

    // Punchy noise blast
    const dur = isSniper ? 0.34 : isShotgun ? 0.28 : isPistol ? 0.12 : 0.18;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isPistol ? 2800 : isSniper ? 3800 : 2100, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + dur);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(isSniper ? 0.55 : isShotgun ? 0.52 : isPistol ? 0.28 : 0.38, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter).connect(nGain).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);

    // Sub-bass punch thump
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isShotgun ? 140 : isSniper ? 185 : 160, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.11);
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(isPistol ? 0.2 : 0.42, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(oGain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playHeadshotDink() {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1920, now);
    osc.frequency.exponentialRampToValueAtTime(1120, now + 0.09);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playTone(freq, dur = 0.09, vol = 0.14, type = 'triangle', endFreq = null) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  playReload() {
    this.playTone(540, 0.06, 0.14, 'square', 320);
    setTimeout(() => this.playTone(760, 0.07, 0.15, 'square', 980), 220);
  }

  playBuild() {
    this.playTone(190, 0.12, 0.25, 'triangle', 95);
  }

  playPickup() {
    this.playTone(620, 0.07, 0.14, 'sine', 960);
  }

  playHurt() {
    this.playTone(145, 0.18, 0.28, 'sawtooth', 62);
  }

  playFootstep() {
    if (this.muted || !this.ctx || !this.noiseBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(420, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(flt).connect(g).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.07);
  }
}
