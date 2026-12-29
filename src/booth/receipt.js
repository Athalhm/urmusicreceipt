/**
 * RECEIPT BARCODE FILTER
 * Port of the "receipt-image-processing" sketch (vjthlk, inspired by @samdape)
 * into a realtime camera filter.
 *
 * Same core idea as the reference code (the drawing itself is in sketches/receipt/blocks.js):
 *   - The image is split into a cols × rows grid. rows = cols * height / width / 2
 *     (each cell is twice as tall as it is wide).
 *   - Each cell's brightness picks a Unicode block character █ ▉ ▊ ▋ ▌ ▍ ▎ ▏ (space).
 *   - The characters overlap, so they form vertical lines like a barcode/receipt.
 *
 * Difference: the image source is the webcam, every frame (while the page is open),
 * or a photo the user uploads. Both are cropped to 4:3, the shape of the photo area.
 *
 * Photo booth: "Take Photo" freezes the current frame and prints a receipt that
 * slides down from a printer slot in steps. The frozen frame becomes the barcode
 * on the receipt. "Retake Photo" tears the receipt off (it falls away) and returns
 * to the live view. The photo stays in memory and is never uploaded.
 *
 * Files:
 *   sketches/receipt/blocks.js   block-character barcode drawing
 *   sketches/receipt/paper.js    the printed receipt (paper texture, text, export)
 *   sketches/receipt/printer.js  print / drop animation
 *   sketches/receipt/receipt.js  this file: live filter, print/drop animation, controls
 *   src/booth/camera.js, photo-input.js  camera + "Upload Photo" helpers
 */
