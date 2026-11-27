import * as THREE from 'three';
import type { DockingPortFrame } from '../physics/types';

export interface ISSModel {
  group: THREE.Group;
  dockingPort: DockingPortFrame;
}

interface ISSMaterials {
  hullLight: THREE.MeshStandardMaterial;
  hullThermal: THREE.MeshStandardMaterial;
  hullRussian: THREE.MeshStandardMaterial;
  hullDark: THREE.MeshStandardMaterial;
  trussMetal: THREE.MeshStandardMaterial;
  solarPanel: THREE.MeshStandardMaterial;
  radiatorWhite: THREE.MeshStandardMaterial;
  goldFoil: THREE.MeshStandardMaterial;
  greenAccent: THREE.MeshStandardMaterial;
  rollIndexOrange: THREE.MeshStandardMaterial;
  dockingPlate: THREE.MeshStandardMaterial;
}

function createSolarCellTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#332417';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Individual copper/gold photovoltaic cell rectangles
    const cols = 4;
    const rows = 16;
    const cellW = canvas.width / cols;
    const cellH = canvas.height / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#5c4123' : '#4f371d';
        ctx.fillRect(c * cellW + 2, r * cellH + 2, cellW - 4, cellH - 4);
      }
    }

    // Brighter silver busbars
    ctx.fillStyle = 'rgba(210, 195, 165, 0.35)';
    for (let r = 1; r < rows; r++) {
      ctx.fillRect(0, r * cellH - 1, canvas.width, 2);
    }
    ctx.fillStyle = 'rgba(220, 210, 180, 0.45)';
    ctx.fillRect(canvas.width / 2 - 2, 0, 4, canvas.height);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHullPanelTexture(baseHex: string, seamAlpha = 0.22): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = `rgba(25, 30, 38, ${seamAlpha})`;
    ctx.lineWidth = 2;
    for (let x = 0; x <= 256; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 0; y <= 256; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }

    // Subtle tonal variation on alternating panels
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillRect(128, 64, 64, 64);
    ctx.fillRect(64, 192, 64, 64);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRadiatorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#e7edf3';
    ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = '#bcc6d2';
    for (let y = 0; y < 256; y += 16) {
      ctx.fillRect(0, y, 128, 2);
    }
    ctx.fillRect(63, 0, 2, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDockingTargetTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;

    ctx.fillStyle = '#1b2028';
    ctx.fillRect(0, 0, size, size);

    // High-contrast outer rings
    ctx.strokeStyle = '#edf3f8';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, 224, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, 165, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#ff8c2b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 108, 0, Math.PI * 2);
    ctx.stroke();

    // Cardinal crosshair alignment ticks
    ctx.strokeStyle = '#edf3f8';
    ctx.lineWidth = 5;
    const tickPairs: Array<[number, number, number, number]> = [
      [cx, 16, cx, 130],
      [cx, size - 130, cx, size - 16],
      [16, cy, 130, cy],
      [size - 130, cy, size - 16, cy]
    ];
    for (const [x1, y1, x2, y2] of tickPairs) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // 12 o'clock roll wedge
    ctx.fillStyle = '#ff7b1c';
    ctx.beginPath();
    ctx.moveTo(cx, 18);
    ctx.lineTo(cx - 20, 60);
    ctx.lineTo(cx + 20, 60);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMaterials(): ISSMaterials {
  const hullLightTex = createHullPanelTexture('#d9dfe6', 0.2);
  const hullThermalTex = createHullPanelTexture('#c7bfb0', 0.25);
  const hullRussianTex = createHullPanelTexture('#e2e6ea', 0.18);
  const solarTex = createSolarCellTexture();
  const radiatorTex = createRadiatorTexture();
  const dockingPlateTex = createDockingTargetTexture();

  return {
    hullLight: new THREE.MeshStandardMaterial({
      map: hullLightTex,
      roughness: 0.45,
      metalness: 0.55
    }),
    hullThermal: new THREE.MeshStandardMaterial({
      map: hullThermalTex,
      roughness: 0.6,
      metalness: 0.25
    }),
    hullRussian: new THREE.MeshStandardMaterial({
      map: hullRussianTex,
      roughness: 0.5,
      metalness: 0.35
    }),
    hullDark: new THREE.MeshStandardMaterial({
      color: 0x262c35,
      roughness: 0.55,
      metalness: 0.65
    }),
    trussMetal: new THREE.MeshStandardMaterial({
      color: 0x9aa4b2,
      roughness: 0.45,
      metalness: 0.72
    }),
    solarPanel: new THREE.MeshStandardMaterial({
      map: solarTex,
      roughness: 0.32,
      metalness: 0.62,
      side: THREE.DoubleSide
    }),
    radiatorWhite: new THREE.MeshStandardMaterial({
      map: radiatorTex,
      roughness: 0.48,
      metalness: 0.15,
      side: THREE.DoubleSide
    }),
    goldFoil: new THREE.MeshStandardMaterial({
      color: 0xd49b35,
      roughness: 0.28,
      metalness: 0.85
    }),
    greenAccent: new THREE.MeshStandardMaterial({
      color: 0x3b6e52,
      roughness: 0.6,
      metalness: 0.2
    }),
    rollIndexOrange: new THREE.MeshStandardMaterial({
      color: 0xff7a1a,
      emissive: 0x552200,
      roughness: 0.35,
      metalness: 0.2
    }),
    dockingPlate: new THREE.MeshStandardMaterial({
      map: dockingPlateTex,
      roughness: 0.5,
      metalness: 0.3
    })
  };
}

/**
 * Helper to create a pressurized cylindrical module oriented along the Z axis by default.
 */
function createCylinderModule(
  radius: number,
  length: number,
  hullMat: THREE.Material,
  ringMat: THREE.Material,
  endConeLength = 0.55
): THREE.Group {
  const mod = new THREE.Group();

  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 24), hullMat);
  body.rotation.x = Math.PI / 2;
  mod.add(body);

  // Structural rib collars
  const collarOffsets = [-length * 0.35, 0, length * 0.35];
  for (const z of collarOffsets) {
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.03, radius * 1.03, 0.28, 24),
      ringMat
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.z = z;
    mod.add(collar);
  }

  // Tapered endcones
  if (endConeLength > 0) {
    const coneGeom = new THREE.CylinderGeometry(radius * 0.68, radius, endConeLength, 24);
    const frontCone = new THREE.Mesh(coneGeom, ringMat);
    frontCone.rotation.x = Math.PI / 2;
    frontCone.position.z = -(length / 2 + endConeLength / 2);
    mod.add(frontCone);

    const aftCone = new THREE.Mesh(coneGeom, ringMat);
    aftCone.rotation.x = -Math.PI / 2;
    aftCone.position.z = length / 2 + endConeLength / 2;
    mod.add(aftCone);
  }

  return mod;
}

