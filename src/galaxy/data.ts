/**
 * The Milky Way, as a data model.
 *
 * Distances in this module are in thousands of light-years ("kly") unless a
 * name says otherwise. One kly is one world unit in the galaxy scene.
 *
 * Sources are listed in GALAXY_SOURCES and cited again in the interface. The
 * model is a *schematic reconstruction* from published measurements: the
 * broad architecture, angles and scale ratios are data-led, while individual
 * star positions and point brightness are illustrative. No spacecraft has
 * photographed the Milky Way from outside.
 */

export const DEG = Math.PI / 180;
export const KLY_PER_KPC = 3.26156;

/** Distance from the Sun to the Galactic Centre. NASA: about 26,000 ly. */
export const SUN_RADIUS_KLY = 26.0;
/** Height of the Sun above the galactic mid-plane is tiny; nudged for labels. */
export const SUN_HEIGHT_KLY = 0.08;
export const SUN_POSITION: [number, number, number] = [
  SUN_RADIUS_KLY,
  SUN_HEIGHT_KLY,
  0,
];

/** Radius of the star-forming stellar disc used by the camera fit (~106 kly across). */
export const GALAXY_DISPLAY_RADIUS_KLY = 48;

/**
 * The central bar. Orientation: 27° from the Sun–Galactic-Centre line
 * (Wegg & Gerhard 2013, MNRAS 435, 1874). The long bar's half-length is taken
 * as 5 kpc (Fedorov et al. 2023, following Wegg et al. 2015).
 */
export const BAR_ANGLE_DEG = 27;
export const BAR_HALF_LENGTH_KLY = 5 * KLY_PER_KPC;
export const BAR_HALF_WIDTH_KLY = 5.4;
export const BAR_HALF_HEIGHT_KLY = 3.1;

export type ArmId = "scutum" | "sagittarius" | "orion" | "perseus" | "norma";

export interface ArmSpec {
  id: ArmId;
  /** Panel title. */
  name: string;
  /** Text shown on the galaxy label. */
  label: string;
  /** Logarithmic-spiral pitch angle, degrees (magnitude). Fedorov et al. 2023. */
  pitchDeg: number;
  /** Reference radius at which the arm crosses the Sun's azimuth, in kpc. */
  rCrossKpc: number;
  rCrossKly: number;
  /** Radial range over which the arm is drawn in this schematic. */
  rStartKly: number;
  rEndKly: number;
  /** Relative weight of young arm stars assigned to this arm. */
  weight: number;
  /** Angular scatter of arm stars (radians), giving the arm its width. */
  widthRad: number;
  /** Radius at which the label anchor sits on the traced spiral. */
  anchorRadiusKly: number;
  accent: string;
}

/**
 * Pitch angles and reference radii for the four major arms and the Local
 * (Orion) arm come from Table 1 of Fedorov, Akhmetov, Velichko, Dmytrenko &
 * Denyshchenko (2023), "Determining the parameters of the spiral arms of the
 * Galaxy from kinematic tracers based on Gaia DR3 data", arXiv:2308.14021.
 * Their fitted values for the crossing of each spiral with the Sun's azimuth:
 * Scutum–Centaurus 5.493 kpc, Sagittarius–Carina 6.878 kpc, Local/Orion
 * 8.719 kpc, Perseus 10.470 kpc, Norma–Outer 12.289 kpc.
 */
export const SPIRAL_ARMS: ArmSpec[] = [
  {
    id: "scutum",
    name: "Scutum–Centaurus Arm",
    label: "Scutum–Centaurus",
    pitchDeg: 12.04,
    rCrossKpc: 5.493,
    rCrossKly: 5.493 * KLY_PER_KPC,
    rStartKly: 15,
    rEndKly: 46,
    weight: 0.29,
    widthRad: 0.062,
    anchorRadiusKly: 36,
    accent: "#a9c8ff",
  },
  {
    id: "sagittarius",
    name: "Sagittarius–Carina Arm",
    label: "Sagittarius–Carina",
    pitchDeg: 12.07,
    rCrossKpc: 6.878,
    rCrossKly: 6.878 * KLY_PER_KPC,
    rStartKly: 12,
    rEndKly: 42,
    weight: 0.23,
    widthRad: 0.06,
    anchorRadiusKly: 18,
    accent: "#f39ab5",
  },
  {
    id: "perseus",
    name: "Perseus Arm",
    label: "Perseus",
    pitchDeg: 12.07,
    rCrossKpc: 10.47,
    rCrossKly: 10.47 * KLY_PER_KPC,
    rStartKly: 16,
    rEndKly: 50,
    weight: 0.26,
    widthRad: 0.06,
    anchorRadiusKly: 42,
    accent: "#83afff",
  },
  {
    id: "norma",
    name: "Norma–Outer Arm",
    label: "Norma–Outer",
    pitchDeg: 12.43,
    rCrossKpc: 12.289,
    rCrossKly: 12.289 * KLY_PER_KPC,
    rStartKly: 15,
    rEndKly: 52,
    weight: 0.15,
    widthRad: 0.064,
    anchorRadiusKly: 36,
    accent: "#c7b6ff",
  },
  {
    id: "orion",
    name: "Local Arm (Orion Spur)",
    label: "Orion Spur",
    pitchDeg: 12.43,
    rCrossKpc: 8.719,
    rCrossKly: 8.719 * KLY_PER_KPC,
    rStartKly: 21.5,
    rEndKly: 33.5,
    weight: 0.07,
    widthRad: 0.05,
    anchorRadiusKly: 31.5,
    accent: "#ffd39a",
  },
];

