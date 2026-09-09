# Jewelry Virtual Try-On (VTO) — Complete User & Developer Guide

A web-based Augmented Reality (AR) Virtual Try-On application for fine jewelry (Earrings & Necklaces), powered by **Three.js** and **Google MediaPipe Tasks Vision**.

---

## 📋 Table of Contents
1. [Quick Start — Running the Project](#1-quick-start--running-the-project)
2. [Application Architecture](#2-application-architecture)
3. [Using the Virtual Try-On Interface](#3-using-the-virtual-try-on-interface)
4. [Managing Jewelry Items](#4-managing-jewelry-items)
5. [3D Asset Preparation & Normalization Pipeline](#5-3d-asset-preparation--normalization-pipeline)
6. [Tuning & Calibration](#6-tuning--calibration)
7. [Troubleshooting & FAQs](#7-troubleshooting--faqs)

---

## 1. Quick Start — Running the Project

Webcam access (`getUserMedia`) and JavaScript ES module imports require the web page to be served over **`http://localhost`** or **`https://`** (it cannot run by opening the HTML file directly as `file://`).

### Option A: Python (Recommended)
```bash
# In the project root directory:
python -m http.server 8000
```

### Option B: Node.js (npx serve)
```bash
npx -y serve . -l 8000
```

### Option C: VS Code / IDE Live Server Extension
Right-click `index.html` or `tryon.html` and select **"Open with Live Server"**.

---

### Accessing the Web App
- **Landing Page**: [`http://localhost:8000/`](http://localhost:8000/) — Explore features, technology stack, and jewelry categories.
- **Virtual Try-On App**: [`http://localhost:8000/tryon.html`](http://localhost:8000/tryon.html) — Direct webcam AR try-on studio.
  - Deep-link to Earrings: [`http://localhost:8000/tryon.html?cat=earring`](http://localhost:8000/tryon.html?cat=earring)
  - Deep-link to Necklaces: [`http://localhost:8000/tryon.html?cat=necklace`](http://localhost:8000/tryon.html?cat=necklace)

> 💡 **Browser Recommendation**: Use **Google Chrome** or **Microsoft Edge** for optimal WebGL rendering, WebAssembly (Wasm) execution, and camera frame rates.

---

## 2. Application Architecture

```
New_VTO/
├── index.html               # Luxury landing page with category deep-links
├── tryon.html               # Main AR Virtual Try-On application interface
├── catalog.json             # Pre-configured catalog of jewelry products
├── css/
│   └── tryon.css            # Dark glassmorphic design system for VTO interface
├── js/
│   ├── landing.js           # Scroll animations & landing navigation
│   └── vto/
│       ├── main.js          # Core controller (webcam loop, UI state, rendering)
│       ├── scene.js         # Three.js scene, camera, studio lighting & screenToWorld mapper
│       ├── trackers.js      # MediaPipe FaceLandmarker (478 pts) & PoseLandmarker (33 pts)
│       ├── anchors/
│       │   ├── earring.js   # 3D transforms for Left & Right earlobes
│       │   └── necklace.js  # 3D transforms for shoulder midpoint & neck base
│       ├── oneEuroFilter.js # 1€ adaptive low-pass filter (eliminates jitter)
│       ├── jitterTracker.js # Real-time tracking noise diagnostic
│       ├── poseGuidance.js  # Live positioning feedback (distance, tilt, visibility)
│       ├── preflight.js     # 3D GLB inspection (geometry, anchor detection, polycount)
│       ├── thumbGen.js      # Client-side 3D thumbnail renderer for uploaded models
│       ├── calibration.js   # Persistent per-asset fine-tuning storage (localStorage)
│       └── debug.js         # 2D landmark overlay and metrics visualizer
├── tools/
│   ├── normalize.mjs        # Asset pre-processor (adds Anchor node to GLBs)
│   ├── batchCheckAssets.mjs # Asset validation utility (checks scale, anchor, triangles)
│   └── package.json         # Tooling dependencies (@gltf-transform)
└── assets/
    ├── earrings/            # Default earring .glb files
    ├── necklaces/           # Default necklace .glb files
    └── thumbs/              # Preview thumbnail images
```

---

## 3. Using the Virtual Try-On Interface

### 3.1 Camera Permission & Initial Load
1. Open [`http://localhost:8000/tryon.html`](http://localhost:8000/tryon.html).
2. Allow webcam permission when prompted by your browser.
3. The app initializes the Three.js rendering canvas over the mirrored video stream and loads MediaPipe vision models via CDN.

### 3.2 Category Selection
- **Earrings Tab**:
  - Uses **MediaPipe FaceLandmarker** (478 3D landmarks).
  - Automatically duplicates the model to render on **both left and right earlobes**.
  - Tracks head rotation pitch, yaw, and roll using the facial transformation matrix.
- **Necklace Tab**:
  - Uses **MediaPipe PoseLandmarker** (33 body landmarks).
  - Anchors the piece at the midpoint between left and right shoulders, nudged upward to the base of the neck.

### 3.3 Real-Time Pose Guidance
The live pill at the top of the screen provides continuous feedback:
- **"Position looks good"** (Green): Face/shoulders well-centered and aligned.
- **"Move closer" / "Step back"** (Amber): Camera distance warning.
- **"Turn face toward camera"**: Alerts if head tilt is too steep for accurate tracking.
- **"Keep shoulders in view"**: Prompts to keep both shoulders visible when trying on necklaces.

### 3.4 Fine-Tuning & Calibration Sliders
Open the **Fine-Tune Placement** accordion in the sidebar to adjust the 3D model relative to your face/neck:
- **PX / PY / PZ**: Offset along the X (horizontal), Y (vertical), and Z (depth) axes.
- **RX / RY / RZ**: Rotate model around the X (pitch), Y (yaw), and Z (roll) axes.
- **SC**: Scale multiplier (0.1× to 3.0×).
- **✓ Approve & Save**: Persists the calibration for this specific 3D model in your browser's `localStorage`.
- **Reset**: Reverts adjustments back to default values.

### 3.5 Debug Mode
Check the **Debug overlay** switch in the sidebar to view:
- 2D landmark dots (eyes, ears, shoulders, neck base).
- Live performance metrics (FPS, render time, inference time).
- Jitter stability readout (noise variance).

---

## 4. Managing Jewelry Items & In-Browser Normalization

### 4.1 Adding Custom 3D Models (with Automatic Point 5 Normalization)
You can upload and normalize any 3D jewelry piece directly inside your browser without running any terminal commands:
1. Click **`Add 3D Item`** in the top sidebar action strip.
2. Enter the **Product Name** and choose **Earrings** or **Necklace**.
3. Select your raw `.glb` / `.gltf` 3D file.
4. **Point 5 In-Browser Normalization**:
   - The browser automatically analyzes the 3D mesh geometry, computes the top-center bounding coordinate, and **physically injects an `Anchor` node** into the 3D model.
   - *(Optional)* Check **"Also download normalized file (`_normalized.glb`)"** to automatically save the processed GLB to your computer.
5. *(Optional)* Upload a custom thumbnail image. If omitted, the app will automatically **generate a clean 3D preview thumbnail** using an off-screen renderer.
6. Click **Add & Apply Live**. The normalized model is rendered live on your webcam feed and persisted in browser storage (`localStorage`).

### 4.2 Standalone Web Normalizer Tool (`GLB Tool` Button)
If you just want to normalize a 3D model and download the `_normalized.glb` file without saving it to your catalog:
1. Click **`GLB Tool`** in the top sidebar action strip.
2. Choose **Earrings** (stud post/hook top) or **Necklace** (chain top).
3. Drop your raw Tripo3D or Blender `.glb` file.
4. View the instant geometry analysis: **Bounding dimensions (W × H × D)**, **Anchor [X, Y, Z]**, **Triangle count**, and **File size**.
5. Click **"Normalize & Download .GLB"** — the browser will immediately download `[model]_normalized.glb` ready for production.

### 4.3 Downloading Normalized GLB from Any Product Card
- Hover over any item in your catalog grid:
  - Click **Download (⬇)** to immediately export and download the normalized `.glb` file.
  - Click **Edit (Pencil)** to update properties or download the normalized model from the edit modal.
  - Click **Delete (Trash)** to remove custom items.

### 4.4 Adding Permanent Items to `catalog.json`
To include standard items in the codebase permanently:
1. Save the normalized `.glb` file to `assets/earrings/` or `assets/necklaces/`.
2. *(Optional)* Add a thumbnail image to `assets/thumbs/`.
3. Edit `catalog.json`:
```json
{
  "earrings": [
    {
      "id": "gold-hoop-01",
      "name": "Classic Gold Hoops",
      "glb": "./assets/earrings/gold_hoop_normalized.glb",
      "thumb": "./assets/thumbs/gold_hoop.webp"
    }
  ],
  "necklaces": [
    {
      "id": "diamond-pendant-01",
      "name": "Diamond Solitaire Pendant",
      "glb": "./assets/necklaces/diamond_pendant_normalized.glb",
      "thumb": "./assets/thumbs/diamond_pendant.webp"
    }
  ]
}
```

---

## 5. Offline CLI Normalization Pipeline (`tools/normalize.mjs`)

While normalization is now available directly in the web UI, you can also run batch processing from the terminal for entire folders of assets:

### Step 1: Install Pipeline Tools (Terminal)
```bash
cd tools
npm install
cd ..
```

### Step 2: Normalize GLB Asset via CLI
```bash
# Normalize an Earring
node tools/normalize.mjs --type earring path/to/raw_earring.glb -o assets/earrings/earring_normalized.glb

# Normalize a Necklace
node tools/normalize.mjs --type necklace path/to/raw_necklace.glb -o assets/necklaces/necklace_normalized.glb

# Batch normalize an entire folder:
node tools/normalize.mjs --type earring --batch ./raw_earrings/ --out ./assets/earrings/
```

### How the Anchor Node Works (Web & CLI)
| Jewelry Type | Anchor Location | VTO Placement Logic |
| :--- | :--- | :--- |
| **Earrings** | **Top-Center** of geometry bounding box | Matches the stud post or hook entry point; drops down by `earlobeDropFactor` onto the earlobe. |
| **Necklaces** | **Top-Center** of geometry bounding box | Matches the highest point of the chain; places at shoulder midpoint with `neckNudgeFactor` upward offset. |

### Step 3: Batch Validate Assets
Check if your GLBs are properly normalized and optimized:
```bash
node tools/batchCheckAssets.mjs ./assets/earrings/
```

---

## 6. Tuning & Calibration

If a specific jewelry style (e.g., long dangling chandelier earrings or deep V-necklaces) requires default algorithm adjustments, you can edit the configuration constants:

- **Earring Defaults** (`js/vto/anchors/earring.js`):
  - `scaleMultiplier`: Base scale factor proportional to inter-eye distance (default: `0.5`).
  - `earlobeDropFactor`: Downward offset along head tilt axis from ear landmark to earlobe (default: `0.35`).

- **Necklace Defaults** (`js/vto/anchors/necklace.js`):
  - `neckNudgeFactor`: Upward nudge from shoulder midpoint to neck base (default: `0.12`).
  - `scaleMultiplier`: Scale factor proportional to shoulder width (default: `0.5`).

- **Jitter Filtering** (`js/vto/oneEuroFilter.js`):
  - Uses the **1€ (One Euro) Filter** with `minCutoff: 1.0` and `beta: 0.05` to provide smooth, responsive, jitter-free tracking.

---

## 7. Troubleshooting & FAQs

| Issue | Cause | Solution |
| :--- | :--- | :--- |
| **Camera not starting / Permission denied** | Browser blocked camera access or page not served over `http://localhost`/`https://` | Click the lock icon in the browser address bar, set Camera to **Allow**, and ensure you are using `http://localhost:8000` (not `file://`). |
| **Model appears upside down or facing sideways** | Exported with incorrect local axes from DCC tool | Use the **RX/RY/RZ** rotation sliders in the calibration panel, or re-export from Blender with +Y up and +Z forward. |
| **Model is too large or too small** | Model units exported in millimeters/centimeters instead of meters | Adjust the **SC** scale slider in the fine-tune panel, or run `normalize.mjs` to auto-detect dimensions. |
| **Earrings sit too high up on the ear** | Earring hook top wasn't aligned | Increase `earlobeDropFactor` in `earring.js` or adjust the **PY** offset slider downwards and click **Approve & Save**. |
| **Necklace disappears when moving** | Shoulders went out of camera frame | Ensure upper torso is visible in the camera frame for pose landmark tracking. |
| **Performance is sluggish / Low FPS** | GLB has too many polygons (>100k triangles) or uncompressed 4K textures | Compress textures (WebP/JPG) and use Draco mesh compression with `gltf-transform`. |

---

## 8. Summary of Useful Commands

```bash
# Start Web Server (Python)
python -m http.server 8000

# Start Web Server (Node)
npx -y serve . -l 8000

# Normalize Earring GLB
node tools/normalize.mjs --type earring input.glb -o output_normalized.glb

# Normalize Necklace GLB
node tools/necklace.mjs --type necklace input.glb -o output_normalized.glb

# Batch Validate 3D Models
node tools/batchCheckAssets.mjs ./assets/
```
