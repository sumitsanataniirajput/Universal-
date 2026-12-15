/**
 * Nearby star systems with confirmed planets.
 *
 * Numbers follow published measurements collected by NASA's Exoplanet Archive
 * and the discovery papers cited in STAR_SOURCES, rounded for display. Some
 * masses are minimum values (m sin i) because the orbit's inclination is
 * unknown; radii are marked null where they have not been measured. These
 * worlds have never been imaged as discs: the colours used in the scene are
 * illustrative, guided only by size and temperature.
 */

const DEG = Math.PI / 180;
const KPC_TO_LY = 3261.56;

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface ExoPlanet {
  /** Lower-case designation letter within the system. */
  id: string;
  /** IAU proper name, where one has been approved. */
  name?: string;
  kind: string;
  tagline: string;
  description: string;
  fact: string;
  /** Measured radius in Earth radii; null when it has not been measured. */
  radiusEarth: number | null;
  /** Mass in Earth masses; null when unknown. */
  massEarth: number | null;
  massIsMinimum?: boolean;
  semiMajorAxisAU: number;
  periodDays: number;
  /** Zero-albedo equilibrium temperature in kelvin; null when unavailable. */
  equilibriumTempK: number | null;
  inHabitableZone: boolean;
  /** Year and method of discovery. */
  discovered: string;
  /** Illustrative display colour. */
  color: string;
}

export interface StarSystem {
  id: string;
  name: string;
  /** IAU-approved proper name of the host star, if any. */
  starName?: string;
  spectralType: string;
  constellation: string;
  distanceLy: number;
  /** J2000 right ascension, degrees. */
  raDeg: number;
  /** J2000 declination, degrees. */
  decDeg: number;
  galacticL: number;
  galacticB: number;
  starMassSun: number;
  starRadiusSun: number;
  starTempK: number;
  tagline: string;
  description: string;
  fact: string;
  accent: string;
  planets: ExoPlanet[];
}

/* ------------------------------------------------------------------ */
/*  Equatorial (J2000) to galactic coordinates                         */
/* ------------------------------------------------------------------ */

const NGP_RA = 192.85948 * DEG;
const NGP_DEC = 27.12825 * DEG;
const NCP_L = 122.93192 * DEG;

