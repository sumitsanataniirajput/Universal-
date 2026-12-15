import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { BODIES, type BodyData, type BodyId } from "./data";
import {
  createCloudTexture,
  createEdgeOnGalaxyTexture,
  createGlowTexture,
  createMoonTexture,
  createPlanetTexture,
  createRingTexture,
  createSkyTexture,
} from "./textures";

/* ------------------------------------------------------------------ */
/*  Constants and small utilities                                      */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/** One Earth year in seconds of simulation time. */
const EARTH_YEAR_SECONDS = 46;
const HARD_MIN_DISTANCE = 2.4;
const MAX_DISTANCE = 230;
const ORBIT_BASE_COLOR = 0x93a0c2;
const ORIGIN = new THREE.Vector3();
const SUN_VIEW_DIR = new THREE.Vector3(0.33, 0.4, 0.85).normalize();
const OVERVIEW_DIR = new THREE.Vector3(0.24, 0.4, 0.88).normalize();
const MOBILE_OVERVIEW_DIR = new THREE.Vector3(0.2, 0.5, 0.86).normalize();
const SIDES: Partial<Record<BodyId, number>> = {
  mercury: 1,
  venus: -1,
  earth: 1,
  mars: -1,
  jupiter: 1,
  saturn: -1,
  uranus: 1,
  neptune: -1,
};

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _occlusionA = new THREE.Vector3();
const _occlusionB = new THREE.Vector3();

/** Minimal stand-in for THREE.Timer, which is all this scene needs. */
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

interface LabelEntry {
  id: BodyId;
  el: HTMLElement;
  visible: boolean;
}

interface MoonNode {
  pivot: THREE.Group;
  phase: number;
  speed: number;
}

interface BodyNode {
  data: BodyData;
  anchor: THREE.Group;
  tilt: THREE.Group;
  mesh: THREE.Mesh;
  orbitLine?: THREE.LineLoop;
  clouds?: THREE.Mesh;
  moons: MoonNode[];
  worldPos: THREE.Vector3;
  angularSpeed: number;
}

interface SunGlow {
  sprite: THREE.Sprite;
  baseScale: number;
  baseOpacity: number;
  /** Inner, hotter layer vs. the wide outer haze. */
  core: boolean;
}

type ApproachMode = "lit" | "sun" | "keep";

interface Approach {
  active: boolean;
  dirMode: ApproachMode;
  endAt: number;
}

interface StarAttributes {
  positions: Float32Array;
  sizes: Float32Array;
  phases: Float32Array;
  colors: Float32Array;
}

export interface SceneCallbacks {
  onSelect: (id: BodyId) => void;
  onReady: () => void;
  /** Called when the user keeps scrolling out at the system's maximum distance. */
  onZoomOutEdge?: () => void;
}

export interface SolarSystemSceneOptions {
  container: HTMLElement;
  labelRoot: HTMLElement;
  callbacks: SceneCallbacks;
}

/* ------------------------------------------------------------------ */
/*  Shaders                                                            */
/* ------------------------------------------------------------------ */

const STAR_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vTwinkle;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float twinkle = 0.8 + 0.2 * sin(uTime * (0.35 + aPhase * 0.75) + aPhase * 31.0);
    gl_PointSize = aSize * uPixelRatio * twinkle * (420.0 / max(-mv.z, 1.0));
    vColor = aColor;
    vTwinkle = twinkle;
  }
`;

const STAR_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vTwinkle;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    float a = smoothstep(0.5, 0.04, d);
    gl_FragColor = vec4(vColor * (0.72 + vTwinkle * 0.38), a);
  }
`;

const RING_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const RING_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uPlanetCenter;
  uniform float uPlanetRadius;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  float hash2(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    // The Sun sits at the origin in world space.
    vec3 lightDir = normalize(-vWorldPos);
    vec3 normal = normalize(vWorldNormal);
    if (dot(normal, lightDir) < 0.0) normal = -normal;
    float diffuse = max(dot(normal, lightDir), 0.0);
    float lighting = 0.3 + 0.78 * diffuse;

    // Soft planet shadow: does the ray from this ring particle toward the Sun
    // pass through the planet? A penumbra keeps the edge gentle.
    vec3 toPlanet = uPlanetCenter - vWorldPos;
    float along = dot(toPlanet, lightDir);
    float perpendicular = sqrt(max(dot(toPlanet, toPlanet) - along * along, 0.0));
    float penumbra = max(uPlanetRadius * 0.16, 0.02);
    float lit = mix(1.0, smoothstep(uPlanetRadius - penumbra, uPlanetRadius + penumbra, perpendicular), step(0.0, along));
    lighting *= mix(0.28, 1.0, lit);

    vec3 color = tex.rgb * lighting * vec3(1.04, 0.99, 0.92);
    // A whisper of grain keeps the ringlets from looking like flat bands.
    color *= 0.97 + 0.06 * hash2(floor(vUv * vec2(640.0, 1.0)));
    gl_FragColor = vec4(color, tex.a);
  }
`;

const SUN_VERTEX = /* glsl */ `
  varying vec3 vObj;
  varying vec3 vNormal;
  varying vec3 vView;

  void main() {
    vObj = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const SUN_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec3 vObj;
  varying vec3 vNormal;
  varying vec3 vView;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float vnoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
          mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
      mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
          mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
      f.z
    );
  }

  float fbm(vec3 p) {
    float f = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      f += a * vnoise(p);
      p = p * 2.03 + vec3(1.7, 9.2, 3.4);
      a *= 0.5;
    }
    return f;
  }

  void main() {
    vec3 p = normalize(vObj);
    vec3 q = p * 2.6 + vec3(0.0, uTime * 0.045, uTime * 0.03);
    float n1 = fbm(q);
    float n2 = fbm(p * 6.5 + vec3(uTime * 0.06, 0.0, -uTime * 0.05));
    float heat = clamp(n1 * 0.72 + n2 * 0.36, 0.0, 1.0);
    vec3 col = mix(vec3(0.86, 0.25, 0.035), vec3(1.0, 0.64, 0.2), smoothstep(0.22, 0.62, heat));
    col = mix(col, vec3(1.0, 0.93, 0.7), smoothstep(0.58, 0.86, heat));
    float fresnel = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0), 2.4);
    col += vec3(1.0, 0.48, 0.16) * fresnel * 0.75;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const ATMO_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vView;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const ATMO_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vView;

  void main() {
    float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 3.8);
    gl_FragColor = vec4(uColor, rim * uIntensity);
  }
