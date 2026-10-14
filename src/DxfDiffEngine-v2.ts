import * as THREE from 'three';
import type { DxfEntity, DxfVertex } from './DxfExtruder';

export type DiffStatus = 'UNCHANGED' | 'ADDED' | 'REMOVED' | 'MODIFIED';

export interface DiffResultEntity {
  status: DiffStatus;
  entity: DxfEntity;
  originalEntity?: DxfEntity; // Linked v1 entity if status is MODIFIED or UNCHANGED
}

export interface DiffSummary {
  unchangedCount: number;
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
}

export class DxfDiffEngine {
  private tolerance: number;
  private modifiedProximity: number;

  /**
   * Initializes the Diff Engine with custom spatial tolerance.
   * @param tolerance Strict spatial matching limit (default: 0.05 meters / 5cm)
   * @param modifiedProximity Range to classify shifted/resized walls instead of added/removed (default: 1.5 meters)
   */
  constructor(tolerance: number = 0.05, modifiedProximity: number = 1.5) {
    this.tolerance = tolerance;
    this.modifiedProximity = modifiedProximity;
  }

  /**
   * Compares two sets of extracted DXF entities and categorizes them by structural diff status.
   * @param v1Entities Extracted structural entities from the baseline floor drawing (v1)
   * @param v2Entities Extracted structural entities from the updated floor drawing (v2)
   */
  public compare(v1Entities: DxfEntity[], v2Entities: DxfEntity[]): {
    diffs: DiffResultEntity[];
    summary: DiffSummary;
  } {
    const diffs: DiffResultEntity[] = [];
    const matchedV1Handles = new Set<string>();
    const matchedV2Indices = new Set<number>();

    // Step 1: Look for UNCHANGED and MODIFIED elements by matching V2 elements against V1
    v2Entities.forEach((v2Entity, v2Idx) => {
      let bestMatch: DxfEntity | null = null;
      let matchStatus: 'UNCHANGED' | 'MODIFIED' | null = null;
      let minDistance = Infinity;

      v1Entities.forEach((v1Entity) => {
        if (v1Entity.type !== v2Entity.type) return; // Must be same entity type (LINE, LWPOLYLINE, etc.)
        if (matchedV1Handles.has(v1Entity.handle)) return;

        if (v2Entity.type === 'LINE') {
          // Robustly extract start and end points using fallbacks (start/end or vertices array)
          const v1Start = v1Entity.start ?? (v1Entity.vertices ? v1Entity.vertices[0] : null);
          const v1End = v1Entity.end ?? (v1Entity.vertices ? v1Entity.vertices[1] : null);
          const v2Start = v2Entity.start ?? (v2Entity.vertices ? v2Entity.vertices[0] : null);
          const v2End = v2Entity.end ?? (v2Entity.vertices ? v2Entity.vertices[1] : null);

          // If any coordinates are missing, we cannot compare them spatially
          if (!v1Start || !v1End || !v2Start || !v2End) return;

          // Calculate direct and flipped endpoint distances
          const distDirect = this.getLineDistance(v1Start, v1End, v2Start, v2End, false);
          const distFlipped = this.getLineDistance(v1Start, v1End, v2Start, v2End, true);
          const currentDistance = Math.min(distDirect, distFlipped);

          if (currentDistance < minDistance) {
            minDistance = currentDistance;
            bestMatch = v1Entity;

            if (currentDistance <= this.tolerance) {
              matchStatus = 'UNCHANGED';
            } else if (currentDistance <= this.modifiedProximity) {
              matchStatus = 'MODIFIED';
            }
          }
        } else if (v2Entity.type === 'LWPOLYLINE' || v2Entity.type === 'POLYLINE') {
          // Compare centroids/bounding boxes for closed shapes
          const v1Center = this.getPolylineCentroid(v1Entity.vertices || []);
          const v2Center = this.getPolylineCentroid(v2Entity.vertices || []);
          const currentDistance = this.getVertexDistance(v1Center, v2Center);

          if (currentDistance < minDistance) {
            minDistance = currentDistance;
            bestMatch = v1Entity;

            if (currentDistance <= this.tolerance && this.arePolylinesIdentical(v1Entity.vertices || [], v2Entity.vertices || [])) {
              matchStatus = 'UNCHANGED';
            } else if (currentDistance <= this.modifiedProximity) {
              matchStatus = 'MODIFIED';
            }
          }
        }
      });

      if (bestMatch && matchStatus) {
        matchedV1Handles.add((bestMatch as DxfEntity).handle);
        matchedV2Indices.add(v2Idx);
        diffs.push({
          status: matchStatus,
          entity: v2Entity,
          originalEntity: bestMatch
        });
      }
    });

    // Step 2: Unmatched elements in V2 are marked as ADDED
    v2Entities.forEach((v2Entity, v2Idx) => {
      if (!matchedV2Indices.has(v2Idx)) {
        diffs.push({
          status: 'ADDED',
          entity: v2Entity
        });
      }
    });

    // Step 3: Unmatched elements in V1 are marked as REMOVED
    v1Entities.forEach((v1Entity) => {
      if (!matchedV1Handles.has(v1Entity.handle)) {
        diffs.push({
          status: 'REMOVED',
          entity: v1Entity
        });
      }
    });

    // Calculate Summary Counts
    const summary: DiffSummary = {
      unchangedCount: diffs.filter(d => d.status === 'UNCHANGED').length,
      addedCount: diffs.filter(d => d.status === 'ADDED').length,
      removedCount: diffs.filter(d => d.status === 'REMOVED').length,
      modifiedCount: diffs.filter(d => d.status === 'MODIFIED').length
    };

    return { diffs, summary };
  }

