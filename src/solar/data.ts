export type BodyId =
  | "sun"
  | "mercury"
  | "venus"
  | "earth"
  | "mars"
  | "jupiter"
  | "saturn"
  | "uranus"
  | "neptune";

export interface MoonSpec {
  name: string;
  radius: number;
  distance: number;
  /** Seconds for one orbit. Negative values orbit backwards. */
  periodSeconds: number;
  phase: number;
  color: string;
}

export interface RingSpec {
  inner: number;
  outer: number;
}

export interface SceneSpec {
  radius: number;
  orbitRadius: number;
  /** Orbital period in Earth years. Zero for the Sun. */
  orbitYears: number;
  /** Starting orbital phase in radians. */
  startAngle: number;
  /** Orbital inclination in degrees. */
  inclination: number;
  /** Axial tilt in degrees. */
  axialTilt: number;
  /** Sidereal spin in radians per second. Negative means retrograde. */
  spin: number;
  /** Camera distance from the body when it is selected. */
  focusDistance: number;
  /** Closest the camera may comfortably get to a focused body. */
  minViewDistance: number;
  rings?: RingSpec;
  moons?: MoonSpec[];
}

export interface Stat {
  label: string;
  value: string;
}

export interface BodyData {
  id: BodyId;
  name: string;
  type: string;
  tagline: string;
  description: string;
  fact: string;
  /** Accent colour used in the dock, labels and details panel. */
  accent: string;
  stats: Stat[];
  scene: SceneSpec;
}

