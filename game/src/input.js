// Keyboard and mouse input handler supporting WASD, mouse drag/pointer-lock look, wheel zoom, and hotkeys.

export function createInput(canvas) {
  const down = new Set();
  const pressed = new Set();
  let lookDx = 0;
  let lookDy = 0;
  let wheelDelta = 0;
  let mouseDragging = false;
  let lastX = 0;
  let lastY = 0;

  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) {
      e.preventDefault();
    }
    if (!down.has(e.code)) pressed.add(e.code);
    down.add(e.code);
  });

  window.addEventListener('keyup', (e) => {
    down.delete(e.code);
  });

  window.addEventListener('blur', () => {
    down.clear();
    mouseDragging = false;
  });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0 || e.button === 2) {
      mouseDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    }
  });

  window.addEventListener('mouseup', () => {
    mouseDragging = false;
  });

  window.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === canvas) {
      lookDx += e.movementX;
      lookDy += e.movementY;
    } else if (mouseDragging) {
      lookDx += e.clientX - lastX;
      lookDy += e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
    }
  });

  canvas.addEventListener('wheel', (e) => {
    wheelDelta += e.deltaY;
  }, { passive: true });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    get mouseDragging() {
      return mouseDragging;
    },
    isDown(code) {
      return down.has(code);
    },
    consumePress(code) {
      if (pressed.has(code)) {
        pressed.delete(code);
        return true;
      }
      return false;
    },
    consumeLookDelta() {
      const out = { dx: lookDx, dy: lookDy };
      lookDx = 0;
      lookDy = 0;
      return out;
    },
    consumeWheelDelta() {
      const out = wheelDelta;
      wheelDelta = 0;
      return out;
    },
    clearAll() {
      down.clear();
      pressed.clear();
      lookDx = 0;
      lookDy = 0;
      wheelDelta = 0;
    },
  };
}
