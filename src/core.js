"use strict";
/* ===================== helpers ===================== */
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "html") e.innerHTML = v;
    else if (k === "style") e.style.cssText = v;
    else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    e.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
  return e;
}
function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const pickOne = a => a[Math.floor(Math.random() * a.length)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const CHEERS = ["Yes!", "Nice!", "Great job!", "Awesome!", "You got it!", "Boom!", "Correct!"];

/* ===================== storage ===================== */
const Store = {
  key: "devopsquest.v1",
  data: null,
  fresh() { return { levels: {}, xp: 0, sound: true, gear: "none", rewards: {}, ach: {}, name: "", streak: 0, lastDay: "", openAll: {}, pg: { route: "render", done: {}, peek: {}, bonus: {} }, lastTrack: "" }; },
  load() {
    try {
      const d = JSON.parse(localStorage.getItem(this.key) || "null");
      this.data = this.fresh();
      if (d && typeof d === "object") Object.assign(this.data, d);
      this.data.pg = Object.assign(this.fresh().pg, this.data.pg || {});
    } catch (e) { this.data = this.data || this.fresh(); /* storage blocked: play without saving */ }
  },
  save() { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) {} },
  reset() { const s = this.data.sound; this.data = this.fresh(); this.data.sound = s; this.save(); }
};

/* ===================== sound ===================== */
const Sfx = {
  ctx: null,
  tunes: {
    good: [[660, .08], [990, .14]],
    bad: [[240, .14], [170, .22]],
    click: [[540, .04]],
    pop: [[700, .05], [1050, .07]],
    win: [[523, .1], [659, .1], [784, .1], [1047, .3]],
    lose: [[392, .18], [311, .18], [233, .35]],
    hit: [[180, .06], [900, .08]]
  },
  play(kind) {
    if (!Store.data.sound) return;
    try {
      this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
      const c = this.ctx; if (c.state === "suspended") c.resume();
      let t = c.currentTime;
      const harsh = kind === "bad" || kind === "lose";
      for (const [f, d] of this.tunes[kind] || []) {
        const o = c.createOscillator(), g = c.createGain();
        o.type = harsh ? "square" : "triangle";
        o.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(harsh ? .05 : .16, t);
        g.gain.exponentialRampToValueAtTime(.0001, t + d);
        o.connect(g).connect(c.destination);
        o.start(t); o.stop(t + d + .02);
        t += d * .85;
      }
    } catch (e) {}
  }
};

