import * as THREE from 'three';

// =============================================================================
// 3D Solo Violin + Bow for the cat performer (real proportions, scaled 1 cm ≈ 0.0101 units)
// Violin local frame: +X runs tail -> scroll, +Y is the top-plate normal, Z is body width.
// Bow local frame: +X runs frog -> tip, hair hangs on -Y below the stick, origin at the frog grip.
// =============================================================================

export const VIOLIN_BRIDGE_X = 0.163;
export const VIOLIN_NUT_X = 0.489;
export const VIOLIN_TOP_Y = 0.039;
export const VIOLIN_STRING_Y_AT_BRIDGE = VIOLIN_TOP_Y + 0.034;
export const BOW_LEN = 0.74;
/** Hair sits this far below the stick axis (bow local -Y). */
export const BOW_HAIR_DROP = 0.013;

export interface Violin3D {
  violin: THREE.Group;
  bow: THREE.Group;
  dispose(): void;
}

// Half-width profile of the body outline (x along body, tail at 0, neck joint at 0.358)
const BODY_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.0, 0.0],
  [0.006, 0.05],
  [0.026, 0.086],
  [0.066, 0.103],
  [0.108, 0.102],
  [0.138, 0.091],
  [0.156, 0.074],
  [0.162, 0.064],
  [0.178, 0.056],
  [0.196, 0.054],
  [0.214, 0.058],
  [0.226, 0.066],
  [0.232, 0.077],
  [0.256, 0.085],
  [0.292, 0.083],
  [0.324, 0.069],
  [0.347, 0.044],
  [0.358, 0.0],
];

function bodyShape(): THREE.Shape {
  const top = new THREE.SplineCurve(BODY_PROFILE.map(([x, w]) => new THREE.Vector2(x, w))).getPoints(80);
  const bottom = top
    .slice()
    .reverse()
    .map((p) => new THREE.Vector2(p.x, -p.y));
  return new THREE.Shape([...top, ...bottom.slice(1)]);
}

function box(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = true;
  return m;
}

/** Thin straight rod between two points (strings, bow stick). */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, seg = 6): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg, 1), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

/** One f-hole: an S-shaped dark slot with round eyes at both ends, lying on the top plate. */
function fHole(zSide: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const s = zSide;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.118, 0, s * 0.046),
    new THREE.Vector3(0.136, 0, s * 0.040),
    new THREE.Vector3(0.163, 0, s * 0.036),
    new THREE.Vector3(0.19, 0, s * 0.034),
    new THREE.Vector3(0.208, 0, s * 0.027),
  ]);
  const slot = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.0024, 6, false), mat);
  slot.scale.y = 0.25;
  g.add(slot);
  for (const [x, z] of [
    [0.118, s * 0.046],
    [0.208, s * 0.027],
  ] as const) {
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.002, 12), mat);
    eye.position.set(x, 0, z);
    g.add(eye);
  }
  g.position.y = VIOLIN_TOP_Y + 0.0006;
  return g;
}

