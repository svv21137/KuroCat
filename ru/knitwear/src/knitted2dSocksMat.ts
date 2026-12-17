/**
 * Pure-2D knitted socks & knitted cushion mat artwork matching `knittedSocks3d.ts` / `knittedMat3d.ts`.
 * Used by KuroCatEngine (2D Classic mode, cat breeds only).
 * Zero Three.js / WebGL dependencies.
 */

/** Pop-in curve (ease-out with a small overshoot), `pop` in [0, 1]. */
export function knitPopScale(pop: number): number {
  const t = Math.max(0, Math.min(1, pop));
  const c1 = 1.2;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function knitBodyGradient(
  c: CanvasRenderingContext2D,
  y0: number,
  y1: number,
): CanvasGradient {
  const grad = c.createLinearGradient(0, y0, 0, y1);
  grad.addColorStop(0, '#f24356');
  grad.addColorStop(0.5, '#d11f35');
  grad.addColorStop(1, '#8c1021');
  return grad;
}

function knitCuffGradient(
  c: CanvasRenderingContext2D,
  y0: number,
  y1: number,
): CanvasGradient {
  const grad = c.createLinearGradient(0, y0, 0, y1);
  grad.addColorStop(0, '#fffdf9');
  grad.addColorStop(0.62, '#f1ebe4');
  grad.addColorStop(1, '#cfc5ce');
  return grad;
}

/** One stroked V-stitch knit texture over a rectangle, offset every other row. */
function drawVStitches(
  c: CanvasRenderingContext2D,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  stepX: number,
  stepY: number,
  color: string,
): void {
  c.save();
  c.strokeStyle = color;
  c.lineWidth = 0.9;
  c.lineCap = 'round';
  c.beginPath();
  let row = 0;
  for (let y = yMin; y <= yMax; y += stepY, row++) {
    const offset = row % 2 ? stepX / 2 : 0;
    for (let x = xMin + offset; x <= xMax; x += stepX) {
      c.moveTo(x - stepX * 0.32, y - stepY * 0.3);
      c.lineTo(x, y + stepY * 0.28);
      c.lineTo(x + stepX * 0.32, y - stepY * 0.3);
    }
  }
  c.stroke();
  c.restore();
}

/** Hind foot sock: knit body over the foot ellipse, rolled cream cuff along the leg side, faint cream tip crescent. */
export function drawKnitSockFoot2D(
  c: CanvasRenderingContext2D,
  fx: number,
  fy: number,
  rx: number,
  ry: number,
  rot: number,
  scale = 1,
): void {
  const sx = rx + 1.3;
  const sy = ry + 1.1;
  const cuffY = -sy * 0.42;

  c.save();
  c.translate(fx, fy);
  c.rotate(rot);
  c.scale(scale, scale);

  c.beginPath();
  c.ellipse(0, 0, sx, sy, 0, 0, Math.PI * 2);
  c.fillStyle = knitBodyGradient(c, -sy, sy);
  c.fill();

  c.save();
  c.clip();

  // Rolled cream cuff on the leg side of the foot
  c.beginPath();
  c.moveTo(-sx - 4, -sy - 4);
  c.lineTo(sx + 4, -sy - 4);
  c.lineTo(sx + 3, cuffY);
  c.quadraticCurveTo(0, cuffY + 2.0, -sx - 3, cuffY);
  c.closePath();
  c.fillStyle = knitCuffGradient(c, -sy, cuffY);
  c.fill();

  // Slanted rib grooves, low contrast
  c.strokeStyle = 'rgba(139, 127, 140, 0.38)';
  c.lineWidth = 0.8;
  c.beginPath();
  for (let k = 0; k < 7; k++) {
    const xt = (-0.78 + (k * 1.56) / 6) * sx;
    c.moveTo(xt, -sy - 1);
    c.lineTo(xt * 1.04, cuffY - 0.5);
  }
  c.stroke();

  // Sunlit rim highlight and soft crease under the roll
  c.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  c.lineWidth = 1.0;
  c.beginPath();
  c.moveTo(-sx * 0.8, -sy + 1.6);
  c.quadraticCurveTo(0, -sy + 0.6, sx * 0.8, -sy + 1.6);
  c.stroke();
  c.strokeStyle = '#8b7f8c';
  c.lineWidth = 1.1;
  c.beginPath();
  c.moveTo(-sx - 3, cuffY);
  c.quadraticCurveTo(0, cuffY + 2.0, sx + 3, cuffY);
  c.stroke();

  drawVStitches(c, -sx, sx, cuffY + 2.2, sy, 4.2, 3.6, 'rgba(84, 8, 20, 0.14)');

  // Faint cream crescent at the front tip only (no sole disc)
  c.beginPath();
  c.ellipse(0, 0, sx - 1.5, sy - 1.5, 0, Math.PI * 0.36, Math.PI * 0.64);
  c.strokeStyle = 'rgba(255, 250, 240, 0.3)';
  c.lineWidth = 1.5;
  c.lineCap = 'round';
  c.stroke();

  // Soft warm highlight on the knit
  c.strokeStyle = 'rgba(255, 212, 218, 0.42)';
  c.lineWidth = 1.7;
  c.beginPath();
  c.moveTo(-sx * 0.62, cuffY + 6);
  c.quadraticCurveTo(-sx * 0.6, -sy * 0.05, -sx * 0.1, -sy * 0.12);
  c.stroke();

  c.restore();

  c.beginPath();
  c.ellipse(0, 0, sx, sy, 0, 0, Math.PI * 2);
  c.strokeStyle = '#560813';
  c.lineWidth = 1.7;
  c.stroke();

  c.restore();
}

/** Clamp-free quadratic Bezier x at a given y (bisection on the curve parameter). */
export function quadXAtY(
  y: number,
  x0: number,
  y0: number,
  xc: number,
  yc: number,
  x1: number,
  y1: number,
): number {
  const yAt = (t: number) => (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * yc + t * t * y1;
  const rising = y1 >= y0;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 16; i++) {
    const m = (lo + hi) / 2;
    if (yAt(m) < y === rising) lo = m;
    else hi = m;
  }
  const t = (lo + hi) / 2;
  return (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * xc + t * t * x1;
}

/**
 * Front leg sock shaft (seated idle legs). `edgeL` / `edgeR` return the sock's left / right x at a y,
 * so the sock follows the leg-line curves. Reads as a round knitted tube: elliptical rim seen slightly
 * from above, puffy rib cuff, convex sides and a rounded paw dome that overhangs the toe.
 */
export function drawKnitSockShaft2D(
  c: CanvasRenderingContext2D,
  yTop: number,
  yBot: number,
  edgeL: (y: number) => number,
  edgeR: (y: number) => number,
): void {
  const toeY = yBot - 1.5;
  const rimH = 3.0;
  const cuffY = yTop + 5.2;
  const cuffH = 2.4;
  const N = 10;
  // Lower half of an ellipse, left to right (front arc of a cylinder seen from above)
  const front = (cx: number, cy: number, rx: number, ry: number) => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const th = Math.PI - (Math.PI * i) / N;
      pts.push([cx + rx * Math.cos(th), cy + ry * Math.sin(th)]);
    }
    return pts;
  };
  // Convex sides: the middle bulges out by ~1 px, the ends sit on the leg lines
  const bulge = (y: number) => {
    const t = Math.max(0, Math.min(1, (y - yTop) / (toeY - yTop)));
    return 1.0 * Math.sin(Math.PI * t);
  };
  const L = (y: number) => edgeL(y) - bulge(y);
  const R = (y: number) => edgeR(y) + bulge(y);

  const rimPts = front((edgeL(yTop) + edgeR(yTop)) / 2, yTop, (edgeR(yTop) - edgeL(yTop)) / 2, rimH);
  const cuffCx = (L(cuffY) + R(cuffY)) / 2;
  const cuffRx = (R(cuffY) - L(cuffY)) / 2 + 0.7;
  const cuffPts = front(cuffCx, cuffY, cuffRx, cuffH);
  // Paw dome: round bottom that overhangs the body silhouette by ~1.3 px on each side
  const toeCx = (edgeL(toeY) + edgeR(toeY)) / 2;
  const toeRx = (edgeR(toeY) - edgeL(toeY)) / 2 + 1.3;
  const toeRy = 5.0;
  const dome: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const th = (Math.PI * i) / N;
    dome.push([toeCx + toeRx * Math.cos(th), toeY + toeRy * Math.sin(th)]);
  }

  const sockPath = () => {
    c.beginPath();
    c.moveTo(rimPts[0][0], rimPts[0][1]);
    for (const p of rimPts) c.lineTo(p[0], p[1]);
    for (let i = 0; i <= 8; i++) {
      const y = yTop + ((toeY - yTop) * i) / 8;
      c.lineTo(R(y), y);
    }
    for (const p of dome) c.lineTo(p[0], p[1]);
    for (let i = 8; i >= 0; i--) {
      const y = yTop + ((toeY - yTop) * i) / 8;
      c.lineTo(L(y), y);
    }
    c.closePath();
  };

  c.save();
  sockPath();
  c.fillStyle = knitBodyGradient(c, yTop, yBot + 3);
  c.fill();

  c.save();
  c.clip();

  // Puffy rolled rib cuff: band between the rim arc and the lower cuff arc
  c.beginPath();
  c.moveTo(rimPts[0][0] - 2, rimPts[0][1] - 2);
  for (const p of rimPts) c.lineTo(p[0], p[1]);
  for (let i = cuffPts.length - 1; i >= 0; i--) c.lineTo(cuffPts[i][0], cuffPts[i][1]);
  c.lineTo(cuffPts[0][0] - 2, cuffPts[0][1] + 1);
  c.closePath();
  c.fillStyle = knitCuffGradient(c, yTop, cuffY + cuffH);
  c.fill();

  // Vertical rib grooves that follow the cylinder
  c.strokeStyle = 'rgba(139, 127, 140, 0.3)';
  c.lineWidth = 0.7;
  c.beginPath();
  for (let k = 1; k < 8; k++) {
    const th = Math.PI - (Math.PI * k) / 8;
    const rx0 = (edgeL(yTop) + edgeR(yTop)) / 2 + ((edgeR(yTop) - edgeL(yTop)) / 2) * Math.cos(th);
    const ry0 = yTop + rimH * Math.sin(th);
    const rx1 = cuffCx + cuffRx * Math.cos(th);
    const ry1 = cuffY + cuffH * Math.sin(th);
    c.moveTo(rx0, ry0 + 0.6);
    c.lineTo(rx1, ry1 - 0.4);
  }
  c.stroke();

  // Soft highlight on the rolled rim, upper-left side only
  c.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  c.lineWidth = 0.9;
  c.beginPath();
  const hiCx = (edgeL(yTop) + edgeR(yTop)) / 2;
  const hiRx = (edgeR(yTop) - edgeL(yTop)) / 2 - 1.6;
  for (let i = 0; i <= 5; i++) {
    const th = Math.PI * (0.92 - (0.32 * i) / 5);
    const px = hiCx + hiRx * Math.cos(th);
    const py = yTop + (rimH - 1.0) * Math.sin(th);
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
  c.stroke();

  // Crease under the roll
  c.strokeStyle = '#8b7f8c';
  c.lineWidth = 0.9;
  c.beginPath();
  c.moveTo(cuffPts[0][0], cuffPts[0][1]);
  for (const p of cuffPts) c.lineTo(p[0], p[1]);
  c.stroke();

  drawVStitches(
    c,
    Math.min(L(cuffY), L(toeY)) - 3,
    Math.max(R(cuffY), R(toeY)) + 3,
    cuffY + cuffH + 1.2,
    yBot + 3,
    4.0,
    3.5,
    'rgba(84, 8, 20, 0.14)',
  );

  // Soft knit highlight along the outer side of the body
  c.strokeStyle = 'rgba(255, 212, 218, 0.4)';
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(L(cuffY + 4) + 2.4, cuffY + 4);
  c.quadraticCurveTo(L(toeY - 4) + 2.6, (cuffY + toeY) / 2, L(toeY - 4) + 2.6, toeY - 4);
  c.stroke();

  c.restore();

  sockPath();
  c.strokeStyle = '#560813';
  c.lineWidth = 1.7;
  c.lineJoin = 'round';
  c.stroke();
  c.restore();
}