(function () {
  const ID = "receipt";
  const { drawBlocks, paper, printer } = window.RECEIPT;

  const BG = "#B9BFC8";
  const PHOTO_ASPECT = 4 / 3; // same as the photo area on the receipt

  // The selection page draws its receipt with this same p5 instance
  let sketchReady;
  const ready = new Promise((resolve) => (sketchReady = resolve));
  window.RECEIPT.preview = async (data) => {
    const [p] = await Promise.all([ready, paper.logoReady()]);
    return paper.build(p, { time: new Date() }, data);
  };


  const sketch = (p) => {
    let userPhoto = null; // photo loaded with "Upload Photo"
    let data = null; // ReceiptData to print (src/receipt/types.ts)
    let mode = "overview";

    const settings = {
      brightness: 1.1,
      resolution: 120,
      spacing: 2.1,
      useCamera: true,
      mirror: true,
      timer: 0, // seconds to count down before the photo
    };

    let message = "";

    // Shared camera helper (js/camera.js); created right away because the
    // dashboard may call setMode() before setup() has run
    const cam = Camera.create({
      isWanted: () => mode === "focused" && settings.useCamera,
      onStatus: () => {
        message = "Starting camera…";
        p.redraw();
      },
      onReady: (wanted) => {
        message = "";
        if (!wanted) return;
        if (phase === "live") p.loop();
        else p.redraw();
      },
      onFail: (reason) =>
        cameraFailed(
          reason === "unsupported"
            ? "This browser does not support the camera. Upload a photo instead."
            : "Camera not available. Upload a photo instead.",
        ),
    });

    // Small canvas for sampling: the source is shrunk to cols × rows,
    // so 1 pixel = 1 cell. Much faster than reading pixels one by one.
    const sampler = document.createElement("canvas");
    const sctx = sampler.getContext("2d", { willReadFrequently: true });

    // Photo booth state: "live" | "printing" | "shown" | "reading" | "dropping"
    let phase = "live";
    let phaseStart = 0;
    let lastFrame = null; // last sampled frame of the live view; null = no picture yet
    let frozen = null; // screenshot of the live view at capture time (background)
    let receipt = null; // p5.Graphics with the printed receipt
    let afterDrop = null; // what to do once the receipt has fallen away

    let sourceChoice;
    let mirrorChoice;
    let infoEl;
    let uploadBtn;
    let captureBtn;
    let actions; // buttons after printing: Print, Download Image, Retake Photo, Edit Receipt, Done
    let flip; // round front/back camera button (mobile)
    let infoDirty = true; // refresh the info line on the next live frame

    p.setup = () => {
      const canvas = p.createCanvas(p.windowWidth, p.windowHeight);
      attachReading(canvas.elt);
      p.textFont("monospace");
      p.textAlign(p.LEFT, p.TOP);
      p.noStroke();

      createControls();
      p.noLoop(); // a still photo only needs to be drawn once
      sketchReady(p);
    };

    p.windowResized = () => {
      p.resizeCanvas(p.windowWidth, p.windowHeight);
      p.redraw();
    };

    function cameraFailed(text) {
      cancelCountdown();
      if (mode !== "focused") return; // the page was left while the browser was asking
      message = text;
      settings.useCamera = false;
      if (sourceChoice) sourceChoice.setActive(1);
      updateCaptureButton();
      p.noLoop();
      p.redraw();
    }

    // The receipt to print; the button stays off until it is here
    window.RECEIPT.setData = async (next) => {
      data = null;
      updateCaptureButton();
      if (!next) return;
      await Promise.all([ready, paper.logoReady()]);
      data = next;
      updateCaptureButton();
    };

    // ---------- Drawing ----------
    p.draw = () => {
      if (phase === "live") drawLive();
      else drawReceiptScene();
      drawMessage();
    };

    /** Centre crop to 4:3, so the photo always fills the photo area on the receipt. */
    function cropToPhoto(w, h) {
      let sw = w;
      let sh = h;
      if (w / h > PHOTO_ASPECT) sw = h * PHOTO_ASPECT;
      else sh = w / PHOTO_ASPECT;
      return { sx: (w - sw) / 2, sy: (h - sh) / 2, sw, sh };
    }

    function drawLive() {
      p.background(BG);

      // Pick the source: webcam (once ready) or the uploaded photo
      const useVideo = settings.useCamera && cam.ready();
      const video = cam.video;
      const hadFrame = Boolean(lastFrame);
      if (mode !== "focused" || (!useVideo && (settings.useCamera || !userPhoto))) {
        lastFrame = null;
        if (hadFrame) updateCaptureButton();
        return;
      }
      const source = useVideo ? video : userPhoto.canvas;
      const { sx, sy, sw, sh } = useVideo
        ? cropToPhoto(video.videoWidth, video.videoHeight)
        : cropToPhoto(userPhoto.width, userPhoto.height);

      // FIT: the whole 4:3 picture is visible. Leave ±400px on the left and right
      // so it doesn't cover the title & control card.
      // Portrait phone: full width, with room for the title on top and the buttons below.
      // Landscape phone: room for the title (left) and the button column (right).
      const { isMobile, isStacked } = window.DASHBOARD;
      const stacked = isStacked();
      const landscape = isMobile() && !stacked;
      let boxW = Math.max(p.width * 0.5, p.width - 800);
      let boxH = p.height * 0.92;
      if (stacked) {
        boxW = p.width * 0.94;
        boxH = Math.max(p.height * 0.4, p.height - 240);
      } else if (landscape) {
        boxW = Math.max(p.width * 0.4, p.width - 2 * 200);
      }
      const scale = Math.min(boxW / sw, boxH / sh);
      const areaW = sw * scale;
      const areaH = sh * scale;
      const x0 = (p.width - areaW) / 2;
      const y0 = (p.height - areaH) / 2;

      // Grid (same formula as the reference)
      const cols = settings.resolution;
      const rows = Math.max(1, Math.floor((cols * 3) / 4 / 2));
      const w = areaW / cols;
      const h = areaH / rows;

      // Shrink the source to cols × rows (mirrored for the camera so it feels like a mirror)
      if (sampler.width !== cols || sampler.height !== rows) {
        sampler.width = cols;
        sampler.height = rows;
      }
      sctx.save();
      if (useVideo && settings.mirror) sctx.setTransform(-1, 0, 0, 1, cols, 0);
      sctx.drawImage(source, sx, sy, sw, sh, 0, 0, cols, rows);
      sctx.restore();
      const px = sctx.getImageData(0, 0, cols, rows).data;

      // Draw the block characters
      const ctx = p.drawingContext;
      ctx.fillStyle = "#000";
      drawBlocks(ctx, px, cols, rows, x0, y0, w, h, settings.brightness, settings.spacing);

      // Remember this frame so "Take Photo" can turn it into the barcode
      lastFrame = { px, cols, rows };
      if (!hadFrame) updateCaptureButton();

      // Info is refreshed every 15 frames while the camera runs, or on every redraw for the photo
      if (infoEl && (infoDirty || !useVideo || p.frameCount % 15 === 0)) {
        infoDirty = false;
        infoEl.innerHTML =
          `${useVideo ? "Camera" : "Photo"} · ${cols}×${rows} cells · ` +
          `${useVideo ? Math.round(p.frameRate()) + " fps" : "static"}<br>` +
          "<b>S</b> take photo · <b>M</b> mirror";
      }
    }

    function drawMessage() {
      if (!message || mode !== "focused") return;
      p.push();
      p.textFont("system-ui");
      p.textSize(15);
      p.textAlign(p.CENTER, p.CENTER);
      const tw = p.textWidth(message) + 32;
      p.fill(0, 170);
      p.rect(p.width / 2 - tw / 2, 24, tw, 36, 18);
      p.fill(255);
      p.text(message, p.width / 2, 42);
      p.pop();
    }

    // ---------- Countdown ----------
    const TIMERS = [0, 3, 5, 10]; // seconds
    const CANCEL_AFTER_MS = 500; // so a double click does not start and cancel at once
    const countdownEl = document.getElementById("countdown-receipt");
    let countdown = null; // { start, timeout } while counting

    /** Main button or S: takes the photo, starts the countdown, or cancels it. */
    function takePhoto() {
      if (countdown) {
        if (performance.now() - countdown.start > CANCEL_AFTER_MS) cancelCountdown();
      } else if (settings.timer && settings.useCamera && phase === "live" && lastFrame && data) {
        startCountdown();
      } else {
        capture();
      }
    }

    function startCountdown() {
      const run = (countdown = { start: performance.now(), timeout: 0 });
      const seconds = settings.timer;
      const tick = () => {
        // The camera was unplugged or its permission was taken back
        const track = cam.video.srcObject && cam.video.srcObject.getVideoTracks()[0];
        if (!lastFrame || !track || track.readyState !== "live") return cancelCountdown();

        const left = seconds * 1000 - (performance.now() - run.start);
        if (left <= 0) {
          cancelCountdown();
          capture();
          return;
        }
        countdownEl.textContent = Math.ceil(left / 1000);
        run.timeout = setTimeout(tick, left % 1000 || 1000); // until the number changes
      };
      countdownEl.hidden = false;
      tick();
      updateCaptureButton();
    }

    function cancelCountdown() {
      if (!countdown) return;
      clearTimeout(countdown.timeout);
      countdown = null;
      countdownEl.hidden = true;
      countdownEl.textContent = "";
      updateCaptureButton();
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) cancelCountdown(); // nobody is posing
    });
    // Before the Escape handler of the dashboard, which leaves the page
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key !== "Escape" || !countdown) return;
        e.preventDefault();
        cancelCountdown();
      },
      true,
    );

    // ---------- Photo booth ----------
    function capture() {
      if (phase !== "live" || mode !== "focused" || !lastFrame || !data) return;

      const shot = {
        px: lastFrame.px.slice(),
        cols: lastFrame.cols,
        rows: lastFrame.rows,
        brightness: settings.brightness,
        spacing: settings.spacing,
        time: new Date(),
      };

      frozen = p.get();
      if (receipt) receipt.remove();
      receipt = paper.build(p, shot, data);

      setPhase("printing");
      p.loop();
    }

    function takeAnother(then = null) {
      if (!isPrinted()) return;
      afterDrop = then;
      message = "";
      setPhase("dropping");
      p.loop();
    }

    const isPrinted = () => phase === "shown" || phase === "reading";

    /** The buttons after printing. */
    function runAction(name) {
      if (!isPrinted()) return;
      const leave = () => window.DASHBOARD.onBack();
      if (name === "print") paper.print(receipt);
      if (name === "save") paper.save(p, receipt);
      if (name === "retake") takeAnother();
      if (name === "edit") takeAnother(leave);
      if (name === "done") {
        window.RECEIPT.onDone(); // logs out right away, so leaving ends on the login page
        takeAnother(leave);
      }
    }

    function setPhase(next) {
      phase = next;
      phaseStart = p.millis();
      updateCaptureButton();
      if (!infoEl) return;
      if (next === "printing") infoEl.innerHTML = "Printing receipt…";
      if (next === "shown") infoEl.innerHTML = "<b>S</b> download image";
    }

    // Back to the live view (used after the drop and when leaving the panel)
    function resetToLive() {
      phase = "live";
      if (receipt) receipt.remove();
      receipt = null;
      frozen = null;
      afterDrop = null;
      paper.cancelPrint();
      message = "";
      infoDirty = true;
      updateCaptureButton();
    }

    function updateCaptureButton() {
      if (flip) flip.setVisible(settings.useCamera && phase === "live");
      // mobile: the title fades out while a receipt hangs from the printer
      const panel = document.querySelector('.panel[data-id="receipt"]');
      const done = isPrinted() || phase === "dropping";
      panel.classList.toggle("receipt-out", phase !== "live");
      panel.classList.toggle("receipt-done", done);
      // "Back" is for before the photo; after printing there is "Edit Receipt"
      document.querySelector(".back-left").hidden = mode !== "focused" || phase !== "live";
      if (!captureBtn) return;
      captureBtn.hidden = done;
      actions.hidden = !done;
      for (const b of actions.querySelectorAll("button")) b.disabled = phase === "dropping";
      const label = captureBtn.querySelector("span");
      if (phase !== "live") {
        label.textContent = "Retake Photo";
        captureBtn.disabled = true;
      } else if (countdown) {
        label.textContent = "Cancel";
        captureBtn.disabled = false;
      } else if (needsUpload()) {
        label.textContent = "Upload Photo";
        captureBtn.disabled = false;
      } else {
        label.textContent = !settings.useCamera ? "Print Receipt" : settings.timer ? `Take Photo (${settings.timer}s)` : "Take Photo";
        captureBtn.disabled = !lastFrame || !data;
      }
    }

    /** Photo source without a photo: the big button opens the file picker. */
    function needsUpload() {
      return !settings.useCamera && !userPhoto;
    }

    // ---------- Reading a long receipt ----------
    /** Scrolls the receipt; the first time the paper also moves toward the viewer. */
    function scrollReceipt(dy) {
      if (phase === "shown") {
        if (!printer.isLong(p, receipt)) return;
        printer.startReading(p, receipt);
        message = "";
        setPhase("reading");
      }
      if (phase !== "reading") return;
      printer.scrollBy(dy);
      p.loop();
    }

    function attachReading(el) {
      el.style.touchAction = "none";
      el.addEventListener(
        "wheel",
        (e) => {
          // the paper hangs with its end in view, so only scrolling up starts reading
          if (phase !== "reading" && !(phase === "shown" && e.deltaY < 0)) return;
          e.preventDefault();
          const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? p.height : 1; // lines, pages, px
          scrollReceipt(-e.deltaY * unit);
        },
        { passive: false },
      );

      let drag = null; // { id, y, t, v }
      el.addEventListener("pointerdown", (e) => {
        if ((phase !== "shown" && phase !== "reading") || drag) return;
        drag = { id: e.pointerId, y: e.clientY, t: e.timeStamp, v: 0, moved: false };
        el.setPointerCapture(e.pointerId);
        printer.fling(0); // touching the paper stops it
      });
      el.addEventListener("pointermove", (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const dy = e.clientY - drag.y;
        if (!drag.moved && Math.abs(dy) < 6) return; // a tap, not a drag
        drag.moved = true;
        const dt = Math.max(1, e.timeStamp - drag.t);
        drag.v = 0.7 * (dy / dt) + 0.3 * drag.v;
        drag.y = e.clientY;
        drag.t = e.timeStamp;
        scrollReceipt(dy);
      });
      const release = (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        // keep gliding only if the finger was still moving
        if (phase === "reading" && drag.moved && e.timeStamp - drag.t < 60) {
          printer.fling(drag.v);
          p.loop();
        }
        drag = null;
      };
      el.addEventListener("pointerup", release);
      el.addEventListener("pointercancel", release);

      window.addEventListener("keydown", (e) => {
        if (mode !== "focused" || (phase !== "shown" && phase !== "reading")) return;
        if (e.target instanceof HTMLInputElement) return; // arrow keys move the sliders
        const page = p.height * 0.8;
        const dy = { ArrowUp: 80, ArrowDown: -80, PageUp: page, PageDown: -page, Home: 1e6, End: -1e6 }[e.key];
        if (!dy || (phase === "shown" && dy < 0)) return;
        e.preventDefault();
        scrollReceipt(dy);
      });
    }

    // Printer animation (src/booth/printer.js)
    function drawReceiptScene() {
      const t = p.millis() - phaseStart;
      const finished = printer.drawScene(p, { frozen, receipt, phase, t });
      if (!finished) return;

      if (phase === "printing") {
        setPhase("shown");
        if (printer.isLong(p, receipt)) message = "Scroll up to see the full receipt";
        p.noLoop();
        p.redraw(); // draw the resting position once
      } else if (phase === "reading") {
        p.noLoop(); // stands still until the next scroll
      } else if (phase === "dropping") {
        const next = afterDrop;
        resetToLive();
        if (cam.ready()) p.loop();
        else p.noLoop();
        p.redraw();
        if (next) next();
      }
    }

    // ---------- HTML control panel ----------
    function createControls() {
      const box = document.getElementById("controls-receipt");
      UI.slider(box, "Brightness", 0, 2, settings.brightness, 0.1, (v) => {
        settings.brightness = v;
        p.redraw();
      });
      UI.slider(box, "Resolution", 40, 250, settings.resolution, 10, (v) => {
        settings.resolution = v;
        p.redraw();
      });
      UI.slider(box, "Spacing", 0.8, 3, settings.spacing, 0.1, (v) => {
        settings.spacing = v;
        p.redraw();
      });

      sourceChoice = UI.choice(box, ["Camera", "Photo"], 0, (i) => {
        cancelCountdown();
        settings.useCamera = i === 0;
        if (phase === "live") message = "";
        if (settings.useCamera) {
          cam.start();
        } else {
          cam.stop();
          if (needsUpload() && phase === "live") message = "Upload a photo to continue.";
          p.noLoop();
          p.redraw();
        }
        updateCaptureButton();
      });
      mirrorChoice = UI.choice(box, ["Mirror", "Normal"], 0, (i) => {
        settings.mirror = i === 0;
        p.redraw();
      });
      UI.choice(box, TIMERS.map((s) => (s ? s + "s" : "Off")), 0, (i) => {
        cancelCountdown();
        settings.timer = TIMERS[i];
        updateCaptureButton();
      });
      const timerRow = box.lastElementChild;
      const timerName = document.createElement("span");
      timerName.className = "ctl-name";
      timerName.textContent = "Timer";
      timerRow.prepend(timerName);
      timerRow.setAttribute("role", "group");
      timerRow.setAttribute("aria-label", "Timer");

      // Front camera = mirrored (selfie), back camera = normal; still adjustable above
      Camera.onFacingChange((f) => {
        cancelCountdown();
        settings.mirror = f === "user";
        mirrorChoice.setActive(settings.mirror ? 0 : 1);
        p.redraw();
      });

      uploadBtn = UI.photoButton(
        box,
        p,
        (img) => {
          userPhoto = img;
          // A new photo means photo mode
          settings.useCamera = false;
          sourceChoice.setActive(1);
          cam.stop();
          message = "";
          if (phase !== "live") resetToLive();
          updateCaptureButton();
          p.noLoop();
          p.redraw();
        },
        // Don't cut off a print or a drop that is still animating
        () => phase !== "printing" && phase !== "dropping",
        () => {
          if (phase !== "live") return;
          message = "This file could not be opened. Try another photo.";
          p.redraw();
        },
      );

      uploadBtn.addEventListener("click", cancelCountdown);

      infoEl = UI.info(box, "<b>S</b> take photo · <b>M</b> mirror");

      // Big bottom-center button: "Take Photo" / "Upload Photo" / "Print Receipt"
      flip = UI.cameraFlipButton(ID);
      captureBtn = document.getElementById("capture-receipt");
      captureBtn.addEventListener("click", () => {
        if (needsUpload()) uploadBtn.click();
        else takePhoto();
      });
      actions = document.getElementById("actions-receipt");
      actions.addEventListener("click", (e) => runAction(e.target.dataset.action));
      updateCaptureButton();
    }

    p.keyPressed = () => {
      if (window.DASHBOARD.focused !== ID) return;
      if (p.key === "s" || p.key === "S") {
        if (phase === "live") takePhoto();
        else runAction("save");
      }
      if (p.key === "m" || p.key === "M") {
        settings.mirror = !settings.mirror;
        mirrorChoice.setActive(settings.mirror ? 0 : 1);
        p.redraw();
      }
    };

    // ---------- Called by the dashboard ----------
    window.SKETCHES[ID] = {
      setMode(m) {
        mode = m;
        if (m === "focused") {
          if (settings.useCamera) {
            message = "Starting camera…";
            cam.start();
          }
          updateCaptureButton();
          p.redraw();
        } else {
          cancelCountdown();
          // The camera is only on while the page is open, and the photo is forgotten
          cam.stop();
          userPhoto = null;
          lastFrame = null;
          sampler.width = 0; // clears the last camera picture
          settings.useCamera = true;
          if (sourceChoice) sourceChoice.setActive(0);
          resetToLive();
          p.noLoop();
          if (m === "overview") p.redraw();
        }
      },
    };
  };

  new p5(sketch, document.getElementById("stage-receipt"));
})();
