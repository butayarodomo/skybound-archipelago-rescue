import * as THREE from '../vendor/three.module.min.js';
import { MODES, MISSION_DEFS, ISLANDS, RUNWAY } from './config.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const bearingDeg = (a, b) => (((Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI) % 360 + 360) % 360;

export function createMissionManager(scene, world) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'MissionMarkers';
  scene.add(rootGroup);

  let currentMode = MODES.FREE, status = 'active', checkpointIndex = 0, checkpointTotal = 0;
  let elapsedTime = 0, score = 0, gatesHit = 0, failReason = '', completeSummary = '';
  let lastEvents = [], rescueZoneVisual = null;
  const activeObjects = [], ringEntries = [], smokePuffs = [];
  const targetVec = new THREE.Vector3(), prevVec = new THREE.Vector3(), nextVec = new THREE.Vector3();
  const forwardAxis = new THREE.Vector3(0, 0, 1), dirVec = new THREE.Vector3();

  function clearVisuals() {
    for (const item of activeObjects) {
      rootGroup.remove(item.mesh);
      item.geometries.forEach((g) => g.dispose());
      item.materials.forEach((m) => m.dispose());
    }
    activeObjects.length = 0; ringEntries.length = 0; smokePuffs.length = 0; rescueZoneVisual = null;
  }

  function createAerialRing(pos, lookToward, radius, isGate = false) {
    const geometries = [], materials = [], group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);
    if (lookToward) {
      dirVec.subVectors(lookToward, group.position);
      if (dirVec.lengthSq() > 1) group.quaternion.setFromUnitVectors(forwardAxis, dirVec.normalize());
    }

    const torusGeo = isGate ? new THREE.TorusGeometry(radius, 2.2, 8, 4) : new THREE.TorusGeometry(radius, 2.2, 12, 36);
    if (isGate) torusGeo.rotateZ(Math.PI / 4);
    const ringMat = new THREE.MeshBasicMaterial({ color: isGate ? 0x22ffaa : 0x00e5ff, transparent: true, opacity: 0.88 });
    group.add(new THREE.Mesh(torusGeo, ringMat));

    const haloGeo = isGate ? new THREE.TorusGeometry(radius + 6, 0.9, 6, 4) : new THREE.TorusGeometry(radius + 6, 0.9, 8, 36);
    if (isGate) haloGeo.rotateZ(Math.PI / 4);
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xffbe2e, transparent: true, opacity: 0.45 });
    group.add(new THREE.Mesh(haloGeo, haloMat));

    const chevGroup = new THREE.Group(), coneGeo = new THREE.ConeGeometry(3.2, 8.5, 6);
    const coneMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.8 });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2, cone = new THREE.Mesh(coneGeo, coneMat), cr = radius - 7;
      cone.position.set(Math.cos(a) * cr, Math.sin(a) * cr, 0); cone.rotation.z = a + Math.PI / 2;
      chevGroup.add(cone);
    }
    group.add(chevGroup);
    geometries.push(torusGeo, haloGeo, coneGeo); materials.push(ringMat, haloMat, coneMat);
    rootGroup.add(group);
    activeObjects.push({ mesh: group, geometries, materials });
    ringEntries.push({ group, ringMat, haloMat, chevGroup, coneMat });
  }

  function createRescueZoneVisual(rz) {
    const geometries = [], materials = [], group = new THREE.Group();
    const groundY = world?.getTerrainHeight ? world.getTerrainHeight(rz.x, rz.z) : 0;
    group.position.set(rz.x, Math.max(groundY, 0.15), rz.z);

    const raftGeo = new THREE.TorusGeometry(4.8, 1.4, 10, 20);
    raftGeo.rotateX(Math.PI / 2); raftGeo.scale(1.4, 1, 0.95);
    const raftMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0x551400, roughness: 0.45 });
    const raft = new THREE.Mesh(raftGeo, raftMat); raft.position.y = 0.7; group.add(raft);

    const deckGeo = new THREE.CylinderGeometry(3.6, 3.6, 0.6, 14);
    const deckMat = new THREE.MeshStandardMaterial({ color: 0xf7b801, roughness: 0.6 });
    const deck = new THREE.Mesh(deckGeo, deckMat); deck.position.y = 0.5; group.add(deck);

    const zoneRingGeo = new THREE.RingGeometry(rz.radius - 4, rz.radius, 48); zoneRingGeo.rotateX(-Math.PI / 2);
    const zoneRingMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    const zoneRing = new THREE.Mesh(zoneRingGeo, zoneRingMat); zoneRing.position.y = 1.2; group.add(zoneRing);

    const beamGeo = new THREE.CylinderGeometry(3.2, 6.5, 190, 16, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xff6b35, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false });
    const beam = new THREE.Mesh(beamGeo, beamMat); beam.position.y = 95; group.add(beam);

    const puffGeo = new THREE.IcosahedronGeometry(5.5, 1);
    const puffMat = new THREE.MeshBasicMaterial({ color: 0xff8c5a, transparent: true, opacity: 0.52, depthWrite: false });
    for (let i = 0; i < 10; i++) {
      const puff = new THREE.Mesh(puffGeo, puffMat), frac = i / 10;
      puff.position.set(Math.sin(i * 1.3) * 4, 5 + frac * 110, Math.cos(i * 1.1) * 4);
      puff.scale.setScalar(0.6 + frac * 1.8); group.add(puff);
      smokePuffs.push({ mesh: puff, phase: frac });
    }
    geometries.push(raftGeo, deckGeo, zoneRingGeo, beamGeo, puffGeo);
    materials.push(raftMat, deckMat, zoneRingMat, beamMat, puffMat);
    rootGroup.add(group);
    activeObjects.push({ mesh: group, geometries, materials });
    rescueZoneVisual = { zoneRing, beamMat };
  }

  function startMode(mode) {
    clearVisuals();
    currentMode = mode || MODES.FREE; status = 'active';
    checkpointIndex = 0; elapsedTime = 0; score = 0; gatesHit = 0;
    lastEvents = []; failReason = ''; completeSummary = '';

    if (currentMode === MODES.RESCUE) {
      const cps = MISSION_DEFS.rescue.checkpoints;
      checkpointTotal = cps.length;
      for (let i = 0; i < cps.length; i++) {
        const nextPt = i < cps.length - 1 ? cps[i + 1] : MISSION_DEFS.rescue.rescueZone;
        createAerialRing(cps[i], nextVec.set(nextPt.x, nextPt.y, nextPt.z), cps[i].radius, false);
      }
      createRescueZoneVisual(MISSION_DEFS.rescue.rescueZone);
    } else if (currentMode === MODES.LANDING) {
      const gates = MISSION_DEFS.landing.gates;
      checkpointTotal = gates.length;
      const rwyAim = new THREE.Vector3(RUNWAY.centerX, RUNWAY.elevation + 2, RUNWAY.thresholdZ);
      for (let i = 0; i < gates.length; i++) {
        const look = i < gates.length - 1 ? nextVec.set(gates[i + 1].x, gates[i + 1].y, gates[i + 1].z) : rwyAim;
        createAerialRing(gates[i], look, gates[i].radius, true);
      }
    } else if (currentMode === MODES.RINGS) {
      const rings = MISSION_DEFS.rings.rings;
      checkpointTotal = rings.length;
      for (let i = 0; i < rings.length; i++) {
        const nextPt = rings[(i + 1) % rings.length];
        createAerialRing(rings[i], nextVec.set(nextPt.x, nextPt.y, nextPt.z), rings[i].radius, false);
      }
    } else {
      checkpointTotal = 0;
    }
  }

  function updateRingVisuals(elapsed) {
    const t = elapsed ?? elapsedTime;
    for (let i = 0; i < ringEntries.length; i++) {
      const e = ringEntries[i];
      if (i < checkpointIndex) { e.group.visible = false; continue; }
      e.group.visible = true;
      const cur = i === checkpointIndex, nxt = i === checkpointIndex + 1;
      e.chevGroup.rotation.z = t * (cur ? 1.8 : 0.45);
      e.group.scale.setScalar(cur ? 1 + Math.sin(t * 5) * 0.04 : 1);
      if (cur) {
        e.ringMat.color.setHex(currentMode === MODES.LANDING ? 0x22ffaa : 0xffbe2e);
        e.ringMat.opacity = 0.94; e.haloMat.opacity = 0.55 + Math.sin(t * 6) * 0.2; e.coneMat.opacity = 0.9;
      } else if (nxt) {
        e.ringMat.color.setHex(0x2ec4ff); e.ringMat.opacity = 0.48; e.haloMat.opacity = 0.18; e.coneMat.opacity = 0.35;
      } else {
        e.ringMat.color.setHex(0x4ca6c8);
        e.ringMat.opacity = currentMode === MODES.RINGS ? 0.25 : 0.16; e.haloMat.opacity = 0.08; e.coneMat.opacity = 0.15;
      }
    }
    if (rescueZoneVisual) {
      const pulse = 1 + Math.sin(t * 3.5) * 0.06;
      rescueZoneVisual.zoneRing.scale.set(pulse, 1, pulse);
      rescueZoneVisual.beamMat.opacity = 0.28 + Math.sin(t * 4) * 0.1;
      for (const pf of smokePuffs) {
        const f = (pf.phase + t * 0.18) % 1;
        pf.mesh.position.set(Math.sin(f * 6 + pf.phase * 5) * (3 + f * 8), 5 + f * 125, Math.cos(f * 5 + pf.phase * 3) * (3 + f * 6));
        pf.mesh.scale.setScalar(0.6 + f * 2.1);
      }
    }
  }

  function getTargetInfo(state) {
    const pos = state?.position || prevVec.set(0, 0, 0);
    if (currentMode === MODES.RESCUE) {
      const cps = MISSION_DEFS.rescue.checkpoints;
      if (checkpointIndex < cps.length) {
        const cp = cps[checkpointIndex]; targetVec.set(cp.x, cp.y, cp.z);
        return { label: `WP ${checkpointIndex + 1}/${cps.length}: ${cp.label}`, pos: targetVec.clone() };
      }
      const rz = MISSION_DEFS.rescue.rescueZone; targetVec.set(rz.x, rz.y, rz.z);
      return { label: `Rescue: ${rz.label} (<${rz.maxAltitude}m)`, pos: targetVec.clone() };
    }
    if (currentMode === MODES.LANDING) {
      const gates = MISSION_DEFS.landing.gates;
      if (checkpointIndex < gates.length) {
        const g = gates[checkpointIndex]; targetVec.set(g.x, g.y, g.z);
        return { label: `Approach ${checkpointIndex + 1}/${gates.length}: ${g.label}`, pos: targetVec.clone() };
      }
      targetVec.set(RUNWAY.centerX, RUNWAY.elevation + 2, RUNWAY.thresholdZ - 140);
      return { label: state?.landedSafely ? 'Brake on Runway 36' : 'Land on Runway 36', pos: targetVec.clone() };
    }
    if (currentMode === MODES.RINGS) {
      const rings = MISSION_DEFS.rings.rings, r = rings[Math.min(checkpointIndex, rings.length - 1)];
      targetVec.set(r.x, r.y, r.z);
      return { label: `Ring ${Math.min(checkpointIndex + 1, rings.length)}/${rings.length}`, pos: targetVec.clone() };
    }
    let best = ISLANDS[0], bestDist = Infinity;
    for (const isl of ISLANDS) {
      const d = Math.hypot(pos.x - isl.x, pos.z - isl.z);
      if (d < bestDist) { bestDist = d; best = isl; }
    }
    targetVec.set(best.x, Math.max(best.maxHeight * 0.4, 60), best.z);
    return { label: `Free Flight • Near ${best.name}`, pos: targetVec.clone() };
  }

  function getHudMissionData(state) {
    const info = getTargetInfo(state), pos = state?.position;
    return {
      mode: currentMode, status, objectiveLabel: info.label, checkpointIndex, checkpointTotal,
      targetPos: info.pos, targetDistanceM: pos ? pos.distanceTo(info.pos) : 0,
      targetBearingDeg: pos ? bearingDeg(pos, info.pos) : 0, elapsedTime, score, events: lastEvents,
    };
  }

  function update(state, dt, elapsed) {
    const events = [];
    if (status === 'active') elapsedTime += Math.max(dt || 0, 0);

    if (status === 'active' && state?.crashed) {
      status = 'failed'; failReason = state.crashReason || 'Aircraft Damaged Beyond Recovery';
      events.push('fail'); lastEvents = events; updateRingVisuals(elapsed);
      return getHudMissionData(state);
    }

    if (status === 'active' && state?.position) {
      const pos = state.position;
      if (currentMode === MODES.RESCUE) {
        const cps = MISSION_DEFS.rescue.checkpoints;
        if (checkpointIndex < cps.length) {
          const cp = cps[checkpointIndex], dist = Math.hypot(pos.x - cp.x, pos.y - cp.y, pos.z - cp.z);
          if (dist < cp.radius + 12) {
            score += Math.round(500 + clamp(1 - dist / (cp.radius + 12), 0, 1) * 250);
            checkpointIndex++; events.push('checkpoint');
          }
        } else {
          const rz = MISSION_DEFS.rescue.rescueZone;
          if (Math.hypot(pos.x - rz.x, pos.z - rz.z) < rz.radius && (state.aglM ?? pos.y) < rz.maxAltitude) {
            score += 2500 + Math.max(0, Math.round(1800 - elapsedTime * 5))
              + Math.round((state.fuelPct ?? 80) * 6) + Math.round((100 - (state.damagePct ?? 0)) * 8);
            status = 'complete'; completeSummary = 'Survivors Rescued at Coral Cove'; events.push('complete');
          }
        }
      } else if (currentMode === MODES.LANDING) {
        const gates = MISSION_DEFS.landing.gates;
        if (checkpointIndex < gates.length) {
          const g = gates[checkpointIndex], dist = Math.hypot(pos.x - g.x, pos.y - g.y, pos.z - g.z);
          if (dist < g.radius + 15) {
            gatesHit++; score += Math.round(450 + clamp(1 - dist / (g.radius + 15), 0, 1) * 250);
            checkpointIndex++; events.push('checkpoint');
          } else if (pos.z < g.z - 30) checkpointIndex++;
        }
        if (state.rolloutComplete || (state.landedSafely && (state.airspeedMs ?? 0) < 6)) {
          const td = state.touchdownStats;
          score += (td?.score ?? Math.max(400, 1500 - Math.round(Math.abs(pos.x) * 35)))
            + gatesHit * 350 + Math.round((100 - (state.damagePct ?? 0)) * 5);
          status = 'complete';
          completeSummary = td?.qualityLabel ? `${td.qualityLabel} Runway 36 Landing` : 'Safe Runway 36 Touchdown';
          events.push('complete');
        }
      } else if (currentMode === MODES.RINGS) {
        const rings = MISSION_DEFS.rings.rings;
        if (checkpointIndex < rings.length) {
          const r = rings[checkpointIndex], dist = Math.hypot(pos.x - r.x, pos.y - r.y, pos.z - r.z);
          if (dist < r.radius + 12) {
            score += Math.round(400 + clamp(1 - dist / (r.radius + 12), 0, 1) * 250);
            checkpointIndex++; events.push('checkpoint');
            if (checkpointIndex >= rings.length) {
              score += 1500 + Math.max(0, Math.round(2000 - elapsedTime * 8));
              status = 'complete'; completeSummary = 'Archipelago Ring Course Cleared'; events.push('complete');
            }
          }
        }
      }
    }

    updateRingVisuals(elapsed);
    lastEvents = events;
    return getHudMissionData(state);
  }

  function getResults(state) {
    const avgSpeedMs = state?.speedSamples > 0 ? state.speedSum / state.speedSamples : (state?.airspeedMs ?? 0);
    const crashed = status === 'failed' || Boolean(state?.crashed);
    const landed = Boolean(state?.landedSafely);
    const summaryText = crashed ? (failReason || state?.crashReason || 'Impact with terrain or water.')
      : (completeSummary || 'Flight objectives evaluated.');
    return {
      mode: currentMode, status, crashed, landed,
      title: status === 'complete' ? (completeSummary || 'Mission Complete') : crashed ? 'Flight Terminated' : 'Flight Summary',
      summary: summaryText, reason: summaryText,
      flightTime: state?.flightTime ?? elapsedTime, maxAltitudeM: state?.maxAltitudeM ?? 0, avgSpeedMs,
      checkpointsCompleted: checkpointIndex, checkpointsTotal: checkpointTotal, checkpointTotal,
      gatesHit, landingQuality: state?.touchdownStats?.qualityLabel ?? null,
      touchdownStats: state?.touchdownStats ?? null, score,
    };
  }

  function dispose() { clearVisuals(); scene.remove(rootGroup); }

  return { startMode, update, getHudMissionData, getResults, dispose };
}
