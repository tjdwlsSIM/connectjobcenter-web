/* Web port of 커넥트직무교구 (Unity 2021.2). Engine: a tiny Unity-UI runtime driven by the original scene data.
   Game scripts below (IntroManager, GreenManager, P_BallController, BlackManager, BallController, Loading, Test)
   are line-by-line ports of the original C# (decompiled IL). */
{
'use strict';
const stage = document.getElementById('stage');
/* ---- adaptive screen: keep the original 1920x1080 layout, scale it to the window.
   On a portrait phone the stage is turned 90 degrees so the game still fills the screen. ---- */
const VIEW = { s: 1, rot: false };
function viewSize() { const vv = window.visualViewport; return vv ? [vv.width, vv.height] : [innerWidth, innerHeight]; }
const TOUCH = matchMedia('(pointer: coarse)').matches;
// phones/tablets: use the real device orientation (not the view size, which the on-screen keyboard changes)
function devicePortrait(W, H) {
  if (TOUCH) {
    const t = screen.orientation && screen.orientation.type;
    if (t) return t.startsWith('portrait');
    if (typeof window.orientation === 'number') return window.orientation % 180 === 0;
  }
  return H > W * 1.05;
}
function fit() {
  const [W, H] = viewSize();
  // while typing an angle the phone keyboard shrinks the view height: keep the current orientation
  const typing = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('angle-input');
  const rot = typing && VIEW.s ? VIEW.rot : devicePortrait(W, H);
  const s = rot ? Math.min(H / 1920, W / 1080) : Math.min(W / 1920, H / 1080);
  VIEW.s = s; VIEW.rot = rot;
  stage.style.transform = `translate(-50%,-50%) ${rot ? 'rotate(90deg) ' : ''}scale(${s})`;
}
new ResizeObserver(fit).observe(document.body); addEventListener('orientationchange', () => setTimeout(fit, 250));
if (window.visualViewport) visualViewport.addEventListener('resize', fit); if (screen.orientation) screen.orientation.addEventListener('change', () => setTimeout(fit, 100)); fit();
// screen (client) coordinates -> stage coordinates (1920x1080, y down), aware of the portrait rotation
function clientToStage(cx, cy) {
  const [W, H] = viewSize(); const ox = cx - W / 2, oy = cy - H / 2, s = VIEW.s;
  return VIEW.rot ? [960 + oy / s, 540 - ox / s] : [960 + ox / s, 540 + oy / s];
}
function stageRectOf(el) { const r = el.getBoundingClientRect(); const a = clientToStage(r.left, r.top), b = clientToStage(r.right, r.bottom); return { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) }; }

let DATA = null, ASSETS = null;
const SCENES = { Intro: 'level0', Green: 'level1', Black: 'level2', Loading: 'level3' };
const Time = { timeScale: 1, deltaTime: 0 };
let S = null;              // current scene runtime
const FONT = { 'Maplestory OTF Bold': '"Maplestory OTF Bold",sans-serif', 'NanumBarunGothicBold': '"NanumBarunGothicBold",sans-serif', 'Arial': 'Arial,"Malgun Gothic","Apple SD Gothic Neo",sans-serif' };
const BUILTIN_WHITE = new Set(['Background', 'UISprite', 'UIMask', 'Knob', 'InputFieldBackground', 'Checkmark', 'DropdownArrow']);

/* ---------------- audio ---------------- */
let MUTED = (() => { try { return localStorage.getItem('Muted') === '1'; } catch (e) { return false; } })();
const LIVE = new Set();
function setMuted(m) { MUTED = m; try { localStorage.setItem('Muted', m ? '1' : '0'); } catch (e) {} for (const a of Object.values(AUDIO)) a.muted = m; for (const a of LIVE) a.muted = m; }
const AUDIO = {};
const CLIP = { 'Beep': 'snd/beep.mp3', '123': 'snd/fire.mp3', '117801__zimbot__artillerytankfiresynthetic3': 'snd/hit.mp3', 'Blue Skies - Silent Partner': 'snd/bgm.mp3' };
function audioFor(src) { if (!AUDIO[src]) { const a = new Audio(src); a.preload = 'auto'; AUDIO[src] = a; } return AUDIO[src]; }
function playSource(c) {
  const src = CLIP[c.clip]; if (!src) return;
  try {
    if (c.loop) { const a = audioFor(src); a.loop = true; a.volume = c.volume; a.muted = MUTED; a.currentTime = 0; const p = a.play(); if (p) p.catch(() => {}); c._a = a; }
    else { const a = new Audio(src); a.volume = Math.min(1, c.volume); a.muted = MUTED; LIVE.add(a); a.onended = () => LIVE.delete(a); const p = a.play(); if (p) p.catch(() => {}); c._a = a; }
  } catch (e) {}
}
function stopSource(c) { if (c._a && c.loop) { c._a.pause(); } }