/**
 * Sock over a plump arm paw dome (same geometry as drawPlumpCatArm's pawRx/pawRy).
 * `ux, uy` is the unit direction from shoulder to paw; the cuff sits on the shoulder side.
 */
export function drawKnitSockPaw2D(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  ux: number,
  uy: number,
): void {
  const dx = rx + 1.4;
  const dy = ry + 1.2;

  c.save();
  c.beginPath();
  c.ellipse(x, y, dx, dy, 0, 0, Math.PI * 2);
  c.fillStyle = knitBodyGradient(c, y - dy, y + dy);
  c.fill();

  c.save();
  c.clip();

  drawVStitches(c, x - dx, x + dx, y - dy, y + dy, 4.4, 4.0, 'rgba(84, 8, 20, 0.14)');

  // Cream ribbed cuff band on the shoulder side of the paw dome
  const shoulderAng = Math.atan2(-uy, -ux);
  const cuffRx = dx - 2.6;
  const cuffRy = dy - 2.4;
  c.beginPath();
  c.ellipse(x, y, cuffRx, cuffRy, 0, shoulderAng - 0.95, shoulderAng + 0.95);
  c.strokeStyle = '#fffdf9';
  c.lineWidth = 4.6;
  c.lineCap = 'butt';
  c.stroke();
  c.beginPath();
  c.ellipse(x, y, cuffRx + 2.3, cuffRy + 2.3, 0, shoulderAng - 0.95, shoulderAng + 0.95);
  c.strokeStyle = '#8b7f8c';
  c.lineWidth = 0.9;
  c.stroke();
  c.beginPath();
  c.ellipse(x, y, cuffRx - 2.3, cuffRy - 2.3, 0, shoulderAng - 0.95, shoulderAng + 0.95);
  c.stroke();

  c.restore();

  c.beginPath();
  c.ellipse(x, y, dx, dy, 0, 0, Math.PI * 2);
  c.strokeStyle = '#560813';
  c.lineWidth = 1.7;
  c.stroke();
  c.restore();
}

