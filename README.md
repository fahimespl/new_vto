# Jewelry Virtual Try-On — Starter

Web-based AR try-on for rings, bracelets, earrings, and necklaces using
Three.js (rendering) + MediaPipe Tasks Vision (hand/face/pose tracking).

## Why you can't just double-click index.html

Webcam access (`getUserMedia`) and ES module imports both require the page to
be served over `http://localhost` or `https://` — not `file://`. Any of these
work:

```bash
# Option 1: Python
cd jewelry-tryon
python3 -m http.server 8000

# Option 2: Node
npx serve .
```

Then open `http://localhost:8000` in Chrome or Edge (best WebGPU/WebGL +
getUserMedia support). Grant camera permission when prompted.

## Using your own models

Click "Load your .glb model" and pick a `.glb` export of your ring/bracelet/
necklace/earring asset. A few things matter a lot for tracking to look right:

- **Orientation & pivot**: export the model so its local +Y axis points along
  the "wearing direction" (e.g. a ring's axis through the finger hole) and its
  origin/pivot is at the center of the piece. If the model faces the wrong way
  once tracked, that's almost always a pivot/axis issue in your DCC tool
  (Blender: `Ctrl+A` apply rotation, set origin to geometry center, or origin
  to a specific vertex for rings).
- **Scale**: keep your GLB in real-world-ish units (meters). The code applies
  a uniform scale multiplier computed from hand/face landmark distances, but
  if your source model is e.g. 1000x too big/small you'll need to adjust the
  multipliers in `anchors.js` (the `* 1.3`, `* 2.6`, `* 0.5`, `* 0.9` factors).
- **File size**: compress with `gltf-transform` or Blender's glTF export
  compression (Draco) — large textures will hurt tracking frame rate since
  it's all running client-side.

## File map

- `index.html` — page shell, import map (Three.js + MediaPipe from CDN), UI
- `scene.js` — Three.js renderer/camera/lighting + the `screenToWorld()`
  function that maps MediaPipe's normalized landmark coords into 3D space
- `trackers.js` — loads the three MediaPipe models (hand/face/pose) and
  exposes landmark index constants
- `anchors.js` — the actual try-on logic: for each jewelry type, computes
  where the model should sit, how it should rotate, and how big it should be,
  from raw landmarks
- `main.js` — webcam capture, per-frame detection loop, applies transforms to
  the loaded model

## Tuning per jewelry type (this is where you'll spend most of your time)

Everything jewelry-specific lives in `anchors.js`. Each function returns
`{ position, quaternion, scale }`. If a ring/earring/necklace looks
offset, rotated wrong, or mis-scaled on your specific model, this is the file
to edit — the constants and landmark indices are commented inline.

### Known accuracy limits of this approach (be aware before demoing to stakeholders)

- **Depth is approximate.** MediaPipe's 2D landmarkers give relative depth,
  not metric depth, so scale/perspective can drift a bit as a hand moves
  toward/away from camera. Good enough for a try-on preview; not good enough
  for exact sizing.
- **Occlusion isn't handled.** A ring will render "through" fingers that
  cross in front of it. Fixing this properly needs a hand segmentation mask
  composited over the jewelry — doable as a next step with MediaPipe's
  `ImageSegmenter`, but adds real complexity.
- **Single hand/face/body only** in this starter (numHands is set to 2 for
  detection, but the code only reads `landmarks[0]`). Extending to two hands
  simultaneously (two rings) is a small change in `main.js`.
- **Lighting mismatch.** The jewelry is lit by fixed Three.js lights, not the
  room's actual lighting, so very reflective/metallic materials can look
  slightly "pasted on." An environment map (HDRI) sampled or approximated
  from the video would help — worth adding once the tracking itself feels
  right.

## Next steps once this feels solid

1. Swap in `ImageSegmenter` for hand occlusion masking (rings/bracelets)
2. Add a simple HDRI environment map for more realistic metal/gem reflections
3. Two-hand support for rings/bracelets
4. Snapshot/share button (capture canvas + video composite to an image)
5. If you outgrow browser performance, WebGPU renderer in Three.js (drop-in
   swap from WebGLRenderer) gives useful headroom
