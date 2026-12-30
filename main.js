"use strict";

const WORLD_W = 1000;
const WORLD_H = 600;
const MIN_SIZE = 10;
const MAX_SIZE = 120;

// key, name, image, pixels to trim off the source edge (some files have a pale border)
const BLOCKS = [
  { key: "g", name: "Grass", src: "ground.png", trim: [3, 12, 835, 835] },
  { key: "w", name: "Brick", src: "wall.jpg" },
  { key: "l", name: "Leaves", src: "light_green.png" },
  { key: "t", name: "Trunk", src: "trunk.jpg" },
  { key: "r", name: "Redrock", src: "roof.jpg" },
  { key: "y", name: "Yellow", src: "yellow_wall.png" },
  { key: "d", name: "Hedge", src: "dark_green.png" },
  { key: "u", name: "Amber", src: "unique.png", trim: [6, 6, 293, 297] },
  { key: "c", name: "Stone", src: "cloud.jpg" }
];

const canvas = document.getElementById("myCanvas");
const ctx = canvas.getContext("2d");
const stage = document.getElementById("stage");
const undoBtn = document.getElementById("undo");
const clearBtn = document.getElementById("clear");
const smallerBtn = document.getElementById("smaller");
const biggerBtn = document.getElementById("bigger");

let size = 30;
let player = { x: 30, y: 60 };
let facing = 1;
let placed = [];
const history = [];
const view = { w: 0, h: 0, scale: 1, x: 0, y: 0 };
let queued = false;
let drag = null;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* Textures are pre-scaled once so redraws stay cheap. */
BLOCKS.forEach(block => {
  block.tile = document.createElement("canvas");
  block.tile.width = block.tile.height = MAX_SIZE;
  const tctx = block.tile.getContext("2d");
  tctx.fillStyle = "#8a8578";
  tctx.fillRect(0, 0, MAX_SIZE, MAX_SIZE);

  const button = document.createElement("button");
  button.type = "button";
  button.title = `${block.name} (${block.key.toUpperCase()})`;
  button.setAttribute("aria-label", `Place ${block.name}, key ${block.key.toUpperCase()}`);
  const swatch = document.createElement("canvas");
  swatch.width = swatch.height = 56;
  const label = document.createElement("span");
  label.textContent = block.name;
  const kbd = document.createElement("kbd");
  kbd.textContent = block.key.toUpperCase();
  button.append(swatch, label, kbd);
  button.addEventListener("click", () => place(block));
  document.getElementById("palette").append(button);

  const img = new Image();
  img.onload = () => {
    const [sx, sy, sw, sh] = block.trim || [0, 0, img.naturalWidth, img.naturalHeight];
    tctx.imageSmoothingEnabled = false;
    tctx.drawImage(img, sx, sy, sw, sh, 0, 0, MAX_SIZE, MAX_SIZE);
    swatch.getContext("2d").drawImage(block.tile, 0, 0, 56, 56);
    draw();
  };
  img.src = block.src;
});

/* ---------- actions ---------- */

function movePlayer(x, y) {
  player.x = clamp(x, 0, WORLD_W - size);
  player.y = clamp(y, 0, WORLD_H - size);
  draw();
}

function step(dir) {
  if (dir === "left") facing = -1;
  if (dir === "right") facing = 1;
  const dx = dir === "left" ? -size : dir === "right" ? size : 0;
  const dy = dir === "up" ? -size : dir === "down" ? size : 0;
  movePlayer(player.x + dx, player.y + dy);
}

function snapshot() {
  history.push(placed.map(b => ({ ...b })));
  if (history.length > 100) history.shift();
}

function place(block) {
  const top = placed[placed.length - 1];
  // Holding a key must not stack hundreds of identical blocks.
  if (top && top.block === block && top.x === player.x && top.y === player.y && top.size === size) return;
  snapshot();
  placed.push({ block, x: player.x, y: player.y, size });
  refreshTools();
  draw();
}

