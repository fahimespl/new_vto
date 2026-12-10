/**
 * PHASE 5: Advanced Features Module
 * 
 * Collection of advanced UX features:
 * - Try-on history & comparison
 * - Multi-hand support
 * - Skin tone detection
 * - Virtual lighting controls
 * - Social sharing enhancements
 */

import * as THREE from "three";

/**
 * PHASE 5.5: Try-On History Manager
 * Stores user's try-on sessions for comparison
 */
export class TryOnHistoryManager {
  constructor(maxItems = 20) {
    this.maxItems = maxItems;
    this.storageKey = 'vto_history';
  }
  
  /**
   * Save current try-on to history
   */
  async save(productId, productName, category, screenshotBlob) {
    try {
      const history = this.getHistory();
      
      // Convert blob to base64 for localStorage
      const base64 = await this.blobToBase64(screenshotBlob);
      
      const entry = {
        id: Date.now() + '_' + productId,
        productId,
        productName,
        category,
        image: base64,
        timestamp: Date.now(),
        date: new Date().toISOString()
      };
      
      // Add to beginning
      history.unshift(entry);
      
      // Limit size
      if (history.length > this.maxItems) {
        history.splice(this.maxItems);
      }
      
      localStorage.setItem(this.storageKey, JSON.stringify(history));
      return entry;
      
    } catch (error) {
      console.error('Failed to save history:', error);
      return null;
    }
  }
  
  /**
   * Get all history items
   */
  getHistory() {
    try {
      const data = localStorage.getItem(this.storageKey);
      return data ? JSON.parse(data) : [];
    } catch (error) {
      console.error('Failed to load history:', error);
      return [];
    }
  }
  
  /**
   * Get history for specific category
   */
  getByCategory(category) {
    return this.getHistory().filter(item => item.category === category);
  }
  
  /**
   * Delete history item
   */
  delete(entryId) {
    const history = this.getHistory().filter(item => item.id !== entryId);
    localStorage.setItem(this.storageKey, JSON.stringify(history));
  }
  
  /**
   * Clear all history
   */
  clear() {
    localStorage.removeItem(this.storageKey);
  }
  
  /**
   * Helper: Convert blob to base64
   */
  blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
  
  /**
   * Helper: Convert base64 to blob
   */
  base64ToBlob(base64) {
    const parts = base64.split(',');
    const contentType = parts[0].match(/:(.*?);/)[1];
    const raw = atob(parts[1]);
    const array = new Uint8Array(raw.length);
    
    for (let i = 0; i < raw.length; i++) {
      array[i] = raw.charCodeAt(i);
    }
    
    return new Blob([array], { type: contentType });
  }
}

/**
 * PHASE 5.1: Skin Tone Detection & Matching
 * Samples skin color from face and suggests jewelry colors
 */
export class SkinToneAnalyzer {
  constructor() {
    this.currentTone = null;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
  }
  
  /**
   * Detect skin tone from video frame
   */
  detect(video, faceLandmarks) {
    if (!faceLandmarks || faceLandmarks.length === 0) return null;
    
    try {
      // Sample from cheek area (MediaPipe landmark ~123)
      const cheekLandmark = faceLandmarks[123] || faceLandmarks[50];
      
      this.canvas.width = video.videoWidth;
      this.canvas.height = video.videoHeight;
      this.ctx.drawImage(video, 0, 0);
      
      // Sample 20x20 patch
      const x = Math.floor(cheekLandmark.x * this.canvas.width);
      const y = Math.floor(cheekLandmark.y * this.canvas.height);
      const patchSize = 20;
      
      const imageData = this.ctx.getImageData(
        Math.max(0, x - patchSize / 2),
        Math.max(0, y - patchSize / 2),
        patchSize,
        patchSize
      );
      
      // Calculate average color
      let r = 0, g = 0, b = 0, count = 0;
      
      for (let i = 0; i < imageData.data.length; i += 4) {
        r += imageData.data[i];
        g += imageData.data[i + 1];
        b += imageData.data[i + 2];
        count++;
      }
      
      r = Math.floor(r / count);
      g = Math.floor(g / count);
      b = Math.floor(b / count);
      
      this.currentTone = { r, g, b };
      
      // Classify skin tone (Fitzpatrick scale approximation)
      const brightness = (r + g + b) / 3;
      let category = 'medium';
      
      if (brightness > 200) category = 'very-light';
      else if (brightness > 170) category = 'light';
      else if (brightness > 140) category = 'medium';
      else if (brightness > 110) category = 'dark';
      else category = 'very-dark';
      
      return {
        rgb: this.currentTone,
        hex: this.rgbToHex(r, g, b),
        brightness,
        category,
        recommendations: this.getRecommendations(category)
      };
      
    } catch (error) {
      console.error('Skin tone detection failed:', error);
      return null;
    }
  }
  
