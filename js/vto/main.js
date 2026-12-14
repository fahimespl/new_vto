import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { createOverlayScene } from "./scene.js?v=4";
import { initTrackers, FACE, POSE, HAND } from "./trackers.js?v=4";
import { initDebugCanvas, drawLandmarkDots, drawOffsetLine, computeMetrics } from "./debug.js?v=2";
import { POSE_GUIDES, evaluateFacePose, evaluatePosePose } from "./poseGuidance.js?v=3";
import { Vector3Filter, QuaternionFilter, OneEuroFilter } from "./oneEuroFilter.js?v=2";
import { JitterTracker } from "./jitterTracker.js";
import { TrackingLossTimer } from "./trackingLoss.js";
import { countTriangles, formatPreflightReport } from "./preflight.js";
import { earringTransform, necklaceTransform, ringTransform, braceletTransform } from "./anchors.js?v=5";
import { generateThumbnailFromModel } from "./thumbGen.js";
import {
  normalizeSceneInPlace,
  exportSceneToGlbBlob,
  downloadBlob,
  normalizeAndExportModel,
} from "./normalizer.js";
import {
  loadCalibration,
  saveCalibration,
  clearCalibration,
  defaultCalibration,
} from "./calibration.js?v=4";
import { JewelryPhysicsManager } from "./physics.js";
import { 
  TryOnHistoryManager, 
  SkinToneAnalyzer, 
  MultiHandManager,
  VTOAnalytics 
} from "./advancedFeatures.js";
import { 
  PerformanceMonitor, 
  AdaptiveQualityManager,
  MobileOptimizer,
  MemoryManager 
} from "./performance.js";

// ─── DOM refs ────────────────────────────────────────────────────────────────

const video           = document.getElementById("video");
const canvas          = document.getElementById("output");
const debugCanvas     = document.getElementById("debug2d");
const metricsEl       = document.getElementById("metrics");
const stabilityReadout= document.getElementById("stabilityReadout");
const preflightReport = document.getElementById("preflightReport");
const debugToggle     = document.getElementById("debugToggle");
const hint            = document.getElementById("hint");
const status          = document.getElementById("status");
const poseLiveStatus  = document.getElementById("poseLiveStatus");
const poseGuideTitle  = document.getElementById("poseGuideTitle");
const poseGuideSteps  = document.getElementById("poseGuideSteps");
const modelFileInput  = document.getElementById("modelFile");
const openBtn         = document.getElementById("openBtn");
const closeBtn        = document.getElementById("closeBtn");
const sidebar         = document.getElementById("sidebar");
const searchInput     = document.getElementById("searchInput");
const productGrid     = document.getElementById("productGrid");
const vtoToast        = document.getElementById("vtoToast");

// Upload modal refs
const uploadModal        = document.getElementById("uploadModal");
const openUploadModalBtn = document.getElementById("openUploadModalBtn");
const closeUploadModalBtn= document.getElementById("closeUploadModalBtn");
const cancelUploadModalBtn= document.getElementById("cancelUploadModalBtn");
const uploadJewelryForm  = document.getElementById("uploadJewelryForm");
const jewelNameInput     = document.getElementById("jewelName");
const jewelGlbFileInput  = document.getElementById("jewelGlbFile");
const jewelThumbFileInput= document.getElementById("jewelThumbFile");
const glbDropzoneText    = document.getElementById("glbDropzoneText");
const thumbDropzoneText  = document.getElementById("thumbDropzoneText");
const thumbPreviewImg    = document.getElementById("thumbPreviewImg");
const radioEarringLabel  = document.getElementById("radioEarringLabel");
const radioNecklaceLabel = document.getElementById("radioNecklaceLabel");
const radioRingLabel     = document.getElementById("radioRingLabel");
const radioBraceletLabel = document.getElementById("radioBraceletLabel");
const submitUploadModalBtn = document.getElementById("submitUploadModalBtn");

// Edit modal refs
const editModal          = document.getElementById("editModal");
const closeEditModalBtn  = document.getElementById("closeEditModalBtn");
const cancelEditModalBtn = document.getElementById("cancelEditModalBtn");
const editJewelryForm    = document.getElementById("editJewelryForm");
const editJewelIdInput   = document.getElementById("editJewelId");
const editJewelNameInput = document.getElementById("editJewelName");
const editJewelGlbFile   = document.getElementById("editJewelGlbFile");
const editJewelThumbFile = document.getElementById("editJewelThumbFile");
const editThumbPreviewImg= document.getElementById("editThumbPreviewImg");
const editThumbDropzoneText = document.getElementById("editThumbDropzoneText");
const editGlbDropzoneText   = document.getElementById("editGlbDropzoneText");
const editRadioEarringLabel = document.getElementById("editRadioEarringLabel");
const editRadioNecklaceLabel= document.getElementById("editRadioNecklaceLabel");
const editRadioRingLabel    = document.getElementById("editRadioRingLabel");
const editRadioBraceletLabel= document.getElementById("editRadioBraceletLabel");
const submitEditModalBtn = document.getElementById("submitEditModalBtn");
const downloadEditNormalizedBtn = document.getElementById("downloadEditNormalizedBtn");

// Standalone Normalizer Tool refs
const normalizerModal        = document.getElementById("normalizerModal");
const openNormalizerModalBtn = document.getElementById("openNormalizerModalBtn");
const closeNormalizerModalBtn= document.getElementById("closeNormalizerModalBtn");
const cancelNormalizerModalBtn= document.getElementById("cancelNormalizerModalBtn");
const normGlbFileInput       = document.getElementById("normGlbFileInput");
const normDropzoneText       = document.getElementById("normDropzoneText");
const normReportCard         = document.getElementById("normReportCard");
const normReportGrid         = document.getElementById("normReportGrid");
const executeNormDownloadBtn = document.getElementById("executeNormDownloadBtn");
const normRadioEarringLabel  = document.getElementById("normRadioEarringLabel");
const normRadioNecklaceLabel = document.getElementById("normRadioNecklaceLabel");
const normRadioRingLabel     = document.getElementById("normRadioRingLabel");
const normRadioBraceletLabel = document.getElementById("normRadioBraceletLabel");

// PHASE 1.4 & 5.4: Screenshot capture button
const captureScreenshotBtn = document.getElementById("captureScreenshotBtn");

// ─── Sidebar toggle ───────────────────────────────────────────────────────────

openBtn.addEventListener("click", () => {
  sidebar.classList.remove("collapsed");
  openBtn.classList.remove("visible");
});
closeBtn.addEventListener("click", () => {
  sidebar.classList.add("collapsed");
  openBtn.classList.add("visible");
});

// ─── Calibration collapsible ──────────────────────────────────────────────────

const calibHeader = document.getElementById("calibHeader");
const calibBody   = document.getElementById("calibBody");
const calibChevron= document.getElementById("calibChevron");

calibHeader.addEventListener("click", () => {
  calibHeader.classList.toggle("open");
  calibBody.classList.toggle("open");
});

// ─── Landmark cover-crop remapper ────────────────────────────────────────────
//
// MediaPipe landmark coordinates (0..1) are in the raw uncropped video frame.
// CSS object-fit:cover crops the video to fill the window. This remaps
// landmarks into the displayed coordinate space so tracking doesn't drift
// when the window aspect ratio differs from the camera's native ratio.

function remapLandmarksForCoverCrop(landmarks, video, containerW, containerH) {
  if (!landmarks) return landmarks;
  const videoW = video.videoWidth  || 1280;
  const videoH = video.videoHeight || 720;
  const scale = Math.max(containerW / videoW, containerH / videoH);
  const displayedW = videoW * scale;
  const displayedH = videoH * scale;
  const offsetX = (displayedW - containerW) / 2;
  const offsetY = (displayedH - containerH) / 2;
  return landmarks.map((lm) => ({
    ...lm,
    x: (lm.x * displayedW - offsetX) / containerW,
    y: (lm.y * displayedH - offsetY) / containerH,
  }));
}

// ─── Pose guide ───────────────────────────────────────────────────────────────

function renderPoseGuide(type) {
  const guide = POSE_GUIDES[type];
  if (!guide) return;
  poseGuideTitle.textContent = guide.title;
  poseGuideSteps.innerHTML = guide.steps.map((s) => `<li>${s}</li>`).join("");
}

function updateLiveStatus(result) {
  poseLiveStatus.textContent = result.message;
  poseLiveStatus.style.background = result.ok
    ? "rgba(40,160,80,0.38)"
    : "rgba(180,90,20,0.38)";
  poseLiveStatus.style.color = result.ok ? "#bdf5c9" : "#ffd9a8";
}

// ─── Three.js + GLTF setup ────────────────────────────────────────────────────

initDebugCanvas(debugCanvas);
debugToggle.addEventListener("change", () => {
  metricsEl.style.display       = debugToggle.checked ? "block" : "none";
  stabilityReadout.style.display= debugToggle.checked ? "block" : "none";
  if (!debugToggle.checked) {
    debugCanvas.getContext("2d").clearRect(0, 0, debugCanvas.width, debugCanvas.height);
  }
});

const { renderer, scene, camera, screenToWorld } = createOverlayScene(canvas);

// PHASE 1.4: Post-processing setup with bloom effect for gemstones
// Configure composer to maintain transparency for video overlay
const composer = new EffectComposer(renderer);

// Configure RenderPass to preserve alpha channel for video overlay
const renderPass = new RenderPass(scene, camera);
renderPass.clear = true;
renderPass.clearDepth = true;
composer.addPass(renderPass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.4,  // strength (subtle for jewelry)
  0.6,  // radius
  0.85  // threshold (only affects bright materials)
);
composer.addPass(bloomPass);

