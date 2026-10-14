import * as THREE from 'three';
import { SelectionData } from './DxfSelectionController';

export class DxfLayoutController {
  // DOM element references
  public btnStandard!: HTMLButtonElement;
  public btnDiff!: HTMLButtonElement;
  public btnStacker!: HTMLButtonElement;

  public sectStandard!: HTMLDivElement;
  public sectDiff!: HTMLDivElement;
  public sectStacker!: HTMLDivElement;

  public configStandard!: HTMLDivElement;
  public configStacker!: HTMLDivElement;

  public inputHeight!: HTMLInputElement;
  public inputThickness!: HTMLInputElement;
  public inputLayers!: HTMLInputElement;

  public inputOuter!: HTMLInputElement;
  public inputMep!: HTMLInputElement;
  public inputInner!: HTMLInputElement;
  public selectAlign!: HTMLSelectElement;
  public inputOpacity!: HTMLInputElement;
  public labelOpacity!: HTMLSpanElement;

  public dropZoneStandard!: HTMLDivElement;
  public fileInputStandard!: HTMLInputElement;

  public dropZoneDiffV1!: HTMLDivElement;
  public fileInputDiffV1!: HTMLInputElement;
  public dropZoneDiffV2!: HTMLDivElement;
  public fileInputDiffV2!: HTMLInputElement;

  public dropZoneStackV0!: HTMLDivElement;
  public fileInputStackV0!: HTMLInputElement;
  public dropZoneStackV1!: HTMLDivElement;
  public fileInputStackV1!: HTMLInputElement;

  constructor() {
    this.createLayout();
    this.cacheElements();
  }

