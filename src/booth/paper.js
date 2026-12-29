/**
 * The printed receipt: thermal paper, text, the photo as a barcode, and the PNG export.
 * Everything is drawn in code (no receipt image). Used through window.RECEIPT.paper.
 *
 *   build(p, shot, data) -> p5.Graphics with the receipt (+ .barcodeCenterY, .links)
 *   save(p, receipt)    -> downloads receipt-barcode.png (receipt on light grey)
 *
 *   logoReady()         -> Promise, resolves when the Spotify logo can be drawn
 *
 * shot = { px, cols, rows, source, mirror, brightness, spacing, time }
 *        without px the photo area shows a placeholder
 * data = ReceiptData (src/receipt/types.ts); without it the original receipt is drawn
 */
window.RECEIPT = window.RECEIPT || {};

(function () {
  // Receipt look
  const RECEIPT_W = 380; // logical width in px
  const PAPER_TOP = "#fbfbf9";
  const PAPER_BOTTOM = "#efefeb";
  const INK = "#2f2f2f";
  const SIDE = 28; // left/right text margin

  const PHOTO_W = RECEIPT_W - 60;
  const PHOTO_H = (PHOTO_W * 3) / 4; // photos are always 4:3
  const BASE_H = 705; // height of the original receipt, the texture amounts were tuned for it

  const FONTS = {
    classic: "monospace",
    international:
      '"Noto Sans", "Noto Sans Arabic", "Noto Sans Hebrew", "Noto Sans Thai", ' +
      '"Noto Sans JP", "Noto Sans KR", "Noto Sans SC", sans-serif',
  };

  // Official black Spotify logo. At 100 of 380 px it is 21 mm wide on 80 mm paper
  // (Spotify's minimum is 20 mm in print and 70 px on screen).
  const LOGO_W = 100;
  let logo = null;
  let logoPromise = null;

  function logoReady() {
    if (!logoPromise) {
      logoPromise = new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve((logo = img));
        img.onerror = () => {
          logoPromise = null; // try again next time
          reject(new Error("Spotify logo not loaded"));
        };
        img.src = "/assets/spotify-logo-black.svg";
      });
    }
    return logoPromise;
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  // ---------- Thermal paper texture ----------
  let grainTile = null; // small noise tile, built once and repeated as a pattern

  function getGrainTile() {
    if (grainTile) return grainTile;
    const size = 128;
    grainTile = document.createElement("canvas");
    grainTile.width = size;
    grainTile.height = size;
    const tctx = grainTile.getContext("2d");
    const img = tctx.createImageData(size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      // grey speck, either a bit darker or a bit lighter than the paper
      const v = Math.random() < 0.5 ? 90 : 255;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = Math.random() * (v === 255 ? 18 : 14);
    }
    tctx.putImageData(img, 0, 0);
    return grainTile;
  }

  /** Fine grain, fibers and soft uneven tone, like a cashier's thermal slip. */
  function paintPaperTexture(ctx, W, H) {
    ctx.save();

    // 1. Fine grain: a repeated noise tile, drawn twice at different offsets
    //    so the repeat isn't visible. Scaled to half size = 1 device pixel per speck.
    const pattern = ctx.createPattern(getGrainTile(), "repeat");
    for (const pass of [1, 0.5]) {
      pattern.setTransform(new DOMMatrix().translate(Math.random() * 128, Math.random() * 128).scale(0.5));
      ctx.globalAlpha = pass;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalAlpha = 1;

    // Longer paper gets more of the same texture
    const amount = H / BASE_H;

    // 2. Faint uneven tone: a few large soft blotches
    for (let i = 0; i < Math.round(4 * amount); i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const r = 80 + Math.random() * 140;
      const blot = ctx.createRadialGradient(x, y, 0, x, y, r);
      blot.addColorStop(0, "rgba(200, 195, 180, 0.07)");
      blot.addColorStop(1, "rgba(200, 195, 180, 0)");
      ctx.fillStyle = blot;
      ctx.fillRect(0, 0, W, H);
    }

    // 3. Paper fibers: short thin curved strokes, mostly darker, some lighter
    ctx.lineCap = "round";
    for (let i = 0; i < Math.round(150 * amount); i++) {
      const light = Math.random() < 0.2;
      const x = Math.random() * W;
      const y = Math.random() * H;
      const len = 4 + Math.random() * 12;
      const a = Math.random() * Math.PI * 2;
      const bend = (Math.random() - 0.5) * len * 0.6;
      const ex = x + Math.cos(a) * len;
      const ey = y + Math.sin(a) * len;
      ctx.strokeStyle = light ? "rgba(255, 255, 255, 0.3)" : `rgba(120, 115, 105, ${0.06 + Math.random() * 0.07})`;
      ctx.lineWidth = 0.4 + Math.random() * 0.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo((x + ex) / 2 - Math.sin(a) * bend, (y + ey) / 2 + Math.cos(a) * bend, ex, ey);
      ctx.stroke();
    }

    // 4. Slightly duller left and right edges
    const edge = ctx.createLinearGradient(0, 0, W, 0);
    edge.addColorStop(0, "rgba(0, 0, 0, 0.05)");
    edge.addColorStop(0.12, "rgba(0, 0, 0, 0)");
    edge.addColorStop(0.88, "rgba(0, 0, 0, 0)");
    edge.addColorStop(1, "rgba(0, 0, 0, 0.05)");
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, W, H);

    ctx.restore();
  }

  // ---------- Text ----------
  let measureCtx = null;
  function getMeasureCtx() {
    if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
    return measureCtx;
  }

  // Scripts written without spaces can break between any two characters
  const NO_SPACES = /[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;
  const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

  /** Splits text into lines that fit in maxW (uses the font already set on ctx). */
  function wrapText(ctx, text, maxW) {
    const fits = (s) => ctx.measureText(s.trimEnd()).width <= maxW;
    const lines = [];
    let line = "";
    for (const word of text.split(/(?<=\s)/)) {
      if (fits(line + word)) {
        line += word;
        continue;
      }
      const breakable = NO_SPACES.test(word);
      if (line && !breakable) {
        lines.push(line);
        line = "";
      }
      if (!breakable && fits(word)) {
        line = word;
        continue;
      }
      // Too long for a line of its own, or no spaces to break at: go character by character
      for (const { segment } of graphemes.segment(word)) {
        if (line && !fits(line + segment)) {
          lines.push(line);
          line = "";
        }
        line += segment;
      }
    }
    if (line.trim() || !lines.length) lines.push(line);
    return lines.map((l) => l.trim());
  }

  // ---------- Music receipt ----------
  /** Draws (or with draw = false only measures) everything on the paper. */
  function paintMusic(ctx, draw, shot, data) {
    const W = RECEIPT_W;
    const RIGHT = W - SIDE;
    const LINE = 17;
    const family = FONTS[data.font] || FONTS.classic;
    const links = [];
    let y = 36;

    ctx.save();
    ctx.textBaseline = "top";
    ctx.direction = "ltr"; // keeps the columns in place; right-to-left names still read correctly
    ctx.fillStyle = INK;

    const font = (size, bold) => (ctx.font = `${bold ? 700 : 400} ${size}px ${family}`);
    const put = (txt, x, atY, align) => {
      if (!draw) return;
      ctx.textAlign = align;
      ctx.fillText(txt, x, atY);
    };
    const center = (txt, size, bold, gap) => {
      font(size, bold);
      put(txt, W / 2, y, "center");
      y += gap;
    };
    const separator = () => center("* ".repeat(17).trim(), 13, false, 26);
    /** Label on the left, value on the right; a long value wraps under itself. */
    const pair = (label, value) => {
      font(13, false);
      put(label, SIDE, y, "left");
      const room = RIGHT - SIDE - ctx.measureText(label).width - 12;
      for (const line of wrapText(ctx, value, room)) {
        put(line, RIGHT, y, "right");
        y += LINE;
      }
      y += 4;
    };

    center(data.title, 19, true, 28);
    center(data.period, 12, false, 26);
    separator();

    font(13, false);
    for (const line of wrapText(ctx, data.order, RIGHT - SIDE)) {
      put(line, SIDE, y, "left");
      y += LINE;
    }
    put(data.date, SIDE, y, "left");
    y += LINE + 9;
    separator();

    // Columns: QTY | ITEM | AMT (only when the items have an amount)
    font(13, true);
    const itemX = SIDE + Math.ceil(ctx.measureText("QTY").width) + 14;
    let itemRight = RIGHT;
    put("QTY", SIDE, y, "left");
    put("ITEM", itemX, y, "left");
    if (data.rows.some((r) => r.amount)) {
      put("AMT", RIGHT, y, "right");
      const headW = ctx.measureText("AMT").width;
      font(13, false);
      const widths = data.rows.map((r) => ctx.measureText(r.amount || "").width);
      itemRight = RIGHT - Math.ceil(Math.max(headW, ...widths)) - 14;
    }
    y += 24;

    font(13, false);
    for (const row of data.rows) {
      const top = y;
      put(row.qty, SIDE, y, "left");
      if (row.amount) put(row.amount, RIGHT, y, "right");
      for (const line of wrapText(ctx, row.text, itemRight - itemX)) {
        put(line, itemX, y, "left");
        y += LINE;
      }
      y += 5;
      links.push({ y: top - 3, height: y - top, url: row.url, text: row.text });
    }
    y += 4;
    separator();
    for (const [label, value] of data.totals) pair(label, value);
    y += 5;
    separator();
    for (const [label, value] of data.payment) pair(label, value);
    y += 5;
    separator();
    center(data.thanks, 16, true, 34);

    const photoX = (W - PHOTO_W) / 2;
    const photoY = y;
    if (draw) {
      if (shot.px) paintBarcode(ctx, shot, photoX, photoY, PHOTO_W, PHOTO_H);
      else paintPlaceholder(ctx, photoX, photoY, PHOTO_W, PHOTO_H);
    }
    y += PHOTO_H + 10;
    ctx.fillStyle = INK;
    center(photoNumber(shot.time), 11, false, 32);

    // Attribution, apart from everything else (free space around the logo is required)
    center("Music data provided by", 11, false, 26);
    const logoH = (LOGO_W * 225.25) / 823.46;
    if (draw && logo) ctx.drawImage(logo, (W - LOGO_W) / 2, y, LOGO_W, logoH);
    y += logoH + 34;

    ctx.restore();
    return { height: Math.ceil(y), barcodeCenterY: photoY + PHOTO_H / 2, links };
  }

  /** Shows where the photo will be: faint barcode lines, dashed frame, camera icon, text. */
  function paintPlaceholder(ctx, x, y, w, h) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    // Fixed bar widths, so the pattern doesn't change when another option is chosen
    const bars = [3, 1, 2, 1, 1, 3, 2, 1, 4, 1, 1, 2, 3, 1];
    ctx.fillStyle = "rgba(47, 47, 47, 0.09)"; // faint, so the icon and the text stay readable
    for (let bx = x, i = 0; bx < x + w; i++) {
      const bw = bars[i % bars.length];
      ctx.fillRect(bx, y, bw, h);
      bx += bw + 2 + bars[(i * 5 + 3) % bars.length];
    }

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.setLineDash([9, 6]);
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
    ctx.setLineDash([]);

    const cx = x + w / 2;
    const cy = y + h / 2;

    // Same camera icon as the "Take photo" button
    ctx.save();
    ctx.translate(cx - 22, cy - 42);
    ctx.scale(44 / 24, 44 / 24);
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.stroke(
      new Path2D(
        "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" +
          "M15 13a3 3 0 1 1-6 0a3 3 0 1 1 6 0",
      ),
    );
    ctx.restore();

    ctx.fillStyle = INK;
    ctx.font = "700 17px monospace";
    ctx.textAlign = "center";
    ctx.fillText("YOUR PHOTO GOES HERE", cx, cy + 16);
    ctx.restore();
  }

  // ---------- Receipt rendering ----------
  /**
   * Draws the receipt top to bottom. With g = null it only measures and returns the
   * layout, so the graphics can be created with the exact height first.
   */
  function paintReceipt(p, g, shot, height, data) {
    if (data && !g) return paintMusic(getMeasureCtx(), false, shot, data);

    const W = RECEIPT_W;
    const barcodeW = W - 60;
    const barcodeH = barcodeW * ((shot.rows * 2) / shot.cols);
    const d = shot.time;
    const date = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;

    let y = 36;

    if (g) {
      // Paper with a subtle vertical gradient
      const ctx = g.drawingContext;
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, PAPER_TOP);
      grad.addColorStop(1, PAPER_BOTTOM);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, height);

      paintPaperTexture(ctx, W, height);

      // Scalloped (torn) top and bottom edges (also cuts the texture)
      g.erase();
      for (let x = 7; x < W; x += 14) {
        g.circle(x, 0, 9);
        g.circle(x, height, 9);
      }
      g.noErase();

      if (data) return paintMusic(ctx, true, shot, data);

      g.noStroke();
      g.fill(INK);
      g.textFont("monospace");
    }

    const center = (txt, size, style, gap) => {
      if (g) {
        g.textStyle(style || p.NORMAL);
        g.textSize(size);
        g.textAlign(p.CENTER, p.TOP);
        g.text(txt, W / 2, y);
      }
      y += gap;
    };
    const row = (left, right) => {
      if (g) {
        g.textStyle(p.NORMAL);
        g.textSize(13);
        g.textAlign(p.LEFT, p.TOP);
        g.text(left, SIDE, y);
        g.textAlign(p.RIGHT, p.TOP);
        g.text(right, W - SIDE, y);
      }
      y += 21;
    };
    const separator = () => center("* ".repeat(17).trim(), 13, p.NORMAL, 26);

    center("P5.JS RECEIPT", 19, p.BOLD, 28);
    center("Receipt Barcode Filter", 12, p.NORMAL, 18);
    center(`${date}  ${time}`, 12, p.NORMAL, 26);
    separator();
    center("PHOTO RECEIPT", 17, p.NORMAL, 28);
    separator();
    row("Source", shot.source);
    row("Resolution", `${shot.cols}×${shot.rows}`);
    row("Brightness", shot.brightness.toFixed(1));
    row("Spacing", shot.spacing.toFixed(1));
    row("Mirror", shot.mirror ? "On" : "Off");
    y += 4;
    separator();
    if (g) {
      g.textStyle(p.BOLD);
      g.textSize(20);
      g.textAlign(p.LEFT, p.TOP);
      g.text("Total", SIDE, y);
      g.textAlign(p.RIGHT, p.TOP);
      g.text("1 photo", W - SIDE, y);
    }
    y += 32;
    separator();
    center("THANK YOU FOR VISITING!", 16, p.BOLD, 34);

    // Barcode = the captured frame, drawn with the same block algorithm
    const barcodeX = (W - barcodeW) / 2;
    const barcodeY = y;
    if (g) paintBarcode(g.drawingContext, shot, barcodeX, barcodeY, barcodeW, barcodeH);
    y += barcodeH + 10;

    // Barcode number from the capture time
    center(photoNumber(d), 11, p.NORMAL, 18);
    y += 22;

    return { height: Math.ceil(y), barcodeCenterY: barcodeY + barcodeH / 2 };
  }

  /** The captured frame, drawn with the same block algorithm as the live view. */
  function paintBarcode(ctx, shot, x, y, w, h) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip(); // the blocks overlap their cells, keep them inside the barcode area
    ctx.fillStyle = "#151515"; // thermal print is never perfectly black
    const cw = w / shot.cols;
    const chh = h / shot.rows;
    window.RECEIPT.drawBlocks(ctx, shot.px, shot.cols, shot.rows, x, y, cw, chh, shot.brightness, shot.spacing);
    ctx.restore();
  }

  /** Number under the barcode: date and time, spaced out. */
  function photoNumber(d) {
    const parts = [d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()];
    return (d.getFullYear() + parts.map(pad2).join("")).split("").join(" ");
  }

  function build(p, shot, data) {
    const layout = paintReceipt(p, null, shot, 0, data);
    const g = p.createGraphics(RECEIPT_W, layout.height);
    g.pixelDensity(2);
    paintReceipt(p, g, shot, layout.height, data);
    g.barcodeCenterY = layout.barcodeCenterY;
    g.links = layout.links || [];
    return g;
  }

  /** Saves the receipt on a light grey background with a soft shadow. */
  function save(p, receipt) {
    if (!receipt) return;
    const margin = 50;
    const out = p.createGraphics(receipt.width + margin * 2, receipt.height + margin * 2);
    out.pixelDensity(2);
    out.background("#e9e9e9");
    const ctx = out.drawingContext;
    ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    out.image(receipt, margin, margin);
    p.saveCanvas(out, "receipt-barcode", "png");
    // the download reads the canvas asynchronously, so remove it a bit later
    setTimeout(() => out.remove(), 2000);
  }

  window.RECEIPT.paper = { build, save, logoReady };
})();
