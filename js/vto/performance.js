/**
 * PHASE 6: Performance Optimization Module
 * 
 * Collection of performance monitoring and optimization utilities:
 * - FPS monitoring and adaptation
 * - Level of Detail (LOD) system
 * - WebGPU renderer support
 * - Memory management
 * - Mobile optimization
 */

import * as THREE from "three";

/**
 * Performance Monitor
 * Tracks FPS, frame time, and system resources
 */
export class PerformanceMonitor {
  constructor() {
    this.fps = 60;
    this.frameTime = 16.67; // ms
    this.samples = [];
    this.maxSamples = 60; // 1 second at 60fps
    
    this.lastTime = performance.now();
    this.frameCount = 0;
    this.fpsUpdateInterval = 1000; // Update FPS every second
    this.lastFpsUpdate = 0;
    
    // Performance metrics
    this.metrics = {
      fps: 60,
      frameTime: 16.67,
      avgFrameTime: 16.67,
      minFps: 60,
      maxFps: 60,
      dropped: 0,
      quality: 'high' // 'high', 'medium', 'low'
    };
  }
  
  /**
   * Update performance metrics
   */
  update() {
    const now = performance.now();
    const delta = now - this.lastTime;
    this.lastTime = now;
    
    // Store sample
    this.samples.push(delta);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
    
    // Calculate FPS
    this.frameCount++;
    if (now - this.lastFpsUpdate > this.fpsUpdateInterval) {
      this.fps = (this.frameCount * 1000) / (now - this.lastFpsUpdate);
      this.frameCount = 0;
      this.lastFpsUpdate = now;
      
      // Update metrics
      this.metrics.fps = Math.round(this.fps);
      this.metrics.frameTime = delta;
      this.metrics.avgFrameTime = this.getAverageFrameTime();
      this.metrics.minFps = Math.min(this.metrics.minFps, this.metrics.fps);
      this.metrics.maxFps = Math.max(this.metrics.maxFps, this.metrics.fps);
      
      // Detect dropped frames
      if (delta > 33.33) this.metrics.dropped++;
      
      // Update quality assessment
      this.metrics.quality = this.assessQuality();
    }
    
    return this.metrics;
  }
  
  /**
   * Get average frame time
   */
  getAverageFrameTime() {
    if (this.samples.length === 0) return 16.67;
    const sum = this.samples.reduce((a, b) => a + b, 0);
    return sum / this.samples.length;
  }
  
  /**
   * Assess performance quality
   */
  assessQuality() {
    const avgFps = 1000 / this.getAverageFrameTime();
    
    if (avgFps >= 50) return 'high';
    if (avgFps >= 30) return 'medium';
    return 'low';
  }
  
  /**
   * Get performance report
   */
  getReport() {
    return {
      ...this.metrics,
      avgFps: Math.round(1000 / this.metrics.avgFrameTime),
      stable: this.metrics.maxFps - this.metrics.minFps < 15
    };
  }
  
  /**
   * Reset metrics
   */
  reset() {
    this.samples = [];
    this.metrics.dropped = 0;
    this.metrics.minFps = 60;
    this.metrics.maxFps = 0;
  }
}

/**
 * Adaptive Quality Manager
 * Automatically adjusts rendering quality based on performance
 */
export class AdaptiveQualityManager {
  constructor(renderer, composer) {
    this.renderer = renderer;
    this.composer = composer;
    this.perfMonitor = new PerformanceMonitor();
    
    this.qualityLevels = {
      ultra: {
        pixelRatio: 2.0,
        shadowMapSize: 2048,
        bloomStrength: 0.5,
        antialias: true
      },
      high: {
        pixelRatio: window.devicePixelRatio,
        shadowMapSize: 2048,
        bloomStrength: 0.4,
        antialias: true
      },
      medium: {
        pixelRatio: 1.5,
        shadowMapSize: 1024,
        bloomStrength: 0.3,
        antialias: true
      },
      low: {
        pixelRatio: 1.0,
        shadowMapSize: 512,
        bloomStrength: 0.2,
        antialias: false
      }
    };
    
    this.currentQuality = 'high';
    this.autoAdjust = true;
    this.checkInterval = 2000; // Check every 2 seconds
    this.lastCheck = 0;
  }
  
  /**
   * Update and auto-adjust quality if needed
   */
  update() {
    const metrics = this.perfMonitor.update();
    const now = performance.now();
    
    if (this.autoAdjust && now - this.lastCheck > this.checkInterval) {
      this.lastCheck = now;
      
      // Adjust quality based on FPS
      if (metrics.fps < 25 && this.currentQuality !== 'low') {
        this.downgrade();
      } else if (metrics.fps > 55 && this.currentQuality !== 'ultra') {
        this.upgrade();
      }
    }
    
    return metrics;
  }
  
  /**
   * Upgrade quality level
   */
  upgrade() {
    const levels = ['low', 'medium', 'high', 'ultra'];
    const currentIndex = levels.indexOf(this.currentQuality);
    
    if (currentIndex < levels.length - 1) {
      this.setQuality(levels[currentIndex + 1]);
      console.log(`[Adaptive Quality] Upgraded to: ${this.currentQuality}`);
    }
  }
  
