import * as THREE from "three";
import type { BodyId } from "./data";

/* ------------------------------------------------------------------ */
/*  Small deterministic toolkit                                        */
/* ------------------------------------------------------------------ */

type RGB = [number, number, number];
type Pixel = [number, number, number, number];
type Ctx = CanvasRenderingContext2D;

const TAU = Math.PI * 2;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

function gradient(stops: Array<[number, RGB]>, t: number): RGB {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [at, b] = stops[i];
    const [ap, a] = stops[i - 1];
    if (t <= at) return mix(a, b, (t - ap) / (at - ap));
  }
  return stops[stops.length - 1][1];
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

/* ------------------------------------------------------------------ */
/*  Cheap lattice value noise in 3D (seamless on a sphere)             */
/* ------------------------------------------------------------------ */

const PERM = new Uint8Array(512);
const RAND = new Float32Array(256);

(function seedNoise() {
  const rand = mulberry32(0x51f15e);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  for (let i = 0; i < 256; i++) RAND[i] = rand();
})();

function hash3(ix: number, iy: number, iz: number): number {
  return RAND[PERM[(PERM[(PERM[ix & 255] + iy) & 255] + iz) & 255]];
}

function noise3(x: number, y: number, z: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fy = y - y0;
  const fz = z - z0;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);

  const c000 = hash3(x0, y0, z0);
  const c100 = hash3(x0 + 1, y0, z0);
  const c010 = hash3(x0, y0 + 1, z0);
  const c110 = hash3(x0 + 1, y0 + 1, z0);
  const c001 = hash3(x0, y0, z0 + 1);
  const c101 = hash3(x0 + 1, y0, z0 + 1);
  const c011 = hash3(x0, y0 + 1, z0 + 1);
  const c111 = hash3(x0 + 1, y0 + 1, z0 + 1);

  const x00 = c000 + (c100 - c000) * u;
  const x10 = c010 + (c110 - c010) * u;
  const x01 = c001 + (c101 - c001) * u;
  const x11 = c011 + (c111 - c011) * u;
  const y0v = x00 + (x10 - x00) * v;
  const y1v = x01 + (x11 - x01) * v;
  return y0v + (y1v - y0v) * w;
}

function fbm(x: number, y: number, z: number, octaves = 4): number {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x, y, z);
    norm += amp;
    x = x * 2.03 + 13.7;
    y = y * 2.03 + 7.1;
    z = z * 2.03 + 4.3;
    amp *= 0.5;
  }
  return sum / norm;
}

