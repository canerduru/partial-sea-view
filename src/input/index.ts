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

export interface InputOptions {
  onPanDelta?: (deltaNdcX: number) => void;
}

export function createInputController(
  canvas: HTMLCanvasElement,
  options?: InputOptions
): InputController {
  let ndcX = 0;
  let ndcY = 0;
  let pointerInside = false;
  let holding = false;
  let queuedTrigger = false;
  let activePointerId: number | null = null;
  const activeTouches = new Map<number, { x: number; y: number }>();
  let cachedRect = canvas.getBoundingClientRect();

  const refreshRect = (): void => {
    cachedRect = canvas.getBoundingClientRect();
  };

  function updateNdc(event: PointerEvent): void {
    if (cachedRect.width <= 0 || cachedRect.height <= 0) {
      refreshRect();
    }
    if (cachedRect.width <= 0 || cachedRect.height <= 0) {
      return;
    }
    ndcX = ((event.clientX - cachedRect.left) / cachedRect.width) * 2 - 1;
    ndcY = -(((event.clientY - cachedRect.top) / cachedRect.height) * 2 - 1);
    pointerInside = true;
  }

  const clearHold = (): void => {
    holding = false;
    queuedTrigger = false;
    activePointerId = null;
    activeTouches.clear();
  };

  const onVisibilityChange = (): void => {
    if (document.hidden) {
      clearHold();
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' && activeTouches.has(event.pointerId)) {
      const prev = activeTouches.get(event.pointerId)!;
      const dx = event.clientX - prev.x;
      prev.x = event.clientX;
      prev.y = event.clientY;
      if (activeTouches.size >= 2) {
        if (cachedRect.width <= 0) {
          refreshRect();
        }
        if (cachedRect.width > 0) {
          const avgDx = dx / activeTouches.size;
          options?.onPanDelta?.((avgDx / cachedRect.width) * 2);
        }
        holding = false;
        queuedTrigger = false;
        return;
      }
    }
    updateNdc(event);
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if (event.pointerType === 'touch') {
      event.preventDefault();
      activeTouches.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
      if (activeTouches.size >= 2) {
        holding = false;
        queuedTrigger = false;
        activePointerId = null;
        return;
      }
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
    if (event.pointerType === 'touch') {
      activeTouches.delete(event.pointerId);
    }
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
  window.addEventListener('resize', refreshRect, { passive: true });
  window.addEventListener('scroll', refreshRect, { passive: true });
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
    window.removeEventListener('resize', refreshRect);
    window.removeEventListener('scroll', refreshRect);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }

  return { consumeFrameInput, dispose };
}