  /**
   * Constructs the full-viewport application layout in the DOM
   */
  private createLayout(): void {
    const appContainer = document.createElement('div');
    appContainer.style.display = 'flex';
    appContainer.style.width = '100vw';
    appContainer.style.height = '100vh';
    appContainer.style.fontFamily = 'system-ui, -apple-system, sans-serif';
    appContainer.style.color = '#1e293b';
    appContainer.style.overflow = 'hidden';

    // Sidebar Panel
    const sidebar = document.createElement('div');
    sidebar.id = 'app-sidebar';
    sidebar.style.width = '380px';
    sidebar.style.background = '#ffffff';
    sidebar.style.borderRight = '1px solid #e2e8f0';
    sidebar.style.boxShadow = '2px 0 10px rgba(0,0,0,0.04)';
    sidebar.style.display = 'flex';
    sidebar.style.flexDirection = 'column';
    sidebar.style.padding = '24px';
    sidebar.style.boxSizing = 'border-box';
    sidebar.style.zIndex = '10';

    sidebar.innerHTML = `
      <h2 style="margin-top: 0; margin-bottom: 6px; font-size: 1.25rem; font-weight: 800; color: #0f172a; letter-spacing: -0.025em;">
        📐 2D to 3D DXF Projection
      </h2>
      <p style="font-size: 0.85rem; color: #64748b; margin: 0 0 20px 0; line-height: 1.4;">
        Convert architectural drawings into interactive WebGL shapes and coordinate multi-layered structural systems.
      </p>

      <!-- App Mode Toggles -->
      <div style="display: flex; background: #f1f5f9; padding: 4px; border-radius: 8px; margin-bottom: 20px;">
        <button id="btn-mode-standard" style="flex: 1; padding: 8px; border: none; border-radius: 6px; font-size: 0.825rem; font-weight: 600; cursor: pointer; background: #ffffff; color: #0f172a; transition: all 0.15s ease;">
          🔍 Standard
        </button>
        <button id="btn-mode-diff" style="flex: 1; padding: 8px; border: none; border-radius: 6px; font-size: 0.825rem; font-weight: 600; cursor: pointer; background: transparent; color: #64748b; transition: all 0.15s ease;">
          ⚡ Diff (V1/V2)
        </button>
        <button id="btn-mode-stacker" style="flex: 1; padding: 8px; border: none; border-radius: 6px; font-size: 0.825rem; font-weight: 600; cursor: pointer; background: transparent; color: #64748b; transition: all 0.15s ease;">
          🏢 BIM Stacker
        </button>
      </div>

      <!-- INGEST SECTIONS -->
      <!-- Standard Uploader -->
      <div id="section-ingest-standard" style="display: block;">
        <div style="border: 2px dashed #cbd5e1; border-radius: 8px; padding: 24px 16px; text-align: center; cursor: pointer; background: #faf5ff; transition: all 0.2s ease;" id="drop-zone-standard">
          <input type="file" id="file-input-standard" accept=".dxf" style="display: none;" />
          <span style="display: block; font-size: 1.75rem; margin-bottom: 8px;">📥</span>
          <strong style="display: block; font-size: 0.875rem; color: #7c3aed;">Upload DXF Drawing</strong>
          <span style="font-size: 0.75rem; color: #94a3b8; display: block; margin-top: 4px;">Drag and drop or browse ASCII file</span>
        </div>
      </div>

      <!-- Diff Uploaders -->
      <div id="section-ingest-diff" style="display: none; flex-direction: column; gap: 10px;">
        <div style="border: 2px dashed #cbd5e1; border-radius: 8px; padding: 12px; text-align: center; cursor: pointer; background: #f0fdf4;" id="drop-zone-diff-v1">
          <input type="file" id="file-input-diff-v1" accept=".dxf" style="display: none;" />
          <span style="font-size: 1.25rem;">📄</span>
          <strong style="display: block; font-size: 0.8rem; color: #10b981; margin-top: 4px;">1. Baseline Drawing (V1)</strong>
          <span style="font-size: 0.7rem; color: #64748b;" id="label-diff-v1">Drag or click to upload</span>
        </div>
        <div style="border: 2px dashed #cbd5e1; border-radius: 8px; padding: 12px; text-align: center; cursor: pointer; background: #fef2f2;" id="drop-zone-diff-v2">
          <input type="file" id="file-input-diff-v2" accept=".dxf" style="display: none;" />
          <span style="font-size: 1.25rem;">📝</span>
          <strong style="display: block; font-size: 0.8rem; color: #ef4444; margin-top: 4px;">2. Revised Drawing (V2)</strong>
          <span style="font-size: 0.7rem; color: #64748b;" id="label-diff-v2">Drag or click to upload</span>
        </div>
      </div>

      <!-- BIM Stacker Level Uploaders -->
      <div id="section-ingest-stacker" style="display: none; flex-direction: column; gap: 10px;">
        <div style="border: 2px dashed #cbd5e1; border-radius: 8px; padding: 12px; text-align: center; cursor: pointer; background: #f5f3ff;" id="drop-zone-stack-v0">
          <input type="file" id="file-input-stack-v0" accept=".dxf" style="display: none;" />
          <span style="font-size: 1.25rem;">🏢</span>
          <strong style="display: block; font-size: 0.8rem; color: #6366f1; margin-top: 4px;">Level 0: Ground Floor plan</strong>
          <span style="font-size: 0.7rem; color: #64748b;" id="label-stack-v0">Drag or click to upload</span>
        </div>
        <div style="border: 2px dashed #cbd5e1; border-radius: 8px; padding: 12px; text-align: center; cursor: pointer; background: #eef2ff;" id="drop-zone-stack-v1">
          <input type="file" id="file-input-stack-v1" accept=".dxf" style="display: none;" />
          <span style="font-size: 1.25rem;">🏗️</span>
          <strong style="display: block; font-size: 0.8rem; color: #4f46e5; margin-top: 4px;">Level 1: First Floor plan</strong>
          <span style="font-size: 0.7rem; color: #64748b;" id="label-stack-v1">Drag or click to upload</span>
        </div>
      </div>

      <!-- CONFIGURATION PANELS -->
      <h3 style="font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #475569; margin: 20px 0 10px 0;">
        Configuration Settings
      </h3>

      <!-- Shared/Global Layer Selector (Always Visible!) -->
      <div style="margin-bottom: 14px;">
        <label style="display: block; font-size: 0.7rem; font-weight: 600; text-transform: uppercase; color: #64748b; margin-bottom: 4px;">
          CAD Target Layers (Shared)
        </label>
        <input type="text" id="input-target-layers" value="WALLS, PARTITIONS, STRUCTURE" style="width: 100%; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 6px; box-sizing: border-box; font-size: 0.825rem;" />
      </div>

      <!-- Standard Global Settings (Height/Thickness) -->
      <div id="config-standard-panel" style="display: block; margin-bottom: 14px;">
        <div style="display: flex; gap: 12px;">
          <div style="flex: 1;">
            <label style="display: block; font-size: 0.7rem; font-weight: 600; text-transform: uppercase; color: #64748b; margin-bottom: 4px;">
              Wall Height (m)
            </label>
            <input type="number" id="input-wall-height" value="3.0" step="0.5" style="width: 100%; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 6px; box-sizing: border-box; font-size: 0.825rem;" />
          </div>
          <div style="flex: 1;">
            <label style="display: block; font-size: 0.7rem; font-weight: 600; text-transform: uppercase; color: #64748b; margin-bottom: 4px;">
              Thickness (m)
            </label>
            <input type="number" id="input-wall-thickness" value="0.25" step="0.05" style="width: 100%; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 6px; box-sizing: border-box; font-size: 0.825rem;" />
          </div>
        </div>
      </div>

      <!-- BIM Stacker Settings (Composite Multi-Layers) -->
      <div id="config-stacker-panel" style="display: none; flex-direction: column; gap: 10px; margin-bottom: 14px;">
        <div style="display: flex; gap: 10px;">
          <div style="flex: 1;">
            <label style="display: block; font-size: 0.65rem; font-weight: 600; text-transform: uppercase; color: #64748b; margin-bottom: 4px;">
              Outer Concrete (m)
            </label>
            <input type="number" id="input-sand-outer" value="0.08" step="0.01" style="width: 100%; padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 6px; box-sizing: border-box; font-size: 0.8rem;" />
          </div>
          <div style="flex: 1;">
            <label style="display: block; font-size: 0.65rem; font-weight: 600; text-transform: uppercase; color: #64748b; margin-bottom: 4px;">
              MEP Core Space (m)
            </label>
            <input type="number" id="input-sand-mep" value="0.09" step="0.01" style="width: 100%; padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 6px; box-sizing: border-box; font-size: 0.8rem;" />
          </div>
          <div style="flex: 1;">
            <label style="display: block; font-size: 0.65rem; font-weight: 600; text-transform: uppercase; color: #64748b; margin-bottom: 4px;">
              Inner Concrete (m)
            </label>
            <input type="number" id="input-sand-inner" value="0.08" step="0.01" style="width: 100%; padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 6px; box-sizing: border-box; font-size: 0.8rem;" />
          </div>
        </div>

        <div style="display: flex; gap: 10px; align-items: center;">
          <div style="flex: 1;">
            <label style="display: block; font-size: 0.65rem; font-weight: 600; text-transform: uppercase; color: #64748b; margin-bottom: 4px;">
              Alignment Origin
            </label>
            <select id="select-align-mode" style="width: 100%; padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.8rem;">
              <option value="ORIGIN">CAD Absolute Origin</option>
              <option value="CENTROID">Automatic Centroid</option>
            </select>
          </div>
          <div style="flex: 1;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
              <label style="font-size: 0.65rem; font-weight: 600; text-transform: uppercase; color: #64748b;">
                X-Ray Opacity
              </label>
              <span id="label-shell-opacity" style="font-size: 0.65rem; font-weight: 700; color: #6366f1;">100%</span>
            </div>
            <input type="range" id="input-shell-opacity" min="10" max="100" value="100" style="width: 100%; accent-color: #6366f1; height: 4px; cursor: pointer;" />
          </div>
        </div>
      </div>

      <!-- Information Inspector -->
      <div id="inspector-panel" style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; font-size: 0.825rem; flex-grow: 1; overflow-y: auto; display: flex; flex-direction: column;">
        <h4 id="inspector-title" style="margin-top: 0; margin-bottom: 8px; color: #334155; font-size: 0.875rem; font-weight: 700;">Entity Inspector</h4>
        <div id="inspector-content" style="color: #64748b; margin: 0; font-style: italic; line-height: 1.4;">
          Hover or click on extruded wall segments in the viewport to inspect metadata properties.
        </div>
      </div>
    `;

    // 3D Viewport Container
    const canvasContainer = document.createElement('div');
    canvasContainer.id = 'canvas-container';
    canvasContainer.style.flexGrow = '1';
    canvasContainer.style.position = 'relative';

    // Tooltip Overlay inside canvas
    const tooltip = document.createElement('div');
    tooltip.id = 'scene-tooltip';
    tooltip.style.position = 'absolute';
    tooltip.style.background = 'rgba(15, 23, 42, 0.9)';
    tooltip.style.color = '#ffffff';
    tooltip.style.padding = '6px 12px';
    tooltip.style.borderRadius = '6px';
    tooltip.style.fontSize = '0.75rem';
    tooltip.style.pointerEvents = 'none';
    tooltip.style.display = 'none';
    tooltip.style.boxShadow = '0 4px 12px rgba(0,0,0,0.1)';
    tooltip.style.zIndex = '100';
    canvasContainer.appendChild(tooltip);

    appContainer.appendChild(sidebar);
    appContainer.appendChild(canvasContainer);
    document.body.appendChild(appContainer);
  }

