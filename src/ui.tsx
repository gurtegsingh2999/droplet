import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { WeatherIcon } from "./icons";
import { BLEND_ID, MODELS } from "./lib/models";
import {
  formatCivilTime,
  formatCoords,
  formatDayNum,
  formatLongDate,
  formatPrecip,
  formatPrecipCompact,
  formatPercent,
  formatPlaceClock,
  formatPressure,
  formatSpan,
  formatTemp,
  formatUv,
  formatWeekday,
  formatWind,
  placeMeta,
  placeWhere,
} from "./lib/format";
import type { Bundle, Place, Spread, View } from "./lib/types";
import { weatherText } from "./lib/wmo";

type MenuOption = { id: string; name: string; detail: string; miss: boolean };
type MenuRow = { type: "label"; label: string } | ({ type: "option" } & MenuOption);

function optionFor(bundle: Bundle | null, model: (typeof MODELS)[number]): MenuOption {
  const run = bundle?.models.find((item) => item.id === model.id);
  const miss = Boolean(bundle && run && !run.available);
  return { id: model.id, name: model.name, detail: miss ? "No coverage here" : model.region, miss };
}

function menuRows(bundle: Bundle | null): MenuRow[] {
  const flags = bundle?.models.filter((model) => model.blend) ?? [];
  const used = flags.filter((model) => model.available).length;
  const blendDetail = !bundle
    ? "Unweighted mean of flagship models"
    : used === flags.length
      ? `Mean of ${used} flagship models`
      : `Mean of ${used} of ${flags.length} flagships with data`;
  const globals = MODELS.filter((model) => model.group === "global");
  const regional = MODELS.filter((model) => model.group === "regional");
  return [
    { type: "label", label: "Blend" },
    { type: "option", id: BLEND_ID, name: "Blended", detail: blendDetail, miss: false },
    { type: "label", label: "Global" },
    ...globals.map((model) => ({ type: "option" as const, ...optionFor(bundle, model) })),
    { type: "label", label: "Regional" },
    ...regional.map((model) => ({ type: "option" as const, ...optionFor(bundle, model) })),
  ];
}

export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M6 16h20M16 6.5v4M16 21.5v4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function Crosshair() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 2.5v3.2M12 18.3v3.2M2.5 12h3.2M18.3 12h3.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

type SearchProps = {
  query: string;
  suggestions: Place[];
  open: boolean;
  hi: number;
  searching: boolean;
  onQuery: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onPick: (place: Place) => void;
  onHi: (index: number) => void;
  onOpen: () => void;
  onClose: () => void;
  onClear: () => void;
};

