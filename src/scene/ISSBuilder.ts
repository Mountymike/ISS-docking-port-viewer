import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { DockingPortFrame } from '../physics/types';
import { SOYUZ_PERISCOPE_LOCAL_POS } from './SoyuzBuilder';

export interface DockingPortDescriptor {
  id: number;
  shortLabel: string;
  name: string;
  vehicles: string;
  segment: 'russian' | 'us';
  position: THREE.Vector3;
  normal: THREE.Vector3;
}

export interface BuildISSOptions {
  reducedGpu?: boolean;
}

export interface ISSModel {
  group: THREE.Group;
  dockingPort: DockingPortFrame;
  ports: readonly DockingPortDescriptor[];
  setPortMarkersVisible: (visible: boolean) => void;
  setSelectedPort: (portId: number | null) => void;
  updateBlinkingPort: (enabled: boolean, timeSec: number) => void;
  getCollisionRoot: () => THREE.Object3D | null;
  ready: Promise<void>;
}

/**
 * Builds a world-space DockingPortFrame for any ISS port descriptor, where +Z points
 * outward along the port normal, +Y is 12 o'clock roll up, and +X is right.
 */
export function buildDockingPortFrame(port: DockingPortDescriptor): DockingPortFrame {
  const zAxis = port.normal.clone().normalize();
  const refUp = Math.abs(zAxis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, -1);
  const xAxis = new THREE.Vector3().crossVectors(refUp, zAxis).normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  const orientation = new THREE.Quaternion().setFromRotationMatrix(basis);

  return {
    position: port.position.clone(),
    orientation,
  };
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
    position: new THREE.Vector3(0, 1.58, -15.0),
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
    position: new THREE.Vector3(0, -7.40, 7.0),
    normal: new THREE.Vector3(0, -1, 0)
  },
  {
    id: 5,
    shortLabel: 'PRICHAL (PIRS)',
    name: 'Nauka / Prichal (Pirs)',
    vehicles: 'Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, -5.08, 19.96),
    normal: new THREE.Vector3(0, -1, 0)
  },
  {
    id: 6,
    shortLabel: 'POISK',
    name: 'Poisk',
    vehicles: 'Progress / Soyuz',
    segment: 'russian',
    position: new THREE.Vector3(0, 5.08, 19.96),
    normal: new THREE.Vector3(0, 1, 0)
  },
  {
    id: 7,
    shortLabel: 'DESTINY',
    name: 'Destiny',
    vehicles: 'HTV / Dragon / Cygnus',
    segment: 'us',
    position: new THREE.Vector3(0, -3.08, -7.0),
    normal: new THREE.Vector3(0, -1, 0)
  },
  {
    id: 8,
    shortLabel: 'NODE 2 NAD',
    name: 'Node 2 – Nadir',
    vehicles: 'HTV / Dragon / Cygnus',
    segment: 'us',
    position: new THREE.Vector3(0, -3.05, -15.0),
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

function zoneKey(z: ModuleZoneFlags): string {
  if (z.isUSSolar) return 'usSolar';
  if (z.isRussianSolar) return 'ruSolar';
  if (z.isRadiator) return 'radiator';
  if (z.isCupola) return 'cupola';
  if (z.isRoboticArm) return 'roboticArm';
  if (z.isAMS) return 'ams';
  if (z.isZarya) return 'zarya';
  if (z.isZvezda) return 'zvezda';
  if (z.isRussianOther) return 'ruOther';
  if (z.isUSModule) return 'usModule';
  if (z.isTrussOrExternal) return 'truss';
  return 'default';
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
  z: ModuleZoneFlags,
  reducedGpu: boolean
): void {
  const name = mat.name;
  const maxAniso = reducedGpu ? 1 : 4;

  if (mat.map) {
    mat.map.anisotropy = maxAniso;
  }
  if (mat.normalMap) {
    mat.normalMap.anisotropy = maxAniso;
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

export const VISUAL_TARGET_OFFSET_Y = SOYUZ_PERISCOPE_LOCAL_POS.y;

interface DockingAidAssets {
  rollFinGeom: THREE.BoxGeometry;
  rollFinMat: THREE.MeshStandardMaterial;
  plateGeom: THREE.CylinderGeometry;
  plateMaterials: THREE.MeshStandardMaterial[];
  collarBaseGeom: THREE.CylinderGeometry;
  collarBaseMat: THREE.MeshStandardMaterial;
  stemShaftGeom: THREE.CylinderGeometry;
  stemShaftMat: THREE.MeshStandardMaterial;
  crossGeom: THREE.ExtrudeGeometry;
  blackPaintMat: THREE.MeshStandardMaterial;
  tipStripeGeom: THREE.BoxGeometry;
  whiteTickMat: THREE.MeshStandardMaterial;
}

/**
 * Paints the passive circular Krest rear plate onto a single 512x512 CanvasTexture
 * (zero coplanar overlapping meshes -> zero Z-fighting).
 */
function createDockingTargetPlateTexture(reducedGpu: boolean): THREE.CanvasTexture {
  const size = 512;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Base matte off-white disc
    ctx.fillStyle = '#eef1f4';
    ctx.fillRect(0, 0, size, size);

    // Outer matte-black perimeter ring (r = 214..256 px)
    ctx.beginPath();
    ctx.arc(cx, cy, 235, 0, Math.PI * 2);
    ctx.lineWidth = 42;
    ctx.strokeStyle = '#141820';
    ctx.stroke();

    // 4-fold vertical/horizontal (+) U-brackets + hidden signal-red parallax bars
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((i * Math.PI) / 2);

      // Inward-pointing black U-bracket on perimeter (r = 178..216 px, width 30 px)
      ctx.fillStyle = '#141820';
      ctx.fillRect(-15, -216, 30, 38);

      // Fine white centering slit inside U-bracket
      ctx.fillStyle = '#eef1f4';
      ctx.fillRect(-3.5, -220, 7, 36);

      // Signal-red matte parallax bar along + axis (r = 45..162 px, width 38 px -> 0.040 m)
      // Completely occluded head-on by the wider front black cross arm (0.050 m) at 0.46 m standoff.
      ctx.fillStyle = '#c92a22';
      ctx.fillRect(-19, -162, 38, 117);

      ctx.restore();
    }

    // Subtle mounting fasteners along 45-deg diagonals near center hub
    ctx.fillStyle = '#8b929a';
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 68, cy + Math.sin(a) * 68, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = reducedGpu ? 1 : 8;
  return texture;
}

/**
 * Builds a single solid 3D '+' cross mesh with smooth inner hub fillets (no intersecting arms).
 */
function createFrontCrossGeometry(): THREE.ExtrudeGeometry {
  const L = 0.2; // 0.40 m total span (20% smaller than 0.50 m)
  const w = 0.025; // 0.050 m arm width (> 0.040 m rear red bar width)
  const c = 0.047; // w + fillet radius (0.022 m)

  const shape = new THREE.Shape();
  shape.moveTo(w, L);
  shape.lineTo(-w, L);
  shape.lineTo(-w, c);
  shape.quadraticCurveTo(-w, w, -c, w);
  shape.lineTo(-L, w);
  shape.lineTo(-L, -w);
  shape.lineTo(-c, -w);
  shape.quadraticCurveTo(-w, -w, -w, -c);
  shape.lineTo(-w, -L);
  shape.lineTo(w, -L);
  shape.lineTo(w, -c);
  shape.quadraticCurveTo(w, -w, c, -w);
  shape.lineTo(L, -w);
  shape.lineTo(L, w);
  shape.lineTo(c, w);
  shape.quadraticCurveTo(w, w, w, c);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geom.translate(0, 0, -0.007);
  return geom;
}

function createDockingAidAssets(reducedGpu: boolean): DockingAidAssets {
  const plateTex = createDockingTargetPlateTexture(reducedGpu);

  const rollFinMat = new THREE.MeshStandardMaterial({
    color: 0x222830,
    roughness: 0.45,
    metalness: 0.55,
  });
  const blackPaintMat = new THREE.MeshStandardMaterial({
    color: 0x151920,
    roughness: 0.62,
    metalness: 0.14,
  });
  const frontFaceMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    roughness: 0.72,
    metalness: 0.04,
  });
  const collarBaseMat = new THREE.MeshStandardMaterial({
    color: 0xb8c0c8,
    roughness: 0.45,
    metalness: 0.35,
  });
  const stemShaftMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b2,
    roughness: 0.4,
    metalness: 0.65,
  });
  const whiteTickMat = new THREE.MeshStandardMaterial({
    color: 0xe6ebf0,
    roughness: 0.65,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  return {
    rollFinGeom: new THREE.BoxGeometry(0.12, 0.52, 0.12),
    rollFinMat,
    plateGeom: new THREE.CylinderGeometry(0.27, 0.27, 0.014, 40),
    plateMaterials: [blackPaintMat, frontFaceMat, blackPaintMat],
    collarBaseGeom: new THREE.CylinderGeometry(0.032, 0.038, 0.18, 16),
    collarBaseMat,
    stemShaftGeom: new THREE.CylinderGeometry(0.018, 0.018, 0.28, 14),
    stemShaftMat,
    crossGeom: createFrontCrossGeometry(),
    blackPaintMat,
    tipStripeGeom: new THREE.BoxGeometry(0.006, 0.044, 0.002),
    whiteTickMat,
  };
}

/**
 * Attaches the passive 3D Russian docking target (12 o'clock roll fin and bottom-offset
 * Krest cross target with 0.46 m parallax standoff matching the Vzor periscope line of sight).
 */
function buildDockingAlignmentAid(assets: DockingAidAssets): THREE.Group {
  const aid = new THREE.Group();
  aid.name = 'DockingAlignmentAid';

  // Dark-steel 12 o'clock (+Y) roll index fin above the collar
  const rollFin = new THREE.Mesh(assets.rollFinGeom, assets.rollFinMat);
  rollFin.position.set(0, 0.96, 0.02);
  aid.add(rollFin);

  // Offset the visual Krest target to the bottom (-Y) to align with Soyuz's periscope below the collar
  const targetGroup = new THREE.Group();
  targetGroup.position.set(0, VISUAL_TARGET_OFFSET_Y, 0);

  // 1. Single solid passive rear plate cylinder (0.27 m radius, 20% smaller, zero Z-fighting)
  const rearPlate = new THREE.Mesh(assets.plateGeom, assets.plateMaterials);
  rearPlate.rotation.x = Math.PI / 2;
  rearPlate.position.z = 0.02;

  // 2. Extended stepped cylindrical standoff post (0.46 m standoff depth for stronger parallax)
  const collarBase = new THREE.Mesh(assets.collarBaseGeom, assets.collarBaseMat);
  collarBase.rotation.x = Math.PI / 2;
  collarBase.position.z = 0.11;

  const stemShaft = new THREE.Mesh(assets.stemShaftGeom, assets.stemShaftMat);
  stemShaft.rotation.x = Math.PI / 2;
  stemShaft.position.z = 0.34;

  // 3. Single-mesh passive matte-black '+' front cross at z = 0.48 (0.40 m span, 0.050 m arm width)
  const standoffGroup = new THREE.Group();
  standoffGroup.position.set(0, 0, 0.48);
  standoffGroup.add(new THREE.Mesh(assets.crossGeom, assets.blackPaintMat));

  for (const angle of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    const tickHolder = new THREE.Group();
    tickHolder.rotation.z = angle;
    const tipStripe = new THREE.Mesh(assets.tipStripeGeom, assets.whiteTickMat);
    tipStripe.position.set(0, 0.168, 0.0085);
    tickHolder.add(tipStripe);
    standoffGroup.add(tickHolder);
  }

  targetGroup.add(rearPlate, collarBase, stemShaft, standoffGroup);
  aid.add(targetGroup);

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

interface BlinkingPortBeacon {
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
}

/**
 * Builds a flashing red training beacon placed at the active TGT docking port.
 */
function buildBlinkingPortBeacon(): BlinkingPortBeacon {
  const group = new THREE.Group();
  group.name = 'BlinkingPortBeacon';
  group.visible = false;

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xff1e1e,
    transparent: true,
    opacity: 0.95,
  });
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.11, 12, 32), ringMat);
  innerRing.position.z = 0.12;

  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xff3b3b,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.09, 10, 32), haloMat);
  outerRing.position.z = 0.15;

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xff2222,
    transparent: true,
    opacity: 0.95,
  });
  const coreSphere = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 16), coreMat);
  coreSphere.position.z = 0.24;

  const light = new THREE.PointLight(0xff1a1a, 0, 18, 1.4);
  light.position.set(0, 0, 0.55);

  group.add(innerRing, outerRing, coreSphere, light);

  return { group, ringMat, haloMat, coreMat, light };
}

