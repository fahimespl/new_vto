// Read-only diagnostic: counts how long detection has been continuously
// missing, so "not detected" can become "lost tracking for 1.2s" — useful
// for telling a brief camera glitch apart from the hand genuinely leaving
// frame. Purely observational; doesn't influence detection or placement.
export class TrackingLossTimer {
  constructor() {
    this.lostSince = null;
  }
  update(detected) {
    const now = performance.now();
    if (detected) {
      this.lostSince = null;
      return 0;
    }
    if (this.lostSince === null) this.lostSince = now;
    return (now - this.lostSince) / 1000;
  }
}