export function buildViolin3D(): Violin3D {
  const geos: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.Object3D>(o: T): T => {
    o.traverse((c) => {
      const mesh = c as THREE.Mesh;
      if (mesh.isMesh) geos.push(mesh.geometry);
    });
    return o;
  };

  // Warm amber-red oil varnish over flamed maple / spruce, with a glossy clearcoat
  const varnish = new THREE.MeshPhysicalMaterial({
    color: 0x9a4316,
    roughness: 0.32,
    clearcoat: 0.85,
    clearcoatRoughness: 0.18,
    sheen: 0.25,
    sheenColor: new THREE.Color(0xffb36b),
  });
  const ebony = new THREE.MeshStandardMaterial({ color: 0x141012, roughness: 0.38, metalness: 0.05 });
  const maple = new THREE.MeshStandardMaterial({ color: 0xe2c28f, roughness: 0.6 });
  const hole = new THREE.MeshBasicMaterial({ color: 0x1a0c05 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: 0.22, metalness: 0.9 });
  const gut = new THREE.MeshStandardMaterial({ color: 0xc9a25a, roughness: 0.3, metalness: 0.75 });
  const purflingMat = new THREE.MeshStandardMaterial({ color: 0x2a140a, roughness: 0.5 });

  const violin = new THREE.Group();
  violin.name = 'kc-violin';

  // Body: outline extruded with a soft bevel, so the plates read as gently arched
  const body = new THREE.Mesh(
    new THREE.ExtrudeGeometry(bodyShape(), {
      depth: 0.031,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.005,
      bevelSegments: 4,
      curveSegments: 6,
    }),
    varnish,
  );
  body.rotation.x = -Math.PI / 2; // shape XY -> violin XZ, extrusion -> +Y
  body.castShadow = true;
  violin.add(body);

  // Purfling: thin dark inlay just inside the edge of the top plate
  const purfPts = new THREE.SplineCurve(BODY_PROFILE.map(([x, w]) => new THREE.Vector2(x, Math.max(0, w - 0.006))))
    .getPoints(60);
  for (const side of [1, -1]) {
    const c = new THREE.CatmullRomCurve3(
      purfPts.filter((p) => p.x > 0.004 && p.x < 0.354).map((p) => new THREE.Vector3(p.x, VIOLIN_TOP_Y + 0.0004, side * p.y)),
    );
    const purf = new THREE.Mesh(new THREE.TubeGeometry(c, 60, 0.0011, 4, false), purflingMat);
    purf.scale.y = 0.3;
    violin.add(purf);
  }

  violin.add(fHole(1, hole), fHole(-1, hole));

  // Neck + fingerboard (ebony, tapering toward the nut, raised over the body)
  const neck = box(0.142, 0.022, 0.025, varnish);
  neck.position.set(0.42, VIOLIN_TOP_Y + 0.002, 0);
  violin.add(neck);
  const fbLen = VIOLIN_NUT_X - 0.215;
  const fbGeo = new THREE.BoxGeometry(fbLen, 0.009, 0.042);
  const fbPos = fbGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fbPos.count; i++) {
    const t = (fbPos.getX(i) + fbLen / 2) / fbLen; // 0 at body end, 1 at nut
    fbPos.setZ(i, fbPos.getZ(i) * (1 - 0.42 * t));
    fbPos.setY(i, fbPos.getY(i) + (1 - t) * 0.008); // projection: board rises over the body
  }
  fbGeo.computeVertexNormals();
  const fingerboard = new THREE.Mesh(fbGeo, ebony);
  fingerboard.position.set(0.215 + fbLen / 2, VIOLIN_TOP_Y + 0.018, 0);
  fingerboard.castShadow = true;
  violin.add(fingerboard);
  const nut = box(0.004, 0.005, 0.025, ebony);
  nut.position.set(VIOLIN_NUT_X, VIOLIN_TOP_Y + 0.025, 0);
  violin.add(nut);

  // Pegbox, four ebony pegs and the carved scroll
  const pegbox = new THREE.Group();
  pegbox.position.set(VIOLIN_NUT_X + 0.002, VIOLIN_TOP_Y + 0.008, 0);
  pegbox.rotation.z = -0.32;
  violin.add(pegbox);
  const cheekGeoLen = 0.072;
  for (const z of [0.0105, -0.0105]) {
    const cheek = box(cheekGeoLen, 0.026, 0.004, varnish);
    cheek.position.set(cheekGeoLen / 2, 0, z);
    pegbox.add(cheek);
  }
  const floor = box(cheekGeoLen, 0.004, 0.025, varnish);
  floor.position.set(cheekGeoLen / 2, -0.012, 0);
  pegbox.add(floor);
  for (let i = 0; i < 4; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const peg = new THREE.Group();
    peg.position.set(0.014 + i * 0.015, 0.002, 0);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0018, 0.05, 8), ebony);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = side * 0.022;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 12, 8), ebony);
    head.scale.set(0.55, 1.0, 0.35);
    head.position.z = side * 0.05;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.003, 10), maple);
    collar.rotation.x = Math.PI / 2;
    collar.position.z = side * 0.043;
    peg.add(shaft, head, collar);
    pegbox.add(peg);
  }
  const scroll = new THREE.Group();
  scroll.position.set(cheekGeoLen + 0.012, 0.004, 0);
  pegbox.add(scroll);
  const volute = new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.0072, 10, 28, Math.PI * 1.7), varnish);
  volute.rotation.z = Math.PI * 0.35;
  scroll.add(volute);
  const eyeScroll = new THREE.Mesh(new THREE.SphereGeometry(0.0072, 12, 10), varnish);
  eyeScroll.scale.z = 1.7;
  scroll.add(eyeScroll);

  // Bridge (light maple, arched top, feet straddling the f-hole notches)
  const bridgeH = VIOLIN_STRING_Y_AT_BRIDGE - VIOLIN_TOP_Y;
  const bridgeShape = new THREE.Shape();
  bridgeShape.moveTo(-0.021, 0);
  bridgeShape.lineTo(-0.009, 0);
  bridgeShape.quadraticCurveTo(0, 0.012, 0.009, 0);
  bridgeShape.lineTo(0.021, 0);
  bridgeShape.lineTo(0.019, bridgeH * 0.78);
  bridgeShape.quadraticCurveTo(0, bridgeH * 1.06, -0.019, bridgeH * 0.78);
  bridgeShape.closePath();
  const bridge = new THREE.Mesh(new THREE.ExtrudeGeometry(bridgeShape, { depth: 0.004, bevelEnabled: false }), maple);
  bridge.rotation.y = Math.PI / 2; // shape X -> violin Z (width), extrusion along violin X
  bridge.position.set(VIOLIN_BRIDGE_X - 0.002, VIOLIN_TOP_Y, 0);
  violin.add(bridge);

  // Tailpiece, saddle button and chinrest (ebony)
  const tail = box(0.11, 0.007, 0.036, ebony);
  tail.position.set(0.068, VIOLIN_TOP_Y + 0.011, 0);
  tail.rotation.z = -0.06;
  violin.add(tail);
  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 12), ebony);
  button.rotation.z = Math.PI / 2;
  button.position.set(-0.003, 0.018, 0);
  violin.add(button);
  const chinrest = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.012, 24), ebony);
  chinrest.scale.z = 0.72;
  chinrest.position.set(0.035, VIOLIN_TOP_Y + 0.01, 0.042);
  violin.add(chinrest);

  // Four strings: G D (silver-wound) A E (steel), tail -> bridge -> nut
  const stringZBridge = [0.0165, 0.0055, -0.0055, -0.0165];
  const stringZNut = [0.0084, 0.0028, -0.0028, -0.0084];
  for (let i = 0; i < 4; i++) {
    const r = [0.0011, 0.0009, 0.0008, 0.0006][i];
    const mat = i < 2 ? gut : steel;
    const a = new THREE.Vector3(0.118, VIOLIN_TOP_Y + 0.016, stringZBridge[i] * 0.8);
    const b = new THREE.Vector3(VIOLIN_BRIDGE_X, VIOLIN_STRING_Y_AT_BRIDGE, stringZBridge[i]);
    const c = new THREE.Vector3(VIOLIN_NUT_X, VIOLIN_TOP_Y + 0.028, stringZNut[i]);
    violin.add(rod(a, b, r, mat), rod(b, c, r, mat));
  }

  // ---- Bow: pernambuco stick, ebony frog with mother-of-pearl eye, horsehair, ivory tip ----
  const bow = new THREE.Group();
  bow.name = 'kc-violin-bow';
  const stickMat = new THREE.MeshStandardMaterial({ color: 0x5a2a14, roughness: 0.4 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.85 });
  const ivory = new THREE.MeshStandardMaterial({ color: 0xf6f0e2, roughness: 0.35 });
  const pearl = new THREE.MeshStandardMaterial({ color: 0xe8f0ff, roughness: 0.15, metalness: 0.3 });
  // Stick has the classic inward camber: highest gap at the middle
  const stickCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.012, 0, 0),
    new THREE.Vector3(BOW_LEN * 0.35, -0.004, 0),
    new THREE.Vector3(BOW_LEN * 0.7, -0.003, 0),
    new THREE.Vector3(BOW_LEN, 0.002, 0),
  ]);
  const stick = new THREE.Mesh(new THREE.TubeGeometry(stickCurve, 40, 0.0042, 8, false), stickMat);
  stick.castShadow = true;
  bow.add(stick);
  const hair = box(BOW_LEN - 0.03, 0.0012, 0.0085, hairMat);
  hair.position.set((BOW_LEN - 0.03) / 2 + 0.018, -BOW_HAIR_DROP, 0);
  bow.add(hair);
  const frog = box(0.044, 0.016, 0.011, ebony);
  frog.position.set(0.012, -0.0075, 0);
  bow.add(frog);
  const eyeP = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.0115, 12), pearl);
  eyeP.rotation.x = Math.PI / 2;
  eyeP.position.set(0.012, -0.007, 0);
  bow.add(eyeP);
  const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.012, 10), steel);
  screw.rotation.z = Math.PI / 2;
  screw.position.set(-0.016, 0, 0);
  bow.add(screw);
  const tip = box(0.012, 0.017, 0.008, ivory);
  tip.position.set(BOW_LEN - 0.002, -0.006, 0);
  bow.add(tip);

  track(violin);
  track(bow);
  const mats = [varnish, ebony, maple, hole, steel, gut, purflingMat, stickMat, hairMat, ivory, pearl];
  return {
    violin,
    bow,
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
