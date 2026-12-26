/*
 * Shoggoth builder, lettered edition
 *
 * Each shoggoth is still the unmasked creature from the December 2022
 * meme: one amorphous body, a halo of uneven tentacles, scattered round
 * eyes, no mouth. It is no longer drawn with strokes. It is set in type.
 *
 * How a creature becomes letters:
 *   1. The body and tentacles are painted as flat tonal shapes on a small
 *      hidden canvas (rim, shadow, flesh, highlight).
 *   2. That painting is averaged down to a fixed lattice of character
 *      cells. Darkness picks a family of glyphs of similar weight, and
 *      the family picks the ink, from deep rim to pale highlight.
 *   3. Eyes and props are real character art stamped on the lattice:
 *      (@) eyes, a chessboard with K and N on it, a magnifying glass,
 *      a terminal, a bar chart, a flask.
 *
 * Why it holds together in motion: the lattice never moves, rotates or
 * scales. Every cell owns one stable random number, so a cell that keeps
 * its tone keeps its letter, and it holds its glyph family until the tone
 * has clearly moved on. When a tentacle sways, only the cells along its
 * edge are re-lettered, and only the cells that changed are redrawn.
 */

(() => {
  const VIEW = 300;
  const CX = 150;
  const ZOOM = 1.2;
  const SAMPLES = 3;
  const FRAME_MS = 90;
  const PAD_X = 8;
  const PAD_Y = 5;
  const FONT = 'Menlo, Consolas, "SF Mono", "DejaVu Sans Mono", "Liberation Mono", monospace';

  // The hidden painting is not in colour. Red carries how dark a shape is,
  // green marks shapes that should be set in the accent ink. Density and
  // ink are then read back per cell, the same way for every creature.
  const TONE = {
    rim: "rgb(238 0 0)",
    shade: "rgb(184 0 0)",
    flesh: "rgb(124 0 0)",
    light: "rgb(52 0 0)",
    pale: "rgb(26 0 0)",
    accent: "rgb(150 255 0)",
  };
  const INK_FOR_LEVEL = [3, 3, 2, 2, 2, 1, 1, 0, 0];

  // Glyph families, lightest to heaviest. A flat patch of tone is set in
  // one family, so bands of shading read as bands of texture.
  const LEVELS = [
    "`'.,",
    ':;-~^"',
    "!<>+=il",
    "/|()[]{}?1",
    "tfjrxnuvcz",
    "LJYCUXZsoe",
    "aqpdbkhwmO0Q",
    "AKDRPSGHNE869",
    "MWB@#%&$",
  ];

  // deep rim, shadow, flesh, highlight, accent
  const inks = {
    mint: ["#1d3a2c", "#2c6349", "#4c9169", "#9cbd5c", "#d86f3a"],
    apricot: ["#4a2819", "#9b4a29", "#d27b3e", "#e6b052", "#2c6f88"],
    butter: ["#473812", "#876a1c", "#c39d2c", "#dcc353", "#a4432e"],
    blossom: ["#4a2430", "#8f4253", "#ca6e74", "#e9a48c", "#3c7b6f"],
    sky: ["#1b2b45", "#2e5079", "#4d86ae", "#84bbbf", "#df813c"],
    sage: ["#25331e", "#496337", "#7d944e", "#c0b757", "#9b496b"],
  };

  const characters = [
    {
      role: "rest",
      color: "mint",
      seed: 11,
      side: "left",
      face: "in",
      size: 250,
      bottom: "4vh",
      tilt: -7,
      duration: 28,
      delay: -4,
      gutter: 18,
      opacity: 1,
    },
    {
      role: "chess",
      color: "apricot",
      seed: 29,
      side: "left",
      face: "in",
      size: 184,
      bottom: "33vh",
      tilt: 11,
      duration: 23,
      delay: -12,
      gutter: 40,
      opacity: 0.96,
    },
    {
      role: "researcher",
      color: "butter",
      seed: 47,
      side: "left",
      face: "in",
      size: 190,
      bottom: "56vh",
      tilt: -12,
      duration: 25,
      delay: -8,
      gutter: 26,
      opacity: 0.98,
    },
    {
      role: "data",
      color: "blossom",
      seed: 83,
      side: "right",
      face: "in",
      size: 190,
      bottom: "3vh",
      tilt: -6,
      duration: 24,
      delay: -6,
      gutter: 22,
      opacity: 0.96,
    },
    {
      role: "terminal",
      color: "sky",
      seed: 97,
      side: "right",
      face: "in",
      size: 186,
      bottom: "38vh",
      tilt: 9,
      duration: 21,
      delay: -15,
      gutter: 36,
      opacity: 0.98,
    },
    {
      role: "lab",
      color: "sage",
      seed: 113,
      side: "right",
      face: "away",
      size: 180,
      top: "6vh",
      tilt: -14,
      duration: 27,
      delay: -2,
      gutter: 20,
      opacity: 0.95,
    },
  ];

  const options = { enabled: true, shimmer: true, ...(window.SHOGGOTH_AMBIENT || {}) };
  if (!options.enabled || document.querySelector(".shoggoth-ambient")) return;

  const fixedTime = Number.isFinite(options.time) ? options.time : null;
  const motion = fixedTime === null && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const layer = document.createElement("aside");
  layer.className = "shoggoth-ambient";
  if (!motion) layer.classList.add("is-static");
  layer.setAttribute("aria-hidden", "true");

  const slots = characters.map((character) => {
    const item = document.createElement("span");
    item.className = "shoggoth-ambient__character";
    item.dataset.side = character.side;
    item.dataset.role = character.role;
    item.style.setProperty("--shoggoth-size", `${character.size}px`);
    item.style.setProperty("--shoggoth-gutter", `${character.gutter}px`);
    item.style.setProperty("--shoggoth-opacity", String(character.opacity));
    if (character.top) item.style.setProperty("--shoggoth-top", character.top);
    if (character.bottom) item.style.setProperty("--shoggoth-bottom", character.bottom);
    const canvas = document.createElement("canvas");
    canvas.className = "shoggoth-ascii";
    item.append(canvas);
    layer.append(item);
    return { character, canvas };
  });

  document.body.prepend(layer);

  // Cell metrics are whole device pixels, so glyphs stay crisp.
  let grid = null;
  let atlases = new Map();
  let creatures = [];

  function setup() {
    const dpr = Math.min(4, Math.max(1, window.devicePixelRatio || 1));
    const cw = Math.max(4, Math.round(4 * dpr));
    const ch = Math.round(cw * 1.75);
    const fontPx = Math.floor(cw / 0.602);
    grid = { dpr, cw, ch, fontPx, cwCss: cw / dpr, chCss: ch / dpr, baseline: ch - Math.round(fontPx * 0.24) };
    atlases = new Map();
    creatures = slots.map(({ character, canvas }) => makeCreature(character, canvas));
  }

  function atlasFor(hex) {
    let atlas = atlases.get(hex);
    if (atlas) return atlas;
    atlas = document.createElement("canvas");
    atlas.width = 96 * grid.cw;
    atlas.height = grid.ch;
    const ctx = atlas.getContext("2d");
    ctx.font = `bold ${grid.fontPx}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = hex;
    for (let i = 1; i < 95; i += 1) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(i * grid.cw, 0, grid.cw, grid.ch);
      ctx.clip();
      ctx.fillText(String.fromCharCode(i + 32), (i + 0.5) * grid.cw, grid.baseline);
      ctx.restore();
    }
    atlases.set(hex, atlas);
    return atlas;
  }

  function makeCreature(character, canvas) {
    const { cw, ch, cwCss, chCss } = grid;
    const rand = mulberry32(character.seed);
    const role = character.role;
    const ink = inks[character.color];
    const size = character.size;
    const k = (size / VIEW) * ZOOM;
    const cols = Math.round(size / cwCss) + PAD_X * 2;
    const rows = Math.round(size / chCss) + PAD_Y * 2;
    const flip = (character.side === "right" && character.face === "in")
      || (character.side === "left" && character.face === "away");

    canvas.width = cols * cw;
    canvas.height = rows * ch;
    canvas.style.width = `${cols * cwCss}px`;
    canvas.style.height = `${rows * chCss}px`;
    canvas.style.left = `${-PAD_X * cwCss}px`;
    canvas.style.top = `${-PAD_Y * chCss}px`;
    const out = canvas.getContext("2d");
    out.imageSmoothingEnabled = false;

    const source = document.createElement("canvas");
    source.width = cols * SAMPLES;
    source.height = rows * SAMPLES;
    const paint = source.getContext("2d", { willReadFrequently: true });

    const body = makeBody(role, rand);
    const blueprint = roleBlueprint(role, rand);
    const calm = blueprint.prop ? 0.35 : 1;

    // model -> css pixels of this canvas (padding included)
    function matrixAt(t) {
      const half = size / 2;
      const turn = (character.tilt * Math.PI) / 180;
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      let m = [k, 0, 0, k, half - CX * k, half - 150 * k];
      if (flip) m = mul([-1, 0, 0, 1, size, 0], m);
      m = mul([cos, sin, -sin, cos, half - cos * half + sin * half, half - sin * half - cos * half], m);
      const swing = (Math.PI * 2 * (t - character.delay)) / character.duration;
      const dx = Math.sin(swing) * 6 * calm;
      const dy = Math.sin(swing * 2 + 1) * 3.5 * calm;
      return mul([1, 0, 0, 1, PAD_X * cwCss + dx, PAD_Y * chCss + dy], m);
    }

    const rest = matrixAt(character.delay);
    const restInverse = invert(rest);
    const restBody = bodyAt(body, null);
    const restPath = new Path2D(restBody.d);
    const cellOf = (m, x, y) => {
      const p = apply(m, x, y);
      return { col: Math.floor(p.x / cwCss), row: Math.floor(p.y / chCss), x: p.x, y: p.y };
    };
    const inBody = (col, row) => {
      const p = apply(restInverse, (col + 0.5) * cwCss, (row + 0.5) * chCss);
      paint.setTransform(1, 0, 0, 1, 0, 0);
      return paint.isPointInPath(restPath, p.x, p.y);
    };

    const eyes = placeEyes(blueprint.eyes, restBody, rand, rest, restInverse, cellOf, inBody, role);
    const anchor = blueprint.prop
      ? cellOf(rest, CX + Math.cos(rad(blueprint.prop.angle)) * blueprint.prop.distance,
        body.cy + Math.sin(rad(blueprint.prop.angle)) * blueprint.prop.distance)
      : null;
    const heart = cellOf(rest, CX, body.cy);

    const total = cols * rows;
    const noise = new Float32Array(total);
    const roots = new Int32Array(total);
    for (let i = 0; i < total; i += 1) {
      roots[i] = Math.imul(i + 1, 2654435761) ^ Math.imul(character.seed, 1597334677);
      noise[i] = hash(roots[i]);
    }
    const codes = new Uint8Array(total);
    const keys = new Int32Array(total);
    const shown = new Int32Array(total).fill(-1);
    const over = new Int32Array(total);
    const held = new Int8Array(total).fill(-1);

    function put(col, row, text, inkIndex, under) {
      for (let i = 0; i < text.length; i += 1) {
        const x = col + i;
        const glyph = text[i];
        if (glyph === " " || x < 0 || x >= cols || row < 0 || row >= rows) continue;
        const code = glyph === "\u00a4" ? 32 : glyph.charCodeAt(0);
        over[row * cols + x] = code | (inkIndex << 8) | (under ? 1 << 13 : 0) | (1 << 14);
      }
    }

    function render(t) {
      const m = matrixAt(t);
      const model = bodyAt(body, t);
      over.fill(0);

      paint.setTransform(1, 0, 0, 1, 0, 0);
      paint.clearRect(0, 0, source.width, source.height);
      const toSource = [SAMPLES / cwCss, 0, 0, SAMPLES / chCss, 0, 0];
      const cellSpace = () => paint.setTransform(...toSource);
      const modelSpace = () => paint.setTransform(...mul(toSource, m));

      if (role === "data") {
        cellSpace();
        const base = heart.y;
        const lift = body.ry * k;
        [44, 74, 56, 96, 36].forEach((height, i) => {
          const tall = lift + height * k * (0.72 + 0.28 * Math.sin(t * 0.55 + i * 1.9));
          paint.fillStyle = i === 3 ? TONE.accent : i % 2 ? TONE.shade : TONE.flesh;
          paint.fillRect((heart.col - 9 + i * 4) * cwCss, base - tall, 3 * cwCss, tall);
        });
      }

      modelSpace();
      const poses = blueprint.tentacles.map((spec) => {
        const phase = (Math.PI * 2 * (t - spec.delay)) / spec.duration;
        const angle = spec.angle + spec.sway * Math.sin(phase);
        const joint = bodyPoint(model, rad(spec.joinAngle ?? spec.angle), spec.depth || 0.93);
        joint.x += spec.shift || 0;
        const spine = tentacleSpine(spec, phase, (cwCss * 0.62) / k);
        paint.save();
        paint.translate(joint.x, joint.y);
        paint.rotate(rad(angle));
        const ribbon = new Path2D(ribbonPath(spine));
        paint.fillStyle = TONE.flesh;
        paint.fill(ribbon);
        paint.lineWidth = 2.2 / k;
        paint.lineJoin = "round";
        paint.strokeStyle = TONE.shade;
        paint.stroke(ribbon);
        paint.restore();
        const place = (point) => {
          const turn = rad(angle);
          return cellOf(m, joint.x + Math.cos(turn) * point.x - Math.sin(turn) * point.y,
            joint.y + Math.sin(turn) * point.x + Math.cos(turn) * point.y);
        };
        const tip = spine[spine.length - 1];
        return {
          spec,
          tip: place(tip),
          host: place(spine.find((point) => point.along > spec.length * 0.62) || tip),
        };
      });

      // Body: flesh, a highlight up and to one side, a shadow crescent
      // on the other, then a rim one cell wide.
      const shape = new Path2D(model.d);
      paint.fillStyle = TONE.flesh;
      paint.fill(shape);
      paint.save();
      paint.clip(shape);
      paint.fillStyle = TONE.light;
      paint.beginPath();
      paint.ellipse(model.cx - model.rx * 0.3, model.cy - model.ry * 0.36, model.rx * 0.5, model.ry * 0.4, -0.3, 0, Math.PI * 2);
      paint.fill();
      paint.fillStyle = TONE.shade;
      paint.beginPath();
      paint.rect(0, 0, VIEW, VIEW);
      paint.ellipse(model.cx - model.rx * 0.16, model.cy - model.ry * 0.2, model.rx * 0.98, model.ry * 0.94, 0, 0, Math.PI * 2);
      paint.fill("evenodd");
      paint.restore();
      paint.lineWidth = 4.6 / k;
      paint.lineJoin = "round";
      paint.strokeStyle = TONE.rim;
      paint.stroke(shape);

      if (role === "chess") {
        cellSpace();
        for (let r = 0; r < 6; r += 1) {
          for (let c = 0; c < 6; c += 1) {
            paint.fillStyle = (r + c) % 2 ? TONE.shade : TONE.pale;
            paint.fillRect((anchor.col - 6 + c * 2) * cwCss, (anchor.row - 3 + r) * chCss, 2 * cwCss, chCss);
          }
        }
      }

      // Painting -> cells
      const data = paint.getImageData(0, 0, source.width, source.height).data;
      const width = source.width;
      const levels = LEVELS.length;
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          const i = row * cols + col;
          let r = 0;
          let g = 0;
          let a = 0;
          for (let sy = 0; sy < SAMPLES; sy += 1) {
            let j = ((row * SAMPLES + sy) * width + col * SAMPLES) * 4;
            for (let sx = 0; sx < SAMPLES; sx += 1, j += 4) {
              const alpha = data[j + 3];
              r += data[j] * alpha;
              g += data[j + 1] * alpha;
              a += alpha;
            }
          }
          let key = 0;
          let code = 32;
          const cover = a / (255 * SAMPLES * SAMPLES);
          // Hysteresis: a cell joins the shape at 34% cover and leaves at
          // 24%, and it keeps its glyph family until the tone has moved
          // well into the next one. Edges step once instead of chattering.
          let level = -1;
          if (cover > (held[i] < 0 ? 0.34 : 0.24)) {
            const tone = (r / a / 255) * (0.72 + 0.28 * cover);
            const exact = (tone + (noise[i] - 0.5) * 0.05) * levels;
            level = held[i] >= 0 && Math.abs(exact - held[i] - 0.5) < 0.85
              ? held[i]
              : Math.min(levels - 1, Math.max(0, Math.floor(exact)));
            {
              const group = LEVELS[level];
              const step = motion && options.shimmer ? Math.floor(t * 0.09 + hash(roots[i] + 5)) : 0;
              let pick = Math.floor(hash(roots[i] + step * 3779 + 101) * group.length);
              // Never set the same letter twice in a row or a column.
              for (let tries = 0; tries < group.length; tries += 1) {
                const candidate = group.charCodeAt(pick);
                if ((!col || codes[i - 1] !== candidate) && (!row || codes[i - cols] !== candidate)) break;
                pick = (pick + 1) % group.length;
              }
              code = group.charCodeAt(pick);
              const inkIndex = g / a > 127 ? 4 : INK_FOR_LEVEL[level];
              key = code | (inkIndex << 8) | (1 << 12);
            }
          }
          held[i] = level;
          codes[i] = code;
          keys[i] = key;
        }
      }

      stamp(t, m, model, poses);

      for (let i = 0; i < total; i += 1) {
        const mark = over[i];
        if (!mark) continue;
        if (mark & (1 << 13) && keys[i]) continue;
        keys[i] = mark & 0x7ff;
        codes[i] = mark & 0xff;
      }

      for (let i = 0; i < total; i += 1) {
        const key = keys[i];
        if (key === shown[i]) continue;
        shown[i] = key;
        const x = (i % cols) * cw;
        const y = Math.floor(i / cols) * ch;
        out.clearRect(x, y, cw, ch);
        const code = key & 0xff;
        if (!key || code === 32) continue;
        const hex = ink[(key >> 8) & 7];
        if (key & (1 << 12)) {
          out.globalAlpha = 0.16;
          out.fillStyle = hex;
          out.fillRect(x, y, cw, ch);
          out.globalAlpha = 1;
        }
        out.drawImage(atlasFor(hex), (code - 32) * cw, 0, cw, ch, x, y, cw, ch);
      }
    }

    function stamp(t, m, model, poses) {
      // Eyes ride with the body, a whole cell at a time.
      eyes.forEach((eye) => {
        const at = cellOf(m, eye.x, eye.y);
        drawEye(at.col, at.row, eye, t);
      });

      poses.forEach(({ spec, tip, host }, index) => {
        if (spec.eye) put(host.col, host.row, "@", 4);
        if (spec.tip === "magnifier") {
          // A magnifying glass: the tentacle grips the handle, and the lens
          // shows one enlarged term at a time, as if reading a paper closely.
          const terms = ["deceive", "scheme", "sandbag", "proxy", "hack", "mesa", "evade", "probe"];
          const term = terms[Math.floor(t / 2.2) % terms.length];
          const left = tip.col + 1;
          const top = tip.row - 7;
          const inner = term.padStart(Math.ceil((7 + term.length) / 2)).padEnd(7);
          put(left, top, " .-----. ", 0);
          put(left, top + 1, "/\u00a4\u00a4\u00a4\u00a4\u00a4\u00a4\u00a4\\", 0);
          put(left, top + 2, "|\u00a4\u00a4\u00a4\u00a4\u00a4\u00a4\u00a4|", 0);
          put(left + 1, top + 2, inner.replace(/ /g, "\u00a4"), 4);
          put(left, top + 3, "\\\u00a4\u00a4\u00a4\u00a4\u00a4\u00a4\u00a4/", 0);
          put(left, top + 4, " '-----' ", 0);
          put(left + 6, top + 1, "'", 1);
          put(left, top + 5, "/", 0);
          put(left - 1, top + 6, "/", 0);
          put(left - 2, top + 7, "/", 0);
        } else if (spec.tip === "dot") {
          put(tip.col, tip.row, "*", 4);
        } else if (spec.tip === "drop") {
          const fall = (t / 1.9 + index * 0.37) % 1;
          put(tip.col, tip.row + 1 + Math.floor(fall * 4), fall < 0.25 ? "'" : fall < 0.75 ? ":" : ".", 4);
        }
      });

      if (role === "rest") {
        const top = cellOf(m, CX + model.rx * 0.5, model.cy - model.ry * 1.25);
        const doze = (t / 5) % 1;
        if (doze > 0.12) put(top.col + 1, top.row - 1, "z", 1);
        if (doze > 0.36) put(top.col + 3, top.row - 3, "z", 1);
        if (doze > 0.6) put(top.col + 5, top.row - 5, "Z", 0);
      }

      if (role === "researcher") {
        const top = cellOf(m, CX - model.rx * 0.2, model.cy - model.ry * 1.45);
        const think = (t / 7) % 1;
        if (think < 0.55) put(top.col, top.row, "?", 4);
        else if (think < 0.8) put(top.col, top.row - 1, "!", 4);
      }

      if (role === "chess") {
        const left = anchor.col - 6;
        const top = anchor.row - 3;
        const turn = Math.floor(t / 2.6);
        // Each piece walks a short loop of legal-looking moves, one at a time.
        const pieces = [
          ["K", [[1, 0], [2, 1], [1, 1], [1, 0]]],
          ["N", [[4, 5], [3, 3], [5, 2], [3, 3]]],
          ["Q", [[4, 0], [4, 3], [1, 3], [1, 0]]],
          ["p", [[2, 4], [2, 3], [2, 2], [2, 4]]],
        ];
        pieces.forEach(([letter, squares], i) => {
          const [c, r] = squares[Math.floor((turn + i) / pieces.length) % squares.length];
          put(left + c * 2, top + r, `${letter}\u00a4`, i === 3 ? 0 : 4);
        });
      }

      if (role === "terminal") {
        // A small shell: an RL loop with alignment checks is typed out one
        // key at a time, run, and scrolled up into the history line.
        const commands = [
          "> env.reset();",
          "> a = policy(obs);",
          "> r = reward(s, a);",
          "> ppo.update(traj);",
          "> probe(scheming);",
          "> red_team(agent);",
        ];
        const durations = commands.map((line) => line.length * 0.11 + 1.6);
        const cycle = durations.reduce((a, b) => a + b, 0);
        let clock = t % cycle;
        let index = 0;
        while (clock >= durations[index]) {
          clock -= durations[index];
          index += 1;
        }
        const line = commands[index];
        const typed = line.slice(0, Math.min(line.length, 2 + Math.floor(clock / 0.11)));
        const done = typed.length === line.length;
        const cursor = Math.floor(t / 0.45) % 2 ? "_" : "\u00a4";
        const width = 20;
        const left = anchor.col - 11;
        const top = anchor.row - 2;
        const fill = (text) => text.padEnd(width).replace(/ /g, "\u00a4");
        put(left, top, `.${"-".repeat(width)}.`, 0);
        put(left, top + 1, "|", 0);
        put(left + 1, top + 1, fill(commands[(index + commands.length - 1) % commands.length]), 1);
        put(left + width + 1, top + 1, "|", 0);
        put(left, top + 2, "|", 0);
        put(left + 1, top + 2, fill(typed + (done ? "" : cursor)), 4);
        put(left + width + 1, top + 2, "|", 0);
        put(left, top + 3, `'${"-".repeat(width)}'`, 0);
      }

      if (role === "data") {
        const top = heart.row - Math.round((body.ry * k) / chCss) - 1;
        const left = heart.col - 12;
        put(left, top, "+-----------------------", 1, true);
        for (let i = 1; i <= 11; i += 1) put(left, top - i, i % 4 === 0 ? "+" : "|", 1, true);
      }

      if (role === "lab") {
        const left = anchor.col - 3;
        const top = anchor.row - 2;
        const boil = Math.floor(t / 0.7);
        put(left, top, "  .-.  ", 0);
        put(left, top + 1, "  |\u00a4|  ", 0);
        put(left, top + 2, " /\u00a4\u00a4\u00a4\\ ", 0);
        put(left, top + 3, "/\u00a4\u00a4\u00a4\u00a4\u00a4\\", 0);
        put(left, top + 4, "\\_____/", 0);
        put(left + 1, top + 3, boil % 2 ? "~-~-~" : "-~-~-", 4);
        const bubble = boil % 4;
        if (bubble === 1) put(left + 2 + (boil % 3), top + 2, "o", 4);
        if (bubble === 2) put(left + 3, top + 1, "o", 4);
        if (bubble === 3) put(left + 3, top - 1, ".", 4);
      }
    }

    function drawEye(col, row, eye, t) {
      const shut = eye.shut || (motion && eye.period && ((t + eye.offset) % eye.period) < eye.blink);
      const look = motion ? Math.floor(hash(Math.floor((t + eye.offset) / 3.4) * 31 + eye.offset * 977) * 3) - 1 : 0;
      if (eye.kind === "XL") {
        put(col - 3, row - 1, " .---. ", 0);
        put(col - 3, row, shut ? "(-----)" : "(\u00a4\u00a4\u00a4\u00a4\u00a4)", 0);
        put(col - 3, row + 1, " `---' ", 0);
        if (!shut) put(col + look * 2, row, eye.pupil, 4);
      } else if (eye.kind === "L") {
        put(col - 2, row - 1, " .-. ", 0);
        put(col - 2, row, shut ? "(---)" : "(\u00a4\u00a4\u00a4)", 0);
        put(col - 2, row + 1, " `-' ", 0);
        if (!shut) put(col + look, row, eye.pupil, 4);
      } else if (eye.kind === "M") {
        put(col - 1, row, shut ? "(-)" : "(\u00a4)", 0);
        if (!shut) put(col, row, eye.pupil, 4);
      } else {
        put(col, row, shut ? "-" : eye.pupil, 0);
      }
    }

    return { render };
  }

  function placeEyes(kinds, model, rand, rest, restInverse, cellOf, inBody, role) {
    const reach = { XL: [3, 1], L: [2, 1], M: [1, 0], S: [0, 0] };
    const pupils = { XL: "@", L: "@", M: "o", S: "o" };
    const placed = [];
    kinds.forEach((kind, index) => {
      const [hw, hh] = reach[kind];
      for (let guard = 0; guard < 240; guard += 1) {
        const point = bodyPoint(model, rand() * Math.PI * 2, 0.08 + rand() * 0.74);
        const at = cellOf(rest, point.x, point.y);
        const corners = [[-hw, -hh], [hw, -hh], [-hw, hh], [hw, hh], [0, 0]];
        if (!corners.every(([dx, dy]) => inBody(at.col + dx, at.row + dy))) continue;
        const clear = placed.every((eye) => {
          const [ow, oh] = reach[eye.kind];
          return Math.abs(eye.col - at.col) > hw + ow + 1 || Math.abs(eye.row - at.row) > hh + oh + 1;
        });
        if (!clear) continue;
        const home = apply(restInverse, at.x, at.y);
        placed.push({
          kind,
          col: at.col,
          row: at.row,
          x: home.x,
          y: home.y,
          pupil: pupils[kind],
          // The resting one dozes: two of its smaller eyes stay shut.
          shut: role === "rest" && (index === 2 || index === 4),
          period: kind === "S" ? 0 : (role === "rest" ? 9 : 5.5) + rand() * 5,
          blink: role === "rest" ? 0.7 : 0.2,
          offset: rand() * 8,
        });
        break;
      }
    });
    return placed;
  }

  function makeBody(role, rand) {
    const shape = {
      rest: { rx: 52, ry: 38, cy: 158, lump: 0.2, count: 14, lobe: 110 },
      researcher: { rx: 38, ry: 46, cy: 150, lump: 0.16, count: 12, lobe: -30 },
      chess: { rx: 42, ry: 40, cy: 148, lump: 0.12, count: 12, lobe: 60 },
      terminal: { rx: 46, ry: 36, cy: 150, lump: 0.14, count: 12, lobe: 70 },
      data: { rx: 54, ry: 32, cy: 176, lump: 0.12, count: 12, lobe: 80 },
      lab: { rx: 40, ry: 44, cy: 146, lump: 0.18, count: 13, lobe: 30 },
    }[role];

    let raw = [];
    for (let i = 0; i < shape.count; i += 1) raw.push(0.86 + rand() * shape.lump);
    const lobeIndex = angleIndex(shape.lobe, shape.count);
    raw[lobeIndex] *= 1.16;
    raw[(lobeIndex + 1) % shape.count] *= 1.08;
    raw[(lobeIndex - 1 + shape.count) % shape.count] *= 1.08;
    raw = raw.map((value, i) => {
      const prev = raw[(i - 1 + shape.count) % shape.count];
      const next = raw[(i + 1) % shape.count];
      return value * 0.58 + prev * 0.21 + next * 0.21;
    });

    return { raw, cx: CX, cy: shape.cy, rx: shape.rx, ry: shape.ry };
  }

  // The body breathes: each lump swells and settles on its own beat.
  function bodyAt(body, t) {
    const count = body.raw.length;
    const pts = body.raw.map((base, i) => {
      const scale = t === null ? base : base * (1 + 0.035 * Math.sin(t * 0.8 + i * 1.7));
      const angle = (i / count) * Math.PI * 2;
      return {
        x: body.cx + Math.cos(angle) * body.rx * scale,
        y: body.cy + Math.sin(angle) * body.ry * scale,
        r: scale,
      };
    });
    return { pts, d: closedPath(pts), cx: body.cx, cy: body.cy, rx: body.rx, ry: body.ry };
  }

  function roleBlueprint(role, rand) {
    const wiggle = { wave: 0.42, waves: 2 };
    const still = { wave: 0, waves: 1, spread: 3 };

    if (role === "rest") {
      return {
        eyes: ["XL", "L", "L", "M", "M", "M", "M", "S", "S", "S"],
        tentacles: [
          arm(rand, -120, 54, 8, 0.4, 0.9, 7, 8.2, { ...wiggle, eye: true }),
          arm(rand, -75, 70, 9.5, -0.34, 0.85, 6, 9, wiggle),
          arm(rand, -28, 58, 7.5, 0.5, 0.95, 8, 7.4, wiggle),
          arm(rand, 18, 76, 9, -0.3, 0.88, 6, 8.8, { ...wiggle, eye: true }),
          arm(rand, 62, 82, 11, 0.28, 0.85, 7, 9.4, wiggle),
          arm(rand, 108, 74, 10, -0.36, 0.85, 5, 10, wiggle),
          arm(rand, 155, 62, 8, 0.42, 0.92, 6, 7.8, { ...wiggle, eye: true }),
          arm(rand, 200, 68, 9, -0.3, 0.9, 5, 8.6, wiggle),
          arm(rand, 245, 52, 7.5, 0.52, 0.95, 7, 7.2, wiggle),
          arm(rand, -168, 44, 7, 0.36, 0.9, 5, 6.4, wiggle),
        ],
      };
    }

    if (role === "researcher") {
      return {
        eyes: ["L", "M", "M", "S", "S"],
        tentacles: [
          arm(rand, 140, 34, 8, 0.3, 0.8, 5, 6.5, wiggle),
          arm(rand, 190, 40, 9, -0.26, 0.75, 5, 7.2),
          arm(rand, 240, 30, 7, 0.34, 0.8, 4, 6),
          arm(rand, -140, 36, 8, -0.3, 0.75, 5, 6.8),
          // Holds a magnifying glass up and scans with it.
          arm(rand, -40, 44, 5.6, -0.06, 1.2, 7, 6.8, { wave: 0.14, waves: 1, tip: "magnifier", spread: 3 }),
          arm(rand, 30, 46, 5, 0.4, 1.2, 8, 5, { wave: 0.2, waves: 2, spread: 4 }),
          arm(rand, -78, 48, 4.4, -0.48, 1.4, 8, 5.8, { wave: 0.2, waves: 2, eye: true, spread: 4 }),
        ],
      };
    }

    if (role === "chess") {
      const fingers = [22, 40, 58, 76].map((joinAngle, i) => arm(rand, 52, 36, 6.2, i % 2 ? 0.06 : -0.05, 0.3, 4, 3.2 + i * 0.4, {
        ...still,
        joinAngle,
        depth: 0.92,
      }));
      return {
        eyes: ["L", "M", "M", "S", "S"],
        prop: { kind: "board", angle: 54, distance: 84 },
        tentacles: [
          arm(rand, -130, 36, 8, 0.28, 0.78, 5, 6.4, wiggle),
          arm(rand, 168, 40, 9, -0.22, 0.75, 5, 7),
          arm(rand, 215, 32, 7, 0.36, 0.8, 4, 6.2),
          arm(rand, -70, 38, 8, 0.24, 0.76, 5, 6.8),
          ...fingers,
          arm(rand, -46, 72, 6.2, -0.78, 1.2, 8, 7.4, { wave: 0.16, waves: 1, eye: true, spread: 4 }),
        ],
      };
    }

    if (role === "terminal") {
      const fingers = [26, 40, 54, 68, 82].map((joinAngle, i) => arm(rand, 58, 40, 7.2, i % 2 ? 0.1 : -0.08, 0.38, 7, 2.3 + i * 0.35, {
        ...still,
        joinAngle,
        depth: 0.9,
      }));
      return {
        eyes: ["L", "M", "M", "S", "S"],
        prop: { kind: "terminal", angle: 58, distance: 82 },
        tentacles: [
          arm(rand, -120, 32, 8, 0.26, 0.78, 5, 6.4, wiggle),
          arm(rand, 150, 34, 8, -0.22, 0.76, 4, 6.8),
          arm(rand, -155, 28, 7, 0.3, 0.8, 4, 6),
          ...fingers,
          arm(rand, 198, 78, 4.4, 0.26, 1.45, 5, 8.6, { wave: 0.34, waves: 2, eye: true, spread: 4 }),
        ],
      };
    }

    if (role === "data") {
      return {
        eyes: ["L", "M", "M", "S", "S"],
        prop: { kind: "axis", angle: -90, distance: 50 },
        tentacles: [
          arm(rand, 40, 30, 8, 0.22, 0.8, 4, 6.5, wiggle),
          arm(rand, 100, 36, 9, -0.2, 0.75, 4, 7),
          arm(rand, 155, 28, 7, 0.28, 0.8, 4, 6.2),
          arm(rand, 210, 32, 8, -0.24, 0.78, 4, 6.8),
          arm(rand, 12, 68, 5, 0.16, 1.35, 7, 5.4, { wave: 0.2, waves: 1, tip: "dot", eye: true, spread: 3 }),
        ],
      };
    }

    return {
      eyes: ["L", "M", "M", "S", "S"],
      prop: { kind: "flask", angle: 47, distance: 112 },
      tentacles: [
        arm(rand, 170, 32, 7, 0.28, 0.8, 4, 6.4, wiggle),
        arm(rand, 220, 36, 8, -0.22, 0.76, 4, 7),
        arm(rand, -150, 30, 7, 0.3, 0.8, 4, 6),
        arm(rand, -24, 72, 3.4, 0.03, 1.9, 2.6, 7, { ...still, tip: "drop" }),
        arm(rand, 2, 80, 3.2, -0.02, 1.95, 2.4, 7.6, { ...still, tip: "drop" }),
        arm(rand, 28, 66, 3.5, 0.04, 1.85, 2.8, 6.6, { ...still, tip: "drop" }),
        arm(rand, 96, 42, 6.4, -0.6, 1.05, 5, 6.5, { wave: 0.1, waves: 1, spread: 3 }),
        arm(rand, 128, 34, 6, -0.36, 0.9, 4, 5.6, wiggle),
      ],
    };
  }

  function arm(rand, angle, length, width, curl, taper, sway, duration, extra) {
    const settings = extra || {};
    const spread = settings.spread ?? 7;
    return {
      angle: angle + (rand() - 0.5) * spread * 0.35,
      joinAngle: settings.joinAngle === undefined ? undefined : settings.joinAngle + (rand() - 0.5) * 3,
      shift: settings.shift || 0,
      depth: settings.depth,
      length: length * (0.94 + rand() * 0.12),
      width: width * (0.94 + rand() * 0.12),
      curl,
      taper,
      sway,
      duration,
      delay: -rand() * duration,
      eye: Boolean(settings.eye),
      tip: settings.tip || "none",
      wave: settings.wave ?? 0.3,
      waves: settings.waves ?? 2,
    };
  }

  // A wave travels from the base of each tentacle out to its tip, so the
  // lettered edge ripples instead of swinging like a rigid stick.
  function tentacleSpine(spec, phase, thinnest) {
    const hidden = 20;
    const total = hidden + spec.length;
    const segments = 10;
    const step = total / segments;
    const spine = [];
    let x = -hidden;
    let y = 0;
    let heading = 0;
    for (let i = 0; i <= segments; i += 1) {
      const visible = Math.max(0, x);
      const t = Math.min(1, visible / spec.length);
      const floor = spec.taper < 1 ? 0.2 : 0.07;
      const width = Math.max(thinnest, spec.width * (floor + (1 - floor) * (1 - t) ** spec.taper));
      spine.push({ x, y, w: width, along: visible });
      if (i === segments) break;
      if (x > 2) heading += spec.curl * (0.28 + t * 0.4);
      const wave = spec.wave || 0;
      const bow = Math.sin(t * Math.PI * (spec.waves || 1)) * wave
        + Math.sin(t * Math.PI * (spec.waves || 1) * 1.3 - phase * 2) * wave * 0.6 * t;
      x += Math.cos(heading + bow) * step;
      y += Math.sin(heading + bow) * step;
    }
    return spine;
  }

  function ribbonPath(spine) {
    const left = [];
    const right = [];
    spine.forEach((point, i) => {
      const prev = spine[Math.max(0, i - 1)];
      const next = spine[Math.min(spine.length - 1, i + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const mag = Math.hypot(tx, ty) || 1;
      tx /= mag;
      ty /= mag;
      left.push([point.x + -ty * point.w, point.y + tx * point.w]);
      right.push([point.x - -ty * point.w, point.y - tx * point.w]);
    });

    const tip = spine[spine.length - 1];
    const before = spine[spine.length - 2];
    let tx = tip.x - before.x;
    let ty = tip.y - before.y;
    const mag = Math.hypot(tx, ty) || 1;
    tx /= mag;
    ty /= mag;
    const tipX = tip.x + tx * tip.w * 0.95;
    const tipY = tip.y + ty * tip.w * 0.95;

    let d = `M${pair(left[0])}`;
    for (let i = 1; i < left.length - 1; i += 1) {
      const mx = (left[i][0] + left[i + 1][0]) / 2;
      const my = (left[i][1] + left[i + 1][1]) / 2;
      d += `Q${pair(left[i])} ${fmt(mx)} ${fmt(my)}`;
    }
    d += `L${pair(left[left.length - 1])}Q${fmt(tipX)} ${fmt(tipY)} ${pair(right[right.length - 1])}`;
    for (let i = right.length - 2; i > 0; i -= 1) {
      const mx = (right[i][0] + right[i - 1][0]) / 2;
      const my = (right[i][1] + right[i - 1][1]) / 2;
      d += `Q${pair(right[i])} ${fmt(mx)} ${fmt(my)}`;
    }
    d += `L${pair(right[0])}Z`;
    return d;
  }

  function bodyPoint(model, angle, depth) {
    const n = model.pts.length;
    let u = angle / (Math.PI * 2);
    u = ((u % 1) + 1) % 1;
    const index = u * n;
    const i0 = Math.floor(index) % n;
    const i1 = (i0 + 1) % n;
    const f = index - Math.floor(index);
    const scale = model.pts[i0].r * (1 - f) + model.pts[i1].r * f;
    return {
      x: model.cx + Math.cos(angle) * model.rx * scale * depth,
      y: model.cy + Math.sin(angle) * model.ry * scale * depth,
    };
  }

  function closedPath(pts) {
    const n = pts.length;
    let d = `M${fmt(pts[0].x)} ${fmt(pts[0].y)}`;
    for (let i = 0; i < n; i += 1) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      const p3 = pts[(i + 2) % n];
      const c1x = p1.x + (p2.x - p0.x) / 6;
      const c1y = p1.y + (p2.y - p0.y) / 6;
      const c2x = p2.x - (p3.x - p1.x) / 6;
      const c2y = p2.y - (p3.y - p1.y) / 6;
      d += `C${fmt(c1x)} ${fmt(c1y)} ${fmt(c2x)} ${fmt(c2y)} ${fmt(p2.x)} ${fmt(p2.y)}`;
    }
    return `${d}Z`;
  }

  function angleIndex(degrees, count) {
    let u = degrees / 360;
    u = ((u % 1) + 1) % 1;
    return Math.round(u * count) % count;
  }

  // Affine helpers: [a, b, c, d, e, f] maps (x, y) to (ax + cy + e, bx + dy + f).
  function mul(m, n) {
    return [
      m[0] * n[0] + m[2] * n[1],
      m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3],
      m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4],
      m[1] * n[4] + m[3] * n[5] + m[5],
    ];
  }

  function invert(m) {
    const det = m[0] * m[3] - m[1] * m[2];
    return [
      m[3] / det,
      -m[1] / det,
      -m[2] / det,
      m[0] / det,
      (m[2] * m[5] - m[3] * m[4]) / det,
      (m[1] * m[4] - m[0] * m[5]) / det,
    ];
  }

  function apply(m, x, y) {
    return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
  }

  function hash(n) {
    let x = n | 0;
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }

  function mulberry32(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rad(degrees) {
    return (degrees * Math.PI) / 180;
  }

  function fmt(value) {
    return Number(value).toFixed(1);
  }

  function pair(point) {
    return `${fmt(point[0])} ${fmt(point[1])}`;
  }

  // Clock. Letters step at a steady low rate, like a flip book, and the
  // loop rests while the tab is hidden or the gutters are too narrow.
  let timer = 0;
  const now = () => (fixedTime === null ? performance.now() / 1000 : fixedTime);
  const visible = () => !document.hidden && layer.getClientRects().length > 0;

  function draw() {
    const t = motion ? now() : fixedTime ?? 3;
    creatures.forEach((creature) => creature.render(t));
  }

  function tick() {
    clearTimeout(timer);
    if (!motion) return;
    if (visible()) draw();
    timer = setTimeout(tick, FRAME_MS);
  }

  function start() {
    setup();
    draw();
    tick();
  }

  let ratio = window.devicePixelRatio;
  window.addEventListener("resize", () => {
    if (window.devicePixelRatio !== ratio) {
      ratio = window.devicePixelRatio;
      start();
    } else if (!motion && visible()) {
      draw();
    }
  });
  document.addEventListener("visibilitychange", tick);

  start();
})();
