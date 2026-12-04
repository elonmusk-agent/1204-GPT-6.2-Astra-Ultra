import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createBicycle } from '../src/bicycle.js';
import { createCoast } from '../src/coast.js';
import { createPelican } from '../src/pelican.js';
import {
  BASE_SPEED_MPS,
  CRANK_RADIUS,
  GEAR_RATIO,
  PEDAL_LATERAL_OFFSET,
  PEDAL_TOP_HEIGHT,
  WHEEL_RADIUS,
} from '../src/rig.js';

const bicycle = createBicycle(),
  rider = createPelican(),
  coast = createCoast();
const scene = new THREE.Group();
// A translated and rotated scene catches accidental world/local coordinate mix-ups.
scene.position.set(1.25, 0.3, -2);
scene.rotation.y = 0.37;
scene.add(bicycle.group, rider.group, coast.group);

const fullTurn = 2 * Math.PI;
function eachPose(check) {
  for (let degree = 0; degree <= 360; degree++) {
    const angle = (-degree * fullTurn) / 360;
    const distance = -angle * GEAR_RATIO * WHEEL_RADIUS;
    const time = distance / BASE_SPEED_MPS;
    rider.update(angle, time);
    bicycle.update(angle, distance);
    coast.update(distance, time);
    scene.updateMatrixWorld(true);
    check({ degree, angle, distance });
  }
}

function assertNear(actual, expected, message, tolerance = 1e-7) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message} (actual ${actual}, expected ${expected})`,
  );
}

test('both feet remain in contact with level pedal treads throughout a revolution', () => {
  const cranks = bicycle.group.getObjectByName('Chainring and cranks');
  const up = new THREE.Vector3(0, 1, 0);
  const feet = [
    {
      side: 1,
      foot: rider.group.getObjectByName('Right foot'),
      pedal: bicycle.group.getObjectByName('Near pedal'),
    },
    {
      side: -1,
      foot: rider.group.getObjectByName('Left foot'),
      pedal: bicycle.group.getObjectByName('Far pedal'),
    },
  ];
  eachPose(({ degree }) => {
    for (const { side, foot, pedal } of feet) {
      const label = `${foot.name} at ${degree}°`;
      const axis = cranks.localToWorld(
        new THREE.Vector3(side * CRANK_RADIUS, 0, side * PEDAL_LATERAL_OFFSET),
      );
      const pedalCenter = pedal.getWorldPosition(new THREE.Vector3());
      assertNear(pedalCenter.distanceTo(axis), 0, `${label} spindle and crank`);

      const normal = up.clone().transformDirection(pedal.matrixWorld);
      assertNear(normal.distanceTo(up), 0, `${label} tread normal`);
      const contact = foot.getWorldPosition(new THREE.Vector3());
      const expected = pedal.localToWorld(new THREE.Vector3(0, PEDAL_TOP_HEIGHT, 0));
      assertNear(contact.distanceTo(expected), 0, `${label} contact point`);

      // Check the rendered grip and foot meshes as well as their animation pivots.
      const treadY = new THREE.Box3().setFromObject(pedal).max.y;
      const soleY = new THREE.Box3().setFromObject(foot).min.y;
      assertNear(contact.y, treadY, `${label} rendered tread height`);
      assert.ok(soleY <= treadY + 0.001 && soleY >= treadY - 0.006, `${label} sole contact`);
    }
  });
});

test('both wheel angles match the distance travelled and the fixed gear ratio', () => {
  const wheels = ['Front wheel', 'Rear wheel'].map((name) => bicycle.group.getObjectByName(name));
  eachPose(({ degree, angle, distance }) => {
    for (const wheel of wheels) {
      assertNear(
        -wheel.rotation.z * WHEEL_RADIUS,
        distance,
        `${wheel.name} rolling distance at ${degree}°`,
      );
      assertNear(wheel.rotation.z, angle * GEAR_RATIO, `${wheel.name} gearing at ${degree}°`);
    }
  });
});

test('animated rider, bicycle and coast retain finite geometry and world transforms', () => {
  const geometries = new Set();
  scene.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
  });
  for (const geometry of geometries) {
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      assert.ok(attribute.array.every(Number.isFinite), `Finite ${name} attribute`);
    }
  }
  eachPose(({ degree }) => {
    scene.traverse((object) => {
      assert.ok(
        object.matrixWorld.elements.every(Number.isFinite),
        `Finite ${object.name || object.type} transform at ${degree}°`,
      );
    });
  });
});
