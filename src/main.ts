import { DxfParser } from 'dxf-parser';
import { Dxf3DScene } from './Dxf3DScene';
import { DxfExtruder, DxfData } from './DxfExtruder';
import { DxfSelectionController, SelectionData } from './DxfSelectionController';
import { DxfDiffEngine } from './DxfDiffEngine-v2';
import { DxfDiffExtruder } from './DxfDiffExtruder-v2';
import { DxfMultiLevelStacker, LevelConfig } from './DxfMultiLevelStacker-v2';
import { DxfLayoutController } from './DxfLayoutController';

type AppMode = 'STANDARD' | 'DIFF' | 'STACKER';

class AppController {
  private layout: DxfLayoutController;
  private scene3D!: Dxf3DScene;
  private extruder!: DxfExtruder;
  private selector!: DxfSelectionController;
  private diffEngine!: DxfDiffEngine;
  private diffExtruder!: DxfDiffExtruder;
  private stacker!: DxfMultiLevelStacker;

  // App UI State
  private activeMode: AppMode = 'STANDARD';
  private wallHeight: number = 3.0;
  private wallThickness: number = 0.25;
  private targetLayers: string[] = ['WALLS', 'PARTITIONS', 'STRUCTURE'];

  // Stacker Parallel Sandwich Thicknesses
  private outerConcreteThickness: number = 0.08;
  private mepCoreThickness: number = 0.09;
  private innerConcreteThickness: number = 0.08;
  private alignmentMode: 'ORIGIN' | 'CENTROID' = 'ORIGIN';
  private shellOpacity: number = 1.0;

  // Drawing cache buffers
  private standardDxfData: DxfData | null = null;
  private diffV1Data: DxfData | null = null;
  private diffV2Data: DxfData | null = null;
  private stackLevel0Data: DxfData | null = null;
  private stackLevel1Data: DxfData | null = null;

  constructor() {
    this.layout = new DxfLayoutController();
    this.initThreeComponents();
    this.bindEvents();
  }

  private initThreeComponents(): void {
    // 1. Initialize 3D Viewport canvas
    this.scene3D = new Dxf3DScene('canvas-container');

    // 2. Initialize Selection Interaction Raycaster
    this.selector = new DxfSelectionController(this.scene3D, {
      hoverColor: 0xfacc15,    // Yellow hover glow
      selectedColor: 0x3b82f6, // Blue selection glow
      onHover: (data, event) => this.handleHover(data, event),
      onSelect: (data) => this.handleSelect(data)
    });

    // 3. Initialize comparative algorithms
    this.diffEngine = new DxfDiffEngine(0.05, 1.5);
    this.diffExtruder = new DxfDiffExtruder(new DxfExtruder());
    this.stacker = new DxfMultiLevelStacker(this.targetLayers);

    this.updateExtruderSettings();
  }

  private updateExtruderSettings(): void {
    this.extruder = new DxfExtruder({
      wallHeight: this.wallHeight,
      wallThickness: this.wallThickness,
      targetLayers: this.targetLayers,
      defaultColor: 0xa1a1aa
    });
    this.diffExtruder = new DxfDiffExtruder(this.extruder);
  }

