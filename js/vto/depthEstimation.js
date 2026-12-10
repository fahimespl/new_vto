/**
 * PHASE 2.1: Depth Estimation Module
 * 
 * Provides metric depth estimation to improve jewelry placement accuracy.
 * Uses a simplified depth estimation approach based on landmark triangulation.
 * 
 * For production, consider integrating:
 * - TensorFlow.js MiDaS model: @tensorflow-models/depth-estimation
 * - MediaPipe Face Geometry: face mesh with 3D metric coordinates
 */

import * as THREE from "three";

/**
 * Estimate real-world distance from camera based on facial/hand feature sizes
 * 
 * @param {Object} landmarks - MediaPipe landmarks
 * @param {string} type - 'face', 'hand', or 'pose'
 * @param {Function} screenToWorld - Coordinate mapping function
 * @returns {number} Estimated distance in meters
 */
export function estimateDepthFromLandmarks(landmarks, type, screenToWorld) {
  if (!landmarks || landmarks.length === 0) return 10; // Default depth
  
  try {
    if (type === 'face') {
      return estimateFaceDepth(landmarks, screenToWorld);
    } else if (type === 'hand') {
      return estimateHandDepth(landmarks, screenToWorld);
    } else if (type === 'pose') {
      return estimatePoseDepth(landmarks, screenToWorld);
    }
  } catch (error) {
    console.warn('Depth estimation failed:', error);
    return 10;
  }
  
  return 10;
}

/**
 * Estimate face depth based on inter-eye distance
 * Average human inter-pupillary distance (IPD) is ~63mm
 */
function estimateFaceDepth(landmarks, screenToWorld) {
  // Use eye landmarks (indices from MediaPipe Face Mesh)
  const LEFT_EYE = 33;
  const RIGHT_EYE = 263;
  
  if (!landmarks[LEFT_EYE] || !landmarks[RIGHT_EYE]) return 10;
  
  const leftEye = screenToWorld(landmarks[LEFT_EYE].x, landmarks[LEFT_EYE].y, landmarks[LEFT_EYE].z);
  const rightEye = screenToWorld(landmarks[RIGHT_EYE].x, landmarks[RIGHT_EYE].y, landmarks[RIGHT_EYE].z);
  
  const measuredIPD = leftEye.distanceTo(rightEye);
  const realIPD = 0.063; // 63mm in meters
  
  // Simple pinhole camera model: depth = (realSize * focalLength) / pixelSize
  // Approximate focal length based on typical webcam FOV
  const focalLength = 500; // pixels (approximate for 720p @ 60° FOV)
  const estimatedDepth = (realIPD * focalLength) / (measuredIPD * 100);
  
  // Clamp to reasonable range (0.3m to 3m)
  return Math.max(0.3, Math.min(3.0, estimatedDepth));
}

/**
 * Estimate hand depth based on palm width
 * Average human palm width is ~85mm
 */
function estimateHandDepth(landmarks, screenToWorld) {
  // Use wrist to middle finger base distance
  const WRIST = 0;
  const MIDDLE_MCP = 9;
  
  if (!landmarks[WRIST] || !landmarks[MIDDLE_MCP]) return 10;
  
  const wrist = screenToWorld(landmarks[WRIST].x, landmarks[WRIST].y, landmarks[WRIST].z);
  const middleMcp = screenToWorld(landmarks[MIDDLE_MCP].x, landmarks[MIDDLE_MCP].y, landmarks[MIDDLE_MCP].z);
  
  const measuredPalmLength = wrist.distanceTo(middleMcp);
  const realPalmLength = 0.10; // ~100mm in meters
  
  const focalLength = 500;
  const estimatedDepth = (realPalmLength * focalLength) / (measuredPalmLength * 100);
  
  return Math.max(0.2, Math.min(2.0, estimatedDepth));
}

/**
 * Estimate pose depth based on shoulder width
 * Average human shoulder width is ~400mm
 */
function estimatePoseDepth(landmarks, screenToWorld) {
  const LEFT_SHOULDER = 11;
  const RIGHT_SHOULDER = 12;
  
  if (!landmarks[LEFT_SHOULDER] || !landmarks[RIGHT_SHOULDER]) return 10;
  
  const leftShoulder = screenToWorld(landmarks[LEFT_SHOULDER].x, landmarks[LEFT_SHOULDER].y, landmarks[LEFT_SHOULDER].z);
  const rightShoulder = screenToWorld(landmarks[RIGHT_SHOULDER].x, landmarks[RIGHT_SHOULDER].y, landmarks[RIGHT_SHOULDER].z);
  
  const measuredShoulderWidth = leftShoulder.distanceTo(rightShoulder);
  const realShoulderWidth = 0.40; // 400mm in meters
  
  const focalLength = 500;
  const estimatedDepth = (realShoulderWidth * focalLength) / (measuredShoulderWidth * 100);
  
  return Math.max(0.5, Math.min(5.0, estimatedDepth));
}

