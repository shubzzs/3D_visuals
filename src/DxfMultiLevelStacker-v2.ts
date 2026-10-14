import * as THREE from 'three';
import { DxfData, DxfEntity, DxfVertex } from './DxfExtruder';

export interface LevelConfig {
  levelIndex: number;
  floorName: string;
  dxfData: DxfData;
  elevation: number;       // The bottom height of this level (e.g., 0.0m for Ground, 3.5m for 1st Floor)
  defaultWallHeight: number; // Height of this floor's walls
}

export interface ParallelSandwichOptions {
  outerConcreteThickness: number; // Layer 1 (Outer Concrete Shell thickness)
  mepCoreThickness: number;       // Layer 2 (Middle MEP/Service cavity thickness)
  innerConcreteThickness: number; // Layer 3 (Inner Concrete Shell thickness)
  alignmentMode: 'ORIGIN' | 'CENTROID'; // Alignment method
}

export class DxfMultiLevelStacker {
  private targetLayers: string[];
  
  // Custom materials for the sandwich slices
  public concreteMaterial: THREE.MeshStandardMaterial;
  public mepMaterial: THREE.MeshStandardMaterial;

  constructor(targetLayers = ['WALLS', 'PARTITIONS', 'STRUCTURE']) {
    this.targetLayers = targetLayers;

    // Solid concrete material (slate gray)
    this.concreteMaterial = new THREE.MeshStandardMaterial({
      color: 0x94a3b8, // Light concrete slate gray
      roughness: 0.7,
      metalness: 0.15,
      side: THREE.DoubleSide
    });

    // Glowing translucent amber MEP service zone
    this.mepMaterial = new THREE.MeshStandardMaterial({
      color: 0xf59e0b, // Amber yellow
      emissive: 0x78350f, // Low amber glow
      roughness: 0.2,
      metalness: 0.5,
      transparent: true,
      opacity: 0.65, // Partially see-through core
      side: THREE.DoubleSide
    });
  }

  /**
   * Compiles multiple DXF levels into a single precisely stacked and aligned 3D Tower Group.
   * Procedurally slices continuous partitions into HORIZONTAL composite wall sandwiches (Concrete -> MEP -> Concrete).
   */
  public buildStackedTower(
    levels: LevelConfig[],
    sandwichOpts: ParallelSandwichOptions
  ): THREE.Group {
    console.log("[Stacker] Initiating stacked tower compilation with options:", sandwichOpts);
    const towerGroup = new THREE.Group();
    towerGroup.name = 'BIM_Composite_Tower';

    // Step 1: Calculate structural centroids for each level if aligning by center
    const centroids: Record<number, THREE.Vector2> = {};
    if (sandwichOpts.alignmentMode === 'CENTROID') {
      levels.forEach(level => {
        centroids[level.levelIndex] = this.calculateFloorCentroid(level.dxfData);
      });
      console.log("[Stacker] Calculated floor centroids for alignment:", centroids);
    }

    // Step 2: Loop through each configured level and extrude
    levels.forEach(level => {
      console.log(`[Stacker] Processing Level ${level.levelIndex}: ${level.floorName}`);
      const levelGroup = new THREE.Group();
      levelGroup.name = `Level_${level.levelIndex}_${level.floorName}`;

      const structuralEntities = level.dxfData.entities.filter(entity => {
        if (!entity.layer) return false;
        const up = entity.layer.toUpperCase();
        return this.targetLayers.some(target => up.includes(target.toUpperCase()));
      });

      console.log(`[Stacker] Level ${level.levelIndex} filtered ${structuralEntities.length} structural entities out of ${level.dxfData.entities.length}`);

      let lineCount = 0;
      let polylineCount = 0;

      structuralEntities.forEach((entity, _index) => {
        try {
          if (entity.type === 'LINE') {
            const slices = this.extrudeSandwichLine(entity, level.defaultWallHeight, sandwichOpts);
            if (slices.length > 0) {
              slices.forEach(mesh => levelGroup.add(mesh));
              lineCount++;
            }
          } else if (entity.type === 'LWPOLYLINE' || entity.type === 'POLYLINE') {
            if (entity.shape) {
              // Columns / Closed perimeters are extruded as solid monolithic block geometries
              const colMesh = this.extrudeSolidColumn(entity, level.defaultWallHeight);
              if (colMesh) {
                levelGroup.add(colMesh);
                polylineCount++;
              }
            } else {
              // Open polylines are treated as connected segment lines
              const segments = this.extrudeOpenPolylineSandwich(entity, level.defaultWallHeight, sandwichOpts);
              if (segments.length > 0) {
                segments.forEach(mesh => levelGroup.add(mesh));
                polylineCount++;
              }
            }
          }
        } catch (err) {
          console.error(`[Stacker] Error stacking entity ${entity.handle} on Level ${level.levelIndex}:`, err);
        }
      });

      console.log(`[Stacker] Level ${level.levelIndex} Extrusion complete. Added ${lineCount} composite walls, ${polylineCount} structures.`);

      // Step 3: Apply the vertical offset (Altitude Shift)
      levelGroup.position.y = level.elevation;

      // Step 4: Apply horizontal alignment adjustments
      if (sandwichOpts.alignmentMode === 'CENTROID') {
        const offset = centroids[level.levelIndex];
        if (offset && isFinite(offset.x) && isFinite(offset.y)) {
          // Shift local level coordinates so its centroid aligns perfectly at (0,0)
          levelGroup.position.x = -offset.x;
          levelGroup.position.z = offset.y; // Map CAD Y to Three.js Z depth
        }
      }

      towerGroup.add(levelGroup);
    });

    // Step 5: If aligned by ORIGIN, shift the entire completed tower to center in WebGL Viewport
    if (sandwichOpts.alignmentMode === 'ORIGIN') {
      const totalBox = new THREE.Box3().setFromObject(towerGroup);
      if (!totalBox.isEmpty()) {
        const center = new THREE.Vector3();
        totalBox.getCenter(center);
        
        console.log("[Stacker] Centering tower globally. Bounding box center:", center);
        // Shift everything back to center (0, 0, 0) for smooth orbiting controls
        towerGroup.children.forEach(child => {
          child.position.x -= center.x;
          child.position.z -= center.z;
        });
      }
    }

    return towerGroup;
  }