`;

/* ------------------------------------------------------------------ */
/*  The scene                                                          */
/* ------------------------------------------------------------------ */

export class SolarSystemScene {
  private readonly container: HTMLElement;
  private readonly labelRoot: HTMLElement;
  private readonly callbacks: SceneCallbacks;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;

  private readonly clock = new FrameTimer();
  private readonly nodes = new Map<BodyId, BodyNode>();
  private labels: LabelEntry[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly abort = new AbortController();
  private readonly activePointers = new Set<number>();
  private active = false;
  private lastDistance = 0;
  private zoomOutTravel = 0;

  private width = 1;
  private height = 1;
  private dpr = 1;
  private compact = false;
  private maxAnisotropy = 4;
  private reducedMotion = false;
  private shadowInterval = 1;

  /** Orbital clock: deliberately independent from wall-clock camera/FX timing. */
  private simTime = 0;
  private wallTime = 0;
  private timeScale = 1;
  private frame = 0;
  private readyFired = false;
  private tornDown = false;
  private userInteracted = false;

  private focusId: BodyId | null = null;
  private approach: Approach = { active: false, dirMode: "keep", endAt: 0 };

  private readonly insetTarget = new THREE.Vector2();
  private readonly inset = new THREE.Vector2();
  /** Half-size of the unobstructed area around the optical centre, in CSS px. */
  private readonly freeExtent = new THREE.Vector2(0, 0);
  private viewOffsetApplied = false;

  private stars!: THREE.Points;
  private starMaterial!: THREE.ShaderMaterial;
  private sky!: THREE.Mesh;
  private starField!: THREE.Group;
  private galaxyBand!: THREE.Mesh;
  private galaxyBandMaterial!: THREE.MeshBasicMaterial;
  private belt!: THREE.InstancedMesh;
  private sunMesh!: THREE.Mesh;
  private sunMaterial!: THREE.ShaderMaterial;
  private sunLight!: THREE.PointLight;
  private fillLight!: THREE.DirectionalLight;
  private readonly ringMaterials = new Map<BodyId, THREE.ShaderMaterial>();
  private sunGlows: SunGlow[] = [];

  private resizeObserver?: ResizeObserver;
  private hovered: BodyId | null = null;
  private lastHoverTime = 0;

  private readonly pointer = {
    x: 0,
    y: 0,
    inside: false,
    down: false,
    moved: false,
    downId: -1,
    downX: 0,
    downY: 0,
    downTime: 0,
  };

  private perfAccum = 0;
  private perfFrames = 0;
  private perfReductions = 0;

  constructor(options: SolarSystemSceneOptions) {
    this.container = options.container;
    this.labelRoot = options.labelRoot;
    this.callbacks = options.callbacks;

    const coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 760;
    const cores = navigator.hardwareConcurrency ?? 8;
    this.compact = coarse || cores <= 4;
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.shadowInterval = this.compact ? 3 : 1;

    this.canvas = document.createElement("canvas");
    this.canvas.className = "solar-canvas";
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute(
      "aria-label",
      "Interactive 3D model of the solar system. Use the labelled buttons or the list below to explore each world.",
    );
    this.container.appendChild(this.canvas);

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
        stencil: false,
      });
    } catch (error) {
      this.canvas.remove();
      throw error;
    }

    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    // PCFShadowMap is the soft-filtered shadow path still supported by current
    // Three.js releases (PCFSoftShadowMap was removed in r187).
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Shadows move very slowly, so we refresh them on a controlled cadence.
    this.renderer.shadowMap.autoUpdate = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#04060c");

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.2, 2400);
    this.camera.position.set(22, 38, 96);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.56;
    this.controls.zoomSpeed = 0.8;
    this.controls.minDistance = HARD_MIN_DISTANCE;
    this.controls.maxDistance = MAX_DISTANCE;
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = Math.PI - 0.12;
    this.controls.target.set(0, 0, 0);

    this.buildEnvironment();
    this.buildSun();
    this.buildBodies();
    this.buildBelt();
    this.collectLabels();

    this.controls.addEventListener("start", this.onControlStart);
    this.controls.addEventListener("end", this.onControlEnd);

    this.canvas.addEventListener("pointerdown", this.onPointerDown, { signal: this.abort.signal });
    this.canvas.addEventListener("pointermove", this.onPointerMove, { signal: this.abort.signal });
    this.canvas.addEventListener("pointerup", this.onPointerUp, { signal: this.abort.signal });
    this.canvas.addEventListener("pointercancel", this.onPointerCancel, { signal: this.abort.signal });
    this.canvas.addEventListener("pointerleave", this.onPointerLeave, { signal: this.abort.signal });
    this.canvas.style.cursor = "grab";

    window.addEventListener("resize", this.onWindowResize, { signal: this.abort.signal });
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }

    this.updateBodies(0);
    this.resize();
    this.resetToInitialView();
    this.setActive(true);
  }

  /* ---------------------------- public API --------------------------- */

  /** Changes the focused body. Pass null for the system overview. */
  select(id: BodyId | null, options: { force?: boolean } = {}): void {
    if (this.tornDown) return;
    const next = id !== null && this.nodes.has(id) ? id : null;
    if (!options.force && next === this.focusId) return;

    this.focusId = next;
    this.updateOrbitHighlight();

    if (next) {
      const node = this.nodes.get(next);
      if (!node) return;
      this.approach = {
        active: true,
        dirMode: next === "sun" ? "sun" : "lit",
        endAt: this.wallTime + (this.reducedMotion ? 0.3 : 1.8),
      };
    } else {
      // Returning home always pulls back to a full-system distance, even if the
      // user had zoomed right up to a planet before closing the panel.
      const homeDistance = this.getOverviewDistance();
      this.camera.position.copy(this.controls.target).addScaledVector(
        this.overviewDirection(),
        Math.max(
          homeDistance * 0.92,
          Math.min(this.camera.position.distanceTo(this.controls.target), homeDistance * 1.25),
        ),
      );
      this.controls.update();
      this.approach = {
        active: true,
        dirMode: "keep",
        endAt: this.wallTime + (this.reducedMotion ? 0.3 : 2.1),
      };
    }
  }

  /**
   * Distance that frames a focused body comfortably in the area the interface
   * leaves free. The inset is subtracted from the viewport half-extents because
   * the optical centre is shifted so the body sits in the open region (left of
   * the panel on desktop, above the sheet on phones). Recomputed every frame
   * while approaching, so it adapts to rotation and panel measurements.
   */
  private getFocusDistance(node: BodyNode): number {
    const spec = node.data.scene;
    const focal = this.height / 2 / Math.tan((this.camera.fov * DEG) / 2);
    const ringOuter = spec.rings ? spec.rings.outer : 1;
    // Include the rings, plus a little margin for the label above the disc.
    const extent = spec.radius * ringOuter * 1.06;
    // Prefer the faithful free-space rectangle reported by the interface. Until
    // it arrives (first frames), fall back to a conservative viewport estimate.
    const freeHalfW =
      this.freeExtent.x > 0
        ? this.freeExtent.x
        : Math.max(56, this.width / 2 - this.insetTarget.x - 18);
    const freeHalfH =
      this.freeExtent.y > 0
        ? this.freeExtent.y
        : Math.max(56, this.height / 2 - this.insetTarget.y - 18);
    // Distance at which the body's extent fills at most 80% of the smaller free
    // half-extent (portrait phones are the tight case, with the sheet below).
    const fit = (extent * focal) / (Math.min(freeHalfW, freeHalfH) * 0.8);
    return THREE.MathUtils.clamp(Math.max(spec.focusDistance, fit), 3, 72);
  }

  overview(): void {
    this.select(null, { force: true });
  }

  /** Adjusts orbital motion without slowing camera moves or interface feedback. */
  setTimeScale(scale: number): void {
    if (!Number.isFinite(scale)) return;
    this.timeScale = THREE.MathUtils.clamp(scale, 0, 100);
  }

  /**
   * Shifts the rendered view's optical centre, in CSS pixels, so a focused
   * world lands in the middle of the space not covered by the details panel.
   * `freeWidth`/`freeHeight` are the half-extents of that unobstructed area,
   * measured from the optical centre; the camera uses them to fit each world.
   */
  setViewInset(x: number, y: number, freeWidth = 0, freeHeight = 0): void {
    this.insetTarget.set(Math.max(0, x), Math.max(0, y));
    this.freeExtent.set(Math.max(0, freeWidth), Math.max(0, freeHeight));
  }

  /**
   * Pause or resume the render loop. Paused scenes keep their camera, orbital
   * clock and GPU resources intact, so switching between the orrery and the
   * Milky Way costs no rebuilds and hidden layers cost no frames.
   */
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

  dispose(): void {
    if (this.tornDown) return;
    this.tornDown = true;

    this.renderer.setAnimationLoop(null);
    this.abort.abort();
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = undefined;
    }
    this.controls.removeEventListener("start", this.onControlStart);
    this.controls.removeEventListener("end", this.onControlEnd);
    this.controls.dispose();

    this.scene.traverse((object) => {
      const candidate = object as THREE.Mesh & {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      if (candidate.geometry) candidate.geometry.dispose();
      const material = candidate.material;
      if (Array.isArray(material)) material.forEach((item) => this.disposeMaterial(item));
      else if (material) this.disposeMaterial(material);
    });
    for (const texture of this.textures) texture.dispose();
    this.textures.length = 0;

    this.labels = [];
    this.nodes.clear();
    this.ringMaterials.clear();
    this.sunGlows = [];
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  /* ------------------------------ build ------------------------------ */

  private trackTexture<T extends THREE.Texture>(texture: T): T {
    this.textures.push(texture);
    return texture;
  }

  private buildEnvironment(): void {
    const skyTexture = this.trackTexture(
      createSkyTexture({ compact: this.compact, maxAnisotropy: this.maxAnisotropy }),
    );
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(900, 48, 32),
      new THREE.MeshBasicMaterial({
        map: skyTexture,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: true,
        toneMapped: false,
      }),
    );
    this.sky.rotation.z = 0.18;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    this.starMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
      },
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.stars = new THREE.Points(this.createStarGeometry(), this.starMaterial);
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);

    this.starField = new THREE.Group();
    this.starField.add(this.stars);

    // A separate, detailed edge-on disc sits beyond the Sun in the opening
    // view. The older all-sky nebula remains around it, but this deliberate
    // horizon makes the Milky Way's side profile unmistakable at solar scale.
    const galaxyTexture = this.trackTexture(
      createEdgeOnGalaxyTexture({ compact: this.compact, maxAnisotropy: this.maxAnisotropy }),
    );
    this.galaxyBandMaterial = new THREE.MeshBasicMaterial({
      map: galaxyTexture,
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.galaxyBand = new THREE.Mesh(
      new THREE.PlaneGeometry(740, 204),
      this.galaxyBandMaterial,
    );
    this.galaxyBandMaterial.color.setRGB(1.45, 1.35, 1.22);
    const viewportAspect =
      (this.container.clientWidth || window.innerWidth) /
      Math.max(1, this.container.clientHeight || window.innerHeight);
    const backdropView = viewportAspect < 0.95 ? MOBILE_OVERVIEW_DIR : OVERVIEW_DIR;
    this.galaxyBand.position.copy(backdropView).multiplyScalar(-520);
    this.galaxyBand.lookAt(ORIGIN);
    this.galaxyBand.frustumCulled = false;
    this.galaxyBand.name = "milky-way-edge-on-backdrop";
    this.scene.add(this.galaxyBand);

    // A little cool light from the sky keeps the night sides from going dead.
    this.scene.add(new THREE.HemisphereLight(0x8b9dff, 0x241710, 0.38));
    this.scene.add(new THREE.AmbientLight(0x5a668c, 0.1));

    // The Sun is the only shadow-casting light. This soft, shadowless fill
    // follows the camera like a photographer's bounce, just lifting the
    // planets' night sides enough to read their colours and weather in the
    // wide overview, where the camera always looks at the unlit hemisphere.
    this.fillLight = new THREE.DirectionalLight(0xbcc9ff, 0.46);
    this.fillLight.position.set(0, 0, 0);
    this.scene.add(this.fillLight);
    this.scene.add(this.fillLight.target);
  }

  private createStarGeometry(): THREE.BufferGeometry {
    const count = this.compact ? 1200 : 2200;
    const attributes: StarAttributes = {
      positions: new Float32Array(count * 3),
      sizes: new Float32Array(count),
      phases: new Float32Array(count),
      colors: new Float32Array(count * 3),
    };
    const palette: Array<[number, number, number]> = [
      [1, 0.96, 0.9],
      [0.86, 0.91, 1],
      [1, 0.9, 0.77],
      [0.78, 0.86, 1],
      [1, 1, 1],
    ];
    let seed = 0x5a17c0de;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      const z = random() * 2 - 1;
      const phi = random() * TAU;
      const r = 280 + random() * 420;
      const s = Math.sqrt(Math.max(0, 1 - z * z));
      attributes.positions[i * 3] = Math.cos(phi) * s * r;
      attributes.positions[i * 3 + 1] = z * r;
      attributes.positions[i * 3 + 2] = Math.sin(phi) * s * r;

      const bright = random() < 0.06;
      attributes.sizes[i] = bright ? 2.5 + random() * 2.1 : 0.65 + random() * 1.05;
      attributes.phases[i] = random() * TAU;
      const color = palette[Math.floor(random() * palette.length)];
      const tone = 0.72 + random() * 0.28;
      attributes.colors[i * 3] = color[0] * tone;
      attributes.colors[i * 3 + 1] = color[1] * tone;
      attributes.colors[i * 3 + 2] = color[2] * tone;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(attributes.positions, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(attributes.sizes, 1));
    geometry.setAttribute("aPhase", new THREE.BufferAttribute(attributes.phases, 1));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(attributes.colors, 3));
    return geometry;
  }

  private buildSun(): void {
    const sunGroup = new THREE.Group();
    sunGroup.name = "sun-group";
    this.scene.add(sunGroup);

    this.sunMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: SUN_VERTEX,
      fragmentShader: SUN_FRAGMENT,
      toneMapped: false,
    });
    const segmentScale = this.compact ? 0.75 : 1;
    this.sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(5, Math.round(64 * segmentScale), Math.round(48 * segmentScale)),
      this.sunMaterial,
    );
    this.sunMesh.name = "sun";
    this.sunMesh.renderOrder = 0;
    sunGroup.add(this.sunMesh);

    const glowTexture = this.trackTexture(createGlowTexture());
    const addGlow = (scale: number, opacity: number, color: number, core: boolean) => {
      const material = new THREE.SpriteMaterial({
        map: glowTexture,
        color,
        opacity,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.scale.set(scale, scale, 1);
      sprite.renderOrder = 1;
      sunGroup.add(sprite);
      this.sunGlows.push({ sprite, baseScale: scale, baseOpacity: opacity, core });
    };
    addGlow(26, 0.82, 0xffe2b4, true);
    addGlow(74, 0.3, 0xffa869, false);

    // The Sun is the only light source. Decay 0 keeps the outer planets lit
    // brightly enough to read while keeping the lighting on a true point source.
    this.sunLight = new THREE.PointLight(0xfff1de, 1.82, 0, 0);
    this.sunLight.position.set(0, 0, 0);
    this.sunLight.castShadow = true;
    const mapSize = this.compact ? 768 : 1536;
    this.sunLight.shadow.mapSize.set(mapSize, mapSize);
    this.sunLight.shadow.camera.near = 0.6;
    this.sunLight.shadow.camera.far = 160;
    this.sunLight.shadow.bias = -0.0012;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);

    const sunNode: BodyNode = {
      data: BODIES[0],
      anchor: sunGroup,
      tilt: sunGroup,
      mesh: this.sunMesh,
      moons: [],
      worldPos: ORIGIN.clone(),
      angularSpeed: 0,
    };
    this.nodes.set("sun", sunNode);

    this.sunMesh.rotation.z = 0;
  }

  private buildBodies(): void {
    const planetKeys = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"] as const;
    const moonGeometry = new THREE.SphereGeometry(1, this.compact ? 16 : 24, this.compact ? 10 : 16);
    const moonTexture = this.trackTexture(
      createMoonTexture({ compact: this.compact, maxAnisotropy: this.maxAnisotropy }),
    );
    const moonAtmosphere = new Map<string, { color: [number, number, number]; intensity: number }>([
      ["earth", { color: [0.3, 0.52, 0.95], intensity: 0.6 }],
      ["venus", { color: [1, 0.74, 0.42], intensity: 0.42 }],
      ["uranus", { color: [0.48, 0.86, 0.86], intensity: 0.26 }],
      ["neptune", { color: [0.34, 0.52, 1], intensity: 0.34 }],
    ]);

    for (const id of planetKeys) {
      const data = BODIES.find((item) => item.id === id);
      if (!data) continue;
      const spec = data.scene;

      const orbitRoot = new THREE.Group();
      orbitRoot.rotation.x = spec.inclination * DEG;
      orbitRoot.name = `${id}-orbit`;
      this.scene.add(orbitRoot);

      const orbitLine = this.createOrbitLine(spec.orbitRadius);
      orbitRoot.add(orbitLine);

      const anchor = new THREE.Group();
      orbitRoot.add(anchor);

      const tilt = new THREE.Group();
      tilt.rotation.z = spec.axialTilt * DEG;
      anchor.add(tilt);

      const planetTexture = this.trackTexture(
        createPlanetTexture(id, { compact: this.compact, maxAnisotropy: this.maxAnisotropy }),
      );
      const widthSegments = this.compact ? 40 : 64;
      const heightSegments = this.compact ? 28 : 44;
      const segments =
        id === "jupiter" ? Math.round(widthSegments * 1.15) : widthSegments;
      const geometry = new THREE.SphereGeometry(spec.radius, segments, heightSegments);
      const material = new THREE.MeshStandardMaterial({
        map: planetTexture,
        roughness: id === "earth" ? 0.58 : 0.9,
        metalness: 0,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = id;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      tilt.add(mesh);

      let clouds: THREE.Mesh | undefined;
      if (id === "earth") {
        const cloudTexture = this.trackTexture(
          createCloudTexture({ compact: this.compact, maxAnisotropy: this.maxAnisotropy }),
        );
        const cloudMaterial = new THREE.MeshStandardMaterial({
          map: cloudTexture,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          roughness: 1,
          metalness: 0,
          alphaTest: 0.02,
        });
        clouds = new THREE.Mesh(
          new THREE.SphereGeometry(spec.radius * 1.012, this.compact ? 36 : 56, this.compact ? 24 : 38),
          cloudMaterial,
        );
        clouds.castShadow = false;
        clouds.receiveShadow = false;
        clouds.renderOrder = 0;
        tilt.add(clouds);
      }

      const atmosphereSpec = moonAtmosphere.get(id);
      if (atmosphereSpec) {
        const atmosphere = new THREE.Mesh(
          new THREE.SphereGeometry(
            spec.radius * 1.045,
            this.compact ? 32 : 48,
            this.compact ? 20 : 32,
          ),
          new THREE.ShaderMaterial({
            uniforms: {
              uColor: { value: new THREE.Color(...atmosphereSpec.color) },
              uIntensity: { value: atmosphereSpec.intensity },
            },
            vertexShader: ATMO_VERTEX,
            fragmentShader: ATMO_FRAGMENT,
            transparent: true,
            side: THREE.BackSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
          }),
        );
        atmosphere.renderOrder = 2;
        tilt.add(atmosphere);
      }

      if (spec.rings) {
        const ring = this.createRing(spec.radius, spec.rings.inner, spec.rings.outer);
        this.ringMaterials.set(id, ring.material as THREE.ShaderMaterial);
        tilt.add(ring);
      }

      const moons: MoonNode[] = [];
      if (spec.moons && spec.moons.length > 0) {
        const moonOrbit = new THREE.Group();
        if (id === "earth") moonOrbit.rotation.x = 5.1 * DEG;
        tilt.add(moonOrbit);
        for (const moonSpec of spec.moons) {
          const pivot = new THREE.Group();
          const moonMaterial = new THREE.MeshStandardMaterial(
            moonSpec.name === "Moon"
              ? { map: moonTexture, roughness: 0.95, metalness: 0 }
              : { color: new THREE.Color(moonSpec.color), roughness: 0.92, metalness: 0 },
          );
          const moonMesh = new THREE.Mesh(moonGeometry, moonMaterial);
          moonMesh.scale.setScalar(moonSpec.radius);
          moonMesh.position.x = moonSpec.distance;
          moonMesh.castShadow = true;
          moonMesh.receiveShadow = true;
          pivot.add(moonMesh);
          moonOrbit.add(pivot);
          moons.push({
            pivot,
            phase: moonSpec.phase,
            speed: TAU / moonSpec.periodSeconds,
          });
        }
      }

      const node: BodyNode = {
        data,
        anchor,
        tilt,
        mesh,
        orbitLine,
        clouds,
        moons,
        worldPos: new THREE.Vector3(),
        angularSpeed: TAU / (EARTH_YEAR_SECONDS * spec.orbitYears),
      };
      this.nodes.set(id, node);
      tilt.rotation.z = spec.axialTilt * DEG;
    }
  }

  private createOrbitLine(radius: number): THREE.LineLoop {
    const segments = this.compact ? 110 : 170;
    const points = new Float32Array((segments + 1) * 3);
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * TAU;
      points[i * 3] = Math.cos(angle) * radius;
      points[i * 3 + 1] = 0;
      points[i * 3 + 2] = -Math.sin(angle) * radius;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(points, 3));
    // alphaToCoverage + MSAA antialiases the hairlines without punishing fill rate.
    const material = new THREE.LineBasicMaterial({
      color: ORBIT_BASE_COLOR,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      toneMapped: true,
      alphaToCoverage: true,
    });
    const line = new THREE.LineLoop(geometry, material);
    line.renderOrder = 1;
    return line;
  }

  private createRing(planetRadius: number, inner: number, outer: number): THREE.Mesh {
    const innerR = planetRadius * inner;
    const outerR = planetRadius * outer;
    const geometry = new THREE.RingGeometry(innerR, outerR, this.compact ? 96 : 160, 1);
    const position = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const r = Math.sqrt(x * x + y * y);
      uv.setXY(i, (r - innerR) / (outerR - innerR), 0.5);
    }
    uv.needsUpdate = true;

    const ringTexture = this.trackTexture(
      createRingTexture({ compact: this.compact, maxAnisotropy: this.maxAnisotropy }),
    );
    // A dedicated shader instead of MeshStandardMaterial: with DoubleSide, the
    // standard material flips its normal on the back face, which left the side
    // of the ring we see in close-up (its unlit face) gray and flat. Here the
    // shading normal always faces the Sun, so thin ice particles are lit warmly
    // from every angle, with a soft falloff where the planet shades the rings.
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: ringTexture },
        uPlanetCenter: { value: new THREE.Vector3() },
        uPlanetRadius: { value: planetRadius * 0.99 },
      },
      vertexShader: RING_VERTEX,
      fragmentShader: RING_FRAGMENT,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(geometry, material);
    ring.rotation.x = -Math.PI / 2;
    // The ring does not cast onto its planet: with a point-light cube shadow
    // map the thin ring shadow aliases into a jagged band, so we keep the
    // lighting clean and let the planet shade its own moons instead.
    ring.castShadow = false;
    ring.receiveShadow = false;
    ring.renderOrder = 1;
    ring.name = "saturn-rings";
    return ring;
  }

  private buildBelt(): void {
    const count = this.compact ? 260 : 520;
    const geometry = new THREE.IcosahedronGeometry(1, 0);
    const material = new THREE.MeshStandardMaterial({
      color: 0xa89a88,
      roughness: 0.95,
      metalness: 0,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = "asteroid-belt";
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    const dummy = new THREE.Object3D();
    let seed = 0x0a57e20d;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      const angle = random() * TAU;
      const radius = 28.4 + random() * 4.7;
      const scale = 0.05 + Math.pow(random(), 2) * 0.22;
      dummy.position.set(Math.cos(angle) * radius, (random() - 0.5) * 1.8, -Math.sin(angle) * radius);
      dummy.rotation.set(random() * TAU, random() * TAU, random() * TAU);
      dummy.scale.set(scale, scale * (0.7 + random() * 0.6), scale * (0.7 + random() * 0.6));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.belt = mesh;
    this.belt.rotation.y = 0.2;
    this.scene.add(mesh);
  }

  private collectLabels(): void {
    const elements = Array.from(
      this.labelRoot.querySelectorAll<HTMLElement>("[data-solar-label]"),
    );
    const labels: LabelEntry[] = [];
    for (const el of elements) {
      const id = el.dataset.solarLabel as BodyId | undefined;
      if (id && this.nodes.has(id)) labels.push({ id, el, visible: false });
    }
    this.labels = labels;
  }

  /* ----------------------------- camera ------------------------------ */

  private overviewDirection(): THREE.Vector3 {
    const aspect = this.width / Math.max(1, this.height);
    return aspect < 0.95 ? MOBILE_OVERVIEW_DIR : OVERVIEW_DIR;
  }

  private getOverviewDistance(): number {
    const aspect = Math.max(this.width / Math.max(1, this.height), 0.42);
    const tanHalf = Math.tan((this.camera.fov * DEG) / 2);
    // Landscape screens must fit the full 61-unit orbit radius across the view;
    // portrait screens frame the system by the banner and dock instead.
    const fitWidth = aspect >= 1 ? (this.width < 760 ? 50 : 57) / (tanHalf * aspect) : 0;
    return THREE.MathUtils.clamp(Math.max(86, fitWidth), 86, 120);
  }

  private resetToInitialView(): void {
    const distance = this.getOverviewDistance();
    const startDistance = this.reducedMotion ? distance : distance * 1.16;
    this.controls.target.set(0, 0, 0);
    this.camera.position.copy(this.overviewDirection()).multiplyScalar(startDistance);
    this.camera.lookAt(0, 0, 0);
    this.controls.update();
    this.focusId = null;
    this.approach = {
      active: true,
      dirMode: "keep",
      endAt: this.wallTime + (this.reducedMotion ? 0.3 : 2.9),
    };
  }

  private allowedMinDistance(): number {
    if (!this.focusId) return 8.8;
    const node = this.nodes.get(this.focusId);
    return Math.max(HARD_MIN_DISTANCE, node ? node.data.scene.minViewDistance : HARD_MIN_DISTANCE);
  }

  private getLitViewDir(node: BodyNode, out: THREE.Vector3): THREE.Vector3 {
    const p = node.worldPos;
    _v3.set(p.x, 0, p.z);
    if (_v3.lengthSq() < 1e-6) _v3.set(0, 0, 1);
    _v3.normalize();
    const side = SIDES[node.data.id] ?? 1;
    // Stand beyond the planet from the Sun and a little to one side, so the
    // sunward face is the one we see.
    const hx = -_v3.x * 0.72 - _v3.z * 0.6 * side;
    const hz = -_v3.z * 0.72 + _v3.x * 0.6 * side;

    // Measure elevation from the body's own equator, not the ecliptic. This is
    // what keeps Saturn's rings open: the camera is always ~25–33° above the
    // ring plane, never accidentally edge-on, whatever its azimuth.
    const tilt = node.data.scene.axialTilt * DEG;
    const equatorFacing = Math.cos(tilt) > 0.5;
    const upX = equatorFacing ? -Math.sin(tilt) : 0;
    const upY = equatorFacing ? Math.cos(tilt) : 1;
    const elevation = node.data.scene.rings ? 0.62 : 0.46;

    out.set(hx + upX * elevation, upY * elevation, hz);
    return out.normalize();
  }

  private updateCamera(dt: number): void {
    const focus = this.focusId ? this.nodes.get(this.focusId) : undefined;
    const targetPos = focus ? focus.worldPos : ORIGIN;

    // Glide the orbit target to the chosen world (or home for the overview)
    // and carry the camera along so the relative viewing angle is preserved.
    const follow = 1 - Math.exp(-dt * (focus ? 4.4 : 2.7));
    const dx = (targetPos.x - this.controls.target.x) * follow;
    const dy = (targetPos.y - this.controls.target.y) * follow;
    const dz = (targetPos.z - this.controls.target.z) * follow;
    this.controls.target.x += dx;
    this.controls.target.y += dy;
    this.controls.target.z += dz;
    this.camera.position.x += dx;
    this.camera.position.y += dy;
    this.camera.position.z += dz;

    if (this.approach.active) {
      _v1.copy(this.camera.position).sub(this.controls.target);
      let distance = _v1.length();
      if (distance < 1e-4) {
        _v1.copy(this.overviewDirection());
        distance = 1;
      }
      _v1.divideScalar(distance);

      const ease = 1 - Math.exp(-dt * 3.1);
      if (this.approach.dirMode === "sun") {
        _v1.lerp(SUN_VIEW_DIR, ease * 0.9).normalize();
      } else if (this.approach.dirMode === "lit" && focus) {
        this.getLitViewDir(focus, _v2);
        _v1.lerp(_v2, ease * 0.9).normalize();
      } else {
        // "keep" is only ever used for the overview: settle on a consistent
        // three-quarter angle so every return home frames the whole family.
        _v1.lerp(this.overviewDirection(), ease * 0.85).normalize();
      }

      const targetDistance = focus ? this.getFocusDistance(focus) : this.getOverviewDistance();
      distance += (targetDistance - distance) * ease;
      this.camera.position.copy(this.controls.target).addScaledVector(_v1, distance);

      const targetSettled = _v2.copy(targetPos).sub(this.controls.target).length() < 0.08;
      if (
        this.wallTime >= this.approach.endAt ||
        (Math.abs(distance - targetDistance) < 0.05 && targetSettled)
      ) {
        this.approach.active = false;
      }
    }

    this.controls.update();

    // A soft lower bound keeps the camera out of the Sun and other worlds even
    // while the scene is still easing between focus targets.
    _v1.copy(this.camera.position).sub(this.controls.target);
    let distance = _v1.length();
    const minimum = this.allowedMinDistance();
    if (distance > 1e-4 && distance < minimum) {
      const eased = distance + (minimum - distance) * (1 - Math.exp(-dt * 6));
      this.camera.position.copy(this.controls.target).addScaledVector(_v1, eased / distance);
      distance = eased;
    }

    // Pulling back once the whole system is already framed is the gesture to
    // reveal the Milky Way. Measuring the camera distance frame by frame (not
    // raw wheel deltas) makes this work with a mouse wheel, a trackpad and a
    // two-finger pinch alike. Everything below the pull-back line just resets.
    const travel = distance - this.lastDistance;
    this.lastDistance = distance;
    const pullBackLine = this.getOverviewDistance() * 1.08;
    if (this.focusId || this.approach.active || distance < pullBackLine || travel <= 0) {
      this.zoomOutTravel = 0;
      return;
    }
    this.zoomOutTravel += travel;
    if (this.zoomOutTravel > 4) {
      this.zoomOutTravel = 0;
      this.callbacks.onZoomOutEdge?.();
    }
  }

  private updateViewInset(dt: number): void {
    const ease = 1 - Math.exp(-dt * 6.2);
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
    } else if (this.width > 1 && this.height > 1) {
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

  /* ---------------------------- animation ---------------------------- */

  private updateBodies(simulationTime: number, ambientTime = simulationTime): void {
    for (const node of this.nodes.values()) {
      const data = node.data;
      if (data.id === "sun") {
        node.worldPos.set(0, 0, 0);
        node.mesh.rotation.y = simulationTime * 0.028;
        continue;
      }

      const spec = data.scene;
      const theta = spec.startAngle + simulationTime * node.angularSpeed;
      node.anchor.position.set(
        Math.cos(theta) * spec.orbitRadius,
        0,
        -Math.sin(theta) * spec.orbitRadius,
      );
      node.mesh.rotation.y = simulationTime * spec.spin;
      if (node.clouds) node.clouds.rotation.y = simulationTime * spec.spin * 1.08 + 0.35;
      for (const moon of node.moons) {
        moon.pivot.rotation.y = moon.phase + simulationTime * moon.speed;
      }
      node.anchor.getWorldPosition(node.worldPos);
      const ringMaterial = this.ringMaterials.get(node.data.id);
      if (ringMaterial) {
        (ringMaterial.uniforms.uPlanetCenter.value as THREE.Vector3).copy(node.worldPos);
      }
    }

    this.sunMaterial.uniforms.uTime.value = ambientTime;
    this.sunMesh.rotation.x = Math.sin(ambientTime * 0.012) * 0.05;

    // The wide corona stays warm and generous in wide shots, but thins out when
    // the camera is among the planets so close-ups do not sit in an orange fog.
    const cameraDistance = this.camera.position.length();
    const nearFactor = THREE.MathUtils.smoothstep(cameraDistance, 24, 92);
    for (const glow of this.sunGlows) {
      const pulse = 1 + 0.022 * Math.sin(ambientTime * 0.75 + glow.baseScale);
      const presence = glow.core ? 0.78 + 0.22 * nearFactor : 0.06 + 0.94 * nearFactor;
      glow.sprite.scale.setScalar(glow.baseScale * pulse * (glow.core ? 1 : 0.92 + 0.08 * nearFactor));
      (glow.sprite.material as THREE.SpriteMaterial).opacity =
        glow.baseOpacity *
        presence *
        (0.94 + 0.08 * Math.sin(ambientTime * 0.9 + glow.baseScale * 0.2));
    }

    // Ambient sky motion stays gentle even when orbital time is paused or sped up.
    this.starMaterial.uniforms.uTime.value = ambientTime;
    this.stars.rotation.y = ambientTime * 0.0032;
    this.stars.rotation.x = Math.sin(ambientTime * 0.02) * 0.006;
    this.sky.rotation.y = ambientTime * 0.0008;
    this.galaxyBandMaterial.opacity = 0.98 + 0.02 * Math.sin(ambientTime * 0.18);
    this.belt.rotation.y = 0.2 + simulationTime * 0.028;
  }

  private updateOrbitHighlight(): void {
    for (const node of this.nodes.values()) {
      if (!node.orbitLine) continue;
      const material = node.orbitLine.material as THREE.LineBasicMaterial;
      const active = node.data.id === this.focusId;
      material.opacity = active ? 0.62 : 0.18;
      material.color.set(active ? node.data.accent : ORBIT_BASE_COLOR);
    }
  }

  /* ----------------------------- labels ------------------------------ */

  /**
   * True when the line of sight from the camera to `position` passes through
   * the Sun's disc. Uses its own scratch vectors so callers can keep their
   * projected coordinates intact.
   */
  private isPointOccludedBySun(position: THREE.Vector3): boolean {
    const dir = _occlusionA.copy(position).sub(this.camera.position);
    const distance = dir.length();
    if (distance < 1e-4) return false;
    dir.divideScalar(distance);
    const toSun = _occlusionB.copy(this.camera.position).negate();
    const along = dir.dot(toSun);
    if (along < 0 || along > distance) return false;
    const perpendicularSq = toSun.lengthSq() - along * along;
    const sunRadius = BODIES[0].scene.radius;
    return perpendicularSq < sunRadius * sunRadius * 1.12;
  }

  private updateLabels(): void {
    if (this.labels.length === 0) return;
    const focal =
      this.height / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));

    for (const entry of this.labels) {
      const node = this.nodes.get(entry.id);
      if (!node) continue;

      _v1.copy(node.worldPos).project(this.camera);
      const onScreen =
        _v1.z <= 1 &&
        _v1.x > -1.08 &&
        _v1.x < 1.08 &&
        _v1.y > -1.08 &&
        _v1.y < 1.08;
      const visible =
        onScreen &&
        (entry.id === "sun" || !this.isPointOccludedBySun(node.worldPos));

      if (!visible) {
        if (entry.visible) {
          entry.visible = false;
          entry.el.style.opacity = "0";
          entry.el.style.visibility = "hidden";
        }
        continue;
      }

      const x = (_v1.x * 0.5 + 0.5) * this.width;
      const y = (-_v1.y * 0.5 + 0.5) * this.height;
      const distance = Math.max(0.001, this.camera.position.distanceTo(node.worldPos));
      const ringBoost = node.data.scene.rings ? 1.9 : 1;
      const radiusPx = Math.min(2000, (node.data.scene.radius * ringBoost * focal) / distance);
      // The anchor is the label's bottom-centre. It rides just above the top of
      // the projected disc, clamped inside the frame: near the edges labels slide
      // inward, and in close-ups they settle under the header instead of leaving.
      const margin = Math.min(64, this.width * 0.09);
      const safeTop = 66;
      const safeBottom = Math.max(safeTop, this.height - 110);
      const labelX = THREE.MathUtils.clamp(x, margin, Math.max(margin, this.width - margin));
      const labelY = THREE.MathUtils.clamp(y - radiusPx - 9, safeTop, safeBottom);
      entry.el.style.transform = `translate3d(${labelX.toFixed(1)}px, ${labelY.toFixed(1)}px, 0)`;
      if (!entry.visible) {
        entry.visible = true;
        entry.el.style.opacity = "1";
        entry.el.style.visibility = "visible";
      }
    }
  }

  /* ----------------------------- picking ----------------------------- */

  private pick(clientX: number, clientY: number): BodyId | null {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const focal = rect.height / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const minTarget = this.compact ? 24 : 13;

    let bestId: BodyId | null = null;
    let bestScore = Infinity;
    let bestDepth = Infinity;

    for (const node of this.nodes.values()) {
      const position = node.worldPos;
      const depth = position.distanceTo(this.camera.position);
      if (depth < 0.01) continue;
      _v1.copy(position).project(this.camera);
      if (_v1.z > 1) continue;

      const sx = (_v1.x * 0.5 + 0.5) * rect.width;
      const sy = (-_v1.y * 0.5 + 0.5) * rect.height;
      const ringBoost = node.data.scene.rings ? 1.9 : 1;
      const radius = (node.data.scene.radius * ringBoost * focal) / depth;
      const threshold = radius + Math.max(minTarget, 5);
      const offset = Math.hypot(px - sx, py - sy);
      if (offset > threshold) continue;

      // Bodies hidden behind the Sun should not steal taps from it.
      if (node.data.id !== "sun" && this.isPointOccludedBySun(position)) continue;

      const score = offset / threshold;
      if (score < bestScore - 1e-4 || (Math.abs(score - bestScore) < 1e-3 && depth < bestDepth)) {
        bestId = node.data.id;
        bestScore = score;
        bestDepth = depth;
      }
    }
    return bestId;
  }

  private updateHover(now: number): void {
    if (!this.pointer.inside || this.pointer.down) return;
    if (now - this.lastHoverTime < 55) return;
    this.lastHoverTime = now;
    const hit = this.pick(this.pointer.x, this.pointer.y);
    if (hit !== this.hovered) {
      this.hovered = hit;
      this.canvas.style.cursor = hit ? "pointer" : "grab";
    }
  }

  /* --------------------------- input events -------------------------- */

  private onControlStart = (): void => {
    // Any manual orbit or zoom takes precedence over an automatic approach.
    this.approach.active = false;
    this.userInteracted = true;
    if (this.activePointers.size > 0) this.canvas.style.cursor = "grabbing";
  };

  private onControlEnd = (): void => {
    if (!this.pointer.down) this.canvas.style.cursor = this.hovered ? "pointer" : "grab";
  };

  private onPointerDown = (event: PointerEvent): void => {
    this.pointer.x = event.clientX;
    this.pointer.y = event.clientY;
    this.activePointers.add(event.pointerId);

    if (this.activePointers.size > 1) {
      // Pinch gestures never count as clicks.
      this.pointer.moved = true;
      this.pointer.downId = -1;
    } else {
      this.pointer.down = true;
      this.pointer.moved = false;
      this.pointer.downId = event.pointerId;
      this.pointer.downX = event.clientX;
      this.pointer.downY = event.clientY;
      this.pointer.downTime = performance.now();
    }

    if (event.pointerType === "mouse") {
      this.pointer.inside = true;
    }
    this.canvas.style.cursor = "grabbing";
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === "mouse") {
      this.pointer.x = event.clientX;
      this.pointer.y = event.clientY;
      this.pointer.inside = true;
    }
    if (this.activePointers.has(event.pointerId) && !this.pointer.moved) {
      const dx = event.clientX - this.pointer.downX;
      const dy = event.clientY - this.pointer.downY;
      if (Math.hypot(dx, dy) > 7) this.pointer.moved = true;
    }
  };

  private onPointerUp = (event: PointerEvent): void => {
    const wasClickCandidate =
      this.pointer.downId === event.pointerId &&
      !this.pointer.moved &&
      performance.now() - this.pointer.downTime < 700;

    this.activePointers.delete(event.pointerId);
    if (this.pointer.downId === event.pointerId) this.pointer.downId = -1;

    if (wasClickCandidate) {
      const id = this.pick(event.clientX, event.clientY);
      if (id) this.callbacks.onSelect(id);
    }

    if (this.activePointers.size === 0) {
      this.pointer.down = false;
      this.pointer.moved = false;
      if (event.pointerType !== "mouse") this.pointer.inside = false;
      this.canvas.style.cursor = this.hovered ? "pointer" : "grab";
    }
  };

  private onPointerCancel = (event: PointerEvent): void => {
    this.activePointers.delete(event.pointerId);
    if (this.pointer.downId === event.pointerId) this.pointer.downId = -1;
    if (this.activePointers.size === 0) {
      this.pointer.down = false;
      this.pointer.moved = false;
      this.canvas.style.cursor = "grab";
    }
  };

  private onPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType === "mouse" && !this.pointer.down) {
      this.pointer.inside = false;
      this.hovered = null;
      this.canvas.style.cursor = "grab";
    }
  };

  /* ----------------------------- sizing ------------------------------ */

  private computeDpr(): number {
    const device = window.devicePixelRatio || 1;
    const cap = this.compact ? 1.5 : 2;
    const maxPixels = this.compact ? 1.7e6 : 4.0e6;
    const adaptive = Math.sqrt(maxPixels / Math.max(1, this.width * this.height));
    const floor = this.compact ? 0.85 : 0.72;
    return Math.max(floor, Math.min(device, cap, adaptive));
  }

  private applyDpr(value: number): void {
    this.dpr = value;
    this.renderer.setPixelRatio(value);
    this.renderer.setSize(this.width, this.height, false);
    if (this.starMaterial) {
      (this.starMaterial.uniforms.uPixelRatio as { value: number }).value = value;
    }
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
    }
    this.perfAccum = 0;
    this.perfFrames = 0;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private onWindowResize = (): void => {
    this.resize();
  };

  private adaptQuality(rawDt: number): void {
    if (this.frame < 100 || rawDt <= 0 || rawDt > 0.2) return;
    this.perfAccum += rawDt;
    this.perfFrames += 1;
    if (this.perfAccum < 1.6) return;

    const average = this.perfAccum / Math.max(1, this.perfFrames);
    this.perfAccum = 0;
    this.perfFrames = 0;
    if (average <= 1 / 46 || this.perfReductions >= 3) return;

    const floor = this.compact ? 0.85 : 0.72;
    const next = Math.max(floor, this.dpr - 0.16);
    if (next >= this.dpr - 0.01) return;
    this.perfReductions += 1;
    this.applyDpr(next);
  }

  /* ------------------------------ frame ------------------------------ */

  private tick = (): void => {
    if (this.tornDown || !this.active) return;

    const rawDt = this.clock.getDelta();
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    this.wallTime += dt;
    this.simTime += dt * this.timeScale;
    this.frame += 1;

    const visualTime = this.wallTime * (this.reducedMotion ? 0.4 : 1);
    this.updateBodies(this.simTime, visualTime);
    this.updateCamera(dt);

    if (this.frame % this.shadowInterval === 0 || this.frame <= 2) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.updateViewInset(dt);

    // Keep the soft fill on the camera side of whatever is being looked at,
    // raised a little so it models the terminator instead of flattening it.
    this.fillLight.position.copy(this.camera.position).add(_v2.set(0, 14, 0));
    this.fillLight.target.position.copy(this.controls.target);

    this.camera.updateMatrixWorld();
    this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();

    this.updateLabels();
    this.updateHover(performance.now());

    this.renderer.render(this.scene, this.camera);
    this.adaptQuality(rawDt);

    if (!this.readyFired) {
      this.readyFired = true;
      this.callbacks.onReady();
    }
  };

  private disposeMaterial(material: THREE.Material): void {
    const record = material as unknown as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      const value = record[key];
      if (value && (value as THREE.Texture).isTexture) (value as THREE.Texture).dispose();
    }
    material.dispose();
  }

  /** Exposed for diagnostics: whether the scene has finished its first frame. */
  get hasRenderedOnce(): boolean {
    return this.readyFired;
  }

  /** Exposed for diagnostics: whether the user has moved the camera manually. */
  get hasUserInteracted(): boolean {
    return this.userInteracted;
  }
}
