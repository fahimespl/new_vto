// One Euro Filter (Casiez, Roussel, Vogel — 2012): an adaptive low-pass
// filter designed specifically for real-time human input signals like hand/
// face tracking. It smooths jitter when the signal is nearly still, and
// automatically loosens (reduces lag) when the signal is moving fast —
// which is exactly the "jitters when still, lags when moving" trade-off
// a naive fixed-smoothing approach can't solve well.
//
// Used in production by ARKit, MediaPipe's own reference apps, and most
// browser-based hand-tracking demos for this reason.

class LowPassFilter {
  constructor() {
    this.initialized = false;
    this.y = 0;
  }
  filter(value, alpha) {
    if (!this.initialized) {
      this.y = value;
      this.initialized = true;
      return value;
    }
    this.y = alpha * value + (1 - alpha) * this.y;
    return this.y;
  }
}

function smoothingFactor(te, cutoff) {
  const r = 2 * Math.PI * cutoff * te;
  return r / (r + 1);
}

/** Filters a single noisy scalar signal over time. */
export class OneEuroFilter {
  constructor({ minCutoff = 1.0, beta = 0.0, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xFilter = new LowPassFilter();
    this.dxFilter = new LowPassFilter();
    this.lastTime = null;
  }

  filter(value, timestampSeconds) {
    if (this.lastTime === null) {
      this.lastTime = timestampSeconds;
      this.xFilter.filter(value, 1);
      this.dxFilter.filter(0, 1);
      return value;
    }
    const te = Math.max(1e-6, timestampSeconds - this.lastTime);
    this.lastTime = timestampSeconds;

    const dx = (value - this.xFilter.y) / te;
    const edx = this.dxFilter.filter(dx, smoothingFactor(te, this.dCutoff));

    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.xFilter.filter(value, smoothingFactor(te, cutoff));
  }

  reset() {
    this.xFilter.initialized = false;
    this.dxFilter.initialized = false;
    this.lastTime = null;
  }
}

/** Applies an independent OneEuroFilter to each of x/y/z. */
export class Vector3Filter {
  constructor(opts) {
    this.fx = new OneEuroFilter(opts);
    this.fy = new OneEuroFilter(opts);
    this.fz = new OneEuroFilter(opts);
  }
  filter(vec3, t) {
    return {
      x: this.fx.filter(vec3.x, t),
      y: this.fy.filter(vec3.y, t),
      z: this.fz.filter(vec3.z, t),
    };
  }
  reset() {
    this.fx.reset();
    this.fy.reset();
    this.fz.reset();
  }
}

/**
 * Quaternions don't decompose into independent scalar channels the way
 * position does, so instead of OneEuroFilter-per-component (which can
 * produce invalid/uneven rotations), this smooths via slerp with a factor
 * that adapts to how fast the rotation is changing — same spirit as One
 * Euro, applied to the rotation manifold directly.
 */
export class QuaternionFilter {
  constructor({ minFactor = 0.15, maxFactor = 0.9 } = {}) {
    this.minFactor = minFactor;
    this.maxFactor = maxFactor;
    this.current = null;
  }
  filter(targetQuat) {
    if (!this.current) {
      this.current = targetQuat.clone();
      return this.current.clone();
    }
    // angle between current smoothed rotation and the new target
    const angle = this.current.angleTo(targetQuat);
    // small angle change -> smooth heavily (low factor); big jump -> snap fast
    const t = Math.min(1, angle / (Math.PI / 6)); // normalize against 30°
    const factor = this.minFactor + t * (this.maxFactor - this.minFactor);
    this.current.slerp(targetQuat, factor);
    return this.current.clone();
  }
  reset() {
    this.current = null;
  }
}