function resize(delta) {
  size = clamp(size + delta, MIN_SIZE, MAX_SIZE);
  document.getElementById("current_width").textContent = size;
  document.getElementById("current_height").textContent = size;
  smallerBtn.disabled = size === MIN_SIZE;
  biggerBtn.disabled = size === MAX_SIZE;
  movePlayer(player.x, player.y);
}

function refreshTools() {
  undoBtn.disabled = history.length === 0;
  clearBtn.disabled = placed.length === 0;
}

/* ---------- drawing ---------- */

function layout() {
  const rect = stage.getBoundingClientRect();
  view.w = canvas.clientWidth || rect.width;
  view.h = canvas.clientHeight || rect.height;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(view.w * dpr);
  canvas.height = Math.round(view.h * dpr);
  // Show the whole world when there is room, otherwise keep blocks finger-sized and pan.
  view.scale = clamp(Math.min(view.w / WORLD_W, view.h / WORLD_H), 1, 2);
  draw();
}

function follow(pos, viewLen, worldLen) {
  if (worldLen <= viewLen) return (worldLen - viewLen) / 2;
  return clamp(pos - viewLen / 2, 0, worldLen - viewLen);
}

function draw() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(render);
}

function render() {
  queued = false;
  if (!view.w) return;
  const css = getComputedStyle(document.documentElement);
  const color = name => css.getPropertyValue(name).trim();
  const k = canvas.width / view.w;

  if (!drag) {
    view.x = follow(player.x + size / 2, view.w / view.scale, WORLD_W);
    view.y = follow(player.y + size / 2, view.h / view.scale, WORLD_H);
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = color("--paper");
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(k * view.scale, 0, 0, k * view.scale, -view.x * view.scale * k, -view.y * view.scale * k);
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = color("--sheet");
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  const gap = Math.max(size, 20);
  ctx.beginPath();
  for (let x = 0; x <= WORLD_W; x += gap) { ctx.moveTo(x, 0); ctx.lineTo(x, WORLD_H); }
  for (let y = 0; y <= WORLD_H; y += gap) { ctx.moveTo(0, y); ctx.lineTo(WORLD_W, y); }
  ctx.strokeStyle = color("--grid");
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = color("--edge");
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, WORLD_W, WORLD_H);

  for (const b of placed) ctx.drawImage(b.block.tile, b.x, b.y, b.size, b.size);

  drawBuilder();

  // Outline of the cell the next block goes into.
  ctx.lineWidth = 2;
  ctx.strokeStyle = color("--accent");
  ctx.strokeRect(player.x + 1, player.y + 1, size - 2, size - 2);
}

/* The builder is drawn in code on an 8 x 13 pixel grid, standing on the current cell. */
function drawBuilder() {
  const u = clamp(size * 1.8, 40, 110) / 13;
  const left = player.x + size / 2 - 4 * u;
  const top = Math.max(0, player.y + size - 13 * u);
  const px = (x, y, w, h, fill) => {
    ctx.fillStyle = fill;
    ctx.fillRect(left + (facing > 0 ? x : 8 - x - w) * u, top + y * u, w * u + 0.4, h * u + 0.4);
  };
  ctx.globalAlpha = 0.92;
  px(1, 0, 6, 2, "#e0a21f"); // hard hat
  px(0, 2, 8, 1, "#e0a21f");
  px(1, 3, 6, 3, "#c68a62"); // face
  px(5, 4, 1, 1, "#232820");
  px(1, 6, 6, 4, "#2f6d73"); // overalls
  px(0, 6, 1, 3, "#c68a62");
  px(7, 6, 1, 3, "#c68a62");
  px(2, 6, 1, 2, "#e0a21f");
  px(5, 6, 1, 2, "#e0a21f");
  px(1, 10, 2, 2, "#3b4038"); // legs
  px(5, 10, 2, 2, "#3b4038");
  px(1, 12, 3, 1, "#232820"); // boots
  px(5, 12, 3, 1, "#232820");
  ctx.globalAlpha = 1;
}