  /**
   * Slices a single line segment horizontally along its thickness into 3 distinct parallel vertical boxes.
   * Concrete Outer (L1) -> MEP Core (L2) -> Concrete Inner (L3)
   */
  private extrudeSandwichLine(
    entity: DxfEntity,
    totalWallHeight: number,
    opts: ParallelSandwichOptions
  ): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    const p1 = entity.start ?? (entity.vertices ? entity.vertices[0] : null);
    const p2 = entity.end ?? (entity.vertices ? entity.vertices[1] : null);

    if (!p1 || !p2) {
      console.warn(`[Stacker] Skipped wall entity ${entity.handle}: Missing start or end coordinates.`);
      return meshes;
    }

    const x1 = p1.x;
    const y1 = p1.y;
    const x2 = p2.x;
    const y2 = p2.y;

    const length = Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(y2 - y1, 2));
    if (length < 0.001) return meshes;

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;

    // Defensive fallsbacks to prevent NaN translations if parameters are missing
    const t1 = opts?.outerConcreteThickness ?? 0.08;
    const t2 = opts?.mepCoreThickness ?? 0.09;
    const t3 = opts?.innerConcreteThickness ?? 0.08;
    const T = t1 + t2 + t3; // Total wall thickness

    // --- SLICE 1: Concrete Outer Shell ---
    const geoOuter = new THREE.BoxGeometry(length, totalWallHeight, t1);
    // Shift along local Z axis so it sits on the outer boundary of the composite wall thickness
    geoOuter.translate(0, 0, -T / 2 + t1 / 2);
    // Rotate to align with CAD drawing direction
    geoOuter.rotateY(-angle);
    // Place on structural coordinates
    geoOuter.translate(midX, totalWallHeight / 2, -midY);

    const meshOuter = new THREE.Mesh(geoOuter, this.concreteMaterial);
    meshOuter.castShadow = true;
    meshOuter.receiveShadow = true;
    meshOuter.name = `outer_concrete_${entity.handle}`;
    meshOuter.userData = {
      layer: entity.layer,
      type: 'CONCRETE_SHELL_OUTER',
      length: length,
      thickness: t1,
      height: totalWallHeight
    };
    meshes.push(meshOuter);

    // --- SLICE 2: MEP Core cavity ---
    const geoMep = new THREE.BoxGeometry(length, totalWallHeight, t2);
    // Shift so it sits centered in the wall composite core
    geoMep.translate(0, 0, -T / 2 + t1 + t2 / 2);
    geoMep.rotateY(-angle);
    geoMep.translate(midX, totalWallHeight / 2, -midY);

    const meshMep = new THREE.Mesh(geoMep, this.mepMaterial);
    meshMep.castShadow = false; // Translucent zones let light pass
    meshMep.receiveShadow = true;
    meshMep.name = `mep_core_${entity.handle}`;
    meshMep.userData = {
      layer: entity.layer,
      type: 'MEP_CORE_SPACE',
      length: length,
      thickness: t2,
      height: totalWallHeight
    };
    meshes.push(meshMep);

    // --- SLICE 3: Concrete Inner Shell ---
    const geoInner = new THREE.BoxGeometry(length, totalWallHeight, t3);
    // Shift to align on the inner boundary of the wall thickness
    geoInner.translate(0, 0, T / 2 - t3 / 2);
    geoInner.rotateY(-angle);
    geoInner.translate(midX, totalWallHeight / 2, -midY);

    const meshInner = new THREE.Mesh(geoInner, this.concreteMaterial);
    meshInner.castShadow = true;
    meshInner.receiveShadow = true;
    meshInner.name = `inner_concrete_${entity.handle}`;
    meshInner.userData = {
      layer: entity.layer,
      type: 'CONCRETE_SHELL_INNER',
      length: length,
      thickness: t3,
      height: totalWallHeight
    };
    meshes.push(meshInner);

    return meshes;
  }

  /**
   * Process open polyline entities as connected sandwich line structures.
   */
  private extrudeOpenPolylineSandwich(
    entity: DxfEntity,
    totalWallHeight: number,
    opts: ParallelSandwichOptions
  ): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    const vertices = entity.vertices;
    if (!vertices || vertices.length < 2) return meshes;

    for (let i = 0; i < vertices.length - 1; i++) {
      const p1 = vertices[i];
      const p2 = vertices[i + 1];
      const segmentEntity: DxfEntity = {
        type: 'LINE',
        layer: entity.layer,
        handle: `${entity.handle}_seg_${i}`,
        start: p1,
        end: p2
      };
      meshes.push(...this.extrudeSandwichLine(segmentEntity, totalWallHeight, opts));
    }

    return meshes;
  }

  /**
   * Columns remain solid monolithic structural concrete.
   */
  private extrudeSolidColumn(
    entity: DxfEntity,
    height: number
  ): THREE.Mesh | null {
    const vertices = entity.vertices;
    if (!vertices || vertices.length < 3) return null;

    const shape = new THREE.Shape();
    shape.moveTo(vertices[0].x, vertices[0].y);
    for (let i = 1; i < vertices.length; i++) {
      shape.lineTo(vertices[i].x, vertices[i].y);
    }
    shape.lineTo(vertices[0].x, vertices[0].y);

    const extrudeSettings: THREE.ExtrudeGeometryOptions = {
      depth: height,
      bevelEnabled: false,
      steps: 1
    };

    const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    geometry.rotateX(-Math.PI / 2); // Flip flat on grid plane

    const mesh = new THREE.Mesh(geometry, this.concreteMaterial);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `solid_structure_${entity.handle}`;
    mesh.userData = {
      layer: entity.layer,
      type: 'COLUMN_EXTRUSION',
      length: 0.8,
      totalHeight: height
    };

    return mesh;
  }

  /**
   * Calculates the centroid coordinate of the entire drawing to execute CENTROID alignment.
   */
  private calculateFloorCentroid(dxfData: DxfData): THREE.Vector2 {
    let sumX = 0, sumY = 0, count = 0;

    dxfData.entities.forEach(entity => {
      const p1 = entity.start ?? (entity.vertices ? entity.vertices[0] : null);
      if (p1) {
        sumX += p1.x;
        sumY += p1.y;
        count++;
      }
    });

    if (count === 0) return new THREE.Vector2(0, 0);
    return new THREE.Vector2(sumX / count, sumY / count);
  }
}
