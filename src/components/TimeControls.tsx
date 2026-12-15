import { useEffect, useRef, useState } from "react";

const TIME_STEPS = [
  { value: 0, label: "Pause", detail: "Hold the orbits" },
  { value: 0.1, label: "0.1×", detail: "Slow motion" },
  { value: 1, label: "1×", detail: "Survey pace" },
  { value: 10, label: "10×", detail: "Fast-forward" },
  { value: 100, label: "100×", detail: "Time-lapse" },
] as const;

function labelFor(value: number): string {
  return value === 0 ? "Paused" : `${value}×`;
}

function yearDuration(value: number): string {
  if (value === 0) return "Paused";
  const seconds = 46 / value;
  if (seconds < 1) return `${seconds.toFixed(2)} sec`;
  if (seconds < 10) return `${seconds.toFixed(1)} sec`;
  return `${Math.round(seconds)} sec`;
}

export default function TimeControls({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeFromOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", closeFromOutside);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("pointerdown", closeFromOutside);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className="time-controls" ref={rootRef}>
      <button
        type="button"
        className="time-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Orbital time controls, currently ${labelFor(value)}`}
        onClick={() => setOpen((previous) => !previous)}
      >
        <svg className="time-clock-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="7.25" />
          <path d="M10 5.7v4.6l3.15 1.8" />
        </svg>
        <span className="time-trigger-caption">Time</span>
        <strong>{labelFor(value)}</strong>
        <svg className="time-chevron" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </button>

      {open ? (
        <section className="time-popover" role="dialog" aria-label="Orbital time controls">
          <div className="time-popover-heading">
            <div>
              <p className="time-kicker">Simulation clock</p>
              <h2>Choose an orbit speed</h2>
            </div>
            <button
              type="button"
              className="time-close"
              aria-label="Close time controls"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </div>
          <p className="time-description">
            Pause the system, study a slow pass, or race through the years.
          </p>

          <div className="time-speed-grid" role="group" aria-label="Simulation speed">
            {TIME_STEPS.map((step) => (
              <button
                key={step.value}
                type="button"
                className="time-speed-option"
                data-active={value === step.value}
                aria-pressed={value === step.value}
                onClick={() => {
                  onChange(step.value);
                  setOpen(false);
                }}
              >
                <strong>{step.label}</strong>
                <span>{step.detail}</span>
              </button>
            ))}
          </div>

          <p className="time-footnote">
            <span className="time-live-indicator" aria-hidden="true" />
            <span>One Earth year takes {yearDuration(value)} at this speed.</span>
          </p>
        </section>
      ) : null}
    </div>
  );
}
