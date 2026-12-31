import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { PieceShape } from "@/lib/client";
import { STRIKE, travelTime } from "@/lib/motion";
import { PIECE_STYLES, type PieceStyle } from "@/lib/pieces";
import type { Color } from "@/lib/types";
import { classicGeometry, clearGeometry, PIECE_TYPES, pieceMaterial } from "./piece-geometry";

export interface PlacedPiece {
  square: string;
  type: string;
  color: Color;
}

export interface Marks {
  selected: string | null;
  targets: Set<string>;
  /** What the opponent could do about each target, and the piece that would win something by it. */
  hints: Map<string, { risky: boolean }>;
  threat: string | null;
  last: string[];
  check: string | null;
}

export interface SceneHandlers {
  /** A square was pressed. Return true to let the piece on it be dragged. */
  press: (square: string) => boolean;
  /** The pointer, or a dragged piece, is over another square. */
  hover: (square: string | null) => void;
  /** A dragged piece was released. Square is null when it is off the board. */
  drop: (from: string, square: string | null, wasSelected: boolean) => void;
}

interface Actor extends PlacedPiece {
  mesh: THREE.Mesh;
}

interface Tween {
  start: number;
  duration: number;
  update: (k: number) => void;
  done?: () => void;
  owner?: Actor;
}

const FILES = "abcdefgh";
const SQUARES = [...FILES].flatMap((f) => [..."12345678"].map((r) => f + r));
const LIFT = 0.16;

const place = (square: string) =>
  new THREE.Vector3(FILES.indexOf(square[0]) - 3.5, 0, 4.5 - Number(square[1]));
const isDark = (square: string) => (FILES.indexOf(square[0]) + Number(square[1])) % 2 === 1;
const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);