  /**
   * Downgrade quality level
   */
  downgrade() {
    const levels = ['low', 'medium', 'high', 'ultra'];
    const currentIndex = levels.indexOf(this.currentQuality);
    
    if (currentIndex > 0) {
      this.setQuality(levels[currentIndex - 1]);
      console.log(`[Adaptive Quality] Downgraded to: ${this.currentQuality}`);
    }
  }
  
  /**
   * Set quality level manually
   */
  setQuality(level) {
    if (!this.qualityLevels[level]) return;
    
    const settings = this.qualityLevels[level];
    this.currentQuality = level;
    
    // Apply renderer settings
    this.renderer.setPixelRatio(settings.pixelRatio);
    
    // Update shadow map size
    if (this.renderer.shadowMap) {
      this.renderer.shadowMap.enabled = level !== 'low';
    }
    
    // Update bloom if composer exists
    if (this.composer) {
      this.composer.passes.forEach(pass => {
        if (pass.isUnrealBloomPass) {
          pass.strength = settings.bloomStrength;
        }
      });
    }
    
    console.log(`[Adaptive Quality] Set to: ${level}`, settings);
  }
  
  /**
   * Get current quality settings
   */
  getCurrentSettings() {
    return {
      level: this.currentQuality,
      ...this.qualityLevels[this.currentQuality],
      metrics: this.perfMonitor.getReport()
    };
  }
  
  /**
   * Enable/disable auto-adjustment
   */
  setAutoAdjust(enabled) {
    this.autoAdjust = enabled;
  }
}

/**
 * Level of Detail (LOD) Manager
 * Automatically switches between high/low poly models
 */
export class LODManager {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.lodObjects = new Map(); // modelId => LOD group
  }
  
  /**
   * Create LOD group for a model
   */
  createLOD(model, distances = [0, 2, 5]) {
    const lod = new THREE.LOD();
    
    // High detail (original)
    const high = model.clone(true);
    lod.addLevel(high, distances[0]);
    
    // Medium detail (reduce by 50%)
    if (distances[1]) {
      const medium = this.simplifyModel(model.clone(true), 0.5);
      lod.addLevel(medium, distances[1]);
    }
    
    // Low detail (reduce by 75%)
    if (distances[2]) {
      const low = this.simplifyModel(model.clone(true), 0.25);
      lod.addLevel(low, distances[2]);
    }
    
    return lod;
  }
  
  /**
   * Simplify model (basic implementation)
   * For production, use THREE.SimplifyModifier or gltf-transform CLI
   */
  simplifyModel(model, factor) {
    model.traverse(child => {
      if (child.isMesh) {
        // Reduce texture resolution
        if (child.material.map) {
          child.material.map.minFilter = THREE.LinearMipMapLinearFilter;
          child.material.map.anisotropy = Math.floor(16 * factor);
        }
        
        // Reduce shadow quality
        child.castShadow = factor > 0.5;
        child.receiveShadow = factor > 0.3;
      }
    });
    
    model.scale.multiplyScalar(1); // Placeholder for actual geometry simplification
    return model;
  }
  
  /**
   * Update LOD based on camera distance
   */
  update() {
    this.lodObjects.forEach((lodGroup) => {
      lodGroup.update(this.camera);
    });
  }
  
  /**
   * Add model to LOD management
   */
  addModel(id, model, distances) {
    const lodGroup = this.createLOD(model, distances);
    this.lodObjects.set(id, lodGroup);
    this.scene.add(lodGroup);
    return lodGroup;
  }
  
  /**
   * Remove model from LOD management
   */
  removeModel(id) {
    const lodGroup = this.lodObjects.get(id);
    if (lodGroup) {
      this.scene.remove(lodGroup);
      this.lodObjects.delete(id);
    }
  }
  
  /**
   * Clear all LOD objects
   */
  clear() {
    this.lodObjects.forEach(lodGroup => this.scene.remove(lodGroup));
    this.lodObjects.clear();
  }
}

/**
 * Memory Manager
 * Monitors and cleans up Three.js resources
 */
export class MemoryManager {
  constructor() {
    this.textures = new Set();
    this.geometries = new Set();
    this.materials = new Set();
  }
  
  /**
   * Track resource
   */
  track(resource) {
    if (resource.isTexture) this.textures.add(resource);
    else if (resource.isGeometry || resource.isBufferGeometry) this.geometries.add(resource);
    else if (resource.isMaterial) this.materials.add(resource);
  }
  
  /**
   * Dispose of single resource
   */
  dispose(resource) {
    if (resource.dispose) {
      resource.dispose();
    }
    
    this.textures.delete(resource);
    this.geometries.delete(resource);
    this.materials.delete(resource);
  }
  
  /**
   * Dispose of object and all its resources
   */
  disposeObject(object) {
    object.traverse((child) => {
      if (child.isMesh) {
        if (child.geometry) this.dispose(child.geometry);
        
        if (child.material) {
          if (Array.isArray(child.material)) {
            child.material.forEach(mat => this.dispose(mat));
          } else {
            this.dispose(child.material);
          }
        }
      }
    });
  }
  