/* ---------------- helpers ---------------- */
const rgba = c => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${c[3]})`;
const isWhite = c => c[0] > .995 && c[1] > .995 && c[2] > .995;
function fmtF(v, d) { return (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); }
function fmt00(v) { const r = Math.sign(v) * Math.round(Math.abs(v)); const s = String(Math.abs(r)).padStart(2, '0'); return (r < 0 ? '-' : '') + s; }
function richToHtml(t) {
  const esc = t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/&lt;color=([#\w]+)&gt;/gi, '<span style="display:inline;color:$1">').replace(/&lt;\/color&gt;/gi, '</span>')
    .replace(/&lt;b&gt;/gi, '<b>').replace(/&lt;\/b&gt;/gi, '</b>').replace(/&lt;i&gt;/gi, '<i>').replace(/&lt;\/i&gt;/gi, '</i>')
    .replace(/&lt;size=(\d+)&gt;/gi, '<span style="display:inline;font-size:$1px">').replace(/&lt;\/size&gt;/gi, '</span>');
}

/* ---------------- Node (GameObject + RectTransform) ---------------- */
class Node {
  constructor(d, parent, scene) {
    this.d = d; this.name = d.name; this.parent = parent; this.scene = scene;
    this.activeSelf = !!d.active; this.isRect = d.rect;
    if (d.rect) { this.amin = [...d.amin]; this.amax = [...d.amax]; this.ap = [...d.ap]; this.sd = [...d.sd]; this.pivot = [...d.pivot]; }
    this.lp = [...d.lp]; this.ls = [...d.ls];
    const q = d.rot; this.rotz = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z)) * 180 / Math.PI;
    this.comps = {}; this.compList = [];
    for (const c0 of d.comps) { const c = JSON.parse(JSON.stringify(c0)); c.node = this; this.comps[c.type] = this.comps[c.type] || c; this.compList.push(c); scene.byComp.set(c.cid, c); }
    scene.byGo.set(d.go, this); scene.byTr.set(d.id, this); scene.all.push(this);
    this.el = document.createElement('div'); this.el.className = 'u'; this.el._node = this;
    this.w = 0; this.h = 0; this.x0 = 0; this.y0 = 0; this.pw = 0; this.ph = 0;
    this.makeGraphic();
    this.children = [];
    for (const cd of d.children) { const ch = new Node(cd, this, scene); this.children.push(ch); this.el.appendChild(ch.el); }
    if (this.comps.Mask && this.comps.Mask.enabled) this.el.style.overflow = 'hidden';
    // ScrollRect scrollbars use AutoHide in this project and the lists never overflow at start
    if (parent && parent.comps.ScrollRect && /^Scrollbar/.test(d.name)) this.activeSelf = false;
    // ScrollRect drives its Viewport (AutoHideAndExpandViewport): stored rect is zeroed, so stretch it to the scroll view
    if (parent && parent.comps.ScrollRect && d.name === 'Viewport' && this.isRect && this.amax[0] === this.amin[0]) { this.amin = [0, 0]; this.amax = [1, 1]; this.sd = [0, 0]; this.ap = [0, 0]; }
    if (this.comps.RectMask2D) this.el.style.overflow = 'hidden';
    this.el.style.display = this.activeSelf ? '' : 'none';
  }
  get activeInHierarchy() { let n = this; while (n) { if (!n.activeSelf) return false; n = n.parent; } return true; }
  makeGraphic() {
    const img = this.comps.Image, raw = this.comps.RawImage, txt = this.comps.Text;
    const gc = img || raw;
    if (gc && gc.enabled) {
      this.gfx = document.createElement('div'); this.gfx.className = 'g' + (gc.raycast ? ' r' : ''); this.gfx._node = this; this.el.appendChild(this.gfx);
      if (this.comps.Mask) this.maskHidden = true; // showMaskGraphic is off for every Mask in this project
      this.paint();
    }
    if (txt && txt.enabled) {
      this.tx = document.createElement('div'); this.tx.className = 't' + (txt.raycast ? ' r' : ''); this.tx._node = this; this.el.appendChild(this.tx);
      this.tspan = document.createElement('span'); this.tx.appendChild(this.tspan);
      this.styleText();
    }
  }
  paint() {
    const g = this.gfx; if (!g) return;
    const img = this.comps.Image, raw = this.comps.RawImage, gc = img || raw;
    const col = gc.color; let key = img ? img.sprite : raw.tex; const a = key ? ASSETS[key] : null;
    g.style.cssText = '';
    if (this.maskHidden) { g.style.opacity = 0; return; }
    const outline = this.comps.Outline;
    if (!a) { g.style.background = rgba(col); }
    else if (img && img.Type === 1 && BUILTIN_WHITE.has(a.name) && !isWhite(col)) {
      // Unity's built-in 9-sliced rounded rect, tinted
      g.style.background = rgba(col); g.style.borderRadius = a.name === 'UIMask' ? '3px' : '5px';
    } else {
      const url = `url("${a.file}")`;
      let size = '100% 100%', pos = 'center';
      if (img && img.PreserveAspect && img.Type === 0) size = 'contain';
      if (img && img.Type === 1 && a.border && a.border.some(v => v > 0)) {
        const [l, b, r, t] = a.border; const k = 100 / (a.ppu || 100) / (img.PixelsPerUnitMultiplier || 1);
        g.style.borderStyle = 'solid'; g.style.borderImageSource = url; g.style.borderImageSlice = `${t} ${r} ${b} ${l} fill`;
        g.style.borderWidth = `${t * k}px ${r * k}px ${b * k}px ${l * k}px`; g.style.borderImageWidth = `${t * k}px ${r * k}px ${b * k}px ${l * k}px`;
        g.style.opacity = col[3];
      } else if (isWhite(col)) {
        g.style.backgroundImage = url; g.style.backgroundSize = size; g.style.backgroundPosition = pos; g.style.opacity = col[3];
      } else {
        g.style.backgroundImage = url; g.style.backgroundColor = rgba([col[0], col[1], col[2], 1]); g.style.backgroundBlendMode = 'multiply';
        g.style.backgroundSize = size; g.style.backgroundPosition = pos;
        g.style.webkitMaskImage = g.style.maskImage = url; g.style.webkitMaskSize = g.style.maskSize = size; g.style.webkitMaskPosition = g.style.maskPosition = pos; g.style.webkitMaskRepeat = g.style.maskRepeat = 'no-repeat';
        g.style.opacity = col[3];
      }
      if (raw && raw.uv && (raw.uv.width < 0 || raw.uv.height < 0)) g.style.transform = `scale(${raw.uv.width < 0 ? -1 : 1},${raw.uv.height < 0 ? -1 : 1})`;
      if (img && img.Type === 3) this.applyFill();
    }
    if (outline && outline.enabled) { const oc = rgba(outline.color), dx = outline.dist[0], dy = outline.dist[1]; g.style.boxShadow = `${dx}px ${-dy}px 0 ${oc},${-dx}px ${dy}px 0 ${oc},${dx}px ${dy}px 0 ${oc},${-dx}px ${-dy}px 0 ${oc}`; }
  }
  applyFill() {
    const img = this.comps.Image, g = this.gfx, f = Math.max(0, Math.min(1, img.FillAmount));
    let clip = 'none';
    if (img.FillMethod === 0) clip = img.FillOrigin === 0 ? `inset(0 ${100 - f * 100}% 0 0)` : `inset(0 0 0 ${100 - f * 100}%)`;
    else if (img.FillMethod === 1) clip = img.FillOrigin === 0 ? `inset(${100 - f * 100}% 0 0 0)` : `inset(0 0 ${100 - f * 100}% 0)`;
    else if (img.FillMethod === 4 && f < 1) { const m = `conic-gradient(#000 ${f * 360}deg, transparent 0)`; g.style.webkitMaskImage = g.style.maskImage = m; }
    g.style.clipPath = clip;
  }
  setFill(v) { this.comps.Image.FillAmount = v; if (this.gfx) this.applyFill(); }
  styleText() {
    const t = this.comps.Text, el = this.tx;
    const al = t.Alignment, h = al % 3, v = Math.floor(al / 3);
    el.style.justifyContent = ['flex-start', 'center', 'flex-end'][h]; el.style.alignItems = ['flex-start', 'center', 'flex-end'][v];
    el.style.textAlign = ['left', 'center', 'right'][h];
    el.style.fontFamily = FONT[t.font] || FONT.Arial;
    el.style.fontWeight = (t.FontStyle & 1) ? '700' : '400'; el.style.fontStyle = (t.FontStyle & 2) ? 'italic' : 'normal';
    el.style.color = rgba(t.color);
    el.style.lineHeight = (1.16 * (t.LineSpacing || 1)).toFixed(3);
    el.style.whiteSpace = t.HorizontalOverflow === 1 ? 'pre' : 'pre-wrap';
    const o = this.comps.Outline; if (o && o.enabled) { const oc = rgba(o.color), dx = o.dist[0], dy = o.dist[1]; el.style.textShadow = `${dx}px ${-dy}px 0 ${oc},${-dx}px ${dy}px 0 ${oc},${dx}px ${dy}px 0 ${oc},${-dx}px ${-dy}px 0 ${oc}`; }
    const sh = this.comps.Shadow; if (sh && sh.enabled && !o) el.style.textShadow = `${sh.dist[0]}px ${-sh.dist[1]}px 0 ${rgba(sh.color)}`;
    this.setText(t.text);
  }
  setText(s) {
    const t = this.comps.Text; t.text = s == null ? '' : String(s);
    if (!this.tspan) return;
    if (t.RichText) this.tspan.innerHTML = richToHtml(t.text); else this.tspan.textContent = t.text;
    this.fitText();
  }
  fitText() {
    const t = this.comps.Text; if (!this.tspan) return;
    if (!t.BestFit) { this.tx.style.fontSize = t.FontSize + 'px'; return; }
    this._needFit = true; this.scene.fitQueue.add(this);
  }
  doFit() {
    this._needFit = false; const t = this.comps.Text;
    if (!this.activeInHierarchy || this.w <= 0 || this.h <= 0) { this._needFit = true; return; }
    let lo = t.MinSize, hi = t.MaxSize, best = lo; const el = this.tx, sp = this.tspan;
    const wrap = t.HorizontalOverflow !== 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1; el.style.fontSize = mid + 'px';
      const fits = sp.scrollHeight <= this.h + .5 && (sp.scrollWidth <= this.w + .5) && (!wrap || sp.getBoundingClientRect && true);
      if (fits && this.fitsWords(mid)) { best = mid; lo = mid + 1; } else hi = mid - 1;
    }
    el.style.fontSize = best + 'px';
  }
  fitsWords() { // Unity best-fit never breaks inside a word; make sure no line overflows horizontally
    const sp = this.tspan; return sp.scrollWidth <= this.w + .5;
  }
  /* ---- RectTransform layout (Unity rules) ---- */
  layout(W, H) {
    this.pw = W; this.ph = H;
    if (this.isRect) {
      const ax0 = this.amin[0] * W, ax1 = this.amax[0] * W, ay0 = this.amin[1] * H, ay1 = this.amax[1] * H;
      const x0 = ax0 + this.ap[0] - this.sd[0] * this.pivot[0], x1 = ax1 + this.ap[0] + this.sd[0] * (1 - this.pivot[0]);
      const y0 = ay0 + this.ap[1] - this.sd[1] * this.pivot[1], y1 = ay1 + this.ap[1] + this.sd[1] * (1 - this.pivot[1]);
      this.x0 = x0; this.y0 = y0; this.w = x1 - x0; this.h = y1 - y0;
    } else {
      const p = this.parent; const px = p && p.isRect ? p.pivot[0] * W : 0, py = p && p.isRect ? p.pivot[1] * H : 0;
      this.w = 0; this.h = 0; this.x0 = px + this.lp[0]; this.y0 = py + this.lp[1];
    }
    const s = this.el.style;
    s.left = this.x0 + 'px'; s.top = (H - this.y0 - this.h) + 'px'; s.width = Math.max(0, this.w) + 'px'; s.height = Math.max(0, this.h) + 'px';
    const pvx = this.isRect ? this.pivot[0] : 0, pvy = this.isRect ? this.pivot[1] : 0;
    if (this.ls[0] !== 1 || this.ls[1] !== 1 || Math.abs(this.rotz) > .01) {
      s.transformOrigin = `${pvx * 100}% ${(1 - pvy) * 100}%`; s.transform = `rotate(${-this.rotz}deg) scale(${this.ls[0]},${this.ls[1]})`;
    } else s.transform = '';
    this.layoutGroup();
    for (const c of this.children) c.layout(this.w, this.h);
    if (this.comps.Text && this.comps.Text.BestFit) this.scene.fitQueue.add(this);
  }
  relayout() { this.layout(this.pw, this.ph); }
  layoutGroup() {
    const hg = this.comps.HorizontalLayoutGroup, vg = this.comps.VerticalLayoutGroup, gg = this.comps.GridLayoutGroup;
    const kids = this.children.filter(c => c.activeSelf && c.isRect);
    if (hg && hg.enabled && kids.length) {
      const p = hg.Padding, sp = hg.Spacing, n = kids.length;
      const cw = (this.w - p.m_Left - p.m_Right - sp * (n - 1)) / n, ch = this.h - p.m_Top - p.m_Bottom;
      kids.forEach((k, i) => { k.amin = [0, 1]; k.amax = [0, 1]; k.sd = [cw, ch]; k.ap = [p.m_Left + i * (cw + sp) + cw * k.pivot[0], -p.m_Top - ch * (1 - k.pivot[1])]; });
    }
    if (vg && vg.enabled && kids.length) {
      const p = vg.Padding, sp = vg.Spacing, n = kids.length;
      const ch = (this.h - p.m_Top - p.m_Bottom - sp * (n - 1)) / n, cw = this.w - p.m_Left - p.m_Right;
      kids.forEach((k, i) => { k.amin = [0, 1]; k.amax = [0, 1]; k.sd = [cw, ch]; k.ap = [p.m_Left + cw * k.pivot[0], -p.m_Top - i * (ch + sp) - ch * (1 - k.pivot[1])]; });
    }
    if (gg && gg.enabled) {
      const cs = gg.CellSize, sp = gg.Spacing, p = gg.Padding;
      const cols = Math.max(1, Math.floor((this.w - p.m_Left - p.m_Right + sp.x) / (cs.x + sp.x)));
      const used = cols * cs.x + (cols - 1) * sp.x; const offx = p.m_Left + ((this.w - p.m_Left - p.m_Right) - used) * ([0, .5, 1][gg.ChildAlignment % 3]);
      kids.forEach((k, i) => { const cx = i % cols, cy = Math.floor(i / cols); k.amin = [0, 1]; k.amax = [0, 1]; k.sd = [cs.x, cs.y]; k.ap = [offx + cx * (cs.x + sp.x) + cs.x * k.pivot[0], -p.m_Top - cy * (cs.y + sp.y) - cs.y * (1 - k.pivot[1])]; });
      const f = this.comps.ContentSizeFitter;
      if (f && f.vfit === 2) { const rows = Math.ceil(kids.length / cols); const hgt = p.m_Top + p.m_Bottom + rows * cs.y + Math.max(0, rows - 1) * sp.y; if (Math.abs(this.sd[1] - hgt) > .01) { this.sd[1] = hgt; this.relayoutSelfOnly(); } }
    }
  }
  relayoutSelfOnly() {
    const W = this.pw, H = this.ph;
    const y0 = this.amin[1] * H + this.ap[1] - this.sd[1] * this.pivot[1], y1 = this.amax[1] * H + this.ap[1] + this.sd[1] * (1 - this.pivot[1]);
    this.y0 = y0; this.h = y1 - y0; this.el.style.top = (H - this.y0 - this.h) + 'px'; this.el.style.height = this.h + 'px';
  }
  /* ---- Unity API ---- */
  SetActive(v) {
    v = !!v; if (v === this.activeSelf) return; const wasActive = this.activeInHierarchy; this.activeSelf = v; this.el.style.display = v ? '' : 'none';
    if (this.parent && this.parent.comps.HorizontalLayoutGroup || this.parent && this.parent.comps.GridLayoutGroup) this.parent.relayout();
    else this.relayout();
    if (v && !wasActive && this.activeInHierarchy) this.scene.onEnable(this);
    if (!v && wasActive) this.scene.onDisable(this);
  }
  // pivot point in parent's rect space (y up, origin bottom-left of parent rect)
  pivotInParent() { return this.isRect ? [this.x0 + this.pivot[0] * this.w, this.y0 + this.pivot[1] * this.h] : [this.x0, this.y0]; }
  // map a point in this node's rect space to its root canvas space (origin = canvas centre)
  toCanvas(px, py) {
    let n = this, x = px, y = py;
    while (n) {
      const pv = n.isRect ? [n.pivot[0] * n.w, n.pivot[1] * n.h] : [0, 0];
      const pp = n.pivotInParent();
      x = pp[0] + (x - pv[0]) * n.ls[0]; y = pp[1] + (y - pv[1]) * n.ls[1];
      if (n.parent && n.parent.isCanvasRoot) { return [x - n.parent.cw / 2, y - n.parent.ch / 2]; }
      n = n.parent;
    }
    return [x, y];
  }
  get position() { const pv = this.isRect ? [this.pivot[0] * this.w, this.pivot[1] * this.h] : [0, 0]; const c = this.toCanvas(pv[0], pv[1]); return this.canvasToWorld(c); }
  canvasToWorld(c) { const r = this.root(); return r.worldSpace ? [c[0] + r.lp[0], c[1] + r.lp[1]] : [c[0] + S.cam[0], c[1] + S.cam[1]]; }
  root() { let n = this; while (n.parent) n = n.parent; return n; }
  set position(v) {
    // convert world -> parent rect space (scale chain assumed positive & unrotated as in this project)
    const r = this.root(); const c = r.worldSpace ? [v[0] - r.lp[0], v[1] - r.lp[1]] : [v[0] - S.cam[0], v[1] - S.cam[1]];
    const chain = []; let n = this.parent; while (n && !n.isCanvasRoot) { chain.unshift(n); n = n.parent; }
    let x = c[0] + (n ? n.cw / 2 : 0), y = c[1] + (n ? n.ch / 2 : 0);
    for (const a of chain) { const pp = a.pivotInParent(); const pv = a.isRect ? [a.pivot[0] * a.w, a.pivot[1] * a.h] : [0, 0]; x = (x - pp[0]) / a.ls[0] + pv[0]; y = (y - pp[1]) / a.ls[1] + pv[1]; }
    this.setPivotInParent(x, y);
  }
  setPivotInParent(x, y) {
    if (this.isRect) {
      const W = this.pw, H = this.ph;
      this.ap = [x - (this.amin[0] + (this.amax[0] - this.amin[0]) * this.pivot[0]) * W, y - (this.amin[1] + (this.amax[1] - this.amin[1]) * this.pivot[1]) * H];
    } else { const p = this.parent; this.lp = [x - (p && p.isRect ? p.pivot[0] * this.pw : 0), y - (p && p.isRect ? p.pivot[1] * this.ph : 0), this.lp[2]]; }
    this.relayout();
  }
  get localPosition() { const pp = this.pivotInParent(); const p = this.parent; const ox = p && p.isRect && !p.isCanvasRoot ? p.pivot[0] * this.pw : (p && p.isCanvasRoot ? p.cw / 2 : 0); const oy = p && p.isRect && !p.isCanvasRoot ? p.pivot[1] * this.ph : (p && p.isCanvasRoot ? p.ch / 2 : 0); return [pp[0] - ox, pp[1] - oy]; }
  set localPosition(v) { const p = this.parent; const ox = p && p.isCanvasRoot ? p.cw / 2 : (p && p.isRect ? p.pivot[0] * this.pw : 0); const oy = p && p.isCanvasRoot ? p.ch / 2 : (p && p.isRect ? p.pivot[1] * this.ph : 0); this.setPivotInParent(v[0] + ox, v[1] + oy); }
  get anchoredPosition() { return [...this.ap]; }
  set anchoredPosition(v) { this.ap = [v[0], v[1]]; this.relayout(); }
  set localScale(v) { this.ls = [v[0], v[1]]; this.relayout(); }
  find(name) { for (const c of this.children) { if (c.name === name) return c; } return null; }
}

