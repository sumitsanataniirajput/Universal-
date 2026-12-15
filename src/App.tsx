import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import DetailsPanel from "./components/DetailsPanel";
import GalaxyPanel from "./components/GalaxyPanel";
import SystemPanel from "./components/SystemPanel";
import TimeControls from "./components/TimeControls";
import { GalaxyIcon, SolarIcon, StarIcon } from "./components/GalaxyIcons";
import {
  MouseHintIcon,
  OrreryMark,
  OverviewIcon,
  TouchHintIcon,
} from "./components/icons";
import GalaxyView from "./galaxy/GalaxyView";
import {
  FEATURE_BY_ID,
  GALAXY_VIEW_ORDER,
  type GalaxyFeatureId,
  type GalaxyViewId,
} from "./galaxy/data";
import SolarSystem from "./solar/SolarSystem";
import {
  BODIES,
  BODY_BY_ID,
  siblingBody,
  type BodyId,
} from "./solar/data";
import StarSystemView from "./stars/StarSystemView";
import {
  STAR_KEY,
  STAR_SYSTEMS,
  SYSTEM_BY_ID,
  nextSystemBodyKey,
} from "./stars/data";
import { cn } from "./utils/cn";

type Mode = "solar" | "galaxy" | "system";

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);

  return matches;
}

/** Pointer-appropriate control hint, shared by the header and mobile labels. */
function ControlHint({ scale }: { scale: Mode }) {
  const galaxy = scale === "galaxy";
  const system = scale === "system";

  return (
    <>
      <MouseHintIcon className="hint-icon hint-fine" />
      <TouchHintIcon className="hint-icon hint-coarse" />
      <span className="hint-fine">
        <span>Drag to orbit</span>
        <span className="hint-dot" aria-hidden="true">
          ·
        </span>
        <span>Scroll to zoom</span>
        <span className="hint-extra">
          <span className="hint-dot" aria-hidden="true">
            ·
          </span>
          <span>{galaxy ? "Select the Sun to dive in" : system ? "Select a planet" : "Click a world"}</span>
        </span>
      </span>
      <span className="hint-coarse">
        <span>Drag to orbit</span>
        <span className="hint-dot" aria-hidden="true">
          ·
        </span>
        <span>Pinch to zoom</span>
        <span className="hint-extra">
          <span className="hint-dot" aria-hidden="true">
            ·
          </span>
          <span>{galaxy ? "Tap Sun to dive in" : system ? "Tap a planet" : "Tap a world"}</span>
        </span>
      </span>
    </>
  );
}

/** Panel covers the bottom on small screens; the header sits above it on desktop. */
const PANEL_GUTTER = 24;
const PANEL_BOTTOM_OFFSET = 8;

interface ViewInset {
  x: number;
  y: number;
  freeW: number;
  freeH: number;
}

const EMPTY_INSET: ViewInset = { x: 0, y: 0, freeW: 0, freeH: 0 };

function sameInset(a: ViewInset, b: ViewInset): boolean {
  return (
    Math.abs(a.x - b.x) < 0.5 &&
    Math.abs(a.y - b.y) < 0.5 &&
    Math.abs(a.freeW - b.freeW) < 0.5 &&
    Math.abs(a.freeH - b.freeH) < 0.5
  );
}

