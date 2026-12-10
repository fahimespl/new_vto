import * as THREE from "three";
import { HAND } from "../trackers.js";

// All ring-specific tuning lives here — isolated from earring/bracelet/necklace.
export const RING_CONFIG = {
  // Multiplies finger length to get the ring's world scale.
  scaleMultiplier: 0.3,
  // Upward nudge along finger axis from knuckle landmark to position ring.
  // Proportional to finger length so it scales with hand size/distance.
  fingerNudgeFactor: 0.15,
};

/**
 * RING: anchor at the base of the middle finger (approximated by nudging up
 * from the middle finger MCP knuckle landmark), oriented using the finger's
 * actual axis (from MCP to tip), scaled by finger length.
 * 
 * @param {Array} handLandmarks - MediaPipe hand landmarks (21 points)
 * @param {Function} screenToWorld - Converts normalized coords to 3D space
 * @returns {Object|null} { position, quaternion, scale }
 */
export function ringTransform(handLandmarks, screenToWorld) {
  // Use middle finger: MCP (knuckle), PIP (middle joint), and TIP
  const mcp = handLandmarks[HAND.MIDDLE_MCP];
  const tip = handLandmarks[HAND.MIDDLE_TIP];
  
  if (!mcp || !tip) return null;

  const mcpPoint = screenToWorld(mcp.x, mcp.y, mcp.z);
  const tipPoint = screenToWorld(tip.x, tip.y, tip.z);

  // Compute finger length for scaling
  const fingerLength = mcpPoint.distanceTo(tipPoint);
  const scale = fingerLength * RING_CONFIG.scaleMultiplier;

  // Compute finger axis direction (from knuckle to tip)
  const fingerDir = new THREE.Vector3().subVectors(tipPoint, mcpPoint).normalize();

  // Create rotation: ring should face along finger axis
  const quaternion = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  
  // Align ring's local Y axis with finger direction
  const rotMatrix = new THREE.Matrix4().lookAt(
    new THREE.Vector3(0, 0, 0),
    fingerDir,
    up
  );
  quaternion.setFromRotationMatrix(rotMatrix);

  // Position: start at MCP and nudge up along finger
  const position = mcpPoint.clone().addScaledVector(
    fingerDir,
    fingerLength * RING_CONFIG.fingerNudgeFactor
  );

  return { position, quaternion, scale };
}
