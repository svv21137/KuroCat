// Procedural 3D drum kit for the piano stage: ebony-lacquer shells to match the concert grand,
// chrome hardware, brass cymbals and a paw-print bass-drum head. World coordinates (stage root),
// cat sits on the bench at x=0 facing +Z.
import * as THREE from 'three';
import type { DrumKind } from './pianoDrums';

export type DrumPaw = 'L' | 'R';

export interface DrumPiece {
  /** Object that wobbles/pulses on a hit */
  obj: THREE.Object3D;
  /** World-space point where the stick tip lands */
  strike: THREE.Vector3;
  cymbal: boolean;
  paw: DrumPaw;
  /** Base rotation of obj (cymbal wobble is added on top) */
  baseRot: THREE.Euler;
}

export interface DrumKit3D {
  group: THREE.Group;
  pieces: Record<DrumKind, DrumPiece>;
  sticks: Record<DrumPaw, THREE.Group>;
  beater: THREE.Group;
  kickHead: THREE.Mesh;
  dispose: () => void;
}

export const DRUM_STICK_LEN = 0.36;

function pawPrintTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f3eee4';
  g.fillRect(0, 0, 512, 512);
  // Thin gold ring, then a black paw print
  g.strokeStyle = '#b8902f';
  g.lineWidth = 10;
  g.beginPath();
  g.arc(256, 256, 236, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#16120f';
  g.beginPath();
  g.ellipse(256, 300, 78, 66, 0, 0, Math.PI * 2);
  g.fill();
  for (const [x, y, rx, ry, rot] of [
    [168, 214, 30, 38, -0.35],
    [222, 178, 30, 40, -0.1],
    [290, 178, 30, 40, 0.1],
    [344, 214, 30, 38, 0.35],
  ] as const) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildDrumKit3D(): DrumKit3D {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  const lacquer = track(
    new THREE.MeshPhysicalMaterial({ color: 0x0b0a0d, roughness: 0.32, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.08 }),
  );
  const chrome = track(new THREE.MeshStandardMaterial({ color: 0xd9dde3, roughness: 0.18, metalness: 1 }));
  const head = track(new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.62, metalness: 0 }));
  const brass = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xdcb45a,
      emissive: 0x2a1d06,
      roughness: 0.34,
      metalness: 0.6,
      clearcoat: 0.4,
      side: THREE.DoubleSide,
    }),
  );
  const wood = track(new THREE.MeshStandardMaterial({ color: 0xd6b07a, roughness: 0.55 }));
  const felt = track(new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.9 }));
  const kickTex = track(pawPrintTexture());
  const kickFront = track(new THREE.MeshStandardMaterial({ map: kickTex, roughness: 0.6 }));

  const group = new THREE.Group();
  group.name = 'kc-drum-kit';

  const cyl = (r1: number, r2: number, h: number, seg = 24, open = false) =>
    track(new THREE.CylinderGeometry(r1, r2, h, seg, 1, open));

  /** Stand tube from the floor up to `top` (world), with a small tripod. */
  const stand = (x: number, z: number, top: number): void => {
    const tube = new THREE.Mesh(cyl(0.008, 0.008, top, 10), chrome);
    tube.position.set(x, top / 2, z);
    group.add(tube);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const leg = new THREE.Mesh(cyl(0.006, 0.006, 0.2, 8), chrome);
      leg.position.set(x + Math.cos(a) * 0.08, 0.06, z + Math.sin(a) * 0.08);
      leg.rotation.set(Math.sin(a) * 1.05, 0, -Math.cos(a) * 1.05);
      group.add(leg);
    }
  };

  /** Drum with axis along local +Y, top head at +depth/2. */
  const drum = (r: number, depth: number, lugs: number): THREE.Group => {
    const g = new THREE.Group();
    const shell = new THREE.Mesh(cyl(r, r, depth, 40, true), lacquer);
    g.add(shell);
    for (const s of [1, -1]) {
      const disc = new THREE.Mesh(track(new THREE.CircleGeometry(r * 0.985, 40)), head);
      disc.rotation.x = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      disc.position.y = (s * depth) / 2;
      g.add(disc);
      const hoop = new THREE.Mesh(track(new THREE.TorusGeometry(r, 0.008, 8, 48)), chrome);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = (s * depth) / 2;
      g.add(hoop);
    }
    const lugGeo = track(new THREE.BoxGeometry(0.014, Math.min(0.06, depth * 0.4), 0.012));
    for (let i = 0; i < lugs; i++) {
      const a = (i / lugs) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, chrome);
      lug.position.set(Math.cos(a) * (r + 0.006), 0, Math.sin(a) * (r + 0.006));
      lug.rotation.y = -a;
      g.add(lug);
    }
    return g;
  };

  /** Lathe cymbal: small bell, gently sloping bow, slightly upturned edge. */
  const cymbal = (r: number): THREE.Mesh => {
    const pts: THREE.Vector2[] = [];
    pts.push(new THREE.Vector2(0.004, 0.028));
    pts.push(new THREE.Vector2(r * 0.16, 0.024));
    pts.push(new THREE.Vector2(r * 0.22, 0.012));
    for (let i = 1; i <= 10; i++) {
      const u = i / 10;
      pts.push(new THREE.Vector2(r * (0.22 + 0.78 * u), 0.012 - 0.016 * u + 0.004 * u * u * u));
    }
    const m = new THREE.Mesh(track(new THREE.LatheGeometry(pts, 56)), brass);
    return m;
  };

  const pieces = {} as Record<DrumKind, DrumPiece>;
  const toCat = (p: THREE.Vector3, d: number): THREE.Vector3 => {
    const v = new THREE.Vector3(-p.x, 0, -0.2 - p.z).normalize();
    return p.clone().addScaledVector(v, d);
  };
  const tiltToCat = (obj: THREE.Object3D, amount: number): void => {
    const dir = new THREE.Vector3(-obj.position.x, 0, -0.2 - obj.position.z).normalize();
    // Tip the top surface toward the cat (rotate about the horizontal axis perpendicular to dir)
    const axis = new THREE.Vector3(dir.z, 0, -dir.x);
    obj.quaternion.setFromAxisAngle(axis, -amount);
  };
  const reg = (kind: DrumKind, obj: THREE.Object3D, strike: THREE.Vector3, isCymbal: boolean, paw: DrumPaw): void => {
    pieces[kind] = { obj, strike, cymbal: isCymbal, paw, baseRot: obj.rotation.clone() };
  };

  // Bass drum lying on its side, front head (paw print) toward the audience
  const kick = drum(0.27, 0.34, 10);
  kick.rotation.x = Math.PI / 2;
  kick.position.set(0, 0.26, 1.0);
  group.add(kick);
  const kickHead = new THREE.Mesh(track(new THREE.CircleGeometry(0.265, 48)), kickFront);
  kickHead.position.set(0, 0.26, 1.0 + 0.172);
  group.add(kickHead);
  for (const s of [1, -1]) {
    const spur = new THREE.Mesh(cyl(0.006, 0.006, 0.2, 8), chrome);
    spur.position.set(s * 0.24, 0.07, 1.06);
    spur.rotation.z = s * 0.6;
    group.add(spur);
  }
  reg('kick', kick, new THREE.Vector3(0, 0.26, 0.82), false, 'R');
  // Pedal beater against the batter head (swings on a kick)
  const beater = new THREE.Group();
  beater.position.set(0, 0.06, 0.7);
  const shaft = new THREE.Mesh(cyl(0.005, 0.005, 0.2, 8), chrome);
  shaft.position.y = 0.1;
  beater.add(shaft);
  const ball = new THREE.Mesh(track(new THREE.SphereGeometry(0.03, 16, 12)), felt);
  ball.position.y = 0.2;
  beater.add(ball);
  group.add(beater);

  // Snare between the knees, chrome shell
  const snare = drum(0.16, 0.13, 8);
  (snare.children[0] as THREE.Mesh).material = chrome;
  snare.position.set(0.04, 0.635, 0.62);
  tiltToCat(snare, 0.14);
  group.add(snare);
  stand(0.04, 0.62, 0.57);
  reg('snare', snare, toCat(new THREE.Vector3(0.04, 0.705, 0.62), 0.03), false, 'R');
  pieces['snare-soft'] = { ...pieces.snare };

  // Rack toms on the bass drum
  const tomHi = drum(0.12, 0.11, 6);
  tomHi.position.set(0.15, 0.8, 0.9);
  tiltToCat(tomHi, 0.42);
  group.add(tomHi);
  reg('tom-hi', tomHi, toCat(new THREE.Vector3(0.15, 0.85, 0.9), 0.03), false, 'L');
  const tomMid = drum(0.135, 0.12, 6);
  tomMid.position.set(-0.16, 0.8, 0.9);
  tiltToCat(tomMid, 0.42);
  group.add(tomMid);
  reg('tom-mid', tomMid, toCat(new THREE.Vector3(-0.16, 0.85, 0.9), 0.03), false, 'R');
  for (const t of [tomHi, tomMid]) {
    const arm = new THREE.Mesh(cyl(0.007, 0.007, 0.32, 8), chrome);
    arm.position.set(t.position.x * 0.6, 0.6, 0.98);
    arm.rotation.z = -Math.sign(t.position.x) * 0.5;
    group.add(arm);
  }

  // Floor tom on the cat's right
  const floorTom = drum(0.18, 0.3, 8);
  floorTom.position.set(-0.5, 0.45, 0.56);
  group.add(floorTom);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    const leg = new THREE.Mesh(cyl(0.007, 0.007, 0.42, 8), chrome);
    leg.position.set(-0.5 + Math.cos(a) * 0.2, 0.2, 0.56 + Math.sin(a) * 0.2);
    leg.rotation.set(Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12);
    group.add(leg);
  }
  reg('tom-lo', floorTom, toCat(new THREE.Vector3(-0.5, 0.6, 0.56), 0.05), false, 'R');

  // Hi-hat on the cat's left: two cymbals on a rod
  const hat = new THREE.Group();
  const hatBottom = cymbal(0.16);
  hatBottom.rotation.x = Math.PI;
  hatBottom.position.y = -0.006;
  hat.add(hatBottom);
  hat.add(cymbal(0.16));
  hat.position.set(0.48, 0.86, 0.58);
  group.add(hat);
  stand(0.48, 0.58, 0.89);
  reg('hat', hat, toCat(new THREE.Vector3(0.48, 0.885, 0.58), 0.08), true, 'L');
  pieces['hat-open'] = { ...pieces.hat };

  // Ride (cat's left, high) and crash (cat's right, high)
  const ride = new THREE.Group();
  ride.add(cymbal(0.22));
  ride.position.set(0.82, 1.12, 0.78);
  tiltToCat(ride, 0.3);
  group.add(ride);
  stand(0.82, 0.78, 1.1);
  reg('ride', ride, toCat(new THREE.Vector3(0.82, 1.14, 0.78), 0.12), true, 'L');
  const crash = new THREE.Group();
  crash.add(cymbal(0.2));
  crash.position.set(-0.78, 1.3, 0.8);
  tiltToCat(crash, 0.38);
  group.add(crash);
  stand(-0.78, 0.8, 1.28);
  reg('crash', crash, toCat(new THREE.Vector3(-0.78, 1.32, 0.8), 0.13), true, 'R');

  // Re-capture base rotations after tilting
  for (const p of Object.values(pieces)) p.baseRot = p.obj.rotation.clone();

  const stick = (): THREE.Group => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(cyl(0.0075, 0.011, DRUM_STICK_LEN, 10), wood);
    body.position.y = DRUM_STICK_LEN / 2;
    g.add(body);
    const tip = new THREE.Mesh(track(new THREE.SphereGeometry(0.011, 10, 8)), wood);
    tip.scale.set(1, 1.4, 1);
    tip.position.y = DRUM_STICK_LEN + 0.004;
    g.add(tip);
    group.add(g);
    return g;
  };
  const sticks = { L: stick(), R: stick() };

  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return {
    group,
    pieces,
    sticks,
    beater,
    kickHead,
    dispose: () => {
      group.removeFromParent();
      for (const d of disposables) d.dispose();
    },
  };
}
