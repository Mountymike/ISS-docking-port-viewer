import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { DockingPortFrame } from '../physics/types';

export interface DockingPortDescriptor {
  id: number;
  shortLabel: string;
  name: string;
  vehicles: string;
  segment: 'russian' | 'us';
  position: THREE.Vector3;
  normal: THREE.Vector3;
}

export interface ISSModel {
  group: THREE.Group;
  dockingPort: DockingPortFrame;
  ports: readonly DockingPortDescriptor[];
  setPortMarkersVisible: (visible: boolean) => void;
  ready: Promise<void>;
}

/**
 * Zvezda aft docking collar centerline in the unscaled NASA ISS GLB model
 * (after rotating 180° around Y so Zvezda faces +Z and shifting Y to align to Y=0).
 */
const ZVEZDA_AFT_PORT_Z = 32.38;
const ZVEZDA_CENTERLINE_Y_OFFSET = -0.735;

/**
 * All 8 ISS docking ports numbered 1–8 per the IRS Spaceflight Simulator lecture
 * and mapped to exact world-space coordinates on the loaded NASA ISS model.
 */
const ISS_DOCKING_PORTS: readonly DockingPortDescriptor[] = [
  {
    id: 1,
    shortLabel: 'PMA-2',
    name: 'PMA-2',
    vehicles: 'Dragon / Shuttle',
    segment: 'us',
    position: new THREE.Vector3(0, -0.84, -21.01),
    normal: new THREE.Vector3(0, 0, -1)
  },
  {
    id: 2,
    shortLabel: 'NODE 2 ZEN',
    name: 'Node 2 – Zenith',
    vehicles: 'HTV / Dragon / Cygnus',
    segment: 'us',
    position: new THREE.Vector3(0, 1.65, -15.0),
    normal: new THREE.Vector3(0, 1, 0)
  },
  {
    id: 3,
    shortLabel: 'ZVEZDA',
    name: 'Zvezda',
    vehicles: 'ATV / Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, 0, ZVEZDA_AFT_PORT_Z),
    normal: new THREE.Vector3(0, 0, 1)
  },
  {
    id: 4,
    shortLabel: 'RASSVET',
    name: 'Rassvet',
    vehicles: 'Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, -7.61, 7.0),
    normal: new THREE.Vector3(0, -1, 0)
  },
  {
    id: 5,
    shortLabel: 'PRICHAL (PIRS)',
    name: 'Nauka / Prichal (Pirs)',
    vehicles: 'Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, -5.42, 19.96),
    normal: new THREE.Vector3(0, -1, 0)
  },
  {
    id: 6,
    shortLabel: 'POISK',
    name: 'Poisk',
    vehicles: 'Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, 5.42, 19.96),
    normal: new THREE.Vector3(0, 1, 0)
  },
  {
    id: 7,
    shortLabel: 'DESTINY',
    name: 'Destiny',
    vehicles: 'HTV / Dragon / Cygnus',
    segment: 'us',
    position: new THREE.Vector3(0, -3.2, -7.0),
    normal: new THREE.Vector3(0, -1, 0)
  },
  {
    id: 8,
    shortLabel: 'NODE 2 NAD',
    name: 'Node 2 – Nadir',
    vehicles: 'HTV / Dragon / Cygnus',
    segment: 'us',
    position: new THREE.Vector3(0, -3.12, -15.0),
    normal: new THREE.Vector3(0, -1, 0)
  }
];

interface ModuleZoneFlags {
  isUSSolar: boolean;
  isRussianSolar: boolean;
  isRadiator: boolean;
  isZvezda: boolean;
  isZarya: boolean;
  isRussianOther: boolean;
  isCupola: boolean;
  isRoboticArm: boolean;
  isAMS: boolean;
  isTrussOrExternal: boolean;
  isUSModule: boolean;
}

