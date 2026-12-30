import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ART } from "@/lib/piece-art";
import type { ShapePart } from "@/lib/piece-shapes";
import type { PieceStyle } from "@/lib/pieces";

/*
 * Staunton-style pieces. Round parts are turned on a lathe from a profile, the way real ones are.
 * Every piece stands on y = 0 and faces -z.
 */

/** A profile step: a line to [radius, height], or a curve to it by way of a control point. */
type Step = [r: number, y: number] | [r: number, y: number, viaR: number, viaY: number];

/** Foot, bead and a stem that sweeps up to the given radius and height. */
const stand = (foot: number, stem: number, top: number): Step[] => [
  [0, 0],
  [foot - 0.02, 0],
  [foot, 0.02, foot, 0],
  [foot, 0.075],
  [foot * 0.88, 0.125, foot, 0.12],
  [foot * 0.84, 0.13],
  [foot * 0.72, 0.225, foot * 1.0, 0.185],
  [foot * 0.66, 0.235],
  [stem, top, stem * 1.02, 0.27 + top * 0.12],
];
/** A rounded disc around the stem. */
const collar = (r: number, y: number, after: number): Step[] => [
  [r - 0.03, y + 0.012],
  [r - 0.03, y + 0.058, r + 0.03, y + 0.035],
  [after, y + 0.07],
];

const PROFILES: Record<string, Step[]> = {
  p: [...stand(0.3, 0.095, 0.47), ...collar(0.19, 0.47, 0.1), [0, 0.56]],
  r: [
    ...stand(0.34, 0.18, 0.58), ...collar(0.245, 0.58, 0.19),
    [0.27, 0.75, 0.2, 0.72], [0.27, 0.86], [0.185, 0.86], [0.185, 0.82], [0, 0.82],
  ],
  n: [...stand(0.34, 0.25, 0.31), ...collar(0.275, 0.29, 0.2), [0, 0.37]],
  b: [...stand(0.33, 0.1, 0.66), ...collar(0.21, 0.66, 0.11), ...collar(0.155, 0.735, 0.09), [0, 0.82]],
  q: [
    ...stand(0.35, 0.115, 0.84), ...collar(0.235, 0.84, 0.13), ...collar(0.18, 0.915, 0.12),
    [0.245, 1.27, 0.13, 1.14], [0.205, 1.27], [0.13, 1.23, 0.18, 1.23], [0, 1.29, 0.08, 1.29],
  ],
  k: [
    ...stand(0.36, 0.125, 0.92), ...collar(0.245, 0.92, 0.14), ...collar(0.19, 0.995, 0.13),
    [0.225, 1.33, 0.14, 1.2], [0.215, 1.355, 0.23, 1.35], [0.07, 1.425, 0.17, 1.4], [0, 1.43],
  ],
};
export const PIECE_TYPES = Object.keys(PROFILES);

function profile(steps: Step[]) {
  const points: THREE.Vector2[] = [];
  let at = new THREE.Vector2();
  for (const [r, y, viaR, viaY] of steps) {
    const to = new THREE.Vector2(r, y);
    if (viaR !== undefined && viaY !== undefined) {
      points.push(...new THREE.QuadraticBezierCurve(at, new THREE.Vector2(viaR, viaY), to).getPoints(10));
    } else {
      // Points close to both ends keep the edges crisp, since shading is smoothed between points.
      const inset = Math.min(0.006, at.distanceTo(to) / 3);
      const along = to.clone().sub(at).setLength(inset);
      points.push(at.clone(), at.clone().add(along), to.clone().sub(along), to);
    }
    at = to;
  }
  return points.filter((p, i) => i === 0 || p.distanceTo(points[i - 1]) > 1e-4);
}