// OutputPass with proper alpha handling
const outputPass = new OutputPass();
composer.addPass(outputPass);

// Update composer on window resize
window.addEventListener("resize", () => {
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.setSize(window.innerWidth, window.innerHeight);
});

// PHASE 4-6: Initialize advanced systems
const physicsManager = new JewelryPhysicsManager();
const historyManager = new TryOnHistoryManager();
const skinToneAnalyzer = new SkinToneAnalyzer();
const analytics = new VTOAnalytics();
const perfMonitor = new PerformanceMonitor();
const qualityManager = new AdaptiveQualityManager(renderer, composer);
const memoryManager = new MemoryManager();
const mobileOptimizer = new MobileOptimizer(renderer, scene);

// Apply mobile optimizations if needed
if (mobileOptimizer.isMobile) {
  mobileOptimizer.optimize();
  qualityManager.setQuality('medium');
}

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.6/");
const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

// ─── Model state ─────────────────────────────────────────────────────────────

let currentModel     = null;  // primary model instance (necklace / right earring)
let currentModelLeft = null;  // second earring instance (left ear)
let modelTemplate    = null;  // raw loaded scene; cloned for each instance
let jewelryType      = "earring"; // drives which landmarker runs each frame

// ─── Catalog state ────────────────────────────────────────────────────────────

let catalog         = { earrings: [], necklaces: [], rings: [], bracelets: [] };
let activeCategory  = "earring"; // matches jewelryType values (earring, necklace, ring, bracelet)
let activeProductId = null;      // ID of selected catalog product, or null for test uploads
let searchQuery     = "";
let currentAssetKey = null;      // product ID (string) or File (test upload) — used for calibration

// ── Read ?cat= URL param (deep-link from landing page category cards) ──────
const _urlCat = new URLSearchParams(window.location.search).get("cat");
if (_urlCat === "earring" || _urlCat === "necklace" || _urlCat === "ring" || _urlCat === "bracelet") {
  activeCategory = _urlCat;
  jewelryType    = _urlCat;
}

// Sync initial category tab button active state
document.querySelectorAll(".cat-tab").forEach((t) => {
  t.classList.toggle("active", t.dataset.cat === activeCategory);
});

// ─── Catalog loading ─────────────────────────────────────────────────────────

// ─── Custom Products Storage ─────────────────────────────────────────────────

const CUSTOM_CATALOG_KEY = "vto_custom_catalog_items";

function getCustomProducts() {
  try {
    const raw = localStorage.getItem(CUSTOM_CATALOG_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.warn("Could not read custom catalog:", e);
    return [];
  }
}

function saveCustomProductToStorage(item) {
  try {
    const list = getCustomProducts().filter(p => p.id !== item.id);
    list.unshift(item);
    localStorage.setItem(CUSTOM_CATALOG_KEY, JSON.stringify(list));
  } catch (e) {
    console.warn("Could not save to localStorage:", e);
  }
}

function removeCustomProductFromStorage(id) {
  try {
    const list = getCustomProducts().filter(p => p.id !== id);
    localStorage.setItem(CUSTOM_CATALOG_KEY, JSON.stringify(list));
  } catch (e) {
    console.warn("Could not remove from localStorage:", e);
  }
}

// ─── IndexedDB Binary Model Storage (Offline & Local Persistence) ────────────
const DB_NAME = "vto_model_db";
const STORE_NAME = "models";

function openModelDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveGlbToIndexedDB(id, blobOrBuffer) {
  try {
    const db = await openModelDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(blobOrBuffer, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.warn("Could not save GLB to IndexedDB:", e);
  }
}

async function getGlbFromIndexedDB(id) {
  try {
    const db = await openModelDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch (e) {
    return null;
  }
}

async function deleteGlbFromIndexedDB(id) {
  try {
    const db = await openModelDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
  } catch (e) {}
}

// In-memory registry for Blob objects/URLs created during this session
const customBlobs = new Map();

// ─── Toast Notification ───────────────────────────────────────────────────────

let toastTimeout = null;
function showToast(message, duration = 3500) {
  if (!vtoToast) return;
  vtoToast.textContent = message;
  vtoToast.classList.add("show");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    vtoToast.classList.remove("show");
  }, duration);
}

// Helper to convert Blob into base64 string
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result || "";
      const base64data = result.includes(",") ? result.split(",")[1] : result;
      resolve(base64data);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// Helper to classify item category strictly
function classifyItemCategory(item) {
  if (!item) return "earring";
  const lower = ((item.name || "") + " " + (item.glb || "") + " " + (item.id || "")).toLowerCase();
  if (lower.includes("necklace") || lower.includes("chain") || lower.includes("pendant") || lower.includes("choker") || lower.includes("collar")) {
    return "necklace";
  }
  if (lower.includes("earring") || lower.includes("stud") || lower.includes("hoop") || lower.includes("drop")) {
    return "earring";
  }
  if (lower.includes("ring") || lower.includes("band")) {
    return "ring";
  }
  if (lower.includes("bracelet") || lower.includes("bangle") || lower.includes("wrist")) {
    return "bracelet";
  }
  // Fallback to explicit category
  if (item.category === "necklace") return "necklace";
  if (item.category === "ring") return "ring";
  if (item.category === "bracelet") return "bracelet";
  return "earring";
}

// ─── Catalog loading ─────────────────────────────────────────────────────────

async function loadCatalog() {
  let baseCatalog = { earrings: [], necklaces: [], rings: [], bracelets: [] };

  // 1. Try fetching from Vercel Serverless API (/api/catalog) for cloud persisted items
  try {
    const apiRes = await fetch("/api/catalog", { cache: "no-store" });
    if (apiRes.ok) {
      const data = await apiRes.json();
      baseCatalog = {
        earrings: data.earrings || [],
        necklaces: data.necklaces || [],
        rings: data.rings || [],
        bracelets: data.bracelets || []
      };
    } else {
      throw new Error("API /api/catalog returned " + apiRes.status);
    }
  } catch (apiErr) {
    // Fallback to static catalog.json if running locally without backend
    try {
      const res = await fetch("./catalog.json");
      if (res.ok) {
        baseCatalog = await res.json();
      }
    } catch (e) {
      console.warn("catalog.json not found or invalid:", e.message);
    }
  }

  // Tag base catalog items with category
  (baseCatalog.earrings || []).forEach(p => { p.category = "earring"; });
  (baseCatalog.necklaces || []).forEach(p => { p.category = "necklace"; });
  (baseCatalog.rings || []).forEach(p => { p.category = "ring"; });
  (baseCatalog.bracelets || []).forEach(p => { p.category = "bracelet"; });

  // Merge stored custom products with auto-healing
  const customItems = getCustomProducts();
  const earrings = [...(baseCatalog.earrings || [])];
  const necklaces = [...(baseCatalog.necklaces || [])];
  const rings = [...(baseCatalog.rings || [])];
  const bracelets = [...(baseCatalog.bracelets || [])];

  customItems.forEach(item => {
    const cat = classifyItemCategory(item);
    item.category = cat;
    
    let target, others;
    if (cat === "necklace") {
      target = necklaces;
      others = [earrings, rings, bracelets];
    } else if (cat === "ring") {
      target = rings;
      others = [earrings, necklaces, bracelets];
    } else if (cat === "bracelet") {
      target = bracelets;
      others = [earrings, necklaces, rings];
    } else {
      target = earrings;
      others = [necklaces, rings, bracelets];
    }

    // Remove from wrong lists if present
    others.forEach(list => {
      const idx = list.findIndex(p => p.id === item.id);
      if (idx !== -1) list.splice(idx, 1);
    });

    if (!target.some(p => p.id === item.id)) {
      target.unshift(item);
    }
  });

  // Re-save cleaned custom items back to localStorage
  try {
    localStorage.setItem(CUSTOM_CATALOG_KEY, JSON.stringify(customItems));
  } catch (e) {}

  catalog = { earrings, necklaces, rings, bracelets };
  renderProductGrid();
}

// ─── Product grid rendering ───────────────────────────────────────────────────

function renderProductGrid() {
  let key, iconId;
  
  if (activeCategory === "necklace") {
    key = "necklaces";
    iconId = "ic-chain";
  } else if (activeCategory === "ring") {
    key = "rings";
    iconId = "ic-gem";  // Using gem icon for ring too, can customize later
  } else if (activeCategory === "bracelet") {
    key = "bracelets";
    iconId = "ic-chain";  // Using chain icon for bracelet, can customize later
  } else {
    key = "earrings";
    iconId = "ic-gem";
  }
  
  // Strictly filter products to only show items belonging to the active category
  let products = (catalog[key] || []).filter((p) => {
    const cat = classifyItemCategory(p);
    return cat === activeCategory;
  });

  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    products = products.filter((p) => p.name.toLowerCase().includes(q));
  }

  if (products.length === 0) {
    if (searchQuery) {
      productGrid.innerHTML = `
        <div class="no-results">
          <div class="no-results-icon"><svg width="24" height="24" stroke="currentColor" fill="none"><use href="#ic-search"/></svg></div>
          <div class="no-results-title">No matching jewelry</div>
          <p class="no-results-desc">No results found for "<strong>${escHtml(searchQuery)}</strong>"</p>
        </div>`;
    } else {
      productGrid.innerHTML = `
        <div class="no-results empty-catalog">
          <div class="no-results-icon"><svg width="24" height="24" stroke="currentColor" fill="none"><use href="#${iconId}"/></svg></div>
          <div class="no-results-title">No ${key} added yet</div>
          <p class="no-results-desc">Upload your 3D GLB file — it will automatically normalize and display on your face live.</p>
          <button type="button" class="btn-empty-upload" id="emptyUploadBtn">
            <svg width="14" height="14" stroke="currentColor" fill="none"><use href="#ic-upload"/></svg>
            Add &amp; Normalize 3D Item
          </button>
        </div>`;
      const btn = document.getElementById("emptyUploadBtn");
      if (btn) {
        btn.addEventListener("click", openUploadModal);
      }
    }
    return;
  }

  productGrid.innerHTML = products
    .map((p) => {
      const isActive = p.id === activeProductId;
      const thumbSrc = p.thumb || customBlobs.get(p.id + "_thumb") || "";
      const thumbContent = thumbSrc
        ? `<img class="product-thumb" src="${escHtml(thumbSrc)}" alt="${escHtml(p.name)}" loading="lazy" />`
        : `<div class="product-thumb-ph"><svg width="26" height="26" stroke="currentColor" fill="none"><use href="#${iconId}"/></svg></div>`;

      const deleteBtn = p.isCustom
        ? `<button class="btn-card-action btn-card-delete" data-del-id="${p.id}" title="Delete item">
             <svg width="11" height="11" stroke="currentColor" fill="none"><use href="#ic-trash"/></svg>
           </button>`
        : "";

      return `
        <div class="product-card${isActive ? " active" : ""}"
             data-id="${p.id}"
             data-name="${escHtml(p.name)}">
          <div class="card-actions-overlay">
            <button class="btn-card-action btn-card-download" data-dl-id="${p.id}" title="Download normalized .GLB">
              <svg width="11" height="11" stroke="currentColor" fill="none"><use href="#ic-download"/></svg>
            </button>
            <button class="btn-card-action btn-card-edit" data-edit-id="${p.id}" title="Edit product">
              <svg width="11" height="11" stroke="currentColor" fill="none"><use href="#ic-edit"/></svg>
            </button>
            ${deleteBtn}
          </div>
          <div class="product-thumb-wrap">
            ${thumbContent}
          </div>
          <div class="product-info-bar">
            <div class="product-name" title="${escHtml(p.name)}">${escHtml(p.name)}</div>
          </div>
        </div>`;
    })
    .join("");

  // Safe image error handling via JS (replaces broken image with clean placeholder)
  productGrid.querySelectorAll("img.product-thumb").forEach((img) => {
    img.addEventListener("error", () => {
      const wrap = img.parentElement;
      if (wrap) {
        wrap.innerHTML = `<div class="product-thumb-ph"><svg width="26" height="26" stroke="currentColor" fill="none"><use href="#${iconId}"/></svg></div>`;
      }
    }, { once: true });
  });

  // Attach card click handlers (select product)
  productGrid.querySelectorAll(".product-card").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.closest(".card-actions-overlay")) return;
      const prod = (catalog[key] || []).find(p => p.id === card.dataset.id);
      if (prod) selectProduct(prod);
    });
  });

  // Attach download button handlers
  productGrid.querySelectorAll(".btn-card-download").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.dataset.dlId;
      const prod = [...(catalog.earrings || []), ...(catalog.necklaces || [])].find(p => p.id === id);
      if (prod) downloadProductNormalizedGlb(prod);
    });
  });

  // Attach edit button handlers
  productGrid.querySelectorAll(".btn-card-edit").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.dataset.editId;
      const prod = [...(catalog.earrings || []), ...(catalog.necklaces || [])].find(p => p.id === id);
      if (prod) openEditModal(prod);
    });
  });

  // Attach custom delete handlers
  productGrid.querySelectorAll(".btn-card-delete").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.dataset.delId;
      deleteProduct(id);
    });
  });
}

