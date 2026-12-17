import * as THREE from 'three';

export type OrbitalLightingMode = 'day' | 'terminator' | 'night';

export type OrbitPositionPreset =
  | 'ascending-eq'
  | 'northern-apex'
  | 'descending-eq'
  | 'southern-apex';

export interface OrbitalEnvironmentState {
  lightingMode: OrbitalLightingMode;
  orbitPosition: OrbitPositionPreset;
  /** Orbital phase angle around Earth in degrees (0=orbital noon/zenith sun, 180=midnight eclipse). */
  orbitalPhaseDeg: number;
  /** Solar beta angle in degrees (-52..+52 deg). */
  betaAngleDeg: number;
  /** Initial Earth sub-satellite longitude shift in degrees (0..360). */
  earthLongitudeDeg: number;
  /** Angular separation of the Moon relative to the orbital plane in degrees. */
  moonPhaseOffsetDeg: number;
}

export const DEFAULT_ORBITAL_ENVIRONMENT: OrbitalEnvironmentState = {
  lightingMode: 'day',
  orbitPosition: 'ascending-eq',
  orbitalPhaseDeg: 32,
  betaAngleDeg: 34,
  earthLongitudeDeg: 18,
  moonPhaseOffsetDeg: 58,
};

export interface SpaceEnvironmentOptions {
  reducedGpu?: boolean;
}

export interface SpaceEnvironmentController {
  readonly group: THREE.Group;
  applyOrbitState(state: OrbitalEnvironmentState): void;
  update(deltaTime: number): void;
  getSunDirection(): THREE.Vector3;
  getSunlightFactor(): number;
  dispose(): void;
}

const EARTH_RADIUS = 3600;
const EARTH_CENTER_Y = -3840; // Nadir -Y below ISS; h = 240 -> ~20.36 deg horizon dip (~415 km orbit)
const CLOUD_RADIUS = 3616;
const ATMO_RADIUS = 3725;
const SUN_DISTANCE = 9500;
const MOON_DISTANCE = 8200;
const ORBITAL_SCROLL_RAD_PER_SEC = (Math.PI * 2) / 5501;

const ORBIT_PRESET_TILT: Record<OrbitPositionPreset, { inclZDeg: number; latXDeg: number }> = {
  'ascending-eq': { inclZDeg: -51.6, latXDeg: 0 },
  'northern-apex': { inclZDeg: -14.0, latXDeg: 51.6 },
  'descending-eq': { inclZDeg: 51.6, latXDeg: 180 },
  'southern-apex': { inclZDeg: 14.0, latXDeg: -51.6 },
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Computes unit Sun direction in ISS LVLH world coordinates (+X starboard, +Y zenith, -Z forward/+XVV).
 */
export function computeLvlhSunDirection(
  orbitalPhaseDeg: number,
  betaAngleDeg: number,
  out = new THREE.Vector3()
): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(orbitalPhaseDeg);
  const beta = THREE.MathUtils.degToRad(betaAngleDeg);
  const cosB = Math.cos(beta);
  out.set(Math.sin(beta), cosB * Math.cos(phi), -cosB * Math.sin(phi)).normalize();
  return out;
}

/**
 * Evaluates Earth eclipse visibility [0..1] from Sun direction in LVLH frame.
 */
export function computeSunlightFactor(sunDir: THREE.Vector3): number {
  // Nadir is (0, -1, 0), so cos(angle to nadir) = -sunDir.y.
  // Earth horizon cone angle is arcsin(R / (R + h)) ~ 69.64 deg -> sin(69.64) = 0.9375, cos(69.64) = 0.3478
  const earthHalfAngle = Math.asin(EARTH_RADIUS / Math.abs(EARTH_CENTER_Y));
  const angleFromNadir = Math.acos(THREE.MathUtils.clamp(-sunDir.y, -1, 1));
  const penumbraHalf = THREE.MathUtils.degToRad(2.6);
  return smoothstep((angleFromNadir - (earthHalfAngle - penumbraHalf)) / (penumbraHalf * 2));
}

