// Batch asset checker — run this BEFORE opening the browser tool, over a
// whole folder of .glb files, to triage which assets need attention before
// testing them one-by-one live.
//
// Setup (once):
//   npm install @gltf-transform/core
//
// Usage:
//   node batchCheckAssets.mjs <folder-of-glbs> [output.csv]
//
// This is completely standalone — it does not import or affect anything in
// the browser app (main.js, anchors/, etc). It re-implements the same PCA
// "thin axis" idea from pcaAxis.js and the same Anchor-node search from
// main.js, using @gltf-transform/core to read files headlessly (no browser/
// WebGL needed).

import fs from "fs";
import path from "path";
import { NodeIO } from "@gltf-transform/core";

const folder = process.argv[2];
const outCsv = process.argv[3] || "asset-report.csv";

if (!folder) {
  console.error("Usage: node batchCheckAssets.mjs <folder-of-glbs> [output.csv]");
  process.exit(1);
}

const io = new NodeIO();

// --- PCA "thin axis" estimator, using a Jacobi eigenvalue solver (robust
// for symmetric/degenerate shapes like a ring — a power-iteration approach
// tried here first had a real bug: seeded with a fixed vector, it could
// land exactly orthogonal to the true dominant axis for symmetric shapes,
// converging to the wrong answer with 0% confidence. Confirmed via a
// synthetic washer-shaped test file before shipping this version.) ---
function symmetricEigen3x3(matrix, maxIter = 100, tol = 1e-12) {
  const a = [[...matrix[0]], [...matrix[1]], [...matrix[2]]];
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const offDiagNorm = () => Math.sqrt(a[0][1] ** 2 + a[0][2] ** 2 + a[1][2] ** 2);

  for (let iter = 0; iter < maxIter; iter++) {
    if (offDiagNorm() < tol) break;
    let p = 0, q = 1, maxVal = Math.abs(a[0][1]);
    if (Math.abs(a[0][2]) > maxVal) { p = 0; q = 2; maxVal = Math.abs(a[0][2]); }
    if (Math.abs(a[1][2]) > maxVal) { p = 1; q = 2; maxVal = Math.abs(a[1][2]); }
    if (maxVal < tol) break;

    const app = a[p][p], aqq = a[q][q], apq = a[p][q];
    const phi = 0.5 * Math.atan2(2 * apq, aqq - app);
    const c = Math.cos(phi), s = Math.sin(phi);
    const newApp = c * c * app - 2 * s * c * apq + s * s * aqq;
    const newAqq = s * s * app + 2 * s * c * apq + c * c * aqq;
    a[p][p] = newApp; a[q][q] = newAqq; a[p][q] = 0; a[q][p] = 0;

    for (let i = 0; i < 3; i++) {
      if (i !== p && i !== q) {
        const aip = a[i][p], aiq = a[i][q];
        a[i][p] = c * aip - s * aiq; a[p][i] = a[i][p];
        a[i][q] = s * aip + c * aiq; a[q][i] = a[i][q];
      }
    }
    for (let i = 0; i < 3; i++) {
      const vip = v[i][p], viq = v[i][q];
      v[i][p] = c * vip - s * viq;
      v[i][q] = s * vip + c * viq;
    }
  }

  return {
    eigenvalues: [a[0][0], a[1][1], a[2][2]],
    eigenvectors: [
      [v[0][0], v[1][0], v[2][0]],
      [v[0][1], v[1][1], v[2][1]],
      [v[0][2], v[1][2], v[2][2]],
    ],
  };
}

