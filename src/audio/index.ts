/**
 * Audio controller stub for M0.
 * Web Audio synthesis and sound effects will be added in M2.
 */

export interface AudioController {
  isMuted(): boolean;
  setMuted(muted: boolean): void;
}

export function createAudioController(): AudioController {
  let muted = false;
  return {
    isMuted(): boolean {
      return muted;
    },
    setMuted(next: boolean): void {
      muted = next;
    },
  };
}
