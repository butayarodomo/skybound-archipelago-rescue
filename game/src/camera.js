import * as THREE from '../vendor/three.module.min.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

const BLEND_DURATION = 0.25;

export function createCameraController(camera, aircraft) {
  let activeMode = 'chase';
  let blendAlpha = 0; // 0 = chase, 1 = cockpit
  let needsSnap = true;
  let customShotActive = false;

  const smoothChasePos = new THREE.Vector3();
  const smoothLookAt = new THREE.Vector3();
  const targetPos = new THREE.Vector3();
  const targetQuat = new THREE.Quaternion();

  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const dampedQuat = new THREE.Quaternion();
  const idealChasePos = new THREE.Vector3();
  const idealLookAt = new THREE.Vector3();
  const backOffset = new THREE.Vector3();
  const upOffset = new THREE.Vector3();

  const cockpitPos = new THREE.Vector3();
  const cockpitQuat = new THREE.Quaternion();
  const chaseQuat = new THREE.Quaternion();
  const chaseMatrix = new THREE.Matrix4();
  const worldUp = new THREE.Vector3(0, 1, 0);

  let vibPhase = 0;

  const controller = {
    get mode() {
      return activeMode;
    },
    setMode(mode, immediate = false) {
      const next = mode === 'cockpit' ? 'cockpit' : 'chase';
      activeMode = next;
      customShotActive = false;
      if (immediate) {
        blendAlpha = next === 'cockpit' ? 1 : 0;
        needsSnap = true;
        aircraft.setCameraMode(next);
      }
    },
    toggleMode() {
      const next = activeMode === 'chase' ? 'cockpit' : 'chase';
      controller.setMode(next, false);
      return next;
    },
    update(state, getTerrainHeight, dt) {
      if (customShotActive) return;

      const stepDt = clamp(dt || 0, 0, 0.1);
      const targetAlpha = activeMode === 'cockpit' ? 1 : 0;
      if (blendAlpha !== targetAlpha && stepDt > 0) {
        const delta = stepDt / BLEND_DURATION;
        if (blendAlpha < targetAlpha) {
          blendAlpha = Math.min(1, blendAlpha + delta);
        } else {
          blendAlpha = Math.max(0, blendAlpha - delta);
        }
      }
      aircraft.setCameraMode(blendAlpha > 0.45 ? 'cockpit' : 'chase');

      aircraft.getChaseTarget(targetPos, targetQuat);

      // Compute bank-damped chase camera frame
      euler.setFromQuaternion(targetQuat, 'YXZ');
      const dampedPitch = euler.x * 0.55;
      const dampedRoll = euler.z * 0.22;
      dampedQuat.setFromEuler(new THREE.Euler(dampedPitch, euler.y, dampedRoll, 'YXZ'));

      const speedNorm = clamp(((state?.airspeedMs ?? 0) - 20) / 90, 0, 1);
      const chaseDist = 13.6 + speedNorm * 2.1;
      const chaseHeight = 4.1 + speedNorm * 0.4;

      backOffset.set(0, 0, chaseDist).applyQuaternion(dampedQuat);
      upOffset.set(0, chaseHeight, 0).applyQuaternion(dampedQuat);
      idealChasePos.copy(targetPos).add(backOffset).add(upOffset);

      // Strict terrain & water clearance clamping so chase camera never clips below ground/water
      const terrainY = getTerrainHeight ? getTerrainHeight(idealChasePos.x, idealChasePos.z) : 0;
      const minCamY = Math.max(terrainY + 2.5, 2.5);
      if (idealChasePos.y < minCamY) {
        idealChasePos.y = minCamY;
      }

      idealLookAt.set(0, 1.0, -5.0).applyQuaternion(dampedQuat).add(targetPos);

      if (needsSnap || stepDt === 0) {
        smoothChasePos.copy(idealChasePos);
        smoothLookAt.copy(idealLookAt);
        needsSnap = false;
      } else {
        const posLerp = 1 - Math.exp(-7.5 * stepDt);
        const lookLerp = 1 - Math.exp(-10.5 * stepDt);
        smoothChasePos.lerp(idealChasePos, posLerp);
        smoothLookAt.lerp(idealLookAt, lookLerp);
        const curTerrainY = getTerrainHeight ? getTerrainHeight(smoothChasePos.x, smoothChasePos.z) : 0;
        const curMinY = Math.max(curTerrainY + 2.5, 2.5);
        if (smoothChasePos.y < curMinY) {
          smoothChasePos.y = curMinY;
        }
      }

      chaseMatrix.lookAt(smoothChasePos, smoothLookAt, worldUp);
      chaseQuat.setFromRotationMatrix(chaseMatrix);

      // Cockpit camera pose + subtle engine/turbulence vibration
      aircraft.getCockpitCameraPose(cockpitPos, cockpitQuat);
      if (stepDt > 0 && (state?.engineRpm ?? 0) > 0.05) {
        vibPhase += stepDt * 48;
        const groundShake = state?.onGround ? clamp((state.airspeedMs ?? 0) / 40, 0, 1) * 0.008 : 0;
        const stallShake = state?.stalled ? 0.014 : 0;
        const amp = 0.0018 + (state?.engineRpm ?? 0) * 0.002 + groundShake + stallShake;
        cockpitPos.x += Math.sin(vibPhase * 1.1) * amp;
        cockpitPos.y += Math.cos(vibPhase * 1.7) * amp;
      }

      // Blend chase <-> cockpit seamlessly
      const s = blendAlpha * blendAlpha * (3 - 2 * blendAlpha);
      camera.position.lerpVectors(smoothChasePos, cockpitPos, s);
      camera.quaternion.slerpQuaternions(chaseQuat, cockpitQuat, s);

      const chaseFov = 56 + speedNorm * 12;
      const cockpitFov = 68;
      const nextFov = chaseFov * (1 - s) + cockpitFov * s;
      if (Math.abs(camera.fov - nextFov) > 0.05) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }
    },
    applyShotPose(pose) {
      if (!pose) return;
      if (pose.mode) {
        controller.setMode(pose.mode, true);
      }
      if (pose.position) {
        customShotActive = true;
        camera.position.copy(pose.position);
        if (pose.lookAt) {
          camera.lookAt(pose.lookAt);
        } else if (pose.quaternion) {
          camera.quaternion.copy(pose.quaternion);
        }
        if (typeof pose.fov === 'number') {
          camera.fov = pose.fov;
          camera.updateProjectionMatrix();
        }
      }
    },
  };

  return controller;
}
