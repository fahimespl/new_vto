#!/usr/bin/env node
/**
 * normalize.mjs — Tripo3D GLB post-processor for the jewelry VTO pipeline.
 *
 * Adds a precise "Anchor" node to earring and necklace GLBs so the VTO
 * places them with zero manual slider calibration on upload.
 *
 * EARRING  → Anchor at the top-center of the geometry
 *             (the stud post / hook tip where it enters the ear piercing).
 *             The VTO's earringTransform then drops this point downward by
 *             earlobeDropFactor to land on the actual earlobe — so "very top
 *             of the geometry" is exactly the right anchor target.
 *
 * NECKLACE → Anchor at the top-center of the geometry
 *             (the highest point of the chain / pendant, where it sits at
 *             the neck base). The VTO's necklaceTransform places this at the
 *             shoulder-midpoint + neckNudgeFactor offset.
 *
 * Usage:
 *   node normalize.mjs --type earring  input.glb
 *   node normalize.mjs --type necklace input.glb -o my_output.glb
 *   node normalize.mjs --type earring  --batch ./raw_exports/ --out ./processed/
 *
 * Setup (run once):
 *   npm install
 */

import fs from "fs";
import path from "path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

// ─── CLI parsing ─────────────────────────────────────────────────────────────

const args = process.argv.slice(2);

function getFlag(long, short) {
  for (const flag of [long, short].filter(Boolean)) {
    const i = args.indexOf(flag);
    if (i !== -1 && i + 1 < args.length) return args[i + 1];
  }
  return null;
}
function hasFlag(flag) { return args.includes(flag); }

const type      = getFlag("--type");
const outputArg = getFlag("--output", "-o");
const batchDir  = getFlag("--batch");
const outDir    = getFlag("--out");
const inputFile = args.find(a => !a.startsWith("-") && a.toLowerCase().endsWith(".glb"));

if (!type || !["earring", "necklace"].includes(type)) {
  console.error(
    "\nUsage:\n" +
    "  node normalize.mjs --type <earring|necklace>  input.glb  [-o output.glb]\n" +
    "  node normalize.mjs --type <earring|necklace>  --batch ./folder/  --out ./out/\n\n" +
    "Supported types: earring, necklace\n"
  );
  process.exit(1);
}

// ─── I/O setup ───────────────────────────────────────────────────────────────

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

// ─── Bounding-box helpers ─────────────────────────────────────────────────────
//
// These mirror the approach in batchCheckAssets.mjs: iterate every POSITION
// accessor across all mesh primitives. We also apply each node's local TRS
// matrix so the bounding box is in scene (world) space — important when
// Tripo3D exports the mesh under a child node with a non-identity transform.

/** Build a node → parent-node map for the whole document. */
function buildParentMap(document) {
  const map = new Map();
  document.getRoot().listNodes().forEach(node => {
    node.listChildren().forEach(child => map.set(child, node));
  });
  return map;
}

/** Column-major 4×4 identity. */
function identity4() {
  return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
}

/** Convert a glTF node's TRS into a column-major 4×4 matrix. */
function trsToMatrix(t, r, s) {
  const [tx, ty, tz] = t ?? [0, 0, 0];
  const [qx, qy, qz, qw] = r ?? [0, 0, 0, 1];
  const [sx, sy, sz] = s ?? [1, 1, 1];

  const x2 = qx+qx, y2 = qy+qy, z2 = qz+qz;
  const xx = qx*x2, xy = qx*y2, xz = qx*z2;
  const yy = qy*y2, yz = qy*z2, zz = qz*z2;
  const wx = qw*x2, wy = qw*y2, wz = qw*z2;

  // Column-major layout (glTF spec: column vectors)
  return [
    (1-(yy+zz))*sx, (xy+wz)*sx,        (xz-wy)*sx,        0,
    (xy-wz)*sy,      (1-(xx+zz))*sy,    (yz+wx)*sy,        0,
    (xz+wy)*sz,      (yz-wx)*sz,        (1-(xx+yy))*sz,    0,
    tx,              ty,                tz,                 1,
  ];
}

/** Multiply two column-major 4×4 matrices. */
function mul4(a, b) {
  const out = new Array(16).fill(0);
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 4; col++)
      for (let k  = 0; k  < 4; k++)
        out[col*4+row] += a[k*4+row] * b[col*4+k];
  return out;
}

/** Get the local TRS matrix of a node (uses explicit matrix if set). */
function localMatrix(node) {
  const m = node.getMatrix();
  if (m) return [...m];
  return trsToMatrix(node.getTranslation(), node.getRotation(), node.getScale());
}

/** Get the world matrix of a node by walking up to the scene root. */
function worldMatrix(node, parentMap) {
  const chain = [];
  let cur = node;
  while (cur) { chain.unshift(cur); cur = parentMap.get(cur) ?? null; }
  return chain.reduce((acc, n) => mul4(acc, localMatrix(n)), identity4());
}

/** Apply a column-major 4×4 matrix to a 3D point. */
function transformPt(m, [x, y, z]) {
  return [
    m[0]*x + m[4]*y + m[8]*z  + m[12],
    m[1]*x + m[5]*y + m[9]*z  + m[13],
    m[2]*x + m[6]*y + m[10]*z + m[14],
  ];
}

/**
 * Compute the axis-aligned bounding box of ALL mesh geometry in world space.
 * Returns { min: [x,y,z], max: [x,y,z] }.
 */
