import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export class Dxf3DScene {
  public scene!: THREE.Scene;
  public camera!: THREE.PerspectiveCamera;
  public renderer!: THREE.WebGLRenderer;
  public controls!: OrbitControls;
  public container: HTMLElement;
  public currentModel: THREE.Group | null = null;

  constructor(containerId: string) {
    const el = document.getElementById(containerId);
    if (!el) {
      throw new Error(`Container element with ID \"${containerId}\" not found.`);
    }
    this.container = el;
    this.init();
  }

  private init(): void {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight || 500;

    // 1. Initialize Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf0f2f5);

    // 2. Initialize Camera
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    this.camera.position.set(50, 50, 50);

    // 3. Initialize Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    // 4. Initialize Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.01; // Block going below ground

    // 5. Add Lights
    this.setupLighting();

    // 6. Add Environment / Grid Helpers
    this.setupEnvironment();

    // Window Resize Handler
    window.addEventListener('resize', this.onWindowResize.bind(this));

    // Start Animation Loop
    this.animate();
  }

  private setupLighting(): void {
    // Soft overall ambient light
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(ambientLight);

    // Dynamic sun/shadow-casting directional light
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(100, 150, 50);
    dirLight.castShadow = true;

    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 0.5;
    dirLight.shadow.camera.far = 500;

    const d = 100;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;

    this.scene.add(dirLight);

    // Soft sky light
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.4);
    hemiLight.position.set(0, 200, 0);
    this.scene.add(hemiLight);
  }

  private setupEnvironment(): void {
    // Ground plane mesh
    const groundGeo = new THREE.PlaneGeometry(10000, 10000);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.9,
      metalness: 0.1
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.name = 'ground';
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Grid floor helper
    const gridHelper = new THREE.GridHelper(200, 200, 0x94a3b8, 0xcbced4);
    gridHelper.position.y = 0.01; // Prevent Z-fighting with the ground plane
    this.scene.add(gridHelper);
  }

  /**
   * Sets the active 3D model, centers its bounding box, and adjusts camera focus.
   * @param meshGroup - The group containing extruded geometries.
   */
  public setModel(meshGroup: THREE.Group): void {
    if (this.currentModel) {
      this.scene.remove(this.currentModel);
    }

    this.currentModel = meshGroup;
    this.scene.add(this.currentModel);

    // Compute bounding box to automatically adjust camera focus
    const box = new THREE.Box3().setFromObject(this.currentModel);
    if (box.isEmpty()) {
      console.warn('The active 3D model contains no visible geometry meshes.');
      // Center controls at origin and place camera at default position
      this.camera.position.set(50, 50, 50);
      this.controls.target.set(0, 0, 0);
      this.controls.update();
      return;
    }

    const center = new THREE.Vector3();
    box.getCenter(center);
    const size = new THREE.Vector3();
    box.getSize(size);

    // Guard against NaN or Infinite center/size
    const validCenter = isFinite(center.x) && isFinite(center.y) && isFinite(center.z);
    const validSize = isFinite(size.x) && isFinite(size.y) && isFinite(size.z);

    if (validCenter && validSize) {
      // Center the model's footprint to (0, 0, 0)
      this.currentModel.position.x = -center.x;
      this.currentModel.position.z = -center.z;
      this.currentModel.position.y = 0; // Stand on grid

      const maxDim = Math.max(size.x, size.z);
      const fov = this.camera.fov * (Math.PI / 180);
      let cameraZ = Math.abs(maxDim / 2 / Math.tan(fov / 2)) * 1.5;

      cameraZ = Math.max(cameraZ, 20);

      this.camera.position.set(cameraZ * 0.7, cameraZ * 0.8, cameraZ * 0.7);
      this.controls.target.set(0, size.y / 2, 0);
    } else {
      console.warn('Invalid bounding box dimensions computed for active model.', center, size);
      this.camera.position.set(50, 50, 50);
      this.controls.target.set(0, 0, 0);
    }

    this.controls.update();
  }

  private onWindowResize(): void {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight || 500;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(width, height);
  }

  private animate(): void {
    requestAnimationFrame(this.animate.bind(this));
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