function getAncestorPath(obj: THREE.Object3D, stopAt: THREE.Object3D): string {
  const names: string[] = [];
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== stopAt) {
    if (cur.name) {
      names.push(cur.name);
    }
    cur = cur.parent;
  }
  return names.join(' ');
}

function classifyZone(path: string): ModuleZoneFlags {
  const isUSSolar = /(?:S4|S6|P4|P6)_Truss_0[12]\b/.test(path);
  const isRussianSolar = /panel_(?:0\d|bracket)/.test(path);
  const isRadiator = /(?:S1|P1)_Truss_02\b/.test(path);
  const isZvezda = /Zvezda/.test(path);
  const isZarya = /Zarya/.test(path);
  const isRussianOther = /(?:Pirs|Poisk|Rassvet)/.test(path);
  const isCupola = /Cupola/.test(path);
  const isRoboticArm = /(?:Canadarm2|DEXTRE|Robotic_Arm)/.test(path);
  const isAMS = /AMS_2/.test(path);
  const isTrussOrExternal =
    !isUSSolar &&
    !isRadiator &&
    /(?:Truss|MBS|ELC|ESP|EIBA|RapidScat|CATS)/.test(path);
  const isUSModule = /(?:Unity|Destiny|Harmony|Columbus|Kibo|Quest|Tranquility|Leonardo|PMA)/.test(
    path
  );

  return {
    isUSSolar,
    isRussianSolar,
    isRadiator,
    isZvezda,
    isZarya,
    isRussianOther,
    isCupola,
    isRoboticArm,
    isAMS,
    isTrussOrExternal,
    isUSModule
  };
}

function createUnboundMaterial(z: ModuleZoneFlags): THREE.MeshStandardMaterial {
  if (z.isZvezda) {
    return new THREE.MeshStandardMaterial({
      color: 0xdbe3d4,
      metalness: 0.18,
      roughness: 0.48,
      side: THREE.DoubleSide
    });
  }
  if (z.isZarya) {
    return new THREE.MeshStandardMaterial({
      color: 0xcfc4aa,
      metalness: 0.16,
      roughness: 0.56,
      side: THREE.DoubleSide
    });
  }
  if (z.isRussianOther) {
    return new THREE.MeshStandardMaterial({
      color: 0xd6dace,
      metalness: 0.2,
      roughness: 0.5,
      side: THREE.DoubleSide
    });
  }
  return new THREE.MeshStandardMaterial({
    color: 0xdde4ec,
    metalness: 0.38,
    roughness: 0.4,
    side: THREE.DoubleSide
  });
}