/**
 * PHASE 2.2: Enhanced Landmark Position Refinement
 * 
 * Improves landmark accuracy by averaging multiple related points
 * and applying smoothing/correction based on anatomical constraints
 */
export class LandmarkRefiner {
  constructor() {
    this.history = new Map(); // Store landmark history for temporal smoothing
    this.maxHistoryLength = 5;
  }
  
  /**
   * Refine face landmarks for more accurate earlobe position
   */
  refineEarlobePosition(landmarks, side = 'left') {
    if (!landmarks) return null;
    
    // MediaPipe face mesh doesn't have exact earlobe, estimate from contour
    const EAR_REGION = side === 'left' 
      ? [234, 127, 162, 21, 54] // Left ear region landmarks
      : [454, 356, 389, 251, 284]; // Right ear region
    
    const earPoints = EAR_REGION
      .map(idx => landmarks[idx])
      .filter(lm => lm !== undefined);
    
    if (earPoints.length === 0) return null;
    
    // Compute weighted average (lower points get more weight for earlobe)
    const weights = [1.5, 1.2, 1.0, 0.8, 0.6]; // Prioritize lower landmarks
    let sumX = 0, sumY = 0, sumZ = 0, sumW = 0;
    
    earPoints.forEach((pt, idx) => {
      const w = weights[idx] || 1.0;
      sumX += pt.x * w;
      sumY += pt.y * w;
      sumZ += pt.z * w;
      sumW += w;
    });
    
    return {
      x: sumX / sumW,
      y: sumY / sumW,
      z: sumZ / sumW,
      visibility: earPoints[0].visibility
    };
  }
  
  /**
   * Refine finger landmarks for more stable ring placement
   */
  refineFingerPosition(landmarks, finger = 'middle') {
    if (!landmarks) return null;
    
    // Apply temporal smoothing to finger landmarks
    const FINGER_JOINTS = {
      middle: [9, 10, 11, 12], // MCP, PIP, DIP, TIP
      ring: [13, 14, 15, 16],
      index: [5, 6, 7, 8]
    };
    
    const joints = FINGER_JOINTS[finger] || FINGER_JOINTS.middle;
    
    // Store current frame
    const key = `${finger}_joints`;
    if (!this.history.has(key)) {
      this.history.set(key, []);
    }
    
    const history = this.history.get(key);
    history.push(joints.map(idx => landmarks[idx]));
    
    if (history.length > this.maxHistoryLength) {
      history.shift();
    }
    
    // Return temporally smoothed landmarks
    if (history.length === 1) {
      return joints.map(idx => landmarks[idx]);
    }
    
    return joints.map((idx, jointIdx) => {
      let sumX = 0, sumY = 0, sumZ = 0;
      history.forEach(frame => {
        if (frame[jointIdx]) {
          sumX += frame[jointIdx].x;
          sumY += frame[jointIdx].y;
          sumZ += frame[jointIdx].z;
        }
      });
      
      return {
        x: sumX / history.length,
        y: sumY / history.length,
        z: sumZ / history.length,
        visibility: landmarks[idx].visibility
      };
    });
  }
  
  reset() {
    this.history.clear();
  }
}

/**
 * PHASE 2.3: Kalman Filter Implementation
 * 
 * Provides predictive smoothing for landmark positions
 * Better than One Euro Filter for constant velocity motion
 */
export class SimpleKalmanFilter {
  constructor(processNoise = 0.01, measurementNoise = 0.1) {
    this.q = processNoise; // Process noise
    this.r = measurementNoise; // Measurement noise
    this.p = 1.0; // Estimation error covariance
    this.x = 0; // State estimate
    this.k = 0; // Kalman gain
  }
  
  filter(measurement) {
    // Prediction
    this.p = this.p + this.q;
    
    // Update
    this.k = this.p / (this.p + this.r);
    this.x = this.x + this.k * (measurement - this.x);
    this.p = (1 - this.k) * this.p;
    
    return this.x;
  }
  
  reset(initialValue = 0) {
    this.x = initialValue;
    this.p = 1.0;
  }
}

/**
 * Vector3 Kalman Filter for 3D positions
 */
export class Vector3KalmanFilter {
  constructor(processNoise = 0.01, measurementNoise = 0.1) {
    this.xFilter = new SimpleKalmanFilter(processNoise, measurementNoise);
    this.yFilter = new SimpleKalmanFilter(processNoise, measurementNoise);
    this.zFilter = new SimpleKalmanFilter(processNoise, measurementNoise);
  }
  
  filter(vector3) {
    return {
      x: this.xFilter.filter(vector3.x),
      y: this.yFilter.filter(vector3.y),
      z: this.zFilter.filter(vector3.z)
    };
  }
  
  reset(initialVector) {
    if (initialVector) {
      this.xFilter.reset(initialVector.x);
      this.yFilter.reset(initialVector.y);
      this.zFilter.reset(initialVector.z);
    } else {
      this.xFilter.reset();
      this.yFilter.reset();
      this.zFilter.reset();
    }
  }
}