export default function App() {
  /* ----------------------------- solar state ---------------------------- */
  const [selectedId, setSelectedId] = useState<BodyId | null>(null);
  const [lastBodyId, setLastBodyId] = useState<BodyId>("earth");
  const [timeScale, setTimeScale] = useState(1);
  const [overviewSignal, setOverviewSignal] = useState(0);
  const [viewInset, setViewInset] = useState<ViewInset>(EMPTY_INSET);
  const [ready, setReady] = useState(false);
  const [sceneError, setSceneError] = useState<string | null>(null);

  /* ---------------------------- galaxy state ---------------------------- */
  const [mode, setMode] = useState<Mode>("solar");
  /** The galaxy layer is created on first use, then kept for instant returns. */
  const [galaxyMounted, setGalaxyMounted] = useState(false);
  const [galaxySelection, setGalaxySelection] = useState<GalaxyViewId>("overview");
  const [galaxyPanelOpen, setGalaxyPanelOpen] = useState(false);
  const [galaxyInset, setGalaxyInset] = useState<ViewInset>(EMPTY_INSET);
  const [galaxyOverviewSignal, setGalaxyOverviewSignal] = useState(0);
  const [galaxyDescendSignal, setGalaxyDescendSignal] = useState(0);

  /* ------------------------- star-system state -------------------------- */
  const [systemId, setSystemId] = useState<string>("trappist1");
  const [systemBodyKey, setSystemBodyKey] = useState<string>(STAR_KEY);
  const [systemPanelOpen, setSystemPanelOpen] = useState(false);
  const [systemInset, setSystemInset] = useState<ViewInset>(EMPTY_INSET);
  const [systemOverviewSignal, setSystemOverviewSignal] = useState(0);
  const system = SYSTEM_BY_ID[systemId] ?? STAR_SYSTEMS[0];

  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const panelRef = useRef<HTMLElement | null>(null);
  const galaxyPanelRef = useRef<HTMLElement | null>(null);
  const systemPanelRef = useRef<HTMLElement | null>(null);

  const selectedBody = selectedId ? BODY_BY_ID[selectedId] : null;
  const panelBody = BODY_BY_ID[lastBodyId];
  const solarOpen = mode === "solar" && selectedId !== null;
  const heroHidden = !(mode === "solar" && selectedId === null);
  const selectedIndex = selectedId
    ? BODIES.findIndex((body) => body.id === selectedId)
    : -1;

  /* --------------------------- solar callbacks -------------------------- */

  const selectBody = useCallback((id: BodyId) => {
    setSelectedId(id);
    setLastBodyId(id);
    setMode("solar");
  }, []);

  const closeDetails = useCallback(() => {
    setSelectedId(null);
  }, []);

  const handleSceneReady = useCallback(() => setReady(true), []);
  const handleSceneError = useCallback((message: string) => {
    setSceneError(message);
    setReady(false);
  }, []);

  const goToSibling = (direction: 1 | -1) => {
    if (!selectedId) return;
    const next = siblingBody(selectedId, direction);
    setSelectedId(next.id);
    setLastBodyId(next.id);
  };

  /* -------------------------- scale transitions ------------------------- */

  const enterGalaxy = useCallback(() => {
    if (mode === "galaxy") return;
    setGalaxyMounted(true);
    setMode("galaxy");
    setSelectedId(null);
    setGalaxySelection("overview");
    setGalaxyPanelOpen(isDesktop);
  }, [mode, isDesktop]);

  const enterSolarOverview = useCallback(() => {
    setMode("solar");
    setGalaxyPanelOpen(false);
    setSelectedId(null);
    setOverviewSignal((value) => value + 1);
  }, []);

  const requestMode = useCallback(
    (nextMode: Mode) => {
      if (nextMode === mode) return;
      if (nextMode === "galaxy") enterGalaxy();
      else enterSolarOverview();
    },
    [mode, enterGalaxy, enterSolarOverview],
  );

  /** Called when the galaxy's dive into the Sun finishes: hand over to the orrery. */
  const handleGalaxyDescended = useCallback(() => {
    setMode("solar");
    setGalaxyPanelOpen(false);
    setSelectedId("sun");
    setLastBodyId("sun");
  }, []);

  const selectGalaxyFeature = useCallback((id: GalaxyFeatureId) => {
    setGalaxySelection(id);
    setGalaxyPanelOpen(true);
  }, []);

  const closeGalaxyPanel = useCallback(() => setGalaxyPanelOpen(false), []);

  /** Leave the orrery or the galaxy for a real star system with known planets. */
  const visitSystem = useCallback(
    (id: string) => {
      setSystemId(id);
      setSystemBodyKey(STAR_KEY);
      setGalaxyPanelOpen(false);
      setGalaxySelection("overview");
      setMode("system");
      setSystemPanelOpen(isDesktop);
      setSystemOverviewSignal((value) => value + 1);
    },
    [isDesktop],
  );

  const selectSystemBody = useCallback((key: string) => {
    setSystemBodyKey(key);
    setSystemPanelOpen(true);
  }, []);

  const closeSystemPanel = useCallback(() => setSystemPanelOpen(false), []);

  const stepSystemBody = useCallback(
    (direction: 1 | -1) => {
      setSystemBodyKey((previous) => nextSystemBodyKey(system, previous, direction));
    },
    [system],
  );

  const exitToGalaxy = useCallback(() => {
    setMode("galaxy");
    setSystemPanelOpen(false);
    setGalaxySelection("overview");
    setGalaxyPanelOpen(isDesktop);
    setGalaxyOverviewSignal((value) => value + 1);
  }, [isDesktop]);

  const ctaEnterSolar = useCallback(() => {
    setGalaxyDescendSignal((value) => value + 1);
  }, []);

  const stepGalaxy = useCallback(
    (direction: 1 | -1) => {
      const index = Math.max(0, GALAXY_VIEW_ORDER.indexOf(galaxySelection));
      const next =
        GALAXY_VIEW_ORDER[
          (index + direction + GALAXY_VIEW_ORDER.length) % GALAXY_VIEW_ORDER.length
        ];
      setGalaxySelection(next);
      // Stepping to a mapped structure returns the camera to the full galaxy
      // so that its label is visible; the Sun entry glides toward the Sun.
      if (next !== "sun") setGalaxyOverviewSignal((value) => value + 1);
    },
    [galaxySelection],
  );

  const handleOverview = useCallback(() => {
    if (mode === "galaxy") {
      setGalaxySelection("overview");
      setGalaxyOverviewSignal((value) => value + 1);
      return;
    }
    setSelectedId(null);
    setOverviewSignal((value) => value + 1);
  }, [mode]);

  /* ------------------------------- effects ------------------------------ */

  // On desktop the galaxy atlas is docked while exploring at galaxy scale; on
  // small screens it starts closed so the galaxy is the first thing seen.
  useEffect(() => {
    if (mode === "galaxy") setGalaxyPanelOpen(isDesktop);
  }, [isDesktop, mode]);

  // The star-system atlas is docked on desktop and a sheet on smaller screens.
  useEffect(() => {
    if (mode === "system") setSystemPanelOpen(isDesktop);
  }, [isDesktop, mode]);

  // Keyboard: Escape returns to the system, left/right arrows step through worlds.
  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setSelectedId(null);
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        const target = event.target as HTMLElement | null;
        if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
        event.preventDefault();
        const next = siblingBody(selectedId, event.key === "ArrowRight" ? 1 : -1);
        setSelectedId(next.id);
        setLastBodyId(next.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedId]);

  // Galaxy keyboard shortcuts: Escape pulls back to the overview; with the
  // atlas open, left/right step through entries like the solar panel does.
  useEffect(() => {
    if (mode !== "galaxy") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setGalaxySelection("overview");
        setGalaxyOverviewSignal((value) => value + 1);
        if (!isDesktop) setGalaxyPanelOpen(false);
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (!galaxyPanelOpen) return;
        if (target && (target.tagName === "BUTTON" || target.tagName === "A")) return;
        event.preventDefault();
        stepGalaxy(event.key === "ArrowRight" ? 1 : -1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, isDesktop, galaxyPanelOpen, stepGalaxy]);

  // Star-system shortcuts: Escape returns to the Milky Way, and with the panel
  // open the arrow keys step from the host star through its planets.
  useEffect(() => {
    if (mode !== "system") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        exitToGalaxy();
        return;
      }
      if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && systemPanelOpen) {
        if (target && (target.tagName === "BUTTON" || target.tagName === "A")) return;
        event.preventDefault();
        stepSystemBody(event.key === "ArrowRight" ? 1 : -1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, systemPanelOpen, stepSystemBody, exitToGalaxy]);

  // Keep a focused solar body in the middle of the area not covered by its panel.
  useLayoutEffect(() => {
    if (mode !== "solar" || !selectedId) {
      setViewInset((previous) => (sameInset(previous, EMPTY_INSET) ? previous : EMPTY_INSET));
      return;
    }

    const panel = panelRef.current;
    if (!panel) return;

    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      if (isDesktop) {
        // The world sits in the band to the left of the panel. Vertically we
        // reserve room for the header and the dock.
        const x = (panel.offsetWidth + PANEL_GUTTER) / 2;
        const next = {
          x,
          y: 0,
          freeW: Math.max(80, vw / 2 - x),
          freeH: Math.max(80, vh / 2 - 86),
        };
        setViewInset((previous) => (sameInset(previous, next) ? previous : next));
      } else {
        // On phones the world sits between the header and the bottom sheet:
        // shift the optical centre down to the middle of that gap.
        const headerReserve = vh < 700 ? 66 : 78;
        const y = Math.max(
          0,
          (panel.offsetHeight + PANEL_BOTTOM_OFFSET - headerReserve) / 2,
        );
        const next = {
          x: 0,
          y,
          freeW: Math.max(60, vw / 2 - 8),
          freeH: Math.max(
            60,
            (vh - panel.offsetHeight - PANEL_BOTTOM_OFFSET - headerReserve) / 2,
          ),
        };
        setViewInset((previous) => (sameInset(previous, next) ? previous : next));
      }
    };

    measure();
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(panel);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [mode, selectedId, isDesktop]);

  // Frame the galaxy (and later the Sun) in the area the atlas does not cover.
  useLayoutEffect(() => {
    if (mode !== "galaxy" || !galaxyMounted) {
      setGalaxyInset((previous) => (sameInset(previous, EMPTY_INSET) ? previous : EMPTY_INSET));
      return;
    }

    const panel = galaxyPanelRef.current;
    if (!panel) return;

    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      if (!galaxyPanelOpen) {
        setGalaxyInset((previous) =>
          sameInset(previous, EMPTY_INSET) ? previous : EMPTY_INSET,
        );
        return;
      }

      if (isDesktop) {
        // Docked atlas: fit and centre the galaxy in the free band on its left.
        const x = (panel.offsetWidth + PANEL_GUTTER) / 2;
        const next = {
          x,
          y: 0,
          freeW: Math.max(80, vw / 2 - x),
          freeH: Math.max(80, vh / 2 - 86),
        };
        setGalaxyInset((previous) => (sameInset(previous, next) ? previous : next));
      } else {
        // Bottom sheet on phones: lift the optical centre above the sheet so a
        // focused Sun remains visible while the user pinches to zoom in. The
        // overview fit keeps its full-viewport reach (freeW/freeH stay zero).
        const headerReserve = vh < 700 ? 66 : 78;
        const y = Math.max(
          0,
          (panel.offsetHeight + PANEL_BOTTOM_OFFSET - headerReserve) / 2,
        );
        const next = { x: 0, y, freeW: 0, freeH: 0 };
        setGalaxyInset((previous) => (sameInset(previous, next) ? previous : next));
      }
    };

    measure();
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(panel);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [mode, galaxyMounted, galaxyPanelOpen, galaxySelection, isDesktop]);

  // Frame the selected star system in the area its atlas leaves uncovered.
  useLayoutEffect(() => {
    if (mode !== "system" || !systemPanelOpen) {
      setSystemInset((previous) => (sameInset(previous, EMPTY_INSET) ? previous : EMPTY_INSET));
      return;
    }

    const panel = systemPanelRef.current;
    if (!panel) return;

    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      if (isDesktop) {
        const x = (panel.offsetWidth + PANEL_GUTTER) / 2;
        const next = {
          x,
          y: 0,
          freeW: Math.max(80, vw / 2 - x),
          freeH: Math.max(80, vh / 2 - 86),
        };
        setSystemInset((previous) => (sameInset(previous, next) ? previous : next));
      } else {
        const headerReserve = vh < 700 ? 66 : 78;
        const y = Math.max(0, (panel.offsetHeight + PANEL_BOTTOM_OFFSET - headerReserve) / 2);
        const next = {
          x: 0,
          y,
          freeW: Math.max(60, vw / 2 - 8),
          freeH: Math.max(
            60,
            (vh - panel.offsetHeight - PANEL_BOTTOM_OFFSET - headerReserve) / 2,
          ),
        };
        setSystemInset((previous) => (sameInset(previous, next) ? previous : next));
      }
    };

    measure();
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(panel);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [mode, systemPanelOpen, isDesktop, systemId]);

  /* ------------------------------ rendering ----------------------------- */

  let statusText = "";
  if (mode === "solar" && selectedBody) {
    statusText = `${selectedBody.name} selected. Details are open${
      selectedIndex >= 0 ? `, world ${selectedIndex + 1} of ${BODIES.length}` : ""
    }.`;
  } else if (mode === "galaxy") {
    statusText =
      galaxySelection === "overview"
        ? "Milky Way overview. Select the Sun and zoom in to enter the Solar System."
        : galaxySelection === "sun"
          ? "The Sun selected. Zoom in to enter the Solar System, or use the button in the atlas."
          : `${FEATURE_BY_ID[galaxySelection].name} selected. Its atlas entry is open.`;
  } else if (mode === "system") {
    const planet = system.planets.find((item) => item.id === systemBodyKey);
    statusText = planet
      ? `${system.name} ${planet.id} selected. Its exoplanet entry is open.`
      : `${system.name} star system. Select a planet to open its entry.`;
  }

  return (
    <main
      className="app-shell"
      data-mode={mode}
      data-selected={mode === "solar" && selectedId !== null ? "true" : "false"}
      data-ready={ready && !sceneError ? "true" : "false"}
    >
      <div
        className={cn(
          "scene-layer",
          "solar-layer",
          mode === "solar" ? "is-active" : "is-inactive",
        )}
        aria-hidden={mode !== "solar"}
        inert={mode !== "solar"}
      >
        <SolarSystem
          active={mode === "solar"}
          selectedId={selectedId}
          timeScale={timeScale}
          overviewSignal={overviewSignal}
          viewInset={viewInset}
          onSelect={selectBody}
          onReady={handleSceneReady}
          onError={handleSceneError}
          onZoomOutEdge={enterGalaxy}
        />
      </div>

      {galaxyMounted ? (
        <div
          className={cn(
            "scene-layer",
            "galaxy-layer",
            mode === "galaxy" ? "is-active" : "is-inactive",
          )}
          aria-hidden={mode !== "galaxy"}
          inert={mode !== "galaxy"}
        >
          <GalaxyView
            active={mode === "galaxy"}
            selection={galaxySelection}
            viewInset={galaxyInset}
            overviewSignal={galaxyOverviewSignal}
            descendSignal={galaxyDescendSignal}
            onSelectFeature={selectGalaxyFeature}
            onDescend={handleGalaxyDescended}
            onError={handleSceneError}
          />
        </div>
      ) : null}

      {mode === "system" ? (
        <div className="scene-layer system-layer is-active">
          <StarSystemView
            key={system.id}
            system={system}
            active={mode === "system"}
            selectedKey={systemBodyKey}
            viewInset={systemInset}
            overviewSignal={systemOverviewSignal}
            onSelectBody={selectSystemBody}
            onError={handleSceneError}
          />
        </div>
      ) : null}

      <header className="site-header">
        <button
          type="button"
          className="brand"
          onClick={handleOverview}
          aria-label={
            mode === "galaxy"
              ? "Orrery — return to the galaxy overview"
              : "Orrery — return to the solar system overview"
          }
        >
          <OrreryMark className="brand-mark" />
          <span className="brand-word">Orrery</span>
          <span className="brand-sub">
            A small atlas
            <br />
            of our neighbourhood
          </span>
        </button>

        <p className="header-hint">
          <ControlHint scale={mode} />
        </p>

        <div className="header-actions">
          {mode === "system" ? (
            <>
              <div className="mode-switch" role="group" aria-label="Current scale: star system">
                <button
                  type="button"
                  className="mode-option"
                  data-active="true"
                  aria-pressed="true"
                  onClick={() => selectSystemBody(STAR_KEY)}
                  aria-label={`${system.name} star system`}
                >
                  <StarIcon className="mode-icon" />
                  <span className="mode-label-long">Star system</span>
                  <span className="mode-label-short">Star</span>
                </button>
              </div>
              <button
                type="button"
                className="overview-button"
                onClick={exitToGalaxy}
                aria-label="Back to the Milky Way"
              >
                <GalaxyIcon className="overview-icon" />
                <span>Milky Way</span>
              </button>
              <button
                type="button"
                className="overview-button"
                onClick={() => {
                  setSystemBodyKey(STAR_KEY);
                  setSystemOverviewSignal((value) => value + 1);
                }}
                aria-label="Overview of this star system"
              >
                <OverviewIcon className="overview-icon" />
                <span>Overview</span>
              </button>
            </>
          ) : (
            <>
              <div className="mode-switch" role="group" aria-label="Scale: solar system or Milky Way">
                <button
                  type="button"
                  className="mode-option"
                  data-active={mode === "solar"}
                  aria-pressed={mode === "solar"}
                  onClick={() => requestMode("solar")}
                >
                  <SolarIcon className="mode-icon" />
                  <span className="mode-label-long">Solar System</span>
                  <span className="mode-label-short">Solar</span>
                </button>
                <button
                  type="button"
                  className="mode-option"
                  data-active={mode === "galaxy"}
                  aria-pressed={mode === "galaxy"}
                  onClick={() => requestMode("galaxy")}
                >
                  <GalaxyIcon className="mode-icon" />
                  <span className="mode-label-long">Milky Way</span>
                  <span className="mode-label-short">Galaxy</span>
                </button>
              </div>

              <button
                type="button"
                className="overview-button"
                onClick={handleOverview}
                aria-label="Overview of this view"
              >
                <OverviewIcon className="overview-icon" />
                <span>Overview</span>
              </button>
              {mode === "solar" ? (
                <TimeControls value={timeScale} onChange={setTimeScale} />
              ) : null}
            </>
          )}
        </div>
      </header>

      <section
        className={cn("hero", heroHidden && "is-hidden")}
        aria-labelledby="hero-title"
        aria-hidden={heroHidden ? true : undefined}
      >
        <p className="hero-eyebrow">
          <span className="hero-eyebrow-line" aria-hidden="true" />
          An interactive solar system
        </p>
        <h1 className="hero-title" id="hero-title">
          Eight worlds,
          <br />
          <em>one ordinary star.</em>
        </h1>
        <p className="hero-sub">
          A living map of our neighbourhood. Drift through it slowly, then choose
          a world to meet — or pull all the way back to the Milky Way.
        </p>
      </section>

      {mode === "solar" ? (
        <p className="bottom-hint">
          <ControlHint scale="solar" />
        </p>
      ) : null}

      {mode === "galaxy" && !isDesktop && !galaxyPanelOpen ? (
        <p className="bottom-hint galaxy-bottom-hint">
          <ControlHint scale="galaxy" />
        </p>
      ) : null}

      {mode === "system" && !isDesktop && !systemPanelOpen ? (
        <p className="bottom-hint system-bottom-hint">
          <ControlHint scale="system" />
        </p>
      ) : null}

      {mode === "solar" ? (
        <nav className="orbit-dock" aria-label="Explore the bodies of the solar system">
          <div className="dock-rail">
            {BODIES.map((body, index) => (
              <Fragment key={body.id}>
                {index === 1 ? <span className="dock-divider" aria-hidden="true" /> : null}
                <button
                  type="button"
                  className="dock-item"
                  data-active={selectedId === body.id}
                  aria-pressed={selectedId === body.id}
                  onClick={() => selectBody(body.id)}
                >
                  <span
                    className="dock-dot"
                    style={{ backgroundColor: body.accent }}
                    aria-hidden="true"
                  />
                  <span>{body.name}</span>
                </button>
              </Fragment>
            ))}
          </div>
        </nav>
      ) : null}

      <DetailsPanel
        body={panelBody}
        open={solarOpen}
        panelRef={panelRef}
        onClose={closeDetails}
        onPrev={() => goToSibling(-1)}
        onNext={() => goToSibling(1)}
      />

      {galaxyMounted ? (
        <GalaxyPanel
          selection={galaxySelection}
          open={mode === "galaxy" && galaxyPanelOpen}
          panelRef={galaxyPanelRef}
          onClose={closeGalaxyPanel}
          onPrev={() => stepGalaxy(-1)}
          onNext={() => stepGalaxy(1)}
          onEnterSolar={ctaEnterSolar}
          onVisitSystem={visitSystem}
        />
      ) : null}

      {mode === "system" ? (
        <SystemPanel
          system={system}
          selectedKey={systemBodyKey}
          open={systemPanelOpen}
          panelRef={systemPanelRef}
          onClose={closeSystemPanel}
          onSelectBody={selectSystemBody}
          onPrev={() => stepSystemBody(-1)}
          onNext={() => stepSystemBody(1)}
          onVisitSystem={visitSystem}
        />
      ) : null}

      <div className="sr-only" role="status" aria-live="polite">
        {statusText}
      </div>

      <div
        className={cn(
          "loader",
          ready && !sceneError && "is-ready",
          sceneError && "has-error",
        )}
        role="status"
        aria-live="polite"
        aria-hidden={ready && !sceneError ? true : undefined}
      >
        <div className="loader-inner">
          {sceneError ? (
            <>
              <p className="loader-kicker">Scene unavailable</p>
              <h2 className="loader-title">The orrery couldn&rsquo;t start.</h2>
              <p className="loader-copy">
                {sceneError} Try reloading in a browser with WebGL&nbsp;2 and hardware
                acceleration enabled.
              </p>
              <button
                type="button"
                className="overview-button loader-retry"
                onClick={() => window.location.reload()}
              >
                Reload
              </button>
            </>
          ) : (
            <>
              <OrreryMark className="loader-mark" />
              <p className="loader-kicker">Charting the neighbourhood</p>
              <div className="loader-bar" aria-hidden="true">
                <span />
              </div>
              <p className="loader-small">
                Nine worlds · one galaxy · rendered live in your browser
              </p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