function hash3D(ix: number, iy: number, iz: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise3D(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const fz = smoothstep(z - iz);

  const n000 = hash3D(ix, iy, iz);
  const n100 = hash3D(ix + 1, iy, iz);
  const n010 = hash3D(ix, iy + 1, iz);
  const n110 = hash3D(ix + 1, iy + 1, iz);
  const n001 = hash3D(ix, iy, iz + 1);
  const n101 = hash3D(ix + 1, iy, iz + 1);
  const n011 = hash3D(ix, iy + 1, iz + 1);
  const n111 = hash3D(ix + 1, iy + 1, iz + 1);

  const nx00 = lerp(n000, n100, fx);
  const nx10 = lerp(n010, n110, fx);
  const nx01 = lerp(n001, n101, fx);
  const nx11 = lerp(n011, n111, fx);

  return lerp(lerp(nx00, nx10, fy), lerp(nx01, nx11, fy), fz);
}

function fbm3D(x: number, y: number, z: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise3D(x * freq, y * freq, z * freq) * amp;
    norm += amp;
    freq *= 2.07;
    amp *= 0.5;
  }
  return sum / norm;
}

function hash2D(ix: number, iy: number, periodX: number, periodY: number): number {
  const x = ((ix % periodX) + periodX) % periodX;
  const y = ((iy % periodY) + periodY) % periodY;
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileableNoise2D(x: number, y: number, periodX: number, periodY: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const v00 = hash2D(ix, iy, periodX, periodY);
  const v10 = hash2D(ix + 1, iy, periodX, periodY);
  const v01 = hash2D(ix, iy + 1, periodX, periodY);
  const v11 = hash2D(ix + 1, iy + 1, periodX, periodY);
  return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
}

/**
 * Generates high-resolution procedural equirectangular Earth maps (2048x1024 standard,
 * 1024x512 in reduced-GPU mode):
 * - dayMap (RGB Earth continents/oceans/ice, Alpha = ocean specular mask)
 * - nightMap (warm golden coastal/inland city-light clusters)
 * - cloudMap (white wispy clouds + storm swirls)
 */
function createHighResEarthTextures(reducedGpu: boolean): {
  dayMap: THREE.DataTexture;
  nightMap: THREE.DataTexture;
  cloudMap: THREE.DataTexture;
} {
  const gw = reducedGpu ? 512 : 1024;
  const gh = reducedGpu ? 256 : 512;
  const w = reducedGpu ? 1024 : 2048;
  const h = reducedGpu ? 512 : 1024;

  // Coarse height, moisture, and cloud fields computed seamlessly on the 3D unit sphere (no polar seams!)
  const elevGrid = new Float32Array(gw * gh);
  const moistGrid = new Float32Array(gw * gh);
  const cloudGrid = new Float32Array(gw * gh);
  const cityGrid = new Float32Array(gw * gh);

  for (let y = 0; y < gh; y++) {
    const v = (y + 0.5) / gh;
    const theta = v * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const absLat = Math.abs(cosT);

    for (let x = 0; x < gw; x++) {
      const u = (x + 0.5) / gw;
      const phi = u * Math.PI * 2;
      const sx = sinT * Math.cos(phi);
      const sy = cosT;
      const sz = sinT * Math.sin(phi);

      // Tectonic continent warp
      const warpX = fbm3D(sx * 1.4 + 4.2, sy * 1.4 - 1.3, sz * 1.4 + 2.7, 3) - 0.5;
      const warpY = fbm3D(sx * 1.4 - 2.1, sy * 1.4 + 3.4, sz * 1.4 - 0.9, 3) - 0.5;
      const continent = fbm3D((sx + warpX * 0.45) * 2.1, (sy + warpY * 0.45) * 2.1, sz * 2.1 + 1.5, 4);
      const ridge = 1 - Math.abs(fbm3D(sx * 6.5 + 8.1, sy * 6.5, sz * 6.5 - 3.2, 3) * 2 - 1);
      const elevation = continent * 0.85 + ridge * 0.22 - 0.51;

      const idx = y * gw + x;
      elevGrid[idx] = elevation;
      moistGrid[idx] = fbm3D(sx * 3.1 + 11.4, sy * 3.1 - 5.2, sz * 3.1 + 7.8, 3);

      // Swirled atmospheric clouds with mid-latitude storm belts and subtropical clear zones
      const swirl = (fbm3D(sx * 2.6 + 2.0, sy * 2.6, sz * 2.6 + 5.0, 2) - 0.5) * 0.65;
      const bandBoost =
        0.09 * Math.exp(-Math.pow((absLat - 0.08) / 0.14, 2)) +
        0.13 * Math.exp(-Math.pow((absLat - 0.65) / 0.22, 2)) -
        0.11 * Math.exp(-Math.pow((absLat - 0.36) / 0.14, 2));
      const cBase = fbm3D((sx + swirl * 0.4) * 3.4 + 17.0, sy * 4.2, (sz - swirl * 0.4) * 3.4, 4);
      const cStreak = fbm3D(sx * 9.0 + sy * 3.5, sy * 7.0, sz * 9.0 - sy * 2.5, 3);
      cloudGrid[idx] = clamp01((cBase * 0.72 + cStreak * 0.28 + bandBoost - 0.44) / 0.31);

      // Urban corridors near coasts/temperate belts on land
      if (elevation > 0.002 && elevation < 0.16 && absLat < 0.78) {
        const urbanPatch = fbm3D(sx * 10.5 - 3.1, sy * 10.5 + 6.4, sz * 10.5 + 1.9, 3);
        const coastBoost = elevation < 0.045 ? 0.18 : 0.0;
        const rawCity = clamp01((urbanPatch + coastBoost - 0.59) / 0.2);
        const pinpoint = hash3D(Math.floor(u * 900), Math.floor(v * 450), 91);
        cityGrid[idx] = rawCity * rawCity * (pinpoint > 0.58 ? 0.35 + pinpoint * 0.65 : 0.08);
      }
    }
  }

  const dayData = new Uint8Array(w * h * 4);
  const nightData = new Uint8Array(w * h * 4);
  const cloudData = new Uint8Array(w * h * 4);

  const sampleBilinear = (grid: Float32Array, gx: number, gy: number): number => {
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const wx0 = ((x0 % gw) + gw) % gw;
    const wx1 = (wx0 + 1) % gw;
    const wy0 = Math.max(0, Math.min(gh - 1, y0));
    const wy1 = Math.max(0, Math.min(gh - 1, y0 + 1));

    const v00 = grid[wy0 * gw + wx0];
    const v10 = grid[wy0 * gw + wx1];
    const v01 = grid[wy1 * gw + wx0];
    const v11 = grid[wy1 * gw + wx1];
    return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
  };

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    const gy = v * gh - 0.5;
    const absLat = Math.abs(Math.cos(v * Math.PI));

    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const gx = u * gw - 0.5;

      // Fine coastal/terrain micro-detail for sharp orbital close-ups
      const micro = tileableNoise2D(u * 256, v * 128, 256, 128) - 0.5;
      const elev = sampleBilinear(elevGrid, gx, gy) + micro * 0.022;
      const moist = sampleBilinear(moistGrid, gx, gy) + micro * 0.06;
      const cloudFine = tileableNoise2D(u * 192 + v * 28, v * 96, 192, 96) - 0.5;
      const cloudAlpha = clamp01(sampleBilinear(cloudGrid, gx, gy) + cloudFine * 0.18);
      const cityVal = clamp01(sampleBilinear(cityGrid, gx, gy));

      // Polar ice caps with irregular edge
      const iceThreshold = 0.87 + micro * 0.05;
      const iceBlend = smoothstep((absLat - iceThreshold) / 0.06);

      let r = 0;
      let g = 0;
      let b = 0;
      let oceanMask = 0;

      if (elev <= 0) {
        // Deep ocean -> bright turquoise continental shelves
        const depth = clamp01(-elev / 0.18);
        const shelf = smoothstep(1 - depth);
        r = lerp(8, 24, shelf) + micro * 4;
        g = lerp(24, 92, shelf) + micro * 6;
        b = lerp(68, 138, shelf) + micro * 8;
        oceanMask = 1 - iceBlend;
      } else {
        // Biome coloring: lush forests, arid savannah, ochre desert, grey-white mountains
        const altNorm = clamp01(elev / 0.28);
        const aridity =
          smoothstep(1 - Math.abs(absLat - 0.37) / 0.25) * (1 - clamp01(moist * 1.15));

        // Vegetation green
        let landR = lerp(34, 62, moist);
        let landG = lerp(74, 108, moist);
        let landB = lerp(32, 46, moist);

        // Desert tan / terracotta
        landR = lerp(landR, 176, aridity);
        landG = lerp(landG, 144, aridity);
        landB = lerp(landB, 98, aridity);

        // Alpine rock + snow peaks
        const peak = smoothstep((altNorm - 0.52) / 0.35);
        r = lerp(landR, 195, peak) + micro * 12;
        g = lerp(landG, 192, peak) + micro * 12;
        b = lerp(landB, 188, peak) + micro * 10;
      }

      // Blend polar ice
      r = clamp01(lerp(r, 232, iceBlend) / 255) * 255;
      g = clamp01(lerp(g, 240, iceBlend) / 255) * 255;
      b = clamp01(lerp(b, 246, iceBlend) / 255) * 255;

      const outIdx = (y * w + x) * 4;
      dayData[outIdx] = Math.round(r);
      dayData[outIdx + 1] = Math.round(g);
      dayData[outIdx + 2] = Math.round(b);
      dayData[outIdx + 3] = Math.round(clamp01(oceanMask) * 255);

      const cityIntensity = elev > 0.001 && iceBlend < 0.2 ? cityVal : 0;
      nightData[outIdx] = Math.round(cityIntensity * 255);
      nightData[outIdx + 1] = Math.round(cityIntensity * 195);
      nightData[outIdx + 2] = Math.round(cityIntensity * 105);
      nightData[outIdx + 3] = 255;

      cloudData[outIdx] = 248;
      cloudData[outIdx + 1] = 251;
      cloudData[outIdx + 2] = 255;
      cloudData[outIdx + 3] = Math.round(cloudAlpha * 242);
    }
  }

  const configureTex = (data: Uint8Array): THREE.DataTexture => {
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    dayMap: configureTex(dayData),
    nightMap: configureTex(nightData),
    cloudMap: configureTex(cloudData),
  };
}

