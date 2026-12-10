import * as THREE from 'three';
import type { FlightSample } from '../recording/FlightRecorder';

/**
 * Exact local origin of the Soyuz MS VSK-4 ("Vzor") periscope optical aperture
 * protruding on the lower (-Y) flank of the Descent Module (SA), relative to
 * the forward SSVP docking collar mating plane `(0, 0, 0)` pointing along `-Z`.
 */
export const SOYUZ_PERISCOPE_LOCAL_POS = new THREE.Vector3(0, -1.24, 2.92);

export interface SoyuzColliderSphere {
  center: THREE.Vector3;
  radius: number;
  part: string;
  isDockingCollar?: boolean;
  wing?: 'port' | 'starboard';
}

export const SOYUZ_BROAD_PHASE_CENTER = new THREE.Vector3(0, 0, 3.75);
export const SOYUZ_BROAD_PHASE_RADIUS = 6.5;

/**
 * Bounding-sphere approximation of the physical Soyuz MS hull (~7.35 m long, 10.7 m span).
 * Docking collar spheres terminate flush at z = 0.00 with zero forward overhang.
 */
export const SOYUZ_COLLIDER_SPHERES: readonly SoyuzColliderSphere[] = [
  // SSVP-G4000 docking collar mating ring flush at z = 0.00
  { center: new THREE.Vector3(0, 0, 0.12), radius: 0.12, part: 'Docking Collar', isDockingCollar: true },
  { center: new THREE.Vector3(0.38, 0, 0.12), radius: 0.12, part: 'Docking Collar', isDockingCollar: true },
  { center: new THREE.Vector3(-0.38, 0, 0.12), radius: 0.12, part: 'Docking Collar', isDockingCollar: true },
  { center: new THREE.Vector3(0, 0.38, 0.12), radius: 0.12, part: 'Docking Collar', isDockingCollar: true },
  { center: new THREE.Vector3(0, -0.38, 0.12), radius: 0.12, part: 'Docking Collar', isDockingCollar: true },

  // Pressurized compartments & lower VSK-4 periscope housing
  { center: new THREE.Vector3(0, 0, 1.54), radius: 1.08, part: 'Orbital Module' },
  { center: new THREE.Vector3(0, 0, 3.68), radius: 1.08, part: 'Descent Module' },
  { center: new THREE.Vector3(0, -1.24, 3.12), radius: 0.18, part: 'Vzor Periscope' },
  { center: new THREE.Vector3(0, 0, 5.25), radius: 1.1, part: 'Service Module' },
  { center: new THREE.Vector3(0, 0, 6.38), radius: 1.3, part: 'Service Module' },

  // Port (-X) 4-segment solar array wing (10.7 m total span)
  { center: new THREE.Vector3(-1.9, 0, 5.58), radius: 0.56, part: 'Port Solar Array', wing: 'port' },
  { center: new THREE.Vector3(-2.8, 0, 5.58), radius: 0.56, part: 'Port Solar Array', wing: 'port' },
  { center: new THREE.Vector3(-3.7, 0, 5.58), radius: 0.56, part: 'Port Solar Array', wing: 'port' },
  { center: new THREE.Vector3(-4.65, 0, 5.58), radius: 0.56, part: 'Port Solar Array', wing: 'port' },

  // Starboard (+X) 4-segment solar array wing
  { center: new THREE.Vector3(1.9, 0, 5.58), radius: 0.56, part: 'Starboard Solar Array', wing: 'starboard' },
  { center: new THREE.Vector3(2.8, 0, 5.58), radius: 0.56, part: 'Starboard Solar Array', wing: 'starboard' },
  { center: new THREE.Vector3(3.7, 0, 5.58), radius: 0.56, part: 'Starboard Solar Array', wing: 'starboard' },
  { center: new THREE.Vector3(4.65, 0, 5.58), radius: 0.56, part: 'Starboard Solar Array', wing: 'starboard' },
];

export interface SoyuzModelController {
  readonly group: THREE.Group;
  readonly periscopeAnchor: THREE.Object3D;
  setDocked(docked: boolean): void;
  setSolarWings(portPct: number, starboardPct: number): void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')];
}

