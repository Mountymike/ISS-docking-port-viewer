import './styles.css';
import { SIMULATION_CONFIG } from './config/simulationConfig';
import { InputController } from './input/InputController';
import { PropulsionSystem } from './physics/PropulsionSystem';
import { SpacecraftPhysics } from './physics/SpacecraftPhysics';
import type { ControlInputs } from './physics/types';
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

  // 1. Initialize 3D scene, orbital environment, and NASA ISS GLB model
  const sceneManager = new SceneManager(viewportContainer, SIMULATION_CONFIG);
  sceneManager.add(buildSpaceEnvironment());

  const iss = buildISS();
  sceneManager.add(iss.group);

  // 2. Initialize 6-DOF physics and Soyuz KDS propulsion state
  const physics = new SpacecraftPhysics(iss.dockingPort, SIMULATION_CONFIG);
  const propulsion = new PropulsionSystem();

  // 3. Initialize Vzor periscope monitor overlay, 4:3 MFD HUD, and keyboard controller
  const vzor = new VzorOverlay(vzorContainer);
  vzor.setModelLoading(true);
  iss.ready
    .then(() => {
      vzor.setModelLoading(false);
    })
    .catch((err) => {
      console.error('Failed to load ISS GLB model:', err);
      vzor.setModelLoading(false, 'MODEL LOAD ERR');
    });

  let latchedPrecision = false;

  const togglePortLabels = (): boolean => {
    const visible = vzor.togglePortLabels();
    iss.setPortMarkersVisible(visible);
    hud.syncPortLabelsButton(visible);
    return visible;
  };

  const resetSimulation = (): void => {
    propulsion.reset(true);
    hud.resetPropellant();
    physics.reset();
  };

  const hud = new HudController(hudContainer, {
    onReset: resetSimulation,
    onToggleGrid: () => vzor.toggleGrid(),
    onTogglePortLabels: () => togglePortLabels(),
    onTogglePrecision: () => {
      latchedPrecision = !latchedPrecision;
      return latchedPrecision;
    },
    onKdsCommand: (command) => propulsion.execute(command),
    onQuickReady: () => propulsion.applyQuickReady(),
  });

  const input = new InputController({
    onReset: resetSimulation,
    onToggleLegend: () => hud.toggleLegend(),
    onTogglePortLabels: () => togglePortLabels()
  });

  // 4. Main deltaTime simulation and render loop
  let lastTimestamp = performance.now();
  let animationFrameId = 0;

  const frame = (now: number): void => {
    const rawDelta = (now - lastTimestamp) / 1000;
    const deltaTime = Math.min(Math.max(rawDelta, 0), SIMULATION_CONFIG.maxDeltaTime);
    lastTimestamp = now;

    const rawControls = input.getInputs();
    const effectiveControls: ControlInputs = {
      ...rawControls,
      precision: rawControls.precision || latchedPrecision
    };

    const gated = propulsion.filterControls(effectiveControls);
    physics.step(gated.effective, deltaTime);
    propulsion.consumePropellant(gated.effective, deltaTime);

    const kdsStatus = propulsion.getStatus();
    if (kdsStatus.skdWarning) {
      vzor.setPropulsionNotice('CAUTION: SKD ACTIVE — DISABLE FOR DOCKING', 'danger');
    } else if (gated.blockedInput) {
      vzor.setPropulsionNotice('PROP LOCKED — COMPLETE KDS CHECK (PGS / KDU / DPO)', 'warn');
    } else {
      vzor.setPropulsionNotice(null);
    }

    sceneManager.syncCamera(physics.getState());
    sceneManager.render();

    const telemetry = physics.getTelemetry(effectiveControls.precision);
    vzor.updatePortLabels(sceneManager.camera, iss.ports);
    hud.update(telemetry, gated.effective, propulsion.getState(), kdsStatus);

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
