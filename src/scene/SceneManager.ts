import * as THREE from 'three';
import { SIMULATION_CONFIG, type SimulationConfig } from '../config/simulationConfig';
import type { SpacecraftState } from '../physics/types';

/**
 * Generates a procedural orbital IBL environment map (dark cosmic zenith, sunlit blue
 * Earth nadir hemisphere, cloud limb band, and solar specular hotspot) so metallic
 * surfaces, Kapton foil, and solar arrays render with realistic reflections.
 */
function createOrbitalEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Cosmic upper hemisphere
  const skyGeom = track(new THREE.SphereGeometry(20, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2));
  const skyMat = track(
    new THREE.MeshBasicMaterial({ color: 0x080d18, side: THREE.BackSide })
  );
  envScene.add(new THREE.Mesh(skyGeom, skyMat));

  // Sunlit Earth lower hemisphere
  const earthGeom = track(
    new THREE.SphereGeometry(20, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
  );
  const earthMat = track(
    new THREE.MeshBasicMaterial({ color: 0x2d74c8, side: THREE.BackSide })
  );
  envScene.add(new THREE.Mesh(earthGeom, earthMat));

  // Soft cloud/atmosphere band near the nadir horizon
  const limbGeom = track(new THREE.CylinderGeometry(19.5, 19.5, 5.5, 32, 1, true));
  const limbMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x9cc6f0,
      transparent: true,
      opacity: 0.45,
      side: THREE.BackSide
    })
  );
  const limbMesh = new THREE.Mesh(limbGeom, limbMat);
  limbMesh.position.y = -2.8;
  envScene.add(limbMesh);

  // Warm solar specular reflection disc aligned with SpaceEnvironment sunLight
  const sunDir = new THREE.Vector3(130, 80, 110).normalize();
  const sunHaloGeom = track(new THREE.CircleGeometry(4.4, 24));
  const sunHaloMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffe4b8,
      transparent: true,
      opacity: 0.45
    })
  );
  const sunHalo = new THREE.Mesh(sunHaloGeom, sunHaloMat);
  sunHalo.position.copy(sunDir).multiplyScalar(18.5);
  sunHalo.lookAt(0, 0, 0);
  envScene.add(sunHalo);

  const sunDiscGeom = track(new THREE.CircleGeometry(2.4, 24));
  const sunDiscMat = track(new THREE.MeshBasicMaterial({ color: 0xfff4dc }));
  const sunDisc = new THREE.Mesh(sunDiscGeom, sunDiscMat);
  sunDisc.position.copy(sunDir).multiplyScalar(18.0);
  sunDisc.lookAt(0, 0, 0);
  envScene.add(sunDisc);

  const envRT = pmrem.fromScene(envScene, 0.04);

  for (const item of disposables) {
    item.dispose();
  }
  pmrem.dispose();

  return envRT;
}

/**
 * Manages the Three.js WebGLRenderer, Soyuz Vzor PerspectiveCamera, orbital IBL
 * environment, short-range docking spotlight, and container-aware resize lifecycle.
 */
export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly container: HTMLElement;
  private readonly resizeObserver: ResizeObserver;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;

  private readonly handleResize = (): void => {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) {
      return;
    }
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  constructor(container: HTMLElement, config: SimulationConfig = SIMULATION_CONFIG) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020409);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.camera = new THREE.PerspectiveCamera(
      config.cameraFov,
      width / height,
      config.cameraNear,
      config.cameraFar
    );

    // Subtle Soyuz docking headlight attached to the spacecraft camera looking along -Z
    const dockingSpot = new THREE.SpotLight(0xdff0ff, 2.5, 55, Math.PI / 5, 0.45, 1.2);
    dockingSpot.position.set(0, 0, 0);
    dockingSpot.target.position.set(0, 0, -10);
    this.camera.add(dockingSpot);
    this.camera.add(dockingSpot.target);
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.envRenderTarget = createOrbitalEnvironment(this.renderer);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.85;

    container.appendChild(this.renderer.domElement);

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.handleResize);
  }

  public add(object: THREE.Object3D): void {
    this.scene.add(object);
  }

  public syncCamera(state: Readonly<SpacecraftState>): void {
    this.camera.position.copy(state.position);
    this.camera.quaternion.copy(state.orientation);
  }

  public render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.handleResize);
    this.envRenderTarget.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
