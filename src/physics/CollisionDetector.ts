import * as THREE from 'three';
import {
  SOYUZ_BROAD_PHASE_CENTER,
  SOYUZ_BROAD_PHASE_RADIUS,
  SOYUZ_COLLIDER_SPHERES,
  type SoyuzColliderSphere
} from '../scene/SoyuzBuilder';

export interface CollisionHit {
  soyuzPart: string;
  issPart: string;
  isDockingCollar: boolean;
  worldPoint: THREE.Vector3;
}

export interface CollisionCheckOptions {
  portWingDeployed: boolean;
  starboardWingDeployed: boolean;
  allowSafeCollarContact: boolean;
}

interface Aabb6 {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

interface TriangleChunk {
  aabb: Aabb6;
  triStart: number; // index into mesh verts array (triStart * 9)
  triCount: number;
}

interface MeshColliderEntry {
  issPart: string;
  aabb: Aabb6;
  verts: Float32Array; // 9 floats per triangle: ax,ay,az, bx,by,bz, cx,cy,cz
  chunks: TriangleChunk[];
}

const CHUNK_TRIANGLES = 48;

function classifyIssPartName(path: string): string {
  if (/panel_/i.test(path) || /(?:S4|S6|P4|P6)_Truss_0[12]\b/i.test(path)) return 'ISS Solar Array';
  if (/(?:S1|P1)_Truss_02\b/i.test(path)) return 'ISS Radiator';
  if (/Zvezda/i.test(path)) return 'Zvezda';
  if (/Poisk/i.test(path)) return 'Poisk';
  if (/Pirs/i.test(path)) return 'Prichal / Pirs';
  if (/Rassvet/i.test(path)) return 'Rassvet';
  if (/Zarya/i.test(path)) return 'Zarya';
  if (/PMA_?1|Adapter_1/i.test(path)) return 'PMA-1';
  if (/PMA_?2|Adapter_2/i.test(path)) return 'PMA-2';
  if (/PMA_?3|Adapter_3/i.test(path)) return 'PMA-3';
  if (/Harmony|Node_?2/i.test(path)) return 'Harmony (Node 2)';
  if (/Destiny/i.test(path)) return 'Destiny';
  if (/Unity|Node_?1/i.test(path)) return 'Unity (Node 1)';
  if (/Tranquility|Node_?3/i.test(path)) return 'Tranquility';
  if (/Columbus/i.test(path)) return 'Columbus';
  if (/Kibo|JEM/i.test(path)) return 'Kibo';
  if (/Quest/i.test(path)) return 'Quest Airlock';
  if (/Cupola/i.test(path)) return 'Cupola';
  if (/Canadarm|DEXTRE|Robotic_Arm/i.test(path)) return 'Canadarm2';
  if (/Truss|MBS|ELC|ESP/i.test(path)) return 'ISS Truss';
  return 'ISS Hull';
}

function getVisibleAncestorPath(obj: THREE.Object3D, stopAt: THREE.Object3D): { visible: boolean; path: string } {
  const names: string[] = [];
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) {
      return { visible: false, path: '' };
    }
    if (cur.name) {
      names.push(cur.name);
    }
    if (cur === stopAt) {
      break;
    }
    cur = cur.parent;
  }
  return { visible: true, path: names.join(' ') };
}

function sphereIntersectsBox(
  cx: number,
  cy: number,
  cz: number,
  radiusSq: number,
  box: Aabb6
): boolean {
  const dx = cx < box.minX ? box.minX - cx : cx > box.maxX ? cx - box.maxX : 0;
  const dy = cy < box.minY ? box.minY - cy : cy > box.maxY ? cy - box.maxY : 0;
  const dz = cz < box.minZ ? box.minZ - cz : cz > box.maxZ ? cz - box.maxZ : 0;
  return dx * dx + dy * dy + dz * dz <= radiusSq;
}

