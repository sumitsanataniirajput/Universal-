import { useEffect, useRef } from "react";
import { BODIES, type BodyId } from "./data";
import { SolarSystemScene } from "./scene";

export interface SolarSystemProps {
  selectedId: BodyId | null;
  /** False while the galaxy layer is the visible view; the engine pauses. */
  active: boolean;
  /** Orbital simulation speed; independent of camera and interface motion. */
  timeScale: number;
  overviewSignal: number;
  viewInset: { x: number; y: number; freeW: number; freeH: number };
  onSelect: (id: BodyId) => void;
  onReady: () => void;
  onError: (message: string) => void;
  /** Wheeling out at the edge of the system asks to pull back to the galaxy. */
  onZoomOutEdge?: () => void;
}

/**
 * Thin React wrapper around the imperative Three.js scene. React owns the
 * surrounding interface; the engine owns everything inside the canvas, plus
 * the transform of each HTML label anchored to a body.
 */
export default function SolarSystem({
  selectedId,
  active,
  timeScale,
  overviewSignal,
  viewInset,
  onSelect,
  onReady,
  onError,
  onZoomOutEdge,
}: SolarSystemProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const labelRootRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SolarSystemScene | null>(null);

  const selectedRef = useRef(selectedId);
  const activeRef = useRef(active);
  const timeScaleRef = useRef(timeScale);
  const insetRef = useRef(viewInset);
  const callbacksRef = useRef({ onSelect, onReady, onError, onZoomOutEdge });
  selectedRef.current = selectedId;
  activeRef.current = active;
  timeScaleRef.current = timeScale;
  insetRef.current = viewInset;

  useEffect(() => {
    callbacksRef.current = { onSelect, onReady, onError, onZoomOutEdge };
  }, [onSelect, onReady, onError, onZoomOutEdge]);

  useEffect(() => {
    let cancelled = false;
    let firstFrame = 0;
    let secondFrame = 0;
    let scene: SolarSystemScene | null = null;

    // Let the loading veil paint before we spend the main thread on procedural
    // textures. The second rAF gives the browser a clean frame to do that.
    firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (cancelled) return;
        const mount = mountRef.current;
        const labelRoot = labelRootRef.current;
        if (!mount || !labelRoot) return;

        try {
          scene = new SolarSystemScene({
            container: mount,
            labelRoot,
            callbacks: {
              onSelect: (id) => callbacksRef.current.onSelect(id),
              onReady: () => callbacksRef.current.onReady(),
              onZoomOutEdge: () => callbacksRef.current.onZoomOutEdge?.(),
            },
          });
          sceneRef.current = scene;
          scene.setTimeScale(timeScaleRef.current);
          scene.setViewInset(
            insetRef.current.x,
            insetRef.current.y,
            insetRef.current.freeW,
            insetRef.current.freeH,
          );
          if (selectedRef.current) scene.select(selectedRef.current);
          // The engine starts its loop on construction; pause it if this
          // layer is not the visible one (for example during a fast switch).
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
  }, []);

  // Pause when hidden and resume where we left off when this layer returns.
  useEffect(() => {
    sceneRef.current?.setActive(active);
  }, [active]);

  useEffect(() => {
    sceneRef.current?.setTimeScale(timeScale);
  }, [timeScale]);

  useEffect(() => {
    sceneRef.current?.select(selectedId);
  }, [selectedId]);

  useEffect(() => {
    if (overviewSignal > 0) sceneRef.current?.overview();
  }, [overviewSignal]);

  useEffect(() => {
    sceneRef.current?.setViewInset(viewInset.x, viewInset.y, viewInset.freeW, viewInset.freeH);
  }, [viewInset.x, viewInset.y, viewInset.freeW, viewInset.freeH]);

  return (
    <>
      <div ref={mountRef} className="scene-canvas-host" />
      <div
        ref={labelRootRef}
        className="solar-labels pointer-events-none absolute inset-0 z-10 overflow-hidden"
      >
        {BODIES.map((body) => (
          <div key={body.id} data-solar-label={body.id} className="solar-label-anchor">
            <button
              type="button"
              className="solar-label"
              data-active={selectedId === body.id}
              aria-pressed={selectedId === body.id}
              aria-label={`Explore ${body.name}`}
              onClick={() => onSelect(body.id)}
            >
              <span
                className="solar-label-dot"
                style={{ backgroundColor: body.accent }}
                aria-hidden="true"
              />
              <span>{body.name}</span>
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
