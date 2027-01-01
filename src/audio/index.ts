/**
 * Procedural Web Audio synthesizer for Partial Sea View (M2).
 * Zero external audio files; unlocks lazily on first user gesture.
 * Gracefully no-ops if Web Audio is unavailable or blocked.
 */

import type { ToolId } from '../sim/economy';
import type { CellMaterial } from '../sim/wall';

export interface AudioController {
  unlock(): void;
  isMuted(): boolean;
  setMuted(muted: boolean): void;
  setSeaViewPercent(percent: number): void;
  playImpact(toolId: ToolId, material: CellMaterial, isWeakSpot: boolean): void;
  playCollapse(chunkCount: number): void;
  playSurprise(kind: 'styrofoam' | 'copper_pipe'): void;
  playShopBuy(): void;
  playPriceTick(): void;
  playEndingChord(): void;
  playSoldChime(): void;
  playHelmetTonk(): void;
  playBrickLay(): void;
  dispose(): void;
}

export interface AudioOptions {
  initialMuted?: boolean;
  onMuteChange?: (muted: boolean) => void;
}

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export function createAudioController(options: AudioOptions = {}): AudioController {
  let muted = options.initialMuted ?? false;
  let iosUnlocked = false;
  let silentAudio: HTMLAudioElement | null = null;
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let ambientSource: AudioBufferSourceNode | null = null;
  let ambientLfo: OscillatorNode | null = null;
  let ambientGain: GainNode | null = null;
  let currentSeaViewPct = 0;
  let lastPriceTickMs = 0;

  function setupAmbientWaves(context: AudioContext, buffer: AudioBuffer): void {
    if (ambientSource || !masterGain) {
      return;
    }
    try {
      const src = context.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;
      filter.Q.value = 0.7;

      const lfo = context.createOscillator();
      const lfoGain = context.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 120;
      lfo.connect(lfoGain).connect(filter.frequency);

      const g = context.createGain();
      g.gain.value = (currentSeaViewPct / 100) * 0.048;

      src.connect(filter).connect(g).connect(masterGain);
      src.start();
      lfo.start();

      ambientSource = src;
      ambientLfo = lfo;
      ambientGain = g;
    } catch {
      // Safe to skip ambient bed on restricted audio hosts.
    }
  }

  function ensureContext(): AudioContext | null {
    if (muted || typeof window === 'undefined') {
      return null;
    }
    if (!ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtor) {
        return null;
      }
      try {
        ctx = new AudioCtor();
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0 : 1;
        masterGain.connect(ctx.destination);
      } catch {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Ignore autoplay rejection until next gesture.
      });
    }
    if (!noiseBuffer && ctx) {
      const length = Math.floor(ctx.sampleRate * 1.5);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      noiseBuffer = buffer;
    }
    if (ctx && noiseBuffer) {
      setupAmbientWaves(ctx, noiseBuffer);
    }
    return ctx;
  }

  function setSeaViewPercent(percent: number): void {
    currentSeaViewPct = Math.max(0, Math.min(100, percent));
    if (ctx && ambientGain) {
      const target = (currentSeaViewPct / 100) * 0.048;
      ambientGain.gain.setTargetAtTime(target, ctx.currentTime, 0.28);
    }
  }

  function getOutputNode(context: AudioContext): AudioNode {
    return masterGain ?? context.destination;
  }

  function unlock(): void {
    if (muted) {
      return;
    }
    try {
      const nav = navigator as Navigator & {
        audioSession?: { type: string };
      };
      if (nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Ignore on browsers without navigator.audioSession.
    }
    if (typeof Audio !== 'undefined') {
      try {
        if (!silentAudio) {
          silentAudio = new Audio(SILENT_WAV_DATA_URI);
          silentAudio.loop = true;
          silentAudio.setAttribute('playsinline', '');
          silentAudio.volume = 0.01;
        }
        if (silentAudio.paused) {
          silentAudio.play().catch(() => {
            // Safe to ignore autoplay rejections until next gesture.
          });
        }
      } catch {
        // Safe to ignore on restricted hosts.
      }
    }
    const context = ensureContext();
    if (!context) {
      return;
    }
    if (context.state !== 'running') {
      context.resume().catch(() => {
        // Safe to ignore until next gesture.
      });
    }
    if (!iosUnlocked || context.state !== 'running') {
      try {
        const buffer = context.createBuffer(1, 1, context.sampleRate);
        const src = context.createBufferSource();
        src.buffer = buffer;
        src.connect(getOutputNode(context));
        src.start(0);
        iosUnlocked = true;
      } catch {
        // Safe to ignore.
      }
    }
  }

  function isMuted(): boolean {
    return muted;
  }

  function setMuted(next: boolean): void {
    muted = next;
    if (ctx && masterGain) {
      masterGain.gain.setValueAtTime(muted ? 0 : 1, ctx.currentTime);
      if (muted && ctx.state === 'running') {
        ctx.suspend().catch(() => {
          // Safe to ignore.
        });
      } else if (!muted && ctx.state === 'suspended') {
        ctx.resume().catch(() => {
          // Safe to ignore.
        });
      }
    }
    if (!muted) {
      unlock();
    } else {
      try {
        silentAudio?.pause();
      } catch {
        // Safe to ignore.
      }
    }
    options.onMuteChange?.(muted);
  }

  function playImpact(
    toolId: ToolId,
    material: CellMaterial,
    isWeakSpot: boolean
  ): void {
    const context = ensureContext();
    if (!context || !noiseBuffer) {
      return;
    }

    const now = context.currentTime;
    const pitchJitter = 0.88 + Math.random() * 0.24;
    const isHeavy = toolId === 'sledgehammer';
    const isJack = toolId === 'jackhammer';
    const isConcrete = material === 'concrete_slab' || material === 'column';

    // Layer 1: Low body thud.
    const osc = context.createOscillator();
    const oscGain = context.createGain();
    osc.type = isHeavy ? 'triangle' : 'sine';
    const startFreq = (isHeavy ? 96 : isJack ? 145 : 122) * pitchJitter;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(32, startFreq * 0.34),
      now + (isHeavy ? 0.16 : isJack ? 0.06 : 0.1)
    );
    oscGain.gain.setValueAtTime(isHeavy ? 0.28 : isJack ? 0.13 : 0.2, now);
    oscGain.gain.exponentialRampToValueAtTime(
      0.001,
      now + (isHeavy ? 0.18 : isJack ? 0.07 : 0.12)
    );
    osc.connect(oscGain).connect(getOutputNode(context));
    osc.start(now);
    osc.stop(now + 0.2);

    // Layer 2: Filtered masonry crack/crunch noise.
    const noise = context.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(
      (isConcrete ? 1450 : 920) * pitchJitter,
      now
    );
    filter.Q.setValueAtTime(isConcrete ? 1.8 : 1.0, now);
    const noiseGain = context.createGain();
    noiseGain.gain.setValueAtTime(isHeavy ? 0.26 : isJack ? 0.14 : 0.18, now);
    noiseGain.gain.exponentialRampToValueAtTime(
      0.001,
      now + (isHeavy ? 0.19 : isJack ? 0.06 : 0.11)
    );
    noise.connect(filter).connect(noiseGain).connect(getOutputNode(context));
    noise.start(now, Math.random() * 0.25, 0.22);

    // Layer 3: Crisp ring for weak spots, hollow ceramic knock for bricks, or rebar ping for concrete.
    const isBrick = material === 'plaster_brick' || material === 'bare_brick' || material === 'patch_brick';
    if (isWeakSpot || isConcrete || isBrick) {
      const ring = context.createOscillator();
      const ringGain = context.createGain();
      ring.type = isBrick && !isWeakSpot ? 'triangle' : 'sine';
      const ringFreq = (isWeakSpot ? 780 : isConcrete ? 560 : 390) * pitchJitter;
      ring.frequency.setValueAtTime(ringFreq, now);
      ring.frequency.exponentialRampToValueAtTime(
        ringFreq * (isConcrete ? 0.92 : 0.72),
        now + (isWeakSpot ? 0.18 : isConcrete ? 0.11 : 0.065)
      );
      ringGain.gain.setValueAtTime(
        isWeakSpot ? 0.14 : isConcrete ? 0.075 : 0.055,
        now
      );
      ringGain.gain.exponentialRampToValueAtTime(
        0.001,
        now + (isWeakSpot ? 0.2 : isConcrete ? 0.12 : 0.07)
      );
      ring.connect(ringGain).connect(getOutputNode(context));
      ring.start(now);
      ring.stop(now + 0.22);
    }
  }

  function playCollapse(chunkCount: number): void {
    const context = ensureContext();
    if (!context || !noiseBuffer) {
      return;
    }

    const now = context.currentTime;
    const scale = Math.min(1, 0.35 + chunkCount / 30);

    // Deep lowpass rumble.
    const rumble = context.createBufferSource();
    rumble.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280 + scale * 180, now);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.24 * scale, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    rumble.connect(filter).connect(gain).connect(getOutputNode(context));
    rumble.start(now, 0, 0.6);

    // Three staggered mini-clatter taps.
    for (let i = 0; i < 3; i += 1) {
      const delay = 0.08 + i * 0.09 + Math.random() * 0.04;
      const tap = context.createOscillator();
      const tapGain = context.createGain();
      tap.type = 'triangle';
      tap.frequency.setValueAtTime(140 + Math.random() * 90, now + delay);
      tap.frequency.exponentialRampToValueAtTime(55, now + delay + 0.08);
      tapGain.gain.setValueAtTime(0.09 * scale, now + delay);
      tapGain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.09);
      tap.connect(tapGain).connect(getOutputNode(context));
      tap.start(now + delay);
      tap.stop(now + delay + 0.1);
    }
  }

  function playSurprise(kind: 'styrofoam' | 'copper_pipe'): void {
    const context = ensureContext();
    if (!context || !noiseBuffer) {
      return;
    }
    const now = context.currentTime;

    if (kind === 'styrofoam') {
      const pop = context.createOscillator();
      const popGain = context.createGain();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(420, now);
      pop.frequency.exponentialRampToValueAtTime(110, now + 0.16);
      popGain.gain.setValueAtTime(0.2, now);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      pop.connect(popGain).connect(getOutputNode(context));
      pop.start(now);
      pop.stop(now + 0.2);

      const fizz = context.createBufferSource();
      fizz.buffer = noiseBuffer;
      const filter = context.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1800, now);
      const fizzGain = context.createGain();
      fizzGain.gain.setValueAtTime(0.16, now);
      fizzGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      fizz.connect(filter).connect(fizzGain).connect(getOutputNode(context));
      fizz.start(now, 0.1, 0.28);
      return;
    }

    // Warm copper pipe chime.
    for (const [idx, freq] of [587.33, 880, 1174.66].entries()) {
      const osc = context.createOscillator();
      const g = context.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      g.gain.setValueAtTime(0.12, now + idx * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.35);
      osc.connect(g).connect(getOutputNode(context));
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.38);
    }
  }

  function playShopBuy(): void {
    const context = ensureContext();
    if (!context) {
      return;
    }
    const now = context.currentTime;
    for (const [idx, freq] of [523.25, 659.25].entries()) {
      const osc = context.createOscillator();
      const g = context.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      g.gain.setValueAtTime(0.12, now + idx * 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.18);
      osc.connect(g).connect(getOutputNode(context));
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.2);
    }
  }

  function playPriceTick(): void {
    const nowMs = performance.now();
    if (nowMs - lastPriceTickMs < 180) {
      return;
    }
    lastPriceTickMs = nowMs;

    const context = ensureContext();
    if (!context) {
      return;
    }
    const now = context.currentTime;
    const osc = context.createOscillator();
    const g = context.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1040, now);
    g.gain.setValueAtTime(0.03, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g).connect(getOutputNode(context));
    osc.start(now);
    osc.stop(now + 0.04);
  }

  function playEndingChord(): void {
    const context = ensureContext();
    if (!context) {
      return;
    }
    const now = context.currentTime;
    // Warm major-7th Aegean evening chord (C4, E4, G4, B4).
    const freqs = [261.63, 329.63, 392.0, 493.88];
    freqs.forEach((freq, i) => {
      const osc = context.createOscillator();
      const g = context.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      g.gain.setValueAtTime(0.001, now + i * 0.08);
      g.gain.linearRampToValueAtTime(0.07, now + i * 0.08 + 0.35);
      g.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
      osc.connect(g).connect(getOutputNode(context));
      osc.start(now + i * 0.08);
      osc.stop(now + 2.7);
    });
  }

  function playSoldChime(): void {
    const context = ensureContext();
    if (!context) {
      return;
    }
    const now = context.currentTime;
    // Bright 3-note deal-closed arpeggio (E5, A5, E6).
    for (const [idx, freq] of [659.25, 880, 1318.5].entries()) {
      const osc = context.createOscillator();
      const g = context.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      g.gain.setValueAtTime(0.001, now + idx * 0.08);
      g.gain.linearRampToValueAtTime(0.11, now + idx * 0.08 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.45);
      osc.connect(g).connect(getOutputNode(context));
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.48);
    }
  }

  function playHelmetTonk(): void {
    const context = ensureContext();
    if (!context) return;
    const now = context.currentTime;
    // Comic hollow metallic-plastic hard-hat "TONK!"
    const osc = context.createOscillator();
    const g = context.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(215, now + 0.14);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g).connect(getOutputNode(context));
    osc.start(now);
    osc.stop(now + 0.26);

    const overtone = context.createOscillator();
    const og = context.createGain();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(980, now);
    overtone.frequency.exponentialRampToValueAtTime(520, now + 0.18);
    og.gain.setValueAtTime(0.14, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    overtone.connect(og).connect(getOutputNode(context));
    overtone.start(now);
    overtone.stop(now + 0.24);
  }

  function playBrickLay(): void {
    const context = ensureContext();
    if (!context || !noiseBuffer) return;
    const now = context.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;
    // Soft masonry clink
    const osc = context.createOscillator();
    const g = context.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(160 * jitter, now + 0.06);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g).connect(getOutputNode(context));
    osc.start(now);
    osc.stop(now + 0.08);
    // Light mortar trowel scrape
    const noise = context.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1250 * jitter, now);
    filter.Q.setValueAtTime(1.4, now);
    const ng = context.createGain();
    ng.gain.setValueAtTime(0.07, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    noise.connect(filter).connect(ng).connect(getOutputNode(context));
    noise.start(now, Math.random() * 0.2, 0.09);
  }

  function dispose(): void {
    try {
      ambientSource?.stop();
      ambientSource?.disconnect();
    } catch {
      // Ignore stop errors.
    }
    try {
      ambientLfo?.stop();
      ambientLfo?.disconnect();
    } catch {
      // Ignore stop errors.
    }
    ambientSource = null;
    ambientLfo = null;
    ambientGain = null;
    try {
      silentAudio?.pause();
    } catch {
      // Ignore pause errors.
    }
    silentAudio = null;
    if (ctx) {
      ctx.close().catch(() => {
        // Ignore close errors.
      });
      ctx = null;
    }
    masterGain = null;
    noiseBuffer = null;
  }

  return {
    unlock,
    isMuted,
    setMuted,
    setSeaViewPercent,
    playImpact,
    playCollapse,
    playSurprise,
    playShopBuy,
    playPriceTick,
    playEndingChord,
    playSoldChime,
    playHelmetTonk,
    playBrickLay,
    dispose,
  };
}