/**
 * Exact squared distance from point P to triangle ABC (Ericson, Real-Time Collision Detection).
 */
export function pointToTriangleDistSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;

  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    return apx * apx + apy * apy + apz * apz;
  }

  const bpx = px - bx;
  const bpy = py - by;
  const bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    return bpx * bpx + bpy * bpy + bpz * bpz;
  }

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0 && d1 - d3 > 0) {
    const v = d1 / (d1 - d3);
    const rx = px - (ax + v * abx);
    const ry = py - (ay + v * aby);
    const rz = pz - (az + v * abz);
    return rx * rx + ry * ry + rz * rz;
  }

  const cpx = px - cx;
  const cpy = py - cy;
  const cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    return cpx * cpx + cpy * cpy + cpz * cpz;
  }

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0 && d2 - d6 > 0) {
    const w = d2 / (d2 - d6);
    const rx = px - (ax + w * acx);
    const ry = py - (ay + w * acy);
    const rz = pz - (az + w * acz);
    return rx * rx + ry * ry + rz * rz;
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0 && d4 - d3 + (d5 - d6) > 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const rx = px - (bx + w * (cx - bx));
    const ry = py - (by + w * (cy - by));
    const rz = pz - (bz + w * (cz - bz));
    return rx * rx + ry * ry + rz * rz;
  }

  const sum = va + vb + vc;
  if (sum <= 1e-12) {
    // Degenerate zero-area triangle: distance to vertex A
    return apx * apx + apy * apy + apz * apz;
  }
  const denom = 1 / sum;
  const v = vb * denom;
  const w = vc * denom;
  const rx = px - (ax + abx * v + acx * w);
  const ry = py - (ay + aby * v + acy * w);
  const rz = pz - (az + abz * v + acz * w);
  return rx * rx + ry * ry + rz * rz;
}

/**
 * Spatial-chunked real-mesh triangle collider built from an Object3D subtree (e.g. NASA_ISS_Model).
 */
export class ISSCollisionMesh {
  private readonly meshes: MeshColliderEntry[];
  private readonly globalAabb: Aabb6;

  // Reusable scratch arrays/vectors to avoid per-frame allocations in checkSoyuzCollision()
  private readonly scratchBroadCenter = new THREE.Vector3();
  private readonly scratchSpherePos = new THREE.Vector3();
  private readonly scratchX: Float32Array;
  private readonly scratchY: Float32Array;
  private readonly scratchZ: Float32Array;
  private readonly scratchRSq: Float32Array;
  private readonly scratchColliderRefs: Array<SoyuzColliderSphere | null>;

  private constructor(meshes: MeshColliderEntry[], globalAabb: Aabb6) {
    this.meshes = meshes;
    this.globalAabb = globalAabb;
    const n = SOYUZ_COLLIDER_SPHERES.length;
    this.scratchX = new Float32Array(n);
    this.scratchY = new Float32Array(n);
    this.scratchZ = new Float32Array(n);
    this.scratchRSq = new Float32Array(n);
    this.scratchColliderRefs = new Array(n).fill(null);
  }

