import * as THREE from 'three';
import { SIMULATION_CONFIG, type SimulationConfig } from '../config/simulationConfig';
import type { SpacecraftState } from '../physics/types';

/**
 * Manages the Three.js WebGLRenderer, Soyuz Vzor PerspectiveCamera, short-range
 * docking spotlight, and resize lifecycle.
 */
export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly container: HTMLElement;

  private readonly handleResize = (): void => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  constructor(container: HTMLElement, config: SimulationConfig = SIMULATION_CONFIG) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020409);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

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
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    container.appendChild(this.renderer.domElement);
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
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
