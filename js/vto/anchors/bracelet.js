import * as THREE from "three";
import { HAND } from "../trackers.js";

// All bracelet-specific tuning lives here — isolated from ring/earring/necklace.
export const BRACELET_CONFIG = {
  // Multiplies wrist width to get the bracelet's world scale.
  scaleMultiplier: 0.6,
  // Upward nudge from wrist landmark along forearm axis.
  // Proportional to hand size so it scales correctly.
  wristNudgeFactor: 0.1,
};

/**
 * BRACELET: anchor at the wrist (using wrist landmark), oriented using
 * the hand's palm orientation, scaled by wrist width approximated from
 * the distance between the base of thumb and pinky.
 * 
 * @param {Array} handLandmarks - MediaPipe hand landmarks (21 points)
 * @param {Function} screenToWorld - Converts normalized coords to 3D space
 * @returns {Object|null} { position, quaternion, scale }
 */
export function braceletTransform(handLandmarks, screenToWorld) {
  const wrist = handLandmarks[HAND.WRIST];
  const thumbBase = handLandmarks[HAND.THUMB_CMC];
  const pinkyBase = handLandmarks[HAND.PINKY_MCP];
  const middleMcp = handLandmarks[HAND.MIDDLE_MCP];

  if (!wrist || !thumbBase || !pinkyBase || !middleMcp) return null;

  const wristPoint = screenToWorld(wrist.x, wrist.y, wrist.z);
  const thumbPoint = screenToWorld(thumbBase.x, thumbBase.y, thumbBase.z);
  const pinkyPoint = screenToWorld(pinkyBase.x, pinkyBase.y, pinkyBase.z);
  const middlePoint = screenToWorld(middleMcp.x, middleMcp.y, middleMcp.z);

  // Approximate wrist width from thumb to pinky base distance
  const wristWidth = thumbPoint.distanceTo(pinkyPoint);
  const scale = wristWidth * BRACELET_CONFIG.scaleMultiplier;

  // Compute forearm direction (from middle knuckle toward wrist)
  const forearmDir = new THREE.Vector3()
    .subVectors(wristPoint, middlePoint)
    .normalize();

  // Compute hand's right vector (from pinky to thumb)
  const rightVec = new THREE.Vector3()
    .subVectors(thumbPoint, pinkyPoint)
    .normalize();

  // Compute up vector perpendicular to both
  const upVec = new THREE.Vector3().crossVectors(forearmDir, rightVec).normalize();

  // Build rotation matrix so bracelet sits naturally around wrist
  const rotMatrix = new THREE.Matrix4();
  rotMatrix.makeBasis(rightVec, upVec, forearmDir);
  
  const quaternion = new THREE.Quaternion();
  quaternion.setFromRotationMatrix(rotMatrix);

  // Position at wrist with slight nudge up the forearm
  const position = wristPoint.clone().addScaledVector(
    forearmDir.clone().negate(),
    wristWidth * BRACELET_CONFIG.wristNudgeFactor
  );

  return { position, quaternion, scale };
}
