import './styles.css';
import { SIMULATION_CONFIG } from './config/simulationConfig';
import { InputController } from './input/InputController';
import { SpacecraftPhysics } from './physics/SpacecraftPhysics';
import { buildISS } from './scene/ISSBuilder';
import { SceneManager } from './scene/SceneManager';
import { buildSpaceEnvironment } from './scene/SpaceEnvironment';
import { HudController } from './ui/HudController';
import { VzorOverlay } from './ui/VzorOverlay';

function bootstrap(): void {
  const viewportContainer = document.getElementById('viewport-container');
  const vzorContainer = document.getElementById('vzor-overlay');
  const hudContainer = document.getElementById('hud-overlay');

  if (!viewportContainer || !vzorContainer || !hudContainer) {
    throw new Error('Required simulator DOM mount containers are missing.');
  }

  // 1. Initialize 3D scene, orbital environment, and procedural ISS
  const sceneManager = new SceneManager(viewportContainer, SIMULATION_CONFIG);
  sceneManager.add(buildSpaceEnvironment());

  const iss = buildISS();
  sceneManager.add(iss.group);

  // 2. Initialize 6-DOF physics relative to the ISS docking port frame
  const physics = new SpacecraftPhysics(iss.dockingPort, SIMULATION_CONFIG);

  // 3. Initialize Vzor periscope reticle, HUD, and keyboard input controller
  new VzorOverlay(vzorContainer);

  const hud = new HudController(hudContainer, {
    onReset: () => physics.reset()
  });

  const input = new InputController({
    onReset: () => physics.reset(),
    onToggleLegend: () => hud.toggleLegend()
  });

  // 4. Main deltaTime simulation and render loop
  let lastTimestamp = performance.now();
  let animationFrameId = 0;

  const frame = (now: number): void => {
    const deltaTime = (now - lastTimestamp) / 1000;
    lastTimestamp = now;

    const controls = input.getInputs();
    physics.step(controls, deltaTime);

    sceneManager.syncCamera(physics.getState());
    sceneManager.render();
    hud.update(physics.getTelemetry(controls.precision));

    animationFrameId = window.requestAnimationFrame(frame);
  };

  animationFrameId = window.requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(animationFrameId);
    input.dispose();
    sceneManager.dispose();
  });
}

bootstrap();
