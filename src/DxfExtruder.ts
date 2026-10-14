import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface DxfVertex {
  x: number;
  y: number;
  z?: number;
}

export interface DxfEntity {
  type: string;
  layer: string;
  handle: string;
  start?: DxfVertex;
  end?: DxfVertex;
  vertices?: DxfVertex[];
  shape?: boolean;
}

export interface DxfData {
  entities: DxfEntity[];
}

export interface ExtruderOptions {
  wallHeight?: number;
  wallThickness?: number;
  targetLayers?: string[];
  defaultColor?: number;
}

export class DxfExtruder {
  public wallHeight: number;
  public wallThickness: number;
  public targetLayers: string[];
  public defaultColor: number;

  constructor(options: ExtruderOptions = {}) {
    this.wallHeight = options.wallHeight ?? 3.0; // Default height in meters
    this.wallThickness = options.wallThickness ?? 0.2; // Default thickness in meters
    this.targetLayers = options.targetLayers ?? ['WALLS', 'PARTITIONS', 'STRUCTURE'];
    this.defaultColor = options.defaultColor ?? 0x808080;
  }

  /**
   * Filters entities by target layers (case-insensitive)
   */
  public filterEntities(dxfData: DxfData): DxfEntity[] {
    if (!dxfData || !dxfData.entities) return [];
    return dxfData.entities.filter(entity => {
      if (!entity.layer) return false;
      const layerUpper = entity.layer.toUpperCase();
      return this.targetLayers.some(target => layerUpper.includes(target.toUpperCase()));
    });
  }

  /**
   * Main extrusion pipeline: parses extracted DXF entities and builds 3D meshes.
   * @param dxfData - The parsed DXF JSON object from dxf-parser.
   * @returns A Three.js Group containing the extruded 3D geometry.
   */
  public extrude(dxfData: DxfData): THREE.Group {
    const parentGroup = new THREE.Group();
    parentGroup.name = 'Extruded_DXF_Scene';

    const structuralEntities = this.filterEntities(dxfData);
    console.log(`Extruding ${structuralEntities.length} structural entities...`);

    const geometriesToMerge: THREE.BufferGeometry[] = [];

    // Loop through each structural entity and process geometry
    structuralEntities.forEach((entity, index) => {
      try {
        switch (entity.type) {
          case 'LINE': {
            const lineGeom = this.extrudeLineToBox(entity);
            if (lineGeom) {
              lineGeom.userData = { handle: entity.handle, layer: entity.layer, index };
              geometriesToMerge.push(lineGeom);
            }
            break;
          }

          case 'LWPOLYLINE':
          case 'POLYLINE': {
            if (entity.shape) {
              // Strategy B: Closed Boundary Extrusion
              const polyGeom = this.extrudeClosedPolyline(entity);
              if (polyGeom) {
                polyGeom.userData = { handle: entity.handle, layer: entity.layer, index };
                geometriesToMerge.push(polyGeom);
              }
            } else {
              // Fallback: If not closed, treat as connected line segments (Strategy A)
              const segmentGeoms = this.extrudeOpenPolyline(entity);
              segmentGeoms.forEach(g => {
                g.userData = { handle: entity.handle, layer: entity.layer, index };
              });
              geometriesToMerge.push(...segmentGeoms);
            }
            break;
          }

          default:
            break;
        }
      } catch (err) {
        console.error(`Error processing entity handle ${entity.handle}:`, err);
      }
    });

    // Optimize scene by merging all geometries into a single mesh
    if (geometriesToMerge.length > 0) {
      try {
        const mergedGeometry = mergeGeometries(geometriesToMerge, true);
        const material = new THREE.MeshStandardMaterial({
          color: this.defaultColor,
          roughness: 0.6,
          metalness: 0.1,
          side: THREE.DoubleSide
        });
        const mergedMesh = new THREE.Mesh(mergedGeometry, material);
        mergedMesh.castShadow = true;
        mergedMesh.receiveShadow = true;
        parentGroup.add(mergedMesh);
      } catch (mergeError) {
        console.error('Failed to merge geometries, fallback to individual meshes:', mergeError);
        // Fallback: Render individually if merging fails
        geometriesToMerge.forEach((geom, index) => {
          const mat = new THREE.MeshStandardMaterial({ color: this.defaultColor, side: THREE.DoubleSide });
          const mesh = new THREE.Mesh(geom, mat);
          mesh.name = `Wall_Mesh_${index}`;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          parentGroup.add(mesh);
        });
      }
    }

    return parentGroup;
  }

  /**
   * Strategy A: Line-to-Box Thickening
   * Converts a single 2D line into a 3D wall segment (box geometry).
   */
  public extrudeLineToBox(entity: DxfEntity): THREE.BufferGeometry | null {
    const p1 = entity.start ?? (entity.vertices ? entity.vertices[0] : null);
    const p2 = entity.end ?? (entity.vertices ? entity.vertices[1] : null);

    if (!p1 || !p2) return null;

    const x1 = p1.x;
    const y1 = p1.y;
    const x2 = p2.x;
    const y2 = p2.y;

    const length = Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(y2 - y1, 2));
    if (length < 0.001) return null;

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;

    const geometry = new THREE.BoxGeometry(length, this.wallHeight, this.wallThickness);

    // Rotate and Position the Box Geometry
    geometry.rotateY(-angle);
    geometry.translate(midX, this.wallHeight / 2, -midY);

    return geometry;
  }

  /**
   * Extrude Open Polyline segments as individual connected box-walls.
   */
  public extrudeOpenPolyline(entity: DxfEntity): THREE.BufferGeometry[] {
    const geometries: THREE.BufferGeometry[] = [];
    const vertices = entity.vertices;
    if (!vertices || vertices.length < 2) return geometries;

    for (let i = 0; i < vertices.length - 1; i++) {
      const p1 = vertices[i];
      const p2 = vertices[i + 1];
      const lineEntity: DxfEntity = {
        type: 'LINE',
        layer: entity.layer,
        handle: `${entity.handle}_seg_${i}`,
        start: p1,
        end: p2
      };
      const geom = this.extrudeLineToBox(lineEntity);
      if (geom) geometries.push(geom);
    }

    return geometries;
  }

  /**
   * Strategy B: Closed Boundary Extrusion (using THREE.ExtrudeGeometry)
   */
  public extrudeClosedPolyline(entity: DxfEntity): THREE.BufferGeometry | null {
    const vertices = entity.vertices;
    if (!vertices || vertices.length < 3) return null;

    const shape = new THREE.Shape();
    shape.moveTo(vertices[0].x, vertices[0].y);

    for (let i = 1; i < vertices.length; i++) {
      shape.lineTo(vertices[i].x, vertices[i].y);
    }
    shape.lineTo(vertices[0].x, vertices[0].y);

    const extrudeSettings: THREE.ExtrudeGeometryOptions = {
      depth: this.wallHeight,
      bevelEnabled: false,
      steps: 1
    };

    const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    geometry.rotateX(-Math.PI / 2);

    return geometry;
  }
}
