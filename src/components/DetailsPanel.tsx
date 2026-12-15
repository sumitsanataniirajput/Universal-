import type { CSSProperties, Ref } from "react";
import { bodyNumber, TOTAL_BODIES, type BodyData } from "../solar/data";
import { cn } from "../utils/cn";
import { ArrowLeftIcon, ArrowRightIcon, CloseIcon } from "./icons";

export interface DetailsPanelProps {
  body: BodyData;
  open: boolean;
  panelRef: Ref<HTMLElement>;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
}

const pad = (value: number) => String(value).padStart(2, "0");

export default function DetailsPanel({
  body,
  open,
  panelRef,
  onClose,
  onPrev,
  onNext,
}: DetailsPanelProps) {
  const noteStyle = { "--note-accent": body.accent } as CSSProperties;

  return (
    <aside
      ref={panelRef}
      className={cn("details-panel", open && "is-open")}
      aria-label={open ? `${body.name} details` : undefined}
      aria-hidden={!open}
      inert={!open}
      style={noteStyle}
    >
      <div className="sheet-grip" aria-hidden="true" />
      <button type="button" className="panel-close" onClick={onClose} aria-label="Close details">
        <CloseIcon />
      </button>

      <div className="panel-scroll">
        <div className="panel-meta">
          <span className="body-type">
            <span
              className="body-type-dot"
              style={{ backgroundColor: body.accent }}
              aria-hidden="true"
            />
            {body.type}
          </span>
          <span className="panel-count">OBJ. {bodyNumber(body.id)}</span>
        </div>

        <h2 className="panel-title">
          {body.name}
          <span className="panel-title-dot" aria-hidden="true">
            .
          </span>
        </h2>
        <p className="panel-tagline">{body.tagline}</p>
        <p className="panel-description">{body.description}</p>

        <dl className="panel-stats">
          {body.stats.map((stat) => (
            <div className="panel-stat" key={stat.label}>
              <dt>{stat.label}</dt>
              <dd>{stat.value}</dd>
            </div>
          ))}
        </dl>

        <div className="panel-note">
          <p className="panel-note-label">One thing to know</p>
          <p className="panel-note-text">{body.fact}</p>
        </div>
      </div>

      <div className="panel-footer">
        <button type="button" className="panel-nav" onClick={onPrev} aria-label="Previous body">
          <ArrowLeftIcon />
          <span>Previous</span>
        </button>
        <span className="panel-position" aria-hidden="true">
          {bodyNumber(body.id)} <i>/</i> {pad(TOTAL_BODIES)}
        </span>
        <button type="button" className="panel-nav" onClick={onNext} aria-label="Next body">
          <span>Next</span>
          <ArrowRightIcon />
        </button>
      </div>
    </aside>
  );
}