function escHtml(str) {
  return str.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

function deleteProduct(id) {
  const item = [...(catalog.earrings || []), ...(catalog.necklaces || [])].find(p => p.id === id);
  const name = item ? item.name : "Item";

  catalog.earrings = (catalog.earrings || []).filter(p => p.id !== id);
  catalog.necklaces = (catalog.necklaces || []).filter(p => p.id !== id);
  removeCustomProductFromStorage(id);
  customBlobs.delete(id);
  customBlobs.delete(id + "_thumb");
  deleteGlbFromIndexedDB(id);

  // Call Vercel cloud delete API in background
  fetch("/api/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id })
  }).catch(e => console.warn("Cloud delete failed or offline:", e));

  if (activeProductId === id) {
    activeProductId = null;
    clearInstances();
    hint.textContent = "Select a jewelry piece";
  }
  renderProductGrid();
  showToast(`Removed "${name}"`);
}

// ─── Product selection ────────────────────────────────────────────────────────

async function selectProduct(product) {
  // Clear any test-upload state
  currentAssetKey = product.id;
  activeProductId = product.id;

  // Load saved calibration for this product ID
  const saved = loadCalibration(product.id);
  calibration  = saved || defaultCalibration();
  syncCalibUIFromState();
  calibStatus.textContent = saved
    ? `Calibration loaded for "${product.name}"`
    : `"${product.name}" — default calibration`;

  // Show loading spinner on card
  const card = productGrid.querySelector(`[data-id="${product.id}"]`);
  if (card) {
    const spinner = document.createElement("div");
    spinner.className = "card-loading-overlay";
    spinner.innerHTML = `<svg class="spinning" width="20" height="20" stroke="currentColor" fill="none"><use href="#ic-refresh"/></svg>`;
    card.appendChild(spinner);
  }

  // Re-render grid to update active highlight
  renderProductGrid();

  hint.textContent = `Loading "${product.name}"…`;
  preflightReport.textContent = "";

  // Resolve GLB source: check in-memory map, then cloud URL, then IndexedDB
  let glbSource = customBlobs.get(product.id);

  if (!glbSource && product.glb && (product.glb.startsWith("http://") || product.glb.startsWith("https://") || product.glb.startsWith("./") || product.glb.startsWith("/"))) {
    glbSource = product.glb;
  }

  // If source was a local blob URL or missing, restore from IndexedDB
  if (!glbSource || glbSource.startsWith("blob:")) {
    try {
      const storedBlob = await getGlbFromIndexedDB(product.id);
      if (storedBlob) {
        glbSource = URL.createObjectURL(storedBlob);
        customBlobs.set(product.id, glbSource);
      }
    } catch (e) {
      console.warn("Could not retrieve from IndexedDB:", e);
    }
  }

  if (!glbSource) {
    hint.textContent = `Please re-upload "${product.name}" file for this session.`;
    activeProductId = null;
    renderProductGrid();
    return;
  }

  gltfLoader.load(
    glbSource,
    (gltf) => {
      modelTemplate = gltf.scene;
      rebuildModelInstances();
      hint.textContent = `${product.name} active on screen`;
    },
    undefined,
    (err) => {
      console.error(err);
      hint.textContent = `Could not load "${product.name}" — please check the GLB file`;
      activeProductId = null;
      renderProductGrid();
    }
  );
}

// ─── Category tabs ────────────────────────────────────────────────────────────

document.querySelectorAll(".cat-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".cat-tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    activeCategory  = tab.dataset.cat;
    jewelryType     = activeCategory;
    renderPoseGuide(jewelryType);
    activeProductId = null;
    clearInstances();
    renderProductGrid();
    hint.textContent = "Select a product above";
    preflightReport.textContent = "";
  });
});

// ─── Search ───────────────────────────────────────────────────────────────────

searchInput.addEventListener("input", (e) => {
  searchQuery = e.target.value.trim();
  renderProductGrid();
});

// ─── Upload Modal Interface & Logic ─────────────────────────────────────────

function setUploadModalCategory(cat) {
  // Support all 4 jewelry categories: earring, necklace, ring, bracelet
  const validCategories = ["earring", "necklace", "ring", "bracelet"];
  const chosen = validCategories.includes(cat) ? cat : "earring";
  
  document.querySelectorAll('#uploadModal input[name="jewelCategory"]').forEach(input => {
    input.checked = (input.value === chosen);
  });
  document.querySelectorAll('#uploadModal .category-radio-btn').forEach(btn => {
    const hasMatch = btn.querySelector(`input[value="${chosen}"]`);
    btn.classList.toggle("active", Boolean(hasMatch));
  });
}

function openUploadModal() {
  setUploadModalCategory(activeCategory);
  uploadModal.classList.add("open");
  uploadModal.setAttribute("aria-hidden", "false");
  jewelNameInput.focus();
}

function closeUploadModal() {
  uploadModal.classList.remove("open");
  uploadModal.setAttribute("aria-hidden", "true");
  uploadJewelryForm.reset();
  glbDropzoneText.innerHTML = `<strong>Click to choose .GLB</strong> or drag and drop<span>Works directly with raw Tripo3D or standard GLB</span>`;
  thumbDropzoneText.innerHTML = `<strong>Upload thumbnail image</strong> or leave empty to auto-generate<span>PNG, JPG, WebP</span>`;
  thumbPreviewImg.style.display = "none";
  thumbPreviewImg.src = "";
  submitUploadModalBtn.disabled = false;
  submitUploadModalBtn.innerHTML = `<svg width="14" height="14" stroke="currentColor"><use href="#ic-sparkle"/></svg> Add &amp; Apply Live`;
}

if (openUploadModalBtn) openUploadModalBtn.addEventListener("click", openUploadModal);
if (closeUploadModalBtn) closeUploadModalBtn.addEventListener("click", closeUploadModal);
if (cancelUploadModalBtn) cancelUploadModalBtn.addEventListener("click", closeUploadModal);

