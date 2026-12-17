import * as THREE from 'three';
import { SIMULATION_CONFIG, type SimulationConfig } from '../config/simulationConfig';
import type { SpacecraftState } from '../physics/types';
import { SOYUZ_PERISCOPE_LOCAL_POS } from './SoyuzBuilder';

/**
 * Returns true when running inside desktop or mobile Apple Safari (not Chromium/Firefox/Edge),
 * where ANGLE→Metal WebGL2 has strict VRAM and shader-target limits.
 */
export function isSafariBrowser(
  ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
): boolean {
  return /^((?!chrome|chromium|crios|android|edg|opr|fxios).)*safari/i.test(ua);
}

export type WebGlStatusListener = (message: string | null, tone?: 'warn' | 'danger') => void;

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
    new THREE.MeshBasicMaterial({ color: 0x3e556b, side: THREE.BackSide })
  );
  envScene.add(new THREE.Mesh(earthGeom, earthMat));

  // Soft cloud/atmosphere band near the nadir horizon
  const limbGeom = track(new THREE.CylinderGeometry(19.5, 19.5, 5.5, 32, 1, true));
  const limbMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xbfd0dc,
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
  public readonly isReducedGpuMode: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly container: HTMLElement;
  private readonly resizeObserver: ResizeObserver;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private readonly smisSpotlight: THREE.SpotLight;
  private readonly periscopeOffsetLocal = SOYUZ_PERISCOPE_LOCAL_POS;
  private readonly scratchCameraOffset = new THREE.Vector3();
  private readonly defaultUp = new THREE.Vector3(0, 1, 0);
  private lastWidth = 0;
  private lastHeight = 0;
  private lastDpr = 0;
  private maxDpr: number;
  private contextLost = false;
  private contextLossCount = 0;
  private contextPermanentlyLost = false;
  private restoreRafId: number | null = null;
  private statusListener: WebGlStatusListener | null = null;

  private readonly syncViewportSize = (): void => {
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(Math.round(rect.width), this.container.clientWidth);
    const height = Math.max(Math.round(rect.height), this.container.clientHeight);
    if (width <= 0 || height <= 0) {
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    if (width === this.lastWidth && height === this.lastHeight && dpr === this.lastDpr) {
      return;
    }
    this.lastWidth = width;
    this.lastHeight = height;
    this.lastDpr = dpr;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
  };

  private readonly handleResize = (): void => {
    this.syncViewportSize();
  };

  private readonly handleContextLost = (event: Event): void => {
    this.contextLost = true;
    if (this.restoreRafId !== null) {
      window.cancelAnimationFrame(this.restoreRafId);
      this.restoreRafId = null;
    }

    this.contextLossCount += 1;
    if (this.contextLossCount <= 2) {
      event.preventDefault();
      // Downgrade immediately to Safe Mode so restored rendering avoids GPU/VRAM triggers.
      this.renderer.shadowMap.enabled = false;
      this.renderer.debug.checkShaderErrors = false;
      this.envRenderTarget?.dispose();
      this.envRenderTarget = null;
      this.scene.environment = null;
      this.maxDpr = 1;
      this.lastWidth = 0;
      this.lastHeight = 0;
      this.statusListener?.('WEBGL RECOVERING (SAFE MODE)...', 'warn');
    } else {
      // Stop claiming recovery after repeated crashes to break infinite Safari crash loops.
      this.contextPermanentlyLost = true;
      this.statusListener?.(
        'WEBGL CONTEXT LOST — QUIT & REOPEN SAFARI OR USE CHROME/FIREFOX',
        'danger'
      );
    }
  };

  private readonly handleContextRestored = (): void => {
    if (this.contextPermanentlyLost) {
      return;
    }
    if (this.restoreRafId !== null) {
      window.cancelAnimationFrame(this.restoreRafId);
    }
    // Keep Safe Mode active (no PMREM/shadowMap rebuild) and resume on next animation frame.
    this.restoreRafId = window.requestAnimationFrame(() => {
      this.restoreRafId = null;
      if (this.contextPermanentlyLost) {
        return;
      }
      this.contextLost = false;
      this.lastWidth = 0;
      this.lastHeight = 0;
      this.syncViewportSize();
      this.statusListener?.(null);
    });
  };

  constructor(container: HTMLElement, config: SimulationConfig = SIMULATION_CONFIG) {
    this.container = container;
    this.isReducedGpuMode = isSafariBrowser();
    this.maxDpr = this.isReducedGpuMode ? 1.5 : 2;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.camera = new THREE.PerspectiveCamera(
      config.cameraFov,
      width / height,
      config.cameraNear,
      config.cameraFar
    );

    // Subtle short-range Soyuz docking headlight attached to the spacecraft camera looking along -Z
    const dockingSpot = new THREE.SpotLight(0xdff0ff, 1.1, 32, Math.PI / 5, 0.45, 1.2);
    dockingSpot.position.set(0, 0, 0);
    dockingSpot.target.position.set(0, 0, -10);
    this.camera.add(dockingSpot);
    this.camera.add(dockingSpot.target);

    // SMIS periscope night-docking flashlight controlled via OVP -> C17
    this.smisSpotlight = new THREE.SpotLight(0xf4fbff, 0, 220, Math.PI / 8, 0.5, 0.7);
    this.smisSpotlight.position.set(0, 0, 0);
    this.smisSpotlight.target.position.set(0, 0, -10);
    this.smisSpotlight.visible = false;
    this.camera.add(this.smisSpotlight);
    this.camera.add(this.smisSpotlight.target);

    this.scene.add(this.camera);

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'default',
        stencil: false,
      });
    } catch {
      this.renderer = new THREE.WebGLRenderer({
        antialias: false,
        stencil: false,
      });
    }
    this.renderer.debug.checkShaderErrors = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    if (this.isReducedGpuMode) {
      this.renderer.shadowMap.enabled = false;
      this.scene.environment = null;
    } else {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      try {
        this.envRenderTarget = createOrbitalEnvironment(this.renderer);
        this.scene.environment = this.envRenderTarget.texture;
        this.scene.environmentIntensity = 0.65;
      } catch (err) {
        console.warn('Orbital IBL environment unavailable on this GPU context:', err);
        this.scene.environment = null;
      }
    }

    this.syncViewportSize();

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.handleResize);
  }

  public setStatusListener(listener: WebGlStatusListener | null): void {
    this.statusListener = listener;
  }

  /**
   * Adjusts orbital IBL reflection intensity (e.g., lowered during orbital night eclipse).
   */
  public setEnvironmentIntensity(intensity: number): void {
    this.scene.environmentIntensity = Math.max(0.05, Math.min(1.2, intensity));
  }

  /**
   * Toggle the SMIS forward periscope flashlight for night docking.
   */
  public setSmisLightEnabled(enabled: boolean): void {
    this.smisSpotlight.visible = enabled;
    this.smisSpotlight.intensity = enabled ? 14.0 : 0;
  }

  public add(object: THREE.Object3D): void {
    this.scene.add(object);
  }

  public syncCamera(state: Readonly<SpacecraftState>): void {
    this.camera.up.copy(this.defaultUp);
    this.scratchCameraOffset.copy(this.periscopeOffsetLocal).applyQuaternion(state.orientation);
    this.camera.position.copy(state.position).add(this.scratchCameraOffset);
    this.camera.quaternion.copy(state.orientation);
  }

  /**
   * Positions the camera at an arbitrary world point and aim target for external/third-person replay.
   */
  public setExternalCamera(position: THREE.Vector3, lookAt: THREE.Vector3, up?: THREE.Vector3): void {
    this.camera.position.copy(position);
    this.camera.up.copy(up ?? this.defaultUp);
    this.camera.lookAt(lookAt);
  }

  public render(): void {
    if (
      this.contextLost ||
      this.contextPermanentlyLost ||
      (typeof document !== 'undefined' && document.hidden)
    ) {
      return;
    }
    const gl = this.renderer.getContext();
    if (gl.isContextLost()) {
      this.contextLost = true;
      return;
    }
    this.syncViewportSize();
    try {
      this.renderer.render(this.scene, this.camera);
    } catch (err) {
      console.warn('WebGL render error:', err);
    }
  }

  public dispose(): void {
    if (this.restoreRafId !== null) {
      window.cancelAnimationFrame(this.restoreRafId);
      this.restoreRafId = null;
    }
    this.statusListener = null;
    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.envRenderTarget?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
