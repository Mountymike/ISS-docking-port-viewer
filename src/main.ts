import * as THREE from 'three';
import './styles.css';
import { SIMULATION_CONFIG } from './config/simulationConfig';
import {
  DEFAULT_USER_SETTINGS,
  readDefaultUserSettings,
  type UserSettings,
} from './config/userSettings';
import { InputController } from './input/InputController';
import { ISSCollisionMesh } from './physics/CollisionDetector';
import { PropulsionSystem } from './physics/PropulsionSystem';
import { SpacecraftPhysics } from './physics/SpacecraftPhysics';
import type { AxisInput, ControlInputs, TelemetryData } from './physics/types';
import { ProfileStore } from './profiles/ProfileStore';
import type { PilotProfile, ProfileId } from './profiles/ProfileTypes';
import { FlightRecorder, type FlightRecording } from './recording/FlightRecorder';
import { buildDockingPortFrame, buildISS } from './scene/ISSBuilder';
import { SceneManager } from './scene/SceneManager';
import { buildSpaceEnvironment, DEFAULT_ORBITAL_ENVIRONMENT } from './scene/SpaceEnvironment';
import { buildPresetScenario } from './scenario/PresetScenarios';
import { generateScenario } from './scenario/ScenarioGenerator';
import {
  buildAlignmentCones,
  buildSoyuzReplayModel,
  buildTrajectoryLine,
} from './scene/SoyuzBuilder';
import { ChecklistOverlay } from './ui/ChecklistOverlay';
import { HudController } from './ui/HudController';
import { PortsOverlay } from './ui/PortsOverlay';
import { ProfileOverlay } from './ui/ProfileOverlay';
import { RecordOverlay, type ReplayCameraMode } from './ui/RecordOverlay';
import { SettingsOverlay } from './ui/SettingsOverlay';
import { VzorOverlay } from './ui/VzorOverlay';