/**
 * Loads the 1:1 meter-scale NASA ISS glTF binary (`/models/iss.glb`) with all
 * docking ports free, applies realistic orbital color calibration per module/zone,
 * aligns Zvezda's aft docking port to +Z, and attaches optical docking beacons.
 */
export function buildISS(options: BuildISSOptions = {}): ISSModel {
  const reducedGpu = Boolean(options.reducedGpu);
  const group = new THREE.Group();
  group.name = 'InternationalSpaceStation';

  const aidAssets = createDockingAidAssets(reducedGpu);

  const dockingPortAnchor = new THREE.Group();
  dockingPortAnchor.name = 'TargetDockingPort';
  dockingPortAnchor.position.set(0, 0, ZVEZDA_AFT_PORT_Z);
  dockingPortAnchor.add(buildDockingAlignmentAid(aidAssets));
  group.add(dockingPortAnchor);

  for (const port of ISS_DOCKING_PORTS) {
    if (port.id === 3) {
      continue;
    }
    const frame = buildDockingPortFrame(port);
    const aidAnchor = new THREE.Group();
    aidAnchor.name = `DockingAlignmentAid_Port_${port.id}`;
    aidAnchor.position.copy(frame.position);
    aidAnchor.quaternion.copy(frame.orientation);
    aidAnchor.add(buildDockingAlignmentAid(aidAssets));
    group.add(aidAnchor);
  }

  const portMarkersGroup = buildPortHighlightMarkers(ISS_DOCKING_PORTS);
  group.add(portMarkersGroup);

  const blinkingBeacon = buildBlinkingPortBeacon();
  group.add(blinkingBeacon.group);

  let selectedPort: DockingPortDescriptor | null = null;
  let collisionRoot: THREE.Object3D | null = null;
  const beaconZAxis = new THREE.Vector3(0, 0, 1);

  group.updateMatrixWorld(true);
  const portPos = new THREE.Vector3();
  const portQuat = new THREE.Quaternion();
  dockingPortAnchor.getWorldPosition(portPos);
  dockingPortAnchor.getWorldQuaternion(portQuat);

  const calibratedMatCache = new Map<string, THREE.MeshStandardMaterial>();
  const unboundMatCache = new Map<string, THREE.MeshStandardMaterial>();

  const loader = new GLTFLoader();
  const ready = loader.loadAsync(new URL('models/iss.glb', document.baseURI).href).then((gltf) => {
    const modelRoot = gltf.scene;
    modelRoot.name = 'NASA_ISS_Model';
    collisionRoot = modelRoot;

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

      obj.castShadow = !reducedGpu;
      obj.receiveShadow = !reducedGpu;

      const path = getAncestorPath(obj, modelRoot);
      const zone = classifyZone(path);
      const zKey = zoneKey(zone);

      if (!obj.material || (Array.isArray(obj.material) && obj.material.length === 0)) {
        let cachedUnbound = unboundMatCache.get(zKey);
        if (!cachedUnbound) {
          cachedUnbound = createUnboundMaterial(zone);
          unboundMatCache.set(zKey, cachedUnbound);
        }
        obj.material = cachedUnbound;
        return;
      }

      if (obj.material instanceof THREE.MeshStandardMaterial) {
        if (!obj.material.name && !obj.material.map) {
          let cachedUnbound = unboundMatCache.get(zKey);
          if (!cachedUnbound) {
            cachedUnbound = createUnboundMaterial(zone);
            unboundMatCache.set(zKey, cachedUnbound);
          }
          obj.material = cachedUnbound;
          return;
        }
        const cacheKey = `${obj.material.uuid}:${zKey}`;
        let cachedMat = calibratedMatCache.get(cacheKey);
        if (!cachedMat) {
          cachedMat = obj.material.clone();
          applyZoneColorCalibration(cachedMat, zone, reducedGpu);
          calibratedMatCache.set(cacheKey, cachedMat);
        }
        obj.material = cachedMat;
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
    setSelectedPort: (portId: number | null) => {
      selectedPort =
        portId === null ? null : ISS_DOCKING_PORTS.find((port) => port.id === portId) ?? null;

      if (selectedPort) {
        blinkingBeacon.group.position.copy(selectedPort.position);
        blinkingBeacon.group.quaternion.setFromUnitVectors(beaconZAxis, selectedPort.normal);
      } else {
        blinkingBeacon.group.visible = false;
        blinkingBeacon.light.intensity = 0;
      }
    },
    updateBlinkingPort: (enabled: boolean, timeSec: number) => {
      if (!enabled || !selectedPort) {
        blinkingBeacon.group.visible = false;
        blinkingBeacon.light.intensity = 0;
        return;
      }

      const phase = (timeSec * 1.8) % 1.0;
      const on = phase < 0.52;
      if (on) {
        const pulse = 0.65 + 0.35 * Math.sin((phase / 0.52) * Math.PI);
        blinkingBeacon.group.visible = true;
        blinkingBeacon.ringMat.opacity = 0.95;
        blinkingBeacon.haloMat.opacity = 0.72 * pulse;
        blinkingBeacon.coreMat.opacity = 1.0;
        blinkingBeacon.light.intensity = 14 * pulse;
      } else {
        blinkingBeacon.group.visible = false;
        blinkingBeacon.light.intensity = 0;
      }
    },
    getCollisionRoot: () => collisionRoot,
    ready
  };
}
