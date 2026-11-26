import * as THREE from '../vendor/three.module.min.js';
import { AIRCRAFT_SPECS, MISSION_DEFS, MODES, RUNWAY } from './config.js';

const GRAVITY = 9.81;
const KNOTS_PER_MS = 1.94384;
const MAX_THRUST_ACCEL = 16.5;
const K_LIFT = 0.00707;
const CL_ZERO = 0.30;
const CL_SLOPE = 5.8;
const K_DRAG_PARASITIC = 0.00125;
const K_DRAG_INDUCED = 0.0032;
const K_DRAG_GEAR = 0.00055;
const K_DRAG_AIRBRAKE = 0.0028;
const BOUNDARY_RADIUS = 5800;

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _invQuat = new THREE.Quaternion();
const _deltaQuat = new THREE.Quaternion();
const _deltaEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _localVel = new THREE.Vector3();
const _accel = new THREE.Vector3();

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function moveToward(cur, target, maxDelta) {
  if (Math.abs(target - cur) <= maxDelta) return target;
  return cur + Math.sign(target - cur) * maxDelta;
}

function getStartConfig(mode) {
  if (mode && MISSION_DEFS[mode]?.start) {
    return MISSION_DEFS[mode].start;
  }
  return MISSION_DEFS.free.start;
}

function updateAttitudeFromQuaternion(state) {
  _forward.set(0, 0, -1).applyQuaternion(state.quaternion).normalize();
  _right.set(1, 0, 0).applyQuaternion(state.quaternion).normalize();
  _up.set(0, 1, 0).applyQuaternion(state.quaternion).normalize();

  state.pitchDeg = THREE.MathUtils.radToDeg(Math.asin(clamp(_forward.y, -1, 1)));

  const horizLen = Math.hypot(_forward.x, _forward.z);
  if (horizLen > 0.02) {
    const hdg = THREE.MathUtils.radToDeg(Math.atan2(_forward.x, -_forward.z));
    state.headingDeg = ((hdg % 360) + 360) % 360;
  }

  state.rollDeg = THREE.MathUtils.radToDeg(Math.atan2(-_right.y, _up.y));
}

function computeLiftCoefficient(aoaDeg) {
  const absAoa = Math.abs(aoaDeg);
  const aoaRad = THREE.MathUtils.degToRad(aoaDeg);
  const linearCl = CL_ZERO + CL_SLOPE * aoaRad;
  if (absAoa <= 16.5) {
    return linearCl;
  }
  const stallBlend = clamp((absAoa - 16.5) / 11.5, 0, 1);
  const postStall = Math.sign(aoaDeg || 1) * 0.65;
  return linearCl * (1 - stallBlend * 0.72) + postStall * stallBlend;
}

function evaluateTouchdown(state, preImpactVsi) {
  const centerlineOffsetM = Math.abs(state.position.x - RUNWAY.centerX);
  const hdg = state.headingDeg;
  const diff36 = Math.abs((((hdg + 180) % 360) + 360) % 360 - 180);
  const diff18 = Math.abs((((hdg - 180 + 180) % 360) + 360) % 360 - 180);
  const alignmentDeg = Math.min(diff36, diff18);
  const runwayPosNorm = (RUNWAY.thresholdZ - state.position.z) / RUNWAY.length;
  const absVsi = Math.abs(preImpactVsi);

  let qualityLabel = 'Hard';
  if (absVsi <= 1.2) qualityLabel = 'Greased';
  else if (absVsi <= 2.6) qualityLabel = 'Smooth';
  else if (absVsi <= 4.5) qualityLabel = 'Firm';

  const vsiScore = clamp(450 - absVsi * 65, 80, 450);
  const centerScore = clamp(250 - centerlineOffsetM * 14, 0, 250);
  const alignScore = clamp(150 - alignmentDeg * 8, 0, 150);
  const zonePenalty = runwayPosNorm >= 0 && runwayPosNorm <= 0.45 ? 0 : Math.abs(runwayPosNorm - 0.2) * 180;
  const zoneScore = clamp(150 - zonePenalty, 0, 150);
  const score = Math.round(vsiScore + centerScore + alignScore + zoneScore);

  return {
    speedMs: state.airspeedMs,
    vsiMs: preImpactVsi,
    centerlineOffsetM,
    alignmentDeg,
    runwayPosNorm,
    qualityLabel,
    score,
  };
}

