const DEADZONE = 0.08;

function applyDeadzone(value, deadzone) {
  const abs = Math.abs(value);
  if (abs <= deadzone) return 0;
  const scaled = (abs - deadzone) / (1 - deadzone);
  return Math.sign(value) * Math.min(1, scaled);
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function createInputController(canvas, callbacks = {}) {
  const pressed = new Set();
  let mouseEnabled = false;
  let mouseSensitivity = 1.0;
  let mouseInside = false;
  let mouseX = 0;
  let mouseY = 0;

  const preventCodes = new Set([
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Space',
  ]);

  function onKeyDown(e) {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (preventCodes.has(e.code)) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (e.code === 'KeyG') callbacks.onGearToggle?.();
      else if (e.code === 'KeyC') callbacks.onCameraToggle?.();
      else if (e.code === 'KeyR') callbacks.onReset?.();
      else if (e.code === 'Escape') callbacks.onPauseToggle?.();
      else if (e.code === 'KeyM') callbacks.onMuteToggle?.();
    }

    pressed.add(e.code);
  }

  function onKeyUp(e) {
    pressed.delete(e.code);
  }

  function onBlur() {
    pressed.clear();
    mouseInside = false;
    mouseX = 0;
    mouseY = 0;
  }

  function onPointerMove(e) {
    if (!mouseEnabled || !canvas || e.target !== canvas) {
      mouseInside = false;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    mouseInside = true;
    mouseX = clamp(applyDeadzone(nx, DEADZONE) * mouseSensitivity, -1, 1);
    mouseY = clamp(applyDeadzone(ny, DEADZONE) * mouseSensitivity, -1, 1);
  }

  function onPointerLeave() {
    mouseInside = false;
    mouseX = 0;
    mouseY = 0;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('pointermove', onPointerMove);
  canvas?.addEventListener('pointerleave', onPointerLeave);

  function getControls() {
    let kbPitch = 0;
    if (pressed.has('KeyW') || pressed.has('ArrowUp')) kbPitch -= 1;
    if (pressed.has('KeyS') || pressed.has('ArrowDown')) kbPitch += 1;

    let kbRoll = 0;
    if (pressed.has('KeyA') || pressed.has('ArrowLeft')) kbRoll -= 1;
    if (pressed.has('KeyD') || pressed.has('ArrowRight')) kbRoll += 1;

    let yaw = 0;
    if (pressed.has('KeyQ')) yaw += 1;
    if (pressed.has('KeyE')) yaw -= 1;

    let throttleDelta = 0;
    if (pressed.has('ShiftLeft') || pressed.has('ShiftRight')) throttleDelta += 1;
    if (pressed.has('ControlLeft') || pressed.has('ControlRight')) throttleDelta -= 1;

    const pitch = clamp(kbPitch + (mouseEnabled && mouseInside ? mouseY : 0), -1, 1);
    const roll = clamp(kbRoll + (mouseEnabled && mouseInside ? mouseX : 0), -1, 1);
    const airbrake = pressed.has('Space');

    return { pitch, roll, yaw, throttleDelta, airbrake };
  }

  function setMouseConfig({ enabled, sensitivity } = {}) {
    if (typeof enabled === 'boolean') {
      mouseEnabled = enabled;
      if (!mouseEnabled) {
        mouseInside = false;
        mouseX = 0;
        mouseY = 0;
      }
    }
    if (typeof sensitivity === 'number' && Number.isFinite(sensitivity)) {
      mouseSensitivity = clamp(sensitivity, 0.2, 2.5);
    }
  }

  function reset() {
    pressed.clear();
    mouseX = 0;
    mouseY = 0;
  }

  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('pointermove', onPointerMove);
    canvas?.removeEventListener('pointerleave', onPointerLeave);
    pressed.clear();
  }

  return {
    getControls,
    setMouseConfig,
    reset,
    dispose,
  };
}
