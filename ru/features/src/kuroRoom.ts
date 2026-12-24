// Русская сборка: «Комнатка» — уютный фон вокруг кота (лежанка, шарик на ниточке,
// окошко день/ночь, картинка с рыбкой, миска). Рисуется в окне кота, поэтому
// двигается вместе с ним. Кот в комнатке не реагирует на клавиатуру: спит,
// топчет лежанку и иногда сам играет с шариком.
import { emit, listen } from '@tauri-apps/api/event';

export interface RoomCat {
  hitTestCatZoneAtClientPoint(x: number, y: number): unknown;
  setDeskPeripheralsHidden(hidden: boolean): void;
  setRestRoomVisible?(visible: boolean): void;
  updateRestRoom?(angle: number): void;
  triggerSleepDemo(): void;
  triggerKneadDemo(): void;
  triggerHappyDemo(): void;
}

interface RoomDeps {
  getCat: () => RoomCat | null;
  isBusy: () => boolean; // рыбалка, кафе, пианино, гости — там своя сцена
}

const STORE_KEY = 'kuroRoomOn';
const OUTLINE = '#3d2f2a';

export function initKuroRoom(deps: RoomDeps): void {
  const stage = document.getElementById('pet-stage');
  if (!stage) return;
  const cv = document.createElement('canvas');
  cv.id = 'kuro-room';
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;display:none';
  stage.insertBefore(cv, stage.firstChild);
  const pet2d = document.getElementById('pet-canvas');
  if (pet2d && getComputedStyle(pet2d).position === 'static') {
    pet2d.style.position = 'relative';
    pet2d.style.zIndex = '1';
  }
  const g = cv.getContext('2d')!;

  let on = false;
  let box: { l: number; t: number; r: number; b: number } | null = null;
  let angle = 0.25;
  let vel = 0;
  let nextAct = 0;
  let lastScan = 0;
  let raf = 0;
  let lastT = 0;
  let hiddenCat: RoomCat | null = null;

  const scanCat = (): void => {
    const cat = deps.getCat();
    const rect = stage.getBoundingClientRect();
    if (!cat || rect.width < 20) return;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    const N = 32;
    for (let iy = 0; iy < N; iy++) {
      for (let ix = 0; ix < N; ix++) {
        const x = rect.left + ((ix + 0.5) / N) * rect.width;
        const y = rect.top + ((iy + 0.5) / N) * rect.height;
        if (cat.hitTestCatZoneAtClientPoint(x, y)) {
          l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
        }
      }
    }
    if (r <= l) return;
    const nb = { l: l - rect.left, t: t - rect.top, r: r - rect.left, b: b - rect.top };
    // кот шевелится от наведения мыши — меняем комнатку, только если он заметно сдвинулся/вырос
    const tol = Math.max(14, (nb.r - nb.l) * 0.18);
    if (!box || Math.abs(nb.l - box.l) > tol || Math.abs(nb.r - box.r) > tol || Math.abs(nb.b - box.b) > tol || Math.abs(nb.t - box.t) > tol * 1.5)
      box = nb;
  };

  const setCatResting = (rest: boolean): void => {
    const cat = deps.getCat();
    if (hiddenCat && hiddenCat !== cat) {
      hiddenCat.setDeskPeripheralsHidden(false);
      hiddenCat.setRestRoomVisible?.(false);
    }
    hiddenCat = null;
    if (!cat) return;
    cat.setDeskPeripheralsHidden(rest);
    cat.setRestRoomVisible?.(rest);
    if (rest) {
      hiddenCat = cat;
      window.setTimeout(() => on && deps.getCat()?.triggerSleepDemo(), 1200);
    }
  };

  const act = (now: number): void => {
    const cat = deps.getCat();
    if (!cat) return;
    const roll = Math.random();
    if (roll < 0.45) {
      cat.triggerHappyDemo();
      vel += (Math.random() < 0.5 ? -1 : 1) * (2.2 + Math.random() * 1.6);
      window.setTimeout(() => on && deps.getCat()?.triggerSleepDemo(), 9000);
    } else if (roll < 0.75) {
      cat.triggerKneadDemo();
      window.setTimeout(() => on && deps.getCat()?.triggerSleepDemo(), 7000);
    } else {
      cat.triggerSleepDemo();
    }
    nextAct = now + 25_000 + Math.random() * 35_000;
  };

  const draw = (now: number): void => {
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    // кот не нашёлся (другой персонаж, кот за краем) — комнатка по центру снизу
    const cb = box ?? { l: w * 0.3, t: h * 0.3, r: w * 0.7, b: h * 0.85 };
    const cw = cb.r - cb.l;
    const chh = cb.b - cb.t;
    const cx = (cb.l + cb.r) / 2;
    const RW = Math.min(w - 8, Math.max(170, cw * 2.1));
    const RH = Math.min(h - 8, Math.max(130, chh * 1.55));
    const x0 = Math.max(4, Math.min(w - 4 - RW, cx - RW / 2));
    const y1 = Math.min(h - 4, cb.b + chh * 0.12);
    const y0 = Math.max(4, y1 - RH);
    const floorY = y1 - RH * 0.26;
    const lw = Math.max(1.5, RW / 140);

    // стены
    g.save();
    rr(g, x0, y0, RW, y1 - y0, 18);
    g.clip();
    g.fillStyle = '#f7ecd9';
    g.fillRect(x0, y0, RW, y1 - y0);
    g.fillStyle = 'rgba(214,170,120,0.22)';
    for (let yy = y0 + 12; yy < floorY; yy += 16)
      for (let xx = x0 + ((yy / 16) % 2) * 8 + 8; xx < x0 + RW; xx += 16) dot(g, xx, yy, 1.6);
    // пол
    g.fillStyle = '#d9a46a';
    g.fillRect(x0, floorY, RW, y1 - floorY);
    g.strokeStyle = 'rgba(120,72,38,0.35)';
    g.lineWidth = 1;
    for (let k = 1; k < 4; k++) {
      const yy = floorY + ((y1 - floorY) * k) / 4;
      line(g, x0, yy, x0 + RW, yy);
    }
    // плинтус
    g.fillStyle = '#b97a45';
    g.fillRect(x0, floorY - 4, RW, 5);
    // окошко: днём небо, ночью луна
    const hour = new Date().getHours();
    const night = hour < 7 || hour >= 19;
    const wx = x0 + RW * 0.08, wy = y0 + RH * 0.12, ww = RW * 0.2, wh = RH * 0.3;
    const sky = g.createLinearGradient(0, wy, 0, wy + wh);
    sky.addColorStop(0, night ? '#1d2a55' : '#8fd0ff');
    sky.addColorStop(1, night ? '#3b4f8a' : '#d6f0ff');
    g.fillStyle = sky;
    rr(g, wx, wy, ww, wh, 6);
    g.fill();
    g.fillStyle = night ? '#fff3b8' : '#ffd84d';
    dot(g, wx + ww * 0.68, wy + wh * 0.32, Math.min(ww, wh) * 0.16);
    if (night) {
      g.fillStyle = '#2a3a70';
      dot(g, wx + ww * 0.6, wy + wh * 0.27, Math.min(ww, wh) * 0.14);
    }
    g.strokeStyle = OUTLINE;
    g.lineWidth = lw;
    rr(g, wx, wy, ww, wh, 6);
    g.stroke();
    line(g, wx + ww / 2, wy, wx + ww / 2, wy + wh);
    line(g, wx, wy + wh / 2, wx + ww, wy + wh / 2);
    // картинка с рыбкой
    const px = x0 + RW * 0.36, py = y0 + RH * 0.14, pw = RW * 0.13, ph = RH * 0.17;
    g.fillStyle = '#fffaf0';
    rr(g, px, py, pw, ph, 4);
    g.fill();
    g.stroke();
    g.fillStyle = '#4f8fe0';
    ellipse(g, px + pw * 0.45, py + ph / 2, pw * 0.26, ph * 0.18);
    g.beginPath();
    g.moveTo(px + pw * 0.68, py + ph / 2);
    g.lineTo(px + pw * 0.86, py + ph * 0.3);
    g.lineTo(px + pw * 0.86, py + ph * 0.7);
    g.fill();
    // миска
    const bx = x0 + RW * 0.14, by = floorY + (y1 - floorY) * 0.55, br = RW * 0.07;
    g.fillStyle = '#5b8def';
    g.beginPath();
    g.ellipse(bx, by, br, br * 0.42, 0, 0, Math.PI);
    g.fill();
    g.stroke();
    g.fillStyle = '#c98a4b';
    ellipse(g, bx, by, br * 0.85, br * 0.22);
    // лежанка под котом
    const bedW = Math.max(60, cw * 1.25), bedH = bedW * 0.3, bedY = cb.b - bedH * 0.15;
    g.fillStyle = '#c76b5e';
    ellipse(g, cx, bedY, bedW / 2, bedH / 2);
    g.stroke();
    g.fillStyle = '#f3c0ae';
    ellipse(g, cx, bedY - bedH * 0.06, bedW * 0.4, bedH * 0.3);
    // шарик на ниточке
    const ax = x0 + RW * 0.84, ay = y0;
    const L = RH * 0.5;
    const bxp = ax + Math.sin(angle) * L, byp = ay + Math.cos(angle) * L;
    g.strokeStyle = '#8a6d5c';
    g.lineWidth = 1.2;
    line(g, ax, ay, bxp, byp);
    const rb = Math.max(7, RW * 0.045);
    g.fillStyle = '#e0565a';
    dot(g, bxp, byp, rb);
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(bxp, byp, rb * 0.6, 0.3 + now / 900, 2.2 + now / 900);
    g.stroke();
    g.strokeStyle = OUTLINE;
    g.lineWidth = lw;
    g.beginPath();
    g.arc(bxp, byp, rb, 0, Math.PI * 2);
    g.stroke();
    g.restore();
    // рамка комнаты
    g.strokeStyle = OUTLINE;
    g.lineWidth = lw * 1.4;
    rr(g, x0, y0, RW, y1 - y0, 18);
    g.stroke();
  };

  const frame = (now: number): void => {
    raf = 0;
    if (!on) return;
    if (deps.isBusy()) {
      setOn(false);
      return;
    }
    const dt = Math.min(0.05, (now - (lastT || now)) / 1000);
    lastT = now;
    vel += -9 * Math.sin(angle) * dt - vel * 0.35 * dt;
    angle += vel * dt;
    if (now - lastScan > 1500) {
      lastScan = now;
      scanCat();
    }
    if (now > nextAct) act(now);
    const current = deps.getCat();
    if (current !== hiddenCat) setCatResting(true);
    const is3d = Boolean(current?.setRestRoomVisible);
    cv.style.display = is3d ? 'none' : 'block';
    if (is3d) current?.updateRestRoom?.(angle);
    else draw(now);
    raf = requestAnimationFrame(frame);
  };

  const setOn = (v: boolean): void => {
    if (v && deps.isBusy()) v = false;
    if (on === v) return;
    on = v;
    localStorage.setItem(STORE_KEY, v ? '1' : '0');
    cv.style.display = v ? 'block' : 'none';
    setCatResting(v);
    void emit('kuro-room-state', v).catch(() => {});
    if (v) {
      box = null;
      lastScan = 0;
      lastT = 0;
      nextAct = performance.now() + 20_000;
      if (!raf) raf = requestAnimationFrame(frame);
    }
  };

  void listen('kuro-room-toggle', () => setOn(!on));
  void listen('kuro-room-query', () => void emit('kuro-room-state', on).catch(() => {}));
  if (localStorage.getItem(STORE_KEY) === '1') window.setTimeout(() => setOn(true), 2500);
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
function ellipse(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}
function line(g: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number): void {
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
}
