import * as THREE from 'three';
import { Spring1D, TaperTube3D, clamp, mix, smoothstep } from './keyboard3d';
import {
  KnitRibbon3D,
  buildNeedleGeometry,
  buildYarnBallGeometry,
  createChristmasScarfKnitMaterial,
  createSatinPropMaterial,
  makeYarnShadowTexture,
} from './christmasScarf3d';
import type { RenderStyle3D } from './furShader3d';

// =============================================================================
// Knitted cloth shader for socks and mat (zero textures, V-stitch from local space)
// mode 'body': crimson knit, 'cream': cream cushion with crimson stripe rings,
// 'sock': crimson sock with cream ribbed cuff, cut above `cutY`.
// =============================================================================

export type KnittedWearMode = 'body' | 'cream' | 'sock';

export function createKnittedWearMaterial(opts: {
  mode: KnittedWearMode;
  radius?: number;
  cols?: number;
  rows?: number;
  cutY?: number;
  cuffY?: number;
}): THREE.ShaderMaterial {
  const modeNum = opts.mode === 'body' ? 0 : opts.mode === 'cream' ? 1 : 2;
  return new THREE.ShaderMaterial({
    uniforms: {
      uLit: { value: new THREE.Color('#eb3648') },
      uMid: { value: new THREE.Color('#c81d32') },
      uShadow: { value: new THREE.Color('#6b0b1a') },
      uRim: { value: new THREE.Color('#ff96a3') },
      uCreamLit: { value: new THREE.Color('#fffdf7') },
      uCreamShadow: { value: new THREE.Color('#cfc6c0') },
      uMode: { value: modeNum },
      uRadius: { value: opts.radius ?? 1 },
      uCutY: { value: opts.cutY ?? 99 },
      uCuffY: { value: opts.cuffY ?? 99 },
      uCols: { value: opts.cols ?? 18 },
      uRows: { value: opts.rows ?? 8 },
      uIs3D: { value: 1 },
    },
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uLit;
      uniform vec3 uMid;
      uniform vec3 uShadow;
      uniform vec3 uRim;
      uniform vec3 uCreamLit;
      uniform vec3 uCreamShadow;
      uniform float uMode;
      uniform float uRadius;
      uniform float uCutY;
      uniform float uCuffY;
      uniform float uCols;
      uniform float uRows;
      uniform float uIs3D;

      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;

      void main() {
        if (uMode > 1.5 && vLocalPos.y > uCutY) discard;

        float ang = atan(vLocalPos.z, vLocalPos.x);
        float radial = length(vLocalPos.xz);
        float along = uMode > 1.5 ? vLocalPos.y : radial;
        vec2 grid = vec2(ang * uCols / 6.2831853, along * uRows);
        vec2 cell = fract(grid);

        // Authentic V-stitch knit grain (same relief curve as the scarf shader)
        float halfX = abs(cell.x - 0.5) * 2.0;
        float vAngle = abs(cell.y - (0.35 + halfX * 0.42));
        float stitchBump = (1.0 - smoothstep(0.08, 0.42, vAngle)) * (1.0 - smoothstep(0.68, 1.0, halfX));
        float knitRelief = (stitchBump - 0.48) * 0.14;

        vec3 baseLit = uLit;
        vec3 baseMid = uMid;
        vec3 baseShadow = uShadow;
        vec3 baseRim = uRim;
        float isCream = 0.0;

        if (uMode > 0.5 && uMode < 1.5) {
          float rr = radial / uRadius;
          float ring = (abs(rr - 0.58) < 0.035 || abs(rr - 0.80) < 0.025) ? 1.0 : 0.0;
          isCream = 1.0 - ring;
        } else if (uMode > 1.5) {
          isCream = vLocalPos.y > uCuffY ? 1.0 : 0.0;
          float ribWave = 0.5 + 0.5 * sin(ang * uCols);
          knitRelief += (ribWave - 0.5) * 0.10 * isCream;
        }

        if (isCream > 0.5) {
          baseLit = uCreamLit;
          baseMid = mix(uCreamShadow, uCreamLit, 0.72);
          baseShadow = uCreamShadow;
          baseRim = vec3(1.0, 0.99, 0.96);
        }

        vec3 col = baseMid;
        if (uIs3D > 0.5) {
          vec3 N = normalize(vNormalV);
          vec3 V = normalize(vViewPos);
          vec3 L = normalize(vec3(-0.34, 0.74, 0.58));
          float ndl = dot(N, L);
          float litT = smoothstep(-0.48, 0.85, ndl);

          vec3 base = mix(baseShadow, baseMid, smoothstep(0.0, 0.54, litT));
          base = mix(base, baseLit, smoothstep(0.46, 1.0, litT));

          float undersideAo = mix(0.80, 1.0, smoothstep(-0.88, 0.22, N.y));
          float ndv = max(dot(N, V), 0.0);
          float velvetRim = pow(1.0 - ndv, 2.35) * (0.26 + 0.14 * litT);
          vec3 H = normalize(L + V);
          float softSpec = pow(max(dot(N, H), 0.0), 10.0) * 0.07;

          col = base * (1.0 + knitRelief) * undersideAo + baseRim * velvetRim + vec3(1.0, 0.88, 0.86) * softSpec;
        } else {
          col = baseMid * (1.0 + knitRelief * 0.45);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

// Knit ribbon shader for the WIP socks and mat (uv driven: u along the strand, v across it).
// baseCream: cream panel with crimson stripes at stripe0/stripe1; otherwise crimson with cream
// cuff (u < cuffU) and cream toe (u > toeU). Same V-stitch relief as the scarf WIP.
export function createKnitRibbonMaterial(opts: {
  baseCream: boolean;
  cols: number;
  rows: number;
  cuffU?: number;
  toeU?: number;
  stripeW?: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uLit: { value: new THREE.Color('#eb3648') },
      uMid: { value: new THREE.Color('#c81d32') },
      uShadow: { value: new THREE.Color('#6b0b1a') },
      uRim: { value: new THREE.Color('#ff96a3') },
      uCreamLit: { value: new THREE.Color('#fbf3e2') },
      uCreamShadow: { value: new THREE.Color('#b59f84') },
      uBaseCream: { value: opts.baseCream ? 1 : 0 },
      uCuffU: { value: opts.cuffU ?? -1 },
      uToeU: { value: opts.toeU ?? 2 },
      uStripe0: { value: -10 },
      uStripe1: { value: -10 },
      uStripeW: { value: opts.stripeW ?? 0.03 },
      uCols: { value: opts.cols },
      uRows: { value: opts.rows },
      uIs3D: { value: 1 },
    },
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uLit;
      uniform vec3 uMid;
      uniform vec3 uShadow;
      uniform vec3 uRim;
      uniform vec3 uCreamLit;
      uniform vec3 uCreamShadow;
      uniform float uBaseCream;
      uniform float uCuffU;
      uniform float uToeU;
      uniform float uStripe0;
      uniform float uStripe1;
      uniform float uStripeW;
      uniform float uCols;
      uniform float uRows;
      uniform float uIs3D;

      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec2 vUv;

      void main() {
        vec2 cell = fract(vec2(vUv.y * uCols, vUv.x * uRows));
        float halfX = abs(cell.x - 0.5) * 2.0;
        float vAngle = abs(cell.y - (0.35 + halfX * 0.42));
        float stitchBump = (1.0 - smoothstep(0.08, 0.42, vAngle)) * (1.0 - smoothstep(0.68, 1.0, halfX));
        float knitRelief = (stitchBump - 0.48) * 0.24;
        // Cream cuff carries a 1x1 rib (knit columns alternate in height)
        float ribOn = (uBaseCream < 0.5 && vUv.x < uCuffU) ? 1.0 : 0.0;
        knitRelief += (0.5 + 0.5 * sin(vUv.y * 3.14159265 * uCols)) * 0.16 * ribOn - 0.08 * ribOn;

        float inStripe = clamp(step(abs(vUv.x - uStripe0), uStripeW) + step(abs(vUv.x - uStripe1), uStripeW), 0.0, 1.0);
        float cream = uBaseCream > 0.5 ? 1.0 - inStripe : ((vUv.x < uCuffU || vUv.x > uToeU) ? 1.0 : 0.0);

        vec3 baseLit = cream > 0.5 ? uCreamLit : uLit;
        vec3 baseMid = cream > 0.5 ? mix(uCreamShadow, uCreamLit, 0.72) : uMid;
        vec3 baseShadow = cream > 0.5 ? uCreamShadow : uShadow;
        vec3 baseRim = cream > 0.5 ? vec3(1.0, 0.99, 0.96) : uRim;

        vec3 col = baseMid;
        if (uIs3D > 0.5) {
          vec3 N = normalize(vNormalV);
          vec3 V = normalize(vViewPos);
          vec3 L = normalize(vec3(-0.34, 0.74, 0.58));
          float litT = smoothstep(-0.48, 0.85, dot(N, L));
          vec3 base = mix(baseShadow, baseMid, smoothstep(0.0, 0.54, litT));
          base = mix(base, baseLit, smoothstep(0.46, 1.0, litT));
          float undersideAo = mix(0.80, 1.0, smoothstep(-0.88, 0.22, N.y));
          float velvetRim = pow(1.0 - max(dot(N, V), 0.0), 2.35) * (0.26 + 0.14 * litT);
          float softSpec = pow(max(dot(N, normalize(L + V)), 0.0), 10.0) * 0.07;
          col = base * (1.0 + knitRelief) * undersideAo + baseRim * velvetRim + vec3(1.0, 0.88, 0.86) * softSpec;
        } else {
          col = baseMid * (1.0 + knitRelief * 0.45);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

// Shared needles + yarn ball + live strand used by the socks and mat WIP scenes.
// Same construction and motion as the scarf/hat props (crossed bamboo, crimson yarn ball).
export interface KnitPropsRigUpdateInput {
  dt: number;
  knitPhase: number;
  pop: number;
  pawL: THREE.Vector3;
  pawR: THREE.Vector3;
  stitchCenter: THREE.Vector3;
  yarnHome: THREE.Vector3;
  yarnCtrl?: THREE.Vector3;
}

export class KnitPropsRig {
  public readonly root = new THREE.Group();

  private readonly yarnBallMat: THREE.ShaderMaterial;
  private readonly bambooMat: THREE.ShaderMaterial;
  private readonly beadMat: THREE.ShaderMaterial;
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly yarnBallRoot = new THREE.Group();
  private readonly yarnBallMesh: THREE.Mesh;
  private readonly yarnShadow: THREE.Mesh;
  private readonly yarnStrand: TaperTube3D;
  private readonly needleL = new THREE.Group();
  private readonly needleR = new THREE.Group();

  private yarnRollX = 0;
  private yarnRollZ = 0;
  private lastStitchHalf = 0;
  private readonly yarnHopSpring = new Spring1D(0, 6.2, 0.52);

  private readonly vDirL = new THREE.Vector3();
  private readonly vDirR = new THREE.Vector3();
  private readonly vUp = new THREE.Vector3(0, 1, 0);
  private readonly vYarnStart = new THREE.Vector3();
  private readonly vYarnEnd = new THREE.Vector3();
  private readonly vYarnCtrl = new THREE.Vector3();

  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor() {
    this.yarnBallMat = createChristmasScarfKnitMaterial({ isCollar: true, patternMode: 3 });
    this.bambooMat = createSatinPropMaterial('#dfb477', '#fff0cf', 0.34, 0.24);
    this.beadMat = createSatinPropMaterial('#e8b23c', '#fff4bd', 0.56, 0.32);
    this.shadowTex = makeYarnShadowTexture();
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });

    const ballGeo = buildYarnBallGeometry(0.185);
    this.yarnBallMesh = new THREE.Mesh(ballGeo, this.yarnBallMat);
    this.yarnBallMesh.renderOrder = 8;
    const shadowGeo = new THREE.PlaneGeometry(0.46, 0.4);
    this.yarnShadow = new THREE.Mesh(shadowGeo, this.shadowMat);
    this.yarnShadow.rotation.x = -Math.PI / 2;
    this.yarnShadow.position.y = -0.178;
    this.yarnShadow.renderOrder = 1;
    this.yarnBallRoot.add(this.yarnShadow, this.yarnBallMesh);
    this.root.add(this.yarnBallRoot);

    this.yarnStrand = new TaperTube3D(10, 6, this.yarnBallMat, 14);
    this.root.add(this.yarnStrand.mesh);

    const { shaftGeo, beadGeo } = buildNeedleGeometry();
    const stitchLoopGeo = new THREE.TorusGeometry(0.017, 0.0085, 6, 12);
    stitchLoopGeo.rotateX(Math.PI / 2);
    const makeNeedle = (group: THREE.Group): void => {
      const shaft = new THREE.Mesh(shaftGeo, this.bambooMat);
      shaft.renderOrder = 22;
      const bead = new THREE.Mesh(beadGeo, this.beadMat);
      bead.renderOrder = 22;
      const stitch = new THREE.Mesh(stitchLoopGeo, this.yarnBallMat);
      stitch.position.y = 0.14;
      stitch.renderOrder = 23;
      group.add(shaft, bead, stitch);
    };
    makeNeedle(this.needleL);
    makeNeedle(this.needleR);
    this.root.add(this.needleL, this.needleR);

    this.disposables.push(
      this.yarnBallMat,
      this.bambooMat,
      this.beadMat,
      this.shadowTex,
      this.shadowMat,
      ballGeo,
      shadowGeo,
      shaftGeo,
      beadGeo,
      stitchLoopGeo,
      this.yarnStrand.mesh.geometry,
    );
  }

  public update(input: KnitPropsRigUpdateInput): void {
    const { dt, knitPhase, pop, pawL, pawR, stitchCenter, yarnHome, yarnCtrl } = input;

    const stitchHalf = Math.floor(knitPhase / Math.PI);
    if (stitchHalf !== this.lastStitchHalf) {
      this.lastStitchHalf = stitchHalf;
      this.yarnHopSpring.kick(0.55);
    }
    const hop = Math.max(0, this.yarnHopSpring.step(0, dt));
    const stitchPulse = 0.5 + 0.5 * Math.sin(knitPhase);
    const crossTap = Math.sin(knitPhase);
    const crossLift = Math.sin(knitPhase * 2.0);

    this.yarnRollX = (this.yarnRollX + dt * (0.28 + stitchPulse * 0.55) * pop) % (Math.PI * 2);
    this.yarnRollZ = (this.yarnRollZ + dt * (0.18 + hop * 0.9) * pop) % (Math.PI * 2);
    this.yarnBallRoot.position.copy(yarnHome);
    this.yarnBallRoot.scale.setScalar(pop);
    this.yarnBallMesh.position.y = hop * 0.035;
    this.yarnBallMesh.rotation.set(this.yarnRollX, 0.35, this.yarnRollZ);
    this.yarnShadow.scale.setScalar(1 - hop * 0.14);

    this.vDirL.set(
      stitchCenter.x + 0.035 - pawL.x,
      stitchCenter.y + 0.088 + crossLift * 0.010 - pawL.y,
      stitchCenter.z + 0.012 - pawL.z,
    );
    if (this.vDirL.lengthSq() > 1e-6) this.vDirL.normalize();
    else this.vDirL.set(0.75, 0.62, 0.16).normalize();
    this.needleL.position.copy(pawL).addScaledVector(this.vDirL, 0.12);
    this.needleL.quaternion.setFromUnitVectors(this.vUp, this.vDirL);
    this.needleL.scale.setScalar(pop);

    this.vDirR.set(
      stitchCenter.x - 0.035 + crossTap * 0.024 - pawR.x,
      stitchCenter.y + 0.095 + crossTap * 0.032 - pawR.y,
      stitchCenter.z + 0.034 + Math.cos(knitPhase) * 0.020 - pawR.z,
    );
    if (this.vDirR.lengthSq() > 1e-6) this.vDirR.normalize();
    else this.vDirR.set(-0.75, 0.62, 0.16).normalize();
    this.needleR.position.copy(pawR).addScaledVector(this.vDirR, 0.12);
    this.needleR.quaternion.setFromUnitVectors(this.vUp, this.vDirR);
    this.needleR.scale.setScalar(pop);

    // Live catenary strand from the yarn ball to the working stitch
    const rightSideBall = yarnHome.x > stitchCenter.x;
    this.vYarnStart.set(
      yarnHome.x + (yarnCtrl ? (rightSideBall ? -0.04 : 0.04) : 0.12) * pop,
      yarnHome.y + 0.13 * pop,
      yarnHome.z + 0.09 * pop,
    );
    const feedPawX = rightSideBall ? pawR.x : pawL.x;
    this.vYarnEnd.set(
      mix(feedPawX, stitchCenter.x, yarnCtrl ? 0.78 : 0.72),
      stitchCenter.y + 0.015 + crossTap * 0.015,
      stitchCenter.z + 0.025,
    );
    const slack = 0.15 - stitchPulse * 0.045;
    if (yarnCtrl) {
      this.vYarnCtrl.set(
        yarnCtrl.x + (rightSideBall ? 1 : -1) * stitchPulse * 0.015,
        yarnCtrl.y - slack * 0.35,
        yarnCtrl.z,
      );
    } else {
      this.vYarnCtrl.set(
        mix(this.vYarnStart.x, this.vYarnEnd.x, 0.45),
        Math.min(this.vYarnStart.y, this.vYarnEnd.y) - slack + 0.06,
        mix(this.vYarnStart.z, this.vYarnEnd.z, 0.55) + 0.11,
      );
    }
    const strandR = 0.0125 * pop;
    this.yarnStrand.update(
      (u, out) => {
        const inv = 1 - u;
        out.set(
          inv * inv * this.vYarnStart.x + 2 * inv * u * this.vYarnCtrl.x + u * u * this.vYarnEnd.x,
          inv * inv * this.vYarnStart.y + 2 * inv * u * this.vYarnCtrl.y + u * u * this.vYarnEnd.y,
          inv * inv * this.vYarnStart.z + 2 * inv * u * this.vYarnCtrl.z + u * u * this.vYarnEnd.z,
        );
      },
      () => strandR,
    );
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}

// =============================================================================
// Worn knitted socks: a stretch-knit shell hugging each paw (2 front + 2 hind)
// =============================================================================

const SOCK_GROW = 0.13;
const SOCK_CUT_Y = 0.9; // sock top edge (unit paw space, paw top is 1)
const SOCK_CUFF_Y = 0.74; // cream rib cuff band from here up to the top edge

function buildSockShellGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  // Same local space as the paw, so the sock inherits its non-uniform scale and animation exactly
  const geo = src.clone();
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + nrm.getX(i) * SOCK_GROW,
      pos.getY(i) + nrm.getY(i) * SOCK_GROW,
      pos.getZ(i) + nrm.getZ(i) * SOCK_GROW,
    );
  }
  pos.needsUpdate = true;
  geo.computeBoundingSphere();
  return geo;
}

export interface WearableKnittedSocksUpdateInput {
  dt: number;
  worn: boolean;
  renderStyle: RenderStyle3D;
}

export class WearableKnittedSocks3D {
  private readonly sockMat: THREE.ShaderMaterial;
  private readonly parts: Array<{ mesh: THREE.Mesh; toes: THREE.Object3D | null; geo: THREE.BufferGeometry }> = [];
  private readonly popSpring = new Spring1D(0, 6.4, 0.54);
  private pop = 0;

  // Socks are parented to each paw mesh, so they follow every paw transform without lag
  constructor(paws: THREE.Mesh[]) {
    this.sockMat = createKnittedWearMaterial({
      mode: 'sock',
      cols: 18,
      rows: 7,
      cutY: SOCK_CUT_Y,
      cuffY: SOCK_CUFF_Y,
    });
    for (const paw of paws) {
      const geo = buildSockShellGeometry(paw.geometry);
      const mesh = new THREE.Mesh(geo, this.sockMat);
      mesh.name = 'knittedSock3D';
      mesh.renderOrder = paw.renderOrder + 1;
      mesh.visible = false;
      paw.add(mesh);
      const toes = paw.children.find((c) => c !== mesh) ?? null;
      this.parts.push({ mesh, toes, geo });
    }
  }

  public snapVisible(worn: boolean): void {
    this.popSpring.set(worn ? 1 : 0);
    this.pop = worn ? 1 : 0;
    this.applyPop();
  }

  public update(input: WearableKnittedSocksUpdateInput): void {
    this.sockMat.uniforms.uIs3D.value = input.renderStyle === '3d' ? 1.0 : 0.0;
    this.pop = clamp(this.popSpring.step(input.worn ? 1 : 0, input.dt), 0, 1.3);
    this.applyPop();
  }

  private applyPop(): void {
    const show = this.pop > 0.012;
    const s = Math.max(this.pop, 0.001);
    for (const part of this.parts) {
      part.mesh.visible = show;
      part.mesh.scale.setScalar(s);
      // Front-paw toe planes poke through the sock shell, so the sock covers them
      if (part.toes) part.toes.visible = !show;
    }
  }

  public dispose(): void {
    for (const part of this.parts) {
      part.mesh.removeFromParent();
      part.geo.dispose();
    }
    this.sockMat.dispose();
  }
}

// =============================================================================
// Work-in-progress sock on the needles: a knit strip hanging from the crossed needles.
// Stages: cream cuff -> crimson leg -> heel turn -> foot -> cream toe.
// =============================================================================

export interface SocksKnittingPropsUpdateInput {
  dt: number;
  knitAmt: number;
  knitPhase: number;
  progress: number;
  pawL: THREE.Vector3;
  pawR: THREE.Vector3;
  stitchCenter: THREE.Vector3;
  yarnHome: THREE.Vector3;
  yarnCtrl?: THREE.Vector3;
  renderStyle: RenderStyle3D;
}

const SOCK_LEG_U = 0.6; // share of the strip that is leg; the rest is heel + foot

export class SocksKnittingProps3D {
  public readonly root = new THREE.Group();

  private readonly rig = new KnitPropsRig();
  private readonly wipMat: THREE.ShaderMaterial;
  private readonly wipGroup = new THREE.Group();
  private readonly wipRibbon: KnitRibbon3D;
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor() {
    this.root.name = 'socksKnittingProps3D';

    this.wipMat = createKnitRibbonMaterial({ baseCream: false, cols: 14, rows: 26, cuffU: 0.16 });
    this.wipRibbon = new KnitRibbon3D(28, 12, this.wipMat, 20);
    this.wipGroup.add(this.wipRibbon.mesh);

    this.root.add(this.rig.root, this.wipGroup);
    this.root.visible = false;

    this.disposables.push(this.rig, this.wipMat, this.wipRibbon);
  }

  public update(input: SocksKnittingPropsUpdateInput): void {
    const { dt, knitAmt, knitPhase, progress, pawL, pawR, stitchCenter, yarnHome, yarnCtrl, renderStyle } = input;

    const pop = smoothstep(0.02, 0.92, knitAmt);
    if (pop <= 0.004) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;

    this.wipMat.uniforms.uIs3D.value = renderStyle === '3d' ? 1.0 : 0.0;
    this.rig.update({ dt, knitPhase, pop, pawL, pawR, stitchCenter, yarnHome, yarnCtrl });

    const p = clamp(progress, 0, 1);
    const swayZ = Math.sin(knitPhase) * 0.048;
    const swayX = Math.cos(knitPhase * 0.5) * 0.028;
    this.wipGroup.position.set(stitchCenter.x, stitchCenter.y + 0.006, stitchCenter.z + 0.026);
    this.wipGroup.rotation.set(0.12 + swayX, 0.0, swayZ);
    this.wipGroup.scale.setScalar(pop);

    const legLen = mix(0.1, 0.3, smoothstep(0.0, 0.6, p));
    const footLen = mix(0.03, 0.13, smoothstep(0.4, 0.9, p));
    const bend = smoothstep(0.45, 0.8, p); // 0 = leg hangs straight, 1 = heel turned, foot forward
    const toeU = p > 0.8 ? 1.0 - 0.3 * smoothstep(0.8, 0.97, p) : 2.0;
    this.wipMat.uniforms.uToeU.value = toeU;

    // Foot arc: integrate the heading from straight down into forward/sideways over a short heel
    const spine = (u: number, out: THREE.Vector3): void => {
      if (u <= SOCK_LEG_U) {
        const t = u / SOCK_LEG_U;
        out.set(Math.sin(t * 1.4) * 0.012 * t, -t * legLen, 0.01 * t * t);
        return;
      }
      const sMax = ((u - SOCK_LEG_U) / (1 - SOCK_LEG_U)) * footLen;
      const steps = 8;
      let x = 0;
      let y = -legLen;
      let z = 0;
      for (let k = 0; k < steps; k++) {
        const s = ((k + 0.5) / steps) * sMax;
        const h = (Math.PI / 2) * bend * Math.min(1, s / 0.05);
        const ds = sMax / steps;
        x += Math.sin(h) * 0.6 * ds;
        y -= Math.cos(h) * ds;
        z += Math.sin(h) * 0.8 * ds;
      }
      out.set(x, y, z);
    };

    this.wipRibbon.update(
      spine,
      (_u, out) => {
        out.set(1, 0, 0);
      },
      (u) => mix(0.068, 0.078, smoothstep(0.0, 0.2, u)) * (1.0 - 0.12 * smoothstep(0.7, 1.0, u)) * (1.0 - 0.22 * smoothstep(0.9, 1.0, u)),
      (u) => mix(0.01, 0.013, smoothstep(0.0, 0.4, u)),
    );
  }

  public dispose(): void {
    this.root.removeFromParent();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
