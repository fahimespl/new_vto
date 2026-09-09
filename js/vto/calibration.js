// Per-asset calibration profiles. Each product gets its own saved
// { rotOffsetDeg, posOffset, scaleMul } tuned once interactively,
// then persisted so future selections of the same product auto-apply it.
//
// Accepts either a product ID string (catalog products) or a File object
// (test uploads) as the key.

const STORAGE_PREFIX = "jewelry-tryon:calibration:";

function keyFor(fileOrId) {
  if (typeof fileOrId === "string") return STORAGE_PREFIX + fileOrId;
  // File object: use name + size as fingerprint
  return STORAGE_PREFIX + fileOrId.name + ":" + fileOrId.size;
}

export function loadCalibration(fileOrId) {
  try {
    const raw = localStorage.getItem(keyFor(fileOrId));
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    console.warn("Calibration load failed", e);
    return null;
  }
}

export function saveCalibration(fileOrId, calibration) {
  try {
    localStorage.setItem(keyFor(fileOrId), JSON.stringify(calibration));
    return true;
  } catch (e) {
    console.warn("Calibration save failed", e);
    return false;
  }
}

export function clearCalibration(fileOrId) {
  try {
    localStorage.removeItem(keyFor(fileOrId));
  } catch (e) {
    console.warn("Calibration clear failed", e);
  }
}

export function defaultCalibration() {
  return {
    rotOffsetDeg: { x: 0, y: 0, z: 0 },
    posOffset: { x: 0, y: 0, z: 0 },
    scaleMul: 1,
  };
}
