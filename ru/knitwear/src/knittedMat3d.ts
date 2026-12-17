import * as THREE from 'three';
import { Spring1D, clamp, mix, smoothstep } from './keyboard3d';
import { KnitRibbon3D, makeYarnShadowTexture } from './christmasScarf3d';
import type { RenderStyle3D } from './furShader3d';
import { KnitPropsRig, createKnitRibbonMaterial, createKnittedWearMaterial } from './knittedSocks3d';

// =============================================================================
// Worn knitted mat: oatmeal cushion with crimson stripe rings and a rolled crimson rim.
// Child of catRoot, under the cat's rear.
// =============================================================================

const MAT_SHAPE_SCALE_Z = 0.8; // oval footprint (cat is wider than deep)

export interface WearableKnittedMatUpdateInput {
  dt: number;
  visible: boolean;
  squash: number;
  renderStyle: RenderStyle3D;
}

export class WearableKnittedMat3D {
  public readonly root = new THREE.Group();

  private readonly shape = new THREE.Group();
  private readonly creamMat: THREE.ShaderMaterial;
  private readonly rimMat: THREE.ShaderMaterial;
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly popSpring = new Spring1D(0, 6.4, 0.54);
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor() {
    this.root.name = 'wearableKnittedMat3D';

    // radius sets the stripe ring positions (rr 0.80 -> about 0.85 units out, just past the cat's body)
    this.creamMat = createKnittedWearMaterial({ mode: 'cream', radius: 1.0, cols: 36, rows: 14 });
    // Oatmeal shade (darker than the fur on light breeds, so the cushion separates from white)
    this.creamMat.uniforms.uCreamLit.value.set('#f7ebd3');
    this.creamMat.uniforms.uCreamShadow.value.set('#b59c7e');
    this.rimMat = createKnittedWearMaterial({ mode: 'body', cols: 48, rows: 36 });

    // Low, soft cushion profile from floor centre up over the top (lathe needs rising y for outward normals)
    const profile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.7, 0.0),
      new THREE.Vector2(0.98, 0.006),
      new THREE.Vector2(1.0, 0.026),
      new THREE.Vector2(0.92, 0.054),
      new THREE.Vector2(0.74, 0.072),
      new THREE.Vector2(0.42, 0.078),
      new THREE.Vector2(0.0, 0.072),
    ];
    const cushionGeo = new THREE.LatheGeometry(profile, 56);
    const cushion = new THREE.Mesh(cushionGeo, this.creamMat);
    cushion.renderOrder = 2;

    // Thin crimson rolled rim lying on the floor (tube centre on the floor, no lift)
    const rimGeo = new THREE.TorusGeometry(0.965, 0.042, 14, 72);
    rimGeo.rotateX(Math.PI / 2);
    rimGeo.translate(0, 0.04, 0);
    const rim = new THREE.Mesh(rimGeo, this.rimMat);
    rim.renderOrder = 3;

    this.shadowTex = makeYarnShadowTexture();
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    });
    const shadowGeo = new THREE.PlaneGeometry(2.2, 2.0);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadow = new THREE.Mesh(shadowGeo, this.shadowMat);
    shadow.position.y = 0.001;
    shadow.renderOrder = 1;

    this.shape.add(shadow, cushion, rim);
    this.shape.scale.set(1, 1, MAT_SHAPE_SCALE_Z);
    this.shape.position.set(0, 0, -0.03);
    this.root.add(this.shape);
    this.root.visible = false;

    this.disposables.push(
      this.creamMat,
      this.rimMat,
      this.shadowTex,
      this.shadowMat,
      cushionGeo,
      rimGeo,
      shadowGeo,
    );
  }

  public snapVisible(visible: boolean): void {
    this.popSpring.set(visible ? 1 : 0);
    this.applyPop(visible ? 1 : 0, 0);
  }

  public update(input: WearableKnittedMatUpdateInput): void {
    const is3d = input.renderStyle === '3d' ? 1.0 : 0.0;
    this.creamMat.uniforms.uIs3D.value = is3d;
    this.rimMat.uniforms.uIs3D.value = is3d;
    const pop = clamp(this.popSpring.step(input.visible ? 1 : 0, input.dt), 0, 1.3);
    this.applyPop(pop, smoothstep(0.0, 1.0, clamp(input.squash, 0, 1)));
  }

  private applyPop(pop: number, squash: number): void {
    if (pop <= 0.012) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    // Squash slightly when the cat curls up to sleep
    this.root.scale.set(
      pop * (1 + 0.03 * squash),
      pop * (1 - 0.08 * squash),
      pop * (1 + 0.03 * squash),
    );
  }

  public dispose(): void {
    this.root.removeFromParent();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}

