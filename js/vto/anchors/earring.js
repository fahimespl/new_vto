import * as THREE from "three";
import { FACE } from "../trackers.js";

// All earring-specific tuning lives here — isolated from ring/bracelet/necklace.
export const EARRING_CONFIG = {
  // Multiplies inter-eye distance to get the earring's world scale.
  scaleMultiplier: 0.5,
  // MediaPipe's face mesh has no dedicated earlobe landmark — LEFT_EAR/
  // RIGHT_EAR sit up near the top of the ear (tragus area). This drops the
  // anchor down toward the earlobe, along the head's own real "down"
  // direction (derived from the head rotation matrix) so it stays correct
  // even when the head tilts, not just when facing the camera straight on.
  // Proportional to inter-eye distance so it scales with face size/distance.
  // Bigger = lower on the ear, smaller = higher/closer to the original point.
  earlobeDropFactor: 0.35,
};

/**
 * EARRING: anchor at the earlobe (approximated by dropping down from the
 * face mesh's ear-region landmark, along the head's actual down direction),
 * oriented using the face's transformation matrix (full head rotation from
 * FaceLandmarker), scaled by inter-eye distance.
 */
export function earringTransform(faceLandmarks, facialMatrix, side, screenToWorld) {
  const idx = side === "left" ? FACE.LEFT_EAR : FACE.RIGHT_EAR;
  const ear = faceLandmarks[idx];
  const leftEye = faceLandmarks[FACE.LEFT_EYE];
  const rightEye = faceLandmarks[FACE.RIGHT_EYE];
  if (!ear || !leftEye || !rightEye) return null;

  const earPoint = screenToWorld(ear.x, ear.y, ear.z);
  const eyeDist = screenToWorld(leftEye.x, leftEye.y, leftEye.z).distanceTo(
    screenToWorld(rightEye.x, rightEye.y, rightEye.z)
  );
  const scale = eyeDist * EARRING_CONFIG.scaleMultiplier;

  let quaternion = new THREE.Quaternion();
  const downDir = new THREE.Vector3(0, -1, 0);
  if (facialMatrix) {
    const m = new THREE.Matrix4().fromArray(facialMatrix.data);
    quaternion.setFromRotationMatrix(m);
    downDir.applyQuaternion(quaternion); // "down" relative to actual head tilt
  }

  const position = earPoint.addScaledVector(downDir, eyeDist * EARRING_CONFIG.earlobeDropFactor);

  return { position, quaternion, scale };
}