/**
 * Knitted cushion under the cat's rear: oatmeal knit centre with two crimson stripe rings
 * and a plump crimson rolled rim. `x, y` is the cushion centre, `tilt` follows the keyboard tilt.
 */
export function drawKnitMat2D(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  tilt: number,
  sleep: number,
  bob: number,
): void {
  const rx = 92;
  const ry = 17;

  c.save();
  c.translate(x, y + bob);
  c.rotate(tilt);
  c.scale(1, 1 - 0.05 * sleep);

  // Soft contact shadow on the keyboard
  c.beginPath();
  c.ellipse(4, ry * 0.6, rx + 5, ry * 0.62, 0, 0, Math.PI * 2);
  c.fillStyle = 'rgba(20, 8, 14, 0.24)';
  c.fill();

  // Plump crimson rolled rim
  c.beginPath();
  c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = knitBodyGradient(c, -ry, ry);
  c.fill();
  c.save();
  c.clip();
  drawVStitches(c, -rx, rx, -ry, ry, 5.2, 4.2, 'rgba(84, 8, 20, 0.24)');
  c.beginPath();
  c.ellipse(0, 0, rx - 4, ry - 4, 0, Math.PI * 1.08, Math.PI * 1.92);
  c.strokeStyle = 'rgba(255, 212, 218, 0.5)';
  c.lineWidth = 2.2;
  c.stroke();
  c.restore();
  c.beginPath();
  c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  c.strokeStyle = '#560813';
  c.lineWidth = 1.9;
  c.stroke();

  // Oatmeal knit centre
  const cx = rx - 11;
  const cy = ry - 5.5;
  c.beginPath();
  c.ellipse(0, 0, cx, cy, 0, 0, Math.PI * 2);
  const centre = c.createLinearGradient(0, -cy, 0, cy);
  centre.addColorStop(0, '#fffdf7');
  centre.addColorStop(0.6, '#f1ebe4');
  centre.addColorStop(1, '#cfc6c0');
  c.fillStyle = centre;
  c.fill();
  c.save();
  c.clip();
  drawVStitches(c, -cx, cx, -cy, cy, 6.4, 4.4, 'rgba(139, 127, 140, 0.34)');
  c.strokeStyle = '#c61c31';
  c.lineWidth = 2.6;
  c.beginPath();
  c.ellipse(0, 0, cx - 11, cy - 4.8, 0, 0, Math.PI * 2);
  c.stroke();
  c.lineWidth = 1.7;
  c.beginPath();
  c.ellipse(0, 0, cx - 21, cy - 9.6, 0, 0, Math.PI * 2);
  c.stroke();
  c.restore();
  c.beginPath();
  c.ellipse(0, 0, cx, cy, 0, 0, Math.PI * 2);
  c.strokeStyle = '#8b7f8c';
  c.lineWidth = 1.4;
  c.stroke();

  c.restore();
}