uploadModal.addEventListener("click", (e) => {
  if (e.target === uploadModal) closeUploadModal();
});

// Category radio buttons inside upload modal - attach to both label and input
document.querySelectorAll('#uploadModal .category-radio-btn').forEach(btn => {
  btn.addEventListener("click", (e) => {
    const input = btn.querySelector('input[name="jewelCategory"]');
    if (input) {
      setUploadModalCategory(input.value);
    }
  });
});

// GLB file input change
jewelGlbFileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file) {
    glbDropzoneText.innerHTML = `<strong style="color:#a3f7b5">${file.name}</strong><span>${(file.size / 1024 / 1024).toFixed(2)} MB • Ready for auto-normalization</span>`;
    
    // Auto-detect jewelry category from filename
    const lower = file.name.toLowerCase();
    if (lower.includes("necklace") || lower.includes("chain") || lower.includes("pendant") || lower.includes("choker")) {
      setUploadModalCategory("necklace");
    } else if (lower.includes("earring") || lower.includes("stud") || lower.includes("hoop")) {
      setUploadModalCategory("earring");
    } else if (lower.includes("ring") || lower.includes("band")) {
      setUploadModalCategory("ring");
    } else if (lower.includes("bracelet") || lower.includes("bangle") || lower.includes("wrist")) {
      setUploadModalCategory("bracelet");
    }

    if (!jewelNameInput.value.trim()) {
      const cleanName = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ");
      jewelNameInput.value = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
    }
  }
});

// Thumbnail file input change & preview
jewelThumbFileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file) {
    thumbDropzoneText.innerHTML = `<strong style="color:#a3f7b5">${file.name}</strong><span>Preview loaded</span>`;
    const reader = new FileReader();
    reader.onload = (ev) => {
      thumbPreviewImg.src = ev.target.result;
      thumbPreviewImg.style.display = "block";
    };
    reader.readAsDataURL(file);
  }
});

// Form submission: process, normalize, add to catalog, and apply live
uploadJewelryForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const name = jewelNameInput.value.trim();
  const checkedRadio = document.querySelector('#uploadModal input[name="jewelCategory"]:checked');
  let category = checkedRadio ? checkedRadio.value : activeCategory;
  const glbFile = jewelGlbFileInput.files[0];

  // Auto-verify category by product name / filename heuristics
  const checkText = (name + " " + (glbFile ? glbFile.name : "")).toLowerCase();
  if (checkText.includes("necklace") || checkText.includes("chain") || checkText.includes("pendant") || checkText.includes("choker")) {
    category = "necklace";
  } else if (checkText.includes("earring") || checkText.includes("stud") || checkText.includes("hoop")) {
    category = "earring";
  }
  const thumbFile = jewelThumbFileInput.files[0];
  const autoDownload = document.getElementById("autoDownloadGlbCheck")?.checked;

  if (!glbFile) {
    alert("Please select a 3D .GLB model file.");
    return;
  }

  submitUploadModalBtn.disabled = true;
  submitUploadModalBtn.innerHTML = `<svg class="spinning" width="14" height="14" stroke="currentColor" fill="none"><use href="#ic-refresh"/></svg> Processing &amp; Normalizing…`;

  const id = "custom_" + Date.now();
  const rawGlbUrl = URL.createObjectURL(glbFile);

  // Read thumbnail if uploaded
  let thumbDataUrl = null;
  if (thumbFile) {
    thumbDataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev) => resolve(ev.target.result);
      reader.readAsDataURL(thumbFile);
    });
  }

  // Load the GLB to normalize, auto-generate thumbnail if not provided and verify model
  gltfLoader.load(
    rawGlbUrl,
    async (gltf) => {
      try {
        modelTemplate = gltf.scene;

        // If no thumbnail provided, auto-render 3D thumbnail from model
        if (!thumbDataUrl) {
          thumbDataUrl = generateThumbnailFromModel(modelTemplate, 220);
        }

        // Point 5: Inject Anchor node into GLB hierarchy and export clean binary .glb Blob
        const normResult = await normalizeAndExportModel(modelTemplate, category, name);
        const glbUrl = normResult.blobUrl;
        customBlobs.set(id, glbUrl);

        if (autoDownload) {
          downloadBlob(normResult.blob, normResult.filename);
        }

        // Save to IndexedDB so it never vanishes on page reload
        await saveGlbToIndexedDB(id, normResult.blob);

        let cloudUploadSuccess = false;
        let finalProduct = null;

        // Try uploading to Vercel Blob Storage via /api/upload
        try {
          submitUploadModalBtn.innerHTML = `<svg class="spinning" width="14" height="14" stroke="currentColor" fill="none"><use href="#ic-refresh"/></svg> Saving to Cloud Storage…`;
          const glbBase64 = await blobToBase64(normResult.blob);
          const uploadRes = await fetch("/api/upload", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id,
              name,
              category,
              glbBase64,
              thumbBase64: thumbDataUrl,
              filename: normResult.filename
            })
          });

          if (uploadRes.ok) {
            const uploadData = await uploadRes.json();
            if (uploadData.success && uploadData.product) {
              finalProduct = uploadData.product;
              cloudUploadSuccess = true;
            } else if (uploadData.fallback) {
              console.log("Vercel Blob storage notice:", uploadData.message);
            }
          }
        } catch (apiErr) {
          console.warn("Could not reach /api/upload, using local session:", apiErr);
        }

        const product = finalProduct || {
          id,
          name,
          category,
          glb: glbUrl,
          thumb: thumbDataUrl,
          isCustom: true,
          dateAdded: Date.now(),
        };

        // Register strictly in the target category catalog
        const key = category === "necklace" ? "necklaces" : "earrings";
        const otherKey = category === "necklace" ? "earrings" : "necklaces";
        catalog[otherKey] = (catalog[otherKey] || []).filter(p => p.id !== product.id);
        catalog[key] = (catalog[key] || []).filter(p => p.id !== product.id);
        catalog[key].unshift(product);

        saveCustomProductToStorage({
          id: product.id,
          name: product.name,
          category: product.category,
          glb: product.glb,
          thumb: product.thumb,
          isCustom: true,
          dateAdded: product.dateAdded,
        });

        // Switch to product's category tab
        activeCategory = category;
        jewelryType = category;
        document.querySelectorAll(".cat-tab").forEach(t => {
          t.classList.toggle("active", t.dataset.cat === activeCategory);
        });
        renderPoseGuide(jewelryType);

        // Close modal
        closeUploadModal();

        // Immediately select and apply onto live screen
        selectProduct(product);
        renderProductGrid();
        showToast(
          cloudUploadSuccess
            ? `☁️ "${name}" saved to Vercel Cloud Storage & live for all visitors!`
            : `💾 "${name}" saved to your browser catalogue!`
        );
      } catch (normErr) {
        console.warn("Could not binary export GLB, using in-memory model:", normErr);
        const product = {
          id,
          name,
          category,
          glb: rawGlbUrl,
          thumb: thumbDataUrl,
          isCustom: true,
          dateAdded: Date.now(),
        };
        const key = category === "necklace" ? "necklaces" : "earrings";
        const otherKey = category === "necklace" ? "earrings" : "necklaces";
        catalog[otherKey] = (catalog[otherKey] || []).filter(p => p.id !== id);
        catalog[key] = (catalog[key] || []).filter(p => p.id !== id);
        catalog[key].unshift(product);

        saveCustomProductToStorage({
          id: product.id,
          name: product.name,
          category: product.category,
          thumb: thumbDataUrl,
          isCustom: true,
          dateAdded: product.dateAdded,
        });

        activeCategory = category;
        jewelryType = category;
        document.querySelectorAll(".cat-tab").forEach(t => {
          t.classList.toggle("active", t.dataset.cat === activeCategory);
        });
        renderPoseGuide(jewelryType);

        closeUploadModal();
        selectProduct(product);
        renderProductGrid();
        showToast(`✨ "${name}" added to ${key}!`);
      }
    },
    undefined,
    (err) => {
      console.error(err);
      alert("Failed to parse GLB file. Please make sure it is a valid 3D file.");
      submitUploadModalBtn.disabled = false;
      submitUploadModalBtn.innerHTML = `<svg width="14" height="14" stroke="currentColor"><use href="#ic-sparkle"/></svg> Add &amp; Apply Live`;
    }
  );
});

// ─── Edit Modal Logic ─────────────────────────────────────────────────────────

function openEditModal(product) {
  editJewelIdInput.value = product.id;
  editJewelNameInput.value = product.name;

  // Set category radio buttons - support all 4 categories
  const category = product.category || "earring";
  const radio = document.querySelector(`input[name="editJewelCategory"][value="${category}"]`);
  if (radio) radio.checked = true;

  document.querySelectorAll(".category-radio-btn").forEach(btn => btn.classList.remove("active"));
  
  // Find and activate the correct label based on category
  let activeLabel;
  if (category === "earring") activeLabel = editRadioEarringLabel;
  else if (category === "necklace") activeLabel = editRadioNecklaceLabel;
  else if (category === "ring") activeLabel = editRadioRingLabel;
  else if (category === "bracelet") activeLabel = editRadioBraceletLabel;
  
  if (activeLabel) activeLabel.classList.add("active");

  // Show thumbnail preview if available
  const thumbSrc = product.thumb || customBlobs.get(product.id + "_thumb");
  if (thumbSrc) {
    editThumbPreviewImg.src = thumbSrc;
    editThumbPreviewImg.style.display = "block";
    editThumbDropzoneText.innerHTML = `<strong>Current thumbnail active</strong><span>Click to upload replacement image</span>`;
  } else {
    editThumbPreviewImg.style.display = "none";
    editThumbDropzoneText.innerHTML = `<strong>Click to upload thumbnail</strong><span>PNG, JPG, WebP</span>`;
  }

  editGlbDropzoneText.innerHTML = `<strong>Keep current 3D model</strong> or click to replace<span>Auto-normalized on save</span>`;

  if (downloadEditNormalizedBtn) {
    downloadEditNormalizedBtn.onclick = () => {
      downloadProductNormalizedGlb(product);
    };
  }

  editModal.classList.add("open");
  editModal.setAttribute("aria-hidden", "false");
  editJewelNameInput.focus();
}