/* ---------- input ---------- */

const ARROWS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

window.addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; // leave browser shortcuts alone
  if (ARROWS[e.key]) {
    e.preventDefault();
    step(ARROWS[e.key]);
    return;
  }
  const key = e.key.toLowerCase();
  if (e.shiftKey && key === "p") return resize(10);
  if (e.shiftKey && key === "m") return resize(-10);
  const block = BLOCKS.find(b => b.key === key);
  if (block) place(block);
});

// D-pad: one step per press, repeating while held.
let repeatTimer = 0;
let held = null;
function release() {
  clearTimeout(repeatTimer);
  if (held) held.classList.remove("is-down");
  held = null;
}
document.querySelectorAll("[data-dir]").forEach(button => {
  button.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    release();
    held = button;
    button.classList.add("is-down");
    step(button.dataset.dir);
    const again = () => { step(button.dataset.dir); repeatTimer = setTimeout(again, 110); };
    repeatTimer = setTimeout(again, 350);
  });
  ["pointerup", "pointercancel", "pointerleave", "lostpointercapture"].forEach(type => button.addEventListener(type, release));
  button.addEventListener("click", e => { if (e.detail === 0) step(button.dataset.dir); }); // keyboard activation
  button.addEventListener("contextmenu", e => e.preventDefault());
});
window.addEventListener("blur", release);

smallerBtn.addEventListener("click", () => resize(-10));
biggerBtn.addEventListener("click", () => resize(10));

undoBtn.addEventListener("click", () => {
  if (!history.length) return;
  placed = history.pop();
  refreshTools();
  draw();
});

let clearTimer = 0;
function disarmClear() {
  clearTimeout(clearTimer);
  clearBtn.classList.remove("arm");
  clearBtn.textContent = "Clear";
}
clearBtn.addEventListener("click", () => {
  if (!clearBtn.classList.contains("arm")) {
    clearBtn.classList.add("arm");
    clearBtn.textContent = "Sure?";
    clearTimer = setTimeout(disarmClear, 3000);
    return;
  }
  disarmClear();
  snapshot();
  placed = [];
  refreshTools();
  draw();
});

// Tap the area to jump there; drag a block to move it.
function toWorld(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / view.scale + view.x, y: (e.clientY - r.top) / view.scale + view.y };
}
canvas.addEventListener("pointerdown", e => {
  if (e.button !== 0 || drag) return;
  const p = toWorld(e);
  let index = -1;
  for (let i = placed.length - 1; i >= 0; i--) {
    const b = placed[i];
    if (p.x >= b.x && p.x < b.x + b.size && p.y >= b.y && p.y < b.y + b.size) { index = i; break; }
  }
  drag = { id: e.pointerId, index, start: p, moved: false, origin: index < 0 ? null : { ...placed[index] } };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", e => {
  if (!drag || e.pointerId !== drag.id) return;
  const p = toWorld(e);
  if (!drag.moved && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) * view.scale < 8) return;
  if (!drag.moved && drag.index >= 0) { snapshot(); refreshTools(); }
  drag.moved = true;
  if (drag.index < 0) return;
  const b = placed[drag.index];
  b.x = clamp(drag.origin.x + p.x - drag.start.x, 0, WORLD_W - b.size);
  b.y = clamp(drag.origin.y + p.y - drag.start.y, 0, WORLD_H - b.size);
  draw();
});
function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const done = drag;
  drag = null;
  if (e.type === "pointerup" && !done.moved) {
    const p = toWorld(e);
    if (p.x >= 0 && p.y >= 0 && p.x < WORLD_W && p.y < WORLD_H) {
      movePlayer(Math.floor(p.x / size) * size, Math.floor(p.y / size) * size);
    }
  }
  draw();
}
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);

new ResizeObserver(layout).observe(stage);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", draw);
resize(0);