/* ---------------- UI widgets ---------------- */
function sliderSet(c, v, notify = true) {
  v = Math.max(c.min, Math.min(c.max, v)); if (c.whole) v = Math.round(v);
  const changed = v !== c.value; c.value = v; sliderVisual(c);
  if (changed && notify) invoke(c.onChange, v);
}
function sliderVisual(c) {
  const norm = c.max > c.min ? (c.value - c.min) / (c.max - c.min) : 0;
  const fill = S.byTr.get(c.fill), handle = S.byTr.get(c.handle);
  // Slider drives these anchors (direction 0 = LeftToRight, 1 = RightToLeft); the stored values are zeroed
  const rev = c.dir === 1, a0 = rev ? 1 - norm : 0, a1 = rev ? 1 : norm, h = rev ? 1 - norm : norm;
  if (fill) { fill.amin = [a0, 0]; fill.amax = [a1, 1]; fill.relayout(); }
  if (handle) { handle.amin = [h, 0]; handle.amax = [h, 1]; handle.relayout(); }
}
// Same as UnityEngine.UI.Dropdown.Set(value, sendCallback): returns early only when the *requested* value equals the
// current one; otherwise it clamps, refreshes the caption and always invokes onValueChanged (even if the clamped value
// is unchanged). The original Green arrow keys depend on this: set_value(4) always re-selects "60".
function dropdownSet(c, v, notify = true, init = false) {
  v = v | 0;
  if (!init && v === c.value) return;
  c.value = Math.max(0, Math.min(c.options.length - 1, v));
  const cap = S.byComp.get(c.caption) || (S.byTr.get(c.caption) && S.byTr.get(c.caption).comps.Text);
  const capNode = cap ? cap.node : null; if (capNode) capNode.setText(c.options[c.value] || '');
  if (notify) invoke(c.onChange, c.value);
}
let openDD = null;
function dropdownOpen(c) {
  const dd = c.node; const tmpl = S.byTr.get(c.template) || S.byGo.get(c.template);
  if (!tmpl) return;
  dropdownClose();
  const content = findPath(tmpl, ['Viewport', 'Content']); const item = content.find('Item');
  const H = item.d.sd[1]; const n = c.options.length; const pad = content.d.sd[1] - H; // always measure from the original template, not the previous opening
  for (const x of content.children.filter(c => c._dd)) { x.el.remove(); S.all.splice(S.all.indexOf(x), 1); }
  content.children = content.children.filter(c => !c._dd);
  item.SetActive(false);
  const ch = n * H + pad;
  for (let i = 0; i < n; i++) {
    const cl = new Node(item.d, content, S); cl.activeSelf = true; cl.el.style.display = '';
    content.el.appendChild(cl.el); content.children.push(cl);
    cl.amin = [0, .5]; cl.amax = [1, .5]; cl.ap = [item.ap[0], ch / 2 - pad / 2 - H / 2 - i * H];
    const lab = cl.find('Item Label'); if (lab) lab.setText(c.options[i]);
    const chk = cl.find('Item Checkmark'); if (chk) chk.SetActive(i === c.value);
    cl._ddIndex = i; cl._dd = c;
  }
  content.amin = [0, 1]; content.amax = [1, 1]; content.sd = [content.sd[0], ch];
  tmpl.sd = [tmpl.sd[0], Math.min(tmpl.d.sd[1], ch)];
  const sb = tmpl.find('Scrollbar'); if (sb) sb.SetActive(ch > tmpl.d.sd[1]);
  tmpl.SetActive(true);
  const chain = []; let r = dd; while (r) { chain.push(r); if (r.parent && r.parent.isCanvasRoot) break; r = r.parent; }
  chain.forEach(x => x.el.style.zIndex = 50);
  r.parent.el.appendChild(blocker); blocker.style.zIndex = 40;
  tmpl.relayout(); content.relayout();
  const ctrl = ballCtrl(); if (ctrl instanceof BallController && ctrl.shotAngleDropdown === c) addAngleInput(tmpl, ctrl); // Black only
  openDD = { c, tmpl, chain };
  blocker.style.display = 'block';
}
/* Web addition: type any angle from 30 to 60 under the 30/45/60 list of the angle menu */
let lastPointerType = 'mouse', pointerIsDown = false;
addEventListener('pointerdown', () => { pointerIsDown = true; }, true);
addEventListener('pointerup', () => { pointerIsDown = false; }, true);
addEventListener('pointercancel', () => { pointerIsDown = false; }, true);
function addAngleInput(tmpl, ctrl) {
  const inp = document.createElement('input');
  inp.className = 'angle-input'; inp.type = 'text'; inp.inputMode = 'numeric'; inp.maxLength = 2; inp.autocomplete = 'off';
  inp.placeholder = '30~60'; inp.setAttribute('aria-label', '각도 직접 입력 (30~60)'); inp.enterKeyHint = 'done';
  inp.value = String(Math.round(ctrl.shotAngle));
  tmpl.el.appendChild(inp);
  const valid = () => { const v = parseInt(inp.value, 10); return v >= 30 && v <= 60 ? v : null; };
  inp._apply = () => { const v = valid(); if (v !== null && !ctrl.isShot) setAngleDirect(ctrl, v); };   // used when closing by an outside tap/click
  const apply = close => {
    if (valid() === null) { inp.classList.remove('bad'); void inp.offsetWidth; inp.classList.add('bad'); return false; }
    if (close) dropdownClose(); else inp._apply();
    return true;
  };
  // phone keyboards' "done" button only blurs the field: treat that like tapping outside
  inp.addEventListener('blur', () => { if (!pointerIsDown && !inp._closing && openDD && openDD.tmpl === tmpl) setTimeout(() => { if (!inp._closing && inp.isConnected) dropdownClose(); }, 0); });
  inp.addEventListener('input', () => { inp.value = inp.value.replace(/[^0-9]/g, '').slice(0, 2); inp.classList.remove('bad'); });
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); apply(true); } else if (e.key === 'Escape') { e.preventDefault(); dropdownClose(false); } });
  inp.addEventListener('keyup', e => e.stopPropagation());
  // touch: put the text cursor right after the number (browsers otherwise drop it where the finger landed / at the start)
  const caretEnd = () => { const n = inp.value.length; try { inp.setSelectionRange(n, n); } catch (e) {} };
  inp.addEventListener('focus', () => { if (lastPointerType !== 'mouse') { caretEnd(); setTimeout(caretEnd, 0); setTimeout(caretEnd, 80); } });
  inp.addEventListener('click', () => { if (lastPointerType !== 'mouse') caretEnd(); });
  if (lastPointerType === 'mouse') setTimeout(() => { inp.focus(); inp.select(); }, 0);
}
function dropdownClose(applyTyped = true) {
  if (!openDD) return; const { tmpl, chain } = openDD;
  const inp = tmpl.el.querySelector('.angle-input');
  if (inp) {
    inp._closing = true;
    if (applyTyped && inp._apply) inp._apply();             // clicking/tapping outside keeps the typed angle (no Enter needed)
    if (document.activeElement === inp) inp.blur();          // also hides the phone keyboard
    inp.remove();
  }
  tmpl.SetActive(false); chain.forEach(x => x.el.style.zIndex = '');
  openDD = null; blocker.style.display = 'none';
}
function findPath(n, path) { for (const p of path) { n = n && n.find(p); } return n; }


/* ScrollRect with AutoHideAndExpandViewport (both scroll views in this project) */
function updateScrollbars(contentNode) {
  const vp = contentNode.parent, sv = vp && vp.parent; if (!sv || !sv.comps.ScrollRect) return;
  const bar = sv.find('Scrollbar Vertical'); if (!bar) return;
  sv._scroll = { content: contentNode, vp, bar };
  (S.scrollViews || (S.scrollViews = new Set())).add(sv);
  const need = contentNode.h > vp.h + .5 && contentNode.h > sv.h;
  if (bar.sd[0] === 0 && bar.amin[0] === bar.amax[0] && bar.amin[1] === bar.amax[1]) { bar.amin = [1, 0]; bar.amax = [1, 1]; bar.pivot = [1, 1]; bar.sd = [20, 0]; bar.ap = [0, 0]; }
  if (need !== bar.activeSelf) {
    bar.SetActive(need);
    vp.sd = [need ? -bar.sd[0] : 0, 0]; vp.ap = [need ? -bar.sd[0] / 2 : 0, 0]; vp.relayout();
  }
  if (need) {
    const size = Math.min(1, vp.h / contentNode.h), range = contentNode.h - vp.h;
    // Unity's ScrollRect (Elastic, the default) pulls the content back inside its bounds
    if (contentNode.ap[1] > range || contentNode.ap[1] < 0) contentNode.anchoredPosition = [contentNode.ap[0], Math.max(0, Math.min(range, contentNode.ap[1]))];
    const v = range > 0 ? 1 - Math.max(0, Math.min(1, contentNode.ap[1] / range)) : 0;
    const handle = findPath(bar, ['Sliding Area', 'Handle']);
    if (handle) { handle.amin = [0, v * (1 - size)]; handle.amax = [1, v * (1 - size) + size]; handle.relayout(); }
  }
}