/**
 * Generates a cratered 512x512 lunar albedo texture with maria basins and bright highlands.
 */
function createMoonTexture(reducedGpu: boolean): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const rand = mulberry32(19690720);

    // Pre-generate crater list in unit-sphere space for seamless craters
    const craters: Array<{ x: number; y: number; z: number; rad: number; depth: number }> = [];
    for (let i = 0; i < 95; i++) {
      const u = rand() * 2 - 1;
      const a = rand() * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      craters.push({
        x: s * Math.cos(a),
        y: u,
        z: s * Math.sin(a),
        rad: 0.03 + Math.pow(rand(), 2.2) * 0.22,
        depth: 0.14 + rand() * 0.22,
      });
    }

    for (let y = 0; y < h; y++) {
      const theta = ((y + 0.5) / h) * Math.PI;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      for (let x = 0; x < w; x++) {
        const phi = ((x + 0.5) / w) * Math.PI * 2;
        const sx = sinT * Math.cos(phi);
        const sy = cosT;
        const sz = sinT * Math.sin(phi);

        const maria = fbm3D(sx * 2.2 + 1.5, sy * 2.2 - 0.8, sz * 2.2 + 3.1, 4);
        const detail = fbm3D(sx * 14.0, sy * 14.0, sz * 14.0, 3);
        let albedo = 0.42 + smoothstep((maria - 0.43) / 0.22) * 0.28 + (detail - 0.5) * 0.16;

        for (let c = 0; c < craters.length; c++) {
          const cr = craters[c];
          const dot = sx * cr.x + sy * cr.y + sz * cr.z;
          const dist = Math.sqrt(Math.max(0, 2 - 2 * dot));
          if (dist < cr.rad * 1.35) {
            const normD = dist / cr.rad;
            if (normD < 0.78) {
              albedo -= cr.depth * (1 - normD / 0.78) * 0.6;
            } else {
              const rim = 1 - Math.abs(normD - 0.96) / 0.38;
              albedo += Math.max(0, rim) * cr.depth * 0.85;
            }
          }
        }

        const lum = Math.round(clamp01(albedo) * 238);
        const idx = (y * w + x) * 4;
        data[idx] = lum;
        data[idx + 1] = Math.round(lum * 0.98);
        data[idx + 2] = Math.round(lum * 0.95);
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = reducedGpu ? 1 : 4;
  return tex;
}

function createStarSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const center = size / 2;
    const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
    gradient.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    gradient.addColorStop(0.25, 'rgba(255, 255, 255, 0.85)');
    gradient.addColorStop(0.6, 'rgba(220, 235, 255, 0.2)');
    gradient.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createSolarCoronaTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const c = size / 2;
    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0.0, 'rgba(255, 254, 245, 1.0)');
    grad.addColorStop(0.14, 'rgba(255, 244, 210, 0.92)');
    grad.addColorStop(0.32, 'rgba(255, 214, 148, 0.42)');
    grad.addColorStop(0.62, 'rgba(255, 180, 110, 0.11)');
    grad.addColorStop(1.0, 'rgba(255, 150, 80, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds space lighting, orbital starfield dome, high-res procedural Earth in true ISS LVLH
 * orientation (-Y nadir, -Z velocity forward), visible Sun with corona/eclipses, and Moon.
 */
export function buildSpaceEnvironment(
  options: SpaceEnvironmentOptions = {}
): SpaceEnvironmentController {
  const reducedGpu = Boolean(options.reducedGpu);
  const envGroup = new THREE.Group();
  envGroup.name = 'SpaceEnvironment';

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Primary directional sunlight with orbital self-shadowing across ISS modules and arrays
  const sunLight = new THREE.DirectionalLight(0xfffaf0, 3.2);
  sunLight.castShadow = !reducedGpu;
  if (!reducedGpu) {
    sunLight.shadow.mapSize.set(2048, 2048);
  } else {
    sunLight.shadow.mapSize.set(512, 512);
  }
  sunLight.shadow.camera.left = -65;
  sunLight.shadow.camera.right = 65;
  sunLight.shadow.camera.top = 65;
  sunLight.shadow.camera.bottom = -65;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 360;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.04;
  envGroup.add(sunLight);

  const earthshineFill = new THREE.HemisphereLight(0x28323d, 0x5c7285, 0.42);
  envGroup.add(earthshineFill);

  const earthshineBounce = new THREE.DirectionalLight(0x8aa4ba, 0.42);
  earthshineBounce.position.set(0, -120, -40);
  envGroup.add(earthshineBounce);

  const ambientFill = new THREE.AmbientLight(0x222a32, 0.18);
  envGroup.add(ambientFill);

  // Celestial group containing starfield + distant stars rotated coherently with orbital phase
  const celestialGroup = new THREE.Group();
  celestialGroup.name = 'CelestialDome';
  envGroup.add(celestialGroup);

  const starCount = 4500;
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const rand = mulberry32(19610412);
  const starPalette = [
    new THREE.Color(0xffffff),
    new THREE.Color(0xdbe8ff),
    new THREE.Color(0xfff1d6),
    new THREE.Color(0xc5dbff),
    new THREE.Color(0xffdfc4),
  ];

  for (let i = 0; i < starCount; i++) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const radius = 10600 + rand() * 1400;
    const sinPhi = Math.sqrt(Math.max(0, 1 - u * u));
    const idx = i * 3;
    positions[idx] = radius * sinPhi * Math.cos(theta);
    positions[idx + 1] = radius * u;
    positions[idx + 2] = radius * sinPhi * Math.sin(theta);

    const baseColor = starPalette[Math.floor(rand() * starPalette.length)];
    const brightness = 0.45 + rand() * 0.55;
    colors[idx] = baseColor.r * brightness;
    colors[idx + 1] = baseColor.g * brightness;
    colors[idx + 2] = baseColor.b * brightness;
  }

  const starGeom = track(new THREE.BufferGeometry());
  starGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const starTex = track(createStarSpriteTexture());
  const starMat = track(
    new THREE.PointsMaterial({
      size: 38,
      sizeAttenuation: true,
      vertexColors: true,
      map: starTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const starfield = new THREE.Points(starGeom, starMat);
  starfield.name = 'Starfield';
  celestialGroup.add(starfield);

  // Visible Sun (photosphere + corona glow sprite)
  const sunGroup = new THREE.Group();
  sunGroup.name = 'Sun';
  const sunDiscGeom = track(new THREE.SphereGeometry(72, 24, 16));
  const sunDiscMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xfffaf0,
      fog: false,
    })
  );
  const sunDiscMesh = new THREE.Mesh(sunDiscGeom, sunDiscMat);
  sunGroup.add(sunDiscMesh);

  const coronaTex = track(createSolarCoronaTexture());
  const coronaMat = track(
    new THREE.SpriteMaterial({
      map: coronaTex,
      color: 0xffefd0,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const coronaSprite = new THREE.Sprite(coronaMat);
  coronaSprite.scale.set(1450, 1450, 1);
  sunGroup.add(coronaSprite);
  envGroup.add(sunGroup);

  // Shared Sun direction uniform updated whenever orbital phase / beta changes
  const sunDirUniform = { value: new THREE.Vector3(0.5, 0.7, 0.5).normalize() };

  // Visible 3D Moon with cratered albedo and accurate sunlight phase shader
  const moonTex = track(createMoonTexture(reducedGpu));
  const moonGeom = track(new THREE.SphereGeometry(142, 48, 36));
  const moonMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uMoonTex: { value: moonTex },
        uSunDir: sunDirUniform,
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMoonTex;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          vec3 albedo = texture2D(uMoonTex, vUv).rgb;
          float ndotl = dot(normalize(vWorldNormal), normalize(uSunDir));
          float lit = smoothstep(-0.08, 0.22, ndotl) * max(0.0, ndotl) * 1.45;
          // Faint Earthshine on the unlit lunar crescent
          vec3 color = albedo * (lit + 0.028);
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }
      `,
    })
  );
  const moonMesh = new THREE.Mesh(moonGeom, moonMat);
  moonMesh.name = 'Moon';
  envGroup.add(moonMesh);

  // High-resolution Earth centered strictly Nadir (-Y) below the ISS
  const earthOrbitPivot = new THREE.Group();
  earthOrbitPivot.name = 'EarthOrbitPivot';
  earthOrbitPivot.position.set(0, EARTH_CENTER_Y, 0);
  envGroup.add(earthOrbitPivot);

  const earthSpinGroup = new THREE.Group();
  earthSpinGroup.name = 'EarthSpinGroup';
  earthOrbitPivot.add(earthSpinGroup);

  const { dayMap, nightMap, cloudMap } = createHighResEarthTextures(reducedGpu);
  track(dayMap);
  track(nightMap);
  track(cloudMap);

  const earthGeom = track(new THREE.SphereGeometry(EARTH_RADIUS, 128, 96));
  const earthMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uDayTex: { value: dayMap },
        uNightTex: { value: nightMap },
        uSunDir: sunDirUniform,
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uDayTex;
        uniform sampler2D uNightTex;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vec4 daySample = texture2D(uDayTex, vUv);
          vec3 nightSample = texture2D(uNightTex, vUv).rgb;
          vec3 dayRgb = daySample.rgb * daySample.rgb;
          vec3 nightRgb = nightSample * nightSample;
          vec3 n = normalize(vWorldNormal);
          vec3 s = normalize(uSunDir);
          vec3 v = normalize(cameraPosition - vWorldPos);

          float ndotl = dot(n, s);
          float dayFactor = smoothstep(-0.10, 0.16, ndotl);
          float diffuse = max(ndotl, 0.0);

          // Rayleigh blue limb scattering + golden sunset band at terminator
          float fresnel = pow(max(1e-4, 1.0 - max(dot(n, v), 0.0)), 3.6);
          float tBand = ndotl * 7.5;
          float terminatorBand = exp(-(tBand * tBand));
          vec3 twilightTint = vec3(1.0, 0.46, 0.18) * terminatorBand * 0.34;

          // Specular solar glint on ocean water
          vec3 hVec = normalize(s + v);
          float spec = pow(max(1e-4, dot(n, hVec)), 38.0) * daySample.a * 0.36 * dayFactor;

          vec3 dayColor = dayRgb * (0.04 + diffuse * 1.18) + twilightTint + vec3(1.0, 0.96, 0.88) * spec;
          float nightMask = 1.0 - smoothstep(-0.16, 0.04, ndotl);
          vec3 nightColor = dayRgb * 0.015 + nightRgb * (nightMask * 1.65);

          vec3 surface = mix(nightColor, dayColor, dayFactor);
          vec3 rimGlow = vec3(0.32, 0.62, 1.0) * fresnel * (0.06 + 0.72 * smoothstep(-0.22, 0.28, ndotl));
          vec3 color = surface + rimGlow;

          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }
      `,
    })
  );
  const earthMesh = new THREE.Mesh(earthGeom, earthMat);
  earthMesh.name = 'EarthLimb';
  earthSpinGroup.add(earthMesh);

  // Concentric high-resolution cloud sphere
  const cloudGeom = track(new THREE.SphereGeometry(CLOUD_RADIUS, 96, 72));
  const cloudMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uCloudTex: { value: cloudMap },
        uSunDir: sunDirUniform,
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uCloudTex;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          vec4 c = texture2D(uCloudTex, vUv);
          float ndotl = dot(normalize(vWorldNormal), normalize(uSunDir));
          float lit = smoothstep(-0.14, 0.20, ndotl);
          float tCloud = ndotl * 8.0;
          float termGlow = exp(-(tCloud * tCloud));
          vec3 dayCloud = mix(vec3(0.95, 0.98, 1.0), vec3(1.0, 0.62, 0.34), termGlow * 0.55);
          vec3 nightCloud = vec3(0.03, 0.04, 0.06);
          vec3 rgb = mix(nightCloud, dayCloud, lit);
          float alpha = c.a * (0.14 + 0.86 * lit);
          gl_FragColor = vec4(rgb, alpha);
          #include <colorspace_fragment>
        }
      `,
    })
  );
  const cloudMesh = new THREE.Mesh(cloudGeom, cloudMat);
  cloudMesh.name = 'EarthClouds';
  earthSpinGroup.add(cloudMesh);

  // Outer atmospheric Rayleigh halo
  const atmoGeom = track(new THREE.SphereGeometry(ATMO_RADIUS, 96, 64));
  const atmoMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: sunDirUniform,
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      vertexShader: `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vec3 n = normalize(vWorldNormal);
          vec3 v = normalize(cameraPosition - vWorldPos);
          float rimBase = clamp(0.65 - dot(n, v), 0.0, 1.0);
          float rim = rimBase * rimBase * rimBase;
          float ndotl = dot(-n, normalize(uSunDir));
          float lit = smoothstep(-0.28, 0.30, ndotl);
          vec3 dayAir = vec3(0.28, 0.58, 0.98);
          vec3 glow = dayAir * rim * (0.04 + 0.58 * lit);
          gl_FragColor = vec4(glow, rim * (0.06 + 0.45 * lit));
          #include <colorspace_fragment>
        }
      `,
    })
  );
  const atmosphereMesh = new THREE.Mesh(atmoGeom, atmoMat);
  atmosphereMesh.name = 'EarthAtmosphere';
  earthOrbitPivot.add(atmosphereMesh);

  let currentSunlightFactor = 1.0;
  const moonDir = new THREE.Vector3();

  const applyOrbitState = (state: OrbitalEnvironmentState): void => {
    computeLvlhSunDirection(state.orbitalPhaseDeg, state.betaAngleDeg, sunDirUniform.value);
    const s = sunDirUniform.value;
    const sunlight = computeSunlightFactor(s);
    currentSunlightFactor = sunlight;

    // Terminator golden warmth as sun grazes horizon
    const horizFactor = clamp01(1 - Math.abs(s.y) / 0.28) * sunlight;

    sunLight.position.copy(s).multiplyScalar(180);
    sunLight.intensity = sunlight * lerp(3.3, 2.35, horizFactor);
    sunLight.color.setRGB(
      1.0,
      lerp(0.98, 0.78, horizFactor),
      lerp(0.94, 0.54, horizFactor)
    );

    // Earthshine and ambient drop sharply in orbital night so SMIS flashlight becomes dramatic/useful
    earthshineFill.intensity = reducedGpu ? 0.10 + 0.52 * sunlight : 0.05 + 0.37 * sunlight;
    earthshineBounce.intensity = reducedGpu ? 0.06 + 0.48 * sunlight : 0.03 + 0.39 * sunlight;
    ambientFill.intensity = reducedGpu ? 0.08 + 0.24 * sunlight : 0.045 + 0.135 * sunlight;

    // Update visible 3D Sun
    sunGroup.position.copy(s).multiplyScalar(SUN_DISTANCE);
    sunGroup.visible = sunlight > 0.02;
    coronaMat.opacity = 0.92 * sunlight;
    sunDiscMat.color.setRGB(
      1.0,
      lerp(0.98, 0.76, horizFactor),
      lerp(0.93, 0.46, horizFactor)
    );

    // Position the visible 3D Moon in the sky hemisphere with genuine orbital diversity
    const moonAzimuthRad = THREE.MathUtils.degToRad(
      state.orbitalPhaseDeg * 0.45 + state.moonPhaseOffsetDeg
    );
    const moonElevRad = THREE.MathUtils.degToRad(16 + Math.abs(Math.sin(moonAzimuthRad)) * 28);
    const cosEl = Math.cos(moonElevRad);
    moonDir
      .set(
        cosEl * Math.sin(moonAzimuthRad),
        Math.max(0.14, Math.sin(moonElevRad)),
        -cosEl * Math.cos(moonAzimuthRad)
      )
      .normalize();
    moonMesh.position.copy(moonDir).multiplyScalar(MOON_DISTANCE);
    moonMesh.rotation.set(0.12, moonAzimuthRad, 0.05);

    // Rotate star dome coherently with orbital anomaly & beta angle
    celestialGroup.rotation.set(
      THREE.MathUtils.degToRad(state.orbitalPhaseDeg),
      0,
      THREE.MathUtils.degToRad(state.betaAngleDeg * 0.5)
    );

    // Orient Earth globe according to orbit preset & sub-satellite longitude while preserving -Y nadir
    const presetTilt = ORBIT_PRESET_TILT[state.orbitPosition];
    earthOrbitPivot.rotation.set(0, 0, 0);
    earthSpinGroup.rotation.set(
      THREE.MathUtils.degToRad(presetTilt.latXDeg),
      THREE.MathUtils.degToRad(state.earthLongitudeDeg),
      THREE.MathUtils.degToRad(presetTilt.inclZDeg)
    );
  };

  applyOrbitState(DEFAULT_ORBITAL_ENVIRONMENT);

  return {
    group: envGroup,
    applyOrbitState,
    update(deltaTime: number): void {
      if (deltaTime <= 0) return;
      // ISS flies along -Z (+XVV); Earth nadir point rotates aft toward +Z via +X rotation
      earthOrbitPivot.rotation.x += ORBITAL_SCROLL_RAD_PER_SEC * deltaTime;
      cloudMesh.rotation.y += 0.000015 * deltaTime;
    },
    getSunDirection(): THREE.Vector3 {
      return sunDirUniform.value.clone();
    },
    getSunlightFactor(): number {
      return currentSunlightFactor;
    },
    dispose(): void {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
