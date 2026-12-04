import * as THREE from 'three';
import {
  CHAINRING_RADIUS,
  CRANK_CENTER,
  CRANK_RADIUS,
  PEDAL_LATERAL_OFFSET,
  PEDAL_TOP_HEIGHT,
  SPROCKET_RADIUS,
  WHEEL_RADIUS,
  setPedalPosition,
} from './rig.js';

const TAU = 2 * Math.PI;
const rearX = -1.13;
const frontX = 1.13;
const { x: crankX, y: crankY } = CRANK_CENTER;
const up = new THREE.Vector3(0, 1, 0);
const vector = (p) => new THREE.Vector3(...p);
const paint = (color, roughness, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

function makePalette() {
  return {
    enamel: paint(0x18756d, 0.27, 0.38),
    trim: paint(0xe9b965, 0.36, 0.38),
    cream: paint(0xffe5b1, 0.65),
    sidewall: paint(0xdbb68a, 0.72),
    rubber: paint(0x303a38, 0.89),
    leather: paint(0x924a2d, 0.61),
    darkLeather: paint(0x583320, 0.54),
    alloy: paint(0xd6e4df, 0.32, 0.48),
    wire: paint(0x849894, 0.39, 0.42),
    dark: paint(0x435451, 0.4, 0.36),
    bulb: new THREE.MeshStandardMaterial({
      color: 0xffe9aa,
      emissive: 0xffd28a,
      emissiveIntensity: 0.21,
      roughness: 0.2,
    }),
    red: paint(0xca4e37, 0.25, 0.11),
  };
}

// Assemble fixed parts of a moving assembly into one draw call per finish.
class Assembly {
  constructor(name) {
    this.group = new THREE.Group();
    this.group.name = name;
    this.surfaces = new Map();
  }

  part(geometry, material, position, rotation, scale) {
    if (position || rotation || scale) {
      const matrix = new THREE.Matrix4().compose(
        position ?? new THREE.Vector3(),
        rotation ?? new THREE.Quaternion(),
        scale ?? new THREE.Vector3(1, 1, 1),
      );
      geometry.applyMatrix4(matrix);
    }
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    let surface = this.surfaces.get(material);
    if (!surface) {
      surface = { positions: [], normals: [] };
      this.surfaces.set(material, surface);
    }
    for (const n of flat.getAttribute('position').array) surface.positions.push(n);
    for (const n of flat.getAttribute('normal').array) surface.normals.push(n);
    if (flat !== geometry) flat.dispose();
    geometry.dispose();
  }

  rod(from, to, radius, material, otherRadius = radius, sides = 12) {
    const a = vector(from),
      b = vector(to);
    const delta = b.clone().sub(a);
    this.part(
      new THREE.CylinderGeometry(otherRadius, radius, delta.length(), sides),
      material,
      a.lerp(b, 0.5),
      new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()),
    );
  }

  curve(points, radius, material, divisions = 24) {
    const path = new THREE.CatmullRomCurve3(points.map(vector));
    this.part(new THREE.TubeGeometry(path, divisions, radius, 8, false), material);
  }

  oval(center, size, material) {
    this.part(new THREE.SphereGeometry(1, 20, 12), material, vector(center), undefined, vector(size));
  }

  ring(center, radius, tube, material, sides = 80) {
    this.part(new THREE.TorusGeometry(radius, tube, 8, sides), material, vector(center));
  }

  finish() {
    for (const [material, data] of this.surfaces) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.surfaces.clear();
    return this.group;
  }
}