/**
 * Builds an open-frame Integrated Truss segment centered on the origin spanning along X.
 */
function createTrussSpan(spanLength: number, bayCount: number, mat: THREE.Material): THREE.Group {
  const truss = new THREE.Group();
  const halfHeight = 1.05;
  const halfDepth = 1.05;
  const railRadius = 0.09;

  // 4 longitudinal corner rails
  const corners: Array<[number, number]> = [
    [-halfHeight, -halfDepth],
    [halfHeight, -halfDepth],
    [-halfHeight, halfDepth],
    [halfHeight, halfDepth]
  ];
  const railGeom = new THREE.CylinderGeometry(railRadius, railRadius, spanLength, 8);
  for (const [cy, cz] of corners) {
    const rail = new THREE.Mesh(railGeom, mat);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, cy, cz);
    truss.add(rail);
  }

  // Cross frames and diagonal bracing
  const bayWidth = spanLength / bayCount;
  const strutGeom = new THREE.CylinderGeometry(0.055, 0.055, 2.1, 6);
  const diagLen = Math.hypot(bayWidth, halfHeight * 2);
  const diagGeom = new THREE.CylinderGeometry(0.045, 0.045, diagLen, 6);
  const diagAngle = Math.atan2(bayWidth, halfHeight * 2);

  for (let i = 0; i <= bayCount; i++) {
    const x = -spanLength / 2 + i * bayWidth;

    for (const zSign of [-1, 1]) {
      const vert = new THREE.Mesh(strutGeom, mat);
      vert.position.set(x, 0, zSign * halfDepth);
      truss.add(vert);
    }

    for (const ySign of [-1, 1]) {
      const horiz = new THREE.Mesh(strutGeom, mat);
      horiz.rotation.x = Math.PI / 2;
      horiz.position.set(x, ySign * halfHeight, 0);
      truss.add(horiz);
    }

    if (i < bayCount) {
      const bx = x + bayWidth / 2;
      const sign = i % 2 === 0 ? 1 : -1;
      for (const zSign of [-1, 1]) {
        const diag = new THREE.Mesh(diagGeom, mat);
        diag.position.set(bx, 0, zSign * halfDepth);
        diag.rotation.z = sign * diagAngle;
        truss.add(diag);
      }
    }
  }

  return truss;
}