  private bindEvents(): void {
    // Tab switching
    this.layout.btnStandard.addEventListener('click', () => {
      this.activeMode = 'STANDARD';
      this.layout.updateUIMode('STANDARD');
      this.reExtrude();
    });

    this.layout.btnDiff.addEventListener('click', () => {
      this.activeMode = 'DIFF';
      this.layout.updateUIMode('DIFF');
      this.reExtrude();
    });

    this.layout.btnStacker.addEventListener('click', () => {
      this.activeMode = 'STACKER';
      this.layout.updateUIMode('STACKER');
      this.reExtrude();
    });

    // Option modifications trigger real-time re-extrusion
    this.layout.inputHeight.addEventListener('input', () => {
      this.wallHeight = parseFloat(this.layout.inputHeight.value) || 3.0;
      this.reExtrude();
    });

    this.layout.inputThickness.addEventListener('input', () => {
      this.wallThickness = parseFloat(this.layout.inputThickness.value) || 0.25;
      this.reExtrude();
    });

    this.layout.inputLayers.addEventListener('change', () => {
      this.targetLayers = this.layout.inputLayers.value
        .split(',')
        .map(layer => layer.trim())
        .filter(Boolean);
      this.stacker = new DxfMultiLevelStacker(this.targetLayers);
      this.reExtrude();
    });

    // Stacker composite parameters
    const onSandwichChange = () => {
      this.outerConcreteThickness = parseFloat(this.layout.inputOuter.value) || 0.08;
      this.mepCoreThickness = parseFloat(this.layout.inputMep.value) || 0.09;
      this.innerConcreteThickness = parseFloat(this.layout.inputInner.value) || 0.08;
      this.alignmentMode = this.layout.selectAlign.value as 'ORIGIN' | 'CENTROID';
      this.reExtrude();
    };

    this.layout.inputOuter.addEventListener('input', onSandwichChange);
    this.layout.inputMep.addEventListener('input', onSandwichChange);
    this.layout.inputInner.addEventListener('input', onSandwichChange);
    this.layout.selectAlign.addEventListener('change', onSandwichChange);

    this.layout.inputOpacity.addEventListener('input', () => {
      this.shellOpacity = parseFloat(this.layout.inputOpacity.value) / 100;
      if (this.layout.labelOpacity) {
        this.layout.labelOpacity.textContent = `${this.layout.inputOpacity.value}%`;
      }

      if (this.stacker) {
        this.stacker.concreteMaterial.transparent = this.shellOpacity < 1.0;
        this.stacker.concreteMaterial.opacity = this.shellOpacity;
        this.scene3D.controls.update(); // Trigger redraw
      }
    });

    // Ingest drag-and-drop bindings
    this.setupDropZone(this.layout.dropZoneStandard, this.layout.fileInputStandard, (dxf) => {
      this.standardDxfData = dxf;
      this.reExtrude();
    });

    this.setupDropZone(this.layout.dropZoneDiffV1, this.layout.fileInputDiffV1, (dxf, name) => {
      this.diffV1Data = dxf;
      const label = document.getElementById('label-diff-v1');
      if (label) {
        label.textContent = name;
        label.style.color = '#10b981';
        label.style.fontWeight = 'bold';
      }
      this.reExtrude();
    });

    this.setupDropZone(this.layout.dropZoneDiffV2, this.layout.fileInputDiffV2, (dxf, name) => {
      this.diffV2Data = dxf;
      const label = document.getElementById('label-diff-v2');
      if (label) {
        label.textContent = name;
        label.style.color = '#ef4444';
        label.style.fontWeight = 'bold';
      }
      this.reExtrude();
    });

    this.setupDropZone(this.layout.dropZoneStackV0, this.layout.fileInputStackV0, (dxf, name) => {
      this.stackLevel0Data = dxf;
      const label = document.getElementById('label-stack-v0');
      if (label) {
        label.textContent = name;
        label.style.color = '#6366f1';
        label.style.fontWeight = 'bold';
      }
      this.reExtrude();
    });

    this.setupDropZone(this.layout.dropZoneStackV1, this.layout.fileInputStackV1, (dxf, name) => {
      this.stackLevel1Data = dxf;
      const label = document.getElementById('label-stack-v1');
      if (label) {
        label.textContent = name;
        label.style.color = '#4f46e5';
        label.style.fontWeight = 'bold';
      }
      this.reExtrude();
    });
  }