  /**
   * Bakes all visible Mesh descendants of `root` into world-space spatial triangle chunks.
   */
  public static fromObject(root: THREE.Object3D): ISSCollisionMesh {
    root.updateMatrixWorld(true);

    const meshes: MeshColliderEntry[] = [];
    const globalAabb: Aabb6 = {
      minX: Infinity,
      minY: Infinity,
      minZ: Infinity,
      maxX: -Infinity,
      maxY: -Infinity,
      maxZ: -Infinity,
    };

    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const vc = new THREE.Vector3();

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const { visible, path } = getVisibleAncestorPath(obj, root);
      if (!visible) return;

      const geom = obj.geometry as THREE.BufferGeometry | undefined;
      if (!geom) return;
      const posAttr = geom.getAttribute('position');
      if (!posAttr) return;

      const indexAttr = geom.getIndex();
      const triCount = indexAttr
        ? Math.floor(indexAttr.count / 3)
        : Math.floor(posAttr.count / 3);
      if (triCount <= 0) return;

      const verts = new Float32Array(triCount * 9);
      const chunks: TriangleChunk[] = [];
      const meshAabb: Aabb6 = {
        minX: Infinity,
        minY: Infinity,
        minZ: Infinity,
        maxX: -Infinity,
        maxY: -Infinity,
        maxZ: -Infinity,
      };

      const m = obj.matrixWorld;
      let chunkAabb: Aabb6 = {
        minX: Infinity,
        minY: Infinity,
        minZ: Infinity,
        maxX: -Infinity,
        maxY: -Infinity,
        maxZ: -Infinity,
      };
      let chunkStart = 0;

      for (let t = 0; t < triCount; t++) {
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

        va.fromBufferAttribute(posAttr, i0).applyMatrix4(m);
        vb.fromBufferAttribute(posAttr, i1).applyMatrix4(m);
        vc.fromBufferAttribute(posAttr, i2).applyMatrix4(m);

        const base = t * 9;
        verts[base] = va.x;
        verts[base + 1] = va.y;
        verts[base + 2] = va.z;
        verts[base + 3] = vb.x;
        verts[base + 4] = vb.y;
        verts[base + 5] = vb.z;
        verts[base + 6] = vc.x;
        verts[base + 7] = vc.y;
        verts[base + 8] = vc.z;

        const tMinX = Math.min(va.x, vb.x, vc.x);
        const tMinY = Math.min(va.y, vb.y, vc.y);
        const tMinZ = Math.min(va.z, vb.z, vc.z);
        const tMaxX = Math.max(va.x, vb.x, vc.x);
        const tMaxY = Math.max(va.y, vb.y, vc.y);
        const tMaxZ = Math.max(va.z, vb.z, vc.z);

        chunkAabb.minX = Math.min(chunkAabb.minX, tMinX);
        chunkAabb.minY = Math.min(chunkAabb.minY, tMinY);
        chunkAabb.minZ = Math.min(chunkAabb.minZ, tMinZ);
        chunkAabb.maxX = Math.max(chunkAabb.maxX, tMaxX);
        chunkAabb.maxY = Math.max(chunkAabb.maxY, tMaxY);
        chunkAabb.maxZ = Math.max(chunkAabb.maxZ, tMaxZ);

        const inChunk = t - chunkStart + 1;
        if (inChunk === CHUNK_TRIANGLES || t === triCount - 1) {
          chunks.push({
            aabb: chunkAabb,
            triStart: chunkStart,
            triCount: inChunk,
          });
          meshAabb.minX = Math.min(meshAabb.minX, chunkAabb.minX);
          meshAabb.minY = Math.min(meshAabb.minY, chunkAabb.minY);
          meshAabb.minZ = Math.min(meshAabb.minZ, chunkAabb.minZ);
          meshAabb.maxX = Math.max(meshAabb.maxX, chunkAabb.maxX);
          meshAabb.maxY = Math.max(meshAabb.maxY, chunkAabb.maxY);
          meshAabb.maxZ = Math.max(meshAabb.maxZ, chunkAabb.maxZ);

          chunkStart = t + 1;
          chunkAabb = {
            minX: Infinity,
            minY: Infinity,
            minZ: Infinity,
            maxX: -Infinity,
            maxY: -Infinity,
            maxZ: -Infinity,
          };
        }
      }

      globalAabb.minX = Math.min(globalAabb.minX, meshAabb.minX);
      globalAabb.minY = Math.min(globalAabb.minY, meshAabb.minY);
      globalAabb.minZ = Math.min(globalAabb.minZ, meshAabb.minZ);
      globalAabb.maxX = Math.max(globalAabb.maxX, meshAabb.maxX);
      globalAabb.maxY = Math.max(globalAabb.maxY, meshAabb.maxY);
      globalAabb.maxZ = Math.max(globalAabb.maxZ, meshAabb.maxZ);

      meshes.push({
        issPart: classifyIssPartName(path),
        aabb: meshAabb,
        verts,
        chunks,
      });
    });

    return new ISSCollisionMesh(meshes, globalAabb);
  }

  /**
   * Tests whether the physical Soyuz hull or deployed solar arrays touch any ISS triangle.
   */
  public checkSoyuzCollision(
    position: THREE.Vector3,
    orientation: THREE.Quaternion,
    options: CollisionCheckOptions
  ): CollisionHit | null {
    if (this.meshes.length === 0) {
      return null;
    }

    this.scratchBroadCenter
      .copy(SOYUZ_BROAD_PHASE_CENTER)
      .applyQuaternion(orientation)
      .add(position);
    const broadRSq = SOYUZ_BROAD_PHASE_RADIUS * SOYUZ_BROAD_PHASE_RADIUS;

    if (
      !sphereIntersectsBox(
        this.scratchBroadCenter.x,
        this.scratchBroadCenter.y,
        this.scratchBroadCenter.z,
        broadRSq,
        this.globalAabb
      )
    ) {
      return null;
    }

    let activeCount = 0;
    for (let i = 0; i < SOYUZ_COLLIDER_SPHERES.length; i++) {
      const col = SOYUZ_COLLIDER_SPHERES[i];
      if (col.isDockingCollar && options.allowSafeCollarContact) continue;
      if (col.wing === 'port' && !options.portWingDeployed) continue;
      if (col.wing === 'starboard' && !options.starboardWingDeployed) continue;

      this.scratchSpherePos.copy(col.center).applyQuaternion(orientation).add(position);
      this.scratchX[activeCount] = this.scratchSpherePos.x;
      this.scratchY[activeCount] = this.scratchSpherePos.y;
      this.scratchZ[activeCount] = this.scratchSpherePos.z;
      this.scratchRSq[activeCount] = col.radius * col.radius;
      this.scratchColliderRefs[activeCount] = col;
      activeCount++;
    }

    if (activeCount === 0) {
      return null;
    }

    for (let mIdx = 0; mIdx < this.meshes.length; mIdx++) {
      const mesh = this.meshes[mIdx];
      if (
        !sphereIntersectsBox(
          this.scratchBroadCenter.x,
          this.scratchBroadCenter.y,
          this.scratchBroadCenter.z,
          broadRSq,
          mesh.aabb
        )
      ) {
        continue;
      }

      const verts = mesh.verts;
      const chunks = mesh.chunks;

      for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
        const chunk = chunks[cIdx];

        for (let sIdx = 0; sIdx < activeCount; sIdx++) {
          const sx = this.scratchX[sIdx];
          const sy = this.scratchY[sIdx];
          const sz = this.scratchZ[sIdx];
          const rSq = this.scratchRSq[sIdx];

          if (!sphereIntersectsBox(sx, sy, sz, rSq, chunk.aabb)) {
            continue;
          }

          const endTri = chunk.triStart + chunk.triCount;
          for (let t = chunk.triStart; t < endTri; t++) {
            const b = t * 9;
            const dSq = pointToTriangleDistSq(
              sx,
              sy,
              sz,
              verts[b],
              verts[b + 1],
              verts[b + 2],
              verts[b + 3],
              verts[b + 4],
              verts[b + 5],
              verts[b + 6],
              verts[b + 7],
              verts[b + 8]
            );
            if (dSq <= rSq) {
              const hitSphere = this.scratchColliderRefs[sIdx]!;
              return {
                soyuzPart: hitSphere.part,
                issPart: mesh.issPart,
                isDockingCollar: Boolean(hitSphere.isDockingCollar),
                worldPoint: new THREE.Vector3(sx, sy, sz),
              };
            }
          }
        }
      }
    }

    return null;
  }
}