/* ===================== Pip the robot ===================== */
const PIP_MOUTH = {
  normal: "M50 70 Q60 78 70 70",
  happy: "M46 67 Q60 86 74 67",
  sad: "M50 78 Q60 68 70 78",
  think: "M53 72 L67 72"
};
// Accessories Pip can wear (unlocked as rewards). Drawn on top of the head, inside the bobbing group.
const GEAR = {
  none: { name: "No hat", icon: "🤖", svg: "" },
  hardhat: { name: "Builder's hard hat", icon: "⛑️", svg: `<path d="M20 36 Q20 4 60 4 Q100 4 100 36Z" fill="#ffd447" stroke="#1f2547" stroke-width="3.5"/><path d="M60 4 V36" stroke="#1f2547" stroke-width="3"/><rect x="10" y="32" width="100" height="9" rx="4.5" fill="#ffc21a" stroke="#1f2547" stroke-width="3.5"/><circle cx="60" cy="19" r="6" fill="#fff6c2" stroke="#1f2547" stroke-width="2.5"/>` },
  captain: { name: "Harbor captain's cap", icon: "⚓", svg: `<path d="M22 32 Q20 6 60 6 Q100 6 98 32Z" fill="#fff" stroke="#1f2547" stroke-width="3.5"/><rect x="20" y="24" width="80" height="11" rx="3" fill="#1f2547"/><path d="M28 34 Q60 48 92 34Z" fill="#1f2547"/><text x="60" y="22" text-anchor="middle" font-size="15">⚓</text>` },
  crown: { name: "Pro crown", icon: "👑", svg: `<path d="M26 32 L30 2 L45 18 L60 -4 L75 18 L90 2 L94 32Z" fill="#ffd447" stroke="#1f2547" stroke-width="3.5" stroke-linejoin="round"/><circle cx="60" cy="22" r="5" fill="#ff5c7a" stroke="#1f2547" stroke-width="2"/><circle cx="40" cy="25" r="3.5" fill="#3fd6a8" stroke="#1f2547" stroke-width="2"/><circle cx="80" cy="25" r="3.5" fill="#8fdcff" stroke="#1f2547" stroke-width="2"/>` },
  headset: { name: "On-call headset", icon: "🎧", svg: `<path d="M14 56 Q14 2 60 2 Q106 2 106 56" stroke="#1f2547" stroke-width="7" fill="none" stroke-linecap="round"/><rect x="2" y="44" width="18" height="28" rx="8" fill="#ff7a6b" stroke="#1f2547" stroke-width="3"/><rect x="100" y="44" width="18" height="28" rx="8" fill="#ff7a6b" stroke="#1f2547" stroke-width="3"/><path d="M108 70 Q106 92 80 90" stroke="#1f2547" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="78" cy="90" r="5" fill="#1f2547"/>` },
  shades: { name: "SRE sunglasses", icon: "😎", svg: `<rect x="28" y="46" width="28" height="17" rx="7" fill="#1f2547"/><rect x="64" y="46" width="28" height="17" rx="7" fill="#1f2547"/><path d="M56 52 H64" stroke="#1f2547" stroke-width="4"/><path d="M33 50 L40 50" stroke="#8fdcff" stroke-width="3" stroke-linecap="round"/><path d="M69 50 L76 50" stroke="#8fdcff" stroke-width="3" stroke-linecap="round"/>` }
};
function pipSVG(gear) {
  const g = GEAR[gear ?? (Store.data && Store.data.gear)] || GEAR.none;
  return `<svg viewBox="0 0 120 132" aria-hidden="true"><g class="pip-bob">
  <rect x="34" y="96" width="14" height="18" rx="5" fill="#6d50e6" stroke="#1f2547" stroke-width="3"/>
  <rect x="72" y="96" width="14" height="18" rx="5" fill="#6d50e6" stroke="#1f2547" stroke-width="3"/>
  <rect x="6" y="52" width="12" height="26" rx="6" fill="#6d50e6" stroke="#1f2547" stroke-width="3"/>
  <rect x="102" y="52" width="12" height="26" rx="6" fill="#6d50e6" stroke="#1f2547" stroke-width="3"/>
  <line x1="60" y1="24" x2="60" y2="9" stroke="#1f2547" stroke-width="4" stroke-linecap="round"/>
  <circle class="pip-bulb" cx="60" cy="9" r="7" fill="#ffd447" stroke="#1f2547" stroke-width="3"/>
  <rect x="14" y="22" width="92" height="80" rx="30" fill="#8a6cff" stroke="#1f2547" stroke-width="4"/>
  <path d="M26 34 Q40 26 56 28" stroke="#b9a8ff" stroke-width="4" fill="none" stroke-linecap="round"/>
  <rect x="25" y="36" width="70" height="48" rx="18" fill="#e9fbff" stroke="#1f2547" stroke-width="3"/>
  <g class="pip-eyes"><ellipse cx="46" cy="56" rx="6" ry="8" fill="#1f2547"/><ellipse cx="74" cy="56" rx="6" ry="8" fill="#1f2547"/>
  <circle cx="48" cy="53" r="2" fill="#fff"/><circle cx="76" cy="53" r="2" fill="#fff"/></g>
  <circle cx="35" cy="71" r="4.5" fill="#ff9fb0" opacity=".85"/><circle cx="85" cy="71" r="4.5" fill="#ff9fb0" opacity=".85"/>
  <path class="pip-mouth" d="${PIP_MOUTH.normal}" stroke="#1f2547" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  ${g.svg}</g><ellipse cx="60" cy="126" rx="32" ry="5" fill="#1f2547" opacity=".15"/></svg>`;
}
function setPipMood(el, mood) {
  el.classList.remove("happy", "sad", "think", "normal");
  void el.offsetWidth; // restart animation
  el.classList.add(mood);
  const m = el.querySelector(".pip-mouth");
  if (m) m.setAttribute("d", PIP_MOUTH[mood] || PIP_MOUTH.normal);
}
const Guide = {
  init() {
    this.pip = $("#guide .pip"); this.bubble = $("#guide .bubble");
    this.pip.innerHTML = pipSVG();
  },
  say(text, mood = "normal") {
    this.bubble.className = "bubble " + mood;
    this.bubble.innerHTML = text;
    void this.bubble.offsetWidth;
    this.bubble.classList.add("talk");
    setPipMood(this.pip, mood);
  }
};

/* ===================== confetti & toast ===================== */
const Confetti = {
  fire() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const c = $("#confetti"), x = c.getContext("2d");
    c.width = innerWidth; c.height = innerHeight;
    const cols = ["#ffd447", "#ff7a6b", "#8a6cff", "#3fd6a8", "#8fdcff", "#ffa3d4"];
    const parts = Array.from({ length: 150 }, () => ({
      x: innerWidth / 2 + (Math.random() - .5) * 240, y: innerHeight * .4,
      vx: (Math.random() - .5) * 16, vy: -Math.random() * 15 - 5,
      r: Math.random() * 7 + 5, c: pickOne(cols), a: Math.random() * 6, va: (Math.random() - .5) * .35
    }));
    let t = 0;
    const step = () => {
      x.clearRect(0, 0, c.width, c.height);
      for (const p of parts) {
        p.vy += .34; p.x += p.vx; p.y += p.vy; p.vx *= .99; p.a += p.va;
        x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c;
        x.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); x.restore();
      }
      if (++t < 170) requestAnimationFrame(step); else x.clearRect(0, 0, c.width, c.height);
    };
    step();
  }
};
let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  t.style.animation = "none"; void t.offsetWidth; t.style.animation = "";
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2600);
}