function labelTexture(text: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "600 44px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f0dcc3";
  ctx.fillText(text, 32, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The warning sign on a risky square. */
function alertTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fillStyle = "#ffb000";
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#2a1a00";
  ctx.stroke();
  ctx.font = "800 88px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#2a1a00";
  ctx.fillText("!", 64, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Draws the board with three.js. Knows where pieces are, not the rules. */
export class BoardScene {
  handlers: SceneHandlers = { press: () => false, hover: () => {}, drop: () => {} };
  /** The player turned the board, or it went back to the normal view. */
  onTurned: (turned: boolean) => void = () => {};

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(29.5, 1, 0.1, 60);
  private controls: OrbitControls;
  private environment: THREE.WebGLRenderTarget;
  private resizer: ResizeObserver;

  private geometry: Record<string, THREE.BufferGeometry> = {};
  private styles: Record<Color, PieceStyle> = { w: PIECE_STYLES.w[0], b: PIECE_STYLES.b[0] };
  private material: Record<Color, THREE.MeshPhysicalMaterial>;
  private tiles = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>();
  private dots = new Map<string, THREE.Mesh>();
  private rings = new Map<string, THREE.Mesh>();
  private alerts = new Map<string, THREE.Sprite>();
  private glow: Record<"move" | "take" | "risk", THREE.MeshBasicMaterial>;
  private labels: { mesh: THREE.Mesh; side: number }[] = [];

  private shape: PieceShape = "clear";
  private actors = new Map<string, Actor>();
  private tweens: Tween[] = [];
  private marks: Marks = { selected: null, targets: new Set(), hints: new Map(), threat: null, last: [], check: null };
  private side: Color = "w";
  private hover: string | null = null;
  private drag: { actor: Actor; wasSelected: boolean } | null = null;
  private pressed: { x: number; y: number; id: number } | null = null;
  private frame = 0;
  private placed = false;
  private turned = false; // by the player, who then keeps that view
  private onLost: () => void;
  private still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(private host: HTMLElement, onLost: () => void) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); // throws without WebGL
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const canvas = this.renderer.domElement;
    host.append(canvas);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomScene = new RoomEnvironment();
    this.environment = pmrem.fromScene(roomScene, 0.04);
    roomScene.dispose();
    pmrem.dispose();
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.45;

    const sun = new THREE.DirectionalLight("#fff3df", 2.6);
    sun.position.set(-5, 9, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 4;
    sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, far: 24 });
    this.scene.add(sun);
    // From behind and to the side, so that the dark pieces have a bright edge.
    const rim = new THREE.DirectionalLight("#cfe4ff", 1.5);
    rim.position.set(7, 5, -6);
    this.scene.add(rim);

    this.material = { w: this.paint("w"), b: this.paint("b") };
    this.glow = {
      move: new THREE.MeshBasicMaterial({ color: "#35e08a", transparent: true, depthWrite: false, toneMapped: false }),
      take: new THREE.MeshBasicMaterial({ color: "#ff4b38", transparent: true, depthWrite: false, toneMapped: false }),
      risk: new THREE.MeshBasicMaterial({ color: "#ffb000", transparent: true, depthWrite: false, toneMapped: false }),
    };
    this.carve();
    this.buildBoard();

    // Registered before OrbitControls so that pressing a piece can hold the camera still.
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onCancel);
    canvas.addEventListener("pointerleave", this.onLeave);
    canvas.addEventListener("webglcontextlost", onLost);
    this.onLost = onLost;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableZoom = false;
    this.controls.enablePan = false;
    this.controls.minPolarAngle = 0.05;
    this.controls.maxPolarAngle = 1.1;
    this.controls.addEventListener("start", () => {
      this.turned = true;
      this.onTurned(true);
    });
    this.controls.addEventListener("change", () => {
      this.fit();
      this.actors.forEach(this.face);
      this.invalidate();
    });
    this.resetView();

    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(host);
    this.resize();
  }

  /* ---------- Called by React ---------- */

  setSide(side: Color) {
    this.side = side;
    this.resetView();
  }

  setShape(shape: PieceShape) {
    if (this.shape === shape) return;
    this.shape = shape;
    const old = { ...this.geometry };
    this.carve();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const type = PIECE_TYPES.find((t) => old[t] === o.geometry);
      if (type) o.geometry = this.geometry[type];
    });
    Object.values(old).forEach((g) => g.dispose());
    this.actors.forEach(this.face);
    this.repaint("w");
    this.repaint("b");
  }

  setStyle(color: Color, style: PieceStyle) {
    if (this.styles[color] === style) return;
    this.styles[color] = style;
    this.repaint(color);
  }

  private paint = (color: Color) => pieceMaterial(this.styles[color], this.shape === "clear");

  private repaint(color: Color) {
    const old = this.material[color];
    const next = (this.material[color] = this.paint(color));
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === old) o.material = next;
    });
    old.dispose();
    this.invalidate();
  }

  resetView() {
    const back = this.side === "w" ? 1 : -1;
    this.controls.target.set(0, 0, 0.4 * back);
    this.turned = false;
    this.onTurned(false);
    // High enough that no row hides the one behind it. A tall screen has the room to go higher.
    const tall = this.host.clientHeight > this.host.clientWidth * 1.1;
    this.camera.position.set(0, tall ? 15.8 : 14.6, (tall ? 6.6 : 9) * back);
    this.controls.update();
    for (const { mesh, side } of this.labels) {
      mesh.visible = side === back;
    }
    this.invalidate();
  }

  setMarks(marks: Marks) {
    const before = this.marks.selected;
    this.marks = marks;
    if (before && before !== marks.selected && !this.drag) this.settle(before);
    const last = new THREE.Color("#e8b93c");
    for (const square of SQUARES) {
      const base = new THREE.Color(isDark(square) ? "#4a6d88" : "#b9c9d4");
      const tile = this.tiles.get(square)!;
      tile.material.color.copy(marks.last.includes(square) || marks.selected === square ? base.lerp(last, 0.6) : base);
      const target = marks.targets.has(square);
      const risky = !!marks.hints.get(square)?.risky;
      const taking = this.actors.has(square);
      const dot = this.dots.get(square)!;
      const ring = this.rings.get(square)!;
      const alert = this.alerts.get(square)!;
      dot.visible = target && !taking;
      ring.visible = target && taking;
      dot.material = risky ? this.glow.risk : this.glow.move;
      ring.material = risky ? this.glow.risk : this.glow.take;
      alert.visible = risky; // on a square to go to, or on a piece already in danger
      alert.center.set(taking ? -0.15 : 0.5, taking ? 1.15 : 0.5); // beside a piece, so it stays visible
    }
    this.invalidate();
  }

  setPieces(next: PlacedPiece[]) {
    const wanted = new Map(next.map((p) => [p.square, p]));
    const same = (a?: PlacedPiece, b?: PlacedPiece) => a?.type === b?.type && a?.color === b?.color;
    const gone = [...this.actors.values()].filter((a) => !same(a, wanted.get(a.square)));
    const fresh = next.filter((p) => !same(p, this.actors.get(p.square)));
    gone.forEach((a) => this.actors.delete(a.square));

    const moves: { actor: Actor; from: string; to: PlacedPiece }[] = [];
    // Pair what vanished with what appeared: first the same piece, then a pawn that promoted.
    for (const fits of [
      (a: Actor, p: PlacedPiece) => same(a, p),
      (a: Actor, p: PlacedPiece) => a.color === p.color && (a.type === "p" || p.type === "p"),
    ]) {
      for (const p of [...fresh]) {
        const actor = gone.find((a) => fits(a, p));
        if (!actor) continue;
        gone.splice(gone.indexOf(actor), 1);
        fresh.splice(fresh.indexOf(p), 1);
        moves.push({ actor, from: actor.square, to: p });
      }
    }

    const animate = this.placed && !this.still;
    for (const p of fresh) {
      const actor = this.spawn(p);
      if (animate) this.tween(260, (k) => actor.mesh.scale.setScalar(Math.max(0.001, ease(k))), undefined, actor);
    }
    for (const { actor, from, to } of moves) {
      actor.square = to.square;
      this.actors.set(to.square, actor);
      const victim = gone.find((g) => g.color !== actor.color);
      const land = () => {
        if (actor.type === to.type) return;
        actor.type = to.type;
        actor.mesh.geometry = this.geometry[to.type];
        if (animate) this.burst(place(to.square), "#ffd76a", 22);
      };
      if (!animate) {
        actor.mesh.position.copy(place(to.square));
        land();
        continue;
      }
      if (victim) {
        gone.splice(gone.indexOf(victim), 1);
        this.travel(actor, from, victim, land);
      } else this.travel(actor, from, null, land);
    }
    // Pieces with no visible attacker, such as when stepping back through the moves.
    gone.forEach((a) => this.remove(a));
    this.placed = true;
    this.invalidate();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.resizer.disconnect();
    this.controls.dispose();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("webglcontextlost", this.onLost);
    const materials = new Set<THREE.Material>();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      materials.add(o.material);
    });
    materials.forEach((m) => {
      if (m instanceof THREE.MeshBasicMaterial) m.map?.dispose();
      m.dispose();
    });
    Object.values(this.geometry).forEach((g) => g.dispose());
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
  }

  /* ---------- Building ---------- */

  private buildBoard() {
    const tile = new THREE.BoxGeometry(0.985, 0.16, 0.985);
    const dot = new THREE.CylinderGeometry(0.17, 0.17, 0.02, 32);
    const ring = new THREE.TorusGeometry(0.43, 0.035, 12, 48).rotateX(Math.PI / 2);
    const alert = new THREE.SpriteMaterial({ map: alertTexture(), depthTest: false, toneMapped: false });
    for (const square of SQUARES) {
      const at = place(square);
      const mesh = new THREE.Mesh(tile, new THREE.MeshStandardMaterial({ roughness: 0.42, emissive: "#ff2a12", emissiveIntensity: 0 }));
      mesh.position.set(at.x, -0.08, at.z);
      mesh.receiveShadow = true;
      this.tiles.set(square, mesh);
      const d = new THREE.Mesh(dot, this.glow.move);
      d.position.set(at.x, 0.015, at.z);
      this.dots.set(square, d);
      const r = new THREE.Mesh(ring, this.glow.take);
      r.position.set(at.x, 0.04, at.z);
      this.rings.set(square, r);
      const a = new THREE.Sprite(alert);
      a.position.set(at.x, 0.05, at.z);
      a.scale.setScalar(0.46);
      a.renderOrder = 5;
      a.visible = false;
      this.alerts.set(square, a);
      this.scene.add(mesh, d, r, a);
    }

    const wood = new THREE.MeshPhysicalMaterial({ color: "#5a3a26", roughness: 0.45, clearcoat: 0.5 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(9.1, 0.4, 9.1), wood);
    base.position.y = -0.33;
    base.receiveShadow = true;
    this.scene.add(base);
    for (const [w, d, x, z] of [[9.1, 0.53, 0, 4.285], [9.1, 0.53, 0, -4.285], [0.53, 8.04, 4.285, 0], [0.53, 8.04, -4.285, 0]]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), wood);
      rail.position.set(x, -0.06, z);
      rail.castShadow = rail.receiveShadow = true;
      this.scene.add(rail);
    }

    const plane = new THREE.PlaneGeometry(0.4, 0.4).rotateX(-Math.PI / 2);
    const label = (text: string, x: number, z: number, side: number) => {
      const mesh = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: labelTexture(text), transparent: true, depthWrite: false }));
      mesh.position.set(x, 0.045, z);
      if (side < 0) mesh.rotation.y = Math.PI;
      this.labels.push({ mesh, side });
      this.scene.add(mesh);
    };
    for (const side of [1, -1]) {
      for (let i = 0; i < 8; i++) {
        label(FILES[i], i - 3.5, 4.285 * side, side);
        label(String(i + 1), -4.285 * side, 3.5 - i, side);
      }
    }
  }

  private spawn(p: PlacedPiece) {
    const mesh = new THREE.Mesh(this.geometry[p.type], this.material[p.color]);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.copy(place(p.square));
    const actor: Actor = { ...p, mesh };
    this.face(actor);
    this.actors.set(p.square, actor);
    this.scene.add(mesh);
    return actor;
  }

  private carve() {
    for (const type of PIECE_TYPES) this.geometry[type] = (this.shape === "clear" ? clearGeometry : classicGeometry)(type);
  }

  /** Clear pieces always face the player. Classic ones face the enemy, knights half turned to show the horse. */
  private face = ({ mesh, type, color }: Actor) => {
    mesh.rotation.y = this.shape === "clear"
      ? this.controls.getAzimuthalAngle()
      : (color === "b" ? Math.PI : 0) + (type === "n" ? 0.7 : 0);
  };

  /* ---------- Motion ---------- */

  private tween(duration: number, update: Tween["update"], done?: () => void, owner?: Actor) {
    if (owner) {
      // Only one motion per piece. Finish the old one so nothing is left half done.
      const old = this.tweens.filter((t) => t.owner === owner);
      this.tweens = this.tweens.filter((t) => t.owner !== owner);
      old.forEach((t) => t.done?.());
    }
    if (this.still) {
      update(1);
      done?.();
    } else this.tweens.push({ start: performance.now(), duration, update, done, owner });
    this.invalidate();
  }

  private travel(actor: Actor, from: string, victim: Actor | null, land: () => void) {
    const { mesh } = actor;
    const start = mesh.position.clone();
    const end = place(actor.square);
    const distance = start.distanceTo(end);
    const hop = actor.type === "n" || from === "e1" || from === "e8" ? 1.1 : victim ? 0.75 : 0.35;
    let struck = false;
    const strike = () => {
      if (struck || !victim) return;
      struck = true;
      this.knockOff(victim, end.clone().sub(start));
    };
    this.tween(
      travelTime(distance),
      (k) => {
        const e = ease(k);
        mesh.scale.setScalar(1);
        mesh.position.lerpVectors(start, end, e);
        mesh.position.y = THREE.MathUtils.lerp(start.y, 0, e) + Math.sin(Math.PI * e) * hop * Math.min(1, distance);
        if (k > STRIKE) strike();
      },
      () => {
        strike();
        mesh.position.copy(end);
        land();
      },
      actor,
    );
  }

  /** The captured piece is sent tumbling, with chips flying off it. */
  private knockOff(victim: Actor, push: THREE.Vector3) {
    const { mesh } = victim;
    const start = mesh.position.clone();
    push.setY(0).normalize();
    const axis = new THREE.Vector3(push.z, 0, -push.x);
    const turn = mesh.quaternion.clone();
    const spin = new THREE.Quaternion();
    this.burst(start, this.styles[victim.color].color, 26);
    this.shockwave(start);
    this.tween(620, (k) => {
      mesh.position.copy(start).addScaledVector(push, k * 2.1);
      mesh.position.y = Math.max(0, 5.2 * k * (1 - k) * 1.15);
      mesh.quaternion.copy(spin.setFromAxisAngle(axis, k * 5)).multiply(turn);
      mesh.scale.setScalar(Math.max(0.001, 1 - k ** 3));
    }, () => this.scene.remove(mesh), victim);
  }

  private remove(actor: Actor) {
    this.tween(200, (k) => actor.mesh.scale.setScalar(Math.max(0.001, 1 - k)), () => this.scene.remove(actor.mesh), actor);
  }

  private burst(at: THREE.Vector3, color: string, count: number) {
    const geometry = new THREE.TetrahedronGeometry(0.075);
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.25 });
    const chips = Array.from({ length: count }, () => {
      const mesh = new THREE.Mesh(geometry, material);
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.8 + Math.random() * 2;
      this.scene.add(mesh);
      return { mesh, x: Math.cos(angle) * speed, y: 2 + Math.random() * 3, z: Math.sin(angle) * speed, size: 0.5 + Math.random() };
    });
    this.tween(750, (k) => {
      const t = k * 0.75;
      for (const c of chips) {
        c.mesh.position.set(at.x + c.x * t, Math.max(0.04, 0.35 + c.y * t - 6.5 * t * t), at.z + c.z * t);
        c.mesh.rotation.set(t * c.y * 5, t * c.x * 9, 0);
        c.mesh.scale.setScalar(c.size * (1 - k * k));
      }
    }, () => {
      chips.forEach((c) => this.scene.remove(c.mesh));
      geometry.dispose();
      material.dispose();
    });
  }

  private shockwave(at: THREE.Vector3) {
    const material = new THREE.MeshBasicMaterial({ color: "#ffb35c", transparent: true, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 48).rotateX(-Math.PI / 2), material);
    mesh.position.set(at.x, 0.05, at.z);
    this.scene.add(mesh);
    this.tween(450, (k) => {
      mesh.scale.setScalar(0.5 + k * 2);
      material.opacity = 0.9 * (1 - k);
    }, () => {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      material.dispose();
    });
  }

  /** Eases a lifted or dropped piece back onto its own square. */
  private settle(square: string) {
    const actor = this.actors.get(square);
    if (!actor || this.tweens.some((t) => t.owner === actor)) return;
    const start = actor.mesh.position.clone();
    const end = place(square);
    this.tween(180, (k) => actor.mesh.position.lerpVectors(start, end, ease(k)), undefined, actor);
  }

  /* ---------- Drawing ---------- */

  private invalidate = () => {
    if (!this.frame) this.frame = requestAnimationFrame(this.render);
  };

  private render = () => {
    this.frame = 0;
    const now = performance.now();
    const due = this.tweens;
    this.tweens = [];
    const keep: Tween[] = [];
    for (const t of due) {
      const k = Math.min(1, Math.max(0, (now - t.start) / t.duration));
      t.update(k);
      if (k < 1) keep.push(t);
      else t.done?.();
    }
    this.tweens = [...keep, ...this.tweens];

    const { selected, check, targets, hints, threat } = this.marks;
    const wave = this.still ? 0.5 : (Math.sin(now / 260) + 1) / 2;
    this.glow.move.opacity = 0.6 + wave * 0.35;
    this.glow.take.opacity = 0.65 + wave * 0.35;
    this.glow.risk.opacity = 0.65 + wave * 0.35;
    for (const [square, tile] of this.tiles) {
      const hot = square === this.hover && targets.has(square);
      const alarm = square === check || square === threat;
      tile.material.emissive.set(alarm ? "#ff2a12" : hints.get(square)?.risky ? "#ff9a00" : "#2fd07f");
      tile.material.emissiveIntensity = alarm ? 0.4 + wave * 0.5 : hot ? 0.55 : 0;
    }
    const lifted = selected && this.actors.get(selected);
    if (lifted && lifted !== this.drag?.actor && !this.tweens.some((t) => t.owner === lifted)) {
      const y = LIFT + wave * 0.05;
      lifted.mesh.position.y += (y - lifted.mesh.position.y) * 0.3;
    }

    this.renderer.render(this.scene, this.camera);
    if (this.tweens.length || (!this.still && (selected || check))) this.invalidate();
  };

  /** Zooms and shifts so that the whole board just fills the space, from any angle. */
  private fit() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.camera.zoom = 1;
    this.camera.clearViewOffset(); // also updates the projection
    this.camera.updateMatrixWorld();
    let wide = 0;
    let low = Infinity;
    let high = -Infinity;
    // The frame's bottom and top edges, then the tops of pieces on the corner squares.
    for (const [reach, y] of [[4.55, -0.53], [4.55, 0.04], [3.75, 1.2]]) {
      for (const [x, z] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const p = new THREE.Vector3(x * reach, y, z * reach).project(this.camera);
        wide = Math.max(wide, Math.abs(p.x));
        low = Math.min(low, p.y);
        high = Math.max(high, p.y);
      }
    }
    this.camera.zoom = 0.98 / Math.max(wide, (high - low) / 2);
    this.camera.setViewOffset(w, h, 0, (-(high + low) / 2) * this.camera.zoom * (h / 2), w, h);
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    if (!this.turned) this.resetView(); // the best angle depends on the shape of the space
    this.fit();
    this.renderer.setSize(w, h);
    this.renderer.render(this.scene, this.camera);
  }

  /* ---------- Pointer ---------- */

  private aim(e: PointerEvent) {
    const box = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2),
      this.camera,
    );
    return ray;
  }

  private floor(ray: THREE.Raycaster, height = 0) {
    const point = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), new THREE.Vector3());
    return { point, square: point && this.under(point) };
  }

  /** The square meant by a click. Tall pieces overlap the squares behind them. */
  private squareAt(e: PointerEvent) {
    const ray = this.aim(e);
    const actors = [...this.actors.values()];
    const hit = ray.intersectObjects(actors.map((a) => a.mesh), false)[0];
    return actors.find((a) => a.mesh === hit?.object)?.square ?? this.floor(ray).square;
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary) return;
    this.controls.enabled = true;
    this.pressed = { x: e.clientX, y: e.clientY, id: e.pointerId };
    const square = this.squareAt(e);
    const actor = square ? this.actors.get(square) : undefined;
    // Only a press on a piece acts at once; elsewhere it may be the start of turning the board.
    if (!square || !actor) return;
    const wasSelected = this.marks.selected === square;
    if (this.handlers.press(square)) {
      this.controls.enabled = false;
      this.drag = { actor, wasSelected };
      this.renderer.domElement.setPointerCapture(e.pointerId);
    }
    this.pressed = this.drag ? this.pressed : null;
  };

  private moved(e: PointerEvent) {
    return !!this.pressed && Math.hypot(e.clientX - this.pressed.x, e.clientY - this.pressed.y) > 6;
  }

  private onMove = (e: PointerEvent) => {
    if (this.drag) {
      if (this.moved(e)) this.pressed = null; // past the threshold: it is a drag, not a click
      if (this.pressed) return;
      const ray = this.aim(e);
      const { point } = this.floor(ray, 0.45);
      if (point) {
        this.tweens = this.tweens.filter((t) => t.owner !== this.drag!.actor);
        this.drag.actor.mesh.position.set(
          THREE.MathUtils.clamp(point.x, -5, 5), 0.45, THREE.MathUtils.clamp(point.z, -5, 5));
        this.point(this.under(this.drag.actor.mesh.position));
      }
      this.invalidate();
      return;
    }
    if (e.pointerType !== "mouse" || e.buttons) return;
    const square = this.squareAt(e);
    const actor = square && this.actors.get(square);
    this.renderer.domElement.style.cursor =
      square && this.marks.targets.has(square) ? "pointer" : actor ? "grab" : "default";
    this.point(square);
  };

  private point(square: string | null) {
    if (square === this.hover) return;
    this.hover = square;
    this.handlers.hover(square);
    this.invalidate();
  }

  /** The square beneath a point, or null when it is off the board. */
  private under({ x, z }: THREE.Vector3) {
    const file = Math.floor(x + 4);
    const rank = Math.floor(4 - z);
    return file >= 0 && file < 8 && rank >= 0 && rank < 8 ? FILES[file] + (rank + 1) : null;
  }

  private onUp = (e: PointerEvent) => {
    if (this.drag) {
      const { actor, wasSelected } = this.drag;
      const square = this.pressed ? actor.square : this.under(actor.mesh.position);
      this.release();
      this.handlers.drop(actor.square, square, wasSelected);
    } else if (this.pressed && !this.moved(e)) {
      const square = this.squareAt(e);
      if (square) this.handlers.press(square);
    }
    this.pressed = null;
  };

  private onCancel = () => {
    this.pressed = null;
    this.release();
  };

  private release() {
    const actor = this.drag?.actor;
    this.drag = null;
    this.point(null);
    // If the move is played, setPieces takes over from wherever the piece is now.
    if (actor && this.actors.get(actor.square) === actor && !this.pressed) this.settle(actor.square);
  }

  private onLeave = () => {
    this.point(null);
    this.invalidate();
  };
}