/** Turns a profile, darkening the grooves a little where less light would reach. */
function turn(steps: Step[]) {
  const points = profile(steps);
  const geometry = new THREE.LatheGeometry(points, 48);
  const shade = points.map((p) => {
    const reach = Math.max(...points.filter((q) => Math.abs(q.y - p.y) < 0.09).map((q) => q.x - Math.abs(q.y - p.y)));
    return 1 - Math.min(0.5, Math.max(0, reach - p.x) * 4);
  });
  const { count } = geometry.attributes.position;
  const color = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.fill(shade[i % points.length], i * 3, i * 3 + 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
  return geometry;
}

/** Moves every vertex, then works out the shading again. */
function sculpt(geometry: THREE.BufferGeometry, change: (v: THREE.Vector3) => void) {
  const { position } = geometry.attributes;
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    change(v);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const ball = (radius: number, x: number, y: number, z: number, detail = 24) =>
  new THREE.SphereGeometry(radius, detail, Math.round(detail * 0.7)).translate(x, y, z);

const around = (count: number, make: (angle: number) => THREE.BufferGeometry) =>
  Array.from({ length: count }, (_, i) => make((i / count) * Math.PI * 2));

/** One block of the rook's battlements. */
function battlement(angle: number) {
  const half = 0.36;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, 0.262, -half, half, false);
  shape.absarc(0, 0, 0.193, half, -half, true);
  return new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 8 })
    .rotateX(-Math.PI / 2)
    .translate(0, 0.85, 0)
    .rotateY(angle);
}

/** The bishop's mitre, with its slanted cut. */
function mitre() {
  const points = new THREE.SplineCurve(
    [[0.07, 0.8], [0.135, 0.86], [0.168, 0.95], [0.14, 1.06], [0.07, 1.16], [0.0, 1.2]].map(([r, y]) => new THREE.Vector2(r, y)),
  ).getPoints(80);
  return sculpt(new THREE.LatheGeometry(points, 96), (v) => {
    const cut = Math.abs((v.y - 1.045) * 0.8 - (v.x - 0.06) * 0.75);
    const depth = THREE.MathUtils.smoothstep(v.x, -0.02, 0.03) * (1 - THREE.MathUtils.smoothstep(cut, 0.012, 0.03));
    v.x *= 1 - 0.5 * depth;
    v.z *= 1 - 0.25 * depth;
  });
}

/** The queen's crown points: a rim that rises and falls. */
function coronet() {
  const points = [[0.17, 1.17], [0.21, 1.22], [0.25, 1.28], [0.265, 1.33], [0.24, 1.33], [0.215, 1.28], [0.17, 1.22]];
  return sculpt(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 90), (v) => {
    if (v.y > 1.27) v.y -= 0.032 * (1 - Math.cos(9 * Math.atan2(v.x, v.z)));
  });
}

/** The king's cross, wider at the ends of its arms. */
function cross() {
  const s = new THREE.Shape();
  const [n, w, l] = [0.026, 0.055, 0.115];
  const outline = [[-w, l], [w, l], [n, n], [l, w], [l, -w], [n, -n], [w * 0.9, -l], [-w * 0.9, -l], [-n, -n], [-l, -w], [-l, w], [-n, n]];
  outline.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelSize: 0.012, bevelThickness: 0.014, bevelSegments: 3 }).translate(0, 1.55, -0.0175);
}