export const BODIES: BodyData[] = [
  {
    id: "sun",
    name: "Sun",
    type: "Star",
    tagline: "The quiet furnace at the centre of it all.",
    description:
      "An ordinary yellow dwarf, and the reason there is a neighbourhood here at all. It holds 99.86% of the Solar System's mass, and every orbit you see is really a long bow to this star.",
    fact: "Sunlight takes 8 minutes and 20 seconds to reach Earth. The warmth on your skin began in the Sun's core roughly 100,000 years ago.",
    accent: "#f4c07a",
    stats: [
      { label: "Diameter", value: "1,392,700 km" },
      { label: "Surface temp.", value: "about 5,500 °C" },
      { label: "Core temp.", value: "15 million °C" },
      { label: "Rotation", value: "25.4 days at equator" },
      { label: "Age", value: "4.6 billion years" },
      { label: "Mass", value: "333,000 Earths" },
    ],
    scene: {
      radius: 5,
      orbitRadius: 0,
      orbitYears: 0,
      startAngle: 0,
      inclination: 0,
      axialTilt: 7.25,
      spin: 0.03,
      focusDistance: 27,
      minViewDistance: 8.8,
    },
  },
  {
    id: "mercury",
    name: "Mercury",
    type: "Terrestrial planet",
    tagline: "The swiftest messenger.",
    description:
      "Small, cratered and a little scorched, Mercury races around the Sun in just 88 days. With almost no atmosphere to hold its warmth, its surface swings between searing daytime and freezing night.",
    fact: "A day on Mercury lasts about two Mercury years: three spins on its axis for every two trips around the Sun.",
    accent: "#b4a596",
    stats: [
      { label: "Avg. distance", value: "57.9 million km" },
      { label: "Orbital period", value: "88 Earth days" },
      { label: "Day length", value: "58.6 Earth days" },
      { label: "Diameter", value: "4,879 km" },
      { label: "Moons", value: "None" },
      { label: "Temperature", value: "−173 to 427 °C" },
    ],
    scene: {
      radius: 0.55,
      orbitRadius: 10.5,
      orbitYears: 0.2408,
      startAngle: 3.491,
      inclination: 7.0,
      axialTilt: 0.03,
      spin: 0.035,
      focusDistance: 4.4,
      minViewDistance: 1.2,
    },
  },
  {
    id: "venus",
    name: "Venus",
    type: "Terrestrial planet",
    tagline: "A beautiful veil, a brutal world.",
    description:
      "Beneath its pearl-coloured clouds, Venus hides a runaway greenhouse effect hot enough to melt lead. It spins backwards, and very slowly, while its sulphuric skies race around the planet.",
    fact: "One day on Venus is longer than its year: 243 Earth days to turn once, against 225 to circle the Sun.",
    accent: "#e6c58f",
    stats: [
      { label: "Avg. distance", value: "108.2 million km" },
      { label: "Orbital period", value: "224.7 Earth days" },
      { label: "Day length", value: "243 Earth days" },
      { label: "Diameter", value: "12,104 km" },
      { label: "Moons", value: "None" },
      { label: "Mean temperature", value: "465 °C" },
    ],
    scene: {
      radius: 0.92,
      orbitRadius: 14.6,
      orbitYears: 0.6152,
      startAngle: 5.672,
      inclination: 3.39,
      axialTilt: 177.4,
      spin: -0.018,
      focusDistance: 5.2,
      minViewDistance: 1.8,
    },
  },
  {
    id: "earth",
    name: "Earth",
    type: "Terrestrial planet",
    tagline: "The only home we've ever known.",
    description:
      "The blue marble. Every river, rumour, love story and rocket launch we know of happened here, on the only world yet found with liquid-water oceans at its surface and life in its skies.",
    fact: "Earth is the densest planet in the Solar System, and around 71% of its surface lies beneath the ocean.",
    accent: "#7fb6e8",
    stats: [
      { label: "Avg. distance", value: "149.6 million km" },
      { label: "Orbital period", value: "365.25 days" },
      { label: "Day length", value: "23.9 hours" },
      { label: "Diameter", value: "12,742 km" },
      { label: "Moons", value: "1 — the Moon" },
      { label: "Mean temperature", value: "15 °C" },
    ],
    scene: {
      radius: 1,
      orbitRadius: 19.6,
      orbitYears: 1,
      startAngle: 2.531,
      inclination: 0,
      axialTilt: 23.44,
      spin: 0.24,
      focusDistance: 5.6,
      minViewDistance: 1.9,
      moons: [
        {
          name: "Moon",
          radius: 0.27,
          distance: 2.9,
          periodSeconds: 9.5,
          phase: 1.2,
          color: "#cfcac2",
        },
      ],
    },
  },
  {
    id: "mars",
    name: "Mars",
    type: "Terrestrial planet",
    tagline: "The rusty frontier next door.",
    description:
      "Iron oxide gives Mars its red blush. It is a cold desert of craters, canyons and giant volcanoes, with polar caps of water and carbon-dioxide ice, and the most-visited world after our own.",
    fact: "Olympus Mons rises roughly 22 km above its surroundings — about two and a half times the height of Mount Everest.",
    accent: "#dc8a5f",
    stats: [
      { label: "Avg. distance", value: "227.9 million km" },
      { label: "Orbital period", value: "687 Earth days" },
      { label: "Day length", value: "24.6 hours" },
      { label: "Diameter", value: "6,779 km" },
      { label: "Moons", value: "2 — Phobos and Deimos" },
      { label: "Mean temperature", value: "−65 °C" },
    ],
    scene: {
      radius: 0.7,
      orbitRadius: 25.6,
      orbitYears: 1.8808,
      startAngle: 0.611,
      inclination: 1.85,
      axialTilt: 25.19,
      spin: 0.22,
      focusDistance: 4.6,
      minViewDistance: 1.4,
    },
  },
  {
    id: "jupiter",
    name: "Jupiter",
    type: "Gas giant",
    tagline: "The great protector.",
    description:
      "A planet so large it could swallow every other world in the Solar System and still have room to spare. Jupiter's gravity shepherds the asteroid belt and shields its inner neighbours from many incoming comets.",
    fact: "The Great Red Spot is a storm wide enough to hold Earth. Humans have watched it for nearly two centuries.",
    accent: "#d8b189",
    stats: [
      { label: "Avg. distance", value: "778.5 million km" },
      { label: "Orbital period", value: "11.9 Earth years" },
      { label: "Day length", value: "9.9 hours" },
      { label: "Diameter", value: "139,820 km" },
      { label: "Moons", value: "95+ confirmed" },
      { label: "Mean temperature", value: "−110 °C" },
    ],
    scene: {
      radius: 3.1,
      orbitRadius: 36,
      orbitYears: 11.862,
      startAngle: 5.498,
      inclination: 1.3,
      axialTilt: 3.13,
      spin: 0.62,
      focusDistance: 18,
      minViewDistance: 5.0,
      moons: [
        { name: "Io", radius: 0.16, distance: 4.6, periodSeconds: 3.8, phase: 0.4, color: "#e5d28b" },
        { name: "Europa", radius: 0.14, distance: 5.6, periodSeconds: 5.9, phase: 2.1, color: "#d8d2c6" },
        { name: "Ganymede", radius: 0.2, distance: 6.9, periodSeconds: 9.4, phase: 4.0, color: "#b7a99b" },
        { name: "Callisto", radius: 0.19, distance: 8.4, periodSeconds: 15.2, phase: 5.2, color: "#8d8175" },
      ],
    },
  },
  {
    id: "saturn",
    name: "Saturn",
    type: "Gas giant",
    tagline: "The jewel of the Solar System.",
    description:
      "Butterscotch clouds drift above a ring system of ice and rock, some pieces as fine as smoke. Saturn is the least dense planet we know, a vast ball of hydrogen and helium wrapped in a thin haze.",
    fact: "Saturn is less dense than water. Given a big enough ocean, the whole planet would float.",
    accent: "#e5cfa8",
    stats: [
      { label: "Avg. distance", value: "1.43 billion km" },
      { label: "Orbital period", value: "29.5 Earth years" },
      { label: "Day length", value: "10.7 hours" },
      { label: "Diameter", value: "116,460 km" },
      { label: "Moons", value: "270+ confirmed" },
      { label: "Mean temperature", value: "−140 °C" },
    ],
    scene: {
      radius: 2.6,
      orbitRadius: 46,
      orbitYears: 29.457,
      startAngle: 4.276,
      inclination: 2.49,
      axialTilt: 26.73,
      spin: 0.55,
      focusDistance: 19,
      minViewDistance: 6.8,
      rings: { inner: 1.32, outer: 2.36 },
      moons: [
        {
          name: "Titan",
          radius: 0.22,
          distance: 7.7,
          periodSeconds: 13,
          phase: 3.0,
          color: "#d8b47f",
        },
      ],
    },
  },
  {
    id: "uranus",
    name: "Uranus",
    type: "Ice giant",
    tagline: "The planet that fell over.",
    description:
      "A pale, methane-tinted world that likely collided with something huge long ago. Today its axis is tipped so far that it rotates on its side, giving it the most extreme seasons of any planet.",
    fact: "Uranus is tilted by about 98°. Its poles take turns facing the Sun for 42 years at a time.",
    accent: "#9bdad7",
    stats: [
      { label: "Avg. distance", value: "2.87 billion km" },
      { label: "Orbital period", value: "84 Earth years" },
      { label: "Day length", value: "17.2 hours" },
      { label: "Diameter", value: "50,724 km" },
      { label: "Moons", value: "28 known" },
      { label: "Mean temperature", value: "−195 °C" },
    ],
    scene: {
      radius: 1.6,
      orbitRadius: 55.5,
      orbitYears: 84.02,
      startAngle: 3.316,
      inclination: 0.77,
      axialTilt: 97.77,
      spin: -0.38,
      focusDistance: 8.6,
      minViewDistance: 2.8,
    },
  },
  {
    id: "neptune",
    name: "Neptune",
    type: "Ice giant",
    tagline: "The last light on the way out.",
    description:
      "The most distant planet was found by mathematics before it was ever seen through a telescope. Deep-blue methane skies conceal the wildest weather in the Solar System.",
    fact: "Winds on Neptune have been measured at more than 2,000 km/h — faster than the speed of sound in its frigid clouds.",
    accent: "#7b9fee",
    stats: [
      { label: "Avg. distance", value: "4.50 billion km" },
      { label: "Orbital period", value: "164.8 Earth years" },
      { label: "Day length", value: "16.1 hours" },
      { label: "Diameter", value: "49,244 km" },
      { label: "Moons", value: "16 known" },
      { label: "Mean temperature", value: "−200 °C" },
    ],
    scene: {
      radius: 1.55,
      orbitRadius: 64,
      orbitYears: 164.79,
      startAngle: 5.934,
      inclination: 1.77,
      axialTilt: 28.32,
      spin: 0.45,
      focusDistance: 8.8,
      minViewDistance: 2.8,
      moons: [
        {
          name: "Triton",
          radius: 0.15,
          distance: 3.4,
          periodSeconds: -8.5,
          phase: 0.7,
          color: "#c7d4df",
        },
      ],
    },
  },
];

export const BODY_BY_ID: Record<BodyId, BodyData> = BODIES.reduce(
  (map, body) => {
    map[body.id] = body;
    return map;
  },
  {} as Record<BodyId, BodyData>,
);

export const TOTAL_BODIES = BODIES.length;

export function bodyNumber(id: BodyId): string {
  return String(BODIES.findIndex((body) => body.id === id) + 1).padStart(2, "0");
}

export function siblingBody(id: BodyId, direction: 1 | -1): BodyData {
  const index = BODIES.findIndex((body) => body.id === id);
  const next = (index + direction + BODIES.length) % BODIES.length;
  return BODIES[next];
}