  /**
   * Caches references to the critical DOM nodes
   */
  private cacheElements(): void {
    this.btnStandard = document.getElementById('btn-mode-standard') as HTMLButtonElement;
    this.btnDiff = document.getElementById('btn-mode-diff') as HTMLButtonElement;
    this.btnStacker = document.getElementById('btn-mode-stacker') as HTMLButtonElement;

    this.sectStandard = document.getElementById('section-ingest-standard') as HTMLDivElement;
    this.sectDiff = document.getElementById('section-ingest-diff') as HTMLDivElement;
    this.sectStacker = document.getElementById('section-ingest-stacker') as HTMLDivElement;

    this.configStandard = document.getElementById('config-standard-panel') as HTMLDivElement;
    this.configStacker = document.getElementById('config-stacker-panel') as HTMLDivElement;

    this.inputHeight = document.getElementById('input-wall-height') as HTMLInputElement;
    this.inputThickness = document.getElementById('input-wall-thickness') as HTMLInputElement;
    this.inputLayers = document.getElementById('input-target-layers') as HTMLInputElement;

    this.inputOuter = document.getElementById('input-sand-outer') as HTMLInputElement;
    this.inputMep = document.getElementById('input-sand-mep') as HTMLInputElement;
    this.inputInner = document.getElementById('input-sand-inner') as HTMLInputElement;
    this.selectAlign = document.getElementById('select-align-mode') as HTMLSelectElement;
    this.inputOpacity = document.getElementById('input-shell-opacity') as HTMLInputElement;
    this.labelOpacity = document.getElementById('label-shell-opacity') as HTMLSpanElement;

    this.dropZoneStandard = document.getElementById('drop-zone-standard') as HTMLDivElement;
    this.fileInputStandard = document.getElementById('file-input-standard') as HTMLInputElement;

    this.dropZoneDiffV1 = document.getElementById('drop-zone-diff-v1') as HTMLDivElement;
    this.fileInputDiffV1 = document.getElementById('file-input-diff-v1') as HTMLInputElement;
    this.dropZoneDiffV2 = document.getElementById('drop-zone-diff-v2') as HTMLDivElement;
    this.fileInputDiffV2 = document.getElementById('file-input-diff-v2') as HTMLInputElement;

    this.dropZoneStackV0 = document.getElementById('drop-zone-stack-v0') as HTMLDivElement;
    this.fileInputStackV0 = document.getElementById('file-input-stack-v0') as HTMLInputElement;
    this.dropZoneStackV1 = document.getElementById('drop-zone-stack-v1') as HTMLDivElement;
    this.fileInputStackV1 = document.getElementById('file-input-stack-v1') as HTMLInputElement;
  }

