// Read-only diagnostic: records the already-computed final mesh position
// each frame and reports how much it's wobbling (standard deviation over a
// rolling window). This never feeds back into placement — it only *observes*
// values that applyTransform already decided on.
export class JitterTracker {
  constructor(windowSize = 30) {
    this.windowSize = windowSize;
    this.buffer = [];
  }
  record(vec3) {
    this.buffer.push({ x: vec3.x, y: vec3.y, z: vec3.z });
    if (this.buffer.length > this.windowSize) this.buffer.shift();
  }
  stdDev() {
    const n = this.buffer.length;
    if (n < 2) return 0;
    const mean = { x: 0, y: 0, z: 0 };
    this.buffer.forEach((p) => {
      mean.x += p.x;
      mean.y += p.y;
      mean.z += p.z;
    });
    mean.x /= n;
    mean.y /= n;
    mean.z /= n;
    let sumSq = 0;
    this.buffer.forEach((p) => {
      const dx = p.x - mean.x, dy = p.y - mean.y, dz = p.z - mean.z;
      sumSq += dx * dx + dy * dy + dz * dz;
    });
    return Math.sqrt(sumSq / n);
  }
  reset() {
    this.buffer = [];
  }
}