// =============================================================================
// Work-in-progress mat: a cream knitted panel with crimson stripe rings, growing on the needles
// =============================================================================

export interface MatKnittingPropsUpdateInput {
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

const WIP_PANEL_R = 0.2;

export class MatKnittingProps3D {
  public readonly root = new THREE.Group();

  private readonly rig = new KnitPropsRig();
  private readonly panelMat: THREE.ShaderMaterial;
  private readonly hemMat: THREE.ShaderMaterial;
  private readonly panelGroup = new THREE.Group();
  private readonly panel: KnitRibbon3D;
  private readonly hem: KnitRibbon3D;
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor() {
    this.root.name = 'matKnittingProps3D';

    // Thin cream knit panel with crimson stripe bands, hanging from the needles like the scarf WIP
    this.panelMat = createKnitRibbonMaterial({ baseCream: true, cols: 22, rows: 20, stripeW: 0.028 });
    this.panel = new KnitRibbon3D(28, 12, this.panelMat, 20);
    // Crimson rolled hem on the bottom edge, fades in late (the round mat's rim)
    this.hemMat = createKnitRibbonMaterial({ baseCream: false, cols: 22, rows: 20 });
    this.hem = new KnitRibbon3D(10, 12, this.hemMat, 21);
    this.panelGroup.add(this.panel.mesh, this.hem.mesh);

    this.root.add(this.rig.root, this.panelGroup);
    this.root.visible = false;

    this.disposables.push(this.rig, this.panelMat, this.hemMat, this.panel, this.hem);
  }

  public update(input: MatKnittingPropsUpdateInput): void {
    const { dt, knitAmt, knitPhase, progress, pawL, pawR, stitchCenter, yarnHome, yarnCtrl, renderStyle } = input;

    const pop = smoothstep(0.02, 0.92, knitAmt);
    if (pop <= 0.004) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;

    const is3d = renderStyle === '3d' ? 1.0 : 0.0;
    this.panelMat.uniforms.uIs3D.value = is3d;
    this.hemMat.uniforms.uIs3D.value = is3d;
    this.rig.update({ dt, knitPhase, pop, pawL, pawR, stitchCenter, yarnHome, yarnCtrl });

    // Length grows from a short cast-on strip (a few rows) to a full mat-sized panel
    const p = clamp(progress, 0, 1);
    const len = mix(0.17, 0.27, smoothstep(0.0, 0.96, p));
    const curlAmt = smoothstep(0.42, 1.0, p);
    const halfW = mix(0.072, 0.115, smoothstep(0.0, 0.4, p));
    this.panelMat.uniforms.uStripe0.value = p > 0.25 ? 0.3 : -10;
    this.panelMat.uniforms.uStripe1.value = p > 0.55 ? 0.66 : -10;
    const hemAmt = smoothstep(0.8, 0.95, p);

    const swayZ = Math.sin(knitPhase) * 0.04;
    const swayX = Math.cos(knitPhase * 0.5) * 0.02;
    this.panelGroup.position.set(stitchCenter.x, stitchCenter.y + 0.006, stitchCenter.z + 0.026);
    this.panelGroup.rotation.set(0.12 + swayX, 0, swayZ);
    this.panelGroup.scale.setScalar(pop);

    // Soft sag: the bottom edge curls toward the viewer as the panel grows
    const spine = (u: number, out: THREE.Vector3): void => {
      const u2 = u * u;
      const x = Math.sin(u * Math.PI * 0.9) * 0.012 * curlAmt + Math.sin(knitPhase - u * 1.6) * 0.008 * u2;
      const y = -u * len + Math.max(0, u - 0.8) * 0.03 * curlAmt;
      const z = 0.012 + Math.sin(u * Math.PI * 0.7) * 0.02 + u2 * 0.05 * curlAmt;
      out.set(x, y, z);
    };
    const rightHint = (_u: number, out: THREE.Vector3): void => {
      out.set(1, 0, 0);
    };
    // Slight taper toward the bottom edge
    const widthFn = (u: number): number => halfW * (1 - 0.1 * smoothstep(0.8, 1.0, u));

    this.panel.update(spine, rightHint, widthFn, (u) => mix(0.007, 0.009, smoothstep(0.0, 0.5, u)));

    this.hem.mesh.visible = hemAmt > 0.02;
    if (this.hem.mesh.visible) {
      // Hem is the last ~7% of the panel, thickened into a roll as it fades in
      this.hem.update(
        (u, out) => spine(0.93 + 0.07 * u, out),
        rightHint,
        (u) => widthFn(0.93 + 0.07 * u),
        () => 0.012 * hemAmt,
      );
    }
  }

  public dispose(): void {
    this.root.removeFromParent();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