function buildWheel(p, x) {
  const assembly = new Assembly(x > 0 ? 'Front wheel' : 'Rear wheel');
  const tyreSection = 0.055;
  const tyreCentre = WHEEL_RADIUS - tyreSection;
  const rim = 0.614;
  assembly.ring([0, 0, 0], tyreCentre, tyreSection, p.rubber);
  assembly.ring([0, 0, 0], rim, 0.026, p.alloy);

  for (const s of [-1, 1]) {
    // An annular strip follows the rounded tyre sidewall.
    const vertices = [],
      indices = [];
    for (let i = 0; i <= 80; i++) {
      const angle = (TAU * i) / 80;
      for (let j = 0; j <= 6; j++) {
        const section = 0.94 + (j / 6) * 1.25;
        const r = tyreCentre + 0.0555 * Math.cos(section);
        vertices.push(r * Math.cos(angle), r * Math.sin(angle), s * 0.0555 * Math.sin(section));
      }
    }
    for (let i = 0; i < 80; i++) {
      for (let j = 0; j < 6; j++) {
        const a = i * 7 + j,
          b = a + 7;
        if (s > 0) indices.push(a, b, b + 1, a, b + 1, a + 1);
        else indices.push(a, b + 1, b, a, a + 1, b + 1);
      }
    }
    const band = new THREE.BufferGeometry();
    band.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    band.setIndex(indices);
    band.computeVertexNormals();
    assembly.part(band, p.cream);
    assembly.ring([0, 0, 0.054 * s], tyreCentre, 0.0028, p.sidewall);
    assembly.ring([0, 0, 0.021 * s], rim - 0.004, 0.0045, p.dark);

    for (let i = 0; i < 16; i++) {
      const angle = ((i * 2 + (s + 1) / 2) * TAU) / 32;
      const flange = angle + (i % 2 ? 0.69 : -0.69);
      assembly.rod(
        [0.062 * Math.cos(flange), 0.062 * Math.sin(flange), s * 0.07],
        [rim * Math.cos(angle), rim * Math.sin(angle), 0],
        0.0048,
        p.wire,
        0.0048,
        5,
      );
    }
    assembly.rod([0, 0, 0.056 * s], [0, 0, 0.075 * s], 0.074, p.alloy);
  }
  assembly.rod([0, 0, -0.1], [0, 0, 0.1], 0.045, p.dark);
  assembly.rod([0.187, 0.532, 0], [0.204, 0.579, 0], 0.009, p.dark);
  const wheel = assembly.finish();
  wheel.position.set(x, WHEEL_RADIUS, 0);
  return wheel;
}

function addForkAndFrame(f, p) {
  const rear = [rearX, WHEEL_RADIUS, 0];
  const seat = [-0.37, 1.505, 0];
  const bracket = [crankX, crankY, 0];
  const upperHead = [0.729, 1.575, 0];
  const lowerHead = [0.815, 1.355, 0];
  f.rod(seat, upperHead, 0.042, p.enamel);
  f.rod(bracket, lowerHead, 0.049, p.enamel, 0.054);
  f.rod(bracket, seat, 0.045, p.enamel);
  f.rod(lowerHead, upperHead, 0.068, p.enamel);
  const collar = (a, b, t0, t1, radius, material) => {
    const start = vector(a),
      end = vector(b);
    f.rod(start.clone().lerp(end, t0).toArray(), start.lerp(end, t1).toArray(), radius, material);
  };
  collar(lowerHead, upperHead, -0.03, 0.105, 0.072, p.alloy);
  collar(lowerHead, upperHead, 0.89, 1.1, 0.071, p.alloy);
  for (const t of [0.22, 0.76]) {
    collar(bracket, lowerHead, t, t + 0.043, 0.054, p.cream);
    collar(bracket, lowerHead, t + 0.055, t + 0.067, 0.055, p.trim);
  }
  collar(seat, upperHead, 0.735, 0.94, 0.0428, p.cream);
  collar(seat, upperHead, 0.71, 0.717, 0.0435, p.trim);
  collar(bracket, seat, 0.95, 1.02, 0.052, p.alloy);

  for (const s of [-1, 1]) {
    const end = [rear[0], rear[1], 0.116 * s];
    f.rod(end, [-0.085, 0.8, 0.058 * s], 0.02, p.enamel, 0.028);
    f.rod(end, [-0.399, 1.468, 0.031 * s], 0.018, p.enamel, 0.024);
    f.oval(end, [0.066, 0.046, 0.016], p.enamel);
    f.curve(
      [
        [0.86, 1.31, 0.071 * s],
        [0.93, 1.11, 0.102 * s],
        [1.025, 0.824, 0.111 * s],
        [frontX, WHEEL_RADIUS, 0.115 * s],
      ],
      0.027,
      p.enamel,
      16,
    );
    f.rod([0.817, 1.355, 0], [0.868, 1.306, 0.08 * s], 0.038, p.alloy);
    f.oval([frontX, WHEEL_RADIUS, 0.115 * s], [0.049, 0.04, 0.018], p.enamel);
    for (const x of [rearX, frontX]) {
      f.rod([x, WHEEL_RADIUS, 0.11 * s], [x, WHEEL_RADIUS, 0.145 * s], 0.032, p.alloy, 0.03, 6);
    }
    f.oval([0.767, 1.476, s * 0.056], [0.027, 0.042, 0.014], p.trim);
  }
  f.rod([-0.366, 1.49, 0], [-0.431, 1.652, 0], 0.029, p.alloy);
  f.rod([crankX, crankY, -0.084], [crankX, crankY, 0.084], 0.076, p.enamel);
}