export function resetFlightState(state, mode = MODES.FREE) {
  const start = getStartConfig(mode);
  const yawRad = THREE.MathUtils.degToRad(-start.headingDeg);

  state.position.set(start.x, start.y, start.z);
  _euler.set(0, yawRad, 0, 'YXZ');
  state.quaternion.setFromEuler(_euler);
  state.angularVelocity.set(0, 0, 0);

  _forward.set(0, 0, -1).applyQuaternion(state.quaternion);
  state.velocity.copy(_forward).multiplyScalar(start.speed);

  state.throttle = start.throttle;
  state.airbrake = false;
  state.gearDown = Boolean(start.gearDown);
  state.gearDeploy = state.gearDown ? 1 : 0;
  state.engineOn = true;
  state.engineRpm = 0.22 + start.throttle * 0.78;
  state.fuelPct = AIRCRAFT_SPECS.maxFuel;
  state.damagePct = 0;

  state.airspeedMs = start.speed;
  state.airspeedKnots = start.speed * KNOTS_PER_MS;
  state.altitudeM = start.y;
  state.aglM = Math.max(0, start.y - RUNWAY.elevation);
  state.vsiMs = 0;
  state.aoaDeg = 0;
  state.gForce = 1;

  state.stalled = false;
  state.terrainWarning = false;
  const startsOnGround = start.speed < AIRCRAFT_SPECS.minTakeoffSpeed && start.y <= RUNWAY.elevation + AIRCRAFT_SPECS.gearHeight + 0.5;
  state.onGround = startsOnGround;
  state.onRunway = startsOnGround;
  state.inWater = false;
  state.crashed = false;
  state.crashReason = '';
  state.landedSafely = false;
  state.rolloutComplete = false;
  state.aileron = 0;
  state.elevator = 0;
  state.rudder = 0;
  state.flightTime = 0;
  state.maxAltitudeM = start.y;
  state.speedSum = 0;
  state.speedSamples = 0;
  state.touchdownStats = null;

  updateAttitudeFromQuaternion(state);
  return state;
}

export function createFlightState(mode = MODES.FREE) {
  const state = {
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    angularVelocity: new THREE.Vector3(),
  };
  return resetFlightState(state, mode);
}

