import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DxfExtruder } from './DxfExtruder';
import type { DiffResultEntity, DiffStatus } from './DxfDiffEngine-v2';

export class DxfDiffExtruder {
  private baseExtruder: DxfExtruder;

  // Visual highlights style palette
  private colorPalette: Record<DiffStatus, number> = {
    UNCHANGED: 0xe2e8f0, // Clean architectural light slate
    ADDED: 0x10b981,     // Emerald green
    REMOVED: 0xef4444,   // Crimson red
    MODIFIED: 0xf59e0b   // Amber orange
  };

  constructor(baseExtruder: DxfExtruder) {
    this.baseExtruder = baseExtruder;
  }

  /**
   * Extrudes the compared results into a color-coded 3D scene group.
   * Optimizes rendering using status-based geometry batching (exactly 4 draw calls total).
   */
  public extrudeDiff(diffEntities: DiffResultEntity[]): THREE.Group {
    const diffGroup = new THREE.Group();
    diffGroup.name = 'CAD_Diff_Overlay_Scene';

    // Buckets to collect geometries for batching/merging
    const geometryBuckets: Record<DiffStatus, THREE.BufferGeometry[]> = {
      UNCHANGED: [],
      ADDED: [],
      REMOVED: [],
      MODIFIED: []
    };

    // Iterate through compared entities and generate their 3D geometries
    diffEntities.forEach(item => {
      let geometry: THREE.BufferGeometry | null = null;
      const entity = item.entity;

      try {
        switch (entity.type) {
          case 'LINE':
            geometry = this.baseExtruder.extrudeLineToBox(entity);
            break;

          case 'LWPOLYLINE':
          case 'POLYLINE':
            if (entity.shape) {
              geometry = this.baseExtruder.extrudeClosedPolyline(entity);
            } else {
              const segs = this.baseExtruder.extrudeOpenPolyline(entity);
              geometryBuckets[item.status].push(...segs);
            }
            break;
        }

        if (geometry) {
          // Attach status to geometry userData for selection engines
          geometry.userData = { 
            status: item.status, 
            handle: entity.handle,
            layer: entity.layer 
          };
          geometryBuckets[item.status].push(geometry);
        }
      } catch (err) {
        console.error(`Error extruding diff item ${entity.handle}:`, err);
      }
    });

    // Step 2: Merge geometries per status to minimize WebGL draw calls
    (Object.keys(geometryBuckets) as DiffStatus[]).forEach(status => {
      const geometries = geometryBuckets[status];
      if (geometries.length === 0) return;

      try {
        const mergedGeom = mergeGeometries(geometries, true);
        
        // Define material parameters based on status
        const materialParams: THREE.MeshStandardMaterialParameters = {
          color: this.colorPalette[status],
          roughness: 0.5,
          metalness: 0.1,
          side: THREE.DoubleSide
        };

        // Make REMOVED items translucent for architectural clarity
        if (status === 'REMOVED') {
          materialParams.transparent = true;
          materialParams.opacity = 0.4;
          materialParams.wireframe = false;
        }

        const material = new THREE.MeshStandardMaterial(materialParams);
        const mesh = new THREE.Mesh(mergedGeom, material);
        
        mesh.castShadow = status !== 'REMOVED'; // Removed elements don't cast shadows
        mesh.receiveShadow = true;
        mesh.name = `diff_mesh_${status.toLowerCase()}`;

        diffGroup.add(mesh);
      } catch (mergeErr) {
        console.error(`Failed to merge geometries for status ${status}:`, mergeErr);
        
        // Fallback: Render individually if merging fails
        geometries.forEach(geom => {
          const mat = new THREE.MeshStandardMaterial({ 
            color: this.colorPalette[status],
            transparent: status === 'REMOVED',
            opacity: status === 'REMOVED' ? 0.4 : 1.0
          });
          const mesh = new THREE.Mesh(geom, mat);
          diffGroup.add(mesh);
        });
      }
    });

    return diffGroup;
  }
}