function estimateThinAxis(positions) {
  const n = positions.length / 3;
  if (n < 8) return null;

  let mx = 0, my = 0, mz = 0;
  for (let i = 0; i < n; i++) {
    mx += positions[i * 3]; my += positions[i * 3 + 1]; mz += positions[i * 3 + 2];
  }
  mx /= n; my /= n; mz /= n;

  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  for (let i = 0; i < n; i++) {
    const dx = positions[i * 3] - mx, dy = positions[i * 3 + 1] - my, dz = positions[i * 3 + 2] - mz;
    xx += dx * dx; xy += dx * dy; xz += dx * dz;
    yy += dy * dy; yz += dy * dz; zz += dz * dz;
  }
  xx /= n; xy /= n; xz /= n; yy /= n; yz /= n; zz /= n;
  const cov = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]];

  const { eigenvalues, eigenvectors } = symmetricEigen3x3(cov);
  const order = [0, 1, 2].sort((i, j) => eigenvalues[i] - eigenvalues[j]);
  const [smallIdx, midIdx] = order;
  const lambdaSmall = eigenvalues[smallIdx];
  const lambdaMid = eigenvalues[midIdx];
  const v3 = eigenvectors[smallIdx];
  const confidence = lambdaMid > 1e-9 ? Math.max(0, 1 - lambdaSmall / lambdaMid) : 0;

  const candidates = [
    ["+X", [1, 0, 0]], ["-X", [-1, 0, 0]],
    ["+Y", [0, 1, 0]], ["-Y", [0, -1, 0]],
    ["+Z", [0, 0, 1]], ["-Z", [0, 0, -1]],
  ];
  let best = candidates[0], bestDot = -Infinity;
  candidates.forEach(([label, vec]) => {
    const d = vec[0] * v3[0] + vec[1] * v3[1] + vec[2] * v3[2];
    if (d > bestDot) { bestDot = d; best = [label, vec]; }
  });
  return { axisLabel: best[0], confidence };
}

async function checkFile(filePath) {
  const doc = await io.read(filePath);
  const root = doc.getRoot();

  let hasAnchor = false;
  root.listNodes().forEach((node) => {
    if (/anchor/i.test(node.getName() || "")) hasAnchor = true;
  });

  let triCount = 0;
  const allPositions = [];
  root.listMeshes().forEach((mesh) => {
    mesh.listPrimitives().forEach((prim) => {
      const posAccessor = prim.getAttribute("POSITION");
      if (!posAccessor) return;
      allPositions.push(posAccessor.getArray());
      const indices = prim.getIndices();
      triCount += indices ? indices.getCount() / 3 : posAccessor.getCount() / 3;
    });
  });

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const combined = [];
  allPositions.forEach((arr) => {
    for (let i = 0; i < arr.length; i += 3) {
      const x = arr[i], y = arr[i + 1], z = arr[i + 2];
      combined.push(x, y, z);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
  });
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
  let maxR = 0;
  for (let i = 0; i < combined.length; i += 3) {
    const dx = combined[i] - cx, dy = combined[i + 1] - cy, dz = combined[i + 2] - cz;
    const r = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (r > maxR) maxR = r;
  }

  const pca = combined.length >= 24 ? estimateThinAxis(combined) : null;

  return {
    file: path.basename(filePath),
    triCount: Math.round(triCount),
    boundingRadius: maxR,
    hasAnchorNode: hasAnchor,
    pcaAxis: pca ? pca.axisLabel : "n/a",
    pcaConfidence: pca ? (pca.confidence * 100).toFixed(0) + "%" : "n/a",
    highPolyWarning: triCount > 30000,
  };
}

async function main() {
  const files = fs.readdirSync(folder).filter((f) => f.toLowerCase().endsWith(".glb"));
  if (files.length === 0) {
    console.error(`No .glb files found in ${folder}`);
    process.exit(1);
  }

  const rows = [];
  for (const f of files) {
    try {
      const result = await checkFile(path.join(folder, f));
      rows.push(result);
      console.log(
        `✓ ${result.file} — tris: ${result.triCount}, radius: ${result.boundingRadius.toFixed(4)}, ` +
        `anchor: ${result.hasAnchorNode ? "yes" : "no"}, PCA axis: ${result.pcaAxis} (${result.pcaConfidence})` +
        `${result.highPolyWarning ? "  ⚠ HIGH POLY" : ""}`
      );
    } catch (err) {
      console.error(`✗ ${f} — failed to read: ${err.message}`);
    }
  }

  const header = "file,triCount,boundingRadius,hasAnchorNode,pcaAxis,pcaConfidence,highPolyWarning\n";
  const csvRows = rows
    .map((r) => `${r.file},${r.triCount},${r.boundingRadius.toFixed(4)},${r.hasAnchorNode},${r.pcaAxis},${r.pcaConfidence},${r.highPolyWarning}`)
    .join("\n");
  fs.writeFileSync(outCsv, header + csvRows);
  console.log(`\nReport written to ${outCsv}`);
}

main();
