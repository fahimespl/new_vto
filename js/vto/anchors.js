// Barrel file — main.js imports from here so its import line never has to
// change. Each category's actual logic and tunable numbers live in their
// own file under anchors/, fully isolated from each other.
export { earringTransform, EARRING_CONFIG } from "./anchors/earring.js";
export { necklaceTransform, NECKLACE_CONFIG } from "./anchors/necklace.js";
export { ringTransform, RING_CONFIG } from "./anchors/ring.js";
export { braceletTransform, BRACELET_CONFIG } from "./anchors/bracelet.js";