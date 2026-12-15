import { useEffect, useRef, useState } from "react";
import { STAR_KEY, type StarSystem } from "./data";
import { StarScene } from "./scene";

export interface InsetRect {
  x: number;
  y: number;
  freeW: number;
  freeH: number;
}

export interface StarSystemViewProps {
  system: StarSystem;
  active: boolean;
  /** Highlighted body: "star" or a planet's letter. */
  selectedKey: string;
  /** Optical-centre shift and free half-extents (CSS px) for framing. */
  viewInset: InsetRect;
  /** Increment to re-fit the camera on the whole system. */
  overviewSignal: number;
  onSelectBody: (key: string) => void;
  onError: (message: string) => void;
}

/**
 * React shell around the star-system engine. One engine is mounted per star
 * system (the parent keys this component by system id), so switching worlds
 * simply disposes the old scene and builds the new one.
 */
export default function StarSystemView({
  system,
  active,
  selectedKey,
  viewInset,
  overviewSignal,
  onSelectBody,
  onError,
}: StarSystemViewProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const labelRootRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<StarScene | null>(null);
  const [habitableZoneShown, setHabitableZoneShown] = useState(false);

  const activeRef = useRef(active);
  const insetRef = useRef(viewInset);
  const callbacksRef = useRef({ onSelectBody, onError });
  activeRef.current = active;
  insetRef.current = viewInset;
  callbacksRef.current = { onSelectBody, onError };

  useEffect(() => {
    let cancelled = false;
    let firstFrame = 0;
    let secondFrame = 0;
    let scene: StarScene | null = null;

    // Let the layer fade in on a paint before building the scene.
    firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (cancelled) return;
        const mount = mountRef.current;
        const labelRoot = labelRootRef.current;
        if (!mount || !labelRoot) return;
        try {
          scene = new StarScene({
            container: mount,
            labelRoot,
            system,
            callbacks: {
              onSelectBody: (key) => callbacksRef.current.onSelectBody(key),
            },
          });
          sceneRef.current = scene;
          setHabitableZoneShown(scene.showsHabitableZone);
          scene.setViewInset(
            insetRef.current.x,
            insetRef.current.y,
            insetRef.current.freeW,
            insetRef.current.freeH,
          );
          if (!activeRef.current) scene.setActive(false);
        } catch (error) {
          const message =
            error instanceof Error && error.message
              ? error.message
              : "WebGL could not be started in this browser.";
          callbacksRef.current.onError(message);
        }
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      if (scene) {
        scene.dispose();
        if (sceneRef.current === scene) sceneRef.current = null;
      }
    };
  }, [system]);

  // Timers are keyed to system ids, so a key mismatch never matches here.
  useEffect(() => {
    sceneRef.current?.setActive(active);
  }, [active]);

  useEffect(() => {
    sceneRef.current?.setViewInset(viewInset.x, viewInset.y, viewInset.freeW, viewInset.freeH);
  }, [viewInset.x, viewInset.y, viewInset.freeW, viewInset.freeH]);

  useEffect(() => {
    if (overviewSignal > 0) sceneRef.current?.resetOverview();
  }, [overviewSignal]);

  return (
    <>
      <div ref={mountRef} className="scene-canvas-host star-canvas-host" />
      <div ref={labelRootRef} className="star-labels">
        <div data-star-label={STAR_KEY} className="star-label-anchor">
          <button
            type="button"
            className="star-label"
            data-kind="star"
            data-active={selectedKey === STAR_KEY}
            aria-pressed={selectedKey === STAR_KEY}
            aria-label={`${system.name} — the host star. Open its details.`}
            onClick={() => onSelectBody(STAR_KEY)}
          >
            <span
              className="star-label-dot star-label-dot--host"
              style={{ backgroundColor: system.accent }}
              aria-hidden="true"
            />
            <span>{system.name}</span>
          </button>
        </div>
        {system.planets.map((planet) => (
          <div
            key={planet.id}
            data-star-label={planet.id}
            className="star-label-anchor"
          >
            <button
              type="button"
              className="star-label"
              data-kind="planet"
              data-active={selectedKey === planet.id}
              aria-pressed={selectedKey === planet.id}
              aria-label={`${system.name} ${planet.id}${
                planet.name ? ` (${planet.name})` : ""
              } — ${planet.kind}. Open its details.`}
              onClick={() => onSelectBody(planet.id)}
            >
              <span
                className="star-label-dot"
                style={{ backgroundColor: planet.color }}
                aria-hidden="true"
              />
              <span>{planet.id}</span>
            </button>
          </div>
        ))}
      </div>
      {habitableZoneShown ? (
        <p className="star-legend">
          <span className="star-legend-swatch" aria-hidden="true" />
          <span>Estimated habitable zone</span>
        </p>
      ) : null}
    </>
  );
}
