// Consolidates asset diagnostics into one panel instead of scattered hint
// text. Everything here is either a value main.js already computed (bounding
// radius, normalizeScale, anchorInfo, PCA guess) passed in as-is, or a new
// read-only measurement (triangle count) that doesn't touch placement math.
export function countTriangles(root) {
  let count = 0;
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const geo = obj.geometry;
    if (geo.index) {
      count += geo.index.count / 3;
    } else if (geo.attributes.position) {
      count += geo.attributes.position.count / 3;
    }
  });
  return Math.round(count);
}

export function formatPreflightReport({
  triCount,
  boundingRadius,
  normalizeScale,
  hasAnchorNode,
  pcaGuess, // { axisLabel, confidence } or null
}) {
  const highPoly = triCount > 30000;
  const lines = [
    `Triangles: ${triCount.toLocaleString()}${highPoly ? "  ⚠ high — may affect fps" : ""}`,
    `Bounding radius: ${boundingRadius.toFixed(4)} → normalized ×${normalizeScale.toFixed(3)}`,
    `Anchor node: ${hasAnchorNode ? "found ✓ (precise placement)" : "not found (using axis/centering fallback)"}`,
  ];
  if (pcaGuess) {
    lines.push(
      `PCA-guessed wear axis: ${pcaGuess.axisLabel} (confidence ${(pcaGuess.confidence * 100).toFixed(0)}%)`
    );
  }
  return lines.join("\n");
}
