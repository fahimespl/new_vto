/**
 * PHASE 4: Physics & Animation Module
 * 
 * Provides realistic physics simulation for dangling jewelry (earrings, necklaces)
 * Uses a simplified spring-mass-damper system for lightweight performance.
 * 
 * For production with heavy physics needs, consider:
 * - Cannon-es: https://github.com/pmndrs/cannon-es
 * - Rapier.js: https://rapier.rs/
 */

import * as THREE from "three";

/**
 * Simple Spring-Mass-Damper System
 * Models jewelry as a mass hanging from a spring anchor point
 */
export class SpringPhysics {
  constructor(config = {}) {
    this.stiffness = config.stiffness || 100; // Spring constant (k)
    this.damping = config.damping || 10;      // Damping coefficient (c)
    this.mass = config.mass || 0.01;          // Mass in kg (10 grams)
    this.gravity = config.gravity || new THREE.Vector3(0, -9.82, 0);
    
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.acceleration = new THREE.Vector3();
    this.restPosition = new THREE.Vector3();
    
    this.enabled = false;
  }
  
  /**
   * Initialize physics simulation
   */
  init(initialPosition, anchorPosition) {
    this.position.copy(initialPosition);
    this.restPosition.copy(anchorPosition);
    this.velocity.set(0, 0, 0);
    this.enabled = true;
  }
  
  /**
   * Update physics simulation
   * @param {number} deltaTime - Time step in seconds
   * @param {THREE.Vector3} anchorPosition - Current anchor point (earlobe/neck)
   * @param {THREE.Vector3} anchorVelocity - Anchor velocity for momentum transfer
   */
  update(deltaTime, anchorPosition, anchorVelocity) {
    if (!this.enabled) return this.position;
    
    // Clamp deltaTime to prevent instability
    deltaTime = Math.min(deltaTime, 0.033); // Max 30 FPS physics step
    
    // Update rest position (anchor moved)
    this.restPosition.copy(anchorPosition);
    
    // Spring force: F = -k * (x - x0)
    const displacement = new THREE.Vector3()
      .subVectors(this.position, this.restPosition);
    const springForce = displacement.multiplyScalar(-this.stiffness);
    
    // Damping force: F = -c * v
    const dampingForce = this.velocity.clone().multiplyScalar(-this.damping);
    
    // Gravity force: F = m * g
    const gravityForce = this.gravity.clone().multiplyScalar(this.mass);
    
    // Add momentum from anchor movement (makes jewelry swing when head moves)
    const anchorMomentum = anchorVelocity ? 
      anchorVelocity.clone().multiplyScalar(this.mass * 0.5) : 
      new THREE.Vector3();
    
    // Total force: F = F_spring + F_damping + F_gravity + F_momentum
    const totalForce = new THREE.Vector3()
      .add(springForce)
      .add(dampingForce)
      .add(gravityForce)
      .add(anchorMomentum);
    
    // Acceleration: a = F / m
    this.acceleration.copy(totalForce).divideScalar(this.mass);
    
    // Velocity: v = v + a * dt
    this.velocity.addScaledVector(this.acceleration, deltaTime);
    
    // Position: x = x + v * dt
    this.position.addScaledVector(this.velocity, deltaTime);
    
    // Apply air resistance (additional damping)
    this.velocity.multiplyScalar(0.98);
    
    return this.position;
  }
  
  /**
   * Reset physics state
   */
  reset() {
    this.velocity.set(0, 0, 0);
    this.acceleration.set(0, 0, 0);
    this.enabled = false;
  }
  
  /**
   * Set physics parameters at runtime
   */
  setParams(stiffness, damping, mass) {
    if (stiffness !== undefined) this.stiffness = stiffness;
    if (damping !== undefined) this.damping = damping;
    if (mass !== undefined) this.mass = mass;
  }
}

/**
 * Chain Link Physics System
 * Models necklace chains as connected segments with physics
 */
