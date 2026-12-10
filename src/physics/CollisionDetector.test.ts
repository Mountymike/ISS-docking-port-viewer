import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ISSCollisionMesh, pointToTriangleDistSq } from './CollisionDetector';

function makeTestIssObstacle(): THREE.Group {
  const root = new THREE.Group();
  const zvezdaGroup = new THREE.Group();
  zvezdaGroup.name = '_5_Zvezda__SM__Service_Module';
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(2, 2, 2),
    new THREE.MeshBasicMaterial()
  );
  // Box sits from Z = -2 to Z = 0, centered at (0, 0, -1)
  box.position.set(0, 0, -1);
  zvezdaGroup.add(box);
  root.add(zvezdaGroup);

  // Invisible helper mesh (should be ignored completely)
  const hiddenMesh = new THREE.Mesh(
    new THREE.BoxGeometry(20, 20, 20),
    new THREE.MeshBasicMaterial()
  );
  hiddenMesh.visible = false;
  root.add(hiddenMesh);

  root.updateMatrixWorld(true);
  return root;
}

describe('CollisionDetector', () => {
  it('computes exact point-to-triangle distance squared', () => {
    // Triangle in XY plane at z=0: (0,0,0), (2,0,0), (0,2,0)
    expect(pointToTriangleDistSq(0.5, 0.5, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0)).toBeCloseTo(4, 6);
    expect(pointToTriangleDistSq(-1, 0, 0, 0, 0, 0, 2, 0, 0, 0, 2, 0)).toBeCloseTo(1, 6);
    expect(pointToTriangleDistSq(0.2, 0.2, 0, 0, 0, 0, 2, 0, 0, 0, 2, 0)).toBeCloseTo(0, 6);
  });

  it('returns null when Soyuz is clear in the approach corridor', () => {
    const collider = ISSCollisionMesh.fromObject(makeTestIssObstacle());
    const hit = collider.checkSoyuzCollision(
      new THREE.Vector3(0, 0, 0.5),
      new THREE.Quaternion(),
      {
        portWingDeployed: true,
        starboardWingDeployed: true,
        allowSafeCollarContact: false,
      }
    );
    expect(hit).toBeNull();
  });

  it('detects hull impact with ISS mesh and identifies parts', () => {
    const collider = ISSCollisionMesh.fromObject(makeTestIssObstacle());
    // Orbital Module is centered at z = +1.54, r = 1.08 -> touches z=0 when ship position.z <= -0.46
    const hit = collider.checkSoyuzCollision(
      new THREE.Vector3(0, 0, -0.6),
      new THREE.Quaternion(),
      {
        portWingDeployed: true,
        starboardWingDeployed: true,
        allowSafeCollarContact: true,
      }
    );
    expect(hit).not.toBeNull();
    expect(hit!.issPart).toBe('Zvezda');
    expect(hit!.soyuzPart).toBe('Orbital Module');
    expect(hit!.isDockingCollar).toBe(false);
  });

  it('respects retracted vs deployed solar wing collision state', () => {
    const trussGroup = new THREE.Group();
    const truss = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    truss.name = 'P4_Truss';
    // Obstacle placed at Port solar array wing (-3.7, 0, 5.58)
    truss.position.set(-3.7, 0, 5.58);
    trussGroup.add(truss);
    const collider = ISSCollisionMesh.fromObject(trussGroup);

    const hitDeployed = collider.checkSoyuzCollision(
      new THREE.Vector3(0, 0, 0),
      new THREE.Quaternion(),
      {
        portWingDeployed: true,
        starboardWingDeployed: false,
        allowSafeCollarContact: false,
      }
    );
    expect(hitDeployed).not.toBeNull();
    expect(hitDeployed!.soyuzPart).toBe('Port Solar Array');

    const hitRetracted = collider.checkSoyuzCollision(
      new THREE.Vector3(0, 0, 0),
      new THREE.Quaternion(),
      {
        portWingDeployed: false,
        starboardWingDeployed: false,
        allowSafeCollarContact: false,
      }
    );
    expect(hitRetracted).toBeNull();
  });

  it('distinguishes unsafe docking collar impact from allowed soft docking approach', () => {
    const collider = ISSCollisionMesh.fromObject(makeTestIssObstacle());
    // At z = 0.0 (collar flush with obstacle face at z = 0):
    const unsafeHit = collider.checkSoyuzCollision(
      new THREE.Vector3(0, 0, 0),
      new THREE.Quaternion(),
      {
        portWingDeployed: true,
        starboardWingDeployed: true,
        allowSafeCollarContact: false,
      }
    );
    expect(unsafeHit).not.toBeNull();
    expect(unsafeHit!.isDockingCollar).toBe(true);

    const safeApproachHit = collider.checkSoyuzCollision(
      new THREE.Vector3(0, 0, 0),
      new THREE.Quaternion(),
      {
        portWingDeployed: true,
        starboardWingDeployed: true,
        allowSafeCollarContact: true,
      }
    );
    expect(safeApproachHit).toBeNull();
  });
});