function bootstrap(): void {
  const viewportContainer = document.getElementById('viewport-container');
  const vzorContainer = document.getElementById('vzor-overlay');
  const hudContainer = document.getElementById('hud-overlay');
  const periscopePanel = document.getElementById('periscope-panel');

  if (!viewportContainer || !vzorContainer || !hudContainer || !periscopePanel) {
    throw new Error('Required simulator DOM mount containers are missing.');
  }

  // 1. Initialize 3D scene, orbital environment, and NASA ISS GLB model
  const sceneManager = new SceneManager(viewportContainer, SIMULATION_CONFIG);
  const spaceEnv = buildSpaceEnvironment({ reducedGpu: sceneManager.isReducedGpuMode });
  sceneManager.add(spaceEnv.group);
  sceneManager.setEnvironmentIntensity(0.09 + 0.56 * spaceEnv.getSunlightFactor());

  const iss = buildISS({ reducedGpu: sceneManager.isReducedGpuMode });
  sceneManager.add(iss.group);

  const soyuzModel = buildSoyuzReplayModel();
  sceneManager.add(soyuzModel.group);

  // 2. Initialize 6-DOF physics, Soyuz KDS propulsion state, and flight recorder
  const physics = new SpacecraftPhysics(iss.dockingPort, SIMULATION_CONFIG);
  const propulsion = new PropulsionSystem();
  const flightRecorder = new FlightRecorder();
  const profileStore = new ProfileStore();
  let activeProfile: PilotProfile = profileStore.getProfile('mickey');
  let activeReplayRecording: FlightRecording | null = null;
  let activeSettings: UserSettings = readDefaultUserSettings() ?? { ...DEFAULT_USER_SETTINGS };
  physics.setFlightFeelMultipliers(activeSettings);

  // 3. Initialize Vzor periscope monitor overlay, 4:3 MFD HUD, and keyboard controller
  const vzor = new VzorOverlay(vzorContainer);
  sceneManager.setStatusListener((msg, tone) => vzor.setWebGlStatus(msg, tone));
  vzor.setModelLoading(true);
  let issCollider: ISSCollisionMesh | null = null;
  iss.ready
    .then(() => {
      const collisionRoot = iss.getCollisionRoot();
      if (collisionRoot) {
        issCollider = ISSCollisionMesh.fromObject(collisionRoot);
      }
      vzor.setModelLoading(false);
    })
    .catch((err) => {
      console.error('Failed to load ISS GLB model:', err);
      vzor.setModelLoading(false, 'MODEL LOAD ERR');
    });

  let latchedPrecision = false;
  let selectedPortId: number | null = null;
  let lastRecUiQuarter = -1;
  let trajectoryLine: THREE.Line | null = null;
  let alignmentCones: THREE.Group | null = null;
  let missionNotice: string | null = null;
  let missionNoticeUntilMs = 0;

  let issPitchRateRad = 0;
  let issPitchAngleRad = 0;
  let activeTargetBaseFrame = {
    position: iss.dockingPort.position.clone(),
    orientation: iss.dockingPort.orientation.clone(),
    allowCapture: true,
  };
  const issPitchAxisX = new THREE.Vector3(1, 0, 0);
  const scratchIssQuat = new THREE.Quaternion();
  const scratchIssInvQuat = new THREE.Quaternion();
  const scratchIssOmega = new THREE.Vector3();
  const scratchWorldPortPos = new THREE.Vector3();
  const scratchWorldPortQuat = new THREE.Quaternion();
  const scratchWorldPortVel = new THREE.Vector3();
  const scratchLocalShipPos = new THREE.Vector3();
  const scratchLocalShipQuat = new THREE.Quaternion();
  const scratchRelImpactVel = new THREE.Vector3();

  const syncIssTransformAndTarget = (): void => {
    iss.group.rotation.set(issPitchAngleRad, 0, 0);
    iss.group.updateMatrixWorld(true);
    scratchIssQuat.setFromAxisAngle(issPitchAxisX, issPitchAngleRad);
    scratchWorldPortPos.copy(activeTargetBaseFrame.position).applyQuaternion(scratchIssQuat);
    scratchWorldPortQuat
      .copy(scratchIssQuat)
      .multiply(activeTargetBaseFrame.orientation)
      .normalize();
    scratchIssOmega.set(issPitchRateRad, 0, 0);
    scratchWorldPortVel.crossVectors(scratchIssOmega, scratchWorldPortPos);
    physics.setTargetDockingPort({
      position: scratchWorldPortPos,
      orientation: scratchWorldPortQuat,
      portVelocity: scratchWorldPortVel,
      portAngularVelocity: scratchIssOmega,
      allowCapture: activeTargetBaseFrame.allowCapture,
    });
  };

  const replayState: {
    active: boolean;
    playing: boolean;
    timeSec: number;
    speed: number;
    cameraMode: ReplayCameraMode;
    showPath: boolean;
    showCones: boolean;
    orbitYaw: number;
    orbitPitch: number;
    orbitRadius: number;
    basePortPosition: THREE.Vector3;
    basePortOrientation: THREE.Quaternion;
    targetPortPosition: THREE.Vector3;
    targetPortOrientation: THREE.Quaternion;
  } = {
    active: false,
    playing: false,
    timeSec: 0,
    speed: 1,
    cameraMode: 'chase',
    showPath: true,
    showCones: true,
    orbitYaw: 0.7,
    orbitPitch: 0.35,
    orbitRadius: 24,
    basePortPosition: iss.dockingPort.position.clone(),
    basePortOrientation: iss.dockingPort.orientation.clone(),
    targetPortPosition: iss.dockingPort.position.clone(),
    targetPortOrientation: iss.dockingPort.orientation.clone(),
  };

  const clearTrajectoryLine = (): void => {
    if (trajectoryLine) {
      sceneManager.scene.remove(trajectoryLine);
      trajectoryLine.geometry.dispose();
      (trajectoryLine.material as THREE.Material).dispose();
      trajectoryLine = null;
    }
  };

  const clearAlignmentCones = (): void => {
    if (alignmentCones) {
      alignmentCones.parent?.remove(alignmentCones);
      const disposedMats = new Set<THREE.Material>();
      alignmentCones.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine) {
          const renderObj = obj as THREE.Mesh | THREE.Line;
          renderObj.geometry?.dispose();
          const mat = renderObj.material;
          if (Array.isArray(mat)) {
            mat.forEach((m) => {
              if (!disposedMats.has(m)) {
                m.dispose();
                disposedMats.add(m);
              }
            });
          } else if (mat && !disposedMats.has(mat)) {
            mat.dispose();
            disposedMats.add(mat);
          }
        }
      });
      alignmentCones = null;
    }
  };

  const exitReplay = (): void => {
    if (!replayState.active) {
      return;
    }
    replayState.active = false;
    replayState.playing = false;
    soyuzModel.group.visible = false;
    soyuzModel.setDocked(false);
    viewportContainer.classList.remove('is-crashed');
    clearTrajectoryLine();
    clearAlignmentCones();
    recordOverlay.setReplayRecording(null);
    vzor.setExternalViewMode(false);
    vzor.setPropulsionNotice(null);
    syncIssTransformAndTarget();
    sceneManager.syncCamera(physics.getState());
    recordOverlay.setReplayState(false, false, 0, 0, replayState.speed, replayState.cameraMode);
  };

  const togglePortLabels = (): boolean => {
    const visible = vzor.togglePortLabels();
    iss.setPortMarkersVisible(visible);
    hud.syncPortLabelsButton(visible);
    return visible;
  };

  const resetSimulation = (): void => {
    issPitchAngleRad = 0;
    syncIssTransformAndTarget();
    propulsion.reset(true);
    hud.resetPropellant();
    hud.syncKds(propulsion.getState(), propulsion.getStatus());
    physics.reset();
  };

  let portsOverlay!: PortsOverlay;
  let recordOverlay!: RecordOverlay;
  let profileOverlay!: ProfileOverlay;

  const applyProfileSettings = (nextSettings: UserSettings): void => {
    activeSettings = nextSettings;
    physics.setFlightFeelMultipliers(nextSettings);
    viewportContainer.classList.toggle('is-inverted', nextSettings.invertPeriscope);
    hud.setMfdInversion(nextSettings.invertMfdTranslation, nextSettings.invertMfdRotation);
  };

  let historyRequestToken = 0;
  const refreshProfileHistory = async (
    filter: ProfileId | 'all' = recordOverlay.getHistoryFilter()
  ): Promise<void> => {
    const token = ++historyRequestToken;
    const flights = await profileStore.listFlights(filter);
    if (token === historyRequestToken) {
      recordOverlay.setFlightHistory(flights);
    }
  };

  const enterReplayWithRecording = (
    rec: FlightRecording,
    cameraMode: ReplayCameraMode,
    showPath: boolean,
    showCones: boolean
  ): void => {
    if (rec.samples.length === 0) {
      return;
    }
    activeReplayRecording = rec;
    clearTrajectoryLine();
    trajectoryLine = buildTrajectoryLine(rec.samples);
    trajectoryLine.visible = showPath;
    sceneManager.add(trajectoryLine);

    const recordedPort = iss.ports.find((p) => p.id === rec.meta.portId);
    const portFrame = recordedPort ? buildDockingPortFrame(recordedPort) : iss.dockingPort;
    replayState.basePortPosition.copy(portFrame.position);
    replayState.basePortOrientation.copy(portFrame.orientation);
    replayState.targetPortPosition.copy(portFrame.position);
    replayState.targetPortOrientation.copy(portFrame.orientation);

    clearAlignmentCones();
    alignmentCones = buildAlignmentCones(120);
    alignmentCones.position.copy(portFrame.position);
    alignmentCones.quaternion.copy(portFrame.orientation);
    alignmentCones.visible = showCones;
    iss.group.add(alignmentCones);

    replayState.active = true;
    replayState.playing = true;
    replayState.timeSec = 0;
    replayState.cameraMode = cameraMode;
    replayState.showPath = showPath;
    replayState.showCones = showCones;

    recordOverlay.setOpen(false);
    recordOverlay.setReplayRecording(rec);
    recordOverlay.setReplayState(
      true,
      true,
      0,
      rec.evaluation.durationSec,
      replayState.speed,
      cameraMode,
      showCones
    );
  };

  const hud = new HudController(hudContainer, {
    onReset: resetSimulation,
    onToggleGrid: () => vzor.toggleGrid(),
    onTogglePortLabels: () => togglePortLabels(),
    onTogglePrecision: () => {
      latchedPrecision = !latchedPrecision;
      return latchedPrecision;
    },
    onKdsCommand: (command) => {
      propulsion.execute(command);
      hud.syncKds(propulsion.getState(), propulsion.getStatus());
    },
    onQuickReady: () => {
      propulsion.applyQuickReady();
      hud.syncKds(propulsion.getState(), propulsion.getStatus());
    },
    onToggleSmis: (enabled) => {
      sceneManager.setSmisLightEnabled(enabled);
    },
    dockingPorts: iss.ports,
    onSelectDockingPort: (portId) => {
      selectedPortId = portId;
      if (portId === 0) {
        activeTargetBaseFrame = {
          position: new THREE.Vector3(0, 0, 0),
          orientation: new THREE.Quaternion(),
          allowCapture: false,
        };
        iss.setSelectedPort(null);
        portsOverlay.setSelectedPort(null);
        syncIssTransformAndTarget();
        return;
      }

      const port = portId === null ? null : iss.ports.find((p) => p.id === portId) ?? null;
      const frame = port ? buildDockingPortFrame(port) : iss.dockingPort;
      activeTargetBaseFrame = {
        position: frame.position.clone(),
        orientation: frame.orientation.clone(),
        allowCapture: true,
      };
      syncIssTransformAndTarget();
      iss.setSelectedPort(portId);
      portsOverlay.setSelectedPort(portId);
    },
  });

  const checklist = new ChecklistOverlay(periscopePanel);
  const settings = new SettingsOverlay(periscopePanel, activeSettings, iss.ports, {
    onOpen: () => {
      checklist.setOpen(false);
      portsOverlay.setOpen(false);
      recordOverlay.setOpen(false);
    },
    onSaveForSession: (nextSettings) => {
      applyProfileSettings(nextSettings);
    },
    onSaveProfileSettings: (nextSettings) => {
      applyProfileSettings(nextSettings);
      const targetId = activeProfile.id;
      void profileStore.updateProfile(targetId, { settings: nextSettings }).then((updated) => {
        if (activeProfile.id === targetId) {
          activeProfile = updated;
        }
        profileOverlay.setProfiles(profileStore.getProfiles());
        if (activeProfile.id === targetId) {
          profileOverlay.setActiveProfile(updated);
        }
      });
    },
    onLaunchPresetScenario: (presetId) => {
      exitReplay();
      if (flightRecorder.isRecording()) {
        flightRecorder.stop();
        recordOverlay.setRecordingState(false, 0, 0);
      }

      const built = buildPresetScenario(presetId, iss.ports);
      issPitchAngleRad = 0;
      issPitchRateRad = THREE.MathUtils.degToRad(built.issPitchRateDegps);

      spaceEnv.applyOrbitState(built.orbitalState);
      sceneManager.setEnvironmentIntensity(0.09 + 0.56 * spaceEnv.getSunlightFactor());

      propulsion.applyState(built.initialKdsState);
      hud.resetPropellant();
      hud.syncKds(propulsion.getState(), propulsion.getStatus());
      hud.setSoyuzAuxState(built.initialAuxState);

      if (built.targetPort) {
        const tf = buildDockingPortFrame(built.targetPort);
        activeTargetBaseFrame = {
          position: tf.position.clone(),
          orientation: tf.orientation.clone(),
          allowCapture: true,
        };
      } else {
        activeTargetBaseFrame = {
          position: new THREE.Vector3(0, 0, 0),
          orientation: new THREE.Quaternion(),
          allowCapture: false,
        };
      }

      hud.setSelectedDockingPort(null);
      syncIssTransformAndTarget();
      physics.setScenarioInitialPose({
        position: built.initialPosition,
        orientation: built.initialOrientation,
        velocity: built.initialVelocity,
        angularVelocity: built.initialAngularVelocity,
      });

      missionNotice = `IRS ${built.preset.code}: ${built.preset.title}`;
      missionNoticeUntilMs = performance.now() + 8000;
      return built;
    },
    onGenerateScenario: (scenarioConfig) => {
      exitReplay();
      if (flightRecorder.isRecording()) {
        flightRecorder.stop();
        recordOverlay.setRecordingState(false, 0, 0);
      }

      issPitchAngleRad = 0;
      issPitchRateRad = 0;

      const generated = generateScenario(scenarioConfig, iss.ports);
      spaceEnv.applyOrbitState(generated.orbitalState);
      sceneManager.setEnvironmentIntensity(0.09 + 0.56 * spaceEnv.getSunlightFactor());

      propulsion.applyState(generated.initialKdsState);
      hud.resetPropellant();
      hud.syncKds(propulsion.getState(), propulsion.getStatus());
      hud.setSoyuzAuxState(generated.initialAuxState);

      const targetFrame = buildDockingPortFrame(generated.targetPort);
      activeTargetBaseFrame = {
        position: targetFrame.position.clone(),
        orientation: targetFrame.orientation.clone(),
        allowCapture: true,
      };
      hud.setSelectedDockingPort(generated.autoSelectTarget ? generated.targetPort.id : null);
      syncIssTransformAndTarget();
      physics.setScenarioInitialPose({
        position: generated.initialPosition,
        orientation: generated.initialOrientation,
        velocity: generated.initialVelocity,
        angularVelocity: generated.initialAngularVelocity,
      });

      missionNotice = `MISSION: PORT ${generated.targetPort.id} — ${generated.targetPort.shortLabel} (${generated.summary.lightingLabel})`;
      missionNoticeUntilMs = performance.now() + 7000;
      return generated;
    },
    onResetStandardScenario: () => {
      exitReplay();
      if (flightRecorder.isRecording()) {
        flightRecorder.stop();
        recordOverlay.setRecordingState(false, 0, 0);
      }

      issPitchAngleRad = 0;
      issPitchRateRad = 0;

      spaceEnv.applyOrbitState(DEFAULT_ORBITAL_ENVIRONMENT);
      sceneManager.setEnvironmentIntensity(0.09 + 0.56 * spaceEnv.getSunlightFactor());

      propulsion.reset(false);
      hud.resetPropellant();
      hud.syncKds(propulsion.getState(), propulsion.getStatus());
      hud.setSoyuzAuxState({
        sepPortPct: 100,
        sepStarboardPct: 100,
        smisEnabled: false,
      });

      activeTargetBaseFrame = {
        position: iss.dockingPort.position.clone(),
        orientation: iss.dockingPort.orientation.clone(),
        allowCapture: true,
      };
      hud.setSelectedDockingPort(null);
      syncIssTransformAndTarget();
      physics.clearScenarioInitialPose();
      missionNotice = null;
      missionNoticeUntilMs = 0;
    },
  });
  portsOverlay = new PortsOverlay(periscopePanel, () => {
    checklist.setOpen(false);
    settings.setOpen(false);
    recordOverlay.setOpen(false);
  });
  recordOverlay = new RecordOverlay(periscopePanel, {
    onOpen: () => {
      checklist.setOpen(false);
      settings.setOpen(false);
      portsOverlay.setOpen(false);
      void refreshProfileHistory();
    },
    onToggleRecord: ({ blockNr, callsign }) => {
      if (flightRecorder.isRecording()) {
        const completed = flightRecorder.stop();
        recordOverlay.setRecordingState(false, 0, 0);
        recordOverlay.setCompletedRecording(completed);
        if (completed) {
          activeReplayRecording = completed;
          const ownerId = activeProfile.id;
          void profileStore.saveFlight(ownerId, completed).then(() => refreshProfileHistory());
        }
      } else {
        exitReplay();
        if (selectedPortId === 0) {
          flightRecorder.start({
            blockNr,
            callsign,
            portId: 0,
            portLabel: '0 - ISS CoG',
          });
        } else {
          const activePort =
            iss.ports.find((p) => p.id === (selectedPortId ?? 3)) ?? iss.ports[2];
          flightRecorder.start({
            blockNr,
            callsign,
            portId: activePort.id,
            portLabel: `${activePort.id} - ${activePort.shortLabel}`,
          });
        }
        lastRecUiQuarter = -1;
        recordOverlay.setRecordingState(true, 0, 0);
      }
    },
    onEnterReplay: (cameraMode, showPath, showCones) => {
      const rec = activeReplayRecording ?? flightRecorder.getLastRecording();
      if (rec) {
        enterReplayWithRecording(rec, cameraMode, showPath, showCones);
      }
    },
    onExitReplay: exitReplay,
    onReplayControl: (action) => {
      const rec = activeReplayRecording ?? flightRecorder.getLastRecording();
      const dur = rec?.evaluation.durationSec ?? 0;

      if (action.playing !== undefined) {
        if (action.playing && replayState.timeSec >= dur) {
          replayState.timeSec = 0;
        }
        replayState.playing = action.playing;
      }
      if (action.timeSec !== undefined) {
        replayState.timeSec = Math.max(0, Math.min(dur, action.timeSec));
      }
      if (action.speed !== undefined) {
        replayState.speed = action.speed;
      }
      if (action.cameraMode !== undefined) {
        replayState.cameraMode = action.cameraMode;
      }
      if (action.showPath !== undefined) {
        replayState.showPath = action.showPath;
        if (trajectoryLine) {
          trajectoryLine.visible = action.showPath;
        }
      }
      if (action.showCones !== undefined) {
        replayState.showCones = action.showCones;
        if (alignmentCones) {
          alignmentCones.visible = action.showCones;
        }
      }
    },
    onExportCsv: () => {
      const rec = activeReplayRecording ?? flightRecorder.getLastRecording();
      if (rec) {
        downloadRecordingFile(
          buildRecordingFilename(rec, 'csv'),
          FlightRecorder.toCsv(rec),
          'text/csv;charset=utf-8'
        );
      }
    },
    onExportJson: () => {
      const rec = activeReplayRecording ?? flightRecorder.getLastRecording();
      if (rec) {
        downloadRecordingFile(
          buildRecordingFilename(rec, 'json'),
          FlightRecorder.toJson(rec),
          'application/json;charset=utf-8'
        );
      }
    },
    onFilterHistory: (filter) => {
      void refreshProfileHistory(filter);
    },
    onRefreshHistory: () => {
      void refreshProfileHistory();
    },
    onExportBundle: () => {
      void profileStore.exportAllFlightsBundle().then((bundle) => {
        downloadRecordingFile(
          'soyuz_crew_flight_bundle.json',
          JSON.stringify(bundle, null, 2),
          'application/json;charset=utf-8'
        );
      });
    },
    onImportJson: (jsonText) => {
      void profileStore
        .importJsonPayload(jsonText, activeProfile.id)
        .then(({ importedCount, latestRecording }) => {
          if (latestRecording) {
            activeReplayRecording = latestRecording;
            recordOverlay.setCompletedRecording(latestRecording);
          }
          if (importedCount === 0) {
            recordOverlay.setFlightHistory([], false, 'All entries in this bundle were already imported.');
            setTimeout(() => {
              void refreshProfileHistory();
            }, 1800);
          } else {
            void refreshProfileHistory();
          }
        })
        .catch((err) => {
          console.error('Could not import flight JSON:', err);
          recordOverlay.setFlightHistory([], false, 'Invalid JSON flight or bundle file.');
        });
    },
    onSelectHistoryFlight: (summary, action) => {
      if (action === 'delete') {
        void profileStore.deleteFlight(summary).then(() => refreshProfileHistory());
        return;
      }
      void profileStore.loadFlightRecording(summary).then((loaded) => {
        if (!loaded) {
          recordOverlay.setFlightHistory([], false, 'Could not load flight replay data.');
          void refreshProfileHistory();
          return;
        }
        activeReplayRecording = loaded;
        recordOverlay.setCompletedRecording(loaded);
        if (action === 'replay') {
          enterReplayWithRecording(
            loaded,
            replayState.cameraMode,
            replayState.showPath,
            replayState.showCones
          );
        } else if (action === 'csv') {
          downloadRecordingFile(
            buildRecordingFilename(loaded, 'csv'),
            FlightRecorder.toCsv(loaded),
            'text/csv;charset=utf-8'
          );
        } else if (action === 'json') {
          downloadRecordingFile(
            buildRecordingFilename(loaded, 'json'),
            FlightRecorder.toJson(loaded),
            'application/json;charset=utf-8'
          );
        }
      });
    },
  });

  profileOverlay = new ProfileOverlay(periscopePanel, profileStore.getProfiles(), {
    onSelectProfile: (profile) => {
      if (flightRecorder.isRecording()) {
        const completed = flightRecorder.stop();
        recordOverlay.setRecordingState(false, 0, 0);
        if (completed) {
          void profileStore.saveFlight(activeProfile.id, completed).then(() => refreshProfileHistory());
        }
      }
      exitReplay();
      activeProfile = profile;
      activeReplayRecording = null;
      applyProfileSettings(profile.settings);
      settings.setSettings(profile.settings);
      recordOverlay.setCompletedRecording(null);
      recordOverlay.setActiveProfileName(profile.name);
      void refreshProfileHistory();
    },
    onChangeAvatar: (profileId, avatarId) => {
      void profileStore.updateProfile(profileId, { avatarId }).then((updated) => {
        const profiles = profileStore.getProfiles();
        profileOverlay.setProfiles(profiles);
        recordOverlay.setHistoryProfiles(profiles);
        if (activeProfile.id === profileId) {
          activeProfile = updated;
          profileOverlay.setActiveProfile(updated);
        }
      });
    },
  });

  void profileStore.init().then((loadedProfiles) => {
    profileOverlay.setProfiles(loadedProfiles);
    recordOverlay.setHistoryProfiles(loadedProfiles);
    activeProfile = profileStore.getProfile(activeProfile.id);
    profileOverlay.setActiveProfile(activeProfile);
    void refreshProfileHistory();
  });

  // Mouse drag & wheel zoom for Free Orbit replay camera
  let draggingOrbit = false;
  let dragLastX = 0;
  let dragLastY = 0;
  const handleViewportPointerDown = (e: PointerEvent): void => {
    if (!replayState.active || replayState.cameraMode !== 'orbit') return;
    draggingOrbit = true;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    viewportContainer.setPointerCapture(e.pointerId);
  };
  const handleViewportPointerMove = (e: PointerEvent): void => {
    if (!draggingOrbit) return;
    const dx = e.clientX - dragLastX;
    const dy = e.clientY - dragLastY;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    replayState.orbitYaw -= dx * 0.008;
    replayState.orbitPitch = Math.max(
      -1.35,
      Math.min(1.35, replayState.orbitPitch + dy * 0.008)
    );
  };
  const handleViewportPointerUp = (e: PointerEvent): void => {
    if (!draggingOrbit) return;
    draggingOrbit = false;
    if (viewportContainer.hasPointerCapture(e.pointerId)) {
      viewportContainer.releasePointerCapture(e.pointerId);
    }
  };
  const handleViewportWheel = (e: WheelEvent): void => {
    if (!replayState.active || replayState.cameraMode !== 'orbit') return;
    e.preventDefault();
    replayState.orbitRadius = Math.max(
      6,
      Math.min(180, replayState.orbitRadius * (1 + Math.sign(e.deltaY) * 0.12))
    );
  };
  viewportContainer.addEventListener('pointerdown', handleViewportPointerDown);
  viewportContainer.addEventListener('pointermove', handleViewportPointerMove);
  viewportContainer.addEventListener('pointerup', handleViewportPointerUp);
  viewportContainer.addEventListener('pointercancel', handleViewportPointerUp);
  viewportContainer.addEventListener('wheel', handleViewportWheel, { passive: false });
  viewportContainer.classList.toggle('is-inverted', activeSettings.invertPeriscope);
  hud.setMfdInversion(activeSettings.invertMfdTranslation, activeSettings.invertMfdRotation);

  const input = new InputController({
    onReset: () => {
      if (!profileOverlay.isOpen()) {
        resetSimulation();
      }
    },
    onToggleLegend: () => {
      if (!profileOverlay.isOpen()) {
        hud.toggleLegend();
      }
    },
    onTogglePortLabels: () => {
      if (!profileOverlay.isOpen()) {
        togglePortLabels();
      }
    }
  });

  // 4. Main deltaTime simulation and render loop
  let lastTimestamp = performance.now();
  let animationFrameId = 0;

  const scratchCamPos = new THREE.Vector3();
  const scratchCamLook = new THREE.Vector3();
  const scratchCamUp = new THREE.Vector3();

  const frame = (now: number): void => {
    animationFrameId = window.requestAnimationFrame(frame);

    const rawDelta = (now - lastTimestamp) / 1000;
    const deltaTime = Math.min(Math.max(rawDelta, 0), SIMULATION_CONFIG.maxDeltaTime);
    lastTimestamp = now;

    if (profileOverlay.isOpen()) {
      sceneManager.syncCamera(physics.getState());
      sceneManager.render();
      return;
    }

    if (replayState.active) {
      const rec = activeReplayRecording ?? flightRecorder.getLastRecording();
      if (!rec || rec.samples.length === 0) {
        exitReplay();
        return;
      }

      const duration = rec.evaluation.durationSec;
      if (replayState.playing) {
        replayState.timeSec += deltaTime * replayState.speed;
        if (replayState.timeSec >= duration) {
          replayState.timeSec = duration;
          replayState.playing = false;
        }
      }

      const { position, quaternion, sample, issPitchRad } = FlightRecorder.interpolateSample(
        rec.samples,
        replayState.timeSec
      );
      iss.group.rotation.set(issPitchRad, 0, 0);
      iss.group.updateMatrixWorld(true);
      scratchIssQuat.setFromAxisAngle(issPitchAxisX, issPitchRad);
      replayState.targetPortPosition
        .copy(replayState.basePortPosition)
        .applyQuaternion(scratchIssQuat);
      replayState.targetPortOrientation
        .copy(scratchIssQuat)
        .multiply(replayState.basePortOrientation)
        .normalize();

      soyuzModel.group.position.copy(position);
      soyuzModel.group.quaternion.copy(quaternion);
      soyuzModel.setDocked(sample.isDocked);
      const replayAux = hud.getSoyuzAuxState();
      soyuzModel.setSolarWings(replayAux.sepPortPct, replayAux.sepStarboardPct);
      viewportContainer.classList.toggle('is-crashed', Boolean(sample.isCrashed));

      if (replayState.cameraMode === 'periscope') {
        soyuzModel.group.visible = false;
        vzor.setExternalViewMode(false);
        sceneManager.syncCamera({
          position,
          velocity: new THREE.Vector3(...sample.vel),
          orientation: quaternion,
          angularVelocity: new THREE.Vector3(),
          activeLinearAccelLocal: new THREE.Vector3(),
        });
      } else {
        soyuzModel.group.visible = true;
        vzor.setExternalViewMode(true);

        if (replayState.cameraMode === 'chase') {
          scratchCamPos.set(5.0, 4.4, 14.5).applyQuaternion(quaternion).add(position);
          scratchCamLook.set(0, 0, -4).applyQuaternion(quaternion).add(position);
          scratchCamUp.set(0, 1, 0).applyQuaternion(quaternion);
          sceneManager.setExternalCamera(scratchCamPos, scratchCamLook, scratchCamUp);
        } else if (replayState.cameraMode === 'port') {
          scratchCamPos
            .set(5.5, 3.2, 2.5)
            .applyQuaternion(replayState.targetPortOrientation)
            .add(replayState.targetPortPosition);
          scratchCamUp.set(0, 1, 0).applyQuaternion(replayState.targetPortOrientation);
          sceneManager.setExternalCamera(scratchCamPos, position, scratchCamUp);
        } else {
          const cosP = Math.cos(replayState.orbitPitch);
          scratchCamPos.set(
            position.x + replayState.orbitRadius * cosP * Math.sin(replayState.orbitYaw),
            position.y + replayState.orbitRadius * Math.sin(replayState.orbitPitch),
            position.z + replayState.orbitRadius * cosP * Math.cos(replayState.orbitYaw)
          );
          sceneManager.setExternalCamera(scratchCamPos, position);
        }
      }

      const modeLabel =
        replayState.cameraMode === 'chase'
          ? 'CHASE CAM'
          : replayState.cameraMode === 'port'
            ? 'ISS PORT CAM'
            : replayState.cameraMode === 'orbit'
              ? 'FREE ORBIT (DRAG / SCROLL)'
              : 'PERISCOPE';
      vzor.setPropulsionNotice(
        `REPLAY · ${modeLabel}${sample.isCrashed ? ' (CRASH)' : ''}`,
        sample.isCrashed ? 'danger' : 'ok'
      );

      iss.updateBlinkingPort(activeSettings.blinkingPort, now / 1000);
      sceneManager.render();
      vzor.updatePortLabels(sceneManager.camera, iss.ports, iss.group.quaternion);

      const inp = sample.inputs;
      const replayControls: ControlInputs = inp
        ? {
            translateX: inp.tx,
            translateY: inp.ty,
            translateZ: inp.tz,
            pitch: inp.pitch,
            yaw: inp.yaw,
            roll: inp.roll,
            precision: inp.precision,
          }
        : {
            translateX: 0,
            translateY: 0,
            translateZ: 0,
            pitch: 0,
            yaw: 0,
            roll: 0,
            precision: false,
          };

      const replayTelemetry: TelemetryData = {
        range: sample.dst,
        axialDistance: sample.axial,
        lateralOffsetX: sample.lateralOffsetX,
        lateralOffsetY: sample.lateralOffsetY,
        closingRate: sample.cvel,
        lateralVelocityX: sample.lateralVelocityX,
        lateralVelocityY: sample.lateralVelocityY,
        pitchDeg: sample.pitchErrDeg,
        yawDeg: sample.yawErrDeg,
        rollDeg: sample.rollErrDeg,
        pitchRateDeg: 0,
        yawRateDeg: 0,
        rollRateDeg: 0,
        kursYawErrDeg: sample.yawErrDeg,
        kursPitchErrDeg: sample.pitchErrDeg,
        kursOffAxisDeg: sample.offAxisDeg,
        kursRollErrDeg: sample.rollErrDeg,
        isTranslating: sample.isTranslating,
        isRotating: sample.isRotating,
        precisionMode: Boolean(inp?.precision),
        isDocked: sample.isDocked,
        isCrashed: Boolean(sample.isCrashed),
        crashReason: null,
        status: sample.isCrashed ? 'CRASHED' : sample.isDocked ? 'DOCKED' : 'APPROACH',
      };
      hud.update(
        replayTelemetry,
        replayControls,
        propulsion.getState(),
        propulsion.getStatus()
      );

      recordOverlay.updateReplayTelemetry(sample, replayState.timeSec, duration);
      recordOverlay.setReplayState(
        true,
        replayState.playing,
        replayState.timeSec,
        duration,
        replayState.speed,
        replayState.cameraMode,
        replayState.showCones
      );
      return;
    }

    const rawControls = input.getInputs();
    const effectiveControls: ControlInputs = {
      translateX: activeSettings.invertTranslation ? invertAxis(rawControls.translateX) : rawControls.translateX,
      translateY: activeSettings.invertTranslation ? invertAxis(rawControls.translateY) : rawControls.translateY,
      translateZ: activeSettings.invertTranslation ? invertAxis(rawControls.translateZ) : rawControls.translateZ,
      pitch: activeSettings.invertRotation ? invertAxis(rawControls.pitch) : rawControls.pitch,
      yaw: activeSettings.invertRotation ? invertAxis(rawControls.yaw) : rawControls.yaw,
      roll: activeSettings.invertRotation ? invertAxis(rawControls.roll) : rawControls.roll,
      precision: rawControls.precision || latchedPrecision
    };

    const preflightStatus = propulsion.getStatus();
    const attitudeHoldActive = preflightStatus.canRotate || activeSettings.overrideChecklist;
    const gated = propulsion.filterControls(effectiveControls, activeSettings.overrideChecklist);
    const scaledDelta = deltaTime * activeSettings.timeWarp;
    spaceEnv.update(scaledDelta);
    const auxState = hud.getSoyuzAuxState();
    soyuzModel.setSolarWings(auxState.sepPortPct, auxState.sepStarboardPct);

    const substepCount = Math.ceil(scaledDelta / SIMULATION_CONFIG.maxDeltaTime);
    if (substepCount > 0) {
      const substepDelta = scaledDelta / substepCount;
      for (let i = 0; i < substepCount; i++) {
        if (issPitchRateRad !== 0) {
          issPitchAngleRad += issPitchRateRad * substepDelta;
          syncIssTransformAndTarget();
        }

        physics.step(gated.effective, substepDelta, attitudeHoldActive);
        propulsion.consumePropellant(
          gated.effective,
          substepDelta,
          activeSettings.overrideChecklist,
          activeSettings.translationThrust,
          activeSettings.rotationThrust
        );

        const stepTelem = physics.getTelemetry(false);
        if (stepTelem.isCrashed) {
          break;
        }
        if (stepTelem.isDocked) {
          continue;
        }

        if (issCollider) {
          const curState = physics.getState();
          scratchIssInvQuat.copy(iss.group.quaternion).invert();
          scratchLocalShipPos.copy(curState.position).applyQuaternion(scratchIssInvQuat);
          scratchLocalShipQuat
            .copy(scratchIssInvQuat)
            .multiply(curState.orientation)
            .normalize();
          const hit = issCollider.checkSoyuzCollision(
            scratchLocalShipPos,
            scratchLocalShipQuat,
            {
              portWingDeployed: auxState.sepPortPct > 10,
              starboardWingDeployed: auxState.sepStarboardPct > 10,
              allowSafeCollarContact: physics.isSafeDockingApproach(),
            }
          );
          if (hit) {
            scratchIssOmega.set(issPitchRateRad, 0, 0);
            scratchRelImpactVel
              .crossVectors(scratchIssOmega, curState.position)
              .negate()
              .add(curState.velocity);
            const impactSpeed = scratchRelImpactVel.length();
            const reason = hit.isDockingCollar
              ? `HARD DOCKING IMPACT ON ${hit.issPart.toUpperCase()} (${impactSpeed.toFixed(2)} m/s)`
              : `${hit.soyuzPart.toUpperCase()} HIT ${hit.issPart.toUpperCase()} (${impactSpeed.toFixed(2)} m/s)`;
            physics.triggerCrash(reason);
            break;
          }
        }
      }
    }

    const kdsStatus = propulsion.getStatus();
    const kdsState = propulsion.getState();
    const telemetry = physics.getTelemetry(effectiveControls.precision);
    soyuzModel.setDocked(telemetry.isDocked);
    viewportContainer.classList.toggle('is-crashed', telemetry.isCrashed);
    if (telemetry.isDocked) {
      vzor.setPropulsionNotice('DOCKED', 'ok');
    } else if (telemetry.isCrashed) {
      vzor.setPropulsionNotice(
        `CRASH — ${telemetry.crashReason ?? 'COLLISION WITH ISS'} (PRESS R TO RESET)`,
        'danger'
      );
    } else if (kdsStatus.skdWarning) {
      vzor.setPropulsionNotice('CAUTION: SKD ACTIVE — DISABLE FOR DOCKING', 'danger');
    } else if (gated.blockedInput) {
      const missing: string[] = [];
      if (!kdsStatus.preflightSteps.pgsReady) missing.push('PGS');
      if (!kdsStatus.preflightSteps.kduReady) missing.push('KDU');
      if (!kdsStatus.canTranslate) missing.push('DPO-B');
      else if (!kdsStatus.canRotate) missing.push('DPO');
      vzor.setPropulsionNotice(`PROP LOCKED — CHECK ${missing.join(' / ')} (see CHECKLIST)`, 'warn');
    } else if (missionNotice && now < missionNoticeUntilMs) {
      vzor.setPropulsionNotice(missionNotice, 'ok');
    } else {
      missionNotice = null;
      vzor.setPropulsionNotice(null);
    }

    if (flightRecorder.isRecording()) {
      const finished = flightRecorder.recordFrame(
        scaledDelta,
        physics.getState(),
        telemetry,
        kdsState,
        gated.effective,
        issPitchAngleRad
      );
      if (finished) {
        activeReplayRecording = finished;
        recordOverlay.setRecordingState(false, finished.evaluation.durationSec, finished.samples.length);
        recordOverlay.setCompletedRecording(finished);
        recordOverlay.setOpen(true);
        const ownerId = activeProfile.id;
        void profileStore.saveFlight(ownerId, finished).then(() => refreshProfileHistory());
      } else {
        const qtr = Math.floor(flightRecorder.getElapsedSec() * 4);
        if (qtr !== lastRecUiQuarter) {
          lastRecUiQuarter = qtr;
          recordOverlay.setRecordingState(
            true,
            flightRecorder.getElapsedSec(),
            flightRecorder.getSampleCount()
          );
        }
      }
    }

    iss.updateBlinkingPort(activeSettings.blinkingPort, now / 1000);
    sceneManager.syncCamera(physics.getState());
    sceneManager.render();

    vzor.updatePortLabels(sceneManager.camera, iss.ports, iss.group.quaternion);
    hud.update(telemetry, gated.effective, kdsState, kdsStatus);
    checklist.update(kdsState, kdsStatus, hud.getSoyuzAuxState(), activeSettings.overrideChecklist);
  };

  animationFrameId = window.requestAnimationFrame(frame);

  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(animationFrameId);
    profileOverlay.dispose();
    input.dispose();
    checklist.dispose();
    portsOverlay.dispose();
    recordOverlay.dispose();
    settings.dispose();
    spaceEnv.dispose();
    clearTrajectoryLine();
    clearAlignmentCones();
    viewportContainer.removeEventListener('pointerdown', handleViewportPointerDown);
    viewportContainer.removeEventListener('pointermove', handleViewportPointerMove);
    viewportContainer.removeEventListener('pointerup', handleViewportPointerUp);
    viewportContainer.removeEventListener('pointercancel', handleViewportPointerUp);
    viewportContainer.removeEventListener('wheel', handleViewportWheel);
    sceneManager.dispose();
  });
}

function buildRecordingFilename(rec: FlightRecording, ext: 'csv' | 'json'): string {
  const safeBlock = rec.meta.blockNr.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeCallsign = rec.meta.callsign.replace(/[^a-zA-Z0-9_-]+/g, '_');
  return `${safeBlock}_${safeCallsign}_flight.${ext}`;
}

function downloadRecordingFile(filename: string, contents: string, mimeType: string): void {
  const blob = new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function invertAxis(value: AxisInput): AxisInput {
  return value === 0 ? 0 : value === 1 ? -1 : 1;
}

bootstrap();
