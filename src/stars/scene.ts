import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { ExoPlanet, StarSystem } from "./data";

/* ------------------------------------------------------------------ */
/*  Constants and helpers                                              */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const FOV_DEG = 40;
const MAX_DISTANCE = 380;
const MIN_DISTANCE = 3.2;
const ORBIT_MIN_KLY = 2.7;
const ORBIT_MAX_KLY = 16;
const SINGLE_ORBIT = 9;

const OVERVIEW_DIR = new THREE.Vector3(0.2, 0.62, 0.76).normalize();

const clamp = (value: number, min: number, max: number) =>
  value < min ? min : value > max ? max : value;

function hashString(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Approximate colour of a star's photosphere from its effective temperature. */
function temperatureColor(kelvin: number): THREE.Color {
  const stops: Array<[number, [number, number, number]]> = [
    [2400, [1.0, 0.4, 0.2]],
    [3200, [1.0, 0.54, 0.3]],
    [4000, [1.0, 0.69, 0.44]],
    [5000, [1.0, 0.82, 0.62]],
    [5800, [1.0, 0.93, 0.82]],
    [7000, [0.94, 0.95, 1.0]],
    [9000, [0.8, 0.87, 1.0]],
  ];
  if (kelvin <= stops[0][0]) return new THREE.Color(...stops[0][1]);
  for (let i = 1; i < stops.length; i++) {
    const [at, upper] = stops[i];
    const [prevAt, lower] = stops[i - 1];
    if (kelvin <= at) {
      const t = (kelvin - prevAt) / (at - prevAt);
      return new THREE.Color(
        lower[0] + (upper[0] - lower[0]) * t,
        lower[1] + (upper[1] - lower[1]) * t,
        lower[2] + (upper[2] - lower[2]) * t,
      );
    }
  }
  return new THREE.Color(...stops[stops.length - 1][1]);
}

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

/* ------------------------------------------------------------------ */
/*  Shaders                                                            */
/* ------------------------------------------------------------------ */

const STAR_VERTEX = /* glsl */ `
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

const STAR_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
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
      p = p * 2.07 + vec3(1.7, 9.2, 3.4);
      a *= 0.5;
    }
    return f;
  }

  void main() {
    vec3 p = normalize(vObj);
    float slow = uTime * 0.04;
    float n1 = fbm(p * 3.1 + vec3(0.0, slow, slow * 0.7));
    float n2 = fbm(p * 8.5 + vec3(-slow, 0.0, slow * 1.3));
    float heat = clamp(n1 * 0.72 + n2 * 0.4, 0.0, 1.0);
    vec3 core = uColor * 0.62 + vec3(0.1, 0.07, 0.04);
    vec3 hot = uColor * 1.15 + vec3(0.16, 0.13, 0.08);
    vec3 col = mix(core, hot, smoothstep(0.24, 0.78, heat));
    float fresnel = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0), 2.6);
    col += uColor * fresnel * 0.9;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface StarSceneCallbacks {
  onSelectBody: (key: string) => void;
}

export interface StarSceneOptions {
  container: HTMLElement;
  labelRoot: HTMLElement;
  system: StarSystem;
  callbacks: StarSceneCallbacks;
}

interface PlanetNode {
  data: ExoPlanet;
  orbitGroup: THREE.Group;
  mesh: THREE.Mesh;
  orbitRadius: number;
  displayRadius: number;
  speed: number;
  phase: number;
  spin: number;
}

interface LabelEntry {
  key: string;
  el: HTMLElement;
  button: HTMLElement;
  isStar: boolean;
  worldPos: THREE.Vector3;
  radius: number;
  visible: boolean;
}

/* ------------------------------------------------------------------ */
/*  One star, its worlds, and the space around them                    */
/* ------------------------------------------------------------------ */

export class StarScene {
  private readonly container: HTMLElement;
  private readonly labelRoot: HTMLElement;
  private readonly system: StarSystem;
  private readonly callbacks: StarSceneCallbacks;

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly clock = new FrameTimer();
  private readonly abort = new AbortController();

  private readonly planetNodes: PlanetNode[] = [];
  private readonly labels: LabelEntry[] = [];
  /** Whether a habitable-zone band was drawn for this system. */
  showsHabitableZone = false;
  private readonly labelByKey = new Map<string, LabelEntry>();
  private readonly textures: THREE.Texture[] = [];
  private readonly activePointers = new Set<number>();
  private starMaterial!: THREE.ShaderMaterial;
  private starGlows: Array<{ sprite: THREE.Sprite; baseOpacity: number; pulse: number; baseScale: number }> = [];
  private starRadius = 1;
  private extent = 12;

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

  private readonly approach = { active: false, endAt: 0 };
  private fitDistance = 40;

  private pointerDown:
    | { id: number; x: number; y: number; time: number; moved: boolean }
    | null = null;

  private perfAccum = 0;
  private perfFrames = 0;
  private perfReductions = 0;

  private resizeObserver?: ResizeObserver;

  constructor(options: StarSceneOptions) {
    this.container = options.container;
    this.labelRoot = options.labelRoot;
    this.system = options.system;
    this.callbacks = options.callbacks;

    const coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 760;
    const cores = navigator.hardwareConcurrency ?? 8;
    this.compact = coarse || cores <= 4;
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    this.canvas = document.createElement("canvas");
    this.canvas.className = "star-canvas";
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute(
      "aria-label",
      `Interactive model of the ${this.system.name} planetary system. Select a planet from its label or from the list in the panel.`,
    );
    this.canvas.style.cursor = "grab";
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

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setClearColor(0x02030a, 1);

    this.camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 0.1, 2400);
    this.camera.position.copy(OVERVIEW_DIR).multiplyScalar(60);
    this.camera.lookAt(0, 0, 0);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.8;
    this.controls.minDistance = MIN_DISTANCE;
    this.controls.maxDistance = MAX_DISTANCE;
    this.controls.minPolarAngle = 0.1;
    this.controls.maxPolarAngle = Math.PI - 0.1;
    this.controls.target.set(0, 0, 0);

    this.buildSystem();
    this.collectLabels();

    this.controls.addEventListener("start", this.onControlStart);
    this.canvas.addEventListener("pointerdown", this.onPointerDown, { signal: this.abort.signal });
    this.canvas.addEventListener("pointermove", this.onPointerMove, { signal: this.abort.signal });
    this.canvas.addEventListener("pointerup", this.onPointerUp, { signal: this.abort.signal });
    this.canvas.addEventListener("pointercancel", this.onPointerCancel, { signal: this.abort.signal });
    this.canvas.addEventListener("pointerleave", this.onPointerLeave, { signal: this.abort.signal });

    window.addEventListener("resize", this.onWindowResize, { signal: this.abort.signal });
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }

    this.resize();
    this.snapToFit();
    this.setActive(true);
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

  setViewInset(x: number, y: number, freeW = 0, freeH = 0): void {
    this.insetTarget.set(Math.max(0, x), Math.max(0, y));
    this.freeExtent.set(Math.max(0, freeW), Math.max(0, freeH));
    const fit = this.getFitDistance();
    const distance = this.camera.position.distanceTo(this.controls.target);
    // Only re-frame automatically while the user has not zoomed away from our
    // fitted distance; after that, their chosen zoom wins.
    if (Math.abs(distance - this.fitDistance) < this.fitDistance * 0.08) {
      this.fitDistance = fit;
      this.startApproach();
    }
  }

  resetOverview(): void {
    if (this.tornDown) return;
    this.controls.target.set(0, 0, 0);
    this.fitDistance = this.getFitDistance();
    if (this.reducedMotion) {
      this.snapToFit();
      return;
    }
    this.controls.enabled = false;
    this.startApproach();
  }

  dispose(): void {
    if (this.tornDown) return;
    this.tornDown = true;
    this.active = false;
    this.renderer.setAnimationLoop(null);
    this.abort.abort();
    this.resizeObserver?.disconnect();
    this.controls.removeEventListener("start", this.onControlStart);
    this.controls.dispose();

    this.scene.traverse((object) => {
      const record = object as THREE.Mesh & {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      if (record.geometry) record.geometry.dispose();
      const material = record.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else if (material) item_dispose(material);
    });
    for (const texture of this.textures) texture.dispose();
    this.textures.length = 0;
    this.labels.length = 0;
    this.labelByKey.clear();
    this.starGlows = [];

    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  /* ----------------------------- building ---------------------------- */

  private buildSystem(): void {
    const system = this.system;
    const compact = this.compact;
    const starR = clamp(1.28 * Math.pow(system.starRadiusSun, 0.42), 0.55, 2.2);
    this.starRadius = starR;

    const planets = system.planets;
    const count = planets.length;
    const au = planets.map((planet) => planet.semiMajorAxisAU);
    const logMin = Math.log(Math.min(...au));
    const logSpan = Math.max(1e-6, Math.log(Math.max(...au)) - logMin);
    const mapAu = (value: number): number => {
      if (count <= 1) return (SINGLE_ORBIT * value) / (planets[0]?.semiMajorAxisAU ?? 1);
      return ORBIT_MIN_KLY + (ORBIT_MAX_KLY - ORBIT_MIN_KLY) * ((Math.log(value) - logMin) / logSpan);
    };
    this.extent = (count > 1 ? ORBIT_MAX_KLY : SINGLE_ORBIT) + 1.2;

    const starColor = temperatureColor(system.starTempK);
    const rng = seededRandom(hashString(system.id));

    /* Faint field of background stars. */
    const starPositions = new Float32Array(720 * 3);
    for (let i = 0; i < 720; i++) {
      const z = rng() * 2 - 1;
      const phi = rng() * TAU;
      const s = Math.sqrt(Math.max(0, 1 - z * z));
      const radius = 420 + rng() * 320;
      starPositions[i * 3] = Math.cos(phi) * s * radius;
      starPositions[i * 3 + 1] = z * radius;
      starPositions[i * 3 + 2] = Math.sin(phi) * s * radius;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const starPoints = new THREE.Points(
      starGeometry,
      new THREE.PointsMaterial({
        color: 0xc9d6ff,
        size: compact ? 1.3 : 1.6,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      }),
    );
    starPoints.frustumCulled = false;
    this.scene.add(starPoints);

    /* The star itself: shader sphere plus two soft additive corona sprites. */
    this.starMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: starColor } },
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      toneMapped: false,
    });
    const star = new THREE.Mesh(
      new THREE.SphereGeometry(starR, compact ? 40 : 56, compact ? 28 : 40),
      this.starMaterial,
    );
    star.frustumCulled = false;
    this.scene.add(star);

    const glowTexture = this.makeGlowTexture();
    const addGlow = (scale: number, opacity: number, color: THREE.Color, pulse: number) => {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTexture,
          color,
          opacity,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        }),
      );
      sprite.scale.set(scale, scale, 1);
      sprite.renderOrder = 1;
      this.scene.add(sprite);
      this.starGlows.push({ sprite, baseOpacity: opacity, pulse, baseScale: scale });
    };
    addGlow(starR * 5.4, 0.8, starColor, 0.03);
    addGlow(starR * 15, 0.2, starColor.clone().lerp(new THREE.Color("#ffb070"), 0.4), 0.02);

    /* Light: the star is the only source, as in the orrery. */
    const light = new THREE.PointLight(starColor, 2.15, 0, 0);
    light.position.set(0, 0, 0);
    this.scene.add(light);
    this.scene.add(new THREE.HemisphereLight(0x8496ff, 0x1c130d, 0.26));
    this.scene.add(new THREE.AmbientLight(0x5a668c, 0.14));

    /* Habitable zone, estimated from the star's luminosity (Kopparapu-style
       conservative limits on instellation, in AU). */
    const luminosity = system.starRadiusSun ** 2 * (system.starTempK / 5772) ** 4;
    const hzInner = mapAu(Math.sqrt(luminosity / 1.1));
    const hzOuter = mapAu(Math.sqrt(luminosity / 0.53));
    const hzA = clamp(hzInner, starR * 1.4, this.extent * 2.2);
    const hzB = clamp(hzOuter, starR * 1.4, this.extent * 2.2);
    if (hzB - hzA > 0.18 && hzA < this.extent * 1.5) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(hzA, hzB, compact ? 80 : 120, 1),
        new THREE.MeshBasicMaterial({
          color: 0x6fe0ad,
          transparent: true,
          opacity: 0.11,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: false,
          // Additive so the band reads as a soft green wash of light rather
          // than a grey washer once tone mapping is applied.
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 0;
      this.scene.add(ring);
      this.showsHabitableZone = true;
    }

    const orbitMaterial = new THREE.LineBasicMaterial({
      color: 0x9fb0d0,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      alphaToCoverage: true,
    });
    const planetGeometry = new THREE.SphereGeometry(
      1,
      compact ? 24 : 36,
      compact ? 16 : 24,
    );

    planets.forEach((planet, index) => {
      const orbitRadius = Math.max(mapAu(planet.semiMajorAxisAU), starR * 1.9);
      // Where a radius has not been measured, estimate a display size from the
      // mass (or a small default). The panel reports it honestly as unmeasured.
      const radiusEq =
        planet.radiusEarth ??
        (planet.massEarth === null
          ? 1.2
          : planet.massEarth < 3
            ? 0.95
            : planet.massEarth < 25
              ? 2.2
              : planet.massEarth < 100
                ? 5
                : 11 * Math.cbrt(planet.massEarth / 317.83));
      const displayRadius = clamp(0.26 * Math.sqrt(radiusEq), 0.14, 0.95);

      const orbitGroup = new THREE.Group();
      const tiltZ = (((rng() + index * 0.37) % 1) - 0.5) * 3.4 * DEG;
      const tiltX = (((rng() + index * 0.61) % 1) - 0.5) * 2.6 * DEG;
      orbitGroup.rotation.set(tiltX, 0, tiltZ);
      this.scene.add(orbitGroup);

      const segments = compact ? 96 : 144;
      const points = new Float32Array((segments + 1) * 3);
      for (let i = 0; i <= segments; i++) {
        const angle = (i / segments) * TAU;
        points[i * 3] = Math.cos(angle) * orbitRadius;
        points[i * 3 + 1] = 0;
        points[i * 3 + 2] = -Math.sin(angle) * orbitRadius;
      }
      const orbitGeometry = new THREE.BufferGeometry();
      orbitGeometry.setAttribute("position", new THREE.BufferAttribute(points, 3));
      const line = new THREE.LineLoop(orbitGeometry, orbitMaterial);
      line.renderOrder = 1;
      orbitGroup.add(line);

      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(planet.color),
        roughness: 0.82,
        metalness: 0,
      });
      const mesh = new THREE.Mesh(planetGeometry, material);
      mesh.scale.setScalar(displayRadius);
      orbitGroup.add(mesh);

      // A faint coloured halo gives these distant worlds some presence without
      // pretending to show structure that no telescope has resolved.
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTexture,
          color: new THREE.Color(planet.color),
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        }),
      );
      halo.scale.setScalar(5.4);
      halo.renderOrder = 2;
      mesh.add(halo);

      const periodSeconds = clamp(0.8 * Math.pow(planet.periodDays, 0.6), 1.3, 14);
      const node: PlanetNode = {
        data: planet,
        orbitGroup,
        mesh,
        orbitRadius,
        displayRadius,
        speed: TAU / periodSeconds,
        phase: rng() * TAU,
        spin: (0.16 + rng() * 0.22) * (index % 2 === 0 ? 1 : -1),
      };
      this.planetNodes.push(node);
    });
  }

  private makeGlowTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, "rgba(255,255,255,0.98)");
      g.addColorStop(0.14, "rgba(255,248,236,0.66)");
      g.addColorStop(0.38, "rgba(255,226,196,0.2)");
      g.addColorStop(0.7, "rgba(255,200,160,0.05)");
      g.addColorStop(1, "rgba(255,190,150,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    this.textures.push(texture);
    return texture;
  }

  private collectLabels(): void {
    const nodes = Array.from(
      this.labelRoot.querySelectorAll<HTMLElement>("[data-star-label]"),
    );
    for (const el of nodes) {
      const key = el.dataset.starLabel ?? "star";
      const button = el.querySelector<HTMLElement>(".star-label") ?? el;
      const isStar = key === "star";
      const node = isStar ? null : this.planetNodes.find((item) => item.data.id === key);
      if (!isStar && !node) continue;
      const entry: LabelEntry = {
        key,
        el,
        button,
        isStar,
        worldPos: new THREE.Vector3(),
        radius: isStar ? this.starRadius : node?.displayRadius ?? 0.1,
        visible: false,
      };
      this.labels.push(entry);
      this.labelByKey.set(key, entry);
    }
  }

  /* ------------------------------ camera ----------------------------- */

  private getFitDistance(): number {
    const focal = this.height / 2 / Math.tan((FOV_DEG * DEG) / 2);
    const hasFree = this.freeExtent.x > 4 && this.freeExtent.y > 4;
    const narrow = this.width / Math.max(1, this.height) < 0.95;
    const halfW = hasFree ? this.freeExtent.x : Math.max(80, this.width / 2 - (narrow ? 58 : 70));
    const halfH = hasFree ? this.freeExtent.y : Math.max(80, this.height / 2 - (narrow ? 78 : 84));
    // A tilted disc is foreshortened vertically. Fit both its full width and
    // its flattened height so the system fills the free area instead of
    // hugging only its middle.
    const direction = this.camera.position.clone().sub(this.controls.target).normalize();
    const sine = clamp(Math.abs(direction.y), 0.16, 1);
    const fit = Math.max(
      (this.extent * focal) / (halfW * 0.9),
      (this.extent * sine * focal) / (halfH * 0.9),
    );
    return clamp(fit, 14, MAX_DISTANCE);
  }

  private snapToFit(): void {
    this.controls.enabled = true;
    this.controls.target.set(0, 0, 0);
    this.fitDistance = this.getFitDistance();
    const direction = this.camera.position
      .clone()
      .sub(this.controls.target)
      .normalize();
    if (direction.lengthSq() < 0.5) direction.copy(OVERVIEW_DIR);
    this.camera.position.copy(this.controls.target).addScaledVector(direction, this.fitDistance);
    this.camera.lookAt(this.controls.target);
    this.controls.update();
    this.approach.active = false;
  }

  private startApproach(): void {
    this.controls.enabled = false;
    this.approach.active = true;
    this.approach.endAt = this.time + (this.reducedMotion ? 0.08 : 0.95);
  }

  private updateApproach(dt: number): void {
    const direction = this.camera.position.clone().sub(this.controls.target);
    let distance = direction.length();
    if (distance < 1e-4) {
      direction.copy(OVERVIEW_DIR);
      distance = 1;
    }
    direction.divideScalar(distance);
    const ease = 1 - Math.exp(-dt * 3.2);
    distance += (this.fitDistance - distance) * ease;
    this.camera.position.copy(this.controls.target).addScaledVector(direction, distance);
    this.camera.lookAt(this.controls.target);
    if (
      this.time >= this.approach.endAt ||
      Math.abs(distance - this.fitDistance) < Math.max(0.02, this.fitDistance * 0.0015)
    ) {
      this.approach.active = false;
      this.controls.enabled = true;
      this.controls.update();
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
    if (this.labels.length === 0) return;
    const focal = this.height / 2 / Math.tan((FOV_DEG * DEG) / 2);

    for (const node of this.planetNodes) {
      const entry = this.labelByKey.get(node.data.id);
      if (entry) node.mesh.getWorldPosition(entry.worldPos);
    }

    const starAnchor = _v1.copy(ORIGIN).project(this.camera);
    const starSx = (starAnchor.x * 0.5 + 0.5) * this.width;
    const starSy = (-starAnchor.y * 0.5 + 0.5) * this.height;
    const marginX = Math.min(70, this.width * 0.16);
    const topReserve = this.height < 700 ? 76 : 92;

    for (const entry of this.labels) {
      const position = entry.isStar ? _v2.set(0, 0, 0) : entry.worldPos;
      _v1.copy(position).project(this.camera);
      const px = (_v1.x * 0.5 + 0.5) * this.width;
      const py = (-_v1.y * 0.5 + 0.5) * this.height;
      const onScreen =
        _v1.z <= 1 && px > -60 && px < this.width + 60 && py > -60 && py < this.height + 60;
      if (!onScreen) {
        this.hideLabel(entry);
        continue;
      }

      const depth = Math.max(0.001, this.camera.position.distanceTo(position));
      const radiusPx = Math.min(1800, (entry.radius * focal) / depth);

      let labelX: number;
      let labelY: number;
      if (entry.isStar) {
        labelX = clamp(px, marginX, Math.max(marginX, this.width - marginX));
        labelY = clamp(py - radiusPx - 14, topReserve, this.height - 90);
      } else {
        // Place labels radially outward from the star, so worlds on opposite
        // sides of the system do not pile their tags on top of one another.
        let dx = px - starSx;
        let dy = py - starSy;
        const length = Math.hypot(dx, dy);
        if (length < 0.001) {
          dx = 0;
          dy = -1;
        } else {
          dx /= length;
          dy /= length;
        }
        labelX = clamp(
          px + dx * (radiusPx + 15),
          marginX,
          Math.max(marginX, this.width - marginX),
        );
        labelY = clamp(py + dy * (radiusPx + 15), topReserve, this.height - 46);
      }

      entry.el.style.transform = `translate3d(${labelX.toFixed(1)}px, ${labelY.toFixed(1)}px, 0)`;
      if (!entry.visible) {
        entry.visible = true;
        entry.el.style.opacity = "1";
        entry.el.style.visibility = "visible";
      }
    }
  }

  /* ------------------------------ picking ---------------------------- */

  private pick(clientX: number, clientY: number): string | null {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const focal = rect.height / 2 / Math.tan((FOV_DEG * DEG) / 2);
    const minTarget = this.compact ? 24 : 13;

    let bestKey: string | null = null;
    let bestScore = Infinity;
    let bestDepth = Infinity;

    const consider = (key: string, world: THREE.Vector3, radius: number) => {
      const depth = world.distanceTo(this.camera.position);
      if (depth < 0.01) return;
      _v1.copy(world).project(this.camera);
      if (_v1.z > 1) return;
      const sx = (_v1.x * 0.5 + 0.5) * rect.width;
      const sy = (-_v1.y * 0.5 + 0.5) * rect.height;
      const radiusPx = (radius * focal) / depth;
      const threshold = radiusPx + Math.max(minTarget, 5);
      const offset = Math.hypot(px - sx, py - sy);
      if (offset > threshold) return;
      const score = offset / threshold;
      if (score < bestScore - 1e-4 || (Math.abs(score - bestScore) < 1e-3 && depth < bestDepth)) {
        bestScore = score;
        bestDepth = depth;
        bestKey = key;
      }
    };

    consider("star", ORIGIN, this.starRadius);
    for (const entry of this.labels) {
      if (entry.isStar) continue;
      consider(entry.key, entry.worldPos, entry.radius);
    }
    return bestKey;
  }

  /* ------------------------------ events ----------------------------- */

  private onControlStart = (): void => {
    this.approach.active = false;
    this.controls.enabled = true;
  };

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
        this.activePointers.size === 0
      ) {
        const key = this.pick(event.clientX, event.clientY);
        if (key) this.callbacks.onSelectBody(key);
      }
    }
    this.canvas.style.cursor = "grab";
  };

  private onPointerCancel = (event: PointerEvent): void => {
    this.activePointers.delete(event.pointerId);
    this.pointerDown = null;
    this.canvas.style.cursor = "grab";
  };

  private onPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType === "mouse" && !this.pointerDown) {
      this.canvas.style.cursor = "grab";
    }
  };

  /* ------------------------------ sizing ----------------------------- */

  private computeDpr(): number {
    const device = window.devicePixelRatio || 1;
    const cap = this.compact ? 1.5 : 2.0;
    const maxPixels = this.compact ? 1.7e6 : 4.0e6;
    const adaptive = Math.sqrt(maxPixels / Math.max(1, this.width * this.height));
    return Math.max(0.8, Math.min(device, cap, adaptive));
  }

  private applyDpr(value: number): void {
    this.dpr = value;
    this.renderer.setPixelRatio(value);
    this.renderer.setSize(this.width, this.height, false);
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

    if (!first) {
      const fit = this.getFitDistance();
      const distance = this.camera.position.distanceTo(this.controls.target);
      if (Math.abs(distance - this.fitDistance) < this.fitDistance * 0.08) {
        this.fitDistance = fit;
        this.startApproach();
      }
    }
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

    const motion = this.reducedMotion ? 0.32 : 1;
    for (const node of this.planetNodes) {
      const angle = node.phase + this.time * node.speed * motion;
      node.mesh.position.set(
        Math.cos(angle) * node.orbitRadius,
        0,
        -Math.sin(angle) * node.orbitRadius,
      );
      node.mesh.rotation.y = this.time * node.spin * motion;
    }

    if (this.approach.active) {
      this.updateApproach(dt);
    } else {
      this.controls.update();
    }

    this.updateViewInset(dt);

    this.starMaterial.uniforms.uTime.value = this.time * motion;
    for (const glow of this.starGlows) {
      const pulse = 1 + glow.pulse * Math.sin(this.time * 0.7 + glow.baseScale);
      glow.sprite.scale.setScalar(glow.baseScale * pulse);
      (glow.sprite.material as THREE.SpriteMaterial).opacity = glow.baseOpacity * pulse;
    }

    this.camera.updateMatrixWorld();
    this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
    this.updateLabels();

    this.renderer.render(this.scene, this.camera);
    this.adaptQuality(rawDt);
  };
}

const ORIGIN = new THREE.Vector3(0, 0, 0);
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();

/** Small named helper keeps the dispose loop readable for bundlers. */
function item_dispose(material: THREE.Material): void {
  material.dispose();
}