/* web: let the player scroll the record list back to the first shots (drag list / drag bar / wheel) */
function scrollRange(sv) { const { content, vp } = sv._scroll; return Math.max(0, content.h - vp.h); }
function scrollSet(sv, y) {
  const { content } = sv._scroll; y = Math.max(0, Math.min(scrollRange(sv), y));
  if (Math.abs(y - content.ap[1]) < .01) return; content.anchoredPosition = [content.ap[0], y]; updateScrollbars(content);
}
function scrollFromBar(drag, e) {      // move so the handle centre follows the pointer
  const sv = drag.sv, { content, vp, bar } = sv._scroll, range = scrollRange(sv); if (range <= 0) return;
  const r = stageRectOf(bar.el), size = Math.min(1, vp.h / content.h), track = (r.y1 - r.y0) * (1 - size); if (track <= 0) return;
  const p = stagePoint(e)[1] - r.y0 - (r.y1 - r.y0) * size / 2 - drag.grab;
  scrollSet(sv, Math.max(0, Math.min(1, p / track)) * range);
}
let dragScroll = null;
// the list rows are only partly hit-testable, so find the scroll view under the pointer by its rectangle
function scrollViewAt(e) {
  if (!S || !S.scrollViews) return null; const p = stagePoint(e);
  for (const sv of S.scrollViews) {
    if (!sv._scroll || sv._scroll.content.h <= sv._scroll.vp.h + .5 || !sv.el.isConnected || !sv.el.getClientRects().length) continue;
    let n = sv, vis = true; while (n) { if (!n.activeSelf) { vis = false; break; } n = n.parent; } if (!vis) continue;
    const r = stageRectOf(sv.el); if (p[0] >= r.x0 && p[0] <= r.x1 && p[1] >= r.y0 && p[1] <= r.y1) return sv;
  }
  return null;
}
stage.addEventListener('wheel', e => {
  let tg = uiTarget(e.target); if (!tg || tg.kind === 'scroll') { const sv = scrollViewAt(e); tg = sv ? { kind: 'scroll', n: sv } : null; } if (!tg || tg.kind !== 'scroll') return;
  e.preventDefault(); const k = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 400 : 1;
  scrollSet(tg.n, tg.n._scroll.content.ap[1] + e.deltaY * k * .6);
}, { passive: false });

/* ---------------- persistent calls (Button.onClick etc.) ---------------- */
function invoke(calls, dynArg) {
  for (const k of calls || []) {
    const arg = k.mode === 5 ? k.s : k.mode === 6 ? k.b : k.mode === 3 ? k.i : dynArg;
    if (k.t && k.t.startsWith('GO:')) { const go = S.all.find(n => n.name === k.t.slice(3)); if (k.m === 'SetActive' && go) go.SetActive(arg); continue; }
    if (k.t === 'AudioSource') { const src = S.all.find(n => n.comps.AudioSource && n.comps.AudioSource.clip === 'Beep'); if (src) playSource(src.comps.AudioSource); continue; }
    if (!k.m || !k.t) continue;   // Unity skips persistent calls whose target is missing (Green dropdowns point at nothing)
    for (const sc of S.scripts) { if (typeof sc[k.m] === 'function' && k.t === sc.constructor.name) { sc[k.m](arg); break; } }
  }
}

/* ---------------- pointer input (UI raycast via DOM) ---------------- */
const Input = { keys: new Set(), down: new Set(), up: new Set(), mouse: [0, 0], mDown: false, mUp: false, mHeld: false };
function stagePoint(e) { return clientToStage(e.clientX, e.clientY); }
let pressNode = null, dragSlider = null, hoverG = null, firePointer = null, aimPointer = null, fireStart = 0;
const LONG_PRESS_MS = 250;
const AIM = { on: false, ctrl: null };
function ballCtrl() { return S && S.scripts.find(x => x instanceof BallController || x instanceof P_BallController); }
// the visible tank of this scene (Black: Tank, Green: N_Tank or P_Tank), with a generous touch margin
function onTank(ctrl, p) {
  const tanks = ctrl instanceof P_BallController ? [ctrl.N_Tank, ctrl.P_Tank] : [S.scripts.find(x => x instanceof BlackManager)?.Tank];
  return tanks.some(t => { if (!t || !t.activeInHierarchy) return false; const r = stageRectOf(t.el); const m = 50; return p[0] > r.x0 - m && p[0] < r.x1 + m && p[1] > r.y0 - m && p[1] < r.y1 + m; });
}
// angle follows the finger direction from the cannon (30-60 deg, 1 deg steps)
function aimUpdate(e) {
  const c = AIM.ctrl; if (!c || c.isShot) return;
  const p = stagePoint(e), o = c.Bullet.position, ox = 960 + o[0] - S.cam[0], oy = 540 - (o[1] - S.cam[1]);
  const dx = p[0] - ox, dy = oy - p[1]; if (Math.hypot(dx, dy) < 60) return;
  setAngleDirect(c, Math.max(30, Math.min(60, Math.round(Math.atan2(dy, Math.max(1, dx)) * 180 / Math.PI))));
}
// same effect as the arrow keys in the original Update(), minus the Green dropdown quirk
function setAngleDirect(c, a) {
  if (a === c.shotAngle) return;
  c.shotAngle = a; const dd = c.shotAngleDropdown; dd.value = Math.min(4, dd.options.length - 1);
  c.shotAngleLable.setText(fmt00(a));
  if (c instanceof BallController) c.setGravity(a > 45 ? 40 + (a - 45) * .2 : 40);
}
// true when the pointer hit the game world (world-space canvas or empty stage), not an overlay UI, popup or menu
function isGameWorld(el) {
  if (!S || !S.scripts.some(x => x instanceof BallController || x instanceof P_BallController)) return false;
  if (el === stage || el === fxCanvas) return true;
  while (el && !el._node) el = el.parentElement;
  const n = el && el._node; if (!n) return false;
  const r = n.root(); return !!(r && r.worldSpace);
}
function uiTarget(el) {
  while (el && !el._node) el = el.parentElement;
  let n = el && el._node; // walk up nodes to find a handler
  while (n) {
    const b = n.comps.Button; if (b && b.enabled && b.interactable) return { kind: 'button', n, c: b };
    const d = n.comps.Dropdown; if (d && d.enabled) return { kind: 'dropdown', n, c: d };
    if (n._dd) return { kind: 'item', n };
    const s = n.comps.Slider; if (s && s.enabled && s.interactable) return { kind: 'slider', n, c: s };
    if (n.comps.ScrollRect && n._scroll && n._scroll.content.h > n._scroll.vp.h + .5) return { kind: 'scroll', n };
    if (n.comps.Toggle) return null;
    n = n.parent;
  }
  return null;
}
function sliderFromPointer(c, e) {
  const handle = S.byTr.get(c.handle); const area = handle ? handle.parent : c.node;
  const r = stageRectOf(area.el), p = stagePoint(e); let t = (p[0] - r.x0) / Math.max(1, r.x1 - r.x0);
  // flipped (negative x scale) parents
  let n = area, flip = 1; while (n) { if (n.ls[0] < 0) flip *= -1; n = n.parent; } if (flip < 0) t = 1 - t;
  sliderSet(c, c.min + Math.max(0, Math.min(1, t)) * (c.max - c.min));
}
stage.addEventListener('pointerdown', e => {
  lastPointerType = e.pointerType || 'mouse';
  if (e.target && e.target.tagName === 'INPUT') { unlockAudio(); return; }
  unlockAudio(); Input.mouse = stagePoint(e); Input.mDown = true; Input.mHeld = true;
  if (e.target === blocker) { dropdownClose(); return; }
  let tg = uiTarget(e.target);
  if (!tg || tg.kind === 'scroll') { const sv = scrollViewAt(e); if (sv) tg = { kind: 'scroll', n: sv }; else if (tg) tg = null; }
  if (tg && tg.kind === 'slider') { dragSlider = tg.c; sliderFromPointer(tg.c, e); stage.setPointerCapture(e.pointerId); return; }
  if (tg && tg.kind === 'scroll') {
    const sv = tg.n, bar = sv._scroll.bar;
    // the bar is thin (very thin on phones): accept touches a little to its left as "on the bar" too
    const br = stageRectOf(bar.el), sp = stagePoint(e), onBar = sp[0] >= br.x0 - 30 && sp[0] <= br.x1 + 10 && sp[1] >= br.y0 && sp[1] <= br.y1;
    dragScroll = { id: e.pointerId, sv, onBar, y0: stagePoint(e)[1], ap0: sv._scroll.content.ap[1], grab: 0 };
    if (onBar) {   // grabbed the handle: keep the grab offset; clicked the track: jump there
      const h = findPath(bar, ['Sliding Area', 'Handle']); const hr = h && stageRectOf(h.el), py = stagePoint(e)[1];
      if (hr && py >= hr.y0 && py <= hr.y1) dragScroll.grab = py - (hr.y0 + hr.y1) / 2; else scrollFromBar(dragScroll, e);
    }
    try { stage.setPointerCapture(e.pointerId); } catch (x) {}
    return;
  }
  if (!tg && aimPointer === null && firePointer === null && isGameWorld(e.target)) {
    const ctrl = ballCtrl();
    if (ctrl instanceof BallController && !ctrl.isShot && onTank(ctrl, stagePoint(e))) {   // Black only: touch the tank -> aim (Green keeps the original fixed angle)
      aimPointer = e.pointerId; try { stage.setPointerCapture(e.pointerId); } catch (x) {}
      AIM.on = true; AIM.ctrl = ctrl; aimUpdate(e); return;
    }
    firePointer = e.pointerId; fireStart = performance.now();          // elsewhere -> hold to charge
    try { stage.setPointerCapture(e.pointerId); } catch (x) {}
    if (!Input.keys.has(32)) { Input.keys.add(32); Input.down.add(32); }
    return;
  }
  pressNode = tg; if (tg && tg.c && tg.c.transition === 1) { const g = tg.n.gfx; if (g) g.classList.add('prs'); }
});
stage.addEventListener('pointermove', e => {
  Input.mouse = stagePoint(e); if (dragSlider) sliderFromPointer(dragSlider, e);
  if (dragScroll && e.pointerId === dragScroll.id) {
    if (dragScroll.onBar) scrollFromBar(dragScroll, e); else scrollSet(dragScroll.sv, dragScroll.ap0 - (stagePoint(e)[1] - dragScroll.y0));
    return;
  }
  if (aimPointer !== null && e.pointerId === aimPointer) { aimUpdate(e); return; }
  const tg = e.pointerType === 'mouse' ? uiTarget(e.target) : null; const g = tg && tg.kind === 'button' && tg.n.gfx;
  if (hoverG && hoverG !== g) hoverG.classList.remove('hov'); if (g) { g.classList.add('hov'); hoverG = g; } else hoverG = null;
  stage.style.cursor = tg ? 'pointer' : '';
});
function releaseFire(e) {
  if (aimPointer !== null && e.pointerId === aimPointer) { aimPointer = null; AIM.on = false; return true; }
  if (firePointer === null || e.pointerId !== firePointer) return false;
  firePointer = null; Input.keys.delete(32);
  if (performance.now() - fireStart < LONG_PRESS_MS) {                 // a quick tap does not fire: cancel the charge
    Input.down.delete(32); const c = ballCtrl();
    if (c && !c.isShot) { c.BulletFlag = false; sliderSet(c.PowerSlier, 0); c.PowerSlierText.setText('0'); }
  } else Input.up.add(32);
  return true;
}
stage.addEventListener('contextmenu', e => e.preventDefault()); // long-press menu on phones
['touchstart', 'touchmove', 'touchend'].forEach(t => stage.addEventListener(t, e => { if (e.target && e.target.tagName === 'INPUT') return; if (e.cancelable) e.preventDefault(); }, { passive: false }));
stage.addEventListener('pointercancel', e => { releaseFire(e); dragSlider = null; dragScroll = null; pressNode = null; });
stage.addEventListener('pointerup', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  Input.mouse = stagePoint(e); Input.mUp = true; Input.mHeld = false;
  if (dragScroll && e.pointerId === dragScroll.id) { dragScroll = null; return; }
  if (releaseFire(e)) return;
  if (dragSlider) { dragSlider = null; return; }
  document.querySelectorAll('.prs').forEach(x => x.classList.remove('prs'));
  const tg = uiTarget(e.target);
  if (pressNode && tg && tg.n === pressNode.n) {
    if (tg.kind === 'button') invoke(tg.c.onClick);
    else if (tg.kind === 'dropdown') { if (openDD && openDD.c === tg.c) dropdownClose(); else dropdownOpen(tg.c); }
    else if (tg.kind === 'item') { const c = tg.n._dd, i = tg.n._ddIndex; dropdownClose(false); dropdownSet(c, i); }
  }
  pressNode = null;
});
const KEYMAP = { ' ': 32, 'Escape': 27, 'Backspace': 8, 'ArrowUp': 273, 'ArrowDown': 274, 'F12': 293 };
function keyCode(e) {
  if (KEYMAP[e.key] != null) return KEYMAP[e.key];
  if (/^Digit\d$/.test(e.code)) return 48 + (+e.code[5]);
  if (/^Numpad\d$/.test(e.code)) return 256 + (+e.code[6]);
  if (e.key === 't' || e.key === 'T') return 293; // F12 is reserved by browsers; T does the same
  return null;
}
addEventListener('keydown', e => { if (e.target && e.target.tagName === 'INPUT') return; const k = keyCode(e); if (k == null) return; e.preventDefault(); unlockAudio(); if (!Input.keys.has(k)) { Input.keys.add(k); Input.down.add(k); } });
addEventListener('keyup', e => { if (e.target && e.target.tagName === 'INPUT') return; const k = keyCode(e); if (k == null) return; e.preventDefault(); Input.keys.delete(k); Input.up.add(k); });
const GetKeyDown = k => Input.down.has(k), GetKeyUp = k => Input.up.has(k);
let audioUnlocked = false;
function unlockAudio() { if (audioUnlocked) return; audioUnlocked = true; if (S && S.pendingAudio) { S.pendingAudio.forEach(playSource); S.pendingAudio = []; } }