function applyZoneColorCalibration(
  mat: THREE.MeshStandardMaterial,
  z: ModuleZoneFlags
): void {
  const name = mat.name;

  if (mat.map) {
    mat.map.anisotropy = 4;
  }
  if (mat.normalMap) {
    mat.normalMap.anisotropy = 4;
  }
  mat.side = THREE.DoubleSide;

  if (z.isUSSolar) {
    if (name === 'shiny_panel') {
      mat.color.setHex(0xdba048);
      mat.metalness = 0.42;
      mat.roughness = 0.24;
    } else if (name === 'ISS_02_dark__') {
      mat.color.setHex(0x6b4b2a);
      mat.metalness = 0.35;
      mat.roughness = 0.45;
    } else if (name === 'ISS_02_dull') {
      mat.color.setHex(0xdcc79c);
      mat.metalness = 0.25;
      mat.roughness = 0.48;
    } else {
      mat.color.setHex(0xd9c7a3);
      mat.metalness = 0.32;
      mat.roughness = 0.42;
    }
    return;
  }

  if (z.isRussianSolar) {
    if (name === 'shiny_panel') {
      mat.color.setHex(0x3b6fb6);
      mat.metalness = 0.38;
      mat.roughness = 0.22;
    } else if (name === 'olive__') {
      mat.color.setHex(0x7a7d56);
      mat.metalness = 0.45;
      mat.roughness = 0.42;
    } else {
      mat.color.setHex(0xd8dee6);
      mat.metalness = 0.25;
      mat.roughness = 0.48;
    }
    return;
  }

  if (z.isRadiator) {
    mat.color.setHex(0xf4f8fc);
    mat.metalness = 0.1;
    mat.roughness = 0.38;
    return;
  }

  if (z.isCupola) {
    if (name === 'ISS_01_dark__' || name === 'plastic_black') {
      mat.color.setHex(0x16314f);
      mat.metalness = 0.85;
      mat.roughness = 0.12;
    } else {
      mat.color.setHex(0xd8e0ea);
      mat.metalness = 0.4;
      mat.roughness = 0.38;
    }
    return;
  }

  if (z.isRoboticArm) {
    if (name === 'foil_silver' || name === 'ISS_AO_02') {
      mat.color.setHex(0xdba33a);
      mat.metalness = 0.65;
      mat.roughness = 0.3;
    } else {
      mat.color.setHex(0xf5f7fa);
      mat.metalness = 0.12;
      mat.roughness = 0.42;
    }
    return;
  }

  if (z.isAMS) {
    if (name === 'ISS_AO_02' || name === 'ISS_AO_03' || name === 'foil_silver') {
      mat.color.setHex(0xdca53e);
      mat.metalness = 0.65;
      mat.roughness = 0.3;
    } else {
      mat.color.setHex(0xdbe3ec);
      mat.metalness = 0.35;
      mat.roughness = 0.42;
    }
    return;
  }

  if (z.isZvezda || z.isZarya || z.isRussianOther) {
    if (name === 'ISS_AO_02') {
      mat.color.setHex(0xdcb468);
      mat.metalness = 0.55;
      mat.roughness = 0.38;
    } else if (name === 'ISS_AO_04' || name === 'ISS_AO_06') {
      mat.color.setHex(0xc9d1c2);
      mat.metalness = 0.28;
      mat.roughness = 0.48;
    } else if (name === 'ISS_02_dull' || name === 'ISS_03_dull') {
      mat.color.setHex(0xf2ede2);
      mat.metalness = 0.18;
      mat.roughness = 0.52;
    } else if (name === 'ISS_01_dull') {
      mat.color.setHex(z.isZarya ? 0xd9d0bd : 0xe4ebe0);
      mat.metalness = 0.22;
      mat.roughness = 0.48;
    } else {
      mat.color.setHex(0xe0e4da);
      mat.metalness = 0.28;
      mat.roughness = 0.48;
    }
    return;
  }

  if (z.isUSModule) {
    if (name === 'foil_silver') {
      mat.color.setHex(0xd9aa4e);
      mat.metalness = 0.72;
      mat.roughness = 0.28;
    } else if (name === 'ISS_AO_01' || name === 'ISS_AO_02') {
      mat.color.setHex(0xd4dce6);
      mat.metalness = 0.45;
      mat.roughness = 0.42;
    } else if (name === 'ISS_01_dark__' || name === 'plastic_black') {
      mat.color.setHex(0x1a222d);
      mat.metalness = 0.2;
      mat.roughness = 0.45;
    } else {
      mat.color.setHex(0xf2f5f9);
      mat.metalness = 0.3;
      mat.roughness = 0.42;
    }
    return;
  }

  // Integrated truss & external logistics / fallback
  if (name === 'foil_silver') {
    mat.color.setHex(0xdca53e);
    mat.metalness = 0.72;
    mat.roughness = 0.28;
  } else if (name === 'base_metal') {
    mat.color.setHex(0xb8a378);
    mat.metalness = 0.75;
    mat.roughness = 0.45;
  } else if (name === 'white') {
    mat.color.setHex(0xf0f4f8);
    mat.metalness = 0.05;
    mat.roughness = 0.52;
  } else if (
    name === 'ISS_AO_03' ||
    name === 'ISS_AO_05' ||
    name === 'ISS_AO_07' ||
    name === 'ISS_AO_08'
  ) {
    mat.color.setHex(0xcbd5e1);
    mat.metalness = 0.52;
    mat.roughness = 0.42;
  } else if (name === 'ISS_AO_02') {
    mat.color.setHex(0xd6b874);
    mat.metalness = 0.58;
    mat.roughness = 0.38;
  } else if (name === 'olive__') {
    mat.color.setHex(0x7a7d56);
    mat.metalness = 0.55;
    mat.roughness = 0.4;
  } else if (name === 'plastic_black') {
    mat.color.setHex(0x1a2028);
    mat.metalness = 0.1;
    mat.roughness = 0.45;
  } else {
    mat.color.setHex(0xeaf0f6);
    mat.metalness = Math.min(mat.metalness, 0.45);
  }
}

function createBeaconGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const c = size / 2;
    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.3, 'rgba(255, 255, 255, 0.72)');
    grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.16)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Attaches an unobtrusive optical docking target (12 o'clock roll bar,
 * 3D parallax standoff cross, and 4 orientation beacons) flush on Zvezda's aft collar.
 */
function buildDockingAlignmentAid(): THREE.Group {
  const aid = new THREE.Group();
  aid.name = 'DockingAlignmentAid';

  // Bright orange 12 o'clock (+Y) roll index fin
  const rollFin = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.52, 0.12),
    new THREE.MeshStandardMaterial({
      color: 0xff7a1a,
      emissive: 0x552200,
      roughness: 0.35,
      metalness: 0.2
    })
  );
  rollFin.position.set(0, 0.96, 0.02);
  aid.add(rollFin);

  // 3D Standoff Alignment Cross (z = +0.42) + rear target crossplate (z = +0.02)
  const standoffGroup = new THREE.Group();
  standoffGroup.position.set(0, 0, 0.42);
  const crossMat = new THREE.MeshBasicMaterial({ color: 0xff9f2e });
  standoffGroup.add(
    new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.028, 0.028), crossMat),
    new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.46, 0.028), crossMat)
  );

  const strutMat = new THREE.MeshStandardMaterial({
    color: 0xa2acb9,
    roughness: 0.45,
    metalness: 0.75
  });
  for (const sx of [-0.2, 0.2]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), strutMat);
    strut.rotation.x = Math.PI / 2;
    strut.position.set(sx, 0, -0.21);
    standoffGroup.add(strut);
  }

  const rearGroup = new THREE.Group();
  rearGroup.position.set(0, 0, 0.02);
  const rearDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.18, 20),
    new THREE.MeshBasicMaterial({ color: 0x0b1016 })
  );
  const rearCrossMat = new THREE.MeshBasicMaterial({ color: 0xedf3f8 });
  const rearH = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.026, 0.01), rearCrossMat);
  const rearV = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.28, 0.01), rearCrossMat);
  rearH.position.z = 0.006;
  rearV.position.z = 0.006;
  rearGroup.add(rearDisc, rearH, rearV);

  aid.add(standoffGroup, rearGroup);

  // 4 Orientation Beacons with additive glow sprites
  const glowTex = createBeaconGlowTexture();
  const beacons: Array<{ pos: [number, number, number]; color: number }> = [
    { pos: [0, 0.78, 0.06], color: 0xffaa22 },
    { pos: [-0.78, 0, 0.06], color: 0xff3b3b },
    { pos: [0.78, 0, 0.06], color: 0x33ee77 },
    { pos: [0, -0.78, 0.06], color: 0xeef6ff }
  ];
  const beaconGeom = new THREE.SphereGeometry(0.055, 12, 12);

  for (const b of beacons) {
    const beacon = new THREE.Mesh(beaconGeom, new THREE.MeshBasicMaterial({ color: b.color }));
    beacon.position.set(b.pos[0], b.pos[1], b.pos[2]);
    aid.add(beacon);

    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: b.color,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    sprite.scale.set(0.45, 0.45, 1);
    sprite.position.copy(beacon.position);
    aid.add(sprite);
  }

  return aid;
}

