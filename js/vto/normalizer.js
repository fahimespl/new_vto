/**
 * normalizer.js — Client-Side GLB Normalization for Jewelry VTO.
 *
 * Implements the Point 5 pipeline directly in the browser using Three.js & GLTFExporter.
 * Injects a standardized "Anchor" node at the top-center of any earring or necklace
 * geometry, exports a clean binary .GLB file, and enables instant 1-click downloads.
 */

import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

/**
 * Remove any existing Anchor nodes so re-running or re-normalizing is safe.
 * @param {THREE.Object3D} root
 * @returns {number} Number of removed nodes
 */
export function removeExistingAnchors(root) {
  let removed = 0;
  const toRemove = [];
  root.traverse((obj) => {
    if (obj !== root && /^anchor$/i.test(obj.name || "")) {
      toRemove.push(obj);
    }
  });
  toRemove.forEach((obj) => {
    if (obj.parent) {
      obj.parent.remove(obj);
      removed++;
    }
  });
  return removed;
}

/**
 * Compute the world-space axis-aligned bounding box of all meshes in the hierarchy.
 * @param {THREE.Object3D} root
 * @returns {THREE.Box3}
 */
export function computeModelBoundingBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  let hasGeometry = false;

  root.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      box.expandByObject(obj);
      hasGeometry = true;
    }
  });

  if (!hasGeometry) {
    box.setFromObject(root);
  }
  return box;
}

/**
 * Normalizes a Three.js scene/object by removing old anchors, computing the
 * top-center coordinate of the geometry, and inserting an "Anchor" node.
 *
 * @param {THREE.Object3D} root
 * @param {"earring"|"necklace"} type
 * @returns {{ anchorNode: THREE.Object3D, anchorPos: THREE.Vector3, box: THREE.Box3, size: THREE.Vector3 }}
 */
export function normalizeSceneInPlace(root, type = "earring") {
  removeExistingAnchors(root);

  const box = computeModelBoundingBox(root);
  const size = new THREE.Vector3();
  box.getSize(size);

  // Top-center anchor position (X: center, Y: top, Z: center)
  const cx = (box.min.x + box.max.x) / 2;
  const topY = box.max.y;
  const cz = (box.min.z + box.max.z) / 2;
  const anchorPos = new THREE.Vector3(cx, topY, cz);

  // Create the standardized Anchor node
  const anchorNode = new THREE.Object3D();
  anchorNode.name = "Anchor";
  anchorNode.position.copy(anchorPos);
  anchorNode.quaternion.identity();
  anchorNode.scale.set(1, 1, 1);

  root.add(anchorNode);
  root.updateMatrixWorld(true);

  return {
    anchorNode,
    anchorPos,
    box,
    size,
  };
}

/**
 * Export any Three.js Object3D / Scene to a standard binary .GLB Blob.
 * @param {THREE.Object3D} sceneOrObject
 * @returns {Promise<Blob>}
 */
export function exportSceneToGlbBlob(sceneOrObject) {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      sceneOrObject,
      (result) => {
        if (result instanceof ArrayBuffer) {
          const blob = new Blob([result], { type: "model/gltf-binary" });
          resolve(blob);
        } else {
          // If JSON returned instead of binary
          const output = JSON.stringify(result, null, 2);
          const blob = new Blob([output], { type: "model/gltf+json" });
          resolve(blob);
        }
      },
      (error) => {
        console.error("GLTFExporter error:", error);
        reject(error);
      },
      {
        binary: true,
        onlyVisible: false,
        embedImages: true,
      }
    );
  });
}

/**
 * Trigger a browser file download of a Blob.
 * @param {Blob} blob
 * @param {string} filename
 */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 300);
}

/**
 * Full end-to-end normalization and export helper.
 * Takes a loaded scene, normalizes it, and returns the normalized Blob and URL.
 *
 * @param {THREE.Object3D} scene
 * @param {"earring"|"necklace"} type
 * @param {string} baseName
 * @returns {Promise<{ blob: Blob, blobUrl: string, filename: string, info: object }>}
 */
export async function normalizeAndExportModel(scene, type = "earring", baseName = "jewelry") {
  const info = normalizeSceneInPlace(scene, type);
  const blob = await exportSceneToGlbBlob(scene);
  const blobUrl = URL.createObjectURL(blob);

  const cleanBase = (baseName || "jewelry")
    .replace(/\.[^/.]+$/, "")
    .replace(/_normalized$/i, "");
  const filename = `${cleanBase}_normalized.glb`;

  return {
    blob,
    blobUrl,
    filename,
    info,
  };
}
