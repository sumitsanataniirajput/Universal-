import { useEffect, useRef } from "react";
import { GALAXY_FEATURES, type GalaxyFeatureId, type GalaxyViewId } from "./data";
import { GalaxyScene } from "./scene";

export interface GalaxyViewProps {
  /** Whether the galaxy layer is the visible, interactive view. */
  active: boolean;
  selection: GalaxyViewId;
  /** Optical-centre shift and free half-extents (CSS px), used to frame the galaxy beside the panel. */
  viewInset: { x: number; y: number; freeW: number; freeH: number };
  /** Increment to fly back out to the full galaxy. */
  overviewSignal: number;
  /** Increment to play the dive toward the Sun. */
  descendSignal: number;
  onSelectFeature: (id: GalaxyFeatureId) => void;
  onDescend: () => void;
  onError: (message: string) => void;
}

/**
 * React shell around the imperative Milky Way engine. The engine owns the
 * canvas and the transform of every label anchored to a galactic feature;
 * React owns the header switches, atlas panel and accessibility wiring.
 */
export default function GalaxyView({
  active,
  selection,
  viewInset,
  overviewSignal,
  descendSignal,
  onSelectFeature,
  onDescend,
  onError,
}: GalaxyViewProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const labelRootRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<GalaxyScene | null>(null);

  const activeRef = useRef(active);
  const selectionRef = useRef(selection);
  const insetRef = useRef(viewInset);
  const callbacksRef = useRef({ onSelectFeature, onDescend, onError });

  activeRef.current = active;
  selectionRef.current = selection;
  insetRef.current = viewInset;
  callbacksRef.current = { onSelectFeature, onDescend, onError };

  useEffect(() => {
    let cancelled = false;
    let firstFrame = 0;
    let secondFrame = 0;
    let scene: GalaxyScene | null = null;

    // Let the layer fade in on a paint before spending the main thread on the
    // star populations. The second frame is the one that does the work.
    firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (cancelled) return;
        const mount = mountRef.current;
        const labelRoot = labelRootRef.current;
        if (!mount || !labelRoot) return;

        try {
          scene = new GalaxyScene({
            container: mount,
            labelRoot,
            callbacks: {
              onDescend: () => callbacksRef.current.onDescend(),
              onPickSun: () => {
                // If the Sun was already the atlas selection, the selection
                // effect will not fire again, so refocus it here.
                if (selectionRef.current === "sun") sceneRef.current?.focusSun();
                callbacksRef.current.onSelectFeature("sun");
              },
            },
          });
          sceneRef.current = scene;
          scene.setViewInset(
            insetRef.current.x,
            insetRef.current.y,
            insetRef.current.freeW,
            insetRef.current.freeH,
          );
          if (activeRef.current) {
            scene.setActive(true);
            scene.beginEntry();
          }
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

  // Becoming visible starts a fresh pull-out from the Sun's neighbourhood.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.setActive(active);
    if (active) scene.beginEntry();
  }, [active]);

  useEffect(() => {
    sceneRef.current?.setViewInset(viewInset.x, viewInset.y, viewInset.freeW, viewInset.freeH);
  }, [viewInset.x, viewInset.y, viewInset.freeW, viewInset.freeH]);

  // Selecting the Sun (from its label, canvas pick, or atlas navigation)
  // glides the orbit target onto it so that zooming in becomes a dive.
  useEffect(() => {
    if (selection === "sun") sceneRef.current?.focusSun();
  }, [selection]);

  useEffect(() => {
    if (overviewSignal > 0) sceneRef.current?.resetOverview();
  }, [overviewSignal]);

  useEffect(() => {
    if (descendSignal > 0) sceneRef.current?.beginDescent();
  }, [descendSignal]);

  const handleLabel = (id: GalaxyFeatureId) => {
    if (id === "sun" && selection === "sun") sceneRef.current?.focusSun();
    onSelectFeature(id);
  };

  return (
    <>
      <div ref={mountRef} className="scene-canvas-host galaxy-canvas-host" />
      <div ref={labelRootRef} className="galaxy-labels">
        {GALAXY_FEATURES.map((feature) => (
          <div
            key={feature.id}
            data-galaxy-label={feature.id}
            className="galaxy-label-anchor"
          >
            <button
              type="button"
              className="galaxy-label"
              data-feature={feature.id}
              data-active={selection === feature.id}
              aria-pressed={selection === feature.id}
              aria-label={
                feature.id === "sun"
                  ? "The Sun — you are here. Select to glide toward the Solar System."
                  : `${feature.name} — open its atlas entry`
              }
              onClick={() => handleLabel(feature.id)}
            >
              <span
                className="galaxy-label-dot"
                style={{ backgroundColor: feature.accent }}
                aria-hidden="true"
              />
              <span className="galaxy-label-text">{feature.label}</span>
              {feature.id === "sun" ? (
                <span className="galaxy-label-note">You are here</span>
              ) : null}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