export class ChainPhysics {
  constructor(numLinks = 10, linkLength = 0.02) {
    this.numLinks = numLinks;
    this.linkLength = linkLength;
    this.links = [];
    this.constraints = [];
    
    // Physics parameters
    this.stiffness = 200;
    this.damping = 15;
    this.gravity = new THREE.Vector3(0, -9.82, 0);
    
    this.enabled = false;
  }
  
  /**
   * Initialize chain from anchor point to pendant
   */
  init(anchorPosition, pendantPosition) {
    this.links = [];
    
    // Create links along chain
    const direction = new THREE.Vector3()
      .subVectors(pendantPosition, anchorPosition)
      .normalize();
    
    for (let i = 0; i < this.numLinks; i++) {
      const t = i / (this.numLinks - 1);
      const position = new THREE.Vector3()
        .lerpVectors(anchorPosition, pendantPosition, t);
      
      this.links.push({
        position: position.clone(),
        prevPosition: position.clone(),
        velocity: new THREE.Vector3(),
        mass: 0.001 // 1 gram per link
      });
    }
    
    // First link is fixed to anchor
    this.links[0].fixed = true;
    
    this.enabled = true;
  }
  
  /**
   * Update chain physics using Verlet integration
   */
  update(deltaTime, anchorPosition) {
    if (!this.enabled || this.links.length === 0) return;
    
    deltaTime = Math.min(deltaTime, 0.016); // Max 60 FPS physics
    
    // Update anchor
    this.links[0].position.copy(anchorPosition);
    
    // Apply forces and integrate
    for (let i = 1; i < this.links.length; i++) {
      const link = this.links[i];
      
      // Verlet integration
      const temp = link.position.clone();
      
      // Apply gravity
      const gravityForce = this.gravity.clone()
        .multiplyScalar(link.mass * deltaTime * deltaTime);
      
      // Update position: x_new = 2*x - x_prev + a*dt^2
      link.position
        .multiplyScalar(2)
        .sub(link.prevPosition)
        .add(gravityForce);
      
      link.prevPosition.copy(temp);
      
      // Apply damping
      link.velocity
        .subVectors(link.position, link.prevPosition)
        .multiplyScalar(0.95);
      link.position.add(link.velocity.clone().multiplyScalar(0.05));
    }
    
    // Apply constraints (maintain link lengths)
    for (let iteration = 0; iteration < 3; iteration++) {
      for (let i = 0; i < this.links.length - 1; i++) {
        const link1 = this.links[i];
        const link2 = this.links[i + 1];
        
        const delta = new THREE.Vector3()
          .subVectors(link2.position, link1.position);
        const distance = delta.length();
        const diff = (distance - this.linkLength) / distance;
        
        const offset = delta.multiplyScalar(0.5 * diff);
        
        if (!link1.fixed) link1.position.add(offset);
        if (!link2.fixed) link2.position.sub(offset);
      }
    }
  }
  
  /**
   * Get positions for rendering chain
   */
  getPositions() {
    return this.links.map(link => link.position.clone());
  }
  
  reset() {
    this.links = [];
    this.enabled = false;
  }
}

/**
 * Procedural Animation System
 * For subtle movements without full physics (lightweight)
 */
export class ProceduralAnimator {
  constructor() {
    this.time = 0;
    this.swayAmplitude = 0.005; // 5mm sway
    this.swayFrequency = 2.0;   // Hz
    this.rotationAmplitude = 0.05; // ~3 degrees
  }
  
  /**
   * Generate subtle sway animation
   */
  update(deltaTime, basePosition, baseRotation) {
    this.time += deltaTime;
    
    // Sine wave sway
    const swayX = Math.sin(this.time * this.swayFrequency * Math.PI * 2) * this.swayAmplitude;
    const swayZ = Math.cos(this.time * this.swayFrequency * Math.PI * 2 * 0.7) * this.swayAmplitude * 0.5;
    
    const animatedPosition = basePosition.clone();
    animatedPosition.x += swayX;
    animatedPosition.z += swayZ;
    
    // Subtle rotation
    const rotY = Math.sin(this.time * this.swayFrequency * Math.PI) * this.rotationAmplitude;
    const animatedRotation = baseRotation.clone();
    const deltaQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      rotY
    );
    animatedRotation.multiply(deltaQuat);
    