/**
 * Builds a single solar array wing extending outward along `directionY` (+1 or -1).
 */
function createSolarWing(
  length: number,
  width: number,
  directionY: 1 | -1,
  mats: ISSMaterials
): THREE.Group {
  const wing = new THREE.Group();

  // Central structural mast
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, length + 1.4, 8),
    mats.trussMetal
  );
  mast.position.y = directionY * ((length + 1.4) / 2);
  wing.add(mast);

  // Two parallel blankets flanking the mast
  const blanketW = (width - 0.5) / 2;
  const blanketGeom = new THREE.PlaneGeometry(blanketW, length);
  for (const xOffset of [-(blanketW / 2 + 0.22), blanketW / 2 + 0.22]) {
    const blanket = new THREE.Mesh(blanketGeom, mats.solarPanel);
    blanket.position.set(xOffset, directionY * (length / 2 + 1.0), 0);
    wing.add(blanket);
  }

  // Tip spreader bar
  const spreader = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.18, 0.18), mats.trussMetal);
  spreader.position.y = directionY * (length + 1.15);
  wing.add(spreader);

  return wing;
}

function buildIntegratedTruss(mats: ISSMaterials): THREE.Group {
  const trussGroup = new THREE.Group();
  trussGroup.name = 'IntegratedTruss';
  trussGroup.position.set(0, 2.8, -4.0);

  // Main spine spanning X = -52..+52 m
  const mainSpine = createTrussSpan(104, 24, mats.trussMetal);
  trussGroup.add(mainSpine);

  // Truss-to-module keel support struts down to Unity / Destiny
  for (const zOffset of [0.8, 3.0]) {
    for (const xOffset of [-1.2, 1.2]) {
      const keel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.6, 8), mats.trussMetal);
      keel.position.set(xOffset, -1.4, zOffset);
      trussGroup.add(keel);
    }
  }

  // SARJ rotary joint rings at X = ±22 m
  for (const xSign of [-1, 1]) {
    const sarj = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.22, 10, 24), mats.goldFoil);
    sarj.rotation.y = Math.PI / 2;
    sarj.position.set(xSign * 22, 0, 0);
    trussGroup.add(sarj);
  }

  // 6 Thermal Control System radiator panels (3 port, 3 starboard) extending aft/nadir
  const radiatorPositions = [-16, -12, -8, 8, 12, 16];
  for (const rx of radiatorPositions) {
    const rad = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 12.5), mats.radiatorWhite);
    rad.position.set(rx, -0.4, -7.8);
    rad.rotation.x = 0.28;
    trussGroup.add(rad);
  }

  // 8 Main Solar Array Wings (4 double-wing assemblies at X = ±32 and ±46 m)
  const wingStations = [-46, -32, 32, 46];
  for (const wx of wingStations) {
    const assembly = new THREE.Group();
    assembly.position.set(wx, 0, 0);
    // Tilt arrays toward directional sunlight for dramatic specular silhouette
    assembly.rotation.x = 0.38;

    const hub = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 1.4), mats.goldFoil);
    assembly.add(hub);

    assembly.add(createSolarWing(30, 5.0, 1, mats));
    assembly.add(createSolarWing(30, 5.0, -1, mats));

    trussGroup.add(assembly);
  }

  return trussGroup;
}

