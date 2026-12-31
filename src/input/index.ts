/**
 * Unified mouse and touch input handler producing one "aim + use" action.
 * Clears held state on window blur or tab visibility loss.
 * No WASD, no pointer lock.
 */

export interface FrameInput {
  ndcX: number;
  ndcY: number;
  pointerInside: boolean;
  triggerHit: boolean;
  holding: boolean;
}

export interface InputController {
  consumeFrameInput(): FrameInput;
  dispose(): void;
}

export function createInputController(canvas: HTMLCanvasElement): InputController {
  let ndcX = 0;
  let ndcY = 0;
  let pointerInside = false;
  let holding = false;
  let queuedTrigger = false;
  let activePointerId: number | null = null;

  function updateNdc(event: PointerEvent): void {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    ndcX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    ndcY = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    pointerInside = true;
  }

  const clearHold = (): void => {
    holding = false;
    queuedTrigger = false;
    activePointerId = null;
  };

  const onVisibilityChange = (): void => {
    if (document.hidden) {
      clearHold();
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    updateNdc(event);
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if (event.pointerType === 'touch') {
      event.preventDefault();
    }
    updateNdc(event);
    activePointerId = event.pointerId;
    holding = true;
    queuedTrigger = true;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable (e.g. synthetic events).
    }
  };

  const releasePointer = (event: PointerEvent): void => {
    if (activePointerId !== null && event.pointerId !== activePointerId) {
      return;
    }
    holding = false;
    activePointerId = null;
  };

  const onPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && !holding) {
      pointerInside = false;
    }
  };

  canvas.addEventListener('pointermove', onPointerMove, { passive: true });
  canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
  canvas.addEventListener('pointerup', releasePointer, { passive: true });
  canvas.addEventListener('pointercancel', releasePointer, { passive: true });
  canvas.addEventListener('pointerleave', onPointerLeave, { passive: true });
  window.addEventListener('blur', clearHold);
  document.addEventListener('visibilitychange', onVisibilityChange);

  function consumeFrameInput(): FrameInput {
    const triggerHit = queuedTrigger;
    queuedTrigger = false;
    return {
      ndcX,
      ndcY,
      pointerInside,
      triggerHit,
      holding,
    };
  }

  function dispose(): void {
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointerup', releasePointer);
    canvas.removeEventListener('pointercancel', releasePointer);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    window.removeEventListener('blur', clearHold);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }

  return { consumeFrameInput, dispose };
}
