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
  onPanDelta?: (deltaNdcX: number, deltaNdcY: number) => void;
}

const TOUCH_DRAG_THRESHOLD_PX = 10;
const TOUCH_HOLD_MS = 200;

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
  let touchDownId: number | null = null;
  let touchStartX = 0;
  let touchStartY = 0;
  let touchLastX = 0;
  let touchLastY = 0;
  let touchDragging = false;
  let touchHoldFired = false;
  let touchHoldTimer: number | null = null;
  let cachedRect = canvas.getBoundingClientRect();

  const refreshRect = (): void => {
    cachedRect = canvas.getBoundingClientRect();
  };

  function clearTouchTimer(): void {
    if (touchHoldTimer !== null) {
      window.clearTimeout(touchHoldTimer);
      touchHoldTimer = null;
    }
  }

  function resetTouchState(): void {
    clearTouchTimer();
    touchDownId = null;
    touchDragging = false;
    touchHoldFired = false;
  }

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
    resetTouchState();
  };

  const onVisibilityChange = (): void => {
    if (document.hidden) {
      clearHold();
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' && event.pointerId === touchDownId) {
      if (!touchHoldFired && !touchDragging) {
        const dist = Math.hypot(
          event.clientX - touchStartX,
          event.clientY - touchStartY
        );
        if (dist > TOUCH_DRAG_THRESHOLD_PX) {
          clearTouchTimer();
          touchDragging = true;
          holding = false;
          queuedTrigger = false;
        }
      }
      if (touchDragging) {
        const dx = event.clientX - touchLastX;
        const dy = event.clientY - touchLastY;
        touchLastX = event.clientX;
        touchLastY = event.clientY;
        if (cachedRect.width <= 0 || cachedRect.height <= 0) {
          refreshRect();
        }
        if (cachedRect.width > 0 && cachedRect.height > 0) {
          options?.onPanDelta?.(
            (dx / cachedRect.width) * 2,
            -(dy / cachedRect.height) * 2
          );
        }
        return;
      }
      if (touchHoldFired) {
        updateNdc(event);
      }
      return;
    }
    updateNdc(event);
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if (event.pointerType === 'touch') {
      event.preventDefault();
      resetTouchState();
      updateNdc(event);
      touchDownId = event.pointerId;
      touchStartX = event.clientX;
      touchStartY = event.clientY;
      touchLastX = event.clientX;
      touchLastY = event.clientY;
      activePointerId = event.pointerId;
      holding = false;
      touchHoldTimer = window.setTimeout(() => {
        touchHoldTimer = null;
        if (touchDownId === event.pointerId && !touchDragging) {
          touchHoldFired = true;
          holding = true;
          queuedTrigger = true;
        }
      }, TOUCH_HOLD_MS);
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable (e.g. synthetic events).
      }
      return;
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
      if (event.pointerId === touchDownId) {
        const isTap =
          event.type === 'pointerup' && !touchDragging && !touchHoldFired;
        if (isTap) {
          updateNdc(event);
          queuedTrigger = true;
        }
        resetTouchState();
        holding = false;
        activePointerId = null;
      }
      return;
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