  /**
   * Toggles the visible sidebar segments for standard, diffing, or stacker mode
   */
  public updateUIMode(mode: 'STANDARD' | 'DIFF' | 'STACKER'): void {
    const activeBtn = mode === 'STANDARD' ? this.btnStandard : mode === 'DIFF' ? this.btnDiff : this.btnStacker;
    const inactiveBtns = [this.btnStandard, this.btnDiff, this.btnStacker].filter(b => b !== activeBtn);

    activeBtn.style.background = '#ffffff';
    activeBtn.style.color = '#0f172a';
    activeBtn.style.boxShadow = '0 1px 3px rgba(0,0,0,0.1)';

    inactiveBtns.forEach(btn => {
      btn.style.background = 'transparent';
      btn.style.color = '#64748b';
      btn.style.boxShadow = 'none';
    });

    this.sectStandard.style.display = mode === 'STANDARD' ? 'block' : 'none';
    this.sectDiff.style.display = mode === 'DIFF' ? 'flex' : 'none';
    this.sectStacker.style.display = mode === 'STACKER' ? 'flex' : 'none';

    this.configStandard.style.display = mode === 'STACKER' ? 'none' : 'block';
    this.configStacker.style.display = mode === 'STACKER' ? 'flex' : 'none';
  }

  public renderEmptyNotice(msg: string): void {
    const content = document.getElementById('inspector-content') as HTMLDivElement;
    content.innerHTML = `<span style="color: #94a3b8; font-style: italic;">${msg}</span>`;
  }

