/**
 * The printer animation for the Receipt Barcode sketch: the receipt feeds out of a
 * printer slot in steps, stops with the barcode in the screen center, and after
 * "Retake Photo" it falls away. Used through window.RECEIPT.printer.
 *
 * A receipt that would become too small to read keeps a readable size instead: it stops
 * with the photo in view and its top above the screen. Scrolling up then brings the paper
 * toward the viewer ("reading" phase), where it can be scrolled from end to end.
 *
 *   drawScene(p, { frozen, receipt, phase, t }) -> true when the current phase has finished
 *   isLong(p, receipt)  -> does it need the reading phase to be seen completely?
 *   startReading(p, receipt), scrollBy(dy), fling(v)  -> move the paper while reading
 */
window.RECEIPT = window.RECEIPT || {};

(function () {
  // Print animation: the paper moves in steps like a thermal printer
  const PRINT_STEPS = 5;
  const STEP_MS = 320; // one step = a quick move + a short pause
  const MOVE_FRACTION = 0.4; // part of each step spent moving
  const DROP_MS = 450; // "Retake Photo": how long the old receipt takes to fall away

  // Mobile: fewer, bigger jumps, and the paper stays hanging from the printer slot
  // (on a narrow screen a centred barcode would leave the receipt floating)
  const MOBILE_PRINT_STEPS = 4;
  const MOBILE_TOP = 6; // receipt top, just under the slot
  // space for the buttons: below in portrait, in a side column in landscape
  const bottomRoom = () => (window.DASHBOARD.isStacked() ? 180 : 16);

  // Long receipts
  const MIN_SCALE = 0.74; // below this the text is hard to read and the Spotify logo too small (70 px)
  const READ_SCALE = 1.3; // same as the largest scale of the print animation
  const READ_MS = STEP_MS; // paper moving toward the viewer
  const GLIDE_MS = 325; // how quickly a swipe slows down

  let pose = null; // { s, y } of the paper in the last frame; it falls from here
  let reading = null; // { from, y, v, last }: start pose, scroll position, swipe speed (px/ms)

  /** On-screen scale so the whole receipt fits with the barcode in the center. */
  function fitScale(p, receipt) {
    const above = receipt.barcodeCenterY;
    const below = receipt.height - receipt.barcodeCenterY;
    // Mobile: the whole receipt fits between the slot and the buttons, and the screen width
    if (window.DASHBOARD.isMobile()) {
      return Math.min(
        1.3,
        (p.width - 32) / receipt.width,
        (p.height - MOBILE_TOP - bottomRoom()) / receipt.height,
      );
    }
    // keep room at the bottom for the "Take photo" button
    return Math.min(1.3, (p.height / 2 - 30) / above, (p.height / 2 - 100) / below);
  }

  const isLong = (p, receipt) => fitScale(p, receipt) < MIN_SCALE;

  /** Scale and top edge of the paper when printing has finished. */
  function restPose(p, receipt) {
    const mobile = window.DASHBOARD.isMobile();
    if (!isLong(p, receipt)) {
      const s = fitScale(p, receipt);
      // desktop: barcode exactly in the center; mobile: top of the paper still in the slot
      return { s, y: mobile ? MOBILE_TOP : p.height / 2 - receipt.barcodeCenterY * s };
    }
    const below = receipt.height - receipt.barcodeCenterY;
    if (mobile) {
      // the end of the paper stops above the buttons, with the whole photo in view
      const room = (p.height - bottomRoom() - 30) / (below + receipt.photoHeight / 2);
      const s = Math.max(MIN_SCALE, Math.min(1, (p.width - 32) / receipt.width, room));
      return { s, y: p.height - bottomRoom() - receipt.height * s };
    }
    const s = Math.max(MIN_SCALE, Math.min(1, (p.height / 2 - 100) / below));
    return { s, y: p.height / 2 - receipt.barcodeCenterY * s };
  }

  // ---------- Reading: the paper is closer and scrolls ----------
  const readScale = (p, receipt) => Math.min(READ_SCALE, (p.width - 12) / receipt.width);

  /** Keeps the paper between "top edge visible" and "bottom edge above the buttons". */
  function clampReading(p, receipt) {
    const top = window.DASHBOARD.isMobile() ? 16 : 40;
    const room = window.DASHBOARD.isMobile() ? bottomRoom() : 110;
    const bottom = p.height - room - receipt.height * readScale(p, receipt);
    const y = Math.min(top, Math.max(Math.min(bottom, top), reading.y));
    if (y !== reading.y) reading.v = 0;
    reading.y = y;
  }

  function startReading(p, receipt) {
    const from = pose || restPose(p, receipt);
    // grow around the middle of the screen
    const k = readScale(p, receipt) / from.s;
    reading = { from, y: p.height / 2 - (p.height / 2 - from.y) * k, v: 0, last: p.millis() };
  }

  /** Moves the paper by dy pixels (positive = down, shows what is higher up). */
  function scrollBy(dy) {
    if (!reading) return;
    reading.y += dy;
    reading.v = 0;
  }

  /** Lets the paper glide on after a swipe; v in px/ms. */
  function fling(v) {
    if (reading) reading.v = v;
  }

  /**
   * Draws the frozen live view, the receipt and the printer slot.
   * phase is "printing", "shown", "reading" or "dropping"; t = ms since that phase started.
   */
  function drawScene(p, { frozen, receipt, phase, t }) {
    // Frozen live view, dimmed
    p.image(frozen, 0, 0, p.width, p.height);
    p.fill(0, 90);
    p.rect(0, 0, p.width, p.height);

    const rest = restPose(p, receipt);
    let s = rest.s;
    const mobile = window.DASHBOARD.isMobile();
    const steps = mobile ? MOBILE_PRINT_STEPS : PRINT_STEPS;
    const endY = rest.y;
    const startY = -receipt.height * s - 10; // fully hidden above the screen

    let y = endY;
    let angle = 0;
    let alpha = 255;
    let finished = false;

    if (phase === "printing") {
      if (t >= steps * STEP_MS) {
        finished = true;
      } else {
        // Step-wise feed: move quickly (ease-out), then pause until the next step
        const step = Math.floor(t / STEP_MS);
        const local = (t % STEP_MS) / STEP_MS;
        const move = Math.min(1, local / MOVE_FRACTION);
        const eased = 1 - Math.pow(1 - move, 3);
        y = p.lerp(startY, endY, (step + eased) / steps);
        if (move < 1) y += p.random(-0.8, 0.8); // printer vibration while feeding
      }
    } else if (phase === "reading") {
      const now = p.millis();
      const dt = now - reading.last;
      reading.last = now;
      reading.y += reading.v * dt;
      reading.v *= Math.exp(-dt / GLIDE_MS);
      if (Math.abs(reading.v) < 0.02) reading.v = 0;
      clampReading(p, receipt);
      // same ease-out as a printing step
      const eased = 1 - Math.pow(1 - Math.min(1, t / READ_MS), 3);
      s = p.lerp(reading.from.s, readScale(p, receipt), eased);
      y = p.lerp(reading.from.y, reading.y, eased);
      finished = t >= READ_MS && reading.v === 0;
    } else if (phase === "dropping") {
      // Torn off: falls with gravity, tilts a little and fades
      const k = Math.min(1, t / DROP_MS);
      const from = pose || rest;
      s = from.s;
      y = from.y + (p.height - from.y + 20) * k * k;
      angle = 0.12 * k * k;
      alpha = 255 * (1 - 0.5 * k);
      if (k >= 1) finished = true;
    }

    if (phase !== "dropping") pose = { s, y };
    const rw = receipt.width * s;
    const rh = receipt.height * s;
    const x = (p.width - rw) / 2;

    // While reading, the paper is in front of the printer
    if (phase === "reading") drawPrinterSlot(p, receipt.width * rest.s);

    // Receipt with a soft shadow
    const ctx = p.drawingContext;
    p.push();
    p.translate(x + rw / 2, y + rh / 2);
    p.rotate(angle);
    ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    p.tint(255, alpha);
    p.image(receipt, -rw / 2, -rh / 2, rw, rh);
    p.pop();
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    if (phase !== "reading") drawPrinterSlot(p, receipt.width * rest.s);
    return finished;
  }

  // Dark printer mouth at the top of the screen; the paper comes out from under it
  function drawPrinterSlot(p, rw) {
    const slotW = rw + 60;
    const x = (p.width - slotW) / 2;
    p.push();
    p.noStroke();
    p.fill(24, 26, 30);
    p.rect(x, -14, slotW, 34, 10);
    p.fill(60, 64, 72);
    p.rect(x + 22, 14, slotW - 44, 3, 2);
    p.pop();
  }

  window.RECEIPT.printer = { drawScene, isLong, startReading, scrollBy, fling };
})();