/* ---------------- coroutines ---------------- */
function StartCoroutine(owner, gen) { const co = { g: gen, wait: 0, done: false }; S.cos.push(co); stepCo(co); return co; }
function stepCo(co) { if (co.done) return; const r = co.g.next(); if (r.done) { co.done = true; return; } co.wait = typeof r.value === 'number' ? r.value : 0; co.frame = typeof r.value !== 'number'; }
function StopCoroutine(co) { if (co) co.done = true; }

/* ---------------- effects for ParticleSystems (approximation) ---------------- */
const fxCanvas = document.createElement('canvas'); fxCanvas.id = 'fx'; fxCanvas.width = 1920; fxCanvas.height = 1080; const fx = fxCanvas.getContext('2d');
const orb = new Image(); orb.src = 'img/fx_orb.webp';
const parts = [];
function burst(wx, wy, n, scale) { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, sp = (80 + Math.random() * 420) * scale; parts.push({ x: wx, y: wy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 150 * scale, life: .5 + Math.random() * .6, max: 1.1, sz: (50 + Math.random() * 90) * scale }); } }
function fxUpdate(dt) {
  for (const n of S.all) {
    if (!n.comps.ParticleSystem || !n.activeInHierarchy) continue;
    const p = n.position;
    if (n.name === 'FireSpray') { n._t = (n._t || 0) + dt; if (n._t > .03) { n._t = 0; parts.push({ x: p[0], y: p[1], vx: 0, vy: 0, life: .45, max: .45, sz: 60 }); } }
  }
  for (const p of parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 200 * dt; }
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
  fx.clearRect(0, 0, 1920, 1080); fx.save(); fx.globalCompositeOperation = 'lighter';
  for (const p of parts) { const sx = 960 + p.x - S.cam[0], sy = 540 - (p.y - S.cam[1]); const z = p.sz * (1.4 - p.life / p.max * .6); fx.globalAlpha = Math.max(0, p.life / p.max); if (orb.complete) fx.drawImage(orb, sx - z / 2, sy - z / 2, z, z); }
  fx.restore();
  if (AIM.on && AIM.ctrl && !AIM.ctrl.isShot) {
    const o = AIM.ctrl.Bullet.position, ox = 960 + o[0] - S.cam[0], oy = 540 - (o[1] - S.cam[1]), r = AIM.ctrl.shotAngle * Math.PI / 180, L = 330;
    fx.save(); fx.lineWidth = 8; fx.lineCap = 'round'; fx.setLineDash([22, 18]); fx.strokeStyle = 'rgba(255,255,255,.85)'; fx.shadowColor = 'rgba(0,0,0,.5)'; fx.shadowBlur = 6;
    fx.beginPath(); fx.moveTo(ox, oy); fx.lineTo(ox + Math.cos(r) * L, oy - Math.sin(r) * L); fx.stroke(); fx.setLineDash([]);
    fx.font = '64px "Maplestory OTF Bold", sans-serif'; fx.textAlign = 'left'; fx.textBaseline = 'middle'; fx.lineWidth = 10; fx.strokeStyle = 'rgba(0,0,0,.6)';
    const tx = ox + Math.cos(r) * (L + 30), ty = oy - Math.sin(r) * (L + 30); fx.strokeText(AIM.ctrl.shotAngle + '˚', tx, ty); fx.fillStyle = '#fff'; fx.fillText(AIM.ctrl.shotAngle + '˚', tx, ty);
    fx.restore();
  }
}

/* ---------------- scene loading ---------------- */
const blocker = document.createElement('div'); blocker.id = 'blocker';
function LoadScene(name) { S && (S.dead = true); stopAll(); setTimeout(() => buildScene(SCENES[name]), 0); }
function stopAll() { Object.values(AUDIO).forEach(a => { try { a.pause(); } catch (e) {} }); parts.length = 0; }
function buildScene(level) {
  openDD = null; blocker.style.display = 'none';
  [...stage.querySelectorAll('.layer,#fx,#blocker')].forEach(x => x.remove());
  S = { level, byGo: new Map(), byTr: new Map(), byComp: new Map(), all: [], scripts: [], cos: [], fitQueue: new Set(), cam: [0, 0], camNode: null, pendingAudio: [], bodies: [], onEnable: onEnableHook, onDisable: onDisableHook };
  const roots = DATA.scenes[level].map(d => new Node(d, null, S));
  S.roots = roots;
  const cam = roots.find(r => r.comps.Camera); if (cam) { S.camNode = cam; S.cam = [cam.lp[0], cam.lp[1]]; stage.style.background = rgba([...cam.comps.Camera.bg.slice(0, 3), 1]); }
  // canvases, ordered by sortingOrder then hierarchy
  const canv = roots.filter(r => r.comps.Canvas).sort((a, b) => (a.comps.Canvas.sortingOrder || 0) - (b.comps.Canvas.sortingOrder || 0));
  let fxAdded = false;
  for (const r of canv) {
    const layer = document.createElement('div'); layer.className = 'layer';
    r.isCanvasRoot = true; r.worldSpace = r.comps.Canvas.renderMode === 2;
    if (r.worldSpace) { r.cw = r.sd[0]; r.ch = r.sd[1]; } else { r.cw = 1920; r.ch = 1080; }
    r.el.style.cssText = `position:absolute;left:0;top:0;width:${r.cw}px;height:${r.ch}px;display:${r.activeSelf ? '' : 'none'}`;
    r.w = r.cw; r.h = r.ch; r.x0 = 0; r.y0 = 0;
    layer.appendChild(r.el); stage.appendChild(layer); r.layer = layer;
    for (const c of r.children) c.layout(r.cw, r.ch);
    if (r.worldSpace && !fxAdded) { stage.appendChild(fxCanvas); fxAdded = true; }
  }
  if (!fxAdded) stage.appendChild(fxCanvas);
  // physics bodies
  for (const n of S.all) if (n.comps.Rigidbody2D) S.bodies.push({ n, rb: n.comps.Rigidbody2D, vel: [0, 0], box: n.comps.BoxCollider2D });
  // initial widget visuals
  for (const n of S.all) { if (n.comps.Slider) sliderVisual(n.comps.Slider); if (n.comps.Dropdown) dropdownSet(n.comps.Dropdown, n.comps.Dropdown.value, false, true); }
  // scripts
  for (const n of S.all) for (const c of n.compList) { const K = SCRIPTS[c.type]; if (K) { const s = new K(n, c.fields || {}); s.node = n; S.scripts.push(s); c.instance = s; } }
  for (const s of S.scripts) s.Awake && s.Awake();
  for (const n of S.all) if (n.activeInHierarchy && n.comps.AudioSource && n.comps.AudioSource.playOnAwake) { if (audioUnlocked) playSource(n.comps.AudioSource); else S.pendingAudio.push(n.comps.AudioSource); }
  for (const s of S.scripts) s.Start && s.Start();
  applyCamera();
}
function onEnableHook(n) {
  // GameObject activated: play-on-awake audio, particle bursts
  const walk = m => { if (!m.activeSelf) return; const a = m.comps.AudioSource; if (a && a.playOnAwake) playSource(a); if (m === n && m.comps.ParticleSystem && m.name !== 'FireSpray') { const p = m.position; const big = /Impact/.test(m.name); burst(p[0], p[1], big ? 40 : 26, big ? 1.6 : 1); } m.children.forEach(walk); };
  walk(n);
}
function onDisableHook(n) { const walk = m => { const a = m.comps.AudioSource; if (a) stopSource(a); m.children.forEach(walk); }; walk(n); }
function applyCamera() {
  if (!S) return;
  for (const r of S.roots) if (r.isCanvasRoot && r.worldSpace) r.layer.style.transform = `translate(${-(S.cam[0] - r.lp[0])}px,${S.cam[1] - r.lp[1]}px)`;
}
const Camera = { get position() { return [...S.cam]; }, set position(v) { S.cam = [v[0], v[1]]; applyCamera(); } };

/* ---------------- physics (Rigidbody2D + BoxCollider2D, fixed step 0.02) ---------------- */
const G = -9.81, FIXED = .02; let acc = 0;
function colliderBox(n) {
  const c = n.comps.BoxCollider2D; const p = n.position;
  let sx = 1, sy = 1, m = n; while (m && !m.isCanvasRoot) { sx *= Math.abs(m.ls[0]); sy *= Math.abs(m.ls[1]); m = m.parent; }
  const w = c.size[0] * sx, h = c.size[1] * sy; const cx = p[0] + c.offset[0] * sx, cy = p[1] + c.offset[1] * sy;
  return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
}
function physicsStep() {
  for (const b of S.bodies) {
    if (!b.n.activeInHierarchy) continue;
    b.vel[1] += G * b.rb.gravityScale * FIXED;
    let p = b.n.position; p = [p[0] + b.vel[0] * FIXED, p[1] + b.vel[1] * FIXED];
    b.n.position = p;
    const bb = colliderBox(b.n);
    let hit = null;
    for (const n of S.all) {
      if (n === b.n || !n.comps.BoxCollider2D || n.comps.BoxCollider2D.trigger || !n.activeInHierarchy) continue;
      const o = colliderBox(n);
      if (bb[0] < o[2] && bb[2] > o[0] && bb[1] < o[3] && bb[3] > o[1]) { hit = { n, o }; break; }
    }
    if (hit) {
      const pen = hit.o[3] - bb[1];
      if (b.vel[1] <= 0 && pen < (bb[3] - bb[1])) { b.n.position = [p[0], p[1] + pen]; b.vel[1] = 0; b.vel[0] = 0; }
      if (!b.touching) { b.touching = true; for (const s of S.scripts) if (s.node === b.n && s.OnCollisionEnter2D) s.OnCollisionEnter2D(hit.n); }
    } else b.touching = false;
  }
}
const RB = n => S.bodies.find(b => b.n === n);

