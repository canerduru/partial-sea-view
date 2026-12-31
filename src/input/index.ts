/**
 * Unified mouse/touch input controller stub for M0.
 * Full aim + use handling will be wired in M1.
 */

export interface AimAction {
  ndcX: number;
  ndcY: number;
  active: boolean;
}

export interface InputController {
  getAim(): AimAction;
  dispose(): void;
}

export function createInputController(): InputController {
  const aim: AimAction = { ndcX: 0, ndcY: 0, active: false };
  return {
    getAim(): AimAction {
      return aim;
    },
    dispose(): void {
      // Nothing registered in M0.
    },
  };
}