function closeEditModal() {
  editModal.classList.remove("open");
  editModal.setAttribute("aria-hidden", "true");
  editJewelryForm.reset();
  editThumbPreviewImg.style.display = "none";
  editThumbPreviewImg.src = "";
  submitEditModalBtn.disabled = false;
  submitEditModalBtn.innerHTML = `<svg width="14" height="14" stroke="currentColor"><use href="#ic-check"/></svg> Save Changes`;
}

if (closeEditModalBtn) closeEditModalBtn.addEventListener("click", closeEditModal);
if (cancelEditModalBtn) cancelEditModalBtn.addEventListener("click", closeEditModal);

editModal.addEventListener("click", (e) => {
  if (e.target === editModal) closeEditModal();
});

// Category radio buttons inside edit modal
document.querySelectorAll('input[name="editJewelCategory"]').forEach(input => {
  input.addEventListener("change", () => {
    document.querySelectorAll('#editModal .category-radio-btn').forEach(btn => btn.classList.remove("active"));
    const parent = input.closest(".category-radio-btn");
    if (parent) parent.classList.add("active");
  });
});

// Edit Thumbnail file change & preview
editJewelThumbFile.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file) {
    editThumbDropzoneText.innerHTML = `<strong style="color:#a3f7b5">${file.name}</strong><span>New preview loaded</span>`;
    const reader = new FileReader();
    reader.onload = (ev) => {
      editThumbPreviewImg.src = ev.target.result;
      editThumbPreviewImg.style.display = "block";
    };
    reader.readAsDataURL(file);
  }
});

// Edit GLB file change
editJewelGlbFile.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file) {
    editGlbDropzoneText.innerHTML = `<strong style="color:#a3f7b5">${file.name}</strong><span>${(file.size / 1024 / 1024).toFixed(2)} MB • Will replace 3D model</span>`;
  }
});

// Edit form submission
editJewelryForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const id = editJewelIdInput.value;
  const newName = editJewelNameInput.value.trim();
  const newCategory = document.querySelector('input[name="editJewelCategory"]:checked')?.value || "earring";
  const newGlbFile = editJewelGlbFile.files[0];
  const newThumbFile = editJewelThumbFile.files[0];

  // Find product in catalog
  let oldKey = (catalog.earrings || []).some(p => p.id === id) ? "earrings" : "necklaces";
  let product = (catalog[oldKey] || []).find(p => p.id === id);

  if (!product) {
    alert("Item not found in catalog.");
    return;
  }

  submitEditModalBtn.disabled = true;
  submitEditModalBtn.innerHTML = `<svg class="spinning" width="14" height="14" stroke="currentColor" fill="none"><use href="#ic-refresh"/></svg> Saving…`;

  // Update name
  product.name = newName;

  // Update thumbnail if provided
  if (newThumbFile) {
    const thumbDataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev) => resolve(ev.target.result);
      reader.readAsDataURL(newThumbFile);
    });
    product.thumb = thumbDataUrl;
    customBlobs.set(product.id + "_thumb", thumbDataUrl);
  }

  // Update GLB if provided
  let newGlbLoadedPromise = Promise.resolve();
  if (newGlbFile) {
    const newGlbUrl = URL.createObjectURL(newGlbFile);
    product.glb = newGlbUrl;
    customBlobs.set(product.id, newGlbUrl);

    newGlbLoadedPromise = new Promise((resolve, reject) => {
      gltfLoader.load(
        newGlbUrl,
        async (gltf) => {
          try {
            if (!newThumbFile && !product.thumb) {
              product.thumb = generateThumbnailFromModel(gltf.scene, 220);
            }
            const normResult = await normalizeAndExportModel(gltf.scene, newCategory, newName);
            product.glb = normResult.blobUrl;
            customBlobs.set(product.id, normResult.blobUrl);
            if (activeProductId === product.id) {
              modelTemplate = gltf.scene;
              rebuildModelInstances();
            }
            resolve();
          } catch (e) {
            console.warn("Could not re-export normalized GLB, using raw scene:", e);
            if (activeProductId === product.id) {
              modelTemplate = gltf.scene;
              rebuildModelInstances();
            }
            resolve();
          }
        },
        undefined,
        (err) => reject(err)
      );
    });
  }

  try {
    await newGlbLoadedPromise;

    // Handle category switch
    const newKey = newCategory === "necklace" ? "necklaces" : newCategory === "ring" ? "rings" : newCategory === "bracelet" ? "bracelets" : "earrings";
    if (oldKey !== newKey) {
      catalog[oldKey] = (catalog[oldKey] || []).filter(p => p.id !== id);
      product.category = newCategory;
      catalog[newKey].unshift(product);

      // Switch active view if currently looking at old category
      activeCategory = newCategory;
      jewelryType = newCategory;
      document.querySelectorAll(".cat-tab").forEach(t => {
        t.classList.toggle("active", t.dataset.cat === activeCategory);
      });
      renderPoseGuide(jewelryType);
    }

    // Persist to localStorage
    saveCustomProductToStorage({
      id: product.id,
      name: product.name,
      category: product.category,
      thumb: product.thumb,
      isCustom: true,
      dateAdded: product.dateAdded || Date.now(),
    });

    closeEditModal();
    renderProductGrid();
    showToast(`✓ Updated "${newName}"`);

    // If this product was active, reload/refresh its calibration & status
    if (activeProductId === product.id) {
      selectProduct(product);
    }
  } catch (err) {
    console.error(err);
    alert("Could not process new 3D model file.");
    submitEditModalBtn.disabled = false;
    submitEditModalBtn.innerHTML = `<svg width="14" height="14" stroke="currentColor"><use href="#ic-check"/></svg> Save Changes`;
  }
});

// ─── Download Product Normalized GLB Helper ─────────────────────────────────

async function downloadProductNormalizedGlb(product) {
  const glbSource = customBlobs.get(product.id) || product.glb;
  if (!glbSource) {
    showToast("Please select / upload the product file to download.");
    return;
  }
  showToast(`Preparing normalized GLB for "${product.name}"…`);

  gltfLoader.load(
    glbSource,
    async (gltf) => {
      try {
        const cat = product.category || activeCategory;
        const res = await normalizeAndExportModel(gltf.scene, cat, product.name);
        downloadBlob(res.blob, res.filename);
        showToast(`✓ Downloaded "${res.filename}"`);
      } catch (err) {
        console.error("Export error:", err);
        showToast("Error exporting GLB: " + err.message);
      }
    },
    undefined,
    (err) => {
      console.error(err);
      showToast("Could not load GLB file.");
    }
  );
}

// ─── Standalone Normalizer Tool Modal Logic ─────────────────────────────────

let currentNormScene = null;
let currentNormFile = null;
let currentNormCategory = "earring";

function openNormalizerModal() {
  if (normalizerModal) {
    normalizerModal.classList.add("open");
    normalizerModal.setAttribute("aria-hidden", "false");
  }
}

function closeNormalizerModal() {
  if (normalizerModal) {
    normalizerModal.classList.remove("open");
    normalizerModal.setAttribute("aria-hidden", "true");
    currentNormScene = null;
    currentNormFile = null;
    if (normGlbFileInput) normGlbFileInput.value = "";
    if (normReportCard) normReportCard.style.display = "none";
    if (normDropzoneText) {
      normDropzoneText.innerHTML = `<strong>Drop Tripo3D or Blender GLB here</strong> or click to browse<span>Zero command-line required — processed 100% in browser</span>`;
    }
    if (executeNormDownloadBtn) {
      executeNormDownloadBtn.disabled = true;
      executeNormDownloadBtn.innerHTML = `<svg width="14" height="14" stroke="currentColor"><use href="#ic-download"/></svg> Normalize &amp; Download .GLB`;
    }
  }
}

if (openNormalizerModalBtn) openNormalizerModalBtn.addEventListener("click", openNormalizerModal);
if (closeNormalizerModalBtn) closeNormalizerModalBtn.addEventListener("click", closeNormalizerModal);
if (cancelNormalizerModalBtn) cancelNormalizerModalBtn.addEventListener("click", closeNormalizerModal);
if (normalizerModal) {
  normalizerModal.addEventListener("click", (e) => {
    if (e.target === normalizerModal) closeNormalizerModal();
  });
}

document.querySelectorAll('input[name="normCategory"]').forEach(input => {
  input.addEventListener("change", () => {
    document.querySelectorAll('#normalizerModal .category-radio-btn').forEach(btn => btn.classList.remove("active"));
    const parent = input.closest(".category-radio-btn");
    if (parent) parent.classList.add("active");
    currentNormCategory = input.value;
    if (currentNormScene) recomputeNormStats();
  });
});