/* ---------------- main loop ---------------- */
let last = performance.now();
function frame(t) {
  const raw = Math.min(.1, (t - last) / 1000); last = t;
  if (S && !S.dead) {
    Time.deltaTime = Math.min(raw, 1 / 3) * Time.timeScale;
    acc += Time.deltaTime; let steps = 0; while (acc >= FIXED && steps < 20) { acc -= FIXED; physicsStep(); steps++; }
    for (const s of S.scripts) if (s.node.activeInHierarchy && s.Update) s.Update();
    for (const co of S.cos) { if (co.done) continue; if (co.frame) { co.frame = false; stepCo(co); continue; } co.wait -= Time.deltaTime; if (co.wait <= 0) stepCo(co); }
    S.cos = S.cos.filter(c => !c.done);
    fxUpdate(Time.deltaTime);
    for (const n of S.fitQueue) n.doFit(); S.fitQueue.clear();
    for (const n of S.all) if (n._needFit) S.fitQueue.add(n);
  }
  Input.down.clear(); Input.up.clear(); Input.mDown = false; Input.mUp = false;
  requestAnimationFrame(frame);
}

/* ================= GAME SCRIPTS (ports of the original C#) ================= */
const R = (f) => f && f.ref ? (S.byComp.get(f.ref) ? S.byComp.get(f.ref).node : (S.byGo.get(f.ref) || S.byTr.get(f.ref))) : null;
const RC = (f) => f && f.ref ? S.byComp.get(f.ref) : null;
const RA = (arr, comp) => (arr || []).map(x => comp ? RC(x) : R(x));
const WaitForSeconds = s => s;

class Test {
  // Web version of the window buttons (UserOption), left to right:
  //  [Minimum -> sound on/off (speaker)] [Maximun / WinMode -> fullscreen toggle] [Exit -> main menu (house)]
  //  - not fullscreen: original "Maximun" button enters fullscreen
  //  - fullscreen:     original "WinMode" button leaves fullscreen
  //  - house button opens the original "메인메뉴로 이동하시겠습니까 ?" popup (same as the Esc key)
  constructor(n, f) {
    this.MaxButton = R(f.MaxButton); this.WinModeButton = R(f.WinModeButton); this.box = this.MaxButton.parent;
    this.MinButton = this.box.children.find(c => /^Minimum$/i.test(c.name)); this.ExitButton = this.box.children.find(c => /^Exit$/i.test(c.name));
  }
  Start() {
    const box = this.box, order = [this.MinButton, this.WinModeButton, this.MaxButton, this.ExitButton];
    // web: icons a bit bigger (x1.4) — the bar keeps its width (so it doesn't cover the menus to its left) and grows downward
    const BTN_SCALE = 1.4, bh = box.amax[1] - box.amin[1];
    box.amin = [box.amin[0], box.amax[1] - bh * BTN_SCALE];
    this.MinButton.SetActive(true);
    box.children = order.concat(box.children.filter(c => !order.includes(c)));
    for (const c of box.children) box.el.appendChild(c.el);
    for (const b of [this.MinButton, this.ExitButton]) {
      b.children.forEach(c => c.el.style.display = 'none');
      if (b.gfx) { b.gfx.style.cssText = ''; b.gfx.classList.add('r'); b.gfx.style.backgroundRepeat = 'no-repeat'; b.gfx.style.backgroundPosition = 'center'; b.gfx.style.backgroundSize = 'contain'; }
    }
    if (this.ExitButton.gfx) { this.ExitButton.gfx.style.backgroundImage = `url("${homeIcon()}")`; this.ExitButton.gfx.title = '메인메뉴'; }
    this.sync = () => { if (S && !S.dead && this.box.scene === S) this.refresh(); };
    document.addEventListener('fullscreenchange', this.sync); document.addEventListener('webkitfullscreenchange', this.sync);
    if (box.parent && box.parent.pw > 0) box.parent.relayout(); this.refresh();
  }
  isFull() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  refresh() {
    const full = this.isFull(); this.WinModeButton.SetActive(full); this.MaxButton.SetActive(!full); this.box.relayout();
    if (this.MinButton.gfx) { this.MinButton.gfx.style.backgroundImage = `url("${speakerIcon(MUTED)}")`; this.MinButton.gfx.title = MUTED ? '소리 켜기' : '소리 끄기'; }
  }
  button01() { setMuted(!MUTED); this.refresh(); }                                                               // Minimum -> sound on/off
  button02() { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) {} }   // WinMode -> leave fullscreen
  button04() { const el = document.documentElement; try { const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el); if (p && p.catch) p.catch(() => {}); } catch (e) {} } // Maximun
  button03() { const m = S.scripts.find(x => x instanceof GreenManager || x instanceof BlackManager); if (m && !m.PopUp.activeSelf) m.PopUpOnClick('메인메뉴로 이동하시겠습니까 ?'); } // Exit -> main menu popup
}
function homeIcon() {
  const svg = '<path d="M24 7L5 23h5v17h11V30h6v10h11V23h5z" fill="#fff" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${svg}</svg>`);
}
function speakerIcon(muted) {
  const body = '<path d="M6 18h8l10-8v28l-10-8H6z" fill="#fff"/>';
  const on = '<path d="M30 16c3 2.4 4.6 5.2 4.6 8s-1.6 5.6-4.6 8M34.5 11c5 3.6 7.5 8.2 7.5 13s-2.5 9.4-7.5 13" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/>';
  const off = '<path d="M31 17l11 14M42 17L31 31" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${body}${muted ? off : on}</svg>`);
}
function localStorage_get(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }

class IntroManager {
  constructor(n, f) {
    this.PasswardPage = R(f.PasswardPage); this.PasswardGuideText = R(f.PasswardGuideText); this.PasswardCircle = RA(f.PasswardCircle);
    this.Passward = ''; this.PasswardInputText = ''; this.PasswardInputCount = 0; this.KeyPadNumner = RA(f.KeyPadNumner, true);
    this.isTyping = false; this.CheckLogo = R(f.CheckLogo); this.LoadingBar = R(f.LoadingBar);
  }
  Start() {
    Time.timeScale = 1.7;
    // web addition: the empty bottom-right key of the keypad becomes a "지우기" (delete last digit) key
    const row = S.all.find(n => n.name === 'Panel (3)' && n.parent && n.parent.name === 'PasswardKeyPad');
    const key = row && row.children[2];
    if (key && key.comps.Button) {
      key.comps.Button.interactable = 1;
      key.comps.Button.onClick = [{ t: 'IntroManager', m: 'PasswardDeleteOnclick', mode: 1 }];
      const label = key.children[0]; if (label && label.comps.Text) { label.comps.Text.MaxSize = 30; label.setText('지우기'); }
    }
  }
  Update() { if (this.isTyping) this.KeyPadTyping(); }
  PasswardDeleteOnclick() {
    if (!this.isTyping || this.PasswardInputCount <= 0 || this.PasswardInputCount >= 4) return;
    this.PasswardInputCount--; this.PasswardInputText = (this.PasswardInputText || '').slice(0, -1);
    this.PasswardCircle[this.PasswardInputCount].SetActive(false);
  }
  MovetoGreen() { this.PasswardPage.SetActive(true); this.Passward = '2207'; this.isTyping = true; }
  MovetoBlack() { this.PasswardPage.SetActive(true); this.Passward = '0208'; this.isTyping = true; }
  PasswardInputOnclick(InputNumber) {
    if (this.PasswardInputCount < 4) { this.PasswardCircle[this.PasswardInputCount].SetActive(true); this.PasswardInputText = (this.PasswardInputText || '') + InputNumber; this.PasswardInputCount++; }
    if (this.PasswardInputCount === 4) { if (this.Passward === this.PasswardInputText) StartCoroutine(this, this.PasswardTrueOnclick()); else StartCoroutine(this, this.PasswardFalseOnclick()); }
  }
  PasswardCloseOnclick() {
    this.PasswardGuideText.setText('암호를 입력하십시오'); this.PasswardInputText = null; this.PasswardInputCount = 0;
    for (const c of this.PasswardCircle) if (c.activeSelf) c.SetActive(false);
    this.isTyping = false; this.PasswardPage.SetActive(false);
  }
  *PasswardTrueOnclick() {
    this.PasswardGuideText.setText('인증되었습니다'); this.isTyping = false;
    for (const b of this.KeyPadNumner) b.enabled = false;
    this.CheckLogo.SetActive(true);
    while (true) {
      const img = this.CheckLogo.comps.Image; this.CheckLogo.setFill(img.FillAmount + Time.deltaTime);
      yield null;
      if (this.CheckLogo.comps.Image.FillAmount >= 1) break;
    }
    this.LoadingBar.SetActive(true);
    if (this.Passward === '2207') LoadScene('Green'); else if (this.Passward === '0208') LoadScene('Black');
  }
  *PasswardFalseOnclick() {
    this.PasswardGuideText.setText('암호가 일치하지 않습니다'); this.PasswardInputText = null; this.PasswardInputCount = 0; this.isTyping = false;
    for (const b of this.KeyPadNumner) b.enabled = false;
    yield WaitForSeconds(1);
    this.isTyping = true; for (const b of this.KeyPadNumner) b.enabled = true;
    for (const c of this.PasswardCircle) if (c.activeSelf) c.SetActive(false);
  }
  KeyPadTyping() {
    for (let d = 1; d <= 9; d++) if (GetKeyDown(256 + d) || GetKeyDown(48 + d)) { this.PasswardInputOnclick(String(d)); return; }
    if (GetKeyDown(256) || GetKeyDown(48)) this.PasswardInputOnclick('0');
    if (GetKeyDown(8)) this.PasswardDeleteOnclick();   // Backspace
  }
}

class Loading {
  constructor(n, f) { this.slider = RC(f.slider); }
  Update() { sliderSet(this.slider, this.slider.value + Time.deltaTime * 100); if (this.slider.value >= 100 && !this._go) { this._go = true; LoadScene('Green'); } }
}

/* ---- shared ball logic ---- */
class BallBase {
  ShotBallCor = null;
  get ballRB() { return RB(this.node); }
}

