import * as THREE from "three";

/**
 * Sets up a Three.js scene rendered as a transparent overlay on top of the
 * mirrored webcam <video>. We use an orthographic-ish perspective camera and
 * map normalized landmark coords (0..1 in video space) into world space via
 * screenToWorld(). Depth (z) is approximated from relative landmark scale,
 * since MediaPipe's 2D landmarker output doesn't give metric depth.
 */
export function createOverlayScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 10);

  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.set(2, 4, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 0.5);
  rim.position.set(-3, -1, -4);
  scene.add(rim);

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

  return { renderer, scene, camera, screenToWorld, frustumSizeAt };
}