/** A solid along a bent line. Each station is [forward, up, half depth, half width]. */
function loft(stations: number[][], steps: number) {
  const line = new THREE.CatmullRomCurve3(stations.map(([f, y]) => new THREE.Vector3(f, y, 0)));
  const size = new THREE.CatmullRomCurve3(stations.map(([, , d, w]) => new THREE.Vector3(d, w, 0)));
  const sides = 28;
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const c = line.getPoint(i / steps);
    const t = line.getTangent(i / steps);
    const { x: depth, y: width } = size.getPoint(i / steps);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const out = Math.cos(a) * Math.max(0, depth);
      position.push(Math.sin(a) * Math.max(0, width), c.y + t.x * out, -(c.x - t.y * out));
      if (i === steps) continue;
      const k = i * sides + j;
      const next = i * sides + ((j + 1) % sides);
      index.push(k, next, k + sides, next, next + sides, k + sides);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function horse() {
  const neck = loft([
    [0.0, 0.33, 0.2, 0.19], [-0.03, 0.46, 0.215, 0.165], [-0.075, 0.62, 0.195, 0.135],
    [-0.075, 0.8, 0.165, 0.115], [-0.02, 0.96, 0.13, 0.1], [0.04, 1.05, 0.06, 0.06], [0.05, 1.07, 0, 0],
  ], 36);
  const head = loft([
    [-0.08, 1.08, 0, 0], [-0.055, 1.055, 0.075, 0.06], [0.03, 0.985, 0.13, 0.1], [0.12, 0.905, 0.12, 0.092],
    [0.215, 0.815, 0.088, 0.07], [0.29, 0.745, 0.082, 0.07], [0.325, 0.71, 0.06, 0.052], [0.335, 0.7, 0, 0],
  ], 40);
  // The mane: overlapping locks down the back of the neck.
  const locks = [[-0.105, 1.09], [-0.175, 1.02], [-0.225, 0.93], [-0.255, 0.83], [-0.27, 0.73], [-0.27, 0.63], [-0.255, 0.53]];
  const mane = locks.map(([f, y], i) =>
    new THREE.SphereGeometry(1, 16, 12).scale(0.036, 0.105, 0.052).rotateX(0.6 - i * 0.12).translate(0, y, -f));
  const pairs = [-1, 1].flatMap((side) => [
    new THREE.ConeGeometry(0.04, 0.15, 14).scale(0.75, 1, 1).rotateX(0.2).rotateZ(-side * 0.16).translate(side * 0.052, 1.145, 0.045),
    ball(0.021, side * 0.088, 0.975, -0.085, 14), // eye
    ball(0.075, side * 0.04, 0.895, -0.035, 18), // cheek
    ball(0.016, side * 0.056, 0.755, -0.31, 12), // nostril
  ]);
  return [neck, head, ...mane, ...pairs];
}

function extras(type: string): THREE.BufferGeometry[] {
  switch (type) {
    case "p": return [ball(0.165, 0, 0.68, 0, 32)];
    case "r": return around(6, battlement);
    case "n": return horse();
    case "b": return [mitre(), ball(0.042, 0, 1.225, 0)];
    case "q": return [coronet(), ball(0.06, 0, 1.33, 0)];
    case "k": return [cross()];
    default: return [];
  }
}

/** A piece of the wooden tournament set. */
export const classicGeometry = (type: string) => join([turn(PROFILES[type]), ...extras(type)]);

const parse = (d: string) =>
  new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`).paths;

function toLine(px: number, py: number, line: THREE.Vector2[]) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const t = THREE.MathUtils.clamp(((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    best = Math.min(best, Math.hypot(px - a.x - t * dx, py - a.y - t * dy));
  }
  return best;
}

/**
 * The rounded front of a figure, as heights on a grid over its drawing. Each part swells from its own edge and lies
 * on top of the parts before it, and the drawing's inner lines are inlaid. Outside the parts the surface dips into
 * the solid behind it, which gives a clean edge however coarse the grid is.
 */
function relief(parts: ShapePart[]) {
  const step = 0.4;
  const size = Math.round(44 / step) + 1;
  let height = new Float32Array(size * size).fill(-0.8);
  const inside = new Uint8Array(size * size);

  /** Runs over the grid points around some points of the drawing. */
  const near = (points: THREE.Vector2[], margin: number, visit: (i: number, x: number, y: number) => void) => {
    const box = new THREE.Box2().setFromPoints(points).expandByScalar(margin);
    const cell = (v: number) => THREE.MathUtils.clamp(Math.round(v / step), 0, size - 1);
    for (let y = cell(box.min.y); y <= cell(box.max.y); y++) {
      for (let x = cell(box.min.x); x <= cell(box.max.x); x++) visit(y * size + x, x * step, y * step);
    }
  };

  for (const { path, as } of parts) {
    if (!path || as) continue;
    for (const shape of parse(path).flatMap((p) => SVGLoader.createShapes(p))) {
      const points = shape.getPoints(8);
      const outline = [...points, points[0]];
      near(outline, 0, (i, x, y) => {
        if (!within(x, y, outline)) return;
        const d = Math.min(toLine(x, y, outline) - 0.4, 6);
        if (d <= 0) return;
        const swell = 0.62 * Math.sqrt(d * (12 - d));
        height[i] = Math.max(height[i], swell + (inside[i] ? 0.85 * height[i] : 0));
        inside[i] = 1;
      });
    }
  }
  // Rounds off the ridges along the middle of each part.
  for (let pass = 0; pass < 2; pass++) {
    const next = height.slice();
    for (let i = size + 1; i < height.length - size - 1; i++) {
      if (inside[i]) next[i] = (height[i] * 2 + height[i - 1] + height[i + 1] + height[i - size] + height[i + size]) / 6;
    }
    height = next;
  }

  const inlay = new Float32Array(height.length);
  const mark = (points: THREE.Vector2[], half: number) => near(points, 1.5, (i, x, y) => {
    inlay[i] = Math.max(inlay[i], 1 - THREE.MathUtils.smoothstep(toLine(x, y, points), half, half + 0.45));
  });
  for (const { path, circle, as } of parts) {
    if (as === "line") parse(path!).forEach((p) => p.subPaths.forEach((sub) => mark(sub.getPoints(10), 0.3)));
    if (as === "mark") mark([new THREE.Vector2(circle![0], circle![1]), new THREE.Vector2(circle![0], circle![1])], circle![2] + 0.3);
  }

  const position: number[] = [];
  const color: number[] = [];
  for (let i = 0; i < height.length; i++) {
    position.push((i % size) * step, Math.floor(i / size) * step, -2 - height[i] + (inside[i] ? 0.35 * inlay[i] : 0));
    const lit = 0.35 + 0.65 * THREE.MathUtils.smoothstep(height[i], -0.4, 2);
    color.push(lit, lit, lit);
  }
  const index: number[] = [];
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const at = y * size + x;
      const [right, under, across] = [at + 1, at + size, at + size + 1];
      if (inside[at] || inside[right] || inside[under] || inside[across]) index.push(at, under, right, right, under, across);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute("inlay", new THREE.BufferAttribute(inlay, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function within(x: number, y: number, outline: THREE.Vector2[]) {
  let odd = false;
  for (let i = 1; i < outline.length; i++) {
    const [a, b] = [outline[i - 1], outline[i]];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) odd = !odd;
  }
  return odd;
}

const LEAN = 0.95;

/** Darkens the figure as it curves away from the front, like the worn edges of a carving. This also outlines it. */
function shade(g: THREE.BufferGeometry, front = true) {
  const { normal } = g.attributes;
  const colors = new Float32Array(normal.count * 3);
  for (let i = 0; i < normal.count; i++) {
    colors.fill(front ? 0.3 + 0.7 * THREE.MathUtils.smoothstep(Math.abs(normal.getZ(i)), 0.3, 0.95) : 0.36, i * 3, i * 3 + 3);
  }
  return g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

/** The 2D drawing as a carved figure, leaning back on a small foot so that it faces the player. */
export function clearGeometry(type: string) {
  const parts = ART[type].flatMap(({ path, circle, as }): THREE.BufferGeometry[] => {
    if (as) return [];
    if (circle) {
      const [x, y, radius] = circle;
      return [new THREE.SphereGeometry(radius + 0.5, 28, 20).translate(x, y, radius > 3 ? 2 : 0)];
    }
    return parse(path!)
      .flatMap((p) => SVGLoader.createShapes(p))
      .map((shape) => shade(new THREE.ExtrudeGeometry(shape, {
        depth: 3, curveSegments: 10, bevelSize: 1.5, bevelOffset: -0.6, bevelThickness: 2, bevelSegments: 5,
      })));
  });
  const figure = [...parts, relief(ART[type])].map((g) =>
    // From the drawing's grid, where y points down, to a figure 0.88 tall that stands on its base.
    g.translate(-22.5, -39.5, -2).rotateX(Math.PI).scale(0.0238, 0.0238, 0.0238).rotateX(-LEAN).translate(0, 0.1, 0.36));
  const foot = shade(turn([[0, 0], [0.24, 0], [0.25, 0.02, 0.25, 0], [0.25, 0.07], [0.22, 0.1, 0.25, 0.1], [0, 0.1]]), false);
  return join([foot.translate(0, 0, 0.12), ...figure]);
}

function join(solids: THREE.BufferGeometry[]) {
  const parts = solids.map((g) => {
    g.deleteAttribute("uv");
    if (!g.attributes.color) {
      g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    }
    if (!g.attributes.inlay) {
      g.setAttribute("inlay", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
    }
    if (!g.index) return g;
    const flat = g.toNonIndexed();
    g.dispose();
    return flat;
  });
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

const WOOD = `
  vec2 heart = vSpot.xz + vec2(0.55, 0.2) + 0.03 * sin(vSpot.y * vec2(5.0, 3.7));
  float rings = sin(length(heart) * 95.0 + 1.5 * sin(vSpot.y * 4.0 + heart.x * 9.0));
  float fine = sin(length(heart) * 310.0 + vSpot.y * 6.0);
  diffuseColor.rgb *= 1.0 - 0.3 * (0.5 + 0.35 * rings + 0.15 * fine);`;
const MARBLE = `
  vec3 bend = vSpot + 0.16 * sin(vSpot.yzx * 7.0) + 0.07 * sin(vSpot.zxy * 17.0);
  float vein = pow(1.0 - abs(sin(bend.x * 6.0 + bend.y * 4.0 + bend.z * 5.0)), 7.0);
  float faint = pow(1.0 - abs(sin(bend.x * 9.0 - bend.y * 7.0 + 1.0)), 5.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.333))) * 0.55 + 0.04, 0.75 * vein + 0.25 * faint);`;

const FINISH: Record<PieceStyle["finish"], THREE.MeshPhysicalMaterialParameters & { pattern?: string }> = {
  wood: { roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.28, pattern: WOOD },
  stone: { roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.14 },
  marble: { roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.1, pattern: MARBLE },
  metal: { roughness: 0.27, metalness: 1, envMapIntensity: 2.4 },
};

/** For the clear shapes, a soft polish. More shine would make their flat faces catch the light and turn a black piece white. */
const MATTE: THREE.MeshPhysicalMaterialParameters = { roughness: 0.48, clearcoat: 0.35, clearcoatRoughness: 0.32, specularIntensity: 0.6 };
const MATTE_METAL: THREE.MeshPhysicalMaterialParameters = { roughness: 0.6, metalness: 0.4, envMapIntensity: 0.6 };

export function pieceMaterial({ color, finish, flat }: PieceStyle, matte: boolean) {
  const { pattern, ...gloss } = FINISH[finish];
  const look = matte ? { ...gloss, ...(finish === "metal" ? MATTE_METAL : MATTE) } : gloss;
  const material = new THREE.MeshPhysicalMaterial({ color, vertexColors: true, side: THREE.DoubleSide, ...look });
  const line = new THREE.Color(flat[2]); // the inner lines have the same colour as on the 2D pieces
  material.onBeforeCompile = (shader) => {
    shader.uniforms.inlayColor = { value: line };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float inlay;\nvarying float vInlay;\nvarying vec3 vSpot;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position;\nvInlay = inlay;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 inlayColor;\nvarying float vInlay;\nvarying vec3 vSpot;")
      .replace("#include <color_fragment>", `#include <color_fragment>${pattern ?? ""}
  diffuseColor.rgb = mix(diffuseColor.rgb, inlayColor, 0.85 * vInlay);`);
  };
  // Otherwise three.js would take the patterns for the same shader and share one between them.
  material.customProgramCacheKey = () => finish;
  return material;
}
