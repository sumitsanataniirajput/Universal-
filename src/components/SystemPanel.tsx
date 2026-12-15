import type { CSSProperties, Ref } from "react";
import {
  STAR_KEY,
  STAR_SOURCES,
  STAR_SYSTEMS,
  STAR_SYSTEM_DISCLAIMER,
  formatEarthMasses,
  formatEarthRadius,
  formatPeriod,
  formatTemperature,
  systemBodyKeys,
  type StarSystem,
} from "../stars/data";
import { cn } from "../utils/cn";
import { ArrowLeftIcon, ArrowRightIcon, CloseIcon } from "./icons";

export interface SystemPanelProps {
  system: StarSystem;
  /** "star" for the host star, or a planet's letter. */
  selectedKey: string;
  open: boolean;
  panelRef: Ref<HTMLElement>;
  onClose: () => void;
  onSelectBody: (key: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onVisitSystem: (id: string) => void;
}

const pad = (value: number) => String(value).padStart(2, "0");

function coordinate(value: number): string {
  return `${value >= 0 ? "" : "−"}${Math.abs(value).toFixed(1)}°`;
}

/**
 * Details for a star system, one world at a time. It borrows the visual
 * language of the solar and galaxy panels, and adds the things this scale
 * needs: a body list for the whole system, its estimated habitable zone, the
 * discovery record, and a directory for hopping to another nearby star.
 */
export default function SystemPanel({
  system,
  selectedKey,
  open,
  panelRef,
  onClose,
  onSelectBody,
  onPrev,
  onNext,
  onVisitSystem,
}: SystemPanelProps) {
  const planet =
    selectedKey === STAR_KEY
      ? null
      : system.planets.find((item) => item.id === selectedKey) ?? null;
  const isStar = planet === null;
  const keys = systemBodyKeys(system);
  const index = Math.max(0, keys.indexOf(isStar ? STAR_KEY : planet.id));
  const accent = isStar ? system.accent : planet.color;

  const title = isStar ? system.name : `${system.name} ${planet.id}`;
  const tagline = isStar ? system.tagline : planet.tagline;
  const description = isStar ? system.description : planet.description;
  const fact = isStar ? system.fact : planet.fact;
  const typeLabel = isStar ? `${system.spectralType} · host star` : planet.kind;

  const starStats = [
    {
      label: "Distance from Earth",
      value: `${system.distanceLy.toLocaleString("en-US")} ly (${(
        system.distanceLy / 3.26156
      ).toFixed(1)} pc)`,
    },
    { label: "Spectral type", value: system.spectralType },
    {
      label: "Mass",
      value: `${system.starMassSun} M☉`,
    },
    { label: "Radius", value: `${system.starRadiusSun} R☉` },
    { label: "Surface temperature", value: `${system.starTempK.toLocaleString("en-US")} K` },
    {
      label: "Planets in this atlas",
      value: `${system.planets.length}`,
    },
    { label: "Constellation", value: system.constellation },
    {
      label: "Galactic coordinates",
      value: `l ${coordinate(system.galacticL)} · b ${coordinate(system.galacticB)}`,
    },
  ];

  const planetStats = planet
    ? [
        {
          label: "Radius",
          value: formatEarthRadius(planet.radiusEarth),
        },
        {
          label: "Mass",
          value:
            planet.massEarth === null
              ? "Not measured"
              : `${formatEarthMasses(planet.massEarth)}${
                  planet.massIsMinimum ? " (minimum)" : ""
                }`,
        },
        {
          label: "Semi-major axis",
          value: `${planet.semiMajorAxisAU} AU`,
        },
        {
          label: "Orbital period",
          value: formatPeriod(planet.periodDays),
        },
        {
          label: "Equilibrium temp.",
          value: formatTemperature(planet.equilibriumTempK),
        },
        {
          label: "Habitable zone",
          value: planet.inHabitableZone ? "Yes — conservative estimate" : "No",
        },
        { label: "Discovered", value: planet.discovered },
        {
          label: "Host star",
          value: `${system.name} (${system.spectralType})`,
        },
        {
          label: "Galactic coordinates",
          value: `l ${coordinate(system.galacticL)} · b ${coordinate(system.galacticB)}`,
        },
        {
          label: "Distance from Earth",
          value: `${system.distanceLy.toLocaleString("en-US")} ly`,
        },
      ]
    : [];

  const style = { "--note-accent": accent } as CSSProperties;

  return (
    <aside
      ref={panelRef}
      className={cn("details-panel system-panel", open && "is-open")}
      aria-label={open ? `${title} — star system atlas` : undefined}
      aria-hidden={!open}
      inert={!open}
      style={style}
    >
      <div className="sheet-grip" aria-hidden="true" />
      <button type="button" className="panel-close" onClick={onClose} aria-label="Close star system panel">
        <CloseIcon />
      </button>

      <div className="panel-scroll">
        <div className="panel-meta">
          <span className="body-type">
            <span className="body-type-dot" style={{ backgroundColor: accent }} aria-hidden="true" />
            {typeLabel}
          </span>
          <span className="panel-count">{isStar ? "STAR SYSTEM" : "EXOPLANET"}</span>
        </div>

        <h2 className="panel-title">
          {title}
          <span className="panel-title-dot" aria-hidden="true">
            .
          </span>
        </h2>
        {planet?.name ? <p className="panel-proper-name">{planet.name}</p> : null}
        <p className="panel-tagline">{tagline}</p>
        <p className="panel-description">{description}</p>

        <dl className="panel-stats">
          {(isStar ? starStats : planetStats).map((stat) => (
            <div className="panel-stat" key={stat.label}>
              <dt>{stat.label}</dt>
              <dd>{stat.value}</dd>
            </div>
          ))}
        </dl>

        <div className="panel-note">
          <p className="panel-note-label">One thing to know</p>
          <p className="panel-note-text">{fact}</p>
        </div>

        <div className="body-list">
          <p className="panel-note-label body-list-title">The system</p>
          <button
            type="button"
            className="body-row"
            data-active={isStar}
            aria-pressed={isStar}
            onClick={() => onSelectBody(STAR_KEY)}
          >
            <span
              className="body-row-dot body-row-dot--star"
              style={{ backgroundColor: system.accent }}
              aria-hidden="true"
            />
            <span className="body-row-name">
              {system.name}
              {system.starName ? ` · ${system.starName}` : ""}
            </span>
            <span className="body-row-meta">Host star</span>
          </button>
          {system.planets.map((item) => (
            <button
              key={item.id}
              type="button"
              className="body-row"
              data-active={planet?.id === item.id}
              aria-pressed={planet?.id === item.id}
              onClick={() => onSelectBody(item.id)}
            >
              <span
                className="body-row-dot"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              <span className="body-row-name">
                {system.name} {item.id}
                {item.name ? ` · ${item.name}` : ""}
              </span>
              <span className="body-row-meta">{formatPeriod(item.periodDays)}</span>
            </button>
          ))}
        </div>

        <div className="star-directory">
          <p className="panel-note-label">Visit another star system</p>
          <div className="system-links">
            {STAR_SYSTEMS.filter((item) => item.id !== system.id).map((item) => (
              <button
                key={item.id}
                type="button"
                className="system-link"
                onClick={() => onVisitSystem(item.id)}
              >
                <span className="system-link-name">{item.name}</span>
                <span className="system-link-meta">
                  {item.distanceLy.toLocaleString("en-US")} ly ·{" "}
                  {item.planets.length === 1 ? "1 planet" : `${item.planets.length} planets`}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="galaxy-sources">
          <p className="panel-note-label">Data sources</p>
          <ul>
            {STAR_SOURCES.map((source) => (
              <li key={source.url}>
                <a href={source.url} target="_blank" rel="noreferrer">
                  <span className="source-title">{source.label}</span>
                  <span className="source-note">{source.note}</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="galaxy-disclaimer">{STAR_SYSTEM_DISCLAIMER}</p>
        </div>
      </div>

      <div className="panel-footer">
        <button type="button" className="panel-nav" onClick={onPrev} aria-label="Previous body">
          <ArrowLeftIcon />
          <span>Previous</span>
        </button>
        <span className="panel-position" aria-hidden="true">
          {pad(index + 1)} <i>/</i> {pad(keys.length)}
        </span>
        <button type="button" className="panel-nav" onClick={onNext} aria-label="Next body">
          <span>Next</span>
          <ArrowRightIcon />
        </button>
      </div>
    </aside>
  );
}