function addSaddle(f, p) {
  for (const side of [-1, 1]) {
    f.curve(
      [
        [-0.585, 1.645, 0.087 * side],
        [-0.515, 1.588, 0.063 * side],
        [-0.377, 1.586, 0.049 * side],
        [-0.237, 1.65, 0.031 * side],
      ],
      0.011,
      p.alloy,
      12,
    );
  }
  const sections = [
    [-0.663, 1.681, 0.003, 0.004],
    [-0.643, 1.68, 0.088, 0.035],
    [-0.582, 1.67, 0.135, 0.056],
    [-0.47, 1.664, 0.128, 0.06],
    [-0.37, 1.661, 0.087, 0.045],
    [-0.27, 1.66, 0.048, 0.034],
    [-0.178, 1.663, 0.045, 0.033],
    [-0.153, 1.66, 0.004, 0.004],
  ];
  const vertices = [],
    indices = [];
  const sides = 24;
  sections.forEach(([x, y, width, height], j) => {
    for (let i = 0; i < sides; i++) {
      const a = (i * TAU) / sides;
      vertices.push(x, y + Math.cos(a) * height, Math.sin(a) * width);
      if (j < sections.length - 1) {
        const b = j * sides + i,
          c = j * sides + ((i + 1) % sides);
        indices.push(b, c, c + sides, b, c + sides, b + sides);
      }
    }
  });
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  f.part(shape, p.leather);
  for (const s of [-1, 1]) {
    f.curve(
      sections.map(([x, y, width]) => [x, y - 0.01, width * s]),
      0.006,
      p.darkLeather,
    );
    for (const [x, y, width] of [sections[2], sections[3], sections[6]]) {
      f.oval([x, y + 0.003, width * s], [0.011, 0.01, 0.005], p.trim);
    }
  }
}

function addCockpit(f, p) {
  f.rod([0.726, 1.592, 0], [0.653, 1.785, 0], 0.03, p.alloy);
  f.rod([0.653, 1.785, 0], [0.922, 1.836, 0], 0.033, p.alloy);
  f.rod([0.922, 1.836, -0.04], [0.922, 1.836, 0.04], 0.045, p.dark);
  for (const s of [-1, 1]) {
    f.curve(
      [
        [0.922, 1.836, 0],
        [0.94, 1.843, 0.15 * s],
        [0.963, 1.909, 0.285 * s],
        [0.927, 1.916, 0.334 * s],
        [0.778, 1.922, 0.411 * s],
      ],
      0.024,
      p.alloy,
      20,
    );
    f.rod([0.9, 1.917, 0.351 * s], [0.758, 1.922, 0.422 * s], 0.037, p.rubber);
    f.rod([0.905, 1.916, 0.348 * s], [0.893, 1.917, 0.354 * s], 0.039, p.trim);
    f.curve(
      [
        [0.915, 1.908, 0.343 * s],
        [0.944, 1.862, 0.347 * s],
        [0.886, 1.82, 0.385 * s],
        [0.843, 1.816, 0.39 * s],
      ],
      0.009,
      p.alloy,
      12,
    );
    f.curve(
      [
        [0.937, 1.889, 0.332 * s],
        [1.128, 1.745, 0.22 * s],
        [1.064, 1.568, 0.1 * s],
        [0.844, 1.37, 0.076 * s],
      ],
      0.008,
      p.rubber,
      22,
    );
  }
  f.curve(
    [
      [0.844, 1.37, -0.076],
      [0.654, 1.509, -0.055],
      [-0.357, 1.467, -0.054],
      [-0.594, 1.319, -0.08],
    ],
    0.007,
    p.rubber,
    24,
  );
  f.rod([0.853, 1.375, 0], [0.995, 1.5, 0], 0.019, p.dark);
  f.oval([1.04, 1.493, 0], [0.106, 0.069, 0.069], p.dark);
  f.oval([1.108, 1.494, 0], [0.045, 0.066, 0.065], p.alloy);
  f.oval([1.124, 1.495, 0], [0.033, 0.055, 0.056], p.bulb);
}