function recomputeNormStats() {
  if (!currentNormScene || !currentNormFile) return;
  const clone = currentNormScene.clone(true);
  const info = normalizeSceneInPlace(clone, currentNormCategory);
  const triCount = countTriangles(clone);

  // Display friendly category names
  let categoryDisplay;
  if (currentNormCategory === "earring") categoryDisplay = "Earring (Stud Top)";
  else if (currentNormCategory === "necklace") categoryDisplay = "Necklace (Chain Top)";
  else if (currentNormCategory === "ring") categoryDisplay = "Ring (Band Top)";
  else if (currentNormCategory === "bracelet") categoryDisplay = "Bracelet (Band Top)";
  else categoryDisplay = currentNormCategory;

  normReportGrid.innerHTML = `
    <div class="norm-report-item">
      <div class="norm-report-label">Target Type</div>
      <div class="norm-report-val" style="color:var(--gold)">${categoryDisplay}</div>
    </div>
    <div class="norm-report-item">
      <div class="norm-report-label">Top-Center Anchor</div>
      <div class="norm-report-val">[${info.anchorPos.x.toFixed(4)}, ${info.anchorPos.y.toFixed(4)}, ${info.anchorPos.z.toFixed(4)}]</div>
    </div>
    <div class="norm-report-item">
      <div class="norm-report-label">Bounding Box (W × H × D)</div>
      <div class="norm-report-val">${info.size.x.toFixed(3)} × ${info.size.y.toFixed(3)} × ${info.size.z.toFixed(3)}</div>
    </div>
    <div class="norm-report-item">
      <div class="norm-report-label">Triangles &amp; Size</div>
      <div class="norm-report-val">${triCount.toLocaleString()} Δ • ${(currentNormFile.size / 1024 / 1024).toFixed(2)} MB</div>
    </div>
  `;
  normReportCard.style.display = "block";
  executeNormDownloadBtn.disabled = false;
}

if (normGlbFileInput) {
  normGlbFileInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    currentNormFile = file;
    normDropzoneText.innerHTML = `<strong style="color:#a3f7b5">${file.name}</strong><span>Analyzing 3D geometry…</span>`;
    executeNormDownloadBtn.disabled = true;

    const url = URL.createObjectURL(file);
    gltfLoader.load(
      url,
      (gltf) => {
        currentNormScene = gltf.scene;
        recomputeNormStats();
        normDropzoneText.innerHTML = `<strong style="color:#a3f7b5">${file.name}</strong><span>✓ Geometry analyzed & ready to export</span>`;
      },
      undefined,
      (err) => {
        console.error(err);
        alert("Failed to load GLB file. Ensure it is a valid 3D model.");
        normDropzoneText.innerHTML = `<strong>Error loading file</strong><span>Please try another .glb file</span>`;
      }
    );
  });
}

if (executeNormDownloadBtn) {
  executeNormDownloadBtn.addEventListener("click", async () => {
    if (!currentNormScene || !currentNormFile) return;
    executeNormDownloadBtn.disabled = true;
    executeNormDownloadBtn.innerHTML = `<svg class="spinning" width="14" height="14" stroke="currentColor" fill="none"><use href="#ic-refresh"/></svg> Exporting GLB…`;

    try {
      const clone = currentNormScene.clone(true);
      const res = await normalizeAndExportModel(clone, currentNormCategory, currentNormFile.name);
      downloadBlob(res.blob, res.filename);
      showToast(`✓ Downloaded "${res.filename}"`);
      setTimeout(() => {
        closeNormalizerModal();
      }, 600);
    } catch (err) {
      console.error(err);
      alert("Failed to export normalized GLB: " + err.message);
      executeNormDownloadBtn.disabled = false;
      executeNormDownloadBtn.innerHTML = `<svg width="14" height="14" stroke="currentColor"><use href="#ic-download"/></svg> Normalize &amp; Download .GLB`;
    }
  });
}

// ─── Model instance management ────────────────────────────────────────────────

function clearInstances() {
  [currentModel, currentModelLeft].forEach((m) => { if (m) scene.remove(m); });
  currentModel     = null;
  currentModelLeft = null;
}

function rebuildModelInstances() {
  clearInstances();
  resetSmoothers();
  if (!modelTemplate) return;

  const box    = new THREE.Box3().setFromObject(modelTemplate);
  const sphere = box.getBoundingSphere(new THREE.Sphere());

  // Normalize scale so anchors.js multipliers behave consistently regardless
  // of what units the source file was authored in.
  normalizeScale = sphere.radius > 0.0001 ? 0.5 / sphere.radius : 1;

  // Auto-compute anchor from bounding box (raw Tripo3D GLBs work with no
  // pre-processing). Prefers an embedded "Anchor" node if one exists.
  anchorInfo = computeAnchorInfo(modelTemplate, box, jewelryType);

  const triCount = countTriangles(modelTemplate);
  preflightReport.textContent = formatPreflightReport({
    triCount,
    boundingRadius: sphere.radius,
    normalizeScale,
    hasAnchorNode: !!findAnchorNode(modelTemplate),
    pcaGuess: null,
  });

  currentModel = modelTemplate.clone(true);
  
  // PHASE 1.3: Enable shadows and enhance materials for realism
  currentModel.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      
      // Enhance materials for better PBR rendering
      if (child.material) {
        // If material is MeshStandardMaterial or MeshPhysicalMaterial, enhance it
        if (child.material.isMeshStandardMaterial || child.material.isMeshPhysicalMaterial) {
          child.material.envMapIntensity = 1.0;
          
          // Detect metallic materials (gold, silver, etc.) and boost emissive for bloom
          if (child.material.metalness > 0.7) {
            child.material.emissive = child.material.color.clone().multiplyScalar(0.1);
            child.material.emissiveIntensity = 0.2;
          }
          
          // If material name suggests it's a gemstone, add sparkle
          const matName = (child.material.name || child.name || '').toLowerCase();
          if (matName.includes('diamond') || matName.includes('gem') || matName.includes('stone') || child.material.transparent) {
            child.material.emissive = new THREE.Color(0xffffff);
            child.material.emissiveIntensity = 0.3;
            child.material.roughness = Math.min(child.material.roughness, 0.1);
          }
        }
      }
    }
  });
  
  scene.add(currentModel);
  
  if (jewelryType === "earring") {
    currentModelLeft = modelTemplate.clone(true);
    
    // Apply same enhancements to left earring
    currentModelLeft.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.material && (child.material.isMeshStandardMaterial || child.material.isMeshPhysicalMaterial)) {
          child.material.envMapIntensity = 1.0;
          if (child.material.metalness > 0.7) {
            child.material.emissive = child.material.color.clone().multiplyScalar(0.1);
            child.material.emissiveIntensity = 0.2;
          }
          const matName = (child.material.name || child.name || '').toLowerCase();
          if (matName.includes('diamond') || matName.includes('gem') || matName.includes('stone') || child.material.transparent) {
            child.material.emissive = new THREE.Color(0xffffff);
            child.material.emissiveIntensity = 0.3;
            child.material.roughness = Math.min(child.material.roughness, 0.1);
          }
        }
      }
    });
    
    scene.add(currentModelLeft);
  }
}

// ─── Calibration state ────────────────────────────────────────────────────────

let anchorInfo    = null;
let normalizeScale= 1;
let calibration   = defaultCalibration();

// ─── Smoothing filters (One Euro Filter) ─────────────────────────────────────
// "main" → necklace / right earring. "left" → left earring.
// Reset whenever asset or type changes so old motion history doesn't bleed in.

function makeSmootherSet() {
  return {
    pos:   new Vector3Filter  ({ minCutoff: 1.0, beta: 0.5, dCutoff: 1.0 }),
    quat:  new QuaternionFilter({ minFactor: 0.15, maxFactor: 0.9 }),
    scale: new OneEuroFilter  ({ minCutoff: 1.0, beta: 0.4 }),
  };
}
let smoothers = { main: makeSmootherSet(), left: makeSmootherSet() };

let jitterTrackers    = { main: new JitterTracker(), left: new JitterTracker() };
let trackingLossTimers= { face: new TrackingLossTimer(), pose: new TrackingLossTimer(), hand: new TrackingLossTimer() };

function resetSmoothers() {
  smoothers.main.pos.reset();
  smoothers.main.quat.reset();
  smoothers.main.scale.reset();
  smoothers.left.pos.reset();
  smoothers.left.quat.reset();
  smoothers.left.scale.reset();
  jitterTrackers.main.reset();
  jitterTrackers.left.reset();
  trackingLossTimers.face = new TrackingLossTimer();
  trackingLossTimers.pose = new TrackingLossTimer();
  trackingLossTimers.hand = new TrackingLossTimer();
}

// ─── Calibration UI ───────────────────────────────────────────────────────────

const calibEls = {
  rotX: document.getElementById("rotX"), rotY: document.getElementById("rotY"),
  rotZ: document.getElementById("rotZ"), posX: document.getElementById("posX"),
  posY: document.getElementById("posY"), posZ: document.getElementById("posZ"),
  scaleMul: document.getElementById("scaleMul"),
};
const calibLabels = {
  rotX: document.getElementById("rotXVal"), rotY: document.getElementById("rotYVal"),
  rotZ: document.getElementById("rotZVal"), posX: document.getElementById("posXVal"),
  posY: document.getElementById("posYVal"), posZ: document.getElementById("posZVal"),
  scaleMul: document.getElementById("scaleMulVal"),
};
const calibStatus   = document.getElementById("calibStatus");
const calibDriftNote= document.getElementById("calibDriftNote");
const renderWarning = document.getElementById("renderWarning");
const saveCalibBtn  = document.getElementById("saveCalib");
const resetCalibBtn = document.getElementById("resetCalib");

