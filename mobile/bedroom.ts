import {
  PlaneGeometry,
  BoxGeometry,
  SphereGeometry,
  CylinderGeometry,
  ConeGeometry,
  BufferGeometry,
  Vector3,
  Matrix4,
  Matrix3,
  Quaternion,
  Euler,
  Color,
} from "three";
export type Part = "Window" | "Bed" | "Sofa" | "Heater" | "Purifier" | "Lamp" | "Plant";
export const anchors: Record<Part, number[]> = {
  Window: [-2.86, 2, 0.48],
  Bed: [0.2, 0.8, -0.53],
  Sofa: [0.05, 0.8, 0.32],
  Heater: [-2.61, 0.5, 0.47],
  Purifier: [2.08, 0.68, 1.58],
  Lamp: [2.1, 1.26, -1.93],
  Plant: [-2.12, 1.05, -1.96],
};
const white = 0xfff8ea,
  wood = 0xe29a69,
  ink = 0x302554,
  blue = 0x494fe4,
  glass = 0x9cdcff,
  gold = 0xffbe58;
// Packed XYZ, normal and sRGB. Batch static clay surfaces once per room.
let cached:
  { heater: boolean; purifier: boolean; living: boolean; data: Float32Array[] } | undefined;
export function bedroom(heater: boolean, purifier: boolean, living = false) {
  if (cached && cached.heater === heater && cached.purifier === purifier && cached.living === living)
    return cached.data;
  const batches: number[][] = Array.from({ length: 5 }, () => []);
  let layer = 0;
  const ball = new SphereGeometry(0.5, 14, 10),
    tube = new CylinderGeometry(0.5, 0.5, 1, 24),
    block = new BoxGeometry();
  const v = new Vector3(),
    n = new Vector3();
  function add(
    shape: BufferGeometry,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const color = new Color(c).convertLinearToSRGB(),
      m = new Matrix4().compose(
        new Vector3(x, y, z),
        new Quaternion().setFromEuler(new Euler(rx, ry, rz, "YXZ")),
        new Vector3(w, h, d),
      ),
      normal = new Matrix3().getNormalMatrix(m);
    const { position, normal: norm } = shape.attributes;
    const data = batches[layer];
    for (let j = 0; j < (shape.index?.count ?? position.count); j++) {
      const i = shape.index?.getX(j) ?? j;
      v.fromBufferAttribute(position, i).applyMatrix4(m);
      n.fromBufferAttribute(norm, i).applyMatrix3(normal).normalize();
      data.push(v.x, v.y, v.z, n.x, n.y, n.z, color.r, color.g, color.b);
    }
  }
  const sphere = add.bind(null, ball),
    cyl = add.bind(null, tube);
  function box(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    if (!r) return add(block, c, x, y, z, w, h, d, rx, ry, rz);
    const g = new BoxGeometry(w, h, d, 5, 5, 5);
    const { position: p, normal: q } = g.attributes;
    const radius = Math.min(w / 2, h / 2, d / 2, r);
    const a = new Vector3(w / 2 - radius, h / 2 - radius, d / 2 - radius);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      n.set(Math.sign(v.x) * a.x, Math.sign(v.y) * a.y, Math.sign(v.z) * a.z);
      const dir = new Vector3().fromBufferAttribute(p, i);
      for (const k of ["x", "y", "z"] as const)
        dir[k] =
          Math.sign(dir[k]) *
          (Math.abs(dir[k]) / ([w, h, d]["xyz".indexOf(k)] / 2) - 0.19);
      dir.normalize();
      n.addScaledVector(dir, radius);
      p.setXYZ(i, n.x, n.y, n.z);
      q.setXYZ(i, dir.x, dir.y, dir.z);
    }
    add(g, c, x, y, z, 1, 1, 1, rx, ry, rz);
  }
  box(ink, 0, -0.19, 0, 6.25, 0.35, 5.64, 0.12);
  for (let i = 0; i < 15; i++)
    box(
      [0x5558b8, 0x6062c7, 0x5452b0][i % 3],
      0,
      0,
      -2.52 + i * 0.36,
      6,
      0.065,
      0.354,
    );
  box(0xb3a7eb, 0, 1.86, -2.72, 6.18, 3.8, 0.17, 0.052);
  box(0xc4baf7, -3, 1.86, 0, 0.16, 3.8, 5.58, 0.05);
  box(0x8e79cf, -2.89, 0.13, 0, 0.08, 0.2, 5.4);
  box(0x8975cb, 0, 0.13, -2.6, 5.8, 0.2, 0.08);
  // Recessed sky and left-hinged glazed casement
  box(white, -2.86, 2.18, 0.48, 0.14, 2.24, 2.56, 0.07);
  box(glass, -2.77, 2.19, 0.48, 0.05, 2.03, 2.37);
  sphere(0xffedab, -2.73, 2.74, 0.95, 0.04, 0.45, 0.45);
  for (let i = 0; i < 7; i++)
    sphere(
      0xe1eaff,
      -2.72,
      1.42 + Math.sin(i) * 0.15,
      -0.46 + i * 0.31,
      0.04,
      0.34,
      0.43,
    );
  box(white, -2.73, 1.04, 0.48, 0.48, 0.12, 2.73, 0.055);
  layer = 1;
  for (const z of [-0.71, 0.48, 1.67])
    box(white, -2.66, 2.18, z, 0.1, 2.16, 0.085);
  for (const y of [1.14, 2.25, 3.23])
    box(white, -2.66, y, 0.48, 0.1, 0.082, 2.42);
  layer = 0;
  for (const z of [-0.96, 1.94])
    for (let i = 0; i < 4; i++)
      sphere(
        i % 2 ? 0x8172dc : 0x9588e9,
        -2.65,
        2.13,
        z + 0.087 * i,
        0.26,
        2.55,
        0.19,
      );
  cyl(gold, -2.65, 3.42, 0.61, 0.06, 3.7, 0.06, Math.PI / 2);
  // Woven oval rug and stitched border
  for (const [i, c] of [0xe39a81, white, 0xeeb498, 0xf9d6bd].entries())
    cyl(
      c,
      0.14,
      0.052 + i * 0.009,
      0.4,
      4.38 - i * 0.17,
      0.03,
      4.16 - i * 0.17,
    );
  for (let i = 0; i < 42; i++)
    sphere(
      white,
      0.14 + 2.06 * Math.cos(i * 0.15),
      0.087,
      0.4 + 1.96 * Math.sin(i * 0.15),
      0.08,
      0.02,
      0.08,
    );
  if (living) {
    // Living room: rounded sofa, low coffee table and a wall-mounted TV console.
    box(0x554397, 0.05, 0.315, 0.32, 3.35, 0.48, 1.05, 0.18);
    box(0x8575df, 0.05, 0.85, 0.88, 3.48, 0.92, 0.34, 0.16);
    for (const x of [-1.12, 0, 1.12]) box(0xafa1fb, x, 0.8, 0.65, 1.02, 0.48, 0.15, 0.1);
    for (const x of [-1.22, 1.32]) box(0x7566c7, x, 0.65, 0.28, 0.22, 0.72, 1.12, 0.1);
    for (const x of [-1.18, 1.28]) for (const z of [-0.02, 0.68]) cyl(wood, x, 0.205, z, 0.075, 0.26, 0.075);
    cyl(0xe39a81, 0.05, 0.16, -0.62, 1.35, 0.12, 0.95);
    for (const x of [-0.9, 1]) for (const z of [-1.18, -0.06]) cyl(wood, x, 0.325, z, 0.055, 0.5, 0.055);
    box(0x9b694f, 0.05, 0.54, -0.62, 2.08, 0.13, 1.3, 0.09);
    box(0x332746, 0, 2.16, -2.54, 2.5, 1.45, 0.12, 0.1);
    box(0x5154d8, 0, 2.16, -2.46, 2.32, 1.27, 0.025, 0.07);
    box(wood, 0, 0.43, -2.39, 3, 0.72, 0.35, 0.08);
    box(white, 0, 0.79, -2.19, 3.1, 0.08, 0.62, 0.06);
  } else {
  // Upholstered bed, tufted headboard, pillows and draped quilt
  for (const x of [-0.87, 1.19])
    for (const z of [-2, 1.03]) cyl(wood, x, 0.24, z, 0.19, 0.42, 0.19);
  box(0x554397, 0.16, 0.42, -0.52, 2.64, 0.42, 3.87, 0.16);
  box(0x8575df, 0.16, 1, -2.32, 2.8, 1.72, 0.34, 0.16);
  for (let i = 0; i < 6; i++)
    box(0xafa1fb, -0.94 + i * 0.44, 1.26, -2.12, 0.43, 1.03, 0.19, 0.09);
  box(white, 0.16, 0.78, -0.43, 2.52, 0.41, 3.58, 0.19);
  for (const x of [-0.45, 0.77]) {
    sphere(white, x, 1.12, -1.64, 1.45, 0.48, 1.14, 0.32);
    box(0xfff3e1, x, 1.13, -1.64, 1.2, 0.38, 0.84, 0.18, 0.32);
  }
  box(gold, 0.17, 1.28, -1.32, 0.66, 0.62, 0.25, 0.12, -0.28, 0.08, -0.18);
  box(0xffc7bd, 0.16, 0.97, 0.32, 2.75, 0.33, 2.32, 0.16);
  box(0xffe2cf, 0.16, 1.13, -0.66, 2.74, 0.21, 0.45, 0.1);

  const quilt = new PlaneGeometry(1, 1, 70, 30);
  const qp = quilt.attributes.position;
  for (let i = 0; i < qp.count; i++) {
    const u = qp.getX(i),
      t = qp.getY(i) + 0.5;
    const angle = Math.min(Math.PI / 2, Math.max(0, (t - 0.47) * 8.7));
    const crease =
      0.018 * Math.cos(57 * u + 1.6 * t) +
      0.019 * Math.sin(29 * u + t * 4) +
      0.006 * Math.cos(90 * u);
    const edge = 0.16 + crease;
    qp.setXYZ(
      i,
      0.16 + 2.86 * u,
      1.07 + edge * Math.cos(angle) - Math.max(0, t - 0.65) * 1.7,
      0.37 +
        Math.min(t, 0.47) * 2.12 +
        edge * Math.sin(angle) +
        Math.max(0, t - 0.65) * 0.22,
    );
  }
  quilt.computeVertexNormals();
  const qn = quilt.attributes.normal;
  for (let i = 0; i < qn.count; i++)
    qn.setXYZ(i, -qn.getX(i), -qn.getY(i), -qn.getZ(i));
  add(quilt, 0x9090ee, 0, 0, 0, 1, 1, 1);
  for (let i = 0; i < 22; i++) {
    const j = i * 3 + 3;
    cyl(white, qp.getX(j), qp.getY(j) - 0.04, qp.getZ(j), 0.024, 0.11, 0.024);
  }
  for (let i = 0; i < 3; i++)
    box(white, 0.16, 1.272, 0.5 + i * 0.055, 2.72, 0.009, 0.018);
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 3; j++) {
      const q = (18 + j * 3) * 71 + 4 + i * 7 + (j % 2) * 3;
      sphere(
        white,
        qp.getX(q),
        qp.getY(q) + 0.003,
        qp.getZ(q),
        0.048,
        0.018,
        0.048,
      );
    }
  // Nightstand with porcelain mushroom lamp
  for (const x of [1.8, 2.4])
    for (const z of [-2.2, -1.62]) cyl(ink, x, 0.24, z, 0.068, 0.4, 0.068);
  box(wood, 2.1, 0.53, -1.95, 0.88, 0.55, 0.85, 0.09);
  box(0xffcb8a, 2.1, 0.57, -1.52, 0.74, 0.3, 0.055, 0.025);
  sphere(gold, 2.1, 0.57, -1.45, 0.1, 0.1, 0.1);
  cyl(ink, 2.1, 0.85, -1.95, 0.41, 0.06, 0.41);
  cyl(gold, 2.1, 1.12, -1.95, 0.07, 0.58, 0.07);
  sphere(0xffd381, 2.1, 1.44, -1.95, 0.74, 0.53, 0.74);
  cyl(0xffecaf, 2.1, 1.39, -1.95, 0.73, 0.14, 0.73);
  }
  function plant(x: number, y: number, z: number, s: number) {
    cyl(0xc66954, x, y + 0.22 * s, z, 0.54 * s, 0.44 * s, 0.54 * s);
    cyl(0xffaa88, x, y + 0.41 * s, z, 0.62 * s, 0.11 * s, 0.62 * s);
    cyl(ink, x, y + 0.48 * s, z, 0.49 * s, 0.018, 0.49 * s);
    for (let i = 0; i < 11; i++) {
      const t = i * 2.4,
        h = 0.57 + (i % 5) * 0.17;
      cyl(0x285660, x, y + s * (0.44 + h / 2), z, 0.026 * s, s * h, 0.026 * s);
      sphere(
        [0x369986, 0x6acd9e, 0x217b74][i % 3],
        x + 0.22 * s * Math.sin(t),
        y + s * (0.5 + h),
        z + 0.22 * s * Math.cos(t),
        0.38 * s,
        0.105 * s,
        0.89 * s,
        -0.78,
        t,
      );
    }
  }
  plant(-2.05, 0.05, -1.96, 1.14);
  plant(-2.35, 0.04, 2.13, 0.55);
  box(wood, -1.77, 2.32, -2.43, 1.75, 0.11, 0.38, 0.05);
  plant(-2.25, 2.39, -2.43, 0.46);
  for (let i = 0; i < 5; i++)
    box(
      [blue, gold, white, 0xf5968b, ink][i],
      -1.75 + i * 0.14,
      2.61,
      -2.44,
      0.126,
      0.47 + 0.1 * Math.cos(i),
      0.25,
      0.025,
    );
  for (const x of [0.22, 1.67]) {
    box(wood, x, 2.67, -2.58, 1.16, 1.28, 0.105, 0.04);
    box(white, x, 2.67, -2.514, 1.04, 1.16, 0.025);
    sphere(x > 1 ? blue : gold, x, 2.78, -2.49, 0.65, 0.65, 0.025);
    sphere(
      x > 1 ? 0xffac8b : 0x7873d6,
      x - 0.06,
      2.43,
      -2.47,
      0.85,
      0.34,
      0.02,
    );
  }
  if (heater) {
    box(white, -2.69, 0.56, 0.45, 0.28, 0.75, 1.93, 0.1);
    for (let j = 0; j < 10; j++)
      box(0xe9dbff, -2.51, 0.57, -0.38 + j * 0.18, 0.21, 0.67, 0.12, 0.06);
  }
  if (purifier) {
    cyl(white, 2.08, 0.61, 1.58, 0.84, 1.09, 0.84);
    cyl(ink, 2.08, 1.16, 1.58, 0.76, 0.05, 0.76);
    for (let i = 0; i < 14; i++)
      cyl(
        0xb4abe5,
        2.08 + 0.415 * Math.cos(i * 0.45),
        0.49,
        1.58 + 0.415 * Math.sin(i * 0.45),
        0.032,
        0.53,
        0.032,
      );
    layer = 2;
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257;
      sphere(
        0xb8baf5,
        2.08 + 0.18 * Math.sin(a),
        1.2,
        1.58 + 0.18 * Math.cos(a),
        0.13,
        0.05,
        0.31,
        0,
        a + 0.36,
      );
    }
    sphere(blue, 2.08, 1.21, 1.58, 0.2, 0.08, 0.2);
  }
  for (const id of [3]) {
    layer = id;
    sphere(0xa1ffff, 0, 0, 0, 0.065, 0.065, 0.065);
  }
  layer = 4;
  cyl(0x9cecff, 0.31, 0, 0, 0.06, 0.62, 0.06, 0, 0, -Math.PI / 2);
  add(new ConeGeometry(0.18, 0.36, 10), 0x9cecff, 0.77, 0, 0, 1, 1, 1, 0, -Math.PI / 2);
  cached = {
    heater,
    purifier,
    living,
    data: batches.map((data) => new Float32Array(data)),
  };
  return cached.data;
}