function addChain(f, p) {
  const radiusRear = SPROCKET_RADIUS,
    radiusFront = CHAINRING_RADIUS,
    z = 0.141;
  const dx = crankX - rearX,
    dy = crankY - WHEEL_RADIUS;
  const angle = Math.atan2(dy, dx);
  const tangent = Math.acos((radiusRear - radiusFront) / Math.hypot(dx, dy));
  const top = angle + tangent,
    bottom = angle - tangent;
  const rearArc = new THREE.ArcCurve(rearX, WHEEL_RADIUS, radiusRear, top, bottom + TAU, false);
  const frontArc = new THREE.ArcCurve(crankX, crankY, radiusFront, bottom, top, false);
  const path = new THREE.CurvePath();
  path.add(rearArc);
  path.add(new THREE.LineCurve(rearArc.getPoint(1), frontArc.getPoint(0)));
  path.add(frontArc);
  path.add(new THREE.LineCurve(frontArc.getPoint(1), rearArc.getPoint(0)));
  const loop = path
    .getSpacedPoints(120)
    .slice(0, -1)
    .map((v) => new THREE.Vector3(v.x, v.y, z));
  const smooth = new THREE.CatmullRomCurve3(loop, true);
  f.part(new THREE.TubeGeometry(smooth, 120, 0.0105, 6, true), p.dark);
  for (const pt of path.getSpacedPoints(75).slice(0, -1)) {
    f.rod([pt.x, pt.y, z + 0.005], [pt.x, pt.y, z + 0.011], 0.005, p.alloy, 0.005, 5);
  }
  f.ring([rearX, WHEEL_RADIUS, z], radiusRear - 0.005, 0.013, p.dark, 32);
  f.rod([rearX, WHEEL_RADIUS, 0.099], [rearX, WHEEL_RADIUS, z], 0.068, p.wire);
}

function buildDrivetrain(p) {
  const rotating = new Assembly('Chainring and cranks');
  rotating.ring([0, 0, 0.141], 0.165, 0.013, p.alloy, 60);
  for (let i = 0; i < 5; i++) {
    const theta = (i * TAU) / 5;
    const c = Math.cos(theta),
      s = Math.sin(theta);
    rotating.rod([0.022 * c, 0.022 * s, 0.14], [0.16 * c, 0.16 * s, 0.14], 0.021, p.dark, 0.014, 8);
    rotating.oval([0.117 * c, 0.117 * s, 0.16], [0.012, 0.012, 0.006], p.alloy);
  }
  for (const s of [-1, 1]) {
    rotating.rod([0, 0, 0.175 * s], [CRANK_RADIUS * s, 0, 0.211 * s], 0.026, p.alloy, 0.017);
    rotating.rod([0, 0, 0.145 * s], [0, 0, 0.188 * s], 0.04, p.dark);
    rotating.rod(
      [CRANK_RADIUS * s, 0, 0.21 * s],
      [CRANK_RADIUS * s, 0, (PEDAL_LATERAL_OFFSET + 0.002) * s],
      0.016,
      p.dark,
    );
  }
  const cranks = rotating.finish();
  cranks.position.set(crankX, crankY, 0);
  const pedals = [-1, 1].map((s) => {
    const pedal = new Assembly(s > 0 ? 'Near pedal' : 'Far pedal');
    pedal.part(new THREE.BoxGeometry(0.175, 0.055, 0.152), p.dark);
    const gripThickness = 0.018;
    for (const x of [-0.069, 0.069]) {
      pedal.part(
        new THREE.BoxGeometry(0.032, gripThickness, 0.156),
        p.rubber,
        vector([x, PEDAL_TOP_HEIGHT - gripThickness / 2, 0]),
      );
    }
    pedal.part(new THREE.BoxGeometry(0.105, 0.022, 0.007), p.trim, vector([0, 0, 0.076 * s]));
    return pedal.finish();
  });
  return { cranks, pedals };
}

export function createBicycle() {
  const group = new THREE.Group();
  group.name = 'Club touring bicycle';
  const palette = makePalette();
  const chassis = new Assembly('Enameled frame and fittings');
  addForkAndFrame(chassis, palette);
  addSaddle(chassis, palette);
  addCockpit(chassis, palette);
  addChain(chassis, palette);
  const frame = chassis.finish();
  const wheels = [buildWheel(palette, rearX), buildWheel(palette, frontX)];
  const { cranks, pedals } = buildDrivetrain(palette);
  group.add(frame, ...wheels, cranks, ...pedals);

  function update(a, travel) {
    cranks.rotation.z = a;
    for (const wheel of wheels) wheel.rotation.z = -travel / WHEEL_RADIUS;
    for (let i = 0; i < pedals.length; i++) {
      const side = i === 0 ? -1 : 1;
      setPedalPosition(pedals[i].position, a, side);
    }
  }
  update(0, 0);
  return { group, update };
}
