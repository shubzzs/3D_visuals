import * as THREE from 'three';
import { DxfData, DxfEntity, DxfVertex } from './DxfExtruder';

export interface LevelConfig {
  levelIndex: number;
  floorName: string;
  dxfData: DxfData;
  elevation: number;       // The bottom height of this level (e.g., 0.0m for Ground, 3.5m for 1st Floor)
  defaultWallHeight: number; // Height of this floor's walls
}

export interface WallSandwichOptions {
  baseHeight: number;       // Layer 1: Concrete base thickness (e.g., 1.0m)
  mepHeight: number;        // Layer 2: MEP zone thickness (e.g., 0.6m)
  topHeight: number;        // Layer 3: Concrete header thickness (e.g., 1.4m)
  wallThickness?: number;
  alignmentMode: 'ORIGIN' | 'CENTROID'; // ORIGIN = align by CAD (0,0); CENTROID = align by floor centers
}

export class DxfMultiLevelStacker {
  private targetLayers: string[];
  
  // Custom materials for the sandwich slices
  private concreteMaterial: THREE.MeshStandardMaterial;
  private mepMaterial: THREE.MeshStandardMaterial;

  constructor(targetLayers = ['WALLS', 'PARTITIONS', 'STRUCTURE']) {
    this.targetLayers = targetLayers;

    // Solid concrete texture placeholder
    this.concreteMaterial = new THREE.MeshStandardMaterial({
      color: 0x94a3b8, // Light concrete slate gray
      roughness: 0.7,
      metalness: 0.1,
      side: THREE.DoubleSide
    });

    // Highly visible translucent amber MEP service zone
    this.mepMaterial = new THREE.MeshStandardMaterial({
      color: 0xf59e0b, // Amber yellow
      roughness: 0.3,
      metalness: 0.5,
      transparent: true,
      opacity: 0.5, // See-through pipes/conduits visualization
      side: THREE.DoubleSide
    });
  }

  /**
   * Compiles multiple DXF levels into a single precisely stacked and aligned 3D Tower Group.
   * Also implements vertical Wall Sandwiches on any specified layers (e.g., "WALLS").
   */
  public buildStackedTower(
    levels: LevelConfig[],
    sandwichOpts: WallSandwichOptions
  ): THREE.Group {
    const towerGroup = new THREE.Group();
    towerGroup.name = 'BIM_MultiLevel_Tower';

    // Step 1: Calculate structural centroids for each level if aligning by center
    const centroids: Record<number, THREE.Vector2> = {};
    if (sandwichOpts.alignmentMode === 'CENTROID') {
      levels.forEach(level => {
        centroids[level.levelIndex] = this.calculateFloorCentroid(level.dxfData);
      });
    }

    // Step 2: Loop through each configured level and extrude
    levels.forEach(level => {
      const levelGroup = new THREE.Group();
      levelGroup.name = `Level_${level.levelIndex}_${level.floorName}`;

      const structuralEntities = level.dxfData.entities.filter(entity => {
        if (!entity.layer) return false;
        const up = entity.layer.toUpperCase();
        return this.targetLayers.some(target => up.includes(target.toUpperCase()));
      });

      structuralEntities.forEach((entity, index) => {
        try {
          if (entity.type === 'LINE') {
            const slices = this.extrudeSandwichLine(entity, level.defaultWallHeight, sandwichOpts);
            slices.forEach(mesh => levelGroup.add(mesh));
          } else if (entity.type === 'LWPOLYLINE' || entity.type === 'POLYLINE') {
            if (entity.shape) {
              // Columns / Closed perimeters are extruded as solid monolithic block geometries
              const colMesh = this.extrudeSolidColumn(entity, level.defaultWallHeight, sandwichOpts.wallThickness || 0.25);
              if (colMesh) levelGroup.add(colMesh);
            } else {
              // Open polylines are treated as connected segment lines
              const segments = this.extrudeOpenPolylineSandwich(entity, level.defaultWallHeight, sandwichOpts);
              segments.forEach(mesh => levelGroup.add(mesh));
            }
          }
        } catch (err) {
          console.error(`Error stacking entity on Level ${level.levelIndex}:`, err);
        }
      });

      // Step 3: Apply the vertical offset (Altitude Shift)
      levelGroup.position.y = level.elevation;

      // Step 4: Apply horizontal alignment adjustments
      if (sandwichOpts.alignmentMode === 'CENTROID') {
        const offset = centroids[level.levelIndex];
        // Shift local level coordinates so its centroid aligns perfectly at (0,0)
        levelGroup.position.x = -offset.x;
        levelGroup.position.z = offset.y; // Map CAD Y to Three.js Z depth
      }

      towerGroup.add(levelGroup);
    });

    // Step 5: If aligned by ORIGIN, shift the entire completed tower to center in WebGL Viewport
    if (sandwichOpts.alignmentMode === 'ORIGIN') {
      const totalBox = new THREE.Box3().setFromObject(towerGroup);
      const center = new THREE.Vector3();
      totalBox.getCenter(center);
      
      // Shift everything back to center (0, 0, 0) for smooth orbiting controls
      towerGroup.children.forEach(child => {
        child.position.x -= center.x;
        child.position.z -= center.z;
      });
    }

    return towerGroup;
  }