function checkCalibDrift() {
  const rot = calibration.rotOffsetDeg;
  const pos = calibration.posOffset;
  const isDefault =
    rot.x === 0 && rot.y === 0 && rot.z === 0 &&
    pos.x === 0 && pos.y === 0 && pos.z === 0 &&
    calibration.scaleMul === 1;
  calibDriftNote.textContent = isDefault
    ? ""
    : "⚠ Sliders are not at default — if this is a new asset, click Reset.";
}

function syncCalibUIFromState() {
  calibEls.rotX.value    = calibration.rotOffsetDeg.x;
  calibEls.rotY.value    = calibration.rotOffsetDeg.y;
  calibEls.rotZ.value    = calibration.rotOffsetDeg.z;
  calibEls.posX.value    = calibration.posOffset.x;
  calibEls.posY.value    = calibration.posOffset.y;
  calibEls.posZ.value    = calibration.posOffset.z;
  calibEls.scaleMul.value= calibration.scaleMul;
  calibLabels.rotX.textContent    = calibration.rotOffsetDeg.x;
  calibLabels.rotY.textContent    = calibration.rotOffsetDeg.y;
  calibLabels.rotZ.textContent    = calibration.rotOffsetDeg.z;
  calibLabels.posX.textContent    = calibration.posOffset.x;
  calibLabels.posY.textContent    = calibration.posOffset.y;
  calibLabels.posZ.textContent    = calibration.posOffset.z;
  calibLabels.scaleMul.textContent= Number(calibration.scaleMul).toFixed(2);
  checkCalibDrift();
}

calibEls.rotX.addEventListener("input", (e) => { calibration.rotOffsetDeg.x = Number(e.target.value); calibLabels.rotX.textContent = e.target.value; checkCalibDrift(); });
calibEls.rotY.addEventListener("input", (e) => { calibration.rotOffsetDeg.y = Number(e.target.value); calibLabels.rotY.textContent = e.target.value; checkCalibDrift(); });
calibEls.rotZ.addEventListener("input", (e) => { calibration.rotOffsetDeg.z = Number(e.target.value); calibLabels.rotZ.textContent = e.target.value; checkCalibDrift(); });
calibEls.posX.addEventListener("input", (e) => { calibration.posOffset.x = Number(e.target.value); calibLabels.posX.textContent = e.target.value; checkCalibDrift(); });
calibEls.posY.addEventListener("input", (e) => { calibration.posOffset.y = Number(e.target.value); calibLabels.posY.textContent = e.target.value; checkCalibDrift(); });
calibEls.posZ.addEventListener("input", (e) => { calibration.posOffset.z = Number(e.target.value); calibLabels.posZ.textContent = e.target.value; checkCalibDrift(); });
calibEls.scaleMul.addEventListener("input", (e) => { calibration.scaleMul = Number(e.target.value); calibLabels.scaleMul.textContent = Number(e.target.value).toFixed(2); checkCalibDrift(); });

saveCalibBtn.addEventListener("click", () => {
  if (!currentAssetKey) { calibStatus.textContent = "Select a product first."; return; }
  saveCalibration(currentAssetKey, calibration);
  const name = typeof currentAssetKey === "string" ? currentAssetKey : currentAssetKey.name;
  calibStatus.textContent = `Saved ✓ — will auto-apply next time you load "${name}"`;
});

resetCalibBtn.addEventListener("click", () => {
  calibration = defaultCalibration();
  syncCalibUIFromState();
  if (currentAssetKey) clearCalibration(currentAssetKey);
  calibStatus.textContent = "Reset to defaults.";
});

// ─── Anchor helpers ───────────────────────────────────────────────────────────

function findAnchorNode(root) {
  let found = null;
  root.traverse((obj) => { if (!found && /anchor/i.test(obj.name)) found = obj; });
  return found;
}

/**
 * Returns { localPosition, localQuaternion } for the anchor point.
 *
 * Priority:
 *  1. An embedded "Anchor" node in the GLB (if asset was pre-processed).
 *  2. Auto-computed: top-center of bounding box, which is the correct
 *     attachment point for both earrings (stud tip) and necklaces (chain top).
 *     Raw Tripo3D GLBs work with zero pre-processing.
 */
function computeAnchorInfo(root, box, type) {
  const anchor = findAnchorNode(root);
  if (anchor) {
    return {
      localPosition:   anchor.position.clone(),
      localQuaternion: anchor.quaternion.clone(),
    };
  }
  // Auto: top-center of bounding box
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  return {
    localPosition:   new THREE.Vector3(cx, box.max.y, cz),
    localQuaternion: new THREE.Quaternion(), // identity
  };
}

// ─── Apply tracked transform to a mesh ───────────────────────────────────────

function applyTransform(mesh, rawT, smootherKey = "main") {
  if (!mesh || !rawT) { if (mesh) mesh.visible = false; return; }
  mesh.visible = true;

  const nowSec = performance.now() / 1000;
  const sm = smoothers[smootherKey];
  const smoothedPos  = sm.pos.filter(rawT.position, nowSec);
  const smoothedQuat = sm.quat.filter(rawT.quaternion);
  const smoothedScale= sm.scale.filter(rawT.scale, nowSec);
  const t = {
    position:   new THREE.Vector3(smoothedPos.x, smoothedPos.y, smoothedPos.z),
    quaternion: smoothedQuat,
    scale:      smoothedScale,
  };

  const s = t.scale * normalizeScale;
  mesh.scale.set(s, s, s);

  // anchorInfo is always set — solve for mesh pose so the anchor lands exactly
  // at the tracked target position with the tracked orientation.
  const invAnchorQuat = anchorInfo.localQuaternion.clone().invert();
  mesh.quaternion.copy(t.quaternion).multiply(invAnchorQuat);
  const offset = anchorInfo.localPosition.clone().multiplyScalar(s).applyQuaternion(mesh.quaternion);
  mesh.position.copy(t.position).sub(offset);

  // Per-asset calibration fine-tune (driven by sliders, saved/restored per asset)
  mesh.scale.multiplyScalar(calibration.scaleMul);
  const rot = calibration.rotOffsetDeg;
  mesh.quaternion.multiply(
    new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        THREE.MathUtils.degToRad(rot.x),
        THREE.MathUtils.degToRad(rot.y),
        THREE.MathUtils.degToRad(rot.z),
        "XYZ"
      )
    )
  );
  const po = calibration.posOffset;
  mesh.position.add(
    new THREE.Vector3(po.x, po.y, po.z)
      .multiplyScalar(mesh.scale.x)
      .applyQuaternion(mesh.quaternion)
  );

  // Safety warning if model drifts out of view
  const distFromCam = mesh.position.distanceTo(camera.position);
  const finalScale  = mesh.scale.x;
  renderWarning.textContent =
    distFromCam > 25 || finalScale < 0.001 || finalScale > 50
      ? `⚠ Model likely off-screen (dist: ${distFromCam.toFixed(1)}, scale: ${finalScale.toFixed(4)}). Check PX/PY/PZ, SC sliders or hit Reset.`
      : "";

  jitterTrackers[smootherKey].record(mesh.position);
}

// PHASE 5.4 & 5.4: Screenshot Capture with History Support