  /**
   * Helper to calculate cumulative endpoint spatial offset distance.
   */
  private getLineDistance(v1S: DxfVertex, v1E: DxfVertex, v2S: DxfVertex, v2E: DxfVertex, flipped: boolean): number {
    const s1 = v1S;
    const e1 = v1E;
    const s2 = flipped ? v2E : v2S;
    const e2 = flipped ? v2S : v2E;

    if (!s1 || !e1 || !s2 || !e2) return Infinity;

    const dStart = Math.sqrt(Math.pow(s2.x - s1.x, 2) + Math.pow(s2.y - s1.y, 2));
    const dEnd = Math.sqrt(Math.pow(e2.x - e1.x, 2) + Math.pow(e2.y - e1.y, 2));
    
    // Average displacement of the endpoints
    return (dStart + dEnd) / 2;
  }

  private getVertexDistance(v1: DxfVertex, v2: DxfVertex): number {
    if (!v1 || !v2) return Infinity;
    return Math.sqrt(Math.pow(v2.x - v1.x, 2) + Math.pow(v2.y - v1.y, 2));
  }

  private getPolylineCentroid(vertices: DxfVertex[]): DxfVertex {
    if (!vertices || vertices.length === 0) return { x: 0, y: 0 };
    let sumX = 0, sumY = 0;
    let validCount = 0;
    vertices.forEach(v => {
      if (v) {
        sumX += v.x;
        sumY += v.y;
        validCount++;
      }
    });
    if (validCount === 0) return { x: 0, y: 0 };
    return { x: sumX / validCount, y: sumY / validCount };
  }

  private arePolylinesIdentical(v1List: DxfVertex[], v2List: DxfVertex[]): boolean {
    if (v1List.length !== v2List.length) return false;
    for (let i = 0; i < v1List.length; i++) {
      const p1 = v1List[i];
      const p2 = v2List[i];
      if (!p1 || !p2) return false;
      const dist = this.getVertexDistance(p1, p2);
      if (dist > this.tolerance) return false;
    }
    return true;
  }
}