export const ARM_BY_ID: Record<ArmId, ArmSpec> = SPIRAL_ARMS.reduce(
  (map, arm) => {
    map[arm.id] = arm;
    return map;
  },
  {} as Record<ArmId, ArmSpec>,
);

/**
 * Angle of the logarithmic spiral at a given Galactocentric radius, measured
 * from the direction of the Sun (the +X axis). For r > rCross the arm bends to
 * negative angle: the arms trail the rotation of the disc, winding clockwise
 * as seen from the North Galactic Pole in this coordinate convention.
 */
export function armTheta(arm: ArmSpec, radiusKly: number): number {
  return -Math.log(radiusKly / arm.rCrossKly) / Math.tan(arm.pitchDeg * DEG);
}

/** Point on an arm's logarithmic-spiral centreline, in scene units. */
export function armPoint(
  arm: ArmSpec,
  radiusKly: number,
  liftKly = 0,
): [number, number, number] {
  const theta = armTheta(arm, radiusKly);
  return [radiusKly * Math.cos(theta), liftKly, radiusKly * Math.sin(theta)];
}

/** Unit vector of the bar's major axis in the galactic plane. */
export const BAR_AXIS: [number, number, number] = [
  Math.cos(BAR_ANGLE_DEG * DEG),
  0,
  Math.sin(BAR_ANGLE_DEG * DEG),
];

const roundLy = (kly: number) => Math.round((kly * 1000) / 10) * 10;
const formatLy = (kly: number) => roundLy(kly).toLocaleString("en-US");
const formatKpc = (kpc: number) => kpc.toFixed(2).replace(/\.?0+$/, "");

/* ------------------------------------------------------------------ */
/*  UI content                                                         */
/* ------------------------------------------------------------------ */

export type GalaxyFeatureId =
  | "sun"
  | "sgra"
  | "bar"
  | "scutum"
  | "sagittarius"
  | "perseus"
  | "norma"
  | "orion";

export type GalaxyViewId = "overview" | GalaxyFeatureId;

export interface GalaxyStat {
  label: string;
  value: string;
}

export interface GalaxyFeature {
  id: GalaxyFeatureId;
  /** Label text on the 3D galaxy. */
  label: string;
  /** Accessible label and panel title. */
  name: string;
  kind: string;
  tagline: string;
  description: string;
  fact: string;
  accent: string;
  /** Higher priority labels win when labels would collide on screen. */
  priority: number;
  /** Label anchor in galaxy scene units (kly). */
  anchor: [number, number, number];
  stats: GalaxyStat[];
}

export interface GalaxySource {
  label: string;
  url: string;
  note: string;
}

export const GALAXY_VIEW_ORDER: GalaxyViewId[] = [
  "overview",
  "sun",
  "sgra",
  "bar",
  "scutum",
  "sagittarius",
  "perseus",
  "norma",
  "orion",
];

export const GALAXY_FEATURE_ORDER: GalaxyFeatureId[] = [
  "sun",
  "sgra",
  "bar",
  "scutum",
  "sagittarius",
  "perseus",
  "norma",
  "orion",
];

export const GALAXY = {
  name: "Milky Way",
  type: "Barred spiral · SBbc",
  tagline: "Our whole galaxy, seen from a place we have never stood.",
  description:
    "A barred spiral of 100 to 400 billion stars, with old yellow suns in a central bar and arms of gas, dust and newborn stars winding out through the disc. The Sun sits about 26,000 light-years from the centre, on the inner edge of the Local or Orion Arm. Nobody has ever photographed the Galaxy from outside: every face-on view, including this one, is a reconstruction built from measured positions, distances and motions.",
  fact: "The Solar System takes roughly 240 million years to complete one orbit of the Milky Way — one galactic year. The Milky Way sits in a neighbourhood with over 50 other galaxies, the Local Group.",
  accent: "#e9c49c",
  stats: [
    { label: "Stellar disc", value: "more than 100,000 light-years across" },
    { label: "Stars", value: "100–400 billion" },
    { label: "Sun from centre", value: "about 26,000 light-years" },
    { label: "One galactic year", value: "about 240 million years" },
    { label: "Disc thickness", value: "roughly 1,000 light-years" },
    { label: "Oldest stars", value: "close to 13.6 billion years" },
  ] as GalaxyStat[],
};