function createThermalBlanketTexture(baseHex: string, seamHex: string): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);

  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    // Crinkled MLI foil tonal patches
    let seed = 1337;
    const nextRand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let y = 0; y < size; y += 8) {
      for (let x = 0; x < size; x += 8) {
        const lum = Math.round((nextRand() - 0.5) * 26);
        ctx.fillStyle = lum >= 0 ? `rgba(255,255,255,${(lum / 255).toFixed(3)})` : `rgba(0,0,0,${(-lum / 255).toFixed(3)})`;
        ctx.fillRect(x, y, 8, 8);
      }
    }

    // Diamond EVTI quilt stitching & panel seams
    ctx.strokeStyle = seamHex;
    ctx.lineWidth = 1.25;
    const step = 32;
    for (let i = -size; i < size * 2; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(i, size);
      ctx.lineTo(i + size, 0);
      ctx.stroke();
    }

    // Circumferential & longitudinal blanket tape seams
    ctx.strokeStyle = 'rgba(20, 24, 28, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(1, 1, size - 2, size - 2);
    ctx.beginPath();
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createRadiatorTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  if (ctx) {
    ctx.fillStyle = '#e8edf2';
    ctx.fillRect(0, 0, 256, 256);

    // Fine circumferential thermal radiator cooling tubes
    for (let y = 0; y < 256; y += 8) {
      ctx.fillStyle = 'rgba(130, 145, 162, 0.25)';
      ctx.fillRect(0, y, 256, 2);
    }
    // Longitudinal bay panel dividers
    ctx.fillStyle = 'rgba(65, 76, 88, 0.45)';
    for (let x = 0; x < 256; x += 64) {
      ctx.fillRect(x, 0, 2, 256);
    }
    // Top/bottom flange trim
    ctx.fillStyle = '#b4bec8';
    ctx.fillRect(0, 0, 256, 8);
    ctx.fillRect(0, 248, 256, 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSolarCellTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  if (ctx) {
    // Deep photovoltaic silicon navy-blue base
    ctx.fillStyle = '#12294d';
    ctx.fillRect(0, 0, 512, 256);

    const segs = 4;
    const segW = 512 / segs;

    for (let s = 0; s < segs; s++) {
      const sx = s * segW;
      // Crisp metallic hinge divider between foldable wing segments
      if (s > 0) {
        ctx.fillStyle = '#9aa6b4';
        ctx.fillRect(sx - 3, 0, 6, 256);
      }

      // Individual solar cells inside each segment
      const cols = 8;
      const rows = 10;
      const pad = 4;
      const cellW = (segW - pad * 2) / cols;
      const cellH = (256 - pad * 2) / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = sx + pad + c * cellW;
          const cy = pad + r * cellH;
          ctx.fillStyle = (r + c) % 2 === 0 ? '#183766' : '#15315c';
          ctx.fillRect(cx + 1, cy + 1, cellW - 2, cellH - 2);

          // Fine silver wafer interconnect line
          ctx.fillStyle = 'rgba(180, 212, 245, 0.24)';
          ctx.fillRect(cx + cellW * 0.5, cy + 1, 1, cellH - 2);
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createLatheAlongZ(profileRZ: Array<[number, number]>, segments = 32): THREE.LatheGeometry {
  // Ordered strictly in increasing Z -> rotated +PI/2 around X yields outward normals along world +Z
  const pts = profileRZ.map(([r, z]) => new THREE.Vector2(r, z));
  return new THREE.LatheGeometry(pts, segments);
}

/**
 * Builds an authentic 1:1 scale procedural Soyuz MS spacecraft (~7.35 m length, 10.7 m solar wing span).
 * Local origin `(0, 0, 0)` sits flush on the front mating ring of the SSVP docking collar pointing `-Z`,
 * and the VSK-4 ("Vzor") periscope aperture is located at `SOYUZ_PERISCOPE_LOCAL_POS` (`(0, -1.24, 2.92)`).
 */
export function buildSoyuzReplayModel(): SoyuzModelController {
  const soyuz = new THREE.Group();
  soyuz.name = 'SoyuzReplayModel';
  soyuz.visible = false;

  const boBlanketTex = createThermalBlanketTexture('#3e463d', 'rgba(26, 31, 25, 0.52)');
  const saBlanketTex = createThermalBlanketTexture('#31373e', 'rgba(18, 22, 26, 0.58)');
  const radTex = createRadiatorTexture();
  const solarTex = createSolarCellTexture();

  const boBlanketMat = new THREE.MeshStandardMaterial({
    map: boBlanketTex,
    roughness: 0.72,
    metalness: 0.14,
  });
  const saBlanketMat = new THREE.MeshStandardMaterial({
    map: saBlanketTex,
    roughness: 0.66,
    metalness: 0.18,
  });
  const whiteRadMat = new THREE.MeshStandardMaterial({
    map: radTex,
    roughness: 0.38,
    metalness: 0.16,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xc2cbd4,
    metalness: 0.78,
    roughness: 0.3,
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x8a94a0,
    metalness: 0.68,
    roughness: 0.38,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1c2128,
    metalness: 0.52,
    roughness: 0.48,
  });
  const thermalGoldMat = new THREE.MeshStandardMaterial({
    color: 0xc89a3c,
    metalness: 0.76,
    roughness: 0.28,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    map: solarTex,
    metalness: 0.42,
    roughness: 0.26,
    side: THREE.DoubleSide,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x6ab4e8,
    metalness: 0.2,
    roughness: 0.12,
    emissive: new THREE.Color(0x0c2438),
  });

  // =========================================================================
  // 1. SSVP-G4000 Docking Assembly (flush at z = 0.00..0.34, probe -0.50..0)
  // =========================================================================
  const collarRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.52, 0.18, 28, 1, true),
    metalMat
  );
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.z = 0.09;

  const collarFaceRing = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.46, 28), titaniumMat);
  collarFaceRing.rotation.y = Math.PI; // Face toward -Z
  collarFaceRing.position.z = 0.001;

  const tunnelRecess = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.36, 0.34, 24),
    darkMetalMat
  );
  tunnelRecess.rotation.x = Math.PI / 2;
  tunnelRecess.position.z = 0.18;

  // 8 perimeter latch lugs + 12 o'clock alignment index fin
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.12), titaniumMat);
    lug.position.set(Math.cos(a) * 0.49, Math.sin(a) * 0.49, 0.07);
    lug.rotation.z = a;
    soyuz.add(lug);
  }
  const indexTab12 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.08), darkMetalMat);
  indexTab12.position.set(0, 0.54, 0.05);

  const probeGroup = new THREE.Group();
  probeGroup.name = 'DockingProbe';
  const probeRod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.48, 14), metalMat);
  probeRod.rotation.x = Math.PI / 2;
  probeRod.position.z = -0.24;
  const probeHead = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.14, 14), metalMat);
  probeHead.rotation.x = -Math.PI / 2;
  probeHead.position.z = -0.49;
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.09, 0.11), titaniumMat);
    fin.position.set(Math.cos(a) * 0.065, Math.sin(a) * 0.065, -0.41);
    fin.rotation.z = a + Math.PI / 2;
    probeGroup.add(fin);
  }
  probeGroup.add(probeRod, probeHead);

  // =========================================================================
  // 2. Orbital Module — BO (z = 0.34..2.74, max R = 1.12 m)
  // =========================================================================
  const boNeck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.54, 0.68, 0.18, 28),
    titaniumMat
  );
  boNeck.rotation.x = Math.PI / 2;
  boNeck.position.z = 0.25;

  const boHull = new THREE.Mesh(
    createLatheAlongZ([
      [0.64, 0.34],
      [0.86, 0.56],
      [1.04, 0.92],
      [1.12, 1.35],
      [1.12, 1.85],
      [1.05, 2.28],
      [0.92, 2.66],
      [0.86, 2.74],
    ]),
    boBlanketMat
  );
  boHull.rotation.x = Math.PI / 2;

  // Starboard EVA / crew transfer hatch on BO (+X flank)
  const hatchRim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 24), titaniumMat);
  hatchRim.rotation.z = Math.PI / 2;
  hatchRim.position.set(1.09, 0.08, 1.56);
  const hatchLid = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 24), boBlanketMat);
  hatchLid.rotation.z = Math.PI / 2;
  hatchLid.position.set(1.12, 0.08, 1.56);

  // Lateral circular BO portholes & external EVA handrails
  for (const sign of [-1, 1]) {
    const portholeFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.05, 18), metalMat);
    portholeFrame.rotation.z = Math.PI / 2;
    portholeFrame.position.set(sign * 1.11, -0.24, 1.15);
    const portholeGlass = new THREE.Mesh(new THREE.CircleGeometry(0.11, 18), glassMat);
    portholeGlass.rotation.y = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
    portholeGlass.position.set(sign * 1.138, -0.24, 1.15);
    soyuz.add(portholeFrame, portholeGlass);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 1.25), metalMat);
    rail.position.set(sign * 1.15, 0.36, 1.52);
    soyuz.add(rail);
  }

  // Forward SMIS docking spotlight mounted below BO collar
  const smisPod = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.28), titaniumMat);
  smisPod.position.set(0, -0.68, 0.42);
  const smisLens = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 16), glassMat);
  smisLens.rotation.x = Math.PI / 2;
  smisLens.position.set(0, -0.68, 0.28);

  // KURS-NA docking radar dish & antennas on BO upper/side mast
  const kursStalk = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.46, 10), metalMat);
  kursStalk.rotation.x = 0.25;
  kursStalk.position.set(-0.36, 1.26, 1.12);
  const kursDish = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.08, 0.12, 18), thermalGoldMat);
  kursDish.rotation.x = Math.PI / 2;
  kursDish.position.set(-0.36, 1.46, 1.0);
  const kursWhip = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.65, 8), metalMat);
  kursWhip.rotation.x = -0.35;
  kursWhip.position.set(0.42, 1.32, 1.25);

  // =========================================================================
  // 3. Descent Module — SA (z = 2.74..4.78, R = 1.10 m) + VSK-4 Periscope
  // =========================================================================
  const boSaCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.9, 0.1, 32), metalMat);
  boSaCollar.rotation.x = Math.PI / 2;
  boSaCollar.position.z = 2.74;

  const saHull = new THREE.Mesh(
    createLatheAlongZ([
      [0.86, 2.74],
      [0.98, 2.98],
      [1.06, 3.35],
      [1.1, 3.85],
      [1.1, 4.45],
      [1.04, 4.78],
    ]),
    saBlanketMat
  );
  saHull.rotation.x = Math.PI / 2;

  // Aft heat-shield metallic transition band
  const heatShieldBand = new THREE.Mesh(
    new THREE.CylinderGeometry(1.06, 1.08, 0.16, 32),
    titaniumMat
  );
  heatShieldBand.rotation.x = Math.PI / 2;
  heatShieldBand.position.z = 4.74;

  // VSK-4 ("Vzor") Periscope fairing on -Y lower SA flank:
  // Optical aperture sits at SOYUZ_PERISCOPE_LOCAL_POS (0, -1.24, 2.92), clearing BO's R = 1.12 m.
  const vskTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.34, 16), titaniumMat);
  vskTurret.position.set(0, -1.07, 3.16);
  const vskHead = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.42), metalMat);
  vskHead.position.set(0, SOYUZ_PERISCOPE_LOCAL_POS.y, 3.13);
  const vskHood = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.1, 18), darkMetalMat);
  vskHood.rotation.x = Math.PI / 2;
  vskHood.position.copy(SOYUZ_PERISCOPE_LOCAL_POS);
  const vskLens = new THREE.Mesh(new THREE.CircleGeometry(0.085, 18), glassMat);
  vskLens.rotation.y = Math.PI; // Faces -Z (approach line of sight)
  vskLens.position.set(0, SOYUZ_PERISCOPE_LOCAL_POS.y, SOYUZ_PERISCOPE_LOCAL_POS.z - 0.052);

  const periscopeAnchor = new THREE.Object3D();
  periscopeAnchor.name = 'VzorPeriscopeOrigin';
  periscopeAnchor.position.copy(SOYUZ_PERISCOPE_LOCAL_POS);

  // External cable conduit fairing (KAB) running along starboard side from SA to PAO
  const kabConduit = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 1.55), metalMat);
  kabConduit.position.set(1.08, -0.32, 4.15);

  // =========================================================================
  // 4. Service Module — PAO (z = 4.78..7.35, flaring aft to R = 1.36 m)
  // =========================================================================
  const paoFwd = new THREE.Mesh(
    createLatheAlongZ([
      [1.04, 4.78],
      [1.08, 4.92],
      [1.08, 5.65],
    ]),
    darkMetalMat
  );
  paoFwd.rotation.x = Math.PI / 2;

  const paoRadiator = new THREE.Mesh(
    createLatheAlongZ([
      [1.08, 5.65],
      [1.14, 6.18],
      [1.24, 6.72],
    ]),
    whiteRadMat
  );
  paoRadiator.rotation.x = Math.PI / 2;

  const paoSkirt = new THREE.Mesh(
    createLatheAlongZ([
      [1.24, 6.72],
      [1.36, 7.05],
      [1.26, 7.08],
      [0.62, 7.02],
    ]),
    darkMetalMat
  );
  paoSkirt.rotation.x = Math.PI / 2;

  // Aft gold-foil thermal bulkhead & SKD main engine bell + KTDU vernier nozzles
  const aftFoilBulkhead = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), thermalGoldMat);
  aftFoilBulkhead.position.z = 7.01;

  const skdBell = new THREE.Mesh(
    createLatheAlongZ([
      [0.14, 6.98],
      [0.2, 7.12],
      [0.27, 7.26],
      [0.31, 7.36],
    ]),
    darkMetalMat
  );
  skdBell.rotation.x = Math.PI / 2;

  for (const xOff of [-0.42, 0.42]) {
    const auxNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.095, 0.22, 12), titaniumMat);
    auxNozzle.rotation.x = Math.PI / 2;
    auxNozzle.position.set(xOff, 0, 7.1);
    soyuz.add(auxNozzle);
  }

  // 4 radial DPO attitude thruster quad pods on PAO instrumentation section
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.26), metalMat);
    pod.position.set(Math.cos(a) * 1.12, Math.sin(a) * 1.12, 5.18);
    pod.rotation.z = a;
    soyuz.add(pod);
  }

  // =========================================================================
  // 5. Two 4-Segment Solar Array Wings (10.7 m tip-to-tip span at z = 5.58 m)
  // =========================================================================
  const makeWing = (sign: -1 | 1): THREE.Group => {
    const wingRoot = new THREE.Group();
    wingRoot.name = sign < 0 ? 'PortSolarWing' : 'StarboardSolarWing';
    wingRoot.position.set(sign * 1.14, 0, 5.58);

    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.18), titaniumMat);
    yoke.position.set(sign * 0.22, 0, 0);

    const wingPanel = new THREE.Mesh(new THREE.BoxGeometry(3.84, 0.035, 1.48), solarMat);
    wingPanel.position.set(sign * 2.32, 0, 0);

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(3.86, 0.05, 0.055), metalMat);
    topRail.position.set(sign * 2.32, 0, -0.75);
    const botRail = new THREE.Mesh(new THREE.BoxGeometry(3.86, 0.05, 0.055), metalMat);
    botRail.position.set(sign * 2.32, 0, 0.75);
    const tipCap = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.55), metalMat);
    tipCap.position.set(sign * 4.24, 0, 0);

    wingRoot.add(yoke, wingPanel, topRail, botRail, tipCap);
    return wingRoot;
  };

  const portWing = makeWing(-1);
  const starboardWing = makeWing(1);

  soyuz.add(
    collarRing,
    collarFaceRing,
    tunnelRecess,
    indexTab12,
    probeGroup,
    boNeck,
    boHull,
    hatchRim,
    hatchLid,
    smisPod,
    smisLens,
    kursStalk,
    kursDish,
    kursWhip,
    boSaCollar,
    saHull,
    heatShieldBand,
    vskTurret,
    vskHead,
    vskHood,
    vskLens,
    periscopeAnchor,
    kabConduit,
    paoFwd,
    paoRadiator,
    paoSkirt,
    aftFoilBulkhead,
    skdBell,
    portWing,
    starboardWing
  );

  return {
    group: soyuz,
    periscopeAnchor,
    setDocked: (docked: boolean) => {
      probeGroup.position.z = docked ? 0.46 : 0;
    },
    setSolarWings: (portPct: number, starboardPct: number) => {
      const clampScale = (pct: number): number =>
        pct <= 5 ? 0.08 : Math.max(0.15, Math.min(1, pct / 100));
      portWing.scale.x = clampScale(portPct);
      starboardWing.scale.x = clampScale(starboardPct);
    },
  };
}

