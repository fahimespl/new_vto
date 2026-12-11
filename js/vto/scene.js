import * as THREE from "three";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";

/**
 * Sets up a Three.js scene rendered as a transparent overlay on top of the
 * mirrored webcam <video>. We use an orthographic-ish perspective camera and
 * map normalized landmark coords (0..1 in video space) into world space via
 * screenToWorld(). Depth (z) is approximated from relative landmark scale,
 * since MediaPipe's 2D landmarker output doesn't give metric depth.
 * 
 * PHASE 1 ENHANCEMENTS:
 * - Shadow mapping enabled for depth perception
 * - HDRI environment map for realistic reflections
 * - Enhanced lighting setup with soft shadows
 */
export function createOverlayScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ 
    canvas, 
    alpha: true, 
    antialias: true,
    preserveDrawingBuffer: true // For screenshot capability
  });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  
  // Ensure the canvas background is fully transparent
  renderer.setClearColor(0x000000, 0); // Black with 0 alpha
  
  // PHASE 1.3: Enable shadow mapping for realistic shadows
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 10);

  // Enhanced lighting setup with shadows
  scene.add(new THREE.AmbientLight(0xffffff, 0.6)); // Reduced ambient for more dramatic lighting
  
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(3, 5, 4);
  key.castShadow = true;
  key.shadow.camera.near = 0.1;
  key.shadow.camera.far = 50;
  key.shadow.camera.left = -10;
  key.shadow.camera.right = 10;
  key.shadow.camera.top = 10;
  key.shadow.camera.bottom = -10;
  key.shadow.mapSize.width = 2048;
  key.shadow.mapSize.height = 2048;
  key.shadow.bias = -0.0001;
  scene.add(key);
  
  const rim = new THREE.DirectionalLight(0xffffff, 0.8);
  rim.position.set(-3, -1, -4);
  rim.castShadow = true;
  rim.shadow.mapSize.width = 1024;
  rim.shadow.mapSize.height = 1024;
  scene.add(rim);
  
  // Add fill light for softer look
  const fill = new THREE.DirectionalLight(0xffeedd, 0.4);
  fill.position.set(0, -2, 2);
  scene.add(fill);

  // PHASE 1.1: Load HDRI environment map for realistic reflections
  // Using a procedural environment as fallback if HDRI fails to load
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  
  // Try to load HDRI, fallback to procedural if unavailable
  const rgbeLoader = new RGBELoader();
  rgbeLoader.load(
    // Try CDN-hosted HDRI first (popular studio lighting)
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/textures/equirectangular/royal_esplanade_1k.hdr',
    (texture) => {
      const envMap = pmremGenerator.fromEquirectangular(texture).texture;
      scene.environment = envMap;
      scene.environmentIntensity = 1.0;
      texture.dispose();
      pmremGenerator.dispose();
      console.log('✓ HDRI environment map loaded');
    },
    undefined,
    (error) => {
      console.warn('HDRI failed to load, using procedural environment:', error);
      // Fallback: create simple gradient environment
      const gradientTexture = generateGradientEnvironment();
      const envMap = pmremGenerator.fromEquirectangular(gradientTexture).texture;
      scene.environment = envMap;
      gradientTexture.dispose();
      pmremGenerator.dispose();
    }
  );

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Plane at z=0 that exactly fills the camera frustum -> defines our
  // video-space -> world-space mapping at a fixed working depth.
  const workingDepth = 10; // distance from camera where landmarks are placed
  function frustumSizeAt(depth) {
    const vFOV = (camera.fov * Math.PI) / 180;
    const height = 2 * Math.tan(vFOV / 2) * depth;
    const width = height * camera.aspect;
    return { width, height };
  }

  /**
   * Convert normalized landmark coords (x,y in [0,1], y-down, MediaPipe style)
   * plus an optional relative z (small values, camera-relative) into world space.
   * Mirrors x because the video feed is mirrored (scaleX(-1) in CSS).
   */
  function screenToWorld(nx, ny, relZ = 0, depth = workingDepth) {
    const { width, height } = frustumSizeAt(depth);
    const x = (1 - nx - 0.5) * width; // mirrored
    const y = (0.5 - ny) * height;
    const z = camera.position.z - depth - relZ * width * 0.5;
    return new THREE.Vector3(x, y, z);
  }

  return { renderer, scene, camera, screenToWorld, frustumSizeAt, pmremGenerator };
}

/**
 * Generate a simple gradient environment map as fallback
 * Creates a sky-like gradient from blue (top) to warm white (horizon)
 */
function generateGradientEnvironment() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  
  const gradient = ctx.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, '#87CEEB');    // Sky blue top
  gradient.addColorStop(0.5, '#FFF5E6');  // Warm white horizon
  gradient.addColorStop(1, '#D4A574');    // Warm ground
  
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1024, 512);
  
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