function toGalactic(raDeg: number, decDeg: number): { l: number; b: number } {
  const ra = raDeg * DEG;
  const dec = decDeg * DEG;
  const sinB =
    Math.sin(dec) * Math.sin(NGP_DEC) +
    Math.cos(dec) * Math.cos(NGP_DEC) * Math.cos(ra - NGP_RA);
  const b = Math.asin(Math.max(-1, Math.min(1, sinB)));
  const y = Math.cos(dec) * Math.sin(ra - NGP_RA);
  const x =
    Math.sin(dec) * Math.cos(NGP_DEC) -
    Math.cos(dec) * Math.sin(NGP_DEC) * Math.cos(ra - NGP_RA);
  let l = NCP_L - Math.atan2(y, x);
  l = ((l % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  return { l: l / DEG, b: b / DEG };
}

/* ------------------------------------------------------------------ */
/*  System definitions                                                 */
/* ------------------------------------------------------------------ */

type SystemSeed = Omit<StarSystem, "galacticL" | "galacticB">;

const SEEDS: SystemSeed[] = [
  {
    id: "proxima",
    name: "Proxima Centauri",
    spectralType: "M5.5Ve",
    constellation: "Centaurus",
    distanceLy: 4.2465,
    raDeg: 217.429,
    decDeg: -62.6795,
    starMassSun: 0.1221,
    starRadiusSun: 0.1542,
    starTempK: 3042,
    accent: "#ff9c6e",
    tagline: "The nearest star to the Sun, and it has a world.",
    description:
      "A faint, flaring red dwarf in the Alpha Centauri triple system, and the closest star to the Solar System. In 2016 astronomers found Proxima b, a planet a little heavier than Earth on an 11-day orbit in the star's habitable zone; a second, smaller world, Proxima d, was confirmed in 2025.",
    fact: "Proxima b receives roughly 70% of the starlight Earth gets from the Sun, and it is probably tidally locked, with one hemisphere in permanent day.",
    planets: [
      {
        id: "b",
        kind: "Temperate rocky world",
        tagline: "The closest known exoplanet.",
        description:
          "A terrestrial world a little more massive than Earth, orbiting in the habitable zone of the nearest star to the Sun. It is probably tidally locked, so any atmosphere would have to carry heat from the day side to the night side.",
        fact: "Because Proxima is so faint, Proxima b's habitable-zone orbit is only about 7.5 million kilometres from the star — a twentieth of Mercury's distance from the Sun.",
        radiusEarth: null,
        massEarth: 1.07,
        massIsMinimum: true,
        semiMajorAxisAU: 0.04857,
        periodDays: 11.186,
        equilibriumTempK: 234,
        inHabitableZone: true,
        discovered: "2016 · radial velocity (HARPS)",
        color: "#b98774",
      },
      {
        id: "d",
        kind: "Hot sub-Earth",
        tagline: "A world lighter than Venus, closer than Mercury.",
        description:
          "A rocky world with at least a quarter of Earth's mass, squeezed close to the star on a five-day orbit. Its discovery was announced in 2022 and independently confirmed in 2025.",
        fact: "Proxima d is the least massive planet known around Proxima Centauri, and it receives about twice the starlight Earth does.",
        radiusEarth: null,
        massEarth: 0.26,
        massIsMinimum: true,
        semiMajorAxisAU: 0.02881,
        periodDays: 5.122,
        equilibriumTempK: 360,
        inHabitableZone: false,
        discovered: "2022 · radial velocity (ESPRESSO)",
        color: "#cf9a86",
      },
    ],
  },
  {
    id: "barnard",
    name: "Barnard's Star",
    spectralType: "M4V",
    constellation: "Ophiuchus",
    distanceLy: 5.963,
    raDeg: 269.452,
    decDeg: 4.693,
    starMassSun: 0.162,
    starRadiusSun: 0.187,
    starTempK: 3195,
    accent: "#ff9a6c",
    tagline: "The closest single star to the Sun — with a sub-Earth.",
    description:
      "A small, ancient red dwarf racing across our sky faster than any other star. After years of radial-velocity monitoring with the VLT's ESPRESSO spectrograph, astronomers confirmed a sub-Earth-mass planet in 2024.",
    fact: "Barnard b completes an orbit in 3.15 days, closer to its star than Mercury is to the Sun, so it is far too hot for liquid water.",
    planets: [
      {
        id: "b",
        kind: "Hot sub-Earth",
        tagline: "A rocky world three times the mass of Mars.",
        description:
          "A sub-Earth-mass planet whose gravity is at most about 0.3–0.4 times Earth's. It was detected from the tiny wobble it raises in Barnard's Star, not by transiting, so its size is unknown.",
        fact: "Three further candidate signals have been reported around Barnard's Star; they await confirmation and are not shown here.",
        radiusEarth: null,
        massEarth: 0.37,
        massIsMinimum: true,
        semiMajorAxisAU: 0.02294,
        periodDays: 3.154,
        equilibriumTempK: 438,
        inHabitableZone: false,
        discovered: "2024 · radial velocity (ESPRESSO)",
        color: "#c98f76",
      },
    ],
  },
  {
    id: "eps-eri",
    name: "Epsilon Eridani",
    starName: "Ran",
    spectralType: "K2V",
    constellation: "Eridanus",
    distanceLy: 10.47,
    raDeg: 53.233,
    decDeg: -9.458,
    starMassSun: 0.82,
    starRadiusSun: 0.735,
    starTempK: 5084,
    accent: "#ffc07a",
    tagline: "A young Sun-like neighbour with a giant and a debris disc.",
    description:
      "An orange dwarf just over ten light-years away, young and active by solar standards. A gas giant orbits inside a broad, dusty debris disc, making this one of the closest analogues we can study of a planetary system still settling down.",
    fact: "Epsilon Eridani is the third-nearest star visible to the naked eye from the Northern Hemisphere, after Alpha Centauri and Sirius.",
    planets: [
      {
        id: "b",
        name: "AEgir",
        kind: "Temperate gas giant",
        tagline: "A Jupiter-sized world on a 7.4-year orbit.",
        description:
          "A gas giant a little lighter than Jupiter, moving on a nearly circular orbit at about 3.5 AU — roughly the distance of asteroid-belt objects from the Sun. Its existence was first reported in 2000 from radial-velocity measurements.",
        fact: "At about 800 million years old, the Epsilon Eridani system is far younger than the 4.6-billion-year-old Solar System, so it is a snapshot of an earlier stage of planet formation.",
        radiusEarth: null,
        massEarth: 248,
        semiMajorAxisAU: 3.53,
        periodDays: 2692,
        equilibriumTempK: null,
        inHabitableZone: false,
        discovered: "2000 · radial velocity",
        color: "#d2a87e",
      },
    ],
  },
  {
    id: "trappist1",
    name: "TRAPPIST-1",
    spectralType: "M8V",
    constellation: "Aquarius",
    distanceLy: 40.66,
    raDeg: 346.622,
    decDeg: -5.041,
    starMassSun: 0.0898,
    starRadiusSun: 0.1192,
    starTempK: 2566,
    accent: "#ff9d76",
    tagline: "Seven Earth-sized worlds around one ultracool dwarf.",
    description:
      "A star barely larger than Jupiter, forty light-years away, that hosts seven confirmed rocky planets. All seven orbit within a region smaller than Mercury's orbit, and three of them — e, f and g — lie in the habitable zone. Their sizes and masses were measured with the Spitzer and TRAPPIST telescopes and with the James Webb Space Telescope.",
    fact: "All seven planets are packed inside Mercury's orbit. From the surface of one TRAPPIST-1 planet, its neighbours could sometimes loom larger in the sky than the Moon does from Earth.",
    planets: [
      {
        id: "b",
        kind: "Hot rocky planet",
        tagline: "Scorched, and probably bare.",
        description:
          "The innermost planet receives more than four times the starlight Earth does. Webb observations of its dayside suggest either bare rock or a thin, hazy atmosphere.",
        fact: "TRAPPIST-1b completes an orbit in 36 hours, and its dayside has been measured at roughly 500 K.",
        radiusEarth: 1.12,
        massEarth: 1.37,
        semiMajorAxisAU: 0.01154,
        periodDays: 1.5109,
        equilibriumTempK: 398,
        inHabitableZone: false,
        discovered: "2016 · transit photometry (TRAPPIST)",
        color: "#d9a07f",
      },
      {
        id: "c",
        kind: "Hot rocky planet",
        tagline: "Venus-sized, and airless or nearly so.",
        description:
          "The second planet out is a little larger and more massive than Earth's twin. Webb observations rule out a thick, Venus-like carbon-dioxide atmosphere.",
        fact: "TRAPPIST-1c takes 2.42 days to circle its star, and its dayside brightness temperature is about 380 K.",
        radiusEarth: 1.1,
        massEarth: 1.31,
        semiMajorAxisAU: 0.01582,
        periodDays: 2.4219,
        equilibriumTempK: 340,
        inHabitableZone: false,
        discovered: "2016 · transit photometry (TRAPPIST)",
        color: "#c9977c",
      },
      {
        id: "d",
        kind: "Warm rocky planet",
        tagline: "The lightest of the seven.",
        description:
          "A small world with only about 40% of Earth's mass, orbiting at the inner edge of the habitable zone. Any hydrogen-rich envelope has been largely ruled out by Webb.",
        fact: "TRAPPIST-1d is about as dense as Mars and is the least massive planet known in the system, at roughly 0.39 Earth masses.",
        radiusEarth: 0.79,
        massEarth: 0.39,
        semiMajorAxisAU: 0.02228,
        periodDays: 4.0496,
        equilibriumTempK: 286,
        inHabitableZone: false,
        discovered: "2016 · transit photometry (TRAPPIST)",
        color: "#d3ac92",
      },
      {
        id: "e",
        kind: "Temperate rocky planet",
        tagline: "The most Earth-like of the family in starlight.",
        description:
          "A rocky world with about 92% of Earth's radius and 0.69 Earth masses, sitting in the habitable zone. Climate models make it the most likely of the seven to have retained liquid water.",
        fact: "TRAPPIST-1e receives about 64% of the starlight Earth does, and it is the planet in this system most often targeted for atmosphere searches.",
        radiusEarth: 0.92,
        massEarth: 0.69,
        semiMajorAxisAU: 0.02928,
        periodDays: 6.0996,
        equilibriumTempK: 250,
        inHabitableZone: true,
        discovered: "2017 · transit photometry (Spitzer)",
        color: "#7fa6bf",
      },
      {
        id: "f",
        kind: "Temperate rocky planet",
        tagline: "Colder than Earth, but still in the zone.",
        description:
          "The fifth planet is a little larger than Earth, with about 1.04 Earth masses and a rocky density. It sits in the habitable zone, though it would need a thicker, greenhouse-rich atmosphere to keep liquid water.",
        fact: "TRAPPIST-1f receives about 37% of the starlight Earth does, placing it near the cold outer half of the habitable zone.",
        radiusEarth: 1.05,
        massEarth: 1.04,
        semiMajorAxisAU: 0.03853,
        periodDays: 9.2065,
        equilibriumTempK: 218,
        inHabitableZone: true,
        discovered: "2017 · transit photometry (Spitzer)",
        color: "#8fa8b8",
      },
      {
        id: "g",
        kind: "Temperate rocky planet",
        tagline: "The largest of the seven.",
        description:
          "The biggest planet in the family by radius, and one of the three in the habitable zone. It is cold on a simple estimate, so it would rely on a substantial atmosphere to keep any surface water liquid.",
        fact: "TRAPPIST-1g receives just over a quarter of Earth's starlight, yet sits inside the habitable zone because its star is so dim and red.",
        radiusEarth: 1.13,
        massEarth: 1.32,
        semiMajorAxisAU: 0.04688,
        periodDays: 12.3529,
        equilibriumTempK: 197,
        inHabitableZone: true,
        discovered: "2017 · transit photometry (Spitzer)",
        color: "#9db4c6",
      },
      {
        id: "h",
        kind: "Cold rocky planet",
        tagline: "The outermost and coldest world.",
        description:
          "A Mars-sized planet on an 18.8-day orbit, the farthest of the seven. It lies beyond the habitable zone in most models, and it has not yet been observed with the Webb telescope.",
        fact: "TRAPPIST-1h was the seventh planet announced, in 2017, and it completes one orbit in 18.77 days.",
        radiusEarth: 0.76,
        massEarth: 0.33,
        semiMajorAxisAU: 0.06193,
        periodDays: 18.767,
        equilibriumTempK: 172,
        inHabitableZone: false,
        discovered: "2017 · transit photometry (Spitzer)",
        color: "#b7c4d2",
      },
    ],
  },
  {
    id: "55-cnc",
    name: "55 Cancri",
    starName: "Copernicus",
    spectralType: "K0IV–V",
    constellation: "Cancer",
    distanceLy: 41.3,
    raDeg: 133.149,
    decDeg: 28.33,
    starMassSun: 0.905,
    starRadiusSun: 0.943,
    starTempK: 5196,
    accent: "#ffc58a",
    tagline: "Five planets, from a lava-world super-Earth to a distant giant.",
    description:
      "A Sun-like star forty light-years away, with five confirmed planets. The innermost, 55 Cancri e, is a super-Earth so close to its star that its year lasts only 17.6 hours; farther out, four giants span a wide range of orbits.",
    fact: "55 Cancri b was the first planet found in a multi-planet system around a main-sequence star outside our own, discovered in 1996.",
    planets: [
      {
        id: "e",
        name: "Janssen",
        kind: "Lava-world super-Earth",
        tagline: "A year that ends before breakfast.",
        description:
          "A dense super-Earth, about eight times Earth's mass and nearly twice its radius, on a 17.6-hour orbit. Its star-facing side may be a sea of molten rock.",
        fact: "55 Cancri e was the first super-Earth found around a star that resembles the Sun, and Spitzer observations showed its dayside glowing at thousands of kelvin.",
        radiusEarth: 1.88,
        massEarth: 8.63,
        semiMajorAxisAU: 0.01544,
        periodDays: 0.7365,
        equilibriumTempK: null,
        inHabitableZone: false,
        discovered: "2004 · radial velocity",
        color: "#c97f63",
      },
      {
        id: "b",
        name: "Galileo",
        kind: "Hot Jupiter",
        tagline: "A giant with a 14.7-day year.",
        description:
          "A gas giant slightly lighter than Jupiter that orbits close to its star, a classic hot Jupiter. Its discovery in 1996 helped show that giant planets can exist in multi-planet systems around Sun-like stars.",
        fact: "Because its orbit is so tight, 55 Cancri b's atmosphere is heated to roughly 1,300 K on the side facing the star.",
        radiusEarth: null,
        massEarth: 262,
        semiMajorAxisAU: 0.115,
        periodDays: 14.65,
        equilibriumTempK: null,
        inHabitableZone: false,
        discovered: "1996 · radial velocity",
        color: "#d8ac84",
      },
      {
        id: "c",
        name: "Brahe",
        kind: "Saturn-mass giant",
        tagline: "A cold giant on a 44-day orbit.",
        description:
          "A gas giant with roughly 0.18 Jupiter masses, orbiting at 0.24 AU. Its presence was confirmed in 2002, after long-term monitoring of the star's wobble.",
        fact: "55 Cancri c receives only a tiny fraction of the starlight that the system's inner super-Earth receives.",
        radiusEarth: null,
        massEarth: 54,
        semiMajorAxisAU: 0.24,
        periodDays: 44.34,
        equilibriumTempK: null,
        inHabitableZone: false,
        discovered: "2002 · radial velocity",
        color: "#cfa27d",
      },
      {
        id: "f",
        name: "Harriot",
        kind: "Neptune-mass giant",
        tagline: "The most recently confirmed planet of the five.",
        description:
          "A giant planet of about 0.15 Jupiter masses — some 50 Earth masses — orbiting at 0.78 AU. Its discovery was announced in 2005 and refined by later observations.",
        fact: "55 Cancri f sits comfortably outside the habitable zone, so its chilly atmosphere is not a candidate for liquid water.",
        radiusEarth: null,
        massEarth: 49,
        semiMajorAxisAU: 0.781,
        periodDays: 260,
        equilibriumTempK: null,
        inHabitableZone: false,
        discovered: "2005 · radial velocity",
        color: "#c7a98e",
      },
      {
        id: "d",
        name: "Lipperhey",
        kind: "Super-Jupiter",
        tagline: "A giant on a 13-year orbit.",
        description:
          "The outermost of the five, a gas giant more massive than Jupiter at about 5.5 AU. It is a long-period world, taking more than thirteen years to complete a single orbit.",
        fact: "55 Cancri d is so far from its star that its year is longer than that of Jupiter, even though its star is slightly smaller than the Sun.",
        radiusEarth: null,
        massEarth: 1233,
        semiMajorAxisAU: 5.5,
        periodDays: 4867,
        equilibriumTempK: null,
        inHabitableZone: false,
        discovered: "2002 · radial velocity",
        color: "#b59c8c",
      },
    ],
  },
  {
    id: "gj1214",
    name: "GJ 1214",
    spectralType: "M4.5V",
    constellation: "Ophiuchus",
    distanceLy: 48.16,
    raDeg: 258.83,
    decDeg: 4.965,
    starMassSun: 0.176,
    starRadiusSun: 0.211,
    starTempK: 3026,
    accent: "#ff9f74",
    tagline: "A nearby sub-Neptune wrapped in haze.",
    description:
      "A red dwarf a little under fifty light-years away, orbited by one of the best-studied small gas planets we know. GJ 1214 b transits its star every 38 hours, letting astronomers read its atmosphere each time it passes.",
    fact: "With a radius about 2.7 times Earth's but a much lower density, GJ 1214 b is a mini-Neptune, likely rich in water or other volatiles.",
    planets: [
      {
        id: "b",
        kind: "Warm sub-Neptune",
        tagline: "A small giant with a high, hazy sky.",
        description:
          "A planet between Earth and Neptune in size, with about eight Earth masses. Its thick, hazy atmosphere blocks most of the starlight that passes through it, making its skies hard to see into.",
        fact: "GJ 1214 b was one of the first transiting super-Earths discovered, in 2009, and it remains a benchmark for how small planets hold on to their atmospheres.",
        radiusEarth: 2.68,
        massEarth: 8.17,
        semiMajorAxisAU: 0.01411,
        periodDays: 1.5804,
        equilibriumTempK: 500,
        inHabitableZone: false,
        discovered: "2009 · transit survey (MEarth)",
        color: "#7fa6c2",
      },
    ],
  },
  {
    id: "lhs1140",
    name: "LHS 1140",
    spectralType: "M4.5V",
    constellation: "Cetus",
    distanceLy: 48.9,
    raDeg: 11.247,
    decDeg: -15.182,
    starMassSun: 0.184,
    starRadiusSun: 0.216,
    starTempK: 3131,
    accent: "#ffa77a",
    tagline: "A rocky super-Earth in the habitable zone next door.",
    description:
      "A quiet red dwarf with at least two known planets. The outer one, LHS 1140 b, is a dense rocky world in the habitable zone and has become a prime target for testing whether small planets around red dwarfs can keep their atmospheres. A second, smaller world on a 3.8-day orbit was reported in 2018; only b is shown here.",
    fact: "LHS 1140 b is about seven times Earth's mass and receives about 43% of the starlight Earth gets, placing it well inside the habitable zone.",
    planets: [
      {
        id: "b",
        kind: "Temperate rocky super-Earth",
        tagline: "One of the best places to look for a thin atmosphere.",
        description:
          "A rocky world 1.4 times Earth's size and about seven times as massive, in the habitable zone of its star. It was found in 2017 by the MEarth survey as it transited its host.",
        fact: "Webb observations have been used to probe LHS 1140 b's atmosphere and to test whether its star-facing side could even hold a liquid-water ocean under an atmosphere.",
        radiusEarth: 1.4,
        massEarth: 6.98,
        semiMajorAxisAU: 0.0936,
        periodDays: 24.737,
        equilibriumTempK: 235,
        inHabitableZone: true,
        discovered: "2017 · transit survey (MEarth)",
        color: "#8fb3bf",
      },
    ],
  },
  {
    id: "51-peg",
    name: "51 Pegasi",
    starName: "Helvetios",
    spectralType: "G2IV",
    constellation: "Pegasus",
    distanceLy: 50.6,
    raDeg: 344.367,
    decDeg: 20.768,
    starMassSun: 1.11,
    starRadiusSun: 1.27,
    starTempK: 5793,
    accent: "#ffe0a3",
    tagline: "Where the first exoplanet around a Sun-like star was found.",
    description:
      "A yellow subgiant about fifty light-years away. In 1995 Michel Mayor and Didier Queloz found a giant planet circling it every 4.2 days, a discovery that changed astronomy and later earned them the Nobel Prize in Physics.",
    fact: "51 Pegasi b is the prototype hot Jupiter: a gas giant at least half Jupiter's mass, orbiting twenty times closer to its star than Mercury does to the Sun.",
    planets: [
      {
        id: "b",
        name: "Dimidium",
        kind: "Hot Jupiter",
        tagline: "The first exoplanet found around a Sun-like star.",
        description:
          "A gas giant of at least 0.46 Jupiter masses on a 4.23-day orbit. Its discovery in 1995 showed that giant planets can orbit extremely close to their stars, a class nobody expected to exist.",
        fact: "Dimidium is heated to roughly 1,300 K, and its discovery opened the hot-Jupiter era of exoplanet science.",
        radiusEarth: null,
        massEarth: 146,
        massIsMinimum: true,
        semiMajorAxisAU: 0.0527,
        periodDays: 4.2308,
        equilibriumTempK: 1300,
        inHabitableZone: false,
        discovered: "1995 · radial velocity (ELODIE)",
        color: "#e0b58a",
      },
    ],
  },
  {
    id: "toi700",
    name: "TOI-700",
    spectralType: "M2V",
    constellation: "Dorado",
    distanceLy: 101.4,
    raDeg: 97.0,
    decDeg: -65.578,
    starMassSun: 0.41,
    starRadiusSun: 0.42,
    starTempK: 3480,
    accent: "#ffb081",
    tagline: "An Earth-sized world in the habitable zone, found by TESS.",
    description:
      "A quiet red dwarf just over a hundred light-years away in the southern constellation Dorado. NASA's TESS mission found four confirmed planets, including two — d and e — that are roughly Earth-sized and sit in the habitable zone.",
    fact: "TOI-700 d was the first Earth-sized planet in a habitable zone discovered by NASA's Transiting Exoplanet Survey Satellite, in January 2020.",
    planets: [
      {
        id: "b",
        kind: "Hot rocky world",
        tagline: "Almost exactly Earth-sized, but far too close.",
        description:
          "A rocky planet slightly larger than Earth on a ten-day orbit. It was the innermost of the planets TESS detected and is well inside the habitable zone.",
        fact: "TOI-700 b receives far too much starlight for liquid water, but its size makes it a useful anchor for comparing the family.",
        radiusEarth: 1.04,
        massEarth: null,
        semiMajorAxisAU: 0.0637,
        periodDays: 9.977,
        equilibriumTempK: null,
        inHabitableZone: false,
        discovered: "2020 · transit photometry (TESS)",
        color: "#d1a285",
      },
      {
        id: "e",
        kind: "Temperate rocky world",
        tagline: "An Earth-sized planet with a 28-day year.",
        description:
          "A small planet, about 95% of Earth's radius, on a 27.8-day orbit in the habitable zone. Its discovery was announced in 2023 alongside TOI-700 d.",
        fact: "TOI-700 e orbits between the star and its better-known sibling d, and both are thought to be tidally locked.",
        radiusEarth: 0.95,
        massEarth: null,
        semiMajorAxisAU: 0.134,
        periodDays: 27.81,
        equilibriumTempK: null,
        inHabitableZone: true,
        discovered: "2023 · transit photometry (TESS)",
        color: "#86aab4",
      },
      {
        id: "d",
        kind: "Temperate rocky world",
        tagline: "The first Earth-sized habitable-zone planet from TESS.",
        description:
          "A dense, rocky planet about 1.1 times Earth's radius and more massive than Earth, receiving roughly 88% of the starlight Earth gets. It completes an orbit in 37.4 days.",
        fact: "Unlike many red-dwarf hosts, TOI-700 showed no white-light flares during eleven months of TESS observations, which makes it easier to imagine d holding an atmosphere.",
        radiusEarth: 1.16,
        massEarth: 2.4,
        semiMajorAxisAU: 0.161,
        periodDays: 37.423,
        equilibriumTempK: 269,
        inHabitableZone: true,
        discovered: "2020 · transit photometry (TESS)",
        color: "#8aa9c2",
      },
    ],
  },
  {
    id: "hd209458",
    name: "HD 209458",
    spectralType: "G0V",
    constellation: "Pegasus",
    distanceLy: 157,
    raDeg: 330.795,
    decDeg: 18.884,
    starMassSun: 1.2,
    starRadiusSun: 1.2,
    starTempK: 6092,
    accent: "#ffe2b0",
    tagline: "The first exoplanet ever caught crossing its star.",
    description:
      "A Sun-like star about 157 light-years away whose planet, HD 209458 b, was the first known transiting exoplanet. That lucky alignment let astronomers measure a planet's size and, for the first time, sample an alien atmosphere.",
    fact: "HD 209458 b was the first transiting exoplanet discovered, in 1999, and the first whose atmosphere was found to contain hydrogen, carbon and oxygen.",
    planets: [
      {
        id: "b",
        name: "Osiris",
        kind: "Evaporating hot Jupiter",
        tagline: "A giant slowly boiling away into space.",
        description:
          "A gas giant a little lighter than Jupiter but larger in radius, orbiting on a 3.52-day orbit. Its outer atmosphere is heated enough to escape, forming a comet-like tail of gas trailing behind it.",
        fact: "Osiris passes in front of its star every 3.52 days, and its atmosphere has been detected in transit — a first for an exoplanet.",
        radiusEarth: 15.1,
        massEarth: 232,
        semiMajorAxisAU: 0.04747,
        periodDays: 3.52475,
        equilibriumTempK: 1450,
        inHabitableZone: false,
        discovered: "1999 · radial velocity and transit",
        color: "#e7b08c",
      },
    ],
  },
  {
    id: "kepler186",
    name: "Kepler-186",
    spectralType: "M1V",
    constellation: "Cygnus",
    distanceLy: 579,
    raDeg: 298.65,
    decDeg: 43.95,
    starMassSun: 0.544,
    starRadiusSun: 0.523,
    starTempK: 3788,
    accent: "#ffab7c",
    tagline: "Five small planets, one of them the first habitable-zone Earth-sized find.",
    description:
      "A red dwarf in the summer constellation Cygnus, about 580 light-years away, with five confirmed planets discovered by the Kepler space telescope. The outermost, Kepler-186 f, was the first Earth-sized planet found in another star's habitable zone.",
    fact: "Kepler-186f was announced in 2014. It is only about 10% larger than Earth, though its red-dwarf sun emits most of its light in the infrared.",
    planets: [
      {
        id: "b",
        kind: "Hot rocky world",
        tagline: "The innermost of the five.",
        description:
          "A planet a little larger than Earth on a 3.9-day orbit. It receives far too much starlight to hold liquid water and is probably tidally locked.",
        fact: "Kepler-186b was one of five planets found by watching the same star dim repeatedly over four years.",
        radiusEarth: 1.07,
        massEarth: null,
        semiMajorAxisAU: 0.0343,
        periodDays: 3.887,
        equilibriumTempK: null,
        inHabitableZone: false,
        discovered: "2014 · transit photometry (Kepler)",
        color: "#cf987f",
      },
      {
        id: "c",
        kind: "Hot rocky world",
        tagline: "A seven-day year.",
        description:
          "A small planet about 1.25 times Earth's size on a 7.3-day orbit. With four other worlds packed inside one astronomical unit, the system is a compact family of rocky planets.",
        fact: "Kepler-186c orbits at only about 0.045 AU, roughly one-ninth of Mercury's distance from the Sun.",
        radiusEarth: 1.25,
        massEarth: null,
        semiMajorAxisAU: 0.0451,
        periodDays: 7.267,
        equilibriumTempK: null,
        inHabitableZone: false,
        discovered: "2014 · transit photometry (Kepler)",
        color: "#c99a84",
      },
      {
        id: "d",
        kind: "Warm rocky world",
        tagline: "A larger, hotter sibling of Earth.",
        description:
          "The largest of the inner planets of Kepler-186, about 1.4 times Earth's radius and orbiting every 13.3 days. Like its inner neighbours, it lies well inside the habitable zone.",
        fact: "Kepler-186d is roughly 40% larger than Earth but orbits in only two weeks because its star is so faint.",
        radiusEarth: 1.4,
        massEarth: null,
        semiMajorAxisAU: 0.0781,
        periodDays: 13.343,
        equilibriumTempK: null,
        inHabitableZone: false,
        discovered: "2014 · transit photometry (Kepler)",
        color: "#c7a082",
      },
      {
        id: "e",
        kind: "Warm rocky world",
        tagline: "The fourth planet, still too close for comfort.",
        description:
          "A planet about 1.27 times Earth's radius on a 22.4-day orbit. It is probably rocky and tidally locked, with a star-facing side that is far too hot.",
        fact: "Kepler-186e lies at about 0.11 AU, just inside the outer edge of the system's optimistic habitable zone in some models.",
        radiusEarth: 1.27,
        massEarth: null,
        semiMajorAxisAU: 0.11,
        periodDays: 22.407,
        equilibriumTempK: null,
        inHabitableZone: false,
        discovered: "2014 · transit photometry (Kepler)",
        color: "#b99a8b",
      },
      {
        id: "f",
        kind: "Temperate rocky world",
        tagline: "The first Earth-sized planet in another habitable zone.",
        description:
          "A planet only about 1.17 times Earth's radius, orbiting its faint red star every 130 days at 0.43 AU. It sits in the habitable zone, where a rocky surface could, with the right atmosphere, hold liquid water.",
        fact: "Kepler-186f receives about a third of the starlight Earth gets. Because its star is cooler than the Sun, the habitable zone lies much closer in.",
        radiusEarth: 1.17,
        massEarth: null,
        semiMajorAxisAU: 0.432,
        periodDays: 129.94,
        equilibriumTempK: 217,
        inHabitableZone: true,
        discovered: "2014 · transit photometry (Kepler)",
        color: "#8aa9b6",
      },
    ],
  },
  {
    id: "kepler452",
    name: "Kepler-452",
    spectralType: "G2V",
    constellation: "Cygnus",
    distanceLy: 1810,
    raDeg: 296.0,
    decDeg: 44.277,
    starMassSun: 1.04,
    starRadiusSun: 1.11,
    starTempK: 5757,
    accent: "#ffe3b6",
    tagline: "A Sun-like star with a planet on a 385-day orbit.",
    description:
      "A yellow dwarf in Cygnus that resembles the Sun in mass, radius and temperature, though it is about 1.5 billion years older. Its single known planet, Kepler-452 b, circles in the habitable zone at almost exactly Earth's distance.",
    fact: "Kepler-452 b was announced in 2015 as the first near-Earth-size planet found in the habitable zone of a Sun-like star. It is about 60% larger than Earth.",
    planets: [
      {
        id: "b",
        kind: "Super-Earth in the habitable zone",
        tagline: "A larger Earth with a year of 385 days.",
        description:
          "A planet about 1.6 times Earth's radius, orbiting in the habitable zone of a star very like the Sun. It receives roughly 10% more energy than Earth, and its 385-day year is only slightly longer than our own.",
        fact: "Its host star is about 6 billion years old, roughly 1.5 billion years older than the Sun, so the system is a preview of our own solar system's future.",
        radiusEarth: 1.63,
        massEarth: null,
        semiMajorAxisAU: 1.046,
        periodDays: 384.84,
        equilibriumTempK: 265,
        inHabitableZone: true,
        discovered: "2015 · transit photometry (Kepler)",
        color: "#9fb2ac",
      },
    ],
  },
];

export const STAR_SYSTEMS: StarSystem[] = SEEDS.map((seed) => {
  const { l, b } = toGalactic(seed.raDeg, seed.decDeg);
  return { ...seed, galacticL: l, galacticB: b };
});

export const SYSTEM_BY_ID: Record<string, StarSystem> = STAR_SYSTEMS.reduce(
  (map, system) => {
    map[system.id] = system;
    return map;
  },
  {} as Record<string, StarSystem>,
);

export function getSystem(id: string): StarSystem {
  return SYSTEM_BY_ID[id] ?? STAR_SYSTEMS[0];
}

/* ------------------------------------------------------------------ */
/*  Body keys and navigation                                           */
/* ------------------------------------------------------------------ */

export const STAR_KEY = "star";

/** All selectable bodies in a system, in orbital order. */
export function systemBodyKeys(system: StarSystem): string[] {
  return [STAR_KEY, ...system.planets.map((planet) => planet.id)];
}

export function nextSystemBodyKey(
  system: StarSystem,
  key: string,
  direction: 1 | -1,
): string {
  const keys = systemBodyKeys(system);
  const index = Math.max(0, keys.indexOf(key));
  return keys[(index + direction + keys.length) % keys.length];
}

/* ------------------------------------------------------------------ */
/*  Formatting helpers                                                 */
/* ------------------------------------------------------------------ */

export function formatDistance(kly: number): string {
  return `${Math.round(kly / KPC_TO_LY * 10).toFixed(1)} pc`;
}

export function formatEarthMasses(massEarth: number): string {
  if (massEarth >= 100) {
    return `${(massEarth / 317.83).toFixed(2)} M♃ (${Math.round(massEarth)} M⊕)`;
  }
  if (massEarth >= 10) return `${Math.round(massEarth)} M⊕`;
  return `${massEarth.toFixed(2).replace(/0$/, "")} M⊕`;
}

export function formatEarthRadius(radiusEarth: number | null): string {
  if (radiusEarth === null) return "Not measured";
  if (radiusEarth >= 8) return `${(radiusEarth / 11.21).toFixed(2)} R♃`;
  return `${radiusEarth.toFixed(2).replace(/0$/, "")} R⊕`;
}

export function formatTemperature(kelvin: number | null): string {
  if (kelvin === null) return "Not estimated";
  const celsius = Math.round(kelvin - 273.15);
  return `${Math.round(kelvin)} K (${celsius} °C)`;
}

export function formatPeriod(periodDays: number): string {
  if (periodDays < 2) return `${(periodDays * 24).toFixed(1)} hours`;
  if (periodDays < 400) return `${periodDays.toFixed(2).replace(/0$/, "")} days`;
  return `${(periodDays / 365.25).toFixed(2).replace(/0$/, "")} years`;
}

/**
 * Distance of the Sun's neighbourhood marker in the galaxy view, in galaxy
 * scene units. All systems here lie within a few tens of units of the Sun.
 */
export const NEAREST_SYSTEM_RADIUS_LY = Math.min(
  ...STAR_SYSTEMS.map((system) => system.distanceLy),
);

/* ------------------------------------------------------------------ */
/*  UI content: star-system overview, sources and caveats              */
/* ------------------------------------------------------------------ */

export const STAR_SOURCES = [
  {
    label: "NASA Exoplanet Exploration — Planets Beyond our Solar System",
    url: "https://science.nasa.gov/exoplanets/",
    note: "NASA's public hub for confirmed exoplanets, discovery stories and mission results.",
  },
  {
    label: "NASA Exoplanet Archive (Caltech/IPAC)",
    url: "https://exoplanetarchive.ipac.caltech.edu/",
    note: "The live catalogue from which planet radii, masses, orbital periods and equilibrium temperatures in this atlas are drawn (rounded here).",
  },
  {
    label: "NASA Exoplanet Catalog — TOI-700 d",
    url: "https://science.nasa.gov/exoplanet-catalog/toi-700-d/",
    note: "A worked example of the catalogue's per-planet data and references; the archive entry for each world is one search away.",
  },
  {
    label: "TRAPPIST-1 system parameters — Agol et al. (2021), NASA Exoplanet Archive",
    url: "https://exoplanetarchive.ipac.caltech.edu/overview/TRAPPIST-1",
    note: "Radii, masses, periods and zero-albedo equilibrium temperatures for all seven planets.",
  },
  {
    label: "Barnard's Star b — González Hernández et al. (2024), ESPRESSO/VLT",
    url: "https://arxiv.org/abs/2410.00569",
    note: "Discovery of the sub-Earth-mass planet on a 3.15-day orbit, with minimum mass and equilibrium temperature.",
  },
  {
    label: "Proxima Centauri d — NASA Exoplanet Catalog",
    url: "https://science.nasa.gov/exoplanet-catalog/proxima-centauri-d/",
    note: "A second planet around the nearest star, confirmed in 2025.",
  },
];

export const STAR_SYSTEM_DISCLAIMER =
  "Planet radii, masses, orbits and periods are rounded from published measurements catalogued by NASA's Exoplanet Archive; some masses are minimum values and some radii are unmeasured. Host-star properties follow the same catalogue. No exoplanet has been photographed as a disc: colours, surface detail, relative sizes and orbit spacing in the scene are illustrative, and orbital periods are shown greatly accelerated.";

export const GALAXY_LOCAL_NEIGHBOURHOOD_NOTE =
  "Every star in this directory lies within about 1,800 light-years of the Sun. On the galaxy map above, one unit is 1,000 light-years, so all of them sit inside the Sun's marker. The reconstruction's arms and bar are drawn from the parameters cited below; the stars you can visit are real, nearby systems with confirmed planets.";