/**
 * Builds a vertex-colored 3D flight path line showing corridor compliance
 * along the recorded approach trajectory (green = in corridor, yellow = warning, red = outside).
 */
/**
 * Builds visual docking alignment corridor cones along local +Z outward from a docking port:
 * - Inner green nominal cone (TOFS = 1.0, r(z) = max(0.15, z * 0.05))
 * - Outer amber warning cone (TOFS = 2.0, r(z) = max(0.30, z * 0.10))
 * - Range rings, 4 meridian lines, and centerline axis.
 */
export function buildAlignmentCones(lengthM = 120): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ReplayAlignmentCones';

  // Inner nominal corridor cone (TOFS = 1.0)
  const innerGeo = new THREE.CylinderGeometry(lengthM * 0.05, 0.15, lengthM, 36, 1, true);
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0x4be37a,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const innerMesh = new THREE.Mesh(innerGeo, innerMat);
  innerMesh.rotation.x = Math.PI / 2;
  innerMesh.position.z = lengthM / 2;
  group.add(innerMesh);

  // Outer warning cone (TOFS = 2.0)
  const outerGeo = new THREE.CylinderGeometry(lengthM * 0.1, 0.3, lengthM, 36, 1, true);
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0xffb347,
    transparent: true,
    opacity: 0.05,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  outerMesh.rotation.x = Math.PI / 2;
  outerMesh.position.z = lengthM / 2;
  group.add(outerMesh);

  const buildRing = (radius: number, z: number, color: number, opacity: number) => {
    const pts: THREE.Vector3[] = [];
    const segments = 48;
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, z));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    return new THREE.Line(geo, mat);
  };

  for (const z of [5, 10, 20, 40, 60, 80, 100, 120]) {
    if (z <= lengthM) {
      group.add(buildRing(Math.max(0.15, z * 0.05), z, 0x4be37a, 0.48));
    }
  }
  for (const z of [10, 20, 40, 60, 80, 100, 120]) {
    if (z <= lengthM) {
      group.add(buildRing(Math.max(0.3, z * 0.1), z, 0xffb347, 0.25));
    }
  }

  // 4 meridian lines on inner cone
  const meridianMat = new THREE.LineBasicMaterial({
    color: 0x4be37a,
    transparent: true,
    opacity: 0.38,
  });
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(cos * 0.15, sin * 0.15, 0),
      new THREE.Vector3(cos * lengthM * 0.05, sin * lengthM * 0.05, lengthM),
    ]);
    group.add(new THREE.Line(geo, meridianMat));
  }

  // Centerline axis
  const centerGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, lengthM),
  ]);
  const centerMat = new THREE.LineBasicMaterial({
    color: 0x6dff9c,
    transparent: true,
    opacity: 0.5,
  });
  group.add(new THREE.Line(centerGeo, centerMat));

  return group;
}

export function buildTrajectoryLine(samples: readonly FlightSample[]): THREE.Line {
  const positions = new Float32Array(samples.length * 3);
  const colors = new Float32Array(samples.length * 3);
  const cGreen = new THREE.Color(0x52ff5c);
  const cWarn = new THREE.Color(0xf2ea4c);
  const cRed = new THREE.Color(0xff4d4d);

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const base = i * 3;
    positions[base] = s.pos[0];
    positions[base + 1] = s.pos[1];
    positions[base + 2] = s.pos[2];

    const col = s.inCorridor ? cGreen : s.tofs < 2.0 ? cWarn : cRed;
    colors[base] = col.r;
    colors[base + 1] = col.g;
    colors[base + 2] = col.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
  });

  const line = new THREE.Line(geometry, material);
  line.name = 'RecordedTrajectoryPath';
  line.frustumCulled = false;
  return line;
}