function captureScreenshot() {
  if (!video || !canvas) {
    showToast("Cannot capture: camera not initialized");
    return;
  }

  try {
    // Create off-screen canvas for compositing
    const captureCanvas = document.createElement('canvas');
    captureCanvas.width = video.videoWidth || 1280;
    captureCanvas.height = video.videoHeight || 720;
    const ctx = captureCanvas.getContext('2d');

    // Draw video frame (mirrored)
    ctx.save();
    ctx.scale(-1, 1);
    ctx.drawImage(video, -captureCanvas.width, 0, captureCanvas.width, captureCanvas.height);
    ctx.restore();

    // Render Three.js scene on top
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = captureCanvas.width;
    tempCanvas.height = captureCanvas.height;
    
    // Temporarily render at capture resolution
    const originalSize = renderer.getSize(new THREE.Vector2());
    renderer.setSize(captureCanvas.width, captureCanvas.height, false);
    renderer.render(scene, camera); // Use direct render for transparency
    
    // Get Three.js render
    const gl = renderer.getContext();
    const pixels = new Uint8Array(captureCanvas.width * captureCanvas.height * 4);
    gl.readPixels(0, 0, captureCanvas.width, captureCanvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    
    // Flip pixels (OpenGL Y is inverted) and composite
    const imgData = ctx.createImageData(captureCanvas.width, captureCanvas.height);
    for (let y = 0; y < captureCanvas.height; y++) {
      for (let x = 0; x < captureCanvas.width; x++) {
        const srcIdx = ((captureCanvas.height - 1 - y) * captureCanvas.width + x) * 4;
        const dstIdx = (y * captureCanvas.width + x) * 4;
        imgData.data[dstIdx] = pixels[srcIdx];
        imgData.data[dstIdx + 1] = pixels[srcIdx + 1];
        imgData.data[dstIdx + 2] = pixels[srcIdx + 2];
        imgData.data[dstIdx + 3] = pixels[srcIdx + 3];
      }
    }
    
    ctx.putImageData(imgData, 0, 0);
    
    // Restore original size
    renderer.setSize(originalSize.x, originalSize.y, false);

    // Convert to blob and download
    captureCanvas.toBlob(async (blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jewelry-tryon-${Date.now()}.jpg`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("📸 Screenshot saved!");
      
      // PHASE 5: Save to history
      if (activeProductId) {
        const product = [...(catalog.earrings || []), ...(catalog.necklaces || []), ...(catalog.rings || []), ...(catalog.bracelets || [])]
          .find(p => p.id === activeProductId);
        
        if (product) {
          await historyManager.save(product.id, product.name, activeCategory, blob);
          analytics.track('screenshot', { 
            productId: product.id, 
            category: activeCategory 
          });
        }
      }
      
      // Also offer sharing if Web Share API is available
      if (navigator.share && blob) {
        const file = new File([blob], a.download, { type: 'image/jpeg' });
        navigator.share({
          title: 'My Virtual Try-On',
          text: 'Check out this jewelry!',
          files: [file]
        }).catch(() => {}); // Silently fail if user cancels
      }
    }, 'image/jpeg', 0.92);

  } catch (error) {
    console.error('Screenshot capture failed:', error);
    showToast("Failed to capture screenshot");
  }
}

if (captureScreenshotBtn) {
  captureScreenshotBtn.addEventListener("click", captureScreenshot);
}

// ─── Webcam setup ─────────────────────────────────────────────────────────────

async function setupCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: 1280, height: 720, facingMode: "user" },
    audio: false,
  });
  video.srcObject = stream;
  await new Promise((res) => (video.onloadedmetadata = res));
  video.play();
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
}

// ─── Main detection loop ──────────────────────────────────────────────────────

let faceLandmarker, poseLandmarker, handLandmarker;
let frameCount = 0;
let fpsTimer   = performance.now();

async function detectLoop() {
  const now = performance.now();

  if (jewelryType === "earring") {
    const result = faceLandmarker.detectForVideo(video, now);
    const face   = remapLandmarksForCoverCrop(
      result.faceLandmarks?.[0], video, window.innerWidth, window.innerHeight
    );
    const matrix = result.facialTransformationMatrixes?.[0];

    if (face) {
      applyTransform(currentModel,     earringTransform(face, matrix, "right", screenToWorld), "main");
      applyTransform(currentModelLeft, earringTransform(face, matrix, "left",  screenToWorld), "left");
    } else {
      applyTransform(currentModel, null);
      applyTransform(currentModelLeft, null, "left");
    }
    updateLiveStatus(evaluateFacePose(face));

    const lostFace = trackingLossTimers.face.update(!!face);
    if (debugToggle.checked) {
      drawLandmarkDots(debugCanvas, face, { leftEar: FACE.LEFT_EAR, rightEar: FACE.RIGHT_EAR });
      if (face) {
        const rEar = face[FACE.RIGHT_EAR];
        const wt   = screenToWorld(rEar.x, rEar.y, rEar.z);
        metricsEl.textContent = computeMetrics("EARRING (right)", rEar,
          earringTransform(face, matrix, "right", screenToWorld), wt);
        drawOffsetLine(debugCanvas, camera, wt, currentModel?.position ?? null);
      } else {
        metricsEl.textContent = lostFace > 0
          ? `EARRING: no face detected (lost ${lostFace.toFixed(1)}s)`
          : "EARRING: no face detected";
      }
      stabilityReadout.textContent = `jitter: ${jitterTrackers.main.stdDev().toFixed(4)}`;
    }

  } else if (jewelryType === "necklace") {
    const result = poseLandmarker.detectForVideo(video, now);
    const pose   = remapLandmarksForCoverCrop(
      result.landmarks?.[0], video, window.innerWidth, window.innerHeight
    );
    const t = pose ? necklaceTransform(pose, screenToWorld) : null;
    applyTransform(currentModel, t);
    updateLiveStatus(evaluatePosePose(pose));

    const lostPose = trackingLossTimers.pose.update(!!pose);
    if (debugToggle.checked) {
      drawLandmarkDots(debugCanvas, pose, {
        leftShoulder:  POSE.LEFT_SHOULDER,
        rightShoulder: POSE.RIGHT_SHOULDER,
      });
      if (pose && t) {
        const l = pose[POSE.LEFT_SHOULDER], r = pose[POSE.RIGHT_SHOULDER];
        const mid = { x:(l.x+r.x)/2, y:(l.y+r.y)/2, z:(l.z+r.z)/2 };
        const wt  = screenToWorld(mid.x, mid.y, mid.z);
        metricsEl.textContent = computeMetrics("NECKLACE", mid, t, wt);
        drawOffsetLine(debugCanvas, camera, wt, currentModel?.position ?? null);
      } else {
        metricsEl.textContent = lostPose > 0
          ? `NECKLACE: no pose detected (lost ${lostPose.toFixed(1)}s)`
          : "NECKLACE: no pose detected";
      }
      stabilityReadout.textContent = `jitter: ${jitterTrackers.main.stdDev().toFixed(4)}`;
    }
  
  } else if (jewelryType === "ring") {
    const result = handLandmarker.detectForVideo(video, now);
    const hand   = remapLandmarksForCoverCrop(
      result.landmarks?.[0], video, window.innerWidth, window.innerHeight
    );
    const t = hand ? ringTransform(hand, screenToWorld) : null;
    applyTransform(currentModel, t);
    updateLiveStatus({ ok: !!hand, message: hand ? "Position looks good" : "Show your hand to the camera" });

    const lostHand = trackingLossTimers.hand?.update(!!hand) || 0;
    if (debugToggle.checked) {
      if (hand) {
        const mcp = hand[HAND.MIDDLE_MCP];
        const tip = hand[HAND.MIDDLE_TIP];
        drawLandmarkDots(debugCanvas, hand, { mcp: HAND.MIDDLE_MCP, tip: HAND.MIDDLE_TIP });
        if (t) {
          const wt = screenToWorld(mcp.x, mcp.y, mcp.z);
          metricsEl.textContent = computeMetrics("RING", mcp, t, wt);
          drawOffsetLine(debugCanvas, camera, wt, currentModel?.position ?? null);
        }
      } else {
        metricsEl.textContent = lostHand > 0
          ? `RING: no hand detected (lost ${lostHand.toFixed(1)}s)`
          : "RING: no hand detected";
      }
      stabilityReadout.textContent = `jitter: ${jitterTrackers.main.stdDev().toFixed(4)}`;
    }
  
  } else if (jewelryType === "bracelet") {
    const result = handLandmarker.detectForVideo(video, now);
    const hand   = remapLandmarksForCoverCrop(
      result.landmarks?.[0], video, window.innerWidth, window.innerHeight
    );
    const t = hand ? braceletTransform(hand, screenToWorld) : null;
    applyTransform(currentModel, t);
    updateLiveStatus({ ok: !!hand, message: hand ? "Position looks good" : "Show your hand to the camera" });

    const lostHand = trackingLossTimers.hand?.update(!!hand) || 0;
    if (debugToggle.checked) {
      if (hand) {
        const wrist = hand[HAND.WRIST];
        drawLandmarkDots(debugCanvas, hand, { wrist: HAND.WRIST });
        if (t) {
          const wt = screenToWorld(wrist.x, wrist.y, wrist.z);
          metricsEl.textContent = computeMetrics("BRACELET", wrist, t, wt);
          drawOffsetLine(debugCanvas, camera, wt, currentModel?.position ?? null);
        }
      } else {
        metricsEl.textContent = lostHand > 0
          ? `BRACELET: no hand detected (lost ${lostHand.toFixed(1)}s)`
          : "BRACELET: no hand detected";
      }
      stabilityReadout.textContent = `jitter: ${jitterTrackers.main.stdDev().toFixed(4)}`;
    }
  }

  // PHASE 1 & 6: Render with post-processing and performance monitoring
  const perfMetrics = qualityManager.update();
  
  // Direct rendering maintains video transparency
  // Post-processing (bloom) is challenging with alpha transparency over video
  // For production: consider selective bloom using render layers or custom shader
  renderer.render(scene, camera);
  
  // PHASE 6: Display performance metrics if debug enabled
  if (debugToggle.checked) {
    const report = perfMetrics;
    status.textContent = `fps: ${report.fps} (${report.quality})`;
  }

  frameCount++;
  if (now - fpsTimer > 1000) {
    if (!debugToggle.checked) {
      status.textContent = `fps: ${frameCount}`;
    }
    frameCount = 0;
    fpsTimer   = now;
  }

  requestAnimationFrame(detectLoop);
}

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init() {
  try {
    await setupCamera();
    hint.textContent = "Loading MediaPipe models (first load ~10–20s)…";
    const trackers = await initTrackers();
    faceLandmarker = trackers.faceLandmarker;
    poseLandmarker = trackers.poseLandmarker;
    handLandmarker = trackers.handLandmarker;

    // Apply initial category from URL param and render
    await loadCatalog();
    renderPoseGuide(jewelryType);

    // Sync tab active state with initial category
    document.querySelectorAll(".cat-tab").forEach(tab => {
      tab.classList.toggle("active", tab.dataset.cat === activeCategory);
    });

    hint.textContent = "Select a product from the catalog";
    
    // PHASE 5: Track session start
    analytics.track('session_start', {
      device: mobileOptimizer.isMobile ? 'mobile' : 'desktop',
      quality: qualityManager.currentQuality
    });
    
    requestAnimationFrame(detectLoop);
  } catch (err) {
    console.error(err);
    hint.textContent = "Error: " + err.message + " (camera permission or HTTPS/localhost required)";
  }
}

// PHASE 6: Cleanup on page unload
window.addEventListener('beforeunload', () => {
  // Log analytics
  const summary = analytics.getSummary();
  console.log('[VTO Analytics] Session Summary:', summary);
  
  // Cleanup memory
  memoryManager.cleanup();
});

init();