const armStat = (arm: ArmSpec): GalaxyStat[] => [
  {
    label: "Pitch angle",
    value: `${arm.pitchDeg.toFixed(2)}° (Gaia DR3 tracers)`,
  },
  {
    label: "Reference radius",
    value: `${formatKpc(arm.rCrossKpc)} kpc (≈${formatLy(arm.rCrossKly)} ly)`,
  },
  { label: "Structure", value: arm.id === "orion" ? "Local arm segment" : "Major spiral arm" },
];

export const GALAXY_FEATURES: GalaxyFeature[] = [
  {
    id: "sun",
    label: "Sun",
    name: "The Sun",
    kind: "Location · you are here",
    tagline: "Every world you have ever heard of lives right here.",
    description:
      "Our star sits on the inner edge of the Local, or Orion, Arm, about 26,000 light-years from the Galactic Centre. It carries the Solar System around the Galaxy once every few hundred million years. On this map the Sun is a single marker; zoom in and the orrery takes over.",
    fact: "At this map's scale — one unit is 1,000 light-years — the entire Solar System, out to Neptune, would be a few millionths of a unit across: far smaller than a pixel.",
    accent: "#ffd08a",
    priority: 100,
    anchor: [SUN_RADIUS_KLY, SUN_HEIGHT_KLY, 0],
    stats: [
      { label: "Distance from centre", value: "about 26,000 light-years" },
      { label: "One galactic orbit", value: "about 240 million years (NASA)" },
      { label: "Neighbouring arms", value: "Sagittarius inside, Perseus outside" },
      { label: "Arm", value: "Local / Orion Arm (inner edge)" },
    ],
  },
  {
    id: "sgra",
    label: "Sgr A*",
    name: "Sagittarius A*",
    kind: "Galactic Centre",
    tagline: "A four-million-sun anchor, hiding in a city of stars.",
    description:
      "The supermassive black hole at the exact centre of the Milky Way. It sits inside an extraordinarily dense nuclear star cluster, and stars whip around it fast enough for astronomers to weigh it. It is calm by supermassive-black-hole standards, which makes its surroundings a valuable laboratory.",
    fact: "NASA's Hubble observations revealed more than half a million stars in the nuclear star cluster around it — the densest stellar cluster in the Galaxy.",
    accent: "#ffb469",
    priority: 90,
    anchor: [0, 0.5, 0],
    stats: [
      { label: "Type", value: "Supermassive black hole" },
      { label: "Mass", value: "about 4 million Suns" },
      { label: "Distance from Earth", value: "about 26,000 light-years" },
      { label: "Location", value: "Exact centre of the Galaxy" },
    ],
  },
  {
    id: "bar",
    label: "Central bar",
    name: "The Galactic Bar",
    kind: "Inner Galaxy structure",
    tagline: "The Milky Way is a barred spiral — this is the bar.",
    description:
      "A thick, elongated concentration of old, yellow stars lying across the heart of the disc. It is boxy or peanut-shaped when seen edge-on, and its major axis is tilted by roughly 27–30° from the line joining the Sun to the Galactic Centre. The bulge we see from Earth is this bar and its surrounding stars, viewed nearly end-on.",
    fact: "Gaia-era studies of red-clump stars find an angle of 27° ± 2° for the bar; the long-bar model used here extends about 5 kpc from the centre.",
    accent: "#f0c88f",
    priority: 70,
    anchor: [
      -10.5 * BAR_AXIS[0],
      1.0,
      -10.5 * BAR_AXIS[2],
    ],
    stats: [
      { label: "Orientation", value: "roughly 27–30° from the Sun–centre line" },
      { label: "Half-length", value: "about 5 kpc (≈16,300 ly)" },
      { label: "Axes (in-plane)", value: "about 5 × 1.5 kpc" },
      { label: "Dominant stars", value: "old, yellow" },
    ],
  },
  ...SPIRAL_ARMS.map((arm): GalaxyFeature => {
    const pitchFact = `In a logarithmic spiral with a ${arm.pitchDeg.toFixed(1)}° pitch, one complete winding multiplies the radius by about ${Math.exp(2 * Math.PI * Math.tan(arm.pitchDeg * DEG)).toFixed(1)}.`;
    const facts: Record<ArmId, { tagline: string; description: string; fact: string }> = {
      scutum: {
        tagline: "One of the two great arms of the inner Milky Way.",
        description:
          "With Perseus, Scutum–Centaurus is one of the two dominant arms, dense in old stars as well as young ones. It emerges near one end of the central bar and winds outward through the disc; Gaia's kinematic tracers recover a pitch of about 12°.",
        fact: pitchFact,
      },
      sagittarius: {
        tagline: "A gas-rich arm just inside the Sun's orbit.",
        description:
          "This major arm begins near the far end of the bar and sweeps past the inner edge of the Sun's neighbourhood. It carries prodigious amounts of cold gas and dust, so radio and infrared surveys trace it even where visible light cannot pierce the disc.",
        fact: "The Sagittarius–Carina arm is one of the Galaxy's most active star-forming environments, and Gaia DR3 tracers give its pitch as 12.07° ± 0.17°.",
      },
      perseus: {
        tagline: "The other giant arm, curling past the Sun's orbit.",
        description:
          "Perseus is the second of the two dominant arms. It starts near the far end of the bar and sweeps past the outer edge of the Sun's orbit, making it a key tracer of the Galaxy's rotation in the outer disc.",
        fact: "Its pitch in the Gaia DR3 kinematic fit is 12.07° ± 0.18°, essentially the same as Scutum–Centaurus.",
      },
      norma: {
        tagline: "The outermost sweep of the spiral pattern.",
        description:
          "Norma–Outer is the outermost of the four traced arms. Its inner Norma section emerges near the bar and is usually followed into the Outer Arm, which wraps around the outer disc. Most of it lies beyond the Sun's orbit.",
        fact: "Astronomers usually model Norma and the Outer Arm as one continuous spiral; connecting the two across the far side of the Galaxy is still difficult because the disc hides it.",
      },
      orion: {
        tagline: "The short arm that contains the Sun.",
        description:
          "The Local or Orion Arm is a tightly wound stretch of spiral structure between Sagittarius on the inside and Perseus on the outside. Long dismissed as a mere spur, it has a measured pitch close to the great arms and is now widely treated as an arm in its own right.",
        fact: pitchFact,
      },
    };
    const info = facts[arm.id];
    return {
      id: arm.id,
      label: arm.label,
      name: arm.name,
      kind: arm.id === "orion" ? "Local spiral structure" : "Major spiral arm",
      tagline: info.tagline,
      description: info.description,
      fact: info.fact,
      accent: arm.accent,
      priority:
        arm.id === "orion"
          ? 65
          : arm.id === "perseus"
            ? 50
            : arm.id === "sagittarius"
              ? 45
              : arm.id === "scutum"
                ? 40
                : 35,
      anchor: armPoint(arm, arm.anchorRadiusKly, 0.55),
      stats: armStat(arm),
    };
  }),
];

