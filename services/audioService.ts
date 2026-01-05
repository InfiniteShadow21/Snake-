class AudioService {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private musicInterval: any = null;
  private currentStep = 0;
  private isMusicPlaying = false;

  private initContext() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopMusic();
    }
  }

  private playTone(freq: number, type: OscillatorType, duration: number, volume: number = 0.1, fadeOut: boolean = true) {
    if (this.muted || !this.ctx) return;
    
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);

    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    if (fadeOut) {
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
    }

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  private playNoise(duration: number, volume: number = 0.05) {
    if (this.muted || !this.ctx) return;
    const bufferSize = this.ctx.sampleRate * duration;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + duration);
    
    noise.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start();
  }

  playEat() {
    this.initContext();
    this.playTone(880, 'sine', 0.1, 0.1);
    this.playTone(440, 'triangle', 0.2, 0.05);
  }

  playStart() {
    this.initContext();
    const notes = [440, 523.25, 659.25, 880];
    notes.forEach((freq, i) => {
      setTimeout(() => {
        this.playTone(freq, 'square', 0.2, 0.05);
      }, i * 80);
    });
  }

  playGameOver() {
    this.initContext();
    this.stopMusic();
    const notes = [440, 349.23, 293.66, 220];
    notes.forEach((freq, i) => {
      setTimeout(() => {
        this.playTone(freq, 'sawtooth', 0.5, 0.08);
      }, i * 150);
    });
  }

  startMusic(tempoMs: number = 150) {
    this.initContext();
    if (this.isMusicPlaying) return;
    this.isMusicPlaying = true;
    this.currentStep = 0;
    
    const tick = () => {
      if (!this.isMusicPlaying || this.muted) return;
      
      const step = this.currentStep % 16;
      
      // Drum Layer
      if (step % 4 === 0) {
        this.playTone(step % 8 === 0 ? 60 : 50, 'sine', 0.1, 0.12);
      }
      if (step === 4 || step === 12) {
        this.playNoise(0.05, 0.04);
      }

      // Bassline (A-minor Pentatonic)
      const bassFreqs = [55, 65.41, 73.42, 82.41, 55, 65.41, 98, 82.41];
      const bFreq = bassFreqs[Math.floor(step / 2) % 8];
      if (step % 2 === 0) {
        this.playTone(bFreq, 'triangle', 0.3, 0.05);
      }

      // Melody Layer (Higher energy)
      const melFreqs = [440, 523.25, 587.33, 659.25, 783.99, 880, 523.25, 440];
      if (step % 8 === 0 || step === 3 || step === 11) {
        const mFreq = melFreqs[Math.floor(Math.random() * melFreqs.length)];
        this.playTone(mFreq, 'sine', 0.15, 0.03);
      }

      // High-hats
      if (step % 2 === 1) {
        this.playNoise(0.01, 0.02);
      }

      this.currentStep++;
      this.musicInterval = setTimeout(tick, Math.max(tempoMs, 80));
    };

    tick();
  }

  stopMusic() {
    this.isMusicPlaying = false;
    if (this.musicInterval) {
      clearTimeout(this.musicInterval);
      this.musicInterval = null;
    }
  }
}

export const audioService = new AudioService();