import * as THREE from "three";

/**
 * Generates a clean square PNG thumbnail data URL from a Three.js Object3D / GLTF scene.
 * @param {THREE.Object3D} object3d 
 * @param {number} size 
 * @returns {string} data URL (image/png)
 */
export function generateThumbnailFromModel(object3d, size = 200) {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(size, size);
    renderer.setPixelRatio(1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;

    const scene = new THREE.Scene();

    // Lighting
    const amb = new THREE.AmbientLight(0xffffff, 1.2);
    scene.add(amb);
    const dir1 = new THREE.DirectionalLight(0xfff0dd, 2.0);
    dir1.position.set(2, 3, 4);
    scene.add(dir1);
    const dir2 = new THREE.DirectionalLight(0xddeeff, 1.0);
    dir2.position.set(-2, -1, -2);
    scene.add(dir2);

    // Clone and frame object
    const clone = object3d.clone(true);
    scene.add(clone);

    const box = new THREE.Box3().setFromObject(clone);
    const center = box.getCenter(new THREE.Vector3());
    const sphere = box.getBoundingSphere(new THREE.Sphere());

    // Center geometry at origin
    clone.position.sub(center);

    const radius = Math.max(sphere.radius, 0.001);
    const fov = 45;
    const camera = new THREE.PerspectiveCamera(fov, 1, 0.01, 100);
    const dist = (radius * 1.6) / Math.sin((fov * Math.PI) / 360);
    camera.position.set(0, radius * 0.2, dist);
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
    const dataUrl = canvas.toDataURL("image/png");

    renderer.dispose();
    return dataUrl;
  } catch (e) {
    console.warn("Auto-thumbnail generation failed:", e);
    return null;
  }
}