export const FEATURE_BY_ID: Record<GalaxyFeatureId, GalaxyFeature> = GALAXY_FEATURES.reduce(
  (map, feature) => {
    map[feature.id] = feature;
    return map;
  },
  {} as Record<GalaxyFeatureId, GalaxyFeature>,
);

export const GALAXY_SOURCES: GalaxySource[] = [
  {
    label: "NASA Science — Galaxies",
    url: "https://science.nasa.gov/universe/galaxies/",
    note: "A stellar disc spanning more than 100,000 light-years, and a Solar System orbit of about 240 million years.",
  },
  {
    label: "NASA Science (James Webb) — What Is the Center of Our Galaxy Like?",
    url: "https://science.nasa.gov/mission/webb/science-overview/science-explainers/what-is-the-center-of-our-galaxy-like/",
    note: "The roughly four-million-solar-mass black hole at the heart of the bulge, its nuclear star cluster, and its distance of about 26,000 light-years.",
  },
  {
    label: "Fedorov, Akhmetov, Velichko, Dmytrenko & Denyshchenko (2023) — Gaia DR3 spiral-arm parameters",
    url: "https://arxiv.org/abs/2308.14021",
    note: "The four-arm pattern plus the Local/Orion arm, their pitch angles and reference radii, and the bar dimensions used to place them.",
  },
  {
    label: "Wegg & Gerhard (2013), MNRAS 435, 1874 — The Milky Way's boxy/peanut-shaped bulge",
    url: "https://ui.adsabs.harvard.edu/abs/2013MNRAS.435.1874W/abstract",
    note: "The bar angle of about 27° measured from red-clump star counts.",
  },
];

export const GALAXY_DISCLAIMER =
  "A schematic reconstruction from published parameters, not a photograph. Positions of individual stars are illustrative, brightness stands in for populations of stars, and figures are rounded; estimates vary between studies.";

export const MILKY_WAY_VIEW = GALAXY;

/** Card content for the galaxy overview, re-exported for convenience. */
export const GALAXY_OVERVIEW = {
  id: "overview" as const,
  name: GALAXY.name,
  kind: GALAXY.type,
  tagline: GALAXY.tagline,
  description: GALAXY.description,
  fact: GALAXY.fact,
  accent: GALAXY.accent,
  stats: GALAXY.stats,
};