/* ------------------------------------------------------------------ */
/*  Canvas helpers                                                     */
/* ------------------------------------------------------------------ */

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function getCtx(canvas: HTMLCanvasElement): Ctx {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is not available in this browser.");
  return ctx;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  options: { srgb?: boolean; repeatX?: boolean } = {},
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = options.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  if (options.repeatX) texture.wrapS = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

function put(out: Pixel, color: RGB, alpha = 255): void {
  out[0] = color[0];
  out[1] = color[1];
  out[2] = color[2];
  out[3] = alpha;
}

/**
 * Evaluates a painter for every texel of an equirectangular map using a
 * unit sphere vector instead of u/v, so there is no seam at longitude 0.
 */
function fillSpherical(
  ctx: Ctx,
  w: number,
  h: number,
  painter: (nx: number, ny: number, nz: number, lat: number, out: Pixel) => void,
): void {
  const image = ctx.createImageData(w, h);
  const data = image.data;
  const out: Pixel = [0, 0, 0, 255];
  for (let y = 0; y < h; y++) {
    const lat = (0.5 - (y + 0.5) / h) * Math.PI;
    const sl = Math.sin(lat);
    const cl = Math.cos(lat);
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * TAU;
      painter(cl * Math.cos(lon), sl, cl * Math.sin(lon), lat, out);
      const i = row + x * 4;
      data[i] = out[0];
      data[i + 1] = out[1];
      data[i + 2] = out[2];
      data[i + 3] = clamp01(out[3] / 255) * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

function scatterCraters(
  ctx: Ctx,
  w: number,
  h: number,
  seed: number,
  count: number,
  strength = 1,
): void {
  const rand = mulberry32(seed);
  const scale = w / 512;
  for (let i = 0; i < count; i++) {
    const cx = rand() * w;
    const cy = h * (0.08 + rand() * 0.84);
    const r = (2.5 + Math.pow(rand(), 2.2) * 20) * scale;
    for (const wrap of [-w, 0, w]) {
      ctx.save();
      ctx.translate(cx + wrap, cy);
      ctx.scale(1, 0.72 + rand() * 0.24);
      const g = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r);
      g.addColorStop(0, `rgba(18, 14, 12, ${0.17 * strength})`);
      g.addColorStop(0.58, `rgba(36, 29, 24, ${0.1 * strength})`);
      g.addColorStop(0.78, `rgba(244, 230, 212, ${0.15 * strength})`);
      g.addColorStop(1, "rgba(244, 230, 212, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawOval(
  ctx: Ctx,
  w: number,
  h: number,
  u: number,
  lat: number,
  rx: number,
  ry: number,
  stops: Array<[number, string]>,
): void {
  const cx = u * w;
  const cy = (0.5 - lat / Math.PI) * h;
  for (const wrap of [-w, 0, w]) {
    ctx.save();
    ctx.translate(cx + wrap, cy);
    ctx.scale(rx * w, ry * w);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [at, color] of stops) g.addColorStop(at, color);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/*  Earth                                                              */
/* ------------------------------------------------------------------ */

function paintEarth(ctx: Ctx, w: number, h: number): void {
  fillSpherical(ctx, w, h, (nx, ny, nz, lat, out) => {
    const continent = fbm(nx * 1.85 + 4.2, ny * 1.85 + 1.7, nz * 1.85 + 8.3, 5);
    const detail = fbm(nx * 5.4 + 1.1, ny * 5.4 + 9.2, nz * 5.4 + 3.4, 4);
    const fine = fbm(nx * 14 + 2.7, ny * 14 + 5.5, nz * 14 + 7.1, 3);
    const latAbs = Math.abs(lat);
    const land = continent + (detail - 0.5) * 0.12;

    let color: RGB;

    if (land > 0.535) {
      const height = clamp01((land - 0.535) / 0.17);
      const vegetation = clamp01(0.5 + (detail - 0.5) * 1.2 + (fine - 0.5) * 0.35);
      let c = mix([46, 94, 58], [122, 132, 82], vegetation * (1 - height * 0.4));
      // Subtropical desert belts, broken up by noise.
      const desert =
        smoothstep(0.14, 0.36, latAbs) *
        (1 - smoothstep(0.58, 0.8, latAbs)) *
        smoothstep(0.46, 0.68, detail + (continent - 0.5) * 0.4 + 0.05);
      c = mix(c, [186, 158, 112], desert * 0.7);
      // Exposed rock and snow on the highest ground and toward the poles.
      c = mix(c, [134, 126, 112], smoothstep(0.35, 0.72, height) * 0.55);
      c = mix(c, [230, 233, 228], smoothstep(0.74, 0.96, height + latAbs * 0.1));
      color = c;
    } else {
      // Keep the oceans a readable blue: depth adds richness, never black.
      const depth = clamp01((0.535 - land) / 0.19);
      let c = mix([56, 124, 150], [26, 84, 128], smoothstep(0.0, 0.55, depth));
      c = mix(c, [14, 48, 92], smoothstep(0.6, 1, depth) * 0.85);
      c = mix(c, [92, 154, 166], smoothstep(0.64, 0.82, detail) * 0.22);
      color = c;
    }

    // Bright polar caps, with a ragged, noise-broken edge.
    const capEdge = (lat < 0 ? 1.13 : 1.22) + (detail - 0.5) * 0.15;
    const ice = smoothstep(capEdge, capEdge + 0.08, latAbs);
    if (ice > 0) color = mix(color, [232, 238, 243], ice);
    // A thin bright fringe along the coasts.
    const coast = smoothstep(0.035, 0.0, Math.abs(land - 0.535));
    if (coast > 0) color = mix(color, [104, 156, 168], coast * 0.3);

    put(out, color);
  });
}

function paintEarthClouds(ctx: Ctx, w: number, h: number): void {
  ctx.clearRect(0, 0, w, h);
  fillSpherical(ctx, w, h, (nx, ny, nz, _lat, out) => {
    const broad = fbm(nx * 1.9 + 3.1, ny * 2.6 + 7.4, nz * 1.9 + 1.2, 5);
    const detail = fbm(nx * 5.2 + 1.6, ny * 7.4 + 3.2, nz * 5.2 + 9.1, 4);
    const swirl = Math.sin(ny * 10.5 + broad * 6.4 + nx * 1.2);
    const stormClusters = smoothstep(0.49, 0.64, broad + (detail - 0.5) * 0.38 + swirl * 0.035);
    const bands = 0.62 + 0.2 * Math.sin(ny * 17 + detail * 6) + 0.14 * smoothstep(0.4, 0.9, Math.abs(ny));
    const alpha = clamp01(stormClusters * bands);
    const lum = 226 + detail * 28;
    put(out, [lum, lum, Math.min(255, lum + 5)], alpha * 232);
  });
}

/* ------------------------------------------------------------------ */
/*  Rocky worlds                                                       */
/* ------------------------------------------------------------------ */

function paintMercury(ctx: Ctx, w: number, h: number): void {
  fillSpherical(ctx, w, h, (nx, ny, nz, _lat, out) => {
    const big = fbm(nx * 2.8 + 11, ny * 2.8 + 3, nz * 2.8 + 5, 5);
    const small = fbm(nx * 9.6 + 1, ny * 9.6 + 4, nz * 9.6 + 2, 3);
    const v = clamp01(0.48 + (big - 0.5) * 0.85 + (small - 0.5) * 0.32);
    let color = mix([64, 58, 53], [178, 166, 150], v);
    color = mix(color, [112, 94, 80], smoothstep(0.52, 0.72, small) * 0.4);
    color = mix(color, [212, 198, 176], smoothstep(0.64, 0.84, big) * 0.22);
    put(out, color);
  });
  scatterCraters(ctx, w, h, 7, 58, 1.15);
}

function paintMoon(ctx: Ctx, w: number, h: number): void {
  fillSpherical(ctx, w, h, (nx, ny, nz, _lat, out) => {
    const big = fbm(nx * 2.5 + 2.9, ny * 2.5 + 9.6, nz * 2.5 + 5.7, 5);
    const fine = fbm(nx * 11 + 4.3, ny * 11 + 2.2, nz * 11 + 8.4, 3);
    const mare = smoothstep(0.51, 0.64, big + (fine - 0.5) * 0.1);
    let color = mix([94, 91, 87], [199, 195, 187], clamp01(0.46 + (big - 0.5) * 0.8 + (fine - 0.5) * 0.4));
    color = mix(color, [69, 68, 68], mare * 0.72);
    put(out, color);
  });
  scatterCraters(ctx, w, h, 23, 32, 0.9);
}

function paintMars(ctx: Ctx, w: number, h: number): void {
  fillSpherical(ctx, w, h, (nx, ny, nz, lat, out) => {
    const big = fbm(nx * 2.2 + 7.4, ny * 2.2 + 1.6, nz * 2.2 + 9.8, 5);
    const fine = fbm(nx * 8.2 + 2.4, ny * 8.2 + 5.1, nz * 8.2 + 1.3, 4);
    const dark = smoothstep(0.51, 0.66, big + (fine - 0.5) * 0.16);
    const dust = smoothstep(0.62, 0.84, fine + (big - 0.5) * 0.5);
    let color = mix([155, 74, 44], [205, 118, 74], clamp01(0.32 + fine * 0.78));
    color = mix(color, [82, 48, 39], dark * 0.74);
    color = mix(color, [227, 147, 95], dust * 0.28);
    color = mix(color, [127, 69, 44], smoothstep(0.58, 0.8, Math.abs(ny)) * 0.3);

    const capEdge = (lat < 0 ? 1.27 : 1.31) + (fine - 0.5) * 0.09;
    const ice = smoothstep(capEdge, capEdge + 0.06, Math.abs(lat));
    if (ice > 0) color = mix(color, [244, 231, 217], ice * 0.96);
    put(out, color);
  });

  // Valles Marineris: a long, soft scar across the equatorial highlands.
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(58, 31, 24, 0.24)";
  ctx.lineWidth = w * 0.022;
  ctx.filter = "blur(" + Math.max(1, w * 0.002) + "px)";
  ctx.beginPath();
  ctx.moveTo(w * 0.32, h * 0.53);
  ctx.bezierCurveTo(w * 0.4, h * 0.56, w * 0.5, h * 0.59, w * 0.58, h * 0.55);
  ctx.stroke();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/*  Venus                                                              */
/* ------------------------------------------------------------------ */

function paintVenus(ctx: Ctx, w: number, h: number): void {
  fillSpherical(ctx, w, h, (nx, ny, nz, _lat, out) => {
    const warp = fbm(nx * 1.7 + 3.2, ny * 1.7 + 8.4, nz * 1.7 + 1.6, 4);
    const swirl = fbm(nx * 2.9 + warp * 0.55, ny * 4.6 + 2.5, nz * 2.9 + 7.2, 5);
    const fine = fbm(nx * 8.4 + 1.3, ny * 8.4 + 4.4, nz * 8.4 + 9.9, 3);
    const band = Math.sin(ny * 10.4 + warp * 4.3 + nx * 0.8);
    const t = clamp01(0.50 + band * 0.14 + (swirl - 0.5) * 1.05 + (fine - 0.5) * 0.22 + (ny < 0 ? 0.03 : -0.03));
    let color = mix([150, 99, 52], [227, 197, 141], t);
    color = mix(color, [247, 229, 186], smoothstep(0.66, 0.94, t) * 0.6);
    color = mix(color, [176, 128, 80], smoothstep(0.76, 1, Math.abs(ny)) * 0.36);
    put(out, color);
  });
}

/* ------------------------------------------------------------------ */
/*  Gas and ice giants                                                 */
/* ------------------------------------------------------------------ */

const JUPITER_STOPS: Array<[number, RGB]> = [
  [-1.0, [124, 96, 80]],
  [-0.86, [168, 132, 104]],
  [-0.7, [220, 192, 158]],
  [-0.57, [168, 122, 92]],
  [-0.45, [234, 209, 174]],
  [-0.31, [185, 131, 98]],
  [-0.2, [239, 216, 184]],
  [-0.08, [204, 154, 112]],
  [0.04, [241, 222, 194]],
  [0.18, [184, 137, 106]],
  [0.3, [235, 208, 173]],
  [0.45, [197, 157, 120]],
  [0.58, [239, 220, 192]],
  [0.72, [173, 135, 108]],
  [0.87, [209, 178, 146]],
  [1.0, [139, 112, 94]],
];

const SATURN_STOPS: Array<[number, RGB]> = [
  [-1.0, [127, 106, 82]],
  [-0.82, [185, 155, 116]],
  [-0.64, [223, 196, 151]],
  [-0.48, [199, 165, 120]],
  [-0.3, [237, 213, 172]],
  [-0.12, [213, 181, 133]],
  [0.04, [239, 217, 177]],
  [0.2, [209, 178, 134]],
  [0.36, [234, 209, 165]],
  [0.52, [192, 160, 117]],
  [0.7, [225, 199, 152]],
  [0.86, [178, 148, 111]],
  [1.0, [127, 109, 88]],
];

function paintJupiter(ctx: Ctx, w: number, h: number): void {
  fillSpherical(ctx, w, h, (nx, ny, nz, _lat, out) => {
    const turbulence = fbm(nx * 2.1 + 7, ny * 5.4 + 1, nz * 2.1 + 3, 4);
    const fine = fbm(nx * 4.3 + 2, ny * 12.6 + 5, nz * 4.3 + 9, 3);
    const t = clamp01(
      0.5 + (ny + (turbulence - 0.5) * 0.075 + Math.sin(nx * 3.1 + ny * 9) * 0.018) * 0.5,
    );
    let color = gradient(JUPITER_STOPS, t);
    const brightness = 0.925 + (fine - 0.5) * 0.16 + Math.sin(nx * 5.2 + ny * 21) * 0.035;
    color = shade(color, brightness);
    // Warm tint in the equatorial belts.
    color = mix(color, [208, 142, 96], (smoothstep(0.08, 0.2, Math.abs(ny)) * (1 - smoothstep(0.26, 0.4, Math.abs(ny)))) * 0.2);
    put(out, color);
  });

  // The Great Red Spot.
  drawOval(ctx, w, h, 0.64, -0.33, 0.05, 0.026, [
    [0, "rgba(170, 78, 52, 0.94)"],
    [0.42, "rgba(190, 96, 62, 0.86)"],
    [0.7, "rgba(212, 142, 98, 0.55)"],
    [0.9, "rgba(232, 198, 160, 0.2)"],
    [1, "rgba(232, 198, 160, 0)"],
  ]);
  // A pale collar around the storm.
  ctx.save();
  ctx.strokeStyle = "rgba(247, 229, 200, 0.22)";
  ctx.lineWidth = w * 0.006;
  ctx.beginPath();
  ctx.ellipse(w * 0.64, (0.5 + 0.33 / Math.PI) * h, w * 0.058, w * 0.031, -0.12, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // Oval BA, the smaller pale-red storm in the southern hemisphere. Having
  // two anticyclones means the giant almost always shows a storm in close-up.
  drawOval(ctx, w, h, 0.315, -0.47, 0.022, 0.013, [
    [0, "rgba(226, 176, 138, 0.72)"],
    [0.5, "rgba(214, 162, 122, 0.5)"],
    [0.85, "rgba(206, 152, 112, 0.16)"],
    [1, "rgba(206, 152, 112, 0)"],
  ]);
  ctx.save();
  ctx.strokeStyle = "rgba(250, 236, 212, 0.2)";
  ctx.lineWidth = w * 0.004;
  ctx.beginPath();
  ctx.ellipse(w * 0.315, (0.5 + 0.47 / Math.PI) * h, w * 0.026, w * 0.016, 0.08, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function paintSaturn(ctx: Ctx, w: number, h: number): void {
  fillSpherical(ctx, w, h, (nx, ny, nz, _lat, out) => {
    const turbulence = fbm(nx * 2.0 + 1.4, ny * 4.2 + 6.1, nz * 2.0 + 2.7, 4);
    const fine = fbm(nx * 4.4 + 3.2, ny * 14.2 + 1.4, nz * 4.4 + 8.3, 3);
    const t = clamp01(
      0.5 + (ny + (turbulence - 0.5) * 0.035 + Math.sin(nx * 2.7 + ny * 11) * 0.012) * 0.5,
    );
    let color = gradient(SATURN_STOPS, t);
    // Fine flows and slightly deeper belt shading so the bands survive
    // close-up lighting instead of washing into a smooth tan sphere.
    color = shade(color, 0.925 + (fine - 0.5) * 0.19);
    color = mix(color, [126, 102, 76], smoothstep(0.12, 0.3, Math.abs(ny)) * (1 - smoothstep(0.3, 0.52, Math.abs(ny))) * 0.16);
    color = mix(color, [243, 223, 183], smoothstep(0.8, 1, Math.abs(ny)) * 0.18);
    put(out, color);
  });
}

function paintUranus(ctx: Ctx, w: number, h: number): void {
  fillSpherical(ctx, w, h, (nx, ny, nz, _lat, out) => {
    const broad = fbm(nx * 2.1 + 3.4, ny * 3.2 + 5.5, nz * 2.1 + 8.2, 4);
    const fine = fbm(nx * 5.2 + 1.1, ny * 9.8 + 2.2, nz * 5.2 + 4.2, 3);
    const t = clamp01(0.5 + Math.sin(ny * 8.4 + broad * 2.2) * 0.13 + (broad - 0.5) * 0.7 + (fine - 0.5) * 0.18);
    const base = mix([78, 148, 168], [148, 204, 210], smoothstep(0.16, 0.88, t));
    const paleBands = smoothstep(0.7, 0.9, t) * 0.5;
    const deepBands = smoothstep(0.36, 0.12, t) * 0.5;
    const color = shade(mix(mix(base, [204, 236, 232], paleBands), [58, 120, 154], deepBands), 0.98);
    put(out, color);
  });
}

function paintNeptune(ctx: Ctx, w: number, h: number): void {
  fillSpherical(ctx, w, h, (nx, ny, nz, _lat, out) => {
    const broad = fbm(nx * 2.0 + 3.1, ny * 3.2 + 5.4, nz * 2.0 + 8.5, 4);
    const fine = fbm(nx * 3.7 + 1.2, ny * 10.4 + 2.1, nz * 3.7 + 7.1, 3);
    const t = clamp01(0.5 + Math.sin(ny * 8.2 + broad * 2.1) * 0.11 + (broad - 0.5) * 0.9 + (fine - 0.5) * 0.34);
    let color = mix([20, 48, 122], [48, 100, 194], smoothstep(0.08, 0.86, t));
    color = mix(color, [112, 160, 232], smoothstep(0.62, 0.82, t) * 0.58);
    color = mix(color, [16, 36, 98], smoothstep(0.42, 0.14, t) * 0.55);
    put(out, color);
  });

  // The Great Dark Spot and its high, pale companions.
  drawOval(ctx, w, h, 0.34, -0.36, 0.04, 0.022, [
    [0, "rgba(8, 24, 74, 0.78)"],
    [0.55, "rgba(10, 30, 84, 0.55)"],
    [0.85, "rgba(28, 66, 138, 0.22)"],
    [1, "rgba(28, 66, 138, 0)"],
  ]);
  drawOval(ctx, w, h, 0.34, -0.25, 0.028, 0.008, [
    [0, "rgba(224, 236, 255, 0.48)"],
    [0.6, "rgba(200, 220, 255, 0.22)"],
    [1, "rgba(200, 220, 255, 0)"],
  ]);
  drawOval(ctx, w, h, 0.2, 0.32, 0.035, 0.008, [
    [0, "rgba(222, 235, 255, 0.3)"],
    [1, "rgba(222, 235, 255, 0)"],
  ]);
}

/* ------------------------------------------------------------------ */
/*  Public texture factories                                           */
/* ------------------------------------------------------------------ */

export interface TextureOptions {
  compact?: boolean;
  maxAnisotropy?: number;
}

const PLANETS = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"] as const;
type PlanetId = (typeof PLANETS)[number];

export function createPlanetTexture(
  id: Exclude<BodyId, "sun">,
  options: TextureOptions = {},
): THREE.CanvasTexture {
  const compact = !!options.compact;
  // Earth gets the sharpest map because it is the world users study closest.
  const width =
    id === "earth"
      ? compact
        ? 384
        : 1024
      : id === "jupiter" || id === "saturn"
        ? compact
          ? 384
          : 768
        : compact
          ? 256
          : 512;
  const height = width / 2;
  const canvas = makeCanvas(width, height);
  const ctx = getCtx(canvas);

  switch (id as PlanetId) {
    case "mercury":
      paintMercury(ctx, width, height);
      break;
    case "venus":
      paintVenus(ctx, width, height);
      break;
    case "earth":
      paintEarth(ctx, width, height);
      break;
    case "mars":
      paintMars(ctx, width, height);
      break;
    case "jupiter":
      paintJupiter(ctx, width, height);
      break;
    case "saturn":
      paintSaturn(ctx, width, height);
      break;
    case "uranus":
      paintUranus(ctx, width, height);
      break;
    case "neptune":
      paintNeptune(ctx, width, height);
      break;
  }

  return finalizeTexture(canvas, options.maxAnisotropy ?? 4, { repeatX: true });
}

export function createCloudTexture(options: TextureOptions = {}): THREE.CanvasTexture {
  const width = options.compact ? 256 : 640;
  const height = width / 2;
  const canvas = makeCanvas(width, height);
  paintEarthClouds(getCtx(canvas), width, height);
  const texture = finalizeTexture(canvas, options.maxAnisotropy ?? 4, { repeatX: true });
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

export function createMoonTexture(options: TextureOptions = {}): THREE.CanvasTexture {
  const width = options.compact ? 128 : 256;
  const height = width / 2;
  const canvas = makeCanvas(width, height);
  paintMoon(getCtx(canvas), width, height);
  return finalizeTexture(canvas, options.maxAnisotropy ?? 4, { repeatX: true });
}

export function createRingTexture(options: TextureOptions = {}): THREE.CanvasTexture {
  const width = options.compact ? 512 : 1024;
  const height = 8;
  const canvas = makeCanvas(width, height);
  const ctx = getCtx(canvas);
  const image = ctx.createImageData(width, height);
  const data = image.data;

  for (let x = 0; x < width; x++) {
    const u = (x + 0.5) / width;
    const n1 = noise3(u * 42 + 2.1, 0.37, 1.71);
    const n2 = noise3(u * 148 + 0.4, 2.9, 4.3);
    let density = 0.8;

    // Soft inner and outer edges.
    density *= smoothstep(0.0, 0.035, u) * (1 - smoothstep(0.97, 1.0, u));
    // Faint C ring, then the dense B ring.
    density *= 0.32 + 0.68 * smoothstep(0.03, 0.2, u);
    // Cassini Division.
    density *= 1 - 0.94 * smoothstep(0.565, 0.59, u) * (1 - smoothstep(0.63, 0.655, u));
    // A ring with the narrow Encke Gap.
    density *= 1 - 0.86 * smoothstep(0.858, 0.864, u) * (1 - smoothstep(0.874, 0.88, u));
    // Real rings are made of countless fine ringlets.
    density *= 0.8 + 0.14 * n1 + 0.08 * Math.sin(u * 310 + n2 * 2.4);
    density *= 0.88 + 0.12 * n2;
    density = clamp01(density);

    const warm = clamp01(0.25 + 0.45 * n1 + 0.32 * smoothstep(0.2, 0.62, u));
    const color = mix([160, 136, 104], [236, 217, 183], warm);
    const alpha = clamp01(density * (0.86 + n2 * 0.14));
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4;
      data[i] = color[0];
      data[i + 1] = color[1];
      data[i + 2] = color[2];
      data[i + 3] = alpha * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = finalizeTexture(canvas, options.maxAnisotropy ?? 4);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

export function createGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = getCtx(canvas);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.1, "rgba(255,243,220,0.72)");
  g.addColorStop(0.25, "rgba(255,205,146,0.3)");
  g.addColorStop(0.5, "rgba(255,150,82,0.085)");
  g.addColorStop(0.78, "rgba(255,126,64,0.022)");
  g.addColorStop(1, "rgba(255,110,54,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function drawNebulaBlob(
  ctx: Ctx,
  w: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotation: number,
  color: RGB,
  alpha: number,
): void {
  for (const wrap of [-w, 0, w]) {
    ctx.save();
    ctx.translate(cx + wrap, cy);
    ctx.rotate(rotation);
    ctx.scale(rx / ry, 1);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
    g.addColorStop(0, `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha})`);
    g.addColorStop(0.45, `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha * 0.42})`);
    g.addColorStop(1, `rgba(${color[0]}, ${color[1]}, ${color[2]}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, ry, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

export function createEdgeOnGalaxyTexture(options: TextureOptions = {}): THREE.CanvasTexture {
  const compact = !!options.compact;
  const width = compact ? 1024 : 2048;
  const height = compact ? 256 : 512;
  const canvas = makeCanvas(width, height);
  const ctx = getCtx(canvas);
  const cx = width * 0.5;
  const cy = height * 0.5;
  const rand = mulberry32(0x6d1b4a29);
  const scale = height / 512;

  // A deep, elliptical halo gives the disc its long, soft photographic edge.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, 0.34);
  const halo = ctx.createRadialGradient(0, 0, width * 0.025, 0, 0, width * 0.48);
  halo.addColorStop(0, "rgba(186, 193, 255, 0.22)");
  halo.addColorStop(0.3, "rgba(124, 150, 225, 0.17)");
  halo.addColorStop(0.66, "rgba(104, 115, 184, 0.07)");
  halo.addColorStop(1, "rgba(74, 82, 142, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, width * 0.48, 0, TAU);
  ctx.fill();
  ctx.restore();

  // The edge-on disc is clipped to a fine, tapered lens rather than a flat
  // rectangle. Its pale blue outer arms warm toward the central bulge.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, width * 0.49, height * 0.34, 0, 0, TAU);
  ctx.clip();
  const disc = ctx.createLinearGradient(0, cy - height * 0.31, 0, cy + height * 0.31);
  disc.addColorStop(0, "rgba(125, 154, 228, 0)");
  disc.addColorStop(0.18, "rgba(112, 141, 220, 0.14)");
  disc.addColorStop(0.42, "rgba(184, 174, 222, 0.34)");
  disc.addColorStop(0.5, "rgba(255, 231, 191, 0.64)");
  disc.addColorStop(0.58, "rgba(184, 174, 222, 0.34)");
  disc.addColorStop(0.82, "rgba(112, 141, 220, 0.14)");
  disc.addColorStop(1, "rgba(125, 154, 228, 0)");
  ctx.fillStyle = disc;
  ctx.fillRect(0, cy - height * 0.34, width, height * 0.68);

  // Low-contrast lanes and mottled star clouds add structure to the distant
  // spiral arms while keeping the recognizable narrow, edge-on silhouette.
  ctx.globalCompositeOperation = "lighter";
  const cloudPalette = [
    [110, 142, 222],
    [184, 139, 184],
    [242, 188, 143],
    [103, 181, 204],
    [227, 211, 181],
  ];
  for (let i = 0; i < 86; i++) {
    const x = width * (0.035 + rand() * 0.93);
    const y = cy + (rand() + rand() - 1) * height * 0.16;
    const rx = width * (0.018 + rand() * 0.07);
    const ry = height * (0.035 + rand() * 0.16);
    const color = cloudPalette[i % cloudPalette.length];
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx / ry, 1);
    const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
    const alpha = 0.025 + rand() * 0.045;
    cloud.addColorStop(0, `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha})`);
    cloud.addColorStop(0.55, `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha * 0.4})`);
    cloud.addColorStop(1, `rgba(${color[0]}, ${color[1]}, ${color[2]}, 0)`);
    ctx.fillStyle = cloud;
    ctx.beginPath();
    ctx.arc(0, 0, ry, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Broken, sinuous dust lanes cut through the glowing mid-plane. The
  // scattered gaps and soft shadow make the galaxy read as a volume of dust,
  // not a single neon strip.
  ctx.globalCompositeOperation = "source-over";
  for (let lane = 0; lane < 5; lane++) {
    const offset = (lane - 2) * height * 0.042;
    const fade = ctx.createLinearGradient(0, 0, width, 0);
    fade.addColorStop(0, "rgba(5, 8, 20, 0)");
    fade.addColorStop(0.12, `rgba(5, 8, 20, ${lane === 2 ? 0.12 : 0.07})`);
    fade.addColorStop(0.5, `rgba(5, 8, 20, ${lane === 2 ? 0.42 : 0.17})`);
    fade.addColorStop(0.88, `rgba(5, 8, 20, ${lane === 2 ? 0.12 : 0.07})`);
    fade.addColorStop(1, "rgba(5, 8, 20, 0)");
    ctx.beginPath();
    ctx.moveTo(-width * 0.04, cy + offset);
    ctx.bezierCurveTo(
      width * 0.2,
      cy + offset - height * 0.022,
      width * 0.3,
      cy + offset + height * 0.018,
      width * 0.51,
      cy + offset - height * 0.004,
    );
    ctx.bezierCurveTo(
      width * 0.71,
      cy + offset - height * 0.027,
      width * 0.84,
      cy + offset + height * 0.018,
      width * 1.04,
      cy + offset - height * 0.003,
    );
    ctx.strokeStyle = fade;
    ctx.lineWidth = (lane === 2 ? 9 : 5) * scale;
    ctx.lineCap = "round";
    ctx.shadowColor = "rgba(2, 4, 12, 0.55)";
    ctx.shadowBlur = 10 * scale;
    ctx.stroke();
  }

  // A luminous, layered bulge: cool lavender outskirts, golden inner stars,
  // then a compact white-gold nucleus.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, 0.43);
  const bulge = ctx.createRadialGradient(0, 0, width * 0.005, 0, 0, width * 0.19);
  bulge.addColorStop(0, "rgba(255, 246, 218, 0.94)");
  bulge.addColorStop(0.035, "rgba(255, 231, 184, 0.83)");
  bulge.addColorStop(0.12, "rgba(255, 204, 153, 0.45)");
  bulge.addColorStop(0.3, "rgba(236, 174, 172, 0.19)");
  bulge.addColorStop(0.66, "rgba(171, 151, 218, 0.08)");
  bulge.addColorStop(1, "rgba(150, 151, 218, 0)");
  ctx.fillStyle = bulge;
  ctx.beginPath();
  ctx.arc(0, 0, width * 0.19, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Thousands of fine, warm and blue-white stars trace the main plane. A
  // softly weighted distribution keeps the outer edges airy and the core rich.
  const stars = compact ? 1900 : 4200;
  for (let i = 0; i < stars; i++) {
    const x = width * (0.012 + rand() * 0.976);
    const weightedY = (rand() + rand() + rand() - 1.5) * height * 0.105;
    const y = cy + weightedY;
    if (Math.abs(y - cy) > height * 0.31) continue;
    const bright = rand() > 0.986;
    const size = (bright ? 1.3 + rand() * 1.4 : 0.35 + rand() * 0.75) * scale;
    const alpha = bright ? 0.46 + rand() * 0.36 : 0.14 + rand() * 0.36;
    const tint = rand();
    ctx.fillStyle = tint < 0.25
      ? `rgba(150, 190, 255, ${alpha})`
      : tint < 0.48
        ? `rgba(255, 210, 166, ${alpha})`
        : `rgba(244, 239, 232, ${alpha})`;
    ctx.fillRect(x, y, size, size);
    if (bright) {
      ctx.fillStyle = `rgba(255, 235, 198, ${alpha * 0.16})`;
      ctx.beginPath();
      ctx.arc(x, y, size * 3.2, 0, TAU);
      ctx.fill();
    }
  }

  // A final narrow, translucent dust seam across the nucleus preserves the
  // classic dark-lane silhouette even where the central light is brightest.
  const seam = ctx.createLinearGradient(0, 0, width, 0);
  seam.addColorStop(0, "rgba(8, 9, 18, 0)");
  seam.addColorStop(0.24, "rgba(8, 9, 18, 0.05)");
  seam.addColorStop(0.5, "rgba(8, 9, 18, 0.21)");
  seam.addColorStop(0.76, "rgba(8, 9, 18, 0.05)");
  seam.addColorStop(1, "rgba(8, 9, 18, 0)");
  ctx.beginPath();
  ctx.moveTo(0, cy + height * 0.004);
  ctx.bezierCurveTo(width * 0.32, cy - height * 0.012, width * 0.63, cy + height * 0.02, width, cy - height * 0.006);
  ctx.strokeStyle = seam;
  ctx.lineWidth = 3.2 * scale;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();

  // A broad, un-clipped halo lifts the surrounding dust into view beyond the
  // razor-thin mid-plane; the subtle oval keeps it from reading as a flat bar.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.translate(cx, cy);
  ctx.scale(1, 0.28);
  const outerHalo = ctx.createRadialGradient(0, 0, width * 0.035, 0, 0, width * 0.48);
  outerHalo.addColorStop(0, "rgba(158, 183, 255, 0.2)");
  outerHalo.addColorStop(0.25, "rgba(130, 158, 236, 0.14)");
  outerHalo.addColorStop(0.58, "rgba(113, 132, 206, 0.065)");
  outerHalo.addColorStop(0.86, "rgba(94, 110, 180, 0.018)");
  outerHalo.addColorStop(1, "rgba(74, 82, 142, 0)");
  ctx.fillStyle = outerHalo;
  ctx.beginPath();
  ctx.arc(0, 0, width * 0.48, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Taper the arm tips along the major axis so the textured plane dissolves
  // into the stars instead of revealing its rectangular canvas boundary.
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  const armFade = ctx.createLinearGradient(0, 0, width, 0);
  armFade.addColorStop(0, "rgba(255, 255, 255, 0)");
  armFade.addColorStop(0.045, "rgba(255, 255, 255, 0.04)");
  armFade.addColorStop(0.13, "rgba(255, 255, 255, 0.42)");
  armFade.addColorStop(0.24, "rgba(255, 255, 255, 0.88)");
  armFade.addColorStop(0.36, "rgba(255, 255, 255, 1)");
  armFade.addColorStop(0.64, "rgba(255, 255, 255, 1)");
  armFade.addColorStop(0.76, "rgba(255, 255, 255, 0.88)");
  armFade.addColorStop(0.87, "rgba(255, 255, 255, 0.42)");
  armFade.addColorStop(0.955, "rgba(255, 255, 255, 0.04)");
  armFade.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = armFade;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  return finalizeTexture(canvas, options.maxAnisotropy ?? 1);
}

export function createSkyTexture(options: TextureOptions = {}): THREE.CanvasTexture {
  const compact = !!options.compact;
  const w = compact ? 512 : 1024;
  const h = w / 2;
  const canvas = makeCanvas(w, h);
  const ctx = getCtx(canvas);

  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, "#020308");
  base.addColorStop(0.3, "#050913");
  base.addColorStop(0.52, "#0a1325");
  base.addColorStop(0.7, "#070c18");
  base.addColorStop(1, "#020409");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  const rand = mulberry32(0x0b71a1);
  ctx.globalCompositeOperation = "lighter";

  // A loose galactic band rising from lower-left to upper-right.
  for (let i = 0; i < 30; i++) {
    const t = i / 29;
    const cx = w * (0.04 + 0.92 * t) + (rand() - 0.5) * w * 0.05;
    const cy = h * (0.76 - 0.46 * t) + (rand() - 0.5) * h * 0.1;
    const rx = w * (0.05 + 0.055 * rand());
    const ry = h * (0.035 + 0.075 * rand());
    const palette: RGB[] = [
      [72, 92, 168],
      [104, 82, 148],
      [142, 104, 128],
      [62, 112, 142],
    ];
    drawNebulaBlob(
      ctx,
      w,
      cx,
      cy,
      rx,
      ry,
      -0.45 + (rand() - 0.5) * 0.5,
      palette[i % palette.length],
      0.026 + rand() * 0.034,
    );
  }

  // Sparse, very soft clouds of colour elsewhere in the sky.
  const clouds: RGB[] = [
    [52, 82, 172],
    [92, 72, 166],
    [160, 96, 112],
    [48, 120, 146],
    [116, 108, 176],
  ];
  for (let i = 0; i < 36; i++) {
    const cx = rand() * w;
    const cy = h * (0.16 + 0.7 * rand());
    const rx = w * (0.05 + 0.16 * rand());
    const ry = h * (0.05 + 0.11 * rand());
    drawNebulaBlob(
      ctx,
      w,
      cx,
      cy,
      rx,
      ry,
      (rand() - 0.5) * 1.2,
      clouds[i % clouds.length],
      0.012 + rand() * 0.034,
    );
  }

  ctx.globalCompositeOperation = "source-over";

  const texture = finalizeTexture(canvas, options.maxAnisotropy ?? 1, { repeatX: true });
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}