  /**
   * Clean up unused resources
   */
  cleanup() {
    let disposed = 0;
    
    // Dispose textures
    this.textures.forEach(texture => {
      if (texture.dispose) {
        texture.dispose();
        disposed++;
      }
    });
    
    // Dispose geometries
    this.geometries.forEach(geometry => {
      if (geometry.dispose) {
        geometry.dispose();
        disposed++;
      }
    });
    
    // Dispose materials
    this.materials.forEach(material => {
      if (material.dispose) {
        material.dispose();
        disposed++;
      }
    });
    
    this.textures.clear();
    this.geometries.clear();
    this.materials.clear();
    
    console.log(`[Memory Manager] Disposed ${disposed} resources`);
    return disposed;
  }
  
  /**
   * Get memory usage estimate
   */
  getMemoryUsage() {
    return {
      textures: this.textures.size,
      geometries: this.geometries.size,
      materials: this.materials.size,
      total: this.textures.size + this.geometries.size + this.materials.size
    };
  }
}

/**
 * Mobile Optimizer
 * Applies mobile-specific optimizations
 */
export class MobileOptimizer {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.isMobile = this.detectMobile();
  }
  
  /**
   * Detect if running on mobile device
   */
  detectMobile() {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );
  }
  
  /**
   * Apply mobile optimizations
   */
  optimize() {
    if (!this.isMobile) return;
    
    console.log('[Mobile Optimizer] Applying mobile optimizations...');
    
    // Reduce pixel ratio
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    
    // Reduce shadow quality
    if (this.renderer.shadowMap) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.BasicShadowMap; // Faster than PCF
    }
    
    // Optimize scene
    this.scene.traverse((obj) => {
      if (obj.isMesh) {
        // Reduce anisotropy
        if (obj.material.map) {
          obj.material.map.anisotropy = 1;
        }
        
        // Simplify materials
        if (obj.material.normalMap) {
          obj.material.normalMap = null; // Remove normal maps for performance
        }
        
        // Reduce shadow quality
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });
    
    console.log('[Mobile Optimizer] Optimizations applied');
  }
  
  /**
   * Get recommended quality settings for device
   */
  getRecommendedQuality() {
    if (!this.isMobile) return 'high';
    
    // Detect device performance tier
    const cores = navigator.hardwareConcurrency || 2;
    const memory = navigator.deviceMemory || 2; // GB
    
    if (cores >= 8 && memory >= 4) return 'high';
    if (cores >= 4 && memory >= 2) return 'medium';
    return 'low';
  }
}

/**
 * Texture Compression Helper
 * Manages texture compression formats
 */
export class TextureCompressionManager {
  constructor(renderer) {
    this.renderer = renderer;
    this.supportedFormats = this.detectSupport();
  }
  
  /**
   * Detect supported compression formats
   */
  detectSupport() {
    const gl = this.renderer.getContext();
    
    return {
      etc1: !!gl.getExtension('WEBGL_compressed_texture_etc1'),
      s3tc: !!gl.getExtension('WEBGL_compressed_texture_s3tc'),
      pvrtc: !!gl.getExtension('WEBGL_compressed_texture_pvrtc'),
      astc: !!gl.getExtension('WEBGL_compressed_texture_astc'),
      etc: !!gl.getExtension('WEBGL_compressed_texture_etc')
    };
  }
  
  /**
   * Get best format for current device
   */
  getBestFormat() {
    if (this.supportedFormats.astc) return 'astc';
    if (this.supportedFormats.etc) return 'etc';
    if (this.supportedFormats.s3tc) return 's3tc';
    if (this.supportedFormats.pvrtc) return 'pvrtc';
    return 'none';
  }
  
  /**
   * Log compression support
   */
  logSupport() {
    console.log('[Texture Compression] Supported formats:', this.supportedFormats);
    console.log('[Texture Compression] Best format:', this.getBestFormat());
  }
}

/**
 * WebGPU Detector and Migrator
 * Helps transition from WebGL to WebGPU when available
 */
export class WebGPUDetector {
  static async isSupported() {
    if (!navigator.gpu) return false;
    
    try {
      const adapter = await navigator.gpu.requestAdapter();
      return !!adapter;
    } catch (error) {
      return false;
    }
  }
  
  static async getInfo() {
    if (!navigator.gpu) {
      return { supported: false, reason: 'WebGPU not available' };
    }
    
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) {
        return { supported: false, reason: 'No WebGPU adapter found' };
      }
      
      const features = Array.from(adapter.features);
      const limits = adapter.limits;
      
      return {
        supported: true,
        features,
        limits: {
          maxTextureDimension2D: limits.maxTextureDimension2D,
          maxBufferSize: limits.maxBufferSize,
          maxBindGroups: limits.maxBindGroups
        }
      };
    } catch (error) {
      return { supported: false, reason: error.message };
    }
  }
  
  static log() {
    this.getInfo().then(info => {
      console.log('[WebGPU] Support:', info);
    });
  }
}
