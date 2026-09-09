# Asset Pipeline — Tripo3D → VTO

Step-by-step guide for generating jewelry assets with Tripo3D,
post-processing them with the normalizer, and uploading to the VTO.

---

## One-time setup

Run this **once** in the project folder:

```bash
npm install
```

This installs `@gltf-transform/core` and `@gltf-transform/extensions`
(~2 MB, pure JavaScript, no Blender required).

---

## Step 1 — Generate in Tripo3D

1. Upload your 2D jewelry photo to [Tripo3D](https://www.tripo3d.ai/)
2. Generate the 3D model
3. Download as **GLB** format
4. Drop the downloaded file into a folder, e.g. `tripo_exports/`

> **Tip**: Name files to reflect what they are, e.g.
> `gold_hoop_earring.glb`, `diamond_pendant_necklace.glb`

---

## Step 2 — Normalize (add Anchor node)

Run the normalizer for each asset. Choose the command for your jewelry type:

### Earrings

```bash
# Single file
node normalize.mjs --type earring tripo_exports/gold_hoop_earring.glb

# With explicit output path
node normalize.mjs --type earring tripo_exports/gold_hoop.glb -o processed/gold_hoop.glb

# Batch — normalize an entire folder at once
node normalize.mjs --type earring --batch ./tripo_exports/ --out ./processed/
```

### Necklaces

```bash
# Single file
node normalize.mjs --type necklace tripo_exports/diamond_pendant.glb

# Batch
node normalize.mjs --type necklace --batch ./tripo_exports/ --out ./processed/
```

The script prints a log like:

```
=== GLB Normalizer — type: earring ===

  input : tripo_exports/gold_hoop.glb
  output: gold_hoop_normalized.glb
  type  : earring
  bbox  : min [-0.0312, -0.0489, -0.0301]
          max [ 0.0312,  0.0501,  0.0301]
          size [0.0624, 0.0990, 0.0602]
  anchor: [0.0000, 0.0501, 0.0000]  (top-center)
  ✓ written

✓ Done
```

---

## Step 3 — Upload to VTO

1. Open the VTO in your browser (`http://localhost:8000` or your hosted URL)
2. Select **Earrings** or **Necklace** from the dropdown
3. Click **Load your .glb model** → pick the `_normalized.glb` file
4. The preflight report should show:
   ```
   Anchor node: found ✓ (precise placement)
   ```
5. The jewelry should appear in the correct position immediately

> **If it's slightly off**: Use the fine-tune sliders (RX/RY/RZ, PX/PY/PZ, SC),
> click **✓ Approve & save** — next time you load the same file it applies automatically.

---

## How the Anchor works

The normalizer adds an empty node named `Anchor` at the **top-center** of the
geometry's bounding box.

| Type | Why top-center |
|------|---------------|
| **Earring** | The stud post / hook tip sits at the very top of the model. The VTO then drops this point down by `earlobeDropFactor` to reach the earlobe. |
| **Necklace** | The highest point of the chain / pendant sits at the neck base. The VTO places this at the shoulder midpoint + `neckNudgeFactor` offset. |

The VTO's `extractAnchorInfo()` in `main.js` detects this node automatically —
no code changes needed.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|-------------|-----|
| `Anchor node: not found` in preflight | Normalizer wasn't run, or wrong file loaded | Run `normalize.mjs` and load the `_normalized.glb` output |
| Earring appears below earlobe | Model's geometry extends too far below the hook | Increase `earlobeDropFactor` in `anchors/earring.js` OR use PY slider |
| Necklace sits too high/low | `neckNudgeFactor` needs tuning for this style | Adjust PY slider, save calibration |
| Model is invisible / off-screen | Tripo3D exported at extreme scale (e.g. 1000 units) | Check SC slider; the preflight report shows `normalized ×…` — if this multiplier is very large or small, the model's bounding radius is unusual |
| Script error: `No mesh geometry found` | GLB has no mesh nodes (only cameras/lights) | Download the GLB again from Tripo3D; try a different export option |

---

## Re-running the normalizer

It is **safe to re-run** on an already-normalized file — the script removes
any existing `Anchor` node before adding a fresh one, so you won't get
duplicate anchors.

---

## Batch workflow example

If you're processing a week's worth of Tripo3D exports all at once:

```bash
# Earrings folder
node normalize.mjs --type earring  --batch ./raw/earrings/ --out ./ready/earrings/

# Necklaces folder
node normalize.mjs --type necklace --batch ./raw/necklaces/ --out ./ready/necklaces/
```

Output files are named `<original_name>_normalized.glb` in the `--out` directory.