class BallController extends BallBase {
  constructor(n, f) {
    super(); this.f = f;
    this.shotVelocity = f.shotVelocity; this.shotAngle = f.shotAngle; this.shotAngleRandom = 0; this.BallSize = f.BallSize; this.PowerLimit = f.PowerLimit; this.GunLength = f.GunLength;
    this.isGround = true; this.isCenter = false; this.totalTime = 0; this.BulletFlag = false; this.isShot = !!f.isShot; this.DevMode = !!f.DevMode;
    this.Bullet = R(f.Bullet); this.BulletCol = R(f.BulletCol); this.PowerSlier = RC(f.PowerSlier); this.PowerSlierText = R(f.PowerSlierText); this.Target = R(f.Target);
    this.BallSizeDropdown = RC(f.BallSizeDropdown); this.shotAngleDropdown = RC(f.shotAngleDropdown); this.GunlengthDropdown = RC(f.GunlengthDropdown); this.PowerLimitDropdown = RC(f.PowerLimitDropdown);
    this.ScrollView = RC(f.ScrollView); this.ScrollContent = R(f.ScrollContent); this.RecordPanel = R(f.RecordPanel); this.BallPositionText = R(f.BallPositionText); this.shotAngleLable = R(f.shotAngleLable);
    this.ShotPTC = R(f.ShotPTC); this.TailPTC = R(f.TailPTC); this.FireSound = R(f.FireSound);
    this.BulletRectTransform = [0, 0];
  }
  Awake() { if (this.DevMode) Time.timeScale *= 1.7; }
  Start() {
    this.OrigenPosition = this.Bullet.position; this.Bullet.comps.RawImage.enabled = false; this.Bullet.gfx && (this.Bullet.gfx.style.display = 'none');
    this.CameraOrigenPosition = Camera.position; dropdownSet(this.PowerLimitDropdown, 2);
  }
  setGravity(v) { this.ballRB.rb.gravityScale = v; }
  Update() {
    if (GetKeyDown(32)) this.BulletFlag = true;
    if (GetKeyUp(32)) { this.BulletFlag = false; if (!this.isShot) this.ShotBallCor = StartCoroutine(this, this.ShotBall()); }
    if (GetKeyDown(273) && !this.isShot && this.shotAngle < 60) {
      dropdownSet(this.shotAngleDropdown, 4); this.shotAngle += 1; this.shotAngleLable.setText(fmt00(this.shotAngle));
      this.setGravity(this.shotAngle > 45 ? 40 + (this.shotAngle - 45) * .2 : 40);
    }
    if (GetKeyDown(274) && !this.isShot && this.shotAngle > 30) {
      dropdownSet(this.shotAngleDropdown, 4); this.shotAngle -= 1; this.shotAngleLable.setText(fmt00(this.shotAngle));
      this.setGravity(this.shotAngle > 45 ? 40 + (this.shotAngle - 45) * .2 : 40);
    }
    this.BulletRectTransform = this.Bullet.anchoredPosition;
    if (this.BulletFlag && !this.isShot) {
      sliderSet(this.PowerSlier, this.PowerSlier.value + Time.deltaTime * 40); this.PowerSlierText.setText(fmt00(this.PowerSlier.value));
      if (this.PowerSlier.value >= this.PowerLimit) { this.PowerSlierText.setText(String(this.PowerLimit)); this.ShotBallCor = StartCoroutine(this, this.ShotBall()); }
    }
  }
  *ShotBall() {
    this.FireSound.SetActive(true);
    yield WaitForSeconds(.2);
    StartCoroutine(this, this.ParticleControl(this.ShotPTC, 2));
    this.BulletCol.SetActive(false); this.Bullet.comps.RawImage.enabled = true; this.Bullet.gfx && (this.Bullet.gfx.style.display = '');
    this.TailPTC.SetActive(true); this.isGround = false; this.isShot = true;
    this.Bullet.localScale = [this.BallSize, this.BallSize];
    this.shotVelocity = this.PowerSlier.value * 1200 / 100 * this.GunLength / 100;
    if (this.BallSizeDropdown.value === 1) this.shotVelocity *= .7;
    this.shotAngleRandom = this.shotAngle + (Math.random() * 2 - 1);
    const r = this.shotAngleRandom * .017453292; const right = [Math.cos(r), Math.sin(r)];
    this.ballRB.vel = [right[0] * this.shotVelocity, right[1] * this.shotVelocity];
    this.totalTime = 0;
    yield null;
    while (true) {
      if (this.isGround) { yield WaitForSeconds(6); this.Initialize(); return; }
      this.totalTime += Time.deltaTime;
      const bp = this.Bullet.position;
      if (bp[0] > 0) {
        if (bp[1] > 730) Camera.position = [bp[0], 730]; else if (bp[1] < 0) Camera.position = [bp[0], 0]; else Camera.position = [bp[0], bp[1]];
      }
      if (this.BulletRectTransform[0] > 0) this.BallPositionText.setText(fmtF(this.BulletRectTransform[0] / 10, 2) + ' m');
      yield null;
    }
  }
  OnCollisionEnter2D() { if (this.isGround) return; this.isGround = true; this.ballRB.vel = [0, 0]; this.Verification(); }
  Initialize() {
    if (this.ShotBallCor) StopCoroutine(this.ShotBallCor);
    this.Bullet.localScale = [1, 1]; this.BulletCol.SetActive(true); this.isGround = true;
    this.Bullet.localPosition = this.OrigenPosition; this.BulletFlag = false; this.isShot = false;
    sliderSet(this.PowerSlier, 0); this.PowerSlierText.setText('0'); this.BallPositionText.setText('');
    this.Bullet.comps.RawImage.enabled = false; this.Bullet.gfx && (this.Bullet.gfx.style.display = 'none');
    this.TailPTC.SetActive(false); this.FireSound.SetActive(false); Camera.position = this.CameraOrigenPosition;
  }
  Verification() { this.SetRecordPanel(this.BulletRectTransform[0]); }
  SetRecordPanel(Data) {
    const v = Data / 10;
    const cl = new Node(this.RecordPanel.d, this.ScrollContent, S); this.ScrollContent.children.push(cl); this.ScrollContent.el.appendChild(cl.el);
    cl.children[0].comps.Text ? cl.children[0].setText(fmtF(v, 2) + 'm') : cl.children.find(c => c.comps.Text).setText(fmtF(v, 2) + 'm');
    cl.activeSelf = false; cl.SetActive(true); this.ScrollContent.relayout();
    const content = this.ScrollContent;
    if (content.h > 600) { content.anchoredPosition = [0, content.h - 550]; }
    updateScrollbars(content);
  }
  OnValueChageBallSize() { const v = this.BallSizeDropdown.value; if (v === 0) this.BallSize = .7; else if (v === 1) this.BallSize = 1; }
  OnValueChageShotAngle() { const v = this.shotAngleDropdown.value; if (v === 0) { this.shotAngle = 30; this.setGravity(40); } else if (v === 1) { this.shotAngle = 45; this.setGravity(40); } else if (v === 2) { this.shotAngle = 60; this.setGravity(43); } }
  OnValueGunlengthSize() { const v = this.GunlengthDropdown.value; if (v === 0) this.GunLength = 100; else if (v === 1) this.GunLength = 120; }
  OnValueChagePowerLimit() { const v = this.PowerLimitDropdown.value; this.PowerLimit = [50, 75, 100][v] ?? this.PowerLimit; }
  *ParticleControl(PTC, sec) { PTC.SetActive(true); yield WaitForSeconds(sec); PTC.SetActive(false); }
}

class P_BallController extends BallBase {
  // Green: angle is locked at 30 deg — every way of changing it (arrows, dropdown, input, aim) is ignored
  get shotAngle() { return 30; }
  set shotAngle(v) { }
  constructor(n, f) {
    super(); this.f = f;
    this.tankType = f.tankType; this.shotVelocity = f.shotVelocity; this.shotAngle = f.shotAngle; this.BallSize = f.BallSize; this.PowerLimit = f.PowerLimit; this.GunLength = f.GunLength;
    this.isGround = true; this.isCenter = false; this.totalTime = 0; this.BulletFlag = false; this.isShot = !!f.isShot; this.DevMode = !!f.DevMode;
    this.Bullet = R(f.Bullet); this.BulletCol = R(f.BulletCol); this.BulletSub = R(f.BulletSub); this.PowerSlier = RC(f.PowerSlier); this.PowerSlierText = R(f.PowerSlierText); this.Target = R(f.Target);
    this.TargetPTC = R(f.TargetPTC); this.ShotPTC = R(f.ShotPTC); this.TailPTC = R(f.TailPTC);
    this.BallSizeDropdown = RC(f.BallSizeDropdown); this.shotAngleDropdown = RC(f.shotAngleDropdown); this.GunlengthDropdown = RC(f.GunlengthDropdown);
    this.ScrollView = RC(f.ScrollView); this.ScrollContent = R(f.ScrollContent); this.RecordPanel = R(f.RecordPanel); this.BallPositionText = R(f.BallPositionText); this.shotAngleLable = R(f.shotAngleLable);
    this.TargetHP = f.TargetHP; this.Energy01 = R(f.Energy01); this.Energy02 = R(f.Energy02); this.TargetShotCount = f.TargetShotCount;
    this.TargetShotCountIcon = RA(f.TargetShotCountIcon); this.TargetShotCountPanel = RA(f.TargetShotCountPanel); this.TargetClearTimeLap = RA(f.TargetClearTimeLap);
    this.PopUpNTanktoPTank = R(f.PopUpNTanktoPTank); this.PopUpPTanktoNTank = R(f.PopUpPTanktoNTank); this.N_Tank = R(f.N_Tank); this.P_Tank = R(f.P_Tank);
    this.PopUpFinish = R(f.PopUpFinish); this.PopUpFinishText = R(f.PopUpFinishText); this.FireSound = R(f.FireSound); this.TargetHit = R(f.TargetHit); this.TankTypeValue = f.TankTypeValue;
    this.BulletRectTransform = [0, 0];
  }
  get greenManager() { return S.scripts.find(s => s instanceof GreenManager); }
  Awake() { if (this.DevMode) Time.timeScale *= 1.7; }
  Start() {
    this.OrigenPosition = this.Bullet.position; this.hideBullet(true); this.CameraOrigenPosition = Camera.position;
  }
  hideBullet(h) { for (const b of [this.Bullet, this.BulletSub]) { b.comps.RawImage.enabled = !h; if (b.gfx) b.gfx.style.display = h ? 'none' : ''; } }
  Update() {
    if (GetKeyDown(32)) this.BulletFlag = true;
    if (GetKeyUp(32)) { this.BulletFlag = false; if (!this.isShot) this.ShotBallCor = StartCoroutine(this, this.ShotBall()); }
    // (Green: arrow keys do not change the angle — fixed at 30)
    if (GetKeyDown(293)) { if (this.tankType === 0) this.PopUpNTanktoPTank.SetActive(true); else this.PopUpPTanktoNTank.SetActive(true); }
    this.BulletRectTransform = this.Bullet.anchoredPosition;
    if (this.BulletFlag && !this.isShot) {
      sliderSet(this.PowerSlier, this.PowerSlier.value + Time.deltaTime * 40); this.PowerSlierText.setText(fmt00(this.PowerSlier.value));
      if (this.PowerSlier.value >= this.PowerLimit) { this.PowerSlierText.setText(String(this.PowerLimit)); this.ShotBallCor = StartCoroutine(this, this.ShotBall()); }
    }
  }
  *ShotBall() {
    this.FireSound.SetActive(true);
    yield WaitForSeconds(.2);
    StartCoroutine(this, this.ParticleControl(this.ShotPTC, 2));
    this.BulletCol.SetActive(false); this.hideBullet(false); this.TailPTC.SetActive(true);
    this.isGround = false; this.isShot = true;
    this.Bullet.localScale = [this.BallSize, this.BallSize];
    this.shotVelocity = this.PowerSlier.value * 1200 / 100 * this.GunLength / 100;
    if (this.BallSizeDropdown.value === 1) this.shotVelocity *= .8;
    const r = this.shotAngle * .017453292;
    this.ballRB.vel = [Math.cos(r) * this.shotVelocity, Math.sin(r) * this.shotVelocity];
    this.totalTime = 0;
    yield null;
    while (true) {
      if (this.isGround) { yield WaitForSeconds(6); this.Initialize(); return; }
      this.totalTime += Time.deltaTime;
      const bp = this.Bullet.position;
      if (bp[0] > 0) { if (bp[1] > 730) Camera.position = [bp[0], 730]; else if (bp[1] < 0) Camera.position = [bp[0], 0]; else Camera.position = [bp[0], bp[1]]; }
      if (this.BulletRectTransform[0] > 0) this.BallPositionText.setText(fmtF(this.BulletRectTransform[0] / 10, 2) + ' m');
      yield null;
    }
  }
  OnCollisionEnter2D() { if (this.isGround) return; this.isGround = true; this.ballRB.vel = [0, 0]; this.Verification(); }
  Initialize() {
    if (this.ShotBallCor) StopCoroutine(this.ShotBallCor);
    if (this.TargetShotCount === 25) {
      this.PopUpFinish.SetActive(true);
      const t = this.TargetClearTimeLap.map(n => n.comps.Text.text);
      this.PopUpFinishText.setText('RAP 1  :  ' + t[0] + '\nRAP 2  :  ' + t[1] + '\nRAP 3  :  ' + t[2] + '\nRAP 4  :  ' + t[3] + '\nRAP 5  :  ' + t[4]);
      return;
    }
    this.Bullet.localScale = [1, 1]; this.BulletCol.SetActive(true); this.isGround = true; this.Bullet.localPosition = this.OrigenPosition;
    this.BulletFlag = false; this.isShot = false; sliderSet(this.PowerSlier, 0); this.PowerSlierText.setText('0'); this.BallPositionText.setText('');
    this.hideBullet(true); this.TailPTC.SetActive(false); this.FireSound.SetActive(false); this.TargetHit.SetActive(false);
    Camera.position = this.CameraOrigenPosition;
    if (this.TargetHP === 0) {
      this.Energy01.SetActive(true); this.Energy02.SetActive(true); this.TargetHP = 2; this.greenManager.TargetRandomPositionSet();
      const gm = this.greenManager;
      for (const [cnt, i] of [[5, 1], [10, 2], [15, 3], [20, 4]]) if (this.TargetShotCount === cnt) { this.TargetShotCountPanel[i].SetActive(true); gm.RecordTimeFlag = true; gm.TimeSec = 0; return; }
    }
  }
  Verification() { this.SetRecordPanel(this.BulletRectTransform[0]); this.TargetTouchsituation(this.BulletRectTransform[0]); }
  SetRecordPanel(Data) {
    const v = Data / 10; const cl = new Node(this.RecordPanel.d, this.ScrollContent, S); this.ScrollContent.children.push(cl); this.ScrollContent.el.appendChild(cl.el);
    const tn = cl.children.find(c => c.comps.Text); if (tn) tn.setText(fmtF(v, 2) + 'm');
    cl.activeSelf = false; cl.SetActive(true); this.ScrollContent.relayout();
    if (this.ScrollContent.h > 600) this.ScrollContent.anchoredPosition = [0, this.ScrollContent.h - 550];
    updateScrollbars(this.ScrollContent);
  }
  TargetTouchsituation(Data) {
    if (Math.abs(this.Target.anchoredPosition[0] - Data) < this.TankTypeValue || this.DevMode) {
      StartCoroutine(this, this.ParticleControl(this.TargetPTC, 2)); this.TargetHit.SetActive(true);
      this.TargetHP -= 1;
      if (this.TargetHP === 1) this.Energy02.SetActive(false); else if (this.TargetHP === 0) this.Energy01.SetActive(false);
      if (this.TargetHP === 0) {
        this.TargetShotCountIcon[this.TargetShotCount].SetActive(true);
        const gm = this.greenManager; const laps = { 4: 0, 9: 1, 14: 2, 19: 3, 24: 4 };
        if (laps[this.TargetShotCount] !== undefined) { this.TargetClearTimeLap[laps[this.TargetShotCount]].setText(gm.RecordTime.comps.Text.text); gm.RecordTimeFlag = false; }
        this.TargetShotCount += 1;
      }
    }
  }
  OnValueChageBallSize() { const v = this.BallSizeDropdown.value; if (v === 0) this.BallSize = .7; else if (v === 1) this.BallSize = 1; }
  OnValueChageShotAngle() { const v = this.shotAngleDropdown.value; if (v === 0) this.shotAngle = 30; else if (v === 1) this.shotAngle = 45; else if (v === 2) this.shotAngle = 60; }
  OnValueGunlengthSize() { const v = this.GunlengthDropdown.value; if (v === 0) this.GunLength = 100; else if (v === 1) this.GunLength = 120; }
  TankChangeNtoP() { this.N_Tank.SetActive(false); this.P_Tank.SetActive(true); this.PopUpNTanktoPTank.SetActive(false); this.tankType = 1; this.TankTypeValue = 260; }
  TankChangePtoN() { this.N_Tank.SetActive(true); this.P_Tank.SetActive(false); this.PopUpPTanktoNTank.SetActive(false); this.tankType = 0; this.TankTypeValue = 200; }
  *ParticleControl(PTC, sec) { PTC.SetActive(true); yield WaitForSeconds(sec); PTC.SetActive(false); }
}