function buildUSOrbitalSegment(mats: ISSMaterials): THREE.Group {
  const usGroup = new THREE.Group();
  usGroup.name = 'USOrbitalSegment';

  // Unity (Node 1) at Z = -2
  const unity = createCylinderModule(2.2, 5.5, mats.hullLight, mats.hullDark, 0.45);
  unity.position.set(0, 0, -2.0);
  usGroup.add(unity);

  // Quest Airlock on starboard (+X) of Unity
  const quest = createCylinderModule(1.55, 4.6, mats.hullLight, mats.hullDark, 0.4);
  quest.rotation.y = Math.PI / 2;
  quest.position.set(4.6, 0, -2.0);
  usGroup.add(quest);

  // Tranquility (Node 3) on port (-X) of Unity + downward Cupola observatory
  const tranquility = createCylinderModule(2.1, 5.6, mats.hullLight, mats.hullDark, 0.4);
  tranquility.rotation.y = Math.PI / 2;
  tranquility.position.set(-5.0, 0, -2.0);
  usGroup.add(tranquility);

  const cupola = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.45, 1.3, 12),
    mats.hullDark
  );
  cupola.position.set(-5.5, -2.2, -2.0);
  usGroup.add(cupola);

  // Destiny Laboratory at Z = -9.2
  const destiny = createCylinderModule(2.15, 8.2, mats.hullLight, mats.hullDark, 0.5);
  destiny.position.set(0, 0, -9.2);
  usGroup.add(destiny);

  // Harmony (Node 2) at Z = -16.8
  const harmony = createCylinderModule(2.2, 6.4, mats.hullLight, mats.hullDark, 0.45);
  harmony.position.set(0, 0, -16.8);
  usGroup.add(harmony);

  // Forward Pressurized Mating Adapter (PMA-2) at Z = -21.2
  const pma2 = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 2.2, 18), mats.hullDark);
  pma2.rotation.x = Math.PI / 2;
  pma2.position.set(0, -0.3, -21.2);
  usGroup.add(pma2);

  // Columbus (ESA) extending starboard (+X) from Harmony
  const columbus = createCylinderModule(2.1, 6.8, mats.hullLight, mats.goldFoil, 0.45);
  columbus.rotation.y = Math.PI / 2;
  columbus.position.set(6.0, 0, -16.8);
  usGroup.add(columbus);

  // Kibo (JAXA) extending port (-X) from Harmony + Exposed Facility platform
  const kibo = createCylinderModule(2.2, 9.8, mats.hullLight, mats.hullDark, 0.45);
  kibo.rotation.y = Math.PI / 2;
  kibo.position.set(-7.5, 0, -16.8);
  usGroup.add(kibo);

  const kiboTop = createCylinderModule(1.25, 3.6, mats.hullLight, mats.hullDark, 0.3);
  kiboTop.rotation.x = Math.PI / 2;
  kiboTop.position.set(-7.2, 3.2, -16.8);
  usGroup.add(kiboTop);

  const exposedFacility = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.7, 3.6), mats.trussMetal);
  exposedFacility.position.set(-14.6, -0.3, -16.8);
  usGroup.add(exposedFacility);

  return usGroup;
}