  /**
   * Get jewelry color recommendations based on skin tone
   */
  getRecommendations(category) {
    const recommendations = {
      'very-light': {
        metals: ['Rose Gold', 'White Gold', 'Silver'],
        gems: ['Sapphire', 'Emerald', 'Ruby'],
        avoid: ['Yellow Gold (too warm)']
      },
      'light': {
        metals: ['Yellow Gold', 'Rose Gold', 'White Gold'],
        gems: ['Diamond', 'Aquamarine', 'Topaz'],
        avoid: []
      },
      'medium': {
        metals: ['Gold', 'Rose Gold', 'Bronze'],
        gems: ['All colors work well'],
        avoid: []
      },
      'dark': {
        metals: ['Gold', 'Copper', 'Rose Gold'],
        gems: ['Vibrant colors: Turquoise, Coral'],
        avoid: ['Silver (low contrast)']
      },
      'very-dark': {
        metals: ['Gold', 'Copper', 'Brass'],
        gems: ['Bright colors: Citrine, Amethyst'],
        avoid: ['Silver, White Gold']
      }
    };
    
    return recommendations[category] || recommendations['medium'];
  }
  
  /**
   * Apply subtle color adjustment to jewelry material
   */
  applyTintToMaterial(material, strength = 0.1) {
    if (!this.currentTone || !material) return;
    
    const tint = new THREE.Color(
      this.currentTone.r / 255,
      this.currentTone.g / 255,
      this.currentTone.b / 255
    );
    
    // Subtle lerp toward skin tone for warmth matching
    if (material.color) {
      material.color.lerp(tint, strength);
    }
  }
  
  rgbToHex(r, g, b) {
    return '#' + [r, g, b]
      .map(x => x.toString(16).padStart(2, '0'))
      .join('');
  }
}

/**
 * PHASE 5.2: Multi-Hand Support Manager
 * Renders jewelry on both hands simultaneously
 */
export class MultiHandManager {
  constructor(scene) {
    this.scene = scene;
    this.hands = new Map(); // handId => { model, transform }
    this.maxHands = 2;
  }
  
  /**
   * Update with hand tracking results
   */
  update(handResults, modelTemplate, transformFunction, screenToWorld) {
    if (!handResults || !handResults.landmarks) return;
    
    const detectedHands = handResults.landmarks.length;
    
    // Update each detected hand
    for (let i = 0; i < Math.min(detectedHands, this.maxHands); i++) {
      const handId = `hand_${i}`;
      const landmarks = handResults.landmarks[i];
      const handedness = handResults.handedness?.[i]?.categoryName || 'Unknown';
      
      // Create model if needed
      if (!this.hands.has(handId) && modelTemplate) {
        const model = modelTemplate.clone(true);
        this.scene.add(model);
        this.hands.set(handId, { model, handedness });
      }
      
      // Compute transform
      const hand = this.hands.get(handId);
      if (hand) {
        const transform = transformFunction(landmarks, screenToWorld);
        if (transform) {
          hand.model.position.copy(transform.position);
          hand.model.quaternion.copy(transform.quaternion);
          hand.model.scale.setScalar(transform.scale);
          hand.model.visible = true;
        } else {
          hand.model.visible = false;
        }
      }
    }
    
    // Hide extra hands
    for (let i = detectedHands; i < this.maxHands; i++) {
      const handId = `hand_${i}`;
      const hand = this.hands.get(handId);
      if (hand) hand.model.visible = false;
    }
  }
  
  /**
   * Clean up all hand models
   */
  clear() {
    this.hands.forEach(hand => {
      if (hand.model) {
        this.scene.remove(hand.model);
      }
    });
    this.hands.clear();
  }
  
  /**
   * Get number of currently visible hands
   */
  getActiveHandCount() {
    let count = 0;
    this.hands.forEach(hand => {
      if (hand.model && hand.model.visible) count++;
    });
    return count;
  }
}

/**
 * PHASE 5: Virtual Lighting Controller
 * Allows users to adjust lighting in real-time
 */
export class VirtualLightingController {
  constructor(scene) {
    this.scene = scene;
    this.lights = {
      ambient: null,
      key: null,
      fill: null,
      rim: null
    };
    
    this.presets = {
      'studio': { ambient: 0.6, key: 1.5, fill: 0.4, rim: 0.8 },
      'natural': { ambient: 0.8, key: 1.2, fill: 0.6, rim: 0.4 },
      'dramatic': { ambient: 0.3, key: 2.0, fill: 0.2, rim: 1.2 },
      'soft': { ambient: 0.9, key: 0.8, fill: 0.7, rim: 0.3 }
    };
    
    this.currentPreset = 'studio';
  }
  