export function SearchBar({ query, suggestions, open, hi, searching, onQuery, onSubmit, onPick, onHi, onOpen, onClose, onClear }: SearchProps) {
  const listId = useId();
  const shown = open && (searching || suggestions.length > 0 || query.trim().length >= 2);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      onClose();
      return;
    }
    if (!suggestions.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) onOpen();
      else onHi(Math.min(suggestions.length - 1, hi + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      onOpen();
      onHi(Math.max(0, hi - 1));
    }
  }

  return (
    <div className="search-wrap">
      <form className="search" role="search" onSubmit={onSubmit}>
        <label className="sr-only" htmlFor="place-input">
          City, ZIP, or postal code
        </label>
        <input
          id="place-input"
          value={query}
          placeholder="ZIP, postal code, or city"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          role="combobox"
          aria-expanded={shown}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={shown && suggestions[hi] ? `${listId}-${hi}` : undefined}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={onKeyDown}
          onFocus={(event) => {
            event.currentTarget.select();
            if (suggestions.length) onOpen();
          }}
          onBlur={() => {
            window.setTimeout(() => onClose(), 160);
          }}
        />
        {query && (
          <button type="button" className="icon-button" aria-label="Clear search" onClick={onClear}>
            ×
          </button>
        )}
        <button type="submit" className="search-go">
          Search
        </button>
      </form>
      {shown && (
        <ul className="suggest" id={listId} role="listbox">
          {searching && suggestions.length === 0 && <li className="suggest-note">Looking up…</li>}
          {!searching && suggestions.length === 0 && <li className="suggest-note">No matching place.</li>}
          {suggestions.map((place, index) => (
            <li key={place.key}>
              <button
                type="button"
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === hi}
                className={index === hi ? "is-on" : undefined}
                onMouseEnter={() => onHi(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onPick(place)}
              >
                <span>{place.name}</span>
                <small>{placeMeta(place) || "Coordinates"}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type ModelProps = {
  modelId: string;
  bundle: Bundle | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (id: string) => void;
};

export function ModelMenu({ modelId, bundle, open, onOpenChange, onChange }: ModelProps) {
  const rows = menuRows(bundle);
  const options = rows.filter((row): row is MenuRow & { type: "option" } => row.type === "option");
  const selected = options.find((option) => option.id === modelId) ?? options[0];
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    if (!open) return;
    const index = options.findIndex((option) => option.id === modelId);
    setCursor(index >= 0 ? index : 0);
    const onDoc = (event: MouseEvent) => {
      if (!menuRef.current?.parentElement?.contains(event.target as Node)) onOpenChange(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    menuRef.current?.focus();
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
    // Options are derived from the bundle; reopen is what should move the cursor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>("[data-hi='true']")?.scrollIntoView({ block: "nearest" });
  }, [open, cursor]);

  function choose(id: string) {
    onChange(id);
    onOpenChange(false);
    buttonRef.current?.focus();
  }

  function onMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setCursor((index) => Math.min(options.length - 1, index + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setCursor((index) => Math.max(0, index - 1));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const pick = options[cursor];
      if (pick) choose(pick.id);
    } else if (event.key === "Home") {
      event.preventDefault();
      setCursor(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setCursor(Math.max(0, options.length - 1));
    }
  }

  return (
    <div className="model-field">
      <button
        ref={buttonRef}
        type="button"
        className="model-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        <span className="kicker">Model</span>
        <span className="model-name">{selected?.name ?? "Blended"}</span>
        <span className={selected?.miss ? "model-detail miss" : "model-detail"}>{selected?.detail}</span>
      </button>
      {open && (
        <div
          ref={menuRef}
          className="model-menu"
          role="listbox"
          tabIndex={-1}
          aria-label="Forecast model"
          onKeyDown={onMenuKey}
        >
          {rows.map((row) =>
            row.type === "label" ? (
              <div key={row.label} className="model-group">
                {row.label}
              </div>
            ) : (
              <button
                key={row.id}
                type="button"
                role="option"
                aria-selected={row.id === modelId}
                data-selected={row.id === modelId ? "true" : undefined}
                data-hi={row.id === options[cursor]?.id ? "true" : undefined}
                className={row.id === options[cursor]?.id ? "model-option is-on" : "model-option"}
                onClick={() => choose(row.id)}
              >
                <span>{row.name}</span>
                <small className={row.miss ? "miss" : undefined}>{row.detail}</small>
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

export function LocateButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <button type="button" className="locate" onClick={onClick} disabled={busy} aria-busy={busy} title="Use my location">
      <Crosshair />
      <span>{busy ? "Locating…" : "Use my location"}</span>
    </button>
  );
}

export function EmptyState({ onExample }: { onExample: (query: string) => void }) {
  return (
    <section className="empty">
      <p className="eyebrow">Open the desk</p>
      <h1>Where should we look?</h1>
      <p>A US ZIP, a postal code, or a city. This browser keeps its own place.</p>
      <div className="chips">
        {["90210", "Tokyo", "London", "Sydney"].map((example) => (
          <button key={example} type="button" onClick={() => onExample(example)}>
            {example}
          </button>
        ))}
      </div>
    </section>
  );
}

export function LoadingState({ place }: { place: Place }) {
  return (
    <section className="hero is-loading" aria-busy="true">
      <p className="coords">{formatCoords(place.latitude, place.longitude)}</p>
      <h1>{place.name}</h1>
      <p className="lede">Gathering the models…</p>
      <div className="skel" />
    </section>
  );
}

export function ErrorState({ place, message, onRetry }: { place: Place; message: string; onRetry: () => void }) {
  return (
    <section className="hero">
      <p className="coords">{formatCoords(place.latitude, place.longitude)}</p>
      <h1>{place.name}</h1>
      <p className="lede">{message}</p>
      <button type="button" className="ghost" onClick={onRetry}>
        Try again
      </button>
    </section>
  );
}

function SpreadList({ spread }: { spread: Spread }) {
  const min = spread.scaleMin;
  const max = spread.scaleMax;
  const span = min == null || max == null ? 1 : max - min || 1;
  const pos = (value: number) => (min == null ? 0 : ((value - min) / span) * 100);
  return (
    <div className="spread" data-testid="spread">
      <div className="spread-head">
        <h2>Model spread</h2>
        <p>
          Lows {formatSpan(spread.lowMin, spread.lowMax)} · Highs {formatSpan(spread.highMin, spread.highMax)}
        </p>
      </div>
      <div className="spread-key">
        <span>Model</span>
        <span>High / low</span>
        <span>Range</span>
      </div>
      <ul className="spread-list">
        {spread.rows.map((row) => {
          const start = row.low != null && row.high != null ? Math.min(row.low, row.high) : (row.low ?? row.high);
          const end = row.low != null && row.high != null ? Math.max(row.low, row.high) : start;
          return (
            <li key={row.id}>
              <span className="spread-name">{row.name}</span>
              <span className="spread-temps">
                {row.missingDay ? "Past this run" : `${formatTemp(row.high)} / ${formatTemp(row.low)}`}
              </span>
              <span className="spread-track">
                {start != null && end != null && (
                  <span className="spread-range" style={{ left: `${pos(start)}%`, width: `${Math.max(pos(end) - pos(start), 0)}%` }} />
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {spread.excluded.length > 0 && <p className="left-out">Left out, no data here: {spread.excluded.join(", ")}.</p>}
      <p className="method">
        Unweighted mean of each center’s flagship — ECMWF IFS, GFS, ICON, GEM, UKMO, Météo-France, JMA, and CMA GRAPES — when that model returns data. Highs and lows are averaged separately. The bars are each model’s own high and low. Wind direction is a vector mean, and the icon is the most common weather code.
      </p>
    </div>
  );
}

export function ForecastScreen({
  place,
  bundle,
  view,
  now,
  onSelectDay,
  onUseBlend,
}: {
  place: Place;
  bundle: Bundle;
  view: View;
  now: Date;
  onSelectDay: (index: number) => void;
  onUseBlend: () => void;
}) {
  const where = placeWhere(place);
  const elev = bundle.elevation != null ? `${Math.round(bundle.elevation)} m` : "";
  const forecast = view.kind === "forecast" ? view : null;
  const day = forecast ? forecast.days[forecast.dayIndex] : undefined;

  return (
    <div className={view.kind === "gap" ? "stage is-gap" : "stage"}>
      <section className="hero">
        <p className="coords">
          {formatCoords(place.latitude, place.longitude)}
          {elev ? ` · ${elev}` : ""}
        </p>
        <h1 data-testid="place-name">{place.name}</h1>
        {where && <p className="where">{where}</p>}
        <p className="clock">
          {formatPlaceClock(bundle.timezone, now)}
          {bundle.timezoneAbbreviation ? <span> {bundle.timezoneAbbreviation}</span> : null}
        </p>
        {view.kind === "gap" ? (
          <div className="gap" data-testid="coverage">
            <h2>{view.modelName} doesn’t cover {place.name}</h2>
            <p>
              {view.blend
                ? "None of the flagship models returned data for this point."
                : `${view.provider ? `${view.provider} · ` : ""}${view.region}. This model has no data here.`}
            </p>
            {!view.blend && (
              <button type="button" className="ghost" onClick={onUseBlend}>
                Use blended
              </button>
            )}
          </div>
        ) : (
          forecast && (
            <>
              <p className="eyebrow light">{forecast.sourceLabel}</p>
              <p className="temp" data-testid="temperature">
                {forecast.current.temperature == null ? "—" : Math.round(forecast.current.temperature)}
                <span className="deg">°{bundle.units.temperature === "fahrenheit" ? "F" : "C"}</span>
              </p>
              <p className="condition" data-testid="condition">
                <WeatherIcon code={forecast.current.weatherCode} isDay={forecast.current.isDay} size={36} />
                <span>
                  {weatherText(forecast.current.weatherCode)}
                  {forecast.current.apparent != null ? ` · feels ${formatTemp(forecast.current.apparent)}` : ""}
                </span>
              </p>
              <div className="stats">
                <Stat label="Wind" value={formatWind(forecast.current.windSpeed, forecast.current.windDirection, bundle.units)} />
                <Stat label="Humidity" value={formatPercent(forecast.current.humidity)} />
                <Stat label="Precip" value={formatPrecip(forecast.current.precipitation, bundle.units)} />
                <Stat label="Cloud" value={formatPercent(forecast.current.cloud)} />
                <Stat label="Pressure" value={formatPressure(forecast.current.pressure)} />
                <Stat label="UV" value={formatUv(forecast.current.uv)} />
              </div>
            </>
          )
        )}
      </section>
      {forecast && day && (
        <section className="board">
          <div className="board-head">
            <h2>This week</h2>
            <p>{forecast.sourceNote}</p>
          </div>
          <ol className="hours">
            {forecast.hours.map((hour) => (
              <li key={hour.time}>
                <span>{formatCivilTime(hour.time)}</span>
                <WeatherIcon code={hour.code} isDay={hour.isDay} size={22} />
                <strong>{hour.temp == null ? "—" : `${Math.round(hour.temp)}°`}</strong>
              </li>
            ))}
          </ol>
          <div className="days" role="group" aria-label="Daily forecast">
            {forecast.days.map((item, index) => {
              const empty = item.tempMax == null && item.tempMin == null;
              const foot = formatPrecipCompact(item.precipSum, bundle.units) ?? (item.precipProb != null && item.precipProb >= 30 ? formatPercent(item.precipProb) : null);
              return (
                <button
                  key={item.date}
                  type="button"
                  className={index === forecast.dayIndex ? "day is-on" : empty ? "day is-empty" : "day"}
                  aria-pressed={index === forecast.dayIndex}
                  onClick={() => onSelectDay(index)}
                >
                  <span className="day-kicker">{item.date === forecast.today ? "Today" : formatWeekday(item.date)}</span>
                  <span className="day-num">{formatDayNum(item.date)}</span>
                  <WeatherIcon code={empty ? null : item.weatherCode} isDay />
                  <span className="day-high">{formatTemp(item.tempMax)}</span>
                  <span className="day-low">{formatTemp(item.tempMin)}</span>
                  {foot && <span className="day-precip">{foot}</span>}
                </button>
              );
            })}
          </div>
          <div className="detail">
            <div>
              <h3>{formatLongDate(day.date)}</h3>
              <p>{weatherText(day.weatherCode)}</p>
              <dl>
                <div>
                  <dt>High / low</dt>
                  <dd>
                    {formatTemp(day.tempMax)} / {formatTemp(day.tempMin)}
                  </dd>
                </div>
                <div>
                  <dt>Precip</dt>
                  <dd>{formatPrecip(day.precipSum, bundle.units)}</dd>
                </div>
                <div>
                  <dt>Chance</dt>
                  <dd>{formatPercent(day.precipProb)}</dd>
                </div>
                <div>
                  <dt>Wind</dt>
                  <dd>{formatWind(day.windMax, null, bundle.units)}</dd>
                </div>
                <div>
                  <dt>Gust</dt>
                  <dd>{formatWind(day.gustMax, null, bundle.units)}</dd>
                </div>
                <div>
                  <dt>UV</dt>
                  <dd>{formatUv(day.uvMax)}</dd>
                </div>
                <div>
                  <dt>Sunrise</dt>
                  <dd>{day.sunrise ? formatCivilTime(day.sunrise) : "—"}</dd>
                </div>
                <div>
                  <dt>Sunset</dt>
                  <dd>{day.sunset ? formatCivilTime(day.sunset) : "—"}</dd>
                </div>
              </dl>
            </div>
            {forecast.spread && <SpreadList spread={forecast.spread} />}
          </div>
        </section>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