function buildRussianSegmentAndPort(mats: ISSMaterials): {
  russianGroup: THREE.Group;
  dockingPortAnchor: THREE.Object3D;
} {
  const russianGroup = new THREE.Group();
  russianGroup.name = 'RussianOrbitalSegment';

  // Zarya (FGB) bridging Unity to Zvezda
  const zarya = createCylinderModule(1.85, 9.5, mats.hullThermal, mats.goldFoil, 0.6);
  zarya.position.set(0, 0, 5.2);
  russianGroup.add(zarya);

  // Zvezda Service Module
  const zvezdaForward = createCylinderModule(2.0, 7.4, mats.hullRussian, mats.greenAccent, 0.45);
  zvezdaForward.position.set(0, 0, 14.2);
  russianGroup.add(zvezdaForward);

  // Zvezda Aft Transfer Compartment (stepped narrower section leading to docking collar)
  const zvezdaAft = createCylinderModule(1.42, 3.6, mats.hullRussian, mats.hullDark, 0.35);
  zvezdaAft.position.set(0, 0, 19.8);
  russianGroup.add(zvezdaAft);

  // Russian smaller lateral solar arrays on Zvezda (24 m total span)
  for (const xSign of [-1, 1]) {
    const rWing = new THREE.Group();
    rWing.position.set(xSign * 2.1, 0, 14.5);
    rWing.rotation.z = xSign * -Math.PI / 2;
    rWing.rotation.y = 0.25;
    rWing.add(createSolarWing(10.5, 2.6, 1, mats));
    russianGroup.add(rWing);
  }

  // Vertical asymmetry landmarks: Poisk (+Y zenith) and Nauka (-Y nadir)
  const poisk = createCylinderModule(1.25, 3.8, mats.hullRussian, mats.greenAccent, 0.35);
  poisk.rotation.x = Math.PI / 2;
  poisk.position.set(0, 3.6, 11.4);
  russianGroup.add(poisk);

  const nauka = createCylinderModule(1.75, 6.2, mats.hullThermal, mats.hullDark, 0.45);
  nauka.rotation.x = Math.PI / 2;
  nauka.position.set(0, -4.6, 11.4);
  russianGroup.add(nauka);

  // Zenith comms dish mast on Zvezda for crisp vertical reference
  const dishMast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.8, 8), mats.trussMetal);
  dishMast.position.set(0, 2.5, 16.5);
  russianGroup.add(dishMast);
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.2, 0.35, 16), mats.hullLight);
  dish.position.set(0, 3.4, 16.5);
  dish.rotation.x = 0.55;
  russianGroup.add(dish);

  // Target Docking Port Assembly centered at (0, 0, 22.4), facing outward along +Z
  const dockingPortAnchor = new THREE.Group();
  dockingPortAnchor.name = 'TargetDockingPort';
  dockingPortAnchor.position.set(0, 0, 22.4);
  russianGroup.add(dockingPortAnchor);

  // High-contrast visual alignment backplate around the collar
  const backingFlange = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 1.4, 0.1, 32),
    mats.hullDark
  );
  backingFlange.rotation.x = Math.PI / 2;
  backingFlange.position.z = -0.36;
  dockingPortAnchor.add(backingFlange);

  // Planar +Z-facing target face so canvas 12 o'clock aligns cleanly with +Y roll bar
  const alignmentPlate = new THREE.Mesh(
    new THREE.CircleGeometry(1.38, 32),
    mats.dockingPlate
  );
  alignmentPlate.position.z = -0.3;
  dockingPortAnchor.add(alignmentPlate);

  // Metallic docking collar ring
  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.11, 14, 32), mats.trussMetal);
  collarRing.position.z = -0.05;
  dockingPortAnchor.add(collarRing);

  // Recessed drogue cone (DoubleSide so interior funnel is visible from +Z)
  const drogueMat = new THREE.MeshStandardMaterial({
    color: 0x161b22,
    roughness: 0.65,
    metalness: 0.5,
    side: THREE.DoubleSide
  });
  const drogueCone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.2, 0.24, 24, 1, true),
    drogueMat
  );
  drogueCone.rotation.x = Math.PI / 2;
  drogueCone.position.z = -0.17;
  dockingPortAnchor.add(drogueCone);

  // 8 docking guide petals around the collar
  const petalGeom = new THREE.BoxGeometry(0.14, 0.24, 0.22);
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const petal = new THREE.Mesh(petalGeom, mats.hullLight);
    petal.position.set(Math.cos(angle) * 0.84, Math.sin(angle) * 0.84, -0.04);
    petal.rotation.z = angle + Math.PI / 2;
    petal.rotation.x = 0.25;
    dockingPortAnchor.add(petal);
  }

  // Bright orange 12 o'clock (+Y) roll index bar
  const rollBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.14), mats.rollIndexOrange);
  rollBar.position.set(0, 1.26, -0.18);
  dockingPortAnchor.add(rollBar);

  // 3D Standoff Alignment Cross (COAS/Russian docking target) — creates parallax when off-axis
  const targetStandGroup = new THREE.Group();
  targetStandGroup.position.set(0, 0, 0.46);
  const crossMat = new THREE.MeshBasicMaterial({ color: 0xff9f2e });
  const crossHoriz = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.035, 0.035), crossMat);
  const crossVert = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.56, 0.035), crossMat);
  targetStandGroup.add(crossHoriz, crossVert);

  // High-contrast rear crossplate inside the drogue base for front-vs-rear parallax alignment
  const rearTargetGroup = new THREE.Group();
  rearTargetGroup.position.set(0, 0, -0.28);
  const rearDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.22, 20),
    new THREE.MeshBasicMaterial({ color: 0x0e131a })
  );
  const rearCrossMat = new THREE.MeshBasicMaterial({ color: 0xedf3f8 });
  const rearHoriz = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.01), rearCrossMat);
  const rearVert = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.32, 0.01), rearCrossMat);
  rearHoriz.position.z = 0.005;
  rearVert.position.z = 0.005;
  rearTargetGroup.add(rearDisc, rearHoriz, rearVert);

  // Thin mounting struts from the collar back to the standoff cross
  for (const [sx, sy] of [
    [0.24, 0],
    [-0.24, 0]
  ]) {
    const strut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.48, 6),
      mats.trussMetal
    );
    strut.rotation.x = Math.PI / 2;
    strut.position.set(sx, sy, -0.24);
    targetStandGroup.add(strut);
  }
  dockingPortAnchor.add(targetStandGroup, rearTargetGroup);

  // 4 Orientation Beacons (Top Amber, Port Red, Starboard Green, Bottom White)
  const beacons: Array<{ pos: [number, number, number]; color: number }> = [
    { pos: [0, 1.05, 0.02], color: 0xffaa22 },
    { pos: [-1.05, 0, 0.02], color: 0xff3b3b },
    { pos: [1.05, 0, 0.02], color: 0x33ee77 },
    { pos: [0, -1.05, 0.02], color: 0xeef6ff }
  ];
  const beaconGeom = new THREE.SphereGeometry(0.075, 10, 10);
  for (const b of beacons) {
    const beacon = new THREE.Mesh(
      beaconGeom,
      new THREE.MeshBasicMaterial({ color: b.color })
    );
    beacon.position.set(b.pos[0], b.pos[1], b.pos[2]);
    dockingPortAnchor.add(beacon);
  }

  return { russianGroup, dockingPortAnchor };
}

/**
 * Procedurally constructs a medium-poly International Space Station model and
 * returns both the root Three.js Group and the world-space docking port reference frame.
 */
export function buildISS(): ISSModel {
  const mats = createMaterials();
  const group = new THREE.Group();
  group.name = 'InternationalSpaceStation';

  group.add(buildIntegratedTruss(mats));
  group.add(buildUSOrbitalSegment(mats));

  const { russianGroup, dockingPortAnchor } = buildRussianSegmentAndPort(mats);
  group.add(russianGroup);

  group.updateMatrixWorld(true);

  const portPos = new THREE.Vector3();
  const portQuat = new THREE.Quaternion();
  dockingPortAnchor.getWorldPosition(portPos);
  dockingPortAnchor.getWorldQuaternion(portQuat);

  return {
    group,
    dockingPort: {
      position: portPos,
      orientation: portQuat
    }
  };
}