  public resetInspectorUI(): void {
    const title = document.getElementById('inspector-title') as HTMLHeadingElement;
    const content = document.getElementById('inspector-content') as HTMLDivElement;
    title.textContent = 'Entity Inspector';
    content.innerHTML = `
      <p style="color: #94a3b8; margin: 0; font-style: italic;">
        Hover or click on extruded wall segments in the viewport to inspect metadata properties.
      </p>
    `;
  }

  public renderDiffDashboard(summary: { unchangedCount: number; addedCount: number; removedCount: number; modifiedCount: number }): void {
    const title = document.getElementById('inspector-title') as HTMLHeadingElement;
    const content = document.getElementById('inspector-content') as HTMLDivElement;

    title.textContent = 'BIM Diff Statistics';
    content.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 4px;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #f1f5f9; padding-bottom: 6px;">
          <span style="display: flex; align-items: center; gap: 8px; font-weight: 600;">
            <span style="display: inline-block; width: 12px; height: 12px; background: #e2e8f0; border-radius: 3px;"></span>
            Unchanged Walls
          </span>
          <strong style="color: #475569;">${summary.unchangedCount}</strong>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #f1f5f9; padding-bottom: 6px;">
          <span style="display: flex; align-items: center; gap: 8px; font-weight: 600;">
            <span style="display: inline-block; width: 12px; height: 12px; background: #10b981; border-radius: 3px;"></span>
            Added Walls
          </span>
          <strong style="color: #10b981;">+${summary.addedCount}</strong>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #f1f5f9; padding-bottom: 6px;">
          <span style="display: flex; align-items: center; gap: 8px; font-weight: 600;">
            <span style="display: inline-block; width: 12px; height: 12px; background: #ef4444; border-radius: 3px;"></span>
            Removed Walls (Ghost)
          </span>
          <strong style="color: #ef4444;">-${summary.removedCount}</strong>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #f1f5f9; padding-bottom: 6px;">
          <span style="display: flex; align-items: center; gap: 8px; font-weight: 600;">
            <span style="display: inline-block; width: 12px; height: 12px; background: #f59e0b; border-radius: 3px;"></span>
            Modified Walls
          </span>
          <strong style="color: #f59e0b;">${summary.modifiedCount}</strong>
        </div>
        <p style="font-size: 0.75rem; color: #94a3b8; margin: 8px 0 0 0; line-height: 1.3; font-style: italic;">
          Hover or click on any color-coded segment to audit its historical coordinates and physical alteration properties.
        </p>
      </div>
    `;
  }

  public renderStackerDashboard(
    levelElevation: number,
    outerThickness: number,
    mepThickness: number,
    innerThickness: number
  ): void {
    const title = document.getElementById('inspector-title') as HTMLHeadingElement;
    const content = document.getElementById('inspector-content') as HTMLDivElement;

    const totalThickness = outerThickness + mepThickness + innerThickness;

    title.textContent = '🏢 Stacked BIM Tower';
    content.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 4px;">
        <div style="font-size: 0.8rem; line-height: 1.4; color: #475569; background: #f1f5f9; border-radius: 6px; padding: 10px; border-left: 3px solid #6366f1;">
          <strong>Levels Compiled:</strong> 2 Floors<br/>
          <strong>Elevation Step:</strong> ${levelElevation.toFixed(1)}m<br/>
          <strong>Total Composite Thickness:</strong> ${totalThickness.toFixed(2)}m
        </div>
        
        <div style="display: flex; flex-direction: column; gap: 6px; font-size: 0.75rem;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="display: inline-block; width: 10px; height: 10px; background: #94a3b8; border-radius: 2px;"></span>
            <span>Layer 1 (Outer): <strong>Concrete (${(outerThickness * 100).toFixed(0)}cm)</strong></span>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="display: inline-block; width: 10px; height: 10px; background: #f59e0b; border-radius: 2px;"></span>
            <span>Layer 2 (Core): <strong>Amber MEP (${(mepThickness * 100).toFixed(0)}cm)</strong></span>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="display: inline-block; width: 10px; height: 10px; background: #94a3b8; border-radius: 2px;"></span>
            <span>Layer 3 (Inner): <strong>Concrete (${(innerThickness * 100).toFixed(0)}cm)</strong></span>
          </div>
        </div>

        <p style="font-size: 0.725rem; color: #94a3b8; margin: 4px 0 0 0; line-height: 1.3; font-style: italic;">
          Tip: Click any composite strip or column inside the viewport to view local dimensions, material types, and coordinates. Use the X-Ray slider to peer inside concrete shells!
        </p>
      </div>
    `;
  }

