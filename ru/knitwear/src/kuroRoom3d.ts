import * as THREE from 'three';

/** Open-front miniature room, in the same world coordinates as the desktop cat. */
export class KuroRoom3D {
  readonly root = new THREE.Group();
  private swing = new THREE.Group();
  private lamp: THREE.Mesh;
  constructor() {
    const wood = new THREE.MeshLambertMaterial({ color: '#bb8254' });
    const trim = new THREE.MeshLambertMaterial({ color: '#76523f' });
    const wall = new THREE.MeshLambertMaterial({ color: '#e7d8ba', side: THREE.DoubleSide });
    const fabric = new THREE.MeshLambertMaterial({ color: '#688b82' });
    const cushion = new THREE.MeshLambertMaterial({ color: '#e9b595' });
    const ceramic = new THREE.MeshLambertMaterial({ color: '#f2e8d5' });
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent = this.root) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x,y,z); parent.add(m); return m;
    };
    const box = (w:number,h:number,d:number,mat:THREE.Material,x:number,y:number,z:number) =>
      mesh(new THREE.BoxGeometry(w,h,d),mat,x,y,z);
    this.root.scale.set(.92, .80, .95);
    this.root.add(new THREE.HemisphereLight(0xfff4de, 0x72605a, 2));
    const light = new THREE.PointLight(0xffe6ba, 9, 9); light.position.set(-1,3,3); this.root.add(light);
    box(3.15,.10,2.45,wood,0,-.14,.05);
    for(let i=0;i<8;i++) box(.014,.004,2.4,trim,-1.38+i*.395,-.087,.05);
    box(3.15,2.55,.07,wall,0,1.09,-1.16);
    box(.07,1.5,2.42,wall,-1.54,.56,.02);
    box(3.15,.10,.10,trim,0,-.03,-1.10);
    box(.10,.10,2.4,trim,-1.49,-.03,.02);
    box(3.2,.08,.11,trim,0,2.39,-1.16);
    // Window recess and crossed wooden frame.
    const sky = new THREE.MeshBasicMaterial({color:'#87b3c6'});
    box(.88,.84,.035,sky,-.72,1.65,-1.105);
    for(const x of [-1.18,-.72,-.26]) box(.045,.93,.10,ceramic,x,1.65,-1.06);
    for(const y of [1.19,1.65,2.11]) box(.96,.045,.10,ceramic,-.72,y,-1.06);
    this.lamp = mesh(new THREE.SphereGeometry(.105,20,12),new THREE.MeshBasicMaterial({color:'#ffe8ab'}),-.48,1.87,-1.07);
    // Low oval bolster leaves the cat's paws and face unobstructed.
    const bed = mesh(new THREE.CylinderGeometry(.87,.9,.12,48),fabric,0,-.025,.1); bed.scale.z=.72;
    const pad = mesh(new THREE.SphereGeometry(1,40,20),cushion,0,.02,.1); pad.scale.set(.79,.075,.52);
    const rim = mesh(new THREE.TorusGeometry(.82,.09,12,64),fabric,0,.035,.1); rim.rotation.x=Math.PI/2; rim.scale.y=.72;
    // Small ceramic bowl at the front corner.
    const bowl = mesh(new THREE.TorusGeometry(.19,.055,12,32),ceramic,1.11,.005,.8); bowl.rotation.x=Math.PI/2;
    mesh(new THREE.CylinderGeometry(.16,.13,.04,32),new THREE.MeshLambertMaterial({color:'#83b3c4'}),1.11,-.025,.8);
    // Hanging yarn, animated by the same pendulum as the room's play action.
    box(.08,1.6,.08,trim,1.25,.71,-.65);
    box(.48,.07,.08,trim,1.05,1.5,-.65);
    this.swing.position.set(.84,1.46,-.65); this.root.add(this.swing);
    mesh(new THREE.CylinderGeometry(.009,.009,.65,8),ceramic,0,-.325,0,this.swing);
    mesh(new THREE.SphereGeometry(.135,24,16),cushion,0,-.72,0,this.swing);
    for(let i=0;i<4;i++){
      const band=mesh(new THREE.TorusGeometry(.134,.006,6,32),fabric,0,-.72,0,this.swing);
      band.rotation.set(i*.7,i*.9,0);
    }
    // Framed fish print on the back wall.
    box(.65,.5,.06,trim,.62,1.83,-1.09);
    box(.56,.41,.02,ceramic,.62,1.83,-1.05);
    const fish=mesh(new THREE.SphereGeometry(1,20,12),fabric,.62,1.83,-1.025); fish.scale.set(.15,.065,.012);
    const tail=mesh(new THREE.ConeGeometry(.08,.12,3),fabric,.43,1.83,-1.02); tail.rotation.z=-Math.PI/2;
  }
  update(angle: number): void {
    this.swing.rotation.z = angle;
    const night = new Date().getHours() < 7 || new Date().getHours() >= 20;
    (this.lamp.material as THREE.MeshBasicMaterial).color.set(night ? '#e6efff' : '#ffe8ab');
  }
  dispose(): void {
    this.root.removeFromParent();
    const materials = new Set<THREE.Material>();
    this.root.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        for(const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
      }
    });
    materials.forEach(m => m.dispose());
  }
}
