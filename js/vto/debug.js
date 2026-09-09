// Draws raw landmark points as dots directly on a 2D canvas overlay (in
// mirrored video space) and prints numeric metrics so misalignment can be
// described in numbers instead of "it looks a bit off in the screenshot".

let debugCtx = null;

export function initDebugCanvas(canvas) {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  window.addEventListener("resize", () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  });
  debugCtx = canvas.getContext("2d");
  return debugCtx;
}

/**
 * landmarks: array of {x,y,z[,visibility]} in normalized [0,1] MediaPipe space
 * highlightIndices: map of label -> landmark index, drawn in a distinct color
 */
export function drawLandmarkDots(canvas, landmarks, highlightIndices = {}) {
  if (!debugCtx) return;
  const { width, height } = canvas;
  debugCtx.clearRect(0, 0, width, height);
  if (!landmarks) return;

  const highlightSet = new Map(Object.entries(highlightIndices).map(([k, v]) => [v, k]));

  landmarks.forEach((lm, i) => {
    // mirror x to match the mirrored video
    const px = (1 - lm.x) * width;
    const py = lm.y * height;
    const isKey = highlightSet.has(i);
    debugCtx.beginPath();
    debugCtx.arc(px, py, isKey ? 6 : 2.5, 0, Math.PI * 2);
    debugCtx.fillStyle = isKey ? "#ff3b3b" : "rgba(0,255,150,0.6)";
    debugCtx.fill();
    if (isKey) {
      debugCtx.fillStyle = "#fff";
      debugCtx.font = "11px monospace";
      debugCtx.fillText(highlightSet.get(i), px + 8, py - 8);
    }
  });
}

/**
 * Draws a dashed line from the tracked anchor landmark (screen space) to
 * where the jewelry model actually ended up (projected from its world
 * position), labeled with the pixel distance between them. This turns an
 * abstract "pos error: 0.49" world-unit number into something immediately
 * visible: exactly how far off, and in which direction.
 */
export function drawOffsetLine(canvas, camera, targetWorldPos, meshWorldPos) {
  if (!debugCtx || !meshWorldPos || !targetWorldPos) return;
  const { width, height } = canvas;

  const projTarget = targetWorldPos.clone().project(camera);
  const projMesh = meshWorldPos.clone().project(camera);
  const tx = (projTarget.x * 0.5 + 0.5) * width;
  const ty = (-projTarget.y * 0.5 + 0.5) * height;
  const mx = (projMesh.x * 0.5 + 0.5) * width;
  const my = (-projMesh.y * 0.5 + 0.5) * height;

  debugCtx.save();
  debugCtx.beginPath();
  debugCtx.moveTo(tx, ty);
  debugCtx.lineTo(mx, my);
  debugCtx.strokeStyle = "#ffcc00";
  debugCtx.lineWidth = 2;
  debugCtx.setLineDash([5, 5]);
  debugCtx.stroke();

  debugCtx.beginPath();
  debugCtx.arc(mx, my, 5, 0, Math.PI * 2);
  debugCtx.fillStyle = "#ffcc00";
  debugCtx.fill();

  const pixelDist = Math.hypot(mx - tx, my - ty);
  debugCtx.font = "12px monospace";
  debugCtx.fillStyle = "#ffcc00";
  debugCtx.fillText(`${pixelDist.toFixed(0)}px offset`, (tx + mx) / 2 + 8, (ty + my) / 2 - 8);
  debugCtx.restore();
}
export function computeMetrics(label, targetLandmark, appliedTransform, worldTargetPos) {
  if (!targetLandmark || !appliedTransform) {
    return `${label}: not detected`;
  }
  const posErr = appliedTransform.position.distanceTo(worldTargetPos);
  const visibility =
    targetLandmark.visibility !== undefined ? targetLandmark.visibility.toFixed(2) : "n/a";
  return (
    `${label}\n` +
    `  target: (${targetLandmark.x.toFixed(3)}, ${targetLandmark.y.toFixed(3)})\n` +
    `  scale: ${appliedTransform.scale.toFixed(3)}\n` +
    `  pos error: ${posErr.toFixed(4)}\n` +
    `  landmark confidence: ${visibility}`
  );
}