export function stepFlightPhysics(state, input, getTerrainHeight, getSurfaceType, dt) {
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
  const ctrl = input || { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, airbrake: false };

  const terrainY = getTerrainHeight(state.position.x, state.position.z);
  const surface = getSurfaceType(state.position.x, state.position.z);
  const effectiveGroundY = surface === 'water' ? 0 : terrainY;

  if (safeDt <= 0) {
    state.altitudeM = state.position.y;
    state.aglM = Math.max(0, state.position.y - terrainY);
    updateAttitudeFromQuaternion(state);
    return state;
  }

  if (state.crashed) {
    state.velocity.multiplyScalar(Math.max(0, 1 - 3.5 * safeDt));
    state.angularVelocity.multiplyScalar(Math.max(0, 1 - 5.0 * safeDt));
    state.engineRpm = moveToward(state.engineRpm, 0, safeDt * 0.6);
    state.airspeedMs = state.velocity.length();
    state.airspeedKnots = state.airspeedMs * KNOTS_PER_MS;
    state.vsiMs = state.velocity.y;
    state.altitudeM = state.position.y;
    state.aglM = Math.max(0, state.position.y - terrainY);
    return state;
  }

  state.flightTime += safeDt;
  state.airbrake = Boolean(ctrl.airbrake);

  // Smooth control surface deflections & throttle
  state.aileron = moveToward(state.aileron, clamp(ctrl.roll || 0, -1, 1), safeDt * 6.5);
  state.elevator = moveToward(state.elevator, clamp(ctrl.pitch || 0, -1, 1), safeDt * 6.5);
  state.rudder = moveToward(state.rudder, clamp(ctrl.yaw || 0, -1, 1), safeDt * 6.0);

  if (ctrl.throttleDelta) {
    state.throttle = clamp(state.throttle + ctrl.throttleDelta * 0.45 * safeDt, 0, 1);
  }

  state.gearDeploy = moveToward(state.gearDeploy, state.gearDown ? 1 : 0, safeDt * 0.85);

  // Fuel & engine RPM
  if (state.fuelPct > 0 && state.engineOn) {
    const burnRate = 0.04 + state.throttle * 0.18;
    state.fuelPct = Math.max(0, state.fuelPct - burnRate * safeDt);
    if (state.fuelPct <= 0) state.engineOn = false;
  }
  const targetRpm = state.engineOn && state.fuelPct > 0 ? 0.22 + state.throttle * 0.78 : 0.05;
  state.engineRpm = moveToward(state.engineRpm, targetRpm, safeDt * 1.4);

  updateAttitudeFromQuaternion(state);

  const speed = state.velocity.length();
  _invQuat.copy(state.quaternion).invert();
  _localVel.copy(state.velocity).applyQuaternion(_invQuat);
  const forwardSpeed = Math.max(0, -_localVel.z);
  state.aoaDeg = speed > 2.5
    ? clamp(THREE.MathUtils.radToDeg(Math.atan2(-_localVel.y, Math.max(2, forwardSpeed))), -45, 45)
    : 0;

  const criticalAoa = 17.5;
  state.stalled = !state.onGround && (speed < AIRCRAFT_SPECS.stallSpeed || Math.abs(state.aoaDeg) > criticalAoa);

  // Aerodynamic forces (specific force / acceleration in m/s^2)
  const thrustMag = state.engineOn && state.fuelPct > 0 ? state.throttle * MAX_THRUST_ACCEL : 0;
  const cl = computeLiftCoefficient(state.aoaDeg);
  const groundEffect = state.aglM < 12 ? 1 + 0.18 * (1 - state.aglM / 12) : 1;
  const liftMag = K_LIFT * forwardSpeed * forwardSpeed * cl * groundEffect;
  const dragCoeff =
    K_DRAG_PARASITIC +
    K_DRAG_INDUCED * cl * cl +
    K_DRAG_GEAR * state.gearDeploy +
    (state.airbrake ? K_DRAG_AIRBRAKE : 0);
  const dragMag = dragCoeff * speed * speed + 0.08 * speed;

  _accel.set(0, -GRAVITY, 0);
  _accel.addScaledVector(_forward, thrustMag);
  _accel.addScaledVector(_up, liftMag);
  if (speed > 0.01) _accel.addScaledVector(state.velocity, -dragMag / speed);
  if (!state.onGround && speed > 4) _accel.addScaledVector(_right, -_localVel.x * 0.85);

  const distFromCenter = Math.hypot(state.position.x, state.position.z);
  if (distFromCenter > BOUNDARY_RADIUS) {
    const excess = clamp((distFromCenter - BOUNDARY_RADIUS) / 400, 0, 1);
    _accel.x += (-state.position.x / distFromCenter) * excess * 18;
    _accel.z += (-state.position.z / distFromCenter) * excess * 18;
  }

  state.gForce = clamp((liftMag + (state.onGround ? GRAVITY : 0)) / GRAVITY, -2.5, 6.0);

  // Angular dynamics (body axes: X=pitch up, Y=yaw left, Z=roll left)
  const controlAuthority = clamp(speed / 30, state.onGround ? 0.25 : 0.3, 1.1);
  const pitchRateCmd = state.elevator * 0.92 * controlAuthority;
  const rollRateCmd = -state.aileron * 1.85 * controlAuthority;
  const yawRateCmd = state.rudder * (state.onGround ? 0.75 : 0.65) * controlAuthority;

  const bankRad = THREE.MathUtils.degToRad(state.rollDeg);
  const turnWorldY = !state.onGround && speed > 15
    ? -(GRAVITY / Math.max(speed, 22)) * Math.sin(bankRad) * 1.65
    : 0;

  let stallPitchTorque = 0;
  let stallRollBuffet = 0;
  if (state.stalled) {
    stallPitchTorque = -0.55 * clamp((AIRCRAFT_SPECS.stallSpeed - speed) / 10 + Math.max(0, Math.abs(state.aoaDeg) - criticalAoa) / 10, 0.2, 1.2);
    stallRollBuffet = Math.sin(state.flightTime * 9.5) * 0.22;
  }

  const bankRestore = !state.onGround && Math.abs(ctrl.roll || 0) < 0.05
    ? clamp(bankRad * 0.2, -0.22, 0.22)
    : 0;
  const weathercockPitch = !state.onGround && speed > 14
    ? clamp(_localVel.y / speed, -0.45, 0.45) * 1.65
    : 0;
  const weathercockYaw = !state.onGround && speed > 14
    ? clamp(-_localVel.x / speed, -0.35, 0.35) * 0.85
    : 0;
  const pitchEnvelope = !state.onGround && Math.abs(state.pitchDeg) > 22
    ? -Math.sign(state.pitchDeg) * clamp((Math.abs(state.pitchDeg) - 22) * 0.09, 0, 1.2)
    : 0;

  const targetWx = pitchRateCmd + stallPitchTorque + weathercockPitch + pitchEnvelope;
  const targetWy = yawRateCmd + weathercockYaw;
  const targetWz = rollRateCmd + bankRestore + stallRollBuffet;

  const angLerp = 1 - Math.exp(-6.5 * safeDt);
  state.angularVelocity.x += (targetWx - state.angularVelocity.x) * angLerp;
  state.angularVelocity.y += (targetWy - state.angularVelocity.y) * angLerp;
  state.angularVelocity.z += (targetWz - state.angularVelocity.z) * angLerp;

  const preImpactVsi = state.velocity.y;
  state.velocity.addScaledVector(_accel, safeDt);

  const newSpeed = state.velocity.length();
  if (newSpeed > AIRCRAFT_SPECS.maxSpeed) {
    state.velocity.multiplyScalar(AIRCRAFT_SPECS.maxSpeed / newSpeed);
  }

  state.position.addScaledVector(state.velocity, safeDt);

  // Rotate orientation (body rates + coordinated turn around world Y)
  _deltaEuler.set(
    state.angularVelocity.x * safeDt,
    state.angularVelocity.y * safeDt,
    state.angularVelocity.z * safeDt,
    'YXZ'
  );
  _deltaQuat.setFromEuler(_deltaEuler);
  state.quaternion.multiply(_deltaQuat);
  if (turnWorldY !== 0) {
    _deltaEuler.set(0, turnWorldY * safeDt, 0, 'YXZ');
    _deltaQuat.setFromEuler(_deltaEuler);
    state.quaternion.premultiply(_deltaQuat);
  }
  state.quaternion.normalize();
  updateAttitudeFromQuaternion(state);

  // Re-evaluate terrain & surface after position integration
  const newTerrainY = getTerrainHeight(state.position.x, state.position.z);
  const newSurface = getSurfaceType(state.position.x, state.position.z);
  const newGroundY = newSurface === 'water' ? 0 : newTerrainY;
  const contactHeight = AIRCRAFT_SPECS.bellyHeight + (AIRCRAFT_SPECS.gearHeight - AIRCRAFT_SPECS.bellyHeight) * state.gearDeploy;
  const clearance = state.position.y - (newGroundY + contactHeight);

  const wasOnGround = state.onGround;
  const isRunwaySurface = newSurface === 'runway' || newSurface === 'apron';

  if (clearance <= 0.08) {
    if (newSurface === 'water') {
      state.inWater = true;
      state.onGround = false;
      state.onRunway = false;
      state.position.y = Math.max(state.position.y, 0.35);
      state.damagePct = 100;
      state.crashed = true;
      state.crashReason = 'Water impact — aircraft ditched into the archipelago sea';
    } else {
      // Solid ground / runway contact
      state.inWater = false;
      const spd = state.velocity.length();

      if (!wasOnGround) {
        const safeRunwayCriteria =
          isRunwaySurface &&
          state.gearDown &&
          state.gearDeploy > 0.7 &&
          Math.abs(state.rollDeg) < 18 &&
          state.pitchDeg > -6 &&
          state.pitchDeg < 16 &&
          preImpactVsi > -6.5 &&
          spd < 65;

        if (safeRunwayCriteria) {
          state.landedSafely = true;
          if (!state.touchdownStats) {
            state.touchdownStats = evaluateTouchdown(state, preImpactVsi);
          }
          if (Math.abs(preImpactVsi) > 4.5) {
            state.damagePct = clamp(state.damagePct + 8, 0, 100);
          }
        } else if (preImpactVsi <= -8.5) {
          state.damagePct = 100;
          state.crashed = true;
          state.crashReason = 'Hard impact — excessive vertical descent rate';
        } else if (!state.gearDown && spd > 22) {
          state.damagePct = 100;
          state.crashed = true;
          state.crashReason = 'Gear-up belly impact — landing gear not deployed';
        } else if (Math.abs(state.rollDeg) > 35) {
          state.damagePct = 100;
          state.crashed = true;
          state.crashReason = 'Wing strike — excessive bank angle on touchdown';
        } else if (!isRunwaySurface && (newSurface === 'volcano' || newSurface === 'rock' || spd > 26 || preImpactVsi <= -5.5)) {
          state.damagePct = 100;
          state.crashed = true;
          state.crashReason = newSurface === 'volcano'
            ? 'Volcanic ridge collision on Mount Api'
            : 'Off-runway terrain impact';
        } else if (isRunwaySurface && preImpactVsi <= -6.5) {
          state.damagePct = clamp(state.damagePct + 45, 0, 100);
          if (state.damagePct >= 100) {
            state.crashed = true;
            state.crashReason = 'Structural failure from repeated hard landings';
          }
        } else if (!isRunwaySurface) {
          state.damagePct = clamp(state.damagePct + 18, 0, 100);
          if (state.damagePct >= 100) {
            state.crashed = true;
            state.crashReason = 'Airframe damage from rough off-field landing';
          }
        }
      }

      if (!state.crashed) {
        // Check if aircraft tries to lift off under aerodynamic lift
        const liftingOff = wasOnGround && liftMag > GRAVITY && state.pitchDeg > 1.5 && state.velocity.y > 0.2;
        if (liftingOff) {
          state.onGround = false;
          state.onRunway = false;
        } else {
          state.onGround = true;
          state.onRunway = isRunwaySurface;
          state.position.y = newGroundY + contactHeight;
          if (state.velocity.y < 0) state.velocity.y = 0;

          // Align aircraft smoothly to ground plane (level roll, clamp pitch)
          const clampedPitch = clamp(state.pitchDeg, -1.5, 14);
          const levelRoll = moveToward(state.rollDeg, 0, 90 * safeDt);
          _euler.set(
            THREE.MathUtils.degToRad(clampedPitch),
            THREE.MathUtils.degToRad(-state.headingDeg),
            THREE.MathUtils.degToRad(-levelRoll),
            'YXZ'
          );
          state.quaternion.setFromEuler(_euler);
          state.angularVelocity.x = clamp(state.angularVelocity.x, -0.5, 0.8);
          state.angularVelocity.z = 0;

          // Nose/gear velocity alignment along ground heading
          _forward.set(0, 0, -1).applyQuaternion(state.quaternion);
          _forward.y = 0;
          if (_forward.lengthSq() > 0.001) _forward.normalize();

          const horizSpeed = Math.hypot(state.velocity.x, state.velocity.z);
          const rollingFriction = isRunwaySurface ? 0.35 : 4.2;
          const brakingDecel = state.airbrake
            ? 12.5
            : (state.landedSafely && state.throttle < 0.08 ? 4.5 : 0);
          const nextHoriz = Math.max(0, horizSpeed - (rollingFriction + brakingDecel) * safeDt);
          state.velocity.x = _forward.x * nextHoriz;
          state.velocity.z = _forward.z * nextHoriz;

          if (!isRunwaySurface && nextHoriz > 30) {
            state.damagePct = clamp(state.damagePct + 22 * safeDt, 0, 100);
            if (state.damagePct >= 100) {
              state.crashed = true;
              state.crashReason = 'Gear collapse during high-speed off-runway roll';
            }
          }
        }
      }
    }
  } else {
    state.onGround = false;
    state.onRunway = false;
    state.inWater = false;
  }

  // Final derived telemetry
  updateAttitudeFromQuaternion(state);
  state.airspeedMs = state.velocity.length();
  state.airspeedKnots = state.airspeedMs * KNOTS_PER_MS;
  state.altitudeM = state.position.y;
  state.aglM = Math.max(0, state.position.y - newTerrainY);
  state.vsiMs = state.velocity.y;

  if (state.landedSafely && state.onRunway && state.airspeedMs < 4) {
    state.rolloutComplete = true;
  }

  // Terrain warning with forward lookahead
  if (!state.onGround && !state.crashed && !state.inWater) {
    const hAhead1 = getTerrainHeight(state.position.x + _forward.x * 90, state.position.z + _forward.z * 90);
    const hAhead2 = getTerrainHeight(state.position.x + _forward.x * 180, state.position.z + _forward.z * 180);
    const pathY1 = state.position.y + state.vsiMs * (90 / Math.max(state.airspeedMs, 25));
    const pathY2 = state.position.y + state.vsiMs * (180 / Math.max(state.airspeedMs, 25));
    const nearRunwayCorridor = Math.abs(state.position.x) < 120 && state.position.z > -500 && state.position.z < 1800 && state.gearDown;
    const hardSink = state.aglM < 30 && state.vsiMs < (nearRunwayCorridor ? -7.5 : -4.5);
    const lookaheadHit = (pathY1 - hAhead1 < 12 || pathY2 - hAhead2 < 12) && !nearRunwayCorridor;
    state.terrainWarning = hardSink || lookaheadHit || (state.aglM < 14 && !nearRunwayCorridor);
  } else {
    state.terrainWarning = false;
  }

  state.maxAltitudeM = Math.max(state.maxAltitudeM, state.altitudeM);
  state.speedSum += state.airspeedMs;
  state.speedSamples += 1;

  return state;
}