    return { position: animatedPosition, quaternion: animatedRotation };
  }
  
  reset() {
    this.time = 0;
  }
}

/**
 * Jewelry Physics Manager
 * Automatically selects appropriate physics based on jewelry type
 */
export class JewelryPhysicsManager {
  constructor() {
    this.physicsMode = 'none'; // 'none', 'spring', 'chain', 'procedural'
    this.springPhysics = null;
    this.chainPhysics = null;
    this.proceduralAnim = null;
    
    this.lastAnchorPosition = new THREE.Vector3();
    this.anchorVelocity = new THREE.Vector3();
    this.lastUpdateTime = 0;
  }
  
  /**
   * Enable physics for jewelry type
   */
  enable(jewelryType, jewelryStyle = 'standard') {
    this.disable(); // Clean up existing
    
    if (jewelryType === 'earring') {
      if (jewelryStyle === 'dangling' || jewelryStyle === 'chandelier') {
        this.physicsMode = 'spring';
        this.springPhysics = new SpringPhysics({
          stiffness: 150,
          damping: 12,
          mass: 0.015 // 15 grams
        });
      } else {
        // Stud earrings: subtle procedural animation only
        this.physicsMode = 'procedural';
        this.proceduralAnim = new ProceduralAnimator();
        this.proceduralAnim.swayAmplitude = 0.001; // Very subtle
      }
    } else if (jewelryType === 'necklace') {
      if (jewelryStyle === 'chain' || jewelryStyle === 'long') {
        this.physicsMode = 'chain';
        this.chainPhysics = new ChainPhysics(12, 0.015);
      } else {
        // Pendant: spring physics
        this.physicsMode = 'spring';
        this.springPhysics = new SpringPhysics({
          stiffness: 120,
          damping: 10,
          mass: 0.02 // 20 grams
        });
      }
    } else {
      // Ring, bracelet: no physics (rigid)
      this.physicsMode = 'none';
    }
  }
  
  /**
   * Update physics simulation
   */
  update(deltaTime, anchorPosition, trackedPosition, trackedRotation) {
    const now = performance.now() / 1000;
    
    // Calculate anchor velocity
    if (this.lastUpdateTime > 0) {
      const dt = now - this.lastUpdateTime;
      if (dt > 0) {
        this.anchorVelocity
          .subVectors(anchorPosition, this.lastAnchorPosition)
          .divideScalar(dt);
      }
    }
    
    this.lastAnchorPosition.copy(anchorPosition);
    this.lastUpdateTime = now;
    
    // Apply physics based on mode
    if (this.physicsMode === 'spring' && this.springPhysics) {
      if (!this.springPhysics.enabled) {
        this.springPhysics.init(trackedPosition, anchorPosition);
      }
      const physicsPos = this.springPhysics.update(
        deltaTime,
        anchorPosition,
        this.anchorVelocity
      );
      return { position: physicsPos, quaternion: trackedRotation };
      
    } else if (this.physicsMode === 'chain' && this.chainPhysics) {
      if (!this.chainPhysics.enabled) {
        this.chainPhysics.init(anchorPosition, trackedPosition);
      }
      this.chainPhysics.update(deltaTime, anchorPosition);
      const positions = this.chainPhysics.getPositions();
      // Return last link position (pendant)
      return {
        position: positions[positions.length - 1],
        quaternion: trackedRotation,
        chainPositions: positions
      };
      
    } else if (this.physicsMode === 'procedural' && this.proceduralAnim) {
      return this.proceduralAnim.update(deltaTime, trackedPosition, trackedRotation);
      
    } else {
      // No physics
      return { position: trackedPosition, quaternion: trackedRotation };
    }
  }
  
  /**
   * Disable physics
   */
  disable() {
    if (this.springPhysics) this.springPhysics.reset();
    if (this.chainPhysics) this.chainPhysics.reset();
    if (this.proceduralAnim) this.proceduralAnim.reset();
    this.physicsMode = 'none';
  }
  
  /**
   * Check if physics is enabled
   */
  isEnabled() {
    return this.physicsMode !== 'none';
  }
}
