import * as THREE from 'three';

/**
 * Generates a soft circular glow sprite texture for crisp, non-square stars.
 */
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

/**
 * Generates a procedural Earth surface texture with deep oceans and soft cloud bands.
 */
function createEarthTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
    oceanGrad.addColorStop(0.0, '#1e4268');
    oceanGrad.addColorStop(0.5, '#0b2545');
    oceanGrad.addColorStop(1.0, '#193b60');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle continental patches
    const continents = [
      { x: 110, y: 95, rx: 48, ry: 28, color: 'rgba(65, 95, 74, 0.55)' },
      { x: 265, y: 82, rx: 62, ry: 34, color: 'rgba(84, 98, 72, 0.5)' },
      { x: 370, y: 148, rx: 40, ry: 24, color: 'rgba(92, 92, 68, 0.45)' },
      { x: 175, y: 165, rx: 32, ry: 36, color: 'rgba(72, 92, 68, 0.5)' }
    ];
    for (const c of continents) {
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.rx, c.ry, 0.25, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft atmospheric cloud wisps
    for (let i = 0; i < 95; i++) {
      const cx = ((i * 73) % width);
      const cy = ((i * 41) % (height - 20)) + 10;
      const rw = 24 + (i % 5) * 14;
      const rh = 4 + (i % 3) * 3;
      ctx.fillStyle = `rgba(235, 244, 255, ${0.08 + (i % 4) * 0.04})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, (i % 6) * 0.12 - 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Deterministic pseudo-random generator so the starfield layout stays consistent.
 */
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

/**
 * Builds space lighting, starfield dome, and a distant orbital Earth limb.
 */
export function buildSpaceEnvironment(): THREE.Group {
  const envGroup = new THREE.Group();
  envGroup.name = 'SpaceEnvironment';

  // Primary directional sunlight angled to sculpt the ISS and illuminate the +Z docking corridor
  const sunLight = new THREE.DirectionalLight(0xfff6e8, 2.6);
  sunLight.position.set(130, 80, 110);
  envGroup.add(sunLight);

  // Earthshine fill so shadowed truss and module undersides show blue orbital bounce
  const earthshineFill = new THREE.HemisphereLight(0x334466, 0x5588cc, 0.65);
  envGroup.add(earthshineFill);

  // Soft directional earthshine from nadir (-Y) to sculpt Cupola, Pirs, and Zvezda underside
  const earthshineBounce = new THREE.DirectionalLight(0x6ca6e8, 0.65);
  earthshineBounce.position.set(20, -140, 30);
  envGroup.add(earthshineBounce);

  const ambientFill = new THREE.AmbientLight(0x303848, 0.25);
  envGroup.add(ambientFill);

  // Procedural starfield on a large spherical shell
  const starCount = 3200;
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const rand = mulberry32(19610412);

  const starPalette = [
    new THREE.Color(0xffffff),
    new THREE.Color(0xdbe8ff),
    new THREE.Color(0xfff1d6),
    new THREE.Color(0xc5dbff)
  ];

  for (let i = 0; i < starCount; i++) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const radius = 2500 + rand() * 2000;
    const sinPhi = Math.sqrt(Math.max(0, 1 - u * u));

    const idx = i * 3;
    positions[idx] = radius * sinPhi * Math.cos(theta);
    positions[idx + 1] = radius * u;
    positions[idx + 2] = radius * sinPhi * Math.sin(theta);

    const baseColor = starPalette[Math.floor(rand() * starPalette.length)];
    const brightness = 0.55 + rand() * 0.45;
    colors[idx] = baseColor.r * brightness;
    colors[idx + 1] = baseColor.g * brightness;
    colors[idx + 2] = baseColor.b * brightness;
  }

  const starGeom = new THREE.BufferGeometry();
  starGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const starMat = new THREE.PointsMaterial({
    size: 16,
    sizeAttenuation: true,
    vertexColors: true,
    map: createStarSpriteTexture(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const starfield = new THREE.Points(starGeom, starMat);
  starfield.name = 'Starfield';
  envGroup.add(starfield);

  // Distant Earth limb far below (-Y) to provide intuitive orbital horizon reference
  const earthRadius = 2400;
  const earthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(earthRadius, 64, 48),
    new THREE.MeshStandardMaterial({
      map: createEarthTexture(),
      roughness: 0.85,
      metalness: 0.05
    })
  );
  earthMesh.position.set(180, -2800, -450);
  earthMesh.rotation.z = 0.25;
  earthMesh.name = 'EarthLimb';
  envGroup.add(earthMesh);

  const atmosphereMesh = new THREE.Mesh(
    new THREE.SphereGeometry(earthRadius * 1.018, 64, 48),
    new THREE.MeshBasicMaterial({
      color: 0x5aa4ff,
      transparent: true,
      opacity: 0.14,
      side: THREE.BackSide
    })
  );
  atmosphereMesh.position.copy(earthMesh.position);
  envGroup.add(atmosphereMesh);

  return envGroup;
}
