import * as THREE from "three";
import { POSE } from "../trackers.js";

// All necklace-specific tuning lives here — isolated from ring/bracelet/earring.
export const NECKLACE_CONFIG = {
  // Proportional nudge upward from the shoulder midpoint toward the neck
  // base. Bigger = higher up the neck, smaller = lower/more toward the chest.
  // (Was 0.35, overshot to chin/face level at close camera distances — 0.12
  // tracks the actual neck base much more closely.)
  neckNudgeFactor: 0.12,
  // Multiplies shoulder width to get the necklace's world scale.
  // (Was 0.9 — overshot significantly for chain+pendant designs with a lot
  // of vertical drop, which have a different size-to-shoulder-width ratio
  // than a simple choker. Necklace shapes vary a lot in this ratio, so this
  // is a starting point, not a universal constant — expect to still use the
  // SC calibration slider per-asset, especially for longer pendant styles.)
  scaleMultiplier: 0.5,
};

const tmpDir = new THREE.Vector3();

/**
 * NECKLACE: anchor at the midpoint between shoulders, offset upward toward
 * the neck, oriented by the shoulder line, scaled by shoulder width.
 */
export function necklaceTransform(poseLandmarks, screenToWorld) {
  const l = poseLandmarks[POSE.LEFT_SHOULDER];
  const r = poseLandmarks[POSE.RIGHT_SHOULDER];
  if (!l || !r) return null;

  const pL = screenToWorld(l.x, l.y, l.z);
  const pR = screenToWorld(r.x, r.y, r.z);

  const shoulderWidth = pL.distanceTo(pR);
  const mid = pL.clone().lerp(pR, 0.5);
  mid.y += shoulderWidth * NECKLACE_CONFIG.neckNudgeFactor;

  const shoulderDir = tmpDir.subVectors(pR, pL).normalize();
  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(1, 0, 0),
    shoulderDir
  );
  const scale = shoulderWidth * NECKLACE_CONFIG.scaleMultiplier;

  return { position: mid, quaternion, scale };
}