import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  BAR_AXIS,
  BAR_HALF_LENGTH_KLY,
  DEG,
  GALAXY_DISPLAY_RADIUS_KLY,
  GALAXY_FEATURES,
  SPIRAL_ARMS,
  SUN_POSITION,
  armTheta,
  type ArmSpec,
  type GalaxyFeatureId,
} from "./data";

/* ------------------------------------------------------------------ */
/*  Constants, helpers, shaders                                        */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2;
const FOV_DEG = 38;
const MAX_DISTANCE = 720;
const MIN_DISTANCE = 0.6;
const SUN_FOCUS_DISTANCE = 16;
/** Zoom in this close to a focused Sun and the descent begins automatically. */
const SUN_DESCEND_RADIUS = 3.6;
const DESCENT_SECONDS = 1.05;

const ORIGIN = new THREE.Vector3(0, 0, 0);
const SUN_WORLD = new THREE.Vector3(SUN_POSITION[0], SUN_POSITION[1], SUN_POSITION[2]);
const OVERVIEW_DIR = new THREE.Vector3(0.16, 0.87, 0.47).normalize();
const PORTRAIT_OVERVIEW_DIR = new THREE.Vector3(0.08, 0.95, 0.3).normalize();

type RGB = [number, number, number];

const _v1 = new THREE.Vector3();
const _labelV = new THREE.Vector3();

const clamp = (value: number, min: number, max: number) =>
  value < min ? min : value > max ? max : value;

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Box–Muller normal deviates, with a cached spare so pairs stay correlated. */
function makeGauss(rng: () => number): () => number {
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const value = spare;
      spare = null;
      return value;
    }
    let u = 0;
    let v = 0;
    let s = 0;
    do {
      u = rng() * 2 - 1;
      v = rng() * 2 - 1;
      s = u * u + v * v;
    } while (s === 0 || s >= 1);
    const m = Math.sqrt((-2 * Math.log(s)) / s);
    spare = v * m;
    return u * m;
  };
}

/** Minimal high-resolution frame timer (seconds between frames). */
class FrameTimer {
  private previous = performance.now();

  getDelta(): number {
    const now = performance.now();
    const delta = (now - this.previous) / 1000;
    this.previous = now;
    return delta;
  }

  reset(): void {
    this.previous = performance.now();
  }
}

const POINT_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aPhase;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSizeScale;
  uniform float uMinSize;
  uniform float uMaxSize;
  uniform float uTwinkle;
  varying vec4 vColor;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float twinkle = 1.0 - uTwinkle * (0.12 + 0.12 * sin(uTime * (0.35 + aPhase * 0.85) + aPhase * 37.0));
    float size = clamp(aSize * uSizeScale / max(-mv.z, 0.05), uMinSize, uMaxSize);
    gl_PointSize = size * uPixelRatio;
    vColor = vec4(aColor, clamp(aAlpha * twinkle, 0.0, 1.0));
  }
`;

const GLOW_FRAGMENT = /* glsl */ `
  varying vec4 vColor;

  void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    float d = length(p);
    if (d > 0.5) discard;
    float falloff = smoothstep(0.5, 0.02, d);
    float a = vColor.a * falloff;
    // Linear values are written straight to an sRGB-target canvas, so a gain
    // is applied here to match the brightness of a photographic galaxy.
    gl_FragColor = vec4(vColor.rgb * a * 1.5, 1.0);
  }
`;

const DUST_FRAGMENT = /* glsl */ `
  varying vec4 vColor;

  void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    float d = length(p);
    if (d > 0.5) discard;
    float falloff = smoothstep(0.5, 0.05, d);
    gl_FragColor = vec4(vColor.rgb, vColor.a * falloff);
  }
