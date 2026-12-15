import type { CSSProperties, Ref } from "react";
import {
  FEATURE_BY_ID,
  GALAXY_DISCLAIMER,
  GALAXY_OVERVIEW,
  GALAXY_SOURCES,
  GALAXY_VIEW_ORDER,
  type GalaxyViewId,
} from "../galaxy/data";
import {
  GALAXY_LOCAL_NEIGHBOURHOOD_NOTE,
  STAR_SYSTEMS,
} from "../stars/data";
import { cn } from "../utils/cn";
import { ArrowLeftIcon, ArrowRightIcon, CloseIcon } from "./icons";

export interface GalaxyPanelProps {
  selection: GalaxyViewId;
  open: boolean;
  panelRef: Ref<HTMLElement>;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onEnterSolar: () => void;
  onVisitSystem: (id: string) => void;
}

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * The galaxy atlas sheet. It shares the visual language of the solar details
 * panel, but carries the overview copy, feature entries, cited data sources
 * and the CTA that dives into the Solar System.
 */
export default function GalaxyPanel({
  selection,
  open,
  panelRef,
  onClose,
  onPrev,
  onNext,
  onEnterSolar,
  onVisitSystem,
}: GalaxyPanelProps) {
  const feature = selection === "overview" ? null : FEATURE_BY_ID[selection];
  const view = feature ?? GALAXY_OVERVIEW;
  const index = Math.max(0, GALAXY_VIEW_ORDER.indexOf(selection));
  const noteStyle = { "--note-accent": view.accent } as CSSProperties;

  return (
    <aside
      ref={panelRef}
      className={cn("details-panel galaxy-panel", open && "is-open")}
      aria-label={open ? `${view.name} — Milky Way atlas` : undefined}
      aria-hidden={!open}
      inert={!open}
      style={noteStyle}
    >
      <div className="sheet-grip" aria-hidden="true" />
      <button type="button" className="panel-close" onClick={onClose} aria-label="Close atlas">
        <CloseIcon />
      </button>

      <div className="panel-scroll">
        <div className="panel-meta">
          <span className="body-type">
            <span
              className="body-type-dot"
              style={{ backgroundColor: view.accent }}
              aria-hidden="true"
            />
            {view.kind}
          </span>
          <span className="panel-count">{feature ? "ATLAS ENTRY" : "OVERVIEW"}</span>
        </div>

        <h2 className="panel-title">
          {view.name}
          <span className="panel-title-dot" aria-hidden="true">
            .
          </span>
        </h2>
        <p className="panel-tagline">{view.tagline}</p>
        <p className="panel-description">{view.description}</p>

        <dl className="panel-stats">
          {view.stats.map((stat) => (
            <div className="panel-stat" key={stat.label}>
              <dt>{stat.label}</dt>
              <dd>{stat.value}</dd>
            </div>
          ))}
        </dl>

        <div className="panel-note">
          <p className="panel-note-label">One thing to know</p>
          <p className="panel-note-text">{view.fact}</p>
        </div>

        {feature?.id === "sun" ? (
          <button type="button" className="feature-cta" onClick={onEnterSolar}>
            <span>Zoom into the Solar System</span>
            <ArrowRightIcon />
          </button>
        ) : null}

        <div className="star-directory">
          <p className="panel-note-label">Beyond the Sun — star systems to visit</p>
          <p className="star-directory-intro">{GALAXY_LOCAL_NEIGHBOURHOOD_NOTE}</p>
          <div className="system-links">
            {STAR_SYSTEMS.map((system) => (
              <button
                key={system.id}
                type="button"
                className="system-link"
                onClick={() => onVisitSystem(system.id)}
              >
                <span className="system-link-name">{system.name}</span>
                <span className="system-link-meta">
                  {system.distanceLy.toLocaleString("en-US")} ly ·{" "}
                  {system.planets.length === 1 ? "1 planet" : `${system.planets.length} planets`}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="galaxy-sources">
          <p className="panel-note-label">Data sources</p>
          <ul>
            {GALAXY_SOURCES.map((source) => (
              <li key={source.url}>
                <a href={source.url} target="_blank" rel="noreferrer">
                  <span className="source-title">{source.label}</span>
                  <span className="source-note">{source.note}</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="galaxy-disclaimer">{GALAXY_DISCLAIMER}</p>
        </div>
      </div>

      <div className="panel-footer">
        <button type="button" className="panel-nav" onClick={onPrev} aria-label="Previous atlas entry">
          <ArrowLeftIcon />
          <span>Previous</span>
        </button>
        <span className="panel-position" aria-hidden="true">
          {pad(index + 1)} <i>/</i> {pad(GALAXY_VIEW_ORDER.length)}
        </span>
        <button type="button" className="panel-nav" onClick={onNext} aria-label="Next atlas entry">
          <span>Next</span>
          <ArrowRightIcon />
        </button>
      </div>
    </aside>
  );
}
