import * as THREE from 'three';
import { Dxf3DScene } from './Dxf3DScene';

export interface SelectionData {
  name: string;
  id: string;
  layer: string;
  type: string;
  length: string;
  height: string;
  coordinates: THREE.Vector3;
  status?: string; // Optional diff status
}

export interface SelectionControllerOptions {
  hoverColor?: number;
  selectedColor?: number;
  onHover?: (data: SelectionData | null, event?: MouseEvent) => void;
  onSelect?: (data: SelectionData | null) => void;
}

export class DxfSelectionController {
  private viewport: Dxf3DScene;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private container: HTMLElement;

  private hoverColor: number;
  private selectedColor: number;

  private raycaster: THREE.Raycaster;
  private mouse: THREE.Vector2;

  private hoveredObject: THREE.Mesh | null = null;
  private selectedObject: THREE.Mesh | null = null;

  // Cache original materials using UUID to avoid duplication / memory leak
  private originalMaterials: Map<string, THREE.Material | THREE.Material[]> = new Map();

  private onHoverCallback: ((data: SelectionData | null, event?: MouseEvent) => void) | null;
  private onSelectCallback: ((data: SelectionData | null) => void) | null;

  constructor(dxfScene: Dxf3DScene, options: SelectionControllerOptions = {}) {
    this.viewport = dxfScene;
    this.scene = dxfScene.scene;
    this.camera = dxfScene.camera;
    this.renderer = dxfScene.renderer;
    this.container = dxfScene.container;

    this.hoverColor = options.hoverColor ?? 0xffea00;
    this.selectedColor = options.selectedColor ?? 0x00ff88;

    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();

    this.onHoverCallback = options.onHover ?? null;
    this.onSelectCallback = options.onSelect ?? null;

    this.initEvents();
  }

  private initEvents(): void {
    this.container.addEventListener('mousemove', this.onMouseMove.bind(this));
    this.container.addEventListener('click', this.onMouseClick.bind(this));
  }

  private updateMouseCoords(event: MouseEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private onMouseMove(event: MouseEvent): void {
    this.updateMouseCoords(event);
    if (!this.viewport.currentModel) return;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    const intersects = this.raycaster.intersectObjects(this.viewport.currentModel.children, true);

    if (intersects.length > 0) {
      const intersect = intersects[0];
      const object = intersect.object as THREE.Mesh;

      if (object.name === 'ground' || object instanceof THREE.GridHelper) return;

      if (this.hoveredObject !== object) {
        this.clearHover();

        if (object !== this.selectedObject) {
          this.hoveredObject = object;
          this.applyHighlight(this.hoveredObject, this.hoverColor);

          if (this.onHoverCallback) {
            const data = this.extractEntityData(this.hoveredObject, intersect);
            this.onHoverCallback(data, event);
          }
        }
      }
    } else {
      this.clearHover();
    }
  }

  private onMouseClick(event: MouseEvent): void {
    this.updateMouseCoords(event);
    if (!this.viewport.currentModel) return;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    const intersects = this.raycaster.intersectObjects(this.viewport.currentModel.children, true);

    if (intersects.length > 0) {
      const intersect = intersects[0];
      const object = intersect.object as THREE.Mesh;

      if (object.name === 'ground' || object instanceof THREE.GridHelper) return;

      if (this.selectedObject !== object) {
        this.clearSelection();

        this.selectedObject = object;
        if (this.hoveredObject === object) {
          this.hoveredObject = null;
        }

        this.applyHighlight(this.selectedObject, this.selectedColor);

        if (this.onSelectCallback) {
          const data = this.extractEntityData(this.selectedObject, intersect);
          this.onSelectCallback(data);
        }
      } else {
        this.clearSelection(); // Toggle selection off
      }
    } else {
      this.clearSelection(); // Clicked empty space
    }
  }

  private applyHighlight(object: THREE.Mesh, hexColor: number): void {
    if (!this.originalMaterials.has(object.uuid)) {
      this.originalMaterials.set(object.uuid, object.material);
    }

    // Clone the material and apply glowing parameters
    const originalMat = object.material;
    if (originalMat && !Array.isArray(originalMat)) {
      const highlightMat = (originalMat as THREE.MeshStandardMaterial).clone();
      highlightMat.emissive = new THREE.Color(hexColor);
      highlightMat.emissiveIntensity = 0.45;
      highlightMat.color.set(hexColor);
      object.material = highlightMat;
    }
  }

  private restoreOriginalMaterial(object: THREE.Mesh | null): void {
    if (!object) return;
    const originalMat = this.originalMaterials.get(object.uuid);
    if (originalMat) {
      if (object.material !== originalMat && !Array.isArray(object.material)) {
        object.material.dispose(); // Prevent CPU/GPU memory leak
      }
      object.material = originalMat as THREE.Material;
      this.originalMaterials.delete(object.uuid);
    }
  }

  public clearHover(): void {
    if (this.hoveredObject) {
      this.restoreOriginalMaterial(this.hoveredObject);
      this.hoveredObject = null;
      if (this.onHoverCallback) this.onHoverCallback(null);
    }
  }

  public clearSelection(): void {
    if (this.selectedObject) {
      this.restoreOriginalMaterial(this.selectedObject);
      this.selectedObject = null;
      if (this.onSelectCallback) this.onSelectCallback(null);
    }
  }

  private extractEntityData(object: THREE.Mesh, intersect: THREE.Intersection): SelectionData {
    let status: string | undefined = undefined;
    if (object.name && object.name.startsWith('diff_mesh_')) {
      status = object.name.replace('diff_mesh_', '').toUpperCase();
    } else if (object.userData?.status) {
      status = object.userData.status;
    }

    return {
      name: object.name || 'Extruded Wall Segment',
      id: object.uuid,
      layer: object.userData?.layer || (status ? `DIFF: ${status}` : 'WALLS'),
      type: object.userData?.type || 'LINE',
      length: object.userData?.length ? `${object.userData.length.toFixed(2)}m` : 'N/A',
      height: object.userData?.height ? `${object.userData.height.toFixed(2)}m` : 'N/A',
      coordinates: intersect.point,
      status: status
    };
  }

  public dispose(): void {
    this.container.removeEventListener('mousemove', this.onMouseMove.bind(this));
    this.container.removeEventListener('click', this.onMouseClick.bind(this));
    this.clearHover();
    this.clearSelection();
    this.originalMaterials.clear();
  }
}