  /**
   * Find lights in scene
   */
  init() {
    this.scene.traverse(obj => {
      if (obj.isAmbientLight) this.lights.ambient = obj;
      if (obj.isDirectionalLight) {
        // Identify by position
        if (obj.position.y > 3) this.lights.key = obj;
        else if (obj.position.y < 0) this.lights.fill = obj;
        else this.lights.rim = obj;
      }
    });
  }
  
  /**
   * Apply lighting preset
   */
  applyPreset(presetName) {
    const preset = this.presets[presetName];
    if (!preset) return;
    
    if (this.lights.ambient) this.lights.ambient.intensity = preset.ambient;
    if (this.lights.key) this.lights.key.intensity = preset.key;
    if (this.lights.fill) this.lights.fill.intensity = preset.fill;
    if (this.lights.rim) this.lights.rim.intensity = preset.rim;
    
    this.currentPreset = presetName;
  }
  
  /**
   * Adjust individual light
   */
  adjustLight(lightName, intensity) {
    const light = this.lights[lightName];
    if (light) {
      light.intensity = Math.max(0, Math.min(3.0, intensity));
    }
  }
  
  /**
   * Get current lighting values
   */
  getCurrentValues() {
    return {
      ambient: this.lights.ambient?.intensity || 0,
      key: this.lights.key?.intensity || 0,
      fill: this.lights.fill?.intensity || 0,
      rim: this.lights.rim?.intensity || 0,
      preset: this.currentPreset
    };
  }
}

/**
 * PHASE 5: Comparison Mode
 * Side-by-side or overlay comparison of different jewelry
 */
export class ComparisonMode {
  constructor() {
    this.items = [];
    this.maxItems = 4;
    this.mode = 'side-by-side'; // 'side-by-side', 'overlay', 'grid'
  }
  
  /**
   * Add item to comparison
   */
  addItem(productId, screenshotBlob) {
    if (this.items.length >= this.maxItems) {
      this.items.shift(); // Remove oldest
    }
    
    this.items.push({
      id: productId,
      image: URL.createObjectURL(screenshotBlob),
      timestamp: Date.now()
    });
  }
  
  /**
   * Remove item from comparison
   */
  removeItem(index) {
    if (this.items[index]) {
      URL.revokeObjectURL(this.items[index].image);
      this.items.splice(index, 1);
    }
  }
  
  /**
   * Clear all comparison items
   */
  clear() {
    this.items.forEach(item => URL.revokeObjectURL(item.image));
    this.items = [];
  }
  
  /**
   * Get comparison layout
   */
  getLayout() {
    return {
      mode: this.mode,
      items: this.items,
      count: this.items.length
    };
  }
  
  /**
   * Set comparison mode
   */
  setMode(mode) {
    if (['side-by-side', 'overlay', 'grid'].includes(mode)) {
      this.mode = mode;
    }
  }
}

/**
 * PHASE 5: Analytics Tracker
 * Track user interactions for optimization
 */
export class VTOAnalytics {
  constructor() {
    this.sessionStart = Date.now();
    this.events = [];
    this.maxEvents = 100;
  }
  
  /**
   * Track event
   */
  track(eventName, data = {}) {
    this.events.push({
      name: eventName,
      data,
      timestamp: Date.now(),
      sessionTime: Date.now() - this.sessionStart
    });
    
    // Limit size
    if (this.events.length > this.maxEvents) {
      this.events.shift();
    }
    
    // Log to console in development
    if (window.location.hostname === 'localhost') {
      console.log(`[VTO Analytics] ${eventName}`, data);
    }
  }
  
  /**
   * Get session summary
   */
  getSummary() {
    const duration = Date.now() - this.sessionStart;
    const categories = [...new Set(this.events.map(e => e.data.category))];
    const products = [...new Set(this.events.map(e => e.data.productId))].filter(Boolean);
    
    return {
      duration: Math.floor(duration / 1000), // seconds
      events: this.events.length,
      categoriesViewed: categories.length,
      productsViewed: products.length,
      screenshots: this.events.filter(e => e.name === 'screenshot').length
    };
  }
  
  /**
   * Export events for analysis
   */
  export() {
    return {
      sessionId: `session_${this.sessionStart}`,
      summary: this.getSummary(),
      events: this.events
    };
  }
}