function boundingBox(document) {
  let minX=Infinity, minY=Infinity, minZ=Infinity;
  let maxX=-Infinity, maxY=-Infinity, maxZ=-Infinity;

  const parentMap = buildParentMap(document);

  document.getRoot().listNodes().forEach(node => {
    const mesh = node.getMesh();
    if (!mesh) return;
    const wm = worldMatrix(node, parentMap);

    mesh.listPrimitives().forEach(prim => {
      const pos = prim.getAttribute("POSITION");
      if (!pos) return;
      const tmp = [0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, tmp);
        const [wx, wy, wz] = transformPt(wm, tmp);
        if (wx < minX) minX = wx;  if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy;  if (wy > maxY) maxY = wy;
        if (wz < minZ) minZ = wz;  if (wz > maxZ) maxZ = wz;
      }
    });
  });

  if (!isFinite(minX)) throw new Error("No mesh geometry found in this GLB.");
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

// ─── Anchor position per jewelry type ────────────────────────────────────────

/**
 * Return [x, y, z] for the Anchor node given the bounding box.
 *
 * Both earrings and necklaces anchor at the TOP-CENTER of the geometry:
 *
 *  • Earring:  The stud post / hook tip sits at the very top of the model.
 *              earringTransform() then nudges DOWN by earlobeDropFactor to
 *              reach the actual earlobe — so top of geometry = correct target.
 *
 *  • Necklace: The highest point of the chain / pendant sits at the neck.
 *              necklaceTransform() offsets upward by neckNudgeFactor from the
 *              shoulder midpoint — so top of geometry = correct target.
 */
function anchorPosition(type, bb) {
  const cx = (bb.min[0] + bb.max[0]) / 2;
  const cz = (bb.min[2] + bb.max[2]) / 2;
  const topY = bb.max[1];
  // Both categories: top-center
  return [cx, topY, cz];
}

// ─── Core normalizer ──────────────────────────────────────────────────────────

async function normalizeGlb(inputPath, outputPath, type) {
  console.log(`\n  input : ${inputPath}`);
  console.log(`  output: ${outputPath}`);
  console.log(`  type  : ${type}`);

  const document = await io.read(inputPath);
  const root = document.getRoot();

  // Remove any pre-existing Anchor nodes so re-running is safe
  let removed = 0;
  root.listNodes().forEach(node => {
    if (/^anchor$/i.test(node.getName() ?? "")) { node.dispose(); removed++; }
  });
  if (removed) console.log(`  ↳ removed ${removed} existing Anchor node(s)`);

  // Compute world-space bounding box
  const bb = boundingBox(document);
  const [minX, minY, minZ] = bb.min;
  const [maxX, maxY, maxZ] = bb.max;
  console.log(`  bbox  : min [${bb.min.map(v=>v.toFixed(4)).join(", ")}]`);
  console.log(`          max [${bb.max.map(v=>v.toFixed(4)).join(", ")}]`);
  console.log(`          size [${(maxX-minX).toFixed(4)}, ${(maxY-minY).toFixed(4)}, ${(maxZ-minZ).toFixed(4)}]`);

  // Determine and log anchor position
  const anchorPos = anchorPosition(type, bb);
  console.log(`  anchor: [${anchorPos.map(v=>v.toFixed(4)).join(", ")}]  (top-center)`);

  // Create the Anchor node: identity rotation (+Y = up), no scale override
  const anchorNode = document.createNode("Anchor")
    .setTranslation(anchorPos)
    .setRotation([0, 0, 0, 1]);  // identity quaternion

  // Attach to every scene (Tripo3D GLBs typically have one)
  root.listScenes().forEach(scene => scene.addChild(anchorNode));

  // Write output GLB
  fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
  await io.write(outputPath, document);
  console.log(`  ✓ written`);
}

// ─── Entry point ─────────────────────────────────────────────────────────────

async function main() {
  console.log(`\n=== GLB Normalizer — type: ${type} ===`);

  if (batchDir) {
    // ── Batch mode ──────────────────────────────────────────────────────────
    if (!outDir) {
      console.error("--batch requires --out <directory>");
      process.exit(1);
    }
    const absIn  = path.resolve(batchDir);
    const absOut = path.resolve(outDir);
    if (!fs.existsSync(absIn)) {
      console.error(`Directory not found: ${absIn}`);
      process.exit(1);
    }
    const files = fs.readdirSync(absIn).filter(f => f.toLowerCase().endsWith(".glb"));
    if (files.length === 0) {
      console.warn(`No .glb files found in ${absIn}`);
      process.exit(0);
    }
    fs.mkdirSync(absOut, { recursive: true });

    let ok = 0, fail = 0;
    for (const file of files) {
      const inPath  = path.join(absIn, file);
      const outName = path.basename(file, path.extname(file)) + "_normalized.glb";
      const outPath = path.join(absOut, outName);
      try {
        await normalizeGlb(inPath, outPath, type);
        ok++;
      } catch (err) {
        console.error(`  ✗ FAILED: ${err.message}`);
        fail++;
      }
    }
    console.log(`\n✓ Batch done — ${ok} succeeded, ${fail} failed`);
    console.log(`  Processed files are in: ${absOut}\n`);

  } else {
    // ── Single file mode ────────────────────────────────────────────────────
    if (!inputFile) {
      console.error("No input .glb file specified.\n");
      console.error("Usage: node normalize.mjs --type earring input.glb [-o output.glb]");
      process.exit(1);
    }
    const inPath  = path.resolve(inputFile);
    const outPath = path.resolve(
      outputArg ?? inputFile.replace(/\.glb$/i, "_normalized.glb")
    );
    if (!fs.existsSync(inPath)) {
      console.error(`File not found: ${inPath}`);
      process.exit(1);
    }
    await normalizeGlb(inPath, outPath, type);
    console.log("\n✓ Done\n");
  }
}

main().catch(err => { console.error("\n✗ Fatal:", err.message); process.exit(1); });