  /**
   * Strategy A Sandwich: Slices a single line segment vertically into 3 distinct layered 3D boxes.
   * Concrete Base (L1) -> MEP service zone (L2) -> Concrete Top (L3)
   */
  private extrudeSandwichLine(
    entity: DxfEntity,
    totalWallHeight: number,
    opts: WallSandwichOptions
  ): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    const p1 = entity.start ?? (entity.vertices ? entity.vertices[0] : null);
    const p2 = entity.end ?? (entity.vertices ? entity.vertices[1] : null);

    if (!p1 || !p2) return meshes;

    const x1 = p1.x;
    const y1 = p1.y;
    const x2 = p2.x;
    const y2 = p2.y;

    const length = Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(y2 - y1, 2));
    if (length < 0.001) return meshes;

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    const thickness = opts.wallThickness || 0.25;

    // Scale proportional heights if the custom config exceeds the requested total wall height
    const sumConfigHeights = opts.baseHeight + opts.mepHeight + opts.topHeight;
    const scaleFactor = totalWallHeight / sumConfigHeights;

    const hBase = opts.baseHeight * scaleFactor;
    const hMep = opts.mepHeight * scaleFactor;
    const hTop = opts.topHeight * scaleFactor;

    // --- SLICE 1: Concrete Bottom ---
    const geoBase = new THREE.BoxGeometry(length, hBase, thickness);
    const meshBase = new THREE.Mesh(geoBase, this.concreteMaterial);
    meshBase.castShadow = true;
    meshBase.receiveShadow = true;
    meshBase.rotateY(-angle);
    meshBase.position.set(midX, hBase / 2, -midY);
    meshBase.name = `base_concrete_${entity.handle}`;
    meshes.push(meshBase);

    // --- SLICE 2: MEP Utility Middle ---
    const geoMep = new THREE.BoxGeometry(length, hMep, thickness);
    const meshMep = new THREE.Mesh(geoMep, this.mepMaterial);
    meshMep.castShadow = false; // Translucent amber zone doesn't block rays
    meshMep.receiveShadow = true;
    meshMep.rotateY(-angle);
    // Shift vertically above the Concrete Base
    meshMep.position.set(midX, hBase + (hMep / 2), -midY);
    meshMep.name = `mep_service_${entity.handle}`;
    meshes.push(meshMep);

    // --- SLICE 3: Concrete Top ---
    const geoTop = new THREE.BoxGeometry(length, hTop, thickness);
    const meshTop = new THREE.Mesh(geoTop, this.concreteMaterial);
    meshTop.castShadow = true;
    meshTop.receiveShadow = true;
    meshTop.rotateY(-angle);
    // Shift vertically past Base + MEP layers
    meshTop.position.set(midX, hBase + hMep + (hTop / 2), -midY);
    meshTop.name = `top_concrete_${entity.handle}`;
    meshes.push(meshTop);

    // Embed joint metadata
    meshes.forEach(mesh => {
      mesh.userData = {
        layer: entity.layer,
        type: 'WALL_SANDWICH_SLICE',
        length: length,
        totalHeight: totalWallHeight
      };
    });

    return meshes;
  }

  /**
   * Process open polyline entities as connected sandwich line structures.
   */
  private extrudeOpenPolylineSandwich(
    entity: DxfEntity,
    totalWallHeight: number,
    opts: WallSandwichOptions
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
   * Solid column blocks (Strategy B) - Column structures are kept solid and monolithic.
   */
  private extrudeSolidColumn(
    entity: DxfEntity,
    height: number,
    thickness: number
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
      length: thickness,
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
