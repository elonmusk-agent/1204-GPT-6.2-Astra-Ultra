import * as THREE from 'three';
import { PEDAL_TOP_HEIGHT, setPedalPosition } from './rig.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const matte = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.78 });

function mesh(parent, geometry, material) {
  const part = new THREE.Mesh(geometry, material);
  part.castShadow = true;
  part.receiveShadow = true;
  parent.add(part);
  return part;
}

function oval(parent, center, radii, material) {
  const part = mesh(parent, new THREE.SphereGeometry(1, 24, 16), material);
  part.position.fromArray(center);
  part.scale.fromArray(radii);
  return part;
}

function line(parent, points, radius, material) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => v(...p)));
  return mesh(
    parent,
    new THREE.TubeGeometry(curve, Math.max(12, points.length * 4), radius, 7, false),
    material,
  );
}

// Closed section rings without a duplicated vertex along the longitudinal seam.
function rings(count, sides, point, reverse = false) {
  const position = [],
    indices = [];
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < sides; j++) position.push(...point(i, (j * TAU) / sides));
  }
  for (let i = 0; i < count - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j,
        b = i * sides + ((j + 1) % sides);
      const c = a + sides,
        d = b + sides;
      if (reverse) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// The silhouette is defined by sections. Cubic interpolation keeps the neck,
// bill and tail smooth even where their proportions change quickly.
function interpolate(sections, t) {
  const i = Math.min(sections.length - 2, Math.floor(t));
  const f = t - i,
    f2 = f * f,
    f3 = f2 * f;
  return sections[i].map((p1, k) => {
    const p0 = sections[Math.max(0, i - 1)][k],
      p2 = sections[i + 1][k];
    const p3 = sections[Math.min(sections.length - 1, i + 2)][k];
    return (
      (2 * f3 - 3 * f2 + 1) * p1 +
      (f3 - 2 * f2 + f) * (p2 - p0) * 0.5 +
      (-2 * f3 + 3 * f2) * p2 +
      (f3 - f2) * (p3 - p1) * 0.5
    );
  });
}

function loft(parent, sections, material, vertical = false) {
  const subdivisions = 4;
  const steps = (sections.length - 1) * subdivisions + 1;
  const rows = Array.from({ length: steps }, (_, i) => interpolate(sections, i / subdivisions));
  const geometry = rings(
    steps,
    28,
    (i, theta) => {
      const [along, center, a, b] = rows[i];
      const u = Math.cos(theta) * Math.max(0.0002, a),
        z = Math.sin(theta) * Math.max(0.0002, b);
      return vertical ? [center + u, along, z] : [along, center + u, z];
    },
    vertical,
  );
  return mesh(parent, geometry, material);
}

function feather(parent, start, end, depth, breadth, material) {
  const a = v(...start),
    direction = v(...end).sub(a),
    l = direction.length();
  const part = loft(
    parent,
    [
      [0, 0, 0.002, 0.002],
      [l * 0.23, 0, depth * 0.82, breadth * 0.76],
      [l * 0.52, 0, depth, breadth],
      [l * 0.81, 0, depth * 0.64, breadth * 0.7],
      [l, 0, 0.001, 0.001],
    ],
    material,
  );
  part.position.copy(a);
  part.quaternion.setFromUnitVectors(X, direction.normalize());
  return part;
}

// Batch rigid pieces individually for each moving joint. This keeps the
// sculpted feather layers and stitched details cheap to render and shadow.
function batch(group) {
  const bins = new Map();
  for (const part of [...group.children]) {
    if (!part.isMesh) continue;
    part.updateMatrix();
    const geometry = part.geometry.clone();
    if (!geometry.index) {
      geometry.setIndex(Array.from({ length: geometry.attributes.position.count }, (_, i) => i));
    }
    for (const key of Object.keys(geometry.attributes)) {
      if (!['normal', 'position', 'color'].includes(key)) geometry.deleteAttribute(key);
    }
    geometry.applyMatrix4(part.matrix);
    if (!bins.has(part.material)) bins.set(part.material, []);
    bins.get(part.material).push(geometry);
    part.geometry.dispose();
    group.remove(part);
  }
  for (const [material, geometries] of bins) {
    mesh(group, mergeGeometries(geometries), material);
    geometries.forEach((g) => g.dispose());
  }
}

export function createPelican() {
  const group = new THREE.Group();
  group.name = 'Pelican cyclist';
  const body = new THREE.Group(),
    headJoint = new THREE.Group(),
    head = new THREE.Group();
  group.add(body);
  body.add(headJoint);
  headJoint.position.set(-0.08, 2.57, 0);
  headJoint.add(head);
  head.position.set(0.08, -2.57, 0);

  const ivory = matte(0xfff7df),
    wingIvory = matte(0xf6ecd5),
    pearl = matte(0xe5d9bc);
  const flightShade = matte(0x35464a);
  const teal = matte(0x175e5c),
    tealEdge = matte(0x103f42),
    seafoam = matte(0x6daba0);
  const scarfRed = matte(0xd64a32),
    scarfShade = matte(0xb83a29),
    stripe = matte(0xffe7bb);
  const ochre = matte(0xde914f),
    lightFoot = matte(0xf1ad66),
    gape = matte(0x853f31);
  const eyeSkin = matte(0xe9aa69),
    iris = matte(0x638a83);
  const pupil = new THREE.MeshStandardMaterial({ color: 0x142729, roughness: 0.24 });
  const warmWhite = matte(0xfff9df);

  loft(
    body,
    [
      [-1.16, 2.26, 0.008, 0.008],
      [-1.01, 2.2, 0.17, 0.22],
      [-0.76, 2.19, 0.33, 0.338],
      [-0.45, 2.16, 0.46, 0.395],
      [-0.22, 2.15, 0.48, 0.38],
      [0.01, 2.2, 0.397, 0.31],
      [0.17, 2.26, 0.25, 0.204],
      [0.236, 2.27, 0.01, 0.01],
    ],
    ivory,
  );

  // Black-tipped flight feathers and the short fan behind the saddle.
  for (let i = -2; i <= 2; i++) {
    const z = i * 0.095,
      stop = -1.49 + 0.048 * Math.abs(i);
    feather(body, [-0.76, 2.19, z * 0.5], [stop, 2.4 - 0.023 * Math.abs(i), z], 0.068, 0.07, flightShade);
    feather(
      body,
      [-0.75, 2.22, z * 0.45],
      [stop + 0.16, 2.385 - 0.022 * Math.abs(i), z * 0.84],
      0.087,
      0.083,
      i % 2 ? wingIvory : pearl,
    );
  }

  // The neck bows back at the nape, then turns forward under the skull.
  loft(
    head,
    [
      [2.16, -0.106, 0.23, 0.24],
      [2.38, -0.04, 0.248, 0.264],
      [2.6, -0.055, 0.207, 0.208],
      [2.82, -0.105, 0.176, 0.177],
      [3.02, -0.097, 0.174, 0.17],
      [3.14, -0.023, 0.234, 0.205],
      [3.24, 0.063, 0.287, 0.235],
      [3.38, 0.094, 0.32, 0.247],
      [3.5, 0.083, 0.274, 0.214],
      [3.58, 0.046, 0.174, 0.149],
      [3.624, 0.03, 0.014, 0.014],
    ],
    ivory,
    true,
  );

  // The pouch and maxilla share one continuous surface. Their seam follows
  // the mouth all the way to the small, downward-curving terminal hook.
  const bill = [
    // x, mouth height, top height, pouch depth, half width
    [0.22, 3.304, 0.061, 0.044, 0.15],
    [0.36, 3.304, 0.099, 0.168, 0.195],
    [0.5, 3.288, 0.104, 0.295, 0.192],
    [0.69, 3.257, 0.093, 0.326, 0.171],
    [0.93, 3.22, 0.075, 0.278, 0.137],
    [1.19, 3.19, 0.062, 0.189, 0.098],
    [1.4, 3.164, 0.047, 0.108, 0.062],
    [1.55, 3.144, 0.035, 0.047, 0.033],
    [1.594, 3.11, 0.026, 0.021, 0.018],
    [1.603, 3.078, 0.003, 0.003, 0.003],
  ];
  const billSteps = (bill.length - 1) * 7 + 1,
    sides = 48;
  const billRows = Array.from({ length: billSteps }, (_, i) => interpolate(bill, i / 7));
  const billGeometry = rings(billSteps, sides, (i, theta) => {
    const [x, y, top, depth, breadth] = billRows[i];
    const c = Math.cos(theta);
    return [x, y + c * (c >= 0 ? top : depth), Math.sin(theta) * breadth];
  });
  const warmTop = new THREE.Color(0xffbe66),
    topLip = new THREE.Color(0xf19a50);
  const pouchBase = new THREE.Color(0xe57850),
    pouchLit = new THREE.Color(0xffa26a);
  const tipColor = new THREE.Color(0xf18347),
    colors = [],
    mix = new THREE.Color();
  for (let i = 0; i < billSteps; i++) {
    for (let j = 0; j < sides; j++) {
      const c = Math.cos((j * TAU) / sides);
      if (c >= 0) mix.copy(topLip).lerp(warmTop, c);
      else mix.copy(pouchLit).lerp(pouchBase, -c * 0.93);
      mix.lerp(tipColor, THREE.MathUtils.smoothstep(billRows[i][0], 1.41, 1.6));
      colors.push(mix.r, mix.g, mix.b);
    }
  }
  billGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mesh(head, billGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.64 }));
  for (const s of [-1, 1]) {
    line(
      head,
      bill.slice(0, 9).map(([x, y, , , w]) => [x, y + 0.002, s * w]),
      0.009,
      gape,
    );
    oval(head, [0.432, 3.363, s * 0.153], [0.035, 0.0095, 0.018], gape).rotation.z = -0.06;
  }

  // Helmet-like cycling cap with a short curved visor and woven race stripe.
  const capRows = [
    [3.471, 0.064, 0.304, 0.236],
    [3.496, 0.059, 0.336, 0.263],
    [3.574, 0.034, 0.32, 0.247],
    [3.655, 0.013, 0.263, 0.215],
    [3.721, -0.002, 0.172, 0.137],
    [3.748, -0.008, 0.012, 0.012],
  ];
  loft(head, capRows, teal, true);
  loft(
    head,
    [
      [3.474, 0.052, 0.306, 0.239],
      [3.486, 0.054, 0.333, 0.259],
      [3.509, 0.054, 0.337, 0.263],
      [3.516, 0.05, 0.318, 0.25],
    ],
    tealEdge,
    true,
  );

  const visor = loft(
    head,
    [
      [0.16, 3.508, 0.014, 0.175],
      [0.32, 3.513, 0.022, 0.223],
      [0.466, 3.509, 0.026, 0.183],
      [0.564, 3.48, 0.018, 0.107],
      [0.6, 3.464, 0.002, 0.002],
    ],
    teal,
  );
  visor.rotation.z = -0.008;
  line(
    head,
    [
      [-0.266, 3.525, 0],
      [-0.223, 3.627, 0],
      [-0.132, 3.716, 0],
      [-0.007, 3.749, 0],
      [0.136, 3.714, 0],
      [0.25, 3.647, 0],
      [0.343, 3.525, 0],
    ],
    0.023,
    stripe,
  );
  for (const s of [-1, 1]) {
    line(
      head,
      [
        [-0.263, 3.529, s * 0.072],
        [-0.194, 3.64, s * 0.115],
        [-0.105, 3.71, s * 0.094],
        [-0.009, 3.744, s * 0.025],
      ],
      0.006,
      seafoam,
    );
  }
  oval(head, [-0.003, 3.751, 0], [0.04, 0.021, 0.04], tealEdge);

  // Tailor the club patch to the crown so its rim sits flush as the camera orbits.
  const patchX = -0.035,
    patchY = 3.596;
  function capPatch(geometry, side, material, lift) {
    const points = geometry.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const x = patchX + points.getX(i),
        y = patchY + points.getY(i);
      let low = 0,
        high = capRows.length - 1;
      for (let j = 0; j < 14; j++) {
        const mid = (low + high) * 0.5;
        if (interpolate(capRows, mid)[0] < y) low = mid;
        else high = mid;
      }
      const [, center, rx, rz] = interpolate(capRows, (low + high) * 0.5);
      const z = rz * Math.sqrt(Math.max(0, 1 - ((x - center) / rx) ** 2));
      points.setXYZ(i, x, y, side * (z + lift));
    }
    if (side < 0) {
      const indices = geometry.index.array;
      for (let i = 0; i < indices.length; i += 3)
        [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
    }
    geometry.computeVertexNormals();
    mesh(head, geometry, material);
  }
  for (const s of [-1, 1]) {
    // A small circular enamel crest with a swept wing cut into its centre.
    const rim = new THREE.CircleGeometry(1, 40).scale(0.106, 0.075, 1);
    const center = new THREE.CircleGeometry(1, 40).scale(0.091, 0.063, 1);
    const wing = new THREE.Shape();
    wing.moveTo(0.067, 0.028);
    wing.quadraticCurveTo(0.057, -0.028, 0.002, -0.032);
    wing.lineTo(-0.035, -0.027);
    wing.lineTo(-0.012, -0.011);
    wing.lineTo(-0.054, -0.013);
    wing.lineTo(-0.027, 0.003);
    wing.lineTo(-0.072, 0.012);
    wing.quadraticCurveTo(-0.015, 0.014, 0.067, 0.028);
    capPatch(rim, s, ochre, 0.0045);
    capPatch(center, s, stripe, 0.009);
    capPatch(new THREE.ShapeGeometry(wing, 14), s, tealEdge, 0.014);
  }

  feather(head, [-0.109, 3.386, 0], [-0.428, 3.153, -0.008], 0.064, 0.084, pearl);
  feather(head, [-0.134, 3.347, 0.008], [-0.369, 3.103, 0.014], 0.058, 0.077, wingIvory);
  const eyes = [];
  for (const s of [-1, 1]) {
    // Warm bare facial skin, pale sclera, dark teal iris and a pin of catchlight.
    oval(head, [0.202, 3.369, s * 0.213], [0.13, 0.11, 0.038], eyeSkin).rotation.z = 0.12;
    const eye = new THREE.Group();
    eye.position.set(0.207, 3.371, s * 0.235);
    head.add(eye);
    oval(eye, [0, 0, 0], [0.082, 0.083, 0.035], warmWhite);
    oval(eye, [0.018, 0.001, s * 0.023], [0.053, 0.06, 0.024], iris);
    oval(eye, [0.024, 0.001, s * 0.039], [0.04, 0.05, 0.015], pupil);
    oval(eye, [0.033, 0.024, s * 0.052], [0.0105, 0.012, 0.0055], warmWhite);
    batch(eye);
    eyes.push(eye);
    // Nape feathers are gently swept back by the sea breeze.
    feather(head, [-0.116, 3.326, s * 0.119], [-0.389, 3.149, s * 0.129], 0.055, 0.045, wingIvory);
    feather(head, [-0.106, 3.309, s * 0.135], [-0.293, 3.112, s * 0.15], 0.047, 0.034, ivory);
  }

  // The folded upper wing opens into a narrow, feathered wrist on each grip.
  for (const s of [-1, 1]) {
    const wing = loft(
      body,
      [
        [-0.89, 2.234, 0.012, 0.007],
        [-0.7, 2.259, 0.137, 0.09],
        [-0.48, 2.279, 0.195, 0.137],
        [-0.24, 2.27, 0.21, 0.13],
        [0.03, 2.206, 0.166, 0.103],
        [0.31, 2.106, 0.119, 0.083],
        [0.58, 2.009, 0.079, 0.065],
        [0.78, 1.964, 0.067, 0.069],
        [0.874, 1.934, 0.023, 0.043],
      ],
      wingIvory,
    );
    wing.position.z = s * 0.3;
    const feathers = [
      [[-0.53, 2.24, 0.34], [-1.029, 2.253, 0.274], 0.08, 0.064, pearl],
      [[-0.36, 2.205, 0.388], [-0.885, 2.143, 0.34], 0.094, 0.062, pearl],
      [[-0.19, 2.191, 0.405], [-0.658, 2.085, 0.354], 0.086, 0.06, wingIvory],
      [[-0.03, 2.166, 0.397], [-0.423, 2.035, 0.339], 0.075, 0.049, pearl],
      [[0.12, 2.17, 0.37], [0.669, 1.979, 0.381], 0.086, 0.06, wingIvory],
      [[0.31, 2.11, 0.365], [0.811, 1.941, 0.414], 0.069, 0.052, ivory],
      [[0.478, 2.061, 0.351], [0.864, 1.931, 0.392], 0.06, 0.046, pearl],
      [[0.546, 2.043, 0.358], [0.872, 1.946, 0.366], 0.054, 0.045, ivory],
    ];
    for (const [a, b, h, w, m] of feathers) {
      feather(body, [a[0], a[1], s * a[2]], [b[0], b[1], s * b[2]], h, w, m);
    }
    // Two small overlapping coverts delineate the shoulder on the folded wing.
    feather(body, [-0.19, 2.333, s * 0.415], [-0.54, 2.208, s * 0.463], 0.078, 0.025, ivory);
    feather(body, [-0.31, 2.388, s * 0.389], [-0.68, 2.257, s * 0.42], 0.078, 0.024, wingIvory);
    feather(body, [-0.49, 2.387, s * 0.378], [-0.85, 2.261, s * 0.36], 0.069, 0.023, ivory);
    oval(body, [0.834, 1.936, s * 0.389], [0.066, 0.063, 0.058], wingIvory).rotation.z = -0.27;
  }

  // Fabric collar and two silk scarf tails, hinged separately from the neck.
  const collar = loft(
    body,
    [
      [2.648, -0.077, 0.198, 0.209],
      [2.66, -0.074, 0.222, 0.232],
      [2.715, -0.079, 0.223, 0.229],
      [2.761, -0.086, 0.201, 0.215],
      [2.767, -0.087, 0.18, 0.18],
    ],
    scarfRed,
    true,
  );
  collar.rotation.z = -0.012;
  oval(body, [-0.258, 2.713, 0.081], [0.091, 0.086, 0.091], scarfShade);
  const ribbons = [];
  function ribbon(points, halfWidths, material, z) {
    const segment = new THREE.Group();
    body.add(segment);
    segment.position.set(-0.273, 2.724, z);
    const n = 44,
      pos = [],
      idx = [],
      uv = [];
    const curve = new THREE.CatmullRomCurve3(points.map((p) => v(...p)));
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        center = curve.getPoint(u),
        tangent = curve.getTangent(u);
      const width = interpolate(
        halfWidths.map((k) => [k]),
        u * (halfWidths.length - 1),
      )[0];
      const normal = v(-tangent.y, tangent.x, 0).normalize();
      for (let j = 0; j < 3; j++) {
        const q = center.clone().addScaledVector(normal, (j - 1) * width);
        pos.push(q.x, q.y, q.z + (j === 1 ? 0.013 : 0));
        uv.push(u, j / 2);
      }
      if (i < n) {
        for (let j = 0; j < 2; j++) {
          const a = i * 3 + j;
          idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.addGroup(0, 33 * 12, 0);
    g.addGroup(33 * 12, 2 * 12, 1);
    g.addGroup(35 * 12, 2 * 12, 0);
    g.addGroup(37 * 12, 1 * 12, 1);
    g.addGroup(38 * 12, (n - 38) * 12, 0);
    g.computeVertexNormals();
    const front = material.clone(),
      cream = stripe.clone();
    front.side = THREE.DoubleSide;
    cream.side = THREE.DoubleSide;
    mesh(segment, g, [front, cream]);
    ribbons.push(segment);
  }
  ribbon(
    [
      [0, 0, 0],
      [-0.23, 0.031, 0.022],
      [-0.46, 0.106, 0.063],
      [-0.71, 0.096, 0.098],
      [-0.94, 0.165, 0.072],
    ],
    [0.035, 0.063, 0.062, 0.059, 0.003],
    scarfRed,
    0.063,
  );
  ribbon(
    [
      [0, 0, 0],
      [-0.18, -0.045, -0.014],
      [-0.36, -0.029, -0.002],
      [-0.57, 0.011, 0.009],
      [-0.77, -0.003, -0.006],
    ],
    [0.028, 0.05, 0.042, 0.042, 0.003],
    scarfShade,
    0.023,
  );

  // Each two-link hind limb ends at the moving pedal; the webbed foot stays
  // level while the hock folds backwards through the entire crank revolution.
  const legs = [];
  const webSkin = matte(0xf59d49);
  const thighLength = 0.59,
    shinLength = 0.625;
  for (const s of [-1, 1]) {
    const limbGroup = new THREE.Group();
    group.add(limbGroup);
    const thigh = mesh(limbGroup, new THREE.CylinderGeometry(0.047, 0.063, 1, 16), ochre);
    const shin = mesh(limbGroup, new THREE.CylinderGeometry(0.032, 0.048, 1, 16), lightFoot);
    const hock = oval(limbGroup, [0, 0, 0], [0.052, 0.059, 0.052], ochre);
    const foot = new THREE.Group();
    foot.name = s > 0 ? 'Right foot' : 'Left foot';
    limbGroup.add(foot);
    oval(foot, [-0.035, 0.054, 0], [0.133, 0.058, 0.092], webSkin);
    // The three splayed toes cup gently over the pedal's outer edge. The
    // membrane arches between them and leaves a scallop before each toe tip.
    const shape = new THREE.Shape();
    shape.moveTo(-0.119, -0.019);
    shape.quadraticCurveTo(-0.047, -0.073, 0.111, -0.148);
    shape.quadraticCurveTo(0.166, -0.183, 0.153, -0.136);
    shape.quadraticCurveTo(0.115, -0.064, 0.224, -0.021);
    shape.quadraticCurveTo(0.287, 0.002, 0.218, 0.024);
    shape.quadraticCurveTo(0.111, 0.061, 0.159, 0.129);
    shape.quadraticCurveTo(0.193, 0.185, 0.126, 0.149);
    shape.quadraticCurveTo(-0.015, 0.096, -0.119, 0.029);
    shape.closePath();
    const web = new THREE.ExtrudeGeometry(shape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.011,
      bevelSize: 0.014,
      bevelSegments: 3,
      curveSegments: 12,
    });
    web.rotateX(-Math.PI / 2);
    const points = web.attributes.position;
    const soleHeight = (x, z) => 0.027 + 0.023 * Math.exp(-((x - 0.035) ** 2) / 0.01) - s * z * 0.133;
    for (let j = 0; j < points.count; j++) {
      points.setY(j, points.getY(j) + soleHeight(points.getX(j), points.getZ(j)));
    }
    web.computeVertexNormals();
    mesh(foot, web, webSkin);
    for (const k of [-1, 0, 1]) {
      const endX = k === 0 ? 0.237 : 0.151,
        endZ = k * 0.141;
      line(
        foot,
        [
          [-0.049, 0.075, k * 0.023],
          [0.045, 0.08 - s * k * 0.007, k * 0.067],
          [endX * 0.73, soleHeight(endX * 0.73, endZ * 0.79) + 0.031, endZ * 0.79],
          [endX, soleHeight(endX, endZ) + 0.018, endZ],
        ],
        0.014,
        lightFoot,
      );
    }
    oval(foot, [-0.102, 0.083, 0], [0.041, 0.057, 0.043], ochre).rotation.z = 0.18;
    batch(foot);
    legs.push({ s, thigh, shin, hock, foot, hip: v(-0.34, 1.79, s * 0.232) });
  }

  batch(body);
  batch(head);
  const joint = v(0, 0, 0),
    delta = v(0, 0, 0),
    ankle = v(0, 0, 0);
  const ankleOffset = v(-0.106, 0.08, 0);
  function placeBone(part, a, b) {
    delta.subVectors(b, a);
    part.position.copy(a).addScaledVector(delta, 0.5);
    part.scale.y = delta.length();
    part.quaternion.setFromUnitVectors(Y, delta.normalize());
  }
  function update(a, t) {
    const pulse = Math.sin(2 * a + 0.4);
    body.position.y = 0.01 * pulse;
    headJoint.rotation.z = 0.006 * pulse + 0.006 * Math.sin(t * 1.59);
    ribbons[0].rotation.z = 0.041 * Math.sin(t * 4.8) + 0.013 * Math.sin(t * 7.6);
    ribbons[1].rotation.z = 0.039 * Math.sin(t * 4.8 - 0.92);
    ribbons[0].rotation.y = 0.041 * Math.sin(t * 3.4 + 0.8);
    const blinkPhase = (t + 1.2) % 5.37;
    const openness = blinkPhase < 0.16 ? 1 - 0.92 * Math.sin((blinkPhase * Math.PI) / 0.16) : 1;
    eyes.forEach((eye) => {
      eye.scale.y = openness;
    });
    for (const { s, thigh, shin, hock, foot, hip } of legs) {
      setPedalPosition(foot.position, a, s);
      foot.position.y += PEDAL_TOP_HEIGHT;
      ankle.copy(foot.position).add(ankleOffset);
      hip.y = 1.79 + 0.01 * pulse;
      const dx = ankle.x - hip.x,
        dy = ankle.y - hip.y,
        d = Math.max(0.001, Math.hypot(dx, dy));
      const projection = Math.min(
        thighLength,
        (d * d + thighLength * thighLength - shinLength * shinLength) / (2 * d),
      );
      const lift = Math.sqrt(Math.max(0, thighLength * thighLength - projection * projection));
      joint.set(
        hip.x + (dx * projection + dy * lift) / d,
        hip.y + (dy * projection - dx * lift) / d,
        s * 0.269,
      );
      placeBone(thigh, hip, joint);
      placeBone(shin, joint, ankle);
      hock.position.copy(joint);
    }
  }
  update(0, 0);
  return { group, update };
}