`;

/** Growable vertex buffer for point-sprite populations. */
class CloudBuilder {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly sizes: number[] = [];
  private readonly alphas: number[] = [];
  private readonly phases: number[] = [];

  add(
    x: number,
    y: number,
    z: number,
    color: RGB,
    size: number,
    alpha: number,
    phase: number,
  ): void {
    this.positions.push(x, y, z);
    this.colors.push(color[0], color[1], color[2]);
    this.sizes.push(size);
    this.alphas.push(alpha);
    this.phases.push(phase);
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("aColor", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute("aSize", new THREE.Float32BufferAttribute(this.sizes, 1));
    geometry.setAttribute("aAlpha", new THREE.Float32BufferAttribute(this.alphas, 1));
    geometry.setAttribute("aPhase", new THREE.Float32BufferAttribute(this.phases, 1));
    return geometry;
  }
}

/* ------------------------------------------------------------------ */
/*  Public types                                                       */
/* ------------------------------------------------------------------ */

export interface GalaxyCallbacks {
  onDescend: () => void;
  onPickSun: () => void;
}

export interface GalaxySceneOptions {
  container: HTMLElement;
  labelRoot: HTMLElement;
  callbacks: GalaxyCallbacks;
}

interface LabelEntry {
  id: GalaxyFeatureId;
  el: HTMLElement;
  button: HTMLElement;
  anchor: THREE.Vector3;
  width: number;
  height: number;
  priority: number;
  visible: boolean;
}

interface UniformRefs {
  time: { value: number };
  pixelRatio: { value: number };
  sizeScale: { value: number };
}

interface GlowSprite {
  sprite: THREE.Sprite;
  baseOpacity: number;
  pulse: number;
}

/* ------------------------------------------------------------------ */
/*  The Milky Way at galaxy scale                                      */
/* ------------------------------------------------------------------ */

export class GalaxyScene {
  private readonly container: HTMLElement;
  private readonly labelRoot: HTMLElement;
  private readonly callbacks: GalaxyCallbacks;

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly clock = new FrameTimer();

  private readonly abort = new AbortController();
  private readonly uniformRefs: UniformRefs[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly labelOrder: LabelEntry[] = [];
  private labelsMeasured = false;
  private readonly activePointers = new Set<number>();
  private glowSprites: GlowSprite[] = [];

  private width = 1;
  private height = 1;
  private dpr = 1;
  private compact = false;
  private reducedMotion = false;
  private active = false;
  private tornDown = false;
  private time = 0;
  private frame = 0;

  private readonly insetTarget = new THREE.Vector2();
  private readonly inset = new THREE.Vector2();
  private readonly freeExtent = new THREE.Vector2();
  private viewOffsetApplied = false;

  private targetKind: "overview" | "sun" = "overview";
  private readonly approach = { active: false, endAt: 0 };
  private lastOverviewFit = -1;

  private descending = false;
  private descentElapsed = 0;
  private readonly descentFromPos = new THREE.Vector3();
  private readonly descentToPos = new THREE.Vector3();
  private readonly descentFromTarget = new THREE.Vector3();
  private descentFromFov = FOV_DEG;

  private pointerDown:
    | { id: number; x: number; y: number; time: number; moved: boolean }
    | null = null;

  private perfAccum = 0;
  private perfFrames = 0;
  private perfReductions = 0;

  private resizeObserver?: ResizeObserver;

  constructor(options: GalaxySceneOptions) {
    this.container = options.container;
    this.labelRoot = options.labelRoot;
    this.callbacks = options.callbacks;

    const coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 760;
    const cores = navigator.hardwareConcurrency ?? 8;
    this.compact = coarse || cores <= 4;
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    this.canvas = document.createElement("canvas");
    this.canvas.className = "galaxy-canvas";
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute(
      "aria-label",
      "Interactive 3D reconstruction of the Milky Way, seen from outside. The Sun is marked in the Local Arm, about 26,000 light-years from the centre.",
    );
    this.canvas.style.cursor = "grab";
    this.container.appendChild(this.canvas);

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: false,
        alpha: false,
        powerPreference: "high-performance",
        stencil: false,
      });
    } catch (error) {
      this.canvas.remove();
      throw error;
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x02030a, 1);

    this.camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 0.08, 5000);
    this.camera.position.copy(OVERVIEW_DIR).multiplyScalar(160);
    this.camera.lookAt(0, 0, 0);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = true;
    this.controls.rotateSpeed = 0.52;
    this.controls.zoomSpeed = 0.85;
    this.controls.panSpeed = 0.75;
    this.controls.minDistance = MIN_DISTANCE;
    this.controls.maxDistance = MAX_DISTANCE;
    this.controls.minPolarAngle = 0.06;
    this.controls.maxPolarAngle = Math.PI - 0.06;
    this.controls.target.set(0, 0, 0);

    this.buildGalaxy();
    this.collectLabels();

    this.canvas.addEventListener("pointerdown", this.onPointerDown, { signal: this.abort.signal });
    this.canvas.addEventListener("pointermove", this.onPointerMove, { signal: this.abort.signal });
    this.canvas.addEventListener("pointerup", this.onPointerUp, { signal: this.abort.signal });
    this.canvas.addEventListener("pointercancel", this.onPointerCancel, { signal: this.abort.signal });

    window.addEventListener("resize", this.onWindowResize, { signal: this.abort.signal });
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }

    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => this.measureLabels()).catch(() => undefined);
    }

    this.resize();
  }

  /* ---------------------------- public API --------------------------- */

  setActive(active: boolean): void {
    if (this.tornDown || this.active === active) return;
    this.active = active;
    if (active) {
      this.clock.reset();
      this.renderer.setAnimationLoop(this.tick);
    } else {
      this.renderer.setAnimationLoop(null);
    }
  }

  /**
   * Shifts the rendered optical centre (CSS pixels) so the galaxy and the Sun
   * sit in the area not covered by the atlas panel, and reports the free
   * half-extents the overview can use when fitting the whole galaxy.
   */
  setViewInset(x: number, y: number, freeW = 0, freeH = 0): void {
    const nx = Math.max(0, x);
    const ny = Math.max(0, y);
    const fw = Math.max(0, freeW);
    const fh = Math.max(0, freeH);
    const fitChanged =
      Math.abs(fw - this.freeExtent.x) > 0.5 || Math.abs(fh - this.freeExtent.y) > 0.5;
    this.insetTarget.set(nx, ny);
    this.freeExtent.set(fw, fh);
    if (fitChanged) this.syncOverview();
  }

  /**
   * Entering the galaxy: begin just above the Sun's neighbourhood and pull
   * back to the full face-on view, like zooming out of a map in one motion.
   */
  beginEntry(): void {
    if (this.tornDown) return;
    this.descending = false;
    if (this.reducedMotion) {
      this.snapOverview();
      return;
    }
    this.targetKind = "overview";
    this.controls.target.copy(SUN_WORLD);
    this.controls.enabled = false;
    this.camera.fov = FOV_DEG;
    this.camera.updateProjectionMatrix();
    this.camera.position
      .copy(SUN_WORLD)
      .addScaledVector(this.overviewDirection(), SUN_FOCUS_DISTANCE);
    this.camera.lookAt(this.controls.target);
    this.approach.active = true;
    this.approach.endAt = this.time + (this.reducedMotion ? 0.5 : 3.4);
  }

  /** Fly back out to a clean, fitted view of the whole galaxy. */
  resetOverview(): void {
    if (this.tornDown) return;
    this.descending = false;
    if (this.reducedMotion) {
      this.snapOverview();
      return;
    }
    this.targetKind = "overview";
    this.controls.enabled = false;
    // The dive narrows the lens; reset it in case the user pulls back mid-dive.
    this.camera.fov = FOV_DEG;
    this.camera.updateProjectionMatrix();
    this.approach.active = true;
    this.approach.endAt = this.time + (this.reducedMotion ? 0.4 : 2.0);
  }

  /** Glide the orbit target to the Sun's marker so it can be zoomed into. */
  focusSun(): void {
    if (this.tornDown || this.descending) return;
    this.targetKind = "sun";
    this.controls.enabled = false;
    this.camera.fov = FOV_DEG;
    this.camera.updateProjectionMatrix();
    if (this.reducedMotion) {
      // Keep the current viewing direction but place the orbit target on the
      // Sun at a comfortable "neighbourhood" distance.
      _v1.copy(this.camera.position).sub(this.controls.target);
      if (_v1.lengthSq() < 1e-8) _v1.copy(this.overviewDirection());
      _v1.normalize();
      this.controls.target.copy(SUN_WORLD);
      this.camera.position
        .copy(SUN_WORLD)
        .addScaledVector(_v1, SUN_FOCUS_DISTANCE);
      this.camera.lookAt(SUN_WORLD);
      this.approach.active = false;
      this.controls.enabled = true;
      this.controls.update();
      return;
    }
    this.approach.active = true;
    this.approach.endAt = this.time + 1.7;
  }

  /**
   * A short, eased dive toward the Sun's marker with a narrowing field of
   * view. The interface fades the galaxy out and hands over to the orrery when
   * the callback fires.
   */
  beginDescent(): void {
    if (this.tornDown || this.descending) return;
    this.descending = true;
    this.approach.active = false;
    this.descentElapsed = 0;
    this.controls.enabled = false;
    this.descentFromPos.copy(this.camera.position);
    this.descentFromTarget.copy(this.controls.target);
    this.descentFromFov = this.camera.fov;
    this.descentToPos.copy(SUN_WORLD).addScaledVector(this.overviewDirection(), 0.14);
    if (this.reducedMotion) {
      this.descending = false;
      this.targetKind = "overview";
      this.callbacks.onDescend();
    }
  }

  dispose(): void {
    if (this.tornDown) return;
    this.tornDown = true;
    this.active = false;
    this.renderer.setAnimationLoop(null);
    this.abort.abort();
    this.resizeObserver?.disconnect();
    this.controls.dispose();

    this.scene.traverse((object) => {
      const record = object as THREE.Mesh & {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      if (record.geometry) record.geometry.dispose();
      const material = record.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else if (material) material.dispose();
    });
    for (const texture of this.textures) texture.dispose();
    this.textures.length = 0;
    this.labelOrder.length = 0;
    this.glowSprites = [];
    this.uniformRefs.length = 0;

    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  /* ----------------------------- building ---------------------------- */

  private createPointMaterial(
    fragmentShader: string,
    blending: THREE.Blending,
    minSize: number,
    maxSize: number,
    twinkle: number,
  ): THREE.ShaderMaterial {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uSizeScale: { value: 1000 },
        uMinSize: { value: minSize },
        uMaxSize: { value: maxSize },
        uTwinkle: { value: twinkle },
      },
      vertexShader: POINT_VERTEX,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending,
    });
    this.uniformRefs.push({
      time: material.uniforms.uTime as { value: number },
      pixelRatio: material.uniforms.uPixelRatio as { value: number },
      sizeScale: material.uniforms.uSizeScale as { value: number },
    });
    return material;
  }

  private makeGlowTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, "rgba(255, 250, 240, 0.98)");
      g.addColorStop(0.16, "rgba(255, 240, 214, 0.62)");
      g.addColorStop(0.42, "rgba(255, 210, 158, 0.18)");
      g.addColorStop(0.72, "rgba(255, 184, 120, 0.045)");
      g.addColorStop(1, "rgba(255, 170, 100, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    this.textures.push(texture);
    return texture;
  }

  private addGlow(
    texture: THREE.Texture,
    color: number,
    opacity: number,
    scale: number,
    pulse: number,
    renderOrder: number,
  ): void {
    const material = new THREE.SpriteMaterial({
      map: texture,
      color,
      opacity,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(0, 0, 0);
    sprite.scale.set(scale, scale, 1);
    sprite.renderOrder = renderOrder;
    this.scene.add(sprite);
    this.glowSprites.push({ sprite, baseOpacity: opacity, pulse });
  }

  private buildGalaxy(): void {
    const compact = this.compact;
    const total = compact ? 58000 : 128000;
    const rng = mulberry32(0x51a7c0de);
    const gauss = makeGauss(rng);
    const pickArm = (): ArmSpec => {
      let pick = rng();
      for (const arm of SPIRAL_ARMS) {
        pick -= arm.weight;
        if (pick <= 0) return arm;
      }
      return SPIRAL_ARMS[0];
    };

    const stars = new CloudBuilder();
    const dust = new CloudBuilder();
    const haze = new CloudBuilder();

    /* Young stars tracing the logarithmic spiral arms. ------------------ */
    const armStars = Math.round(total * 0.43);
    for (let i = 0; i < armStars; i++) {
      const arm = pickArm();
      // Sine-tapered radius sampling: arms grow out of the inner disc gently and
      // thin away at their outer ends instead of stopping at a blunt edge.
      const rStart = Math.max(7.5, arm.rStartKly * 0.72);
      const rSpan = arm.rEndKly * 0.98 - rStart;
      const taper = Math.acos(clamp(1 - 2 * rng(), -1, 1)) / Math.PI;
      const rBase = rStart + rSpan * (rng() < 0.3 ? rng() : taper);
      const r = Math.max(1.5, rBase + gauss() * 0.36);
      const theta =
        armTheta(arm, rBase) + gauss() * arm.widthRad * (1.05 + rng() * 0.95);
      const y = gauss() * (rng() < 0.12 ? 0.55 : 0.14);
      const roll = rng();
      let color: RGB;
      if (roll < 0.45) color = mixRgb([0.6, 0.75, 1.0], [0.84, 0.9, 1.0], rng());
      else if (roll < 0.78) color = mixRgb([0.43, 0.6, 1.0], [0.62, 0.76, 1.0], rng());
      else color = mixRgb([0.98, 0.94, 0.86], [1.0, 0.86, 0.7], rng());
      const hot = rng() < 0.055;
      const size = hot ? 0.28 + rng() * 0.42 : 0.09 + rng() * 0.15;
      const alpha = hot ? 0.5 + rng() * 0.3 : 0.32 + rng() * 0.3;
      stars.add(r * Math.cos(theta), y, r * Math.sin(theta), color, size, alpha, rng() * TAU);
    }

    /* H II regions: pink knots of star formation along the arm centrelines. */
    const hii = Math.round(total * 0.0085);
    for (let i = 0; i < hii; i++) {
      const arm = pickArm();
      const rStart = Math.max(8, arm.rStartKly * 0.72);
      const r =
        rStart + (arm.rEndKly * 0.98 - rStart) * (Math.acos(1 - 2 * rng()) / Math.PI);
      const theta = armTheta(arm, r) + gauss() * 0.03;
      const y = gauss() * 0.07;
      const color: RGB =
        rng() < 0.72
          ? mixRgb([1.0, 0.3, 0.5], [1.0, 0.46, 0.62], rng())
          : mixRgb([0.95, 0.45, 0.8], [0.7, 0.62, 1.0], rng());
      stars.add(
        r * Math.cos(theta),
        y,
        r * Math.sin(theta),
        color,
        0.35 + rng() * 0.6,
        0.28 + rng() * 0.3,
        rng() * TAU,
      );
    }

    /* The older, smoother disc between the arms. ------------------------ */
    const interArm = Math.round(total * 0.24);
    for (let i = 0; i < interArm; i++) {
      let r: number;
      if (rng() < 0.72) {
        do {
          r = -19 * Math.log(1 - rng() * 0.985);
        } while (r > 54);
      } else {
        r = 3 + rng() * 49;
      }
      const theta = rng() * TAU;
      const y = gauss() * (rng() < 0.16 ? 0.7 : 0.24);
      const color: RGB =
        rng() < 0.72
          ? mixRgb([1.0, 0.93, 0.82], [1.0, 0.82, 0.64], rng())
          : mixRgb([0.76, 0.85, 1.0], [0.92, 0.94, 0.98], rng());
      stars.add(
        r * Math.cos(theta),
        y,
        r * Math.sin(theta),
        color,
        0.09 + rng() * 0.16,
        0.22 + rng() * 0.28,
        rng() * TAU,
      );
    }

    /* The central bulge: an old, yellow spheroid. ---------------------- */
    const bulge = Math.round(total * 0.05);
    for (let i = 0; i < bulge; i++) {
      const u = rng() * 2 - 1;
      const phi = rng() * TAU;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      // A smaller, denser old bulge leaves the bar readable at its heart.
      const radius = 7.6 * Math.pow(rng(), 2.15);
      const color = mixRgb([1.0, 0.9, 0.72], [1.0, 0.72, 0.46], clamp01(rng() * 0.8 + radius * 0.035));
      stars.add(
        radius * s * Math.cos(phi),
        radius * u * 0.72,
        radius * s * Math.sin(phi),
        color,
        0.1 + rng() * 0.12,
        0.3 + rng() * 0.26,
        rng() * TAU,
      );
    }

    /* The bar: old stars in a long, thick, slightly boxy ellipsoid. ------ */
    const barStars = Math.round(total * 0.09);
    const ax = BAR_AXIS[0];
    const az = BAR_AXIS[2];
    const px = -az;
    const pz = ax;
    for (let i = 0; i < barStars; i++) {
      const side = rng() < 0.5 ? -1 : 1;
      const along = side * BAR_HALF_LENGTH_KLY * (0.2 + 0.8 * Math.pow(rng(), 0.85));
      const across = gauss() * (1.45 + 0.045 * Math.abs(along));
      const y = gauss() * (1.05 + 0.055 * Math.abs(along));
      const color = mixRgb([1.0, 0.84, 0.62], [1.0, 0.7, 0.45], rng());
      stars.add(
        ax * along + px * across,
        y,
        az * along + pz * across,
        color,
        0.1 + rng() * 0.12,
        0.3 + rng() * 0.22,
        rng() * TAU,
      );
    }

    /* Stellar halo, sparse and roughly spherical. ---------------------- */
    const halo = Math.round(total * 0.03);
    for (let i = 0; i < halo; i++) {
      const radius = 7 + 108 * Math.pow(rng(), 2.4);
      const u = rng() * 2 - 1;
      const phi = rng() * TAU;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const color = mixRgb([1.0, 0.9, 0.78], [0.86, 0.88, 1.0], rng());
      stars.add(
        radius * s * Math.cos(phi),
        radius * u,
        radius * s * Math.sin(phi),
        color,
        0.2 + rng() * 0.35,
        0.14 + rng() * 0.2,
        rng() * TAU,
      );
    }

    /* Globular clusters: a few hundred bright, compact points in the halo. */
    const globulars = compact ? 110 : 170;
    for (let i = 0; i < globulars; i++) {
      const radius = 6 + 100 * Math.pow(rng(), 1.5);
      const u = rng() * 2 - 1;
      const phi = rng() * TAU;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      stars.add(
        radius * s * Math.cos(phi),
        radius * u,
        radius * s * Math.sin(phi),
        [1.0, 0.93, 0.78],
        0.55 + rng() * 0.65,
        0.55 + rng() * 0.25,
        rng() * TAU,
      );
    }

    /* Foreground/background field stars for depth. --------------------- */
    const field = compact ? 260 : 480;
    for (let i = 0; i < field; i++) {
      const radius = 900 + rng() * 900;
      const u = rng() * 2 - 1;
      const phi = rng() * TAU;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const color: RGB =
        rng() < 0.5 ? [0.86, 0.92, 1.0] : mixRgb([1.0, 0.92, 0.8], [1.0, 0.78, 0.58], rng());
      stars.add(
        radius * s * Math.cos(phi),
        radius * u,
        radius * s * Math.sin(phi),
        color,
        1.2 + rng() * 2.2,
        0.26 + rng() * 0.34,
        rng() * TAU,
      );
    }

    /* Dust lanes, hugging the inner edge of each arm. ------------------ */
    const dustCount = compact ? 8000 : 17000;
    for (let i = 0; i < dustCount; i++) {
      const arm = pickArm();
      const r = arm.rStartKly + (arm.rEndKly - arm.rStartKly) * rng();
      const theta = armTheta(arm, r) + 0.036 + gauss() * 0.03;
      const y = gauss() * 0.07;
      dust.add(
        r * Math.cos(theta),
        y,
        r * Math.sin(theta),
        [0.09, 0.058, 0.048],
        0.7 + rng() * 1.0,
        0.05 + rng() * 0.075,
        rng() * TAU,
      );
    }

    /* Diffuse glow: the blended light of unresolved stars. These are large,
       soft, additive sprites laid under the crisp star points, which is what
       turns a scatter of dots into the glowing arms, bar and bulge of a galaxy. */
    const hazeTotal = compact ? 22000 : 42000;
    const sampleArmRadius = (arm: ArmSpec) => {
      const start = Math.max(8, arm.rStartKly * 0.72);
      const span = arm.rEndKly * 0.98 - start;
      const taperR = Math.acos(clamp(1 - 2 * rng(), -1, 1)) / Math.PI;
      return start + span * (rng() < 0.3 ? rng() : 0.15 + taperR * 0.85);
    };

    for (let i = 0; i < hazeTotal; i++) {
      const roll = rng();
      if (roll < 0.44) {
        /* Blue-white (and some pink) glow tracing the spiral arms. */
        const arm = pickArm();
        const r = sampleArmRadius(arm);
        const theta = armTheta(arm, r) + gauss() * 0.115;
        const pinkish = rng() < 0.2;
        const color: RGB = pinkish
          ? mixRgb([1.0, 0.4, 0.54], [1.0, 0.6, 0.7], rng())
          : mixRgb([0.32, 0.49, 1.0], [0.7, 0.83, 1.0], rng());
        haze.add(
          r * Math.cos(theta),
          gauss() * 0.2,
          r * Math.sin(theta),
          color,
          0.9 + rng() * 1.9,
          (pinkish ? 0.036 : 0.02) + rng() * 0.028,
          rng() * TAU,
        );
      } else if (roll < 0.74) {
        /* The old, smoothly distributed disc between the arms. */
        let r = 0;
        for (let attempt = 0; attempt < 12; attempt++) {
          r = -9.5 * Math.log(1 - rng() * 0.995);
          if (r < 58) break;
        }
        r = Math.min(r, 58);
        const theta = rng() * TAU;
        haze.add(
          r * Math.cos(theta),
          gauss() * 0.34,
          r * Math.sin(theta),
          mixRgb([1.0, 0.86, 0.68], [1.0, 0.74, 0.52], rng()),
          1.2 + rng() * 2.2,
          0.012 + rng() * 0.022,
          rng() * TAU,
        );
      } else if (roll < 0.9) {
        /* Warm glow concentrated in the bulge and along the bar. */
        const along = gauss() * 6.6;
        const across = gauss() * 1.35;
        haze.add(
          ax * along + px * across,
          gauss() * 1.0,
          az * along + pz * across,
          mixRgb([1.0, 0.88, 0.68], [1.0, 0.72, 0.48], rng()),
          1.0 + rng() * 2.0,
          0.008 + rng() * 0.012,
          rng() * TAU,
        );
      } else {
        /* Pink nebulae glowing along the arm centrelines. */
        const arm = pickArm();
        const r = sampleArmRadius(arm);
        const theta = armTheta(arm, r) + 0.02 + gauss() * 0.032;
        haze.add(
          r * Math.cos(theta),
          gauss() * 0.08,
          r * Math.sin(theta),
          mixRgb([1.0, 0.32, 0.48], [1.0, 0.55, 0.7], rng()),
          0.8 + rng() * 1.6,
          0.04 + rng() * 0.05,
          rng() * TAU,
        );
      }
    }

    /* The Sun's marker, drawn as a bright point under its HTML label. --- */
    const marker = new CloudBuilder();
    marker.add(
      SUN_POSITION[0],
      SUN_POSITION[1],
      SUN_POSITION[2],
      [1.0, 0.8, 0.5],
      2.2,
      1.0,
      0.0,
    );

    const starMaterial = this.createPointMaterial(
      GLOW_FRAGMENT,
      THREE.AdditiveBlending,
      1.0,
      9.0,
      0.8,
    );
    const hazeMaterial = this.createPointMaterial(
      GLOW_FRAGMENT,
      THREE.AdditiveBlending,
      1.0,
      compact ? 46 : 68,
      0.16,
    );
    const dustMaterial = this.createPointMaterial(
      DUST_FRAGMENT,
      THREE.NormalBlending,
      1.0,
      26.0,
      0.0,
    );
    const markerMaterial = this.createPointMaterial(
      GLOW_FRAGMENT,
      THREE.AdditiveBlending,
      6.0,
      24.0,
      0.08,
    );

    const starPoints = new THREE.Points(stars.build(), starMaterial);
    starPoints.frustumCulled = false;
    starPoints.renderOrder = 2;
    this.scene.add(starPoints);

    const dustPoints = new THREE.Points(dust.build(), dustMaterial);
    dustPoints.frustumCulled = false;
    dustPoints.renderOrder = 5;
    this.scene.add(dustPoints);

    // Haze is additive and drawn first, underneath the crisp star points.
    const hazePoints = new THREE.Points(haze.build(), hazeMaterial);
    hazePoints.frustumCulled = false;
    hazePoints.renderOrder = 1;
    this.scene.add(hazePoints);

    const markerPoints = new THREE.Points(marker.build(), markerMaterial);
    markerPoints.frustumCulled = false;
    markerPoints.renderOrder = 6;
    this.scene.add(markerPoints);

    const glowTexture = this.makeGlowTexture();
    this.addGlow(glowTexture, 0xffe8c2, 0.55, 9, 0.035, 3);
    this.addGlow(glowTexture, 0xffb070, 0.16, 34, 0.02, 3);
  }

  private collectLabels(): void {
    const nodes = Array.from(
      this.labelRoot.querySelectorAll<HTMLElement>("[data-galaxy-label]"),
    );
    for (const el of nodes) {
      const id = el.dataset.galaxyLabel as GalaxyFeatureId | undefined;
      if (!id) continue;
      const feature = GALAXY_FEATURES.find((item) => item.id === id);
      if (!feature) continue;
      const button = el.querySelector<HTMLElement>(".galaxy-label") ?? el;
      const entry: LabelEntry = {
        id,
        el,
        button,
        anchor: new THREE.Vector3(...feature.anchor),
        width: 120,
        height: 22,
        priority: feature.priority,
        visible: false,
      };
      this.labelOrder.push(entry);
    }
    this.labelOrder.sort((a, b) => b.priority - a.priority);
    this.measureLabels();
    // Labels are hidden at collection time, so their widths read as zero. Once
    // they have been shown, measure once more so collision tests use real sizes.
    if (typeof requestAnimationFrame !== "undefined") {
      requestAnimationFrame(() => {
        if (!this.labelsMeasured && !this.tornDown) {
          this.labelsMeasured = true;
          this.measureLabels();
        }
      });
    }
  }

  private measureLabels(): void {
    for (const entry of this.labelOrder) {
      const rect = entry.button.getBoundingClientRect();
      // A hidden layer reports zero size; keep the sensible fallback then.
      if (rect.width > 4 && rect.height > 4) {
        entry.width = rect.width;
        entry.height = rect.height;
      }
    }
  }

  /* ------------------------------ camera ----------------------------- */

  private overviewDirection(): THREE.Vector3 {
    return this.width / Math.max(1, this.height) < 0.95
      ? PORTRAIT_OVERVIEW_DIR
      : OVERVIEW_DIR;
  }

  /**
   * Distance at which the illuminated disc fits comfortably in the free
   * region. The projection of a tilted circular disc has semi-axes R and
   * R·sin(elevation), which is why both the plan-view and foreshortened
   * extents are checked.
   */
  private getOverviewDistance(): number {
    const dir = this.overviewDirection();
    const aspect = this.width / Math.max(1, this.height);
    const focal = this.height / 2 / Math.tan((FOV_DEG * DEG) / 2);
    const useReported = this.freeExtent.x > 0 && this.freeExtent.y > 0;
    const freeW = useReported ? this.freeExtent.x : Math.max(60, this.width / 2 - (aspect < 0.95 ? 8 : 24));
    const freeH = useReported ? this.freeExtent.y : Math.max(60, this.height / 2 - (aspect < 0.95 ? 66 : 82));
    const radius = GALAXY_DISPLAY_RADIUS_KLY;
    const needWidth = (radius * focal) / (freeW * 0.86);
    const needHeight = (radius * Math.abs(dir.y) * focal) / (freeH * 0.86);
    return clamp(Math.max(needWidth, needHeight, 120), 120, 640);
  }

  /** Jump straight to a fitted overview; used for reduced-motion preferences. */
  private snapOverview(): void {
    this.descending = false;
    this.targetKind = "overview";
    this.approach.active = false;
    this.controls.target.copy(ORIGIN);
    this.camera.fov = FOV_DEG;
    this.camera.updateProjectionMatrix();
    const distance = this.getOverviewDistance();
    this.camera.position
      .copy(ORIGIN)
      .addScaledVector(this.overviewDirection(), distance);
    this.camera.lookAt(ORIGIN);
    this.lastOverviewFit = distance;
    this.controls.enabled = true;
    this.controls.update();
  }

  private syncOverview(): void {
    if (this.approach.active || this.descending || this.targetKind !== "overview") return;
    const fit = this.getOverviewDistance();
    if (
      this.lastOverviewFit < 0 ||
      Math.abs(fit - this.lastOverviewFit) > Math.max(1.5, fit * 0.025)
    ) {
      if (this.reducedMotion) {
        this.snapOverview();
        return;
      }
      this.controls.enabled = false;
      this.approach.active = true;
      this.approach.endAt = this.time + 1.2;
    }
  }

  private updateApproach(dt: number): void {
    const focus = this.targetKind === "sun";
    const desiredTarget = focus ? SUN_WORLD : ORIGIN;

    // Glide the orbit target to the chosen destination, carrying the camera
    // with it so the viewing angle is preserved.
    const follow = 1 - Math.exp(-dt * (focus ? 4.2 : 2.8));
    const dx = (desiredTarget.x - this.controls.target.x) * follow;
    const dy = (desiredTarget.y - this.controls.target.y) * follow;
    const dz = (desiredTarget.z - this.controls.target.z) * follow;
    this.controls.target.x += dx;
    this.controls.target.y += dy;
    this.controls.target.z += dz;
    this.camera.position.x += dx;
    this.camera.position.y += dy;
    this.camera.position.z += dz;

    _v1.copy(this.camera.position).sub(this.controls.target);
    let distance = _v1.length();
    if (distance < 1e-5) {
      _v1.copy(this.overviewDirection());
      distance = 1;
    }
    _v1.divideScalar(distance);

    // On the way to the overview, settle onto the canonical three-quarter angle.
    if (!focus) {
      _v1.lerp(this.overviewDirection(), (1 - Math.exp(-dt * 2.2)) * 0.9).normalize();
    }

    const desiredDistance = focus ? SUN_FOCUS_DISTANCE : this.getOverviewDistance();
    distance += (desiredDistance - distance) * (1 - Math.exp(-dt * 2.8));
    this.camera.position.copy(this.controls.target).addScaledVector(_v1, distance);
    this.camera.lookAt(this.controls.target);

    if (this.time >= this.approach.endAt) {
      this.controls.enabled = true;
      this.approach.active = false;
      this.controls.update();
      if (!focus) this.lastOverviewFit = this.getOverviewDistance();
    }
  }

  private updateDescent(dt: number): void {
    this.descentElapsed += dt;
    const t = clamp01(this.descentElapsed / DESCENT_SECONDS);
    const eased = t * t * (3 - 2 * t);
    this.camera.position.lerpVectors(this.descentFromPos, this.descentToPos, eased);
    this.controls.target.lerpVectors(this.descentFromTarget, SUN_WORLD, eased);
    this.camera.fov = this.descentFromFov + (24 - this.descentFromFov) * eased;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.controls.target);

    if (t >= 1) {
      this.descending = false;
      this.approach.active = false;
      // The interface is about to hide this layer; make sure a missed callback
      // cannot leave the camera close enough to the Sun to dive again.
      this.targetKind = "overview";
      this.callbacks.onDescend();
    }
  }

  private updateViewInset(dt: number): void {
    const ease = 1 - Math.exp(-dt * 7);
    const dx = this.insetTarget.x - this.inset.x;
    const dy = this.insetTarget.y - this.inset.y;
    this.inset.x = Math.abs(dx) > 0.02 ? this.inset.x + dx * ease : this.insetTarget.x;
    this.inset.y = Math.abs(dy) > 0.02 ? this.inset.y + dy * ease : this.insetTarget.y;

    const active = Math.abs(this.inset.x) + Math.abs(this.inset.y) > 0.05;
    if (!active) {
      if (this.viewOffsetApplied) {
        this.viewOffsetApplied = false;
        this.camera.clearViewOffset();
      }
    } else {
      this.camera.setViewOffset(
        this.width,
        this.height,
        this.inset.x,
        this.inset.y,
        this.width,
        this.height,
      );
      this.viewOffsetApplied = true;
    }
  }

  /* ------------------------------ labels ----------------------------- */

  private hideLabel(entry: LabelEntry): void {
    if (!entry.visible) return;
    entry.visible = false;
    entry.el.style.opacity = "0";
    entry.el.style.visibility = "hidden";
  }

  private updateLabels(): void {
    if (this.labelOrder.length === 0) return;
    if (this.descending) {
      for (const entry of this.labelOrder) this.hideLabel(entry);
      return;
    }

    const placed: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
    const margin = Math.max(8, this.width * 0.024);
    const topReserve = this.height < 700 ? 64 : 80;
    const bottomReserve = this.height < 700 ? 26 : 38;

    for (const entry of this.labelOrder) {
      _labelV.copy(entry.anchor).project(this.camera);
      const px = (_labelV.x * 0.5 + 0.5) * this.width;
      const py = (-_labelV.y * 0.5 + 0.5) * this.height;
      if (
        _labelV.z > 1 ||
        px < -30 ||
        px > this.width + 30 ||
        py < -30 ||
        py > this.height + 30
      ) {
        this.hideLabel(entry);
        continue;
      }

      const labelX = clamp(
        px,
        margin + entry.width / 2,
        Math.max(margin + entry.width / 2, this.width - margin - entry.width / 2),
      );
      const labelY = clamp(
        py - 12,
        topReserve + entry.height,
        Math.max(topReserve + entry.height, this.height - bottomReserve),
      );
      const rect = {
        x0: labelX - entry.width / 2 - 7,
        x1: labelX + entry.width / 2 + 7,
        y0: labelY - entry.height - 4,
        y1: labelY + 4,
      };

      let collides = false;
      for (const other of placed) {
        if (
          rect.x0 < other.x1 &&
          rect.x1 > other.x0 &&
          rect.y0 < other.y1 &&
          rect.y1 > other.y0
        ) {
          collides = true;
          break;
        }
      }
      if (collides) {
        this.hideLabel(entry);
        continue;
      }

      placed.push(rect);
      entry.el.style.transform = `translate3d(${labelX.toFixed(1)}px, ${labelY.toFixed(1)}px, 0)`;
      if (!entry.visible) {
        entry.visible = true;
        entry.el.style.opacity = "1";
        entry.el.style.visibility = "visible";
      }
    }
  }

  /* ------------------------------ events ----------------------------- */

  private onPointerDown = (event: PointerEvent): void => {
    this.activePointers.add(event.pointerId);
    if (this.activePointers.size > 1) {
      if (this.pointerDown) this.pointerDown.moved = true;
      return;
    }
    this.pointerDown = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
      moved: false,
    };
    this.canvas.style.cursor = "grabbing";
  };

  private onPointerMove = (event: PointerEvent): void => {
    const down = this.pointerDown;
    if (!down || down.id !== event.pointerId || down.moved) return;
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 7) down.moved = true;
  };

  private onPointerUp = (event: PointerEvent): void => {
    const down = this.pointerDown;
    this.activePointers.delete(event.pointerId);
    if (down && down.id === event.pointerId) {
      this.pointerDown = null;
      if (
        !down.moved &&
        performance.now() - down.time < 650 &&
        !this.descending &&
        this.activePointers.size === 0
      ) {
        this.tryPickSun(event.clientX, event.clientY);
      }
    }
    this.canvas.style.cursor = "grab";
  };

  private onPointerCancel = (event: PointerEvent): void => {
    this.activePointers.delete(event.pointerId);
    this.pointerDown = null;
    this.canvas.style.cursor = "grab";
  };

  private tryPickSun(clientX: number, clientY: number): void {
    _labelV.copy(SUN_WORLD).project(this.camera);
    if (_labelV.z > 1) return;
    const rect = this.canvas.getBoundingClientRect();
    const sx = (_labelV.x * 0.5 + 0.5) * rect.width;
    const sy = (-_labelV.y * 0.5 + 0.5) * rect.height;
    const radius = this.compact ? 34 : 28;
    if (Math.hypot(clientX - rect.left - sx, clientY - rect.top - sy) <= radius) {
      this.callbacks.onPickSun();
    }
  }

  /* ------------------------------ sizing ----------------------------- */

  private computeDpr(): number {
    const device = window.devicePixelRatio || 1;
    const cap = this.compact ? 1.5 : 2.0;
    const maxPixels = this.compact ? 1.6e6 : 4.0e6;
    const adaptive = Math.sqrt(maxPixels / Math.max(1, this.width * this.height));
    return Math.max(0.8, Math.min(device, cap, adaptive));
  }

  private applyUniformScale(): void {
    const sizeScale = this.height / 2 / Math.tan((FOV_DEG * DEG) / 2);
    for (const refs of this.uniformRefs) {
      refs.pixelRatio.value = this.dpr;
      refs.sizeScale.value = sizeScale;
    }
  }

  private applyDpr(value: number): void {
    this.dpr = value;
    this.renderer.setPixelRatio(value);
    this.renderer.setSize(this.width, this.height, false);
    this.applyUniformScale();
  }

  private resize(): void {
    const w = Math.max(1, Math.round(this.container.clientWidth || window.innerWidth));
    const h = Math.max(1, Math.round(this.container.clientHeight || window.innerHeight));
    if (w === this.width && h === this.height) return;

    const first = this.width === 1 && this.height === 1;
    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    if (this.viewOffsetApplied) {
      this.camera.setViewOffset(w, h, this.inset.x, this.inset.y, w, h);
    } else {
      this.camera.updateProjectionMatrix();
    }

    const ratio = this.computeDpr();
    if (first || Math.abs(ratio - this.dpr) > 0.01) {
      this.perfReductions = 0;
      this.applyDpr(ratio);
    } else {
      this.renderer.setSize(w, h, false);
      this.applyUniformScale();
    }

    this.perfAccum = 0;
    this.perfFrames = 0;
    this.measureLabels();
    this.syncOverview();
  }

  private onWindowResize = (): void => {
    this.resize();
  };

  private adaptQuality(rawDt: number): void {
    if (this.frame < 90 || rawDt <= 0 || rawDt > 0.2) return;
    this.perfAccum += rawDt;
    this.perfFrames += 1;
    if (this.perfAccum < 1.6) return;

    const average = this.perfAccum / Math.max(1, this.perfFrames);
    this.perfAccum = 0;
    this.perfFrames = 0;
    if (average <= 1 / 46 || this.perfReductions >= 3) return;

    const next = Math.max(0.8, this.dpr - 0.16);
    if (next >= this.dpr - 0.01) return;
    this.perfReductions += 1;
    this.applyDpr(next);
  }

  /* ------------------------------- frame ----------------------------- */

  private tick = (): void => {
    if (this.tornDown || !this.active) return;

    const rawDt = this.clock.getDelta();
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    this.time += dt;
    this.frame += 1;

    if (this.descending) {
      this.updateDescent(dt);
    } else if (this.approach.active) {
      this.updateApproach(dt);
    } else {
      this.controls.update();
    }

    // The Sun is the gateway back to the orrery: zooming in while it is the
    // orbit target dives through the marker and hands over to the solar view.
    if (!this.descending && this.targetKind === "sun" && !this.approach.active) {
      if (this.camera.position.distanceTo(SUN_WORLD) < SUN_DESCEND_RADIUS) {
        this.beginDescent();
      }
    }

    this.updateViewInset(dt);

    for (const sprite of this.glowSprites) {
      const pulse = 1 + sprite.pulse * Math.sin(this.time * 0.55 + sprite.sprite.scale.x);
      (sprite.sprite.material as THREE.SpriteMaterial).opacity =
        sprite.baseOpacity * pulse;
    }

    for (const refs of this.uniformRefs) refs.time.value = this.time;

    this.camera.updateMatrixWorld();
    this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
    this.updateLabels();

    this.renderer.render(this.scene, this.camera);
    this.adaptQuality(rawDt);
  };
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