  public renderSegmentProperties(data: SelectionData, onBack: () => void): void {
    const panel = document.getElementById('inspector-panel') as HTMLDivElement;
    
    let typeLabel = data.type;
    let badgeColor = '#6366f1';
    
    if (data.name.includes('outer_concrete')) { typeLabel = 'Concrete Shell (Outer)'; badgeColor = '#94a3b8'; }
    else if (data.name.includes('mep_core')) { typeLabel = 'MEP Service Core'; badgeColor = '#f59e0b'; }
    else if (data.name.includes('inner_concrete')) { typeLabel = 'Concrete Shell (Inner)'; badgeColor = '#94a3b8'; }
    else if (data.name.includes('solid_structure')) { typeLabel = 'Solid Column'; badgeColor = '#475569'; }

    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 12px;">
        <h4 style="margin: 0; color: #1e293b; font-size: 0.875rem; font-weight: 700;">BIM Segment Properties</h4>
        <span style="font-size: 0.65rem; font-weight: 800; background: ${badgeColor}15; color: ${badgeColor}; border: 1px solid ${badgeColor}30; padding: 2px 6px; border-radius: 4px; letter-spacing: 0.05em;">
          ${typeLabel.toUpperCase()}
        </span>
      </div>
      <div style="display: flex; flex-direction: column; gap: 10px; font-size: 0.8rem;">
        <div><strong style="color: #64748b; font-size: 0.7rem; text-transform: uppercase; display: block; margin-bottom: 2px;">CAD Layer</strong> ${data.layer}</div>
        <div><strong style="color: #64748b; font-size: 0.7rem; text-transform: uppercase; display: block; margin-bottom: 2px;">Segment Length</strong> ${data.length}</div>
        <div><strong style="color: #64748b; font-size: 0.7rem; text-transform: uppercase; display: block; margin-bottom: 2px;">Segment Thickness</strong> ${data.height}</div>
        <div><strong style="color: #64748b; font-size: 0.7rem; text-transform: uppercase; display: block; margin-bottom: 2px;">Coordinate (X, Y, Z)</strong> ${data.coordinates.x.toFixed(2)}, ${data.coordinates.y.toFixed(2)}, ${data.coordinates.z.toFixed(2)}</div>
      </div>
      <button id="btn-back-stats" style="margin-top: 14px; padding: 6px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.75rem; font-weight: 600; cursor: pointer; background: #ffffff; color: #475569; transition: all 0.15s ease;">
        ← Back to Summary
      </button>
    `;

    const btnBack = document.getElementById('btn-back-stats') as HTMLButtonElement;
    btnBack.addEventListener('click', () => onBack());
  }
}