  private setupDropZone(
    zone: HTMLDivElement,
    input: HTMLInputElement,
    onSuccess: (dxf: DxfData, name: string) => void
  ): void {
    if (!zone || !input) return;

    zone.addEventListener('click', () => input.click());

    zone.addEventListener('dragover', (e: DragEvent) => {
      e.preventDefault();
      zone.style.borderColor = '#7c3aed';
      zone.style.background = '#f3e8ff';
    });

    zone.addEventListener('dragleave', () => {
      zone.style.borderColor = '#cbd5e1';
      zone.style.background = '#f8fafc';
    });

    zone.addEventListener('drop', (e: DragEvent) => {
      e.preventDefault();
      zone.style.borderColor = '#cbd5e1';
      zone.style.background = '#f8fafc';

      const file = e.dataTransfer?.files?.[0];
      if (file) this.processFile(file, onSuccess);
    });

    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) this.processFile(file, onSuccess);
    });
  }

  private processFile(file: File, onSuccess: (dxf: DxfData, name: string) => void): void {
    const reader = new FileReader();

    reader.onload = (e) => {
      const rawText = e.target?.result as string;
      if (!rawText) return;

      const headerSnippet = rawText.substring(0, 100).toLowerCase();
      console.log(`[DXF Ingest] File: ${file.name} | Size: ${file.size} bytes`);

      if (headerSnippet.includes('autocad binary dxf') || rawText.charCodeAt(0) === 0x0) {
        alert(`Failed to load "${file.name}":\n\nThis drawing is saved in binary DXF format. Standard browser parsers require ASCII formatted DXF files. Please click "Save As" in your CAD software and select "ASCII DXF" style.`);
        return;
      }

      try {
        const parser = new DxfParser();
        const dxf = parser.parseSync(rawText) as unknown as DxfData;

        if (dxf && dxf.entities) {
          onSuccess(dxf, file.name);
        } else {
          throw new Error('Drawing parsed successfully but contains zero entity entries.');
        }
      } catch (err: any) {
        console.error('DXF Ingest Error Stack:', err);
        alert(`Failed to parse DXF drawing "${file.name}":\n\n${err?.message || 'Check for corrupted entities.'}`);
      }
    };

    reader.readAsText(file);
  }

  private reExtrude(): void {
    this.selector.clearHover();
    this.selector.clearSelection();
    this.updateExtruderSettings();

    if (this.activeMode === 'STANDARD') {
      if (!this.standardDxfData) {
        this.layout.renderEmptyNotice('Standard View empty. Drag and drop any DXF drawing to project walls.');
        return;
      }
      const standardGroup = this.extruder.extrude(this.standardDxfData);
      this.scene3D.setModel(standardGroup);
      this.layout.resetInspectorUI();
    } else if (this.activeMode === 'DIFF') {
      if (!this.diffV1Data || !this.diffV2Data) {
        this.layout.renderEmptyNotice('Diff Workspace empty. Upload BOTH Baseline (V1) and Revised (V2) drawings.');
        return;
      }

      const v1Entities = this.diffV1Data.entities.filter(ent => {
        if (!ent.layer) return false;
        const up = ent.layer.toUpperCase();
        return this.targetLayers.some(target => up.includes(target.toUpperCase()));
      });

      const v2Entities = this.diffV2Data.entities.filter(ent => {
        if (!ent.layer) return false;
        const up = ent.layer.toUpperCase();
        return this.targetLayers.some(target => up.includes(target.toUpperCase()));
      });

      const { diffs, summary } = this.diffEngine.compare(v1Entities, v2Entities);
      const diffGroup = this.diffExtruder.extrudeDiff(diffs);
      this.scene3D.setModel(diffGroup);
      this.layout.renderDiffDashboard(summary);
    } else if (this.activeMode === 'STACKER') {
      if (!this.stackLevel0Data || !this.stackLevel1Data) {
        this.layout.renderEmptyNotice('BIM Stacker empty. Upload BOTH Level 0 (Ground) and Level 1 (First Floor) drawings.');
        return;
      }

      const levels: LevelConfig[] = [
        {
          levelIndex: 0,
          floorName: 'Ground Floor',
          dxfData: this.stackLevel0Data,
          elevation: 0.0,
          defaultWallHeight: this.wallHeight
        },
        {
          levelIndex: 1,
          floorName: 'First Floor',
          dxfData: this.stackLevel1Data,
          elevation: this.wallHeight,
          defaultWallHeight: this.wallHeight
        }
      ];

      const stackedTowerGroup = this.stacker.buildStackedTower(levels, {
        outerConcreteThickness: this.outerConcreteThickness,
        mepCoreThickness: this.mepCoreThickness,
        innerConcreteThickness: this.innerConcreteThickness,
        alignmentMode: this.alignmentMode
      });

      this.scene3D.setModel(stackedTowerGroup);
      this.layout.renderStackerDashboard(
        this.wallHeight,
        this.outerConcreteThickness,
        this.mepCoreThickness,
        this.innerConcreteThickness
      );
    }
  }

  private handleHover(data: SelectionData | null, event?: MouseEvent): void {
    const tooltip = document.getElementById('scene-tooltip') as HTMLDivElement;
    if (!tooltip) return;

    if (data && event) {
      tooltip.style.display = 'block';
      tooltip.style.left = `${event.clientX + 15}px`;
      tooltip.style.top = `${event.clientY + 15}px`;

      let statusBadge = '';
      if (data.name.includes('concrete')) statusBadge = ' <span style="color: #94a3b8; font-size: 0.65rem;">[Concrete]</span>';
      else if (data.name.includes('mep_core')) statusBadge = ' <span style="color: #f59e0b; font-size: 0.65rem;">[MEP Core]</span>';
      else if (data.name.includes('solid_structure')) statusBadge = ' <span style="color: #cbd5e1; font-size: 0.65rem;">[Solid Column]</span>';
      else if (data.name.includes('added')) statusBadge = ' <span style="color: #10b981; font-size: 0.65rem;">[ADDED]</span>';
      else if (data.name.includes('removed')) statusBadge = ' <span style="color: #ef4444; font-size: 0.65rem;">[REMOVED]</span>';
      else if (data.name.includes('modified')) statusBadge = ' <span style="color: #f59e0b; font-size: 0.65rem;">[MODIFIED]</span>';

      tooltip.innerHTML = `<strong>${data.layer}</strong> (${data.length})${statusBadge}`;
    } else {
      tooltip.style.display = 'none';
    }
  }

  private handleSelect(data: SelectionData | null): void {
    if (data) {
      this.layout.renderSegmentProperties(data, () => {
        this.selector.clearSelection();
        this.reExtrude();
      });
    } else {
      this.reExtrude();
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new AppController();
});