/**
 * Builds toggleable 3D highlight rings around all 8 ISS docking ports.
 */
function buildPortHighlightMarkers(ports: readonly DockingPortDescriptor[]): THREE.Group {
  const markers = new THREE.Group();
  markers.name = 'DockingPortMarkers';
  markers.visible = false;

  const ringGeom = new THREE.TorusGeometry(0.92, 0.065, 10, 28);
  const russianMat = new THREE.MeshBasicMaterial({ color: 0xff4d4d });
  const usMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const zAxis = new THREE.Vector3(0, 0, 1);

  for (const port of ports) {
    const ring = new THREE.Mesh(ringGeom, port.segment === 'russian' ? russianMat : usMat);
    ring.position.copy(port.position).addScaledVector(port.normal, 0.08);
    ring.quaternion.setFromUnitVectors(zAxis, port.normal);
    markers.add(ring);
  }

  return markers;
}

/**
 * Loads the 1:1 meter-scale NASA ISS glTF binary (`/models/iss.glb`) with all
 * docking ports free, applies realistic orbital color calibration per module/zone,
 * aligns Zvezda's aft docking port to +Z, and attaches optical docking beacons.
 */
export function buildISS(): ISSModel {
  const group = new THREE.Group();
  group.name = 'InternationalSpaceStation';

  const dockingPortAnchor = new THREE.Group();
  dockingPortAnchor.name = 'TargetDockingPort';
  dockingPortAnchor.position.set(0, 0, ZVEZDA_AFT_PORT_Z);
  dockingPortAnchor.add(buildDockingAlignmentAid());
  group.add(dockingPortAnchor);

  const portMarkersGroup = buildPortHighlightMarkers(ISS_DOCKING_PORTS);
  group.add(portMarkersGroup);

  group.updateMatrixWorld(true);
  const portPos = new THREE.Vector3();
  const portQuat = new THREE.Quaternion();
  dockingPortAnchor.getWorldPosition(portPos);
  dockingPortAnchor.getWorldQuaternion(portQuat);

  const loader = new GLTFLoader();
  const ready = loader.loadAsync('/models/iss.glb').then((gltf) => {
    const modelRoot = gltf.scene;
    modelRoot.name = 'NASA_ISS_Model';

    // Rotate 180 deg around Y so Zvezda's aft port (-Z in raw USDZ) faces +Z,
    // and shift Y so the docking centerline aligns cleanly with Y = 0.
    modelRoot.rotation.y = Math.PI;
    modelRoot.position.set(0, ZVEZDA_CENTERLINE_Y_OFFSET, 0);

    modelRoot.traverse((obj) => {
      if (obj.name === 'ISS' || obj.name === 'Plane_000') {
        obj.visible = false;
        return;
      }

      if (!(obj instanceof THREE.Mesh)) {
        return;
      }

      const path = getAncestorPath(obj, modelRoot);
      const zone = classifyZone(path);

      if (!obj.material || (Array.isArray(obj.material) && obj.material.length === 0)) {
        obj.material = createUnboundMaterial(zone);
        return;
      }

      if (obj.material instanceof THREE.MeshStandardMaterial) {
        if (!obj.material.name && !obj.material.map) {
          obj.material = createUnboundMaterial(zone);
          return;
        }
        const cloned = obj.material.clone();
        applyZoneColorCalibration(cloned, zone);
        obj.material = cloned;
      }
    });

    group.add(modelRoot);
    group.updateMatrixWorld(true);
  });

  return {
    group,
    dockingPort: {
      position: portPos,
      orientation: portQuat
    },
    ports: ISS_DOCKING_PORTS,
    setPortMarkersVisible: (visible: boolean) => {
      portMarkersGroup.visible = visible;
    },
    ready
  };
}