class GreenManager {
  constructor(n, f) {
    this.RecordTime = R(f.RecordTime); this.TimeSec = 0; this.TimeTransform = 0; this.Target = R(f.Target); this.TargetRandom = RA(f.TargetRandom);
    this.RecordTimeFlag = !!f.RecordTimeFlag; this.PopUp = R(f.PopUp); this.PopUpText = R(f.PopUpText); this.SliderGuide = RC(f.SliderGuide); this.SliderGuideText = R(f.SliderGuideText);
    this.MiniMapTarget = R(f.MiniMapTarget) || S.all.find(x => x.name === 'MiniTartget'); this.MianiMap = R(f.MianiMap);
  }
  Start() { this.TargetRandomPosition = this.TargetRandom.map(t => t.position); this.TargetRandomPositionSet(); }
  Update() {
    this.TimeSec += Time.deltaTime; this.TimeTransform = this.TimeSec * 10 / 17;
    const tot = this.TimeTransform; const mm = String(Math.floor(tot / 60) % 60).padStart(2, '0'), ss = String(Math.floor(tot) % 60).padStart(2, '0'), ms = String(Math.floor(tot * 1000) % 1000).padStart(3, '0');
    if (this.RecordTimeFlag) this.RecordTime.setText(mm + ' : ' + ss + ' . ' + ms.substring(0, 2)); else this.RecordTime.setText('00 : 00 . 00');
    if (GetKeyDown(27)) { if (!this.PopUp.activeSelf) this.PopUpOnClick('메인메뉴로 이동하시겠습니까 ?'); else this.PopUpOff(); }
  }
  TargetRandomPositionSet() {
    this.Target.position = this.TargetRandomPosition[Math.floor(Math.random() * 8)];
    if (this.MiniMapTarget) this.MiniMapTarget.anchoredPosition = [this.Target.anchoredPosition[0] / 10 * 1.4, -28.6];
  }
  PopUpOnClick(t) { this.PopUp.SetActive(true); this.PopUpText.setText(t); }
  PopUpOff() { this.PopUp.SetActive(false); }
  MoveToIntro() { LoadScene('Intro'); }
  SliderGuideValueChange() { this.SliderGuideText.setText(fmt00(this.SliderGuide.value)); }
  MoveToLoading() { LoadScene('Loading'); }
  MiniMapOnOff() { this.MianiMap.SetActive(!this.MianiMap.activeSelf); }
}

class BlackManager {
  constructor(n, f) {
    this.TargetSetting = R(f.TargetSetting); this.SelectPage = R(f.SelectPage); this.MousePosition = [0, 0]; this.ScreenPosition = [0, 0]; this.ClickFlag = false;
    this.TargetSettingPositionText = R(f.TargetSettingPositionText); this.TargetSettingPositionConvert = 0; this.Tank = R(f.Tank);
    this.PopUp = R(f.PopUp); this.PopUpText = R(f.PopUpText); this.InfoText = R(f.InfoText); this.InfoTime = 0; this.SliderGuide = RC(f.SliderGuide); this.SliderGuideText = R(f.SliderGuideText);
    this._bc = f.ballController;
  }
  get ballController() { return RC(this._bc).instance; }
  screenToWorld(m) { return [S.cam[0] + m[0] - 960, S.cam[1] + (1080 - m[1]) - 540]; } // Input.mousePosition (y up) -> world
  moveTarget() {
    this.ScreenPosition = this.screenToWorld(this.MousePosition);
    const sp = this.ScreenPosition;
    if (sp[0] > -640 && sp[0] < 640 && sp[1] > -215 && sp[1] < 270) {
      this.TargetSetting.position = sp;
      this.TargetSetting.position = [this.TargetSetting.localPosition[0], -22];
      this.TargetSettingPositionConvert = (this.TargetSetting.anchoredPosition[0] + 2200) / 10;
      this.TargetSettingPositionText.setText(fmtF(this.TargetSettingPositionConvert, 0) + 'm');
      return true;
    }
    return false;
  }
  Start() {
    this.MousePosition = [0, 1080]; // Vector2.zero in Unity screen space = bottom-left corner
    this.moveTarget();
    this.TargetSettingPositionConvert = (this.TargetSetting.anchoredPosition[0] + 2200) / 10;
    this.TargetSettingPositionText.setText(fmtF(this.TargetSettingPositionConvert, 0) + 'm');
  }
  Update() {
    if (Input.mDown && this.SelectPage.activeSelf) this.ClickFlag = true;
    if (Input.mUp) this.ClickFlag = false;
    if (GetKeyDown(27)) { if (!this.PopUp.activeSelf) this.PopUpOnClick('메인메뉴로 이동하시겠습니까 ?'); else this.PopUpOff(); }
    if (this.ClickFlag) { this.MousePosition = [...Input.mouse]; this.moveTarget(); }
    if (this.SelectPage.activeSelf) {
      const c = this.InfoText.comps.Text.color;
      if (this.InfoTime < .5) this.InfoText.tx.style.color = rgba([1, 1, 1, 1 - this.InfoTime]);
      else { this.InfoText.tx.style.color = rgba([1, 1, 1, this.InfoTime]); if (this.InfoTime > 1) this.InfoTime = 0; }
      this.InfoTime += Time.deltaTime;
    }
  }
  StartClick() {
    this.SelectPage.SetActive(false); this.ClickFlag = false;
    this.ballController.Target.anchoredPosition = [this.TargetSettingPositionConvert * 10, -197];
    this.ballController.isShot = false;
  }
  PopUpOnClick(t) { this.PopUp.SetActive(true); this.PopUpText.setText(t); }
  PopUpOff() { this.PopUp.SetActive(false); }
  MoveToIntro() { LoadScene('Intro'); }
  SliderGuideValueChange() { this.SliderGuideText.setText(fmt00(this.SliderGuide.value)); }
}

const SCRIPTS = { Test, IntroManager, Loading, BallController, P_BallController, GreenManager, BlackManager };

fetch('scenes.json').then(r => r.json()).then(d => {
  DATA = d; ASSETS = d.assets;
  // preload sprites so first paint is complete
  const urls = Object.values(ASSETS).map(a => a.file);
  let left = urls.length; const go = () => { if (--left <= 0) start(); };
  urls.forEach(u => { const i = new Image(); i.onload = i.onerror = go; i.src = u; });
  setTimeout(start, 4000);
});
let started = false;
function start() {
  if (started) return; started = true;
  document.fonts && document.fonts.load('40px "Maplestory OTF Bold"');
  document.fonts && document.fonts.load('40px "NanumBarunGothicBold"');
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { buildScene('level0'); requestAnimationFrame(frame); });
}
}
