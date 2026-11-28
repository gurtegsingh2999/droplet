import { useId, type FormEvent, type KeyboardEvent } from "react";
import { WeatherIcon } from "./icons";
import { BLEND_ID, MODELS } from "./lib/models";
import { winterBrief } from "./lib/closure";
import { formatTemp, formatWeekday, placeMeta, placeWhere } from "./lib/format";
import type { Bundle, Place, View } from "./lib/types";
import { weatherText } from "./lib/wmo";

type MenuOption = { id: string; name: string; miss: boolean };

function optionFor(bundle: Bundle | null, model: (typeof MODELS)[number]): MenuOption {
  const run = bundle?.models.find((item) => item.id === model.id);
  return { id: model.id, name: model.name, miss: Boolean(bundle && run && !run.available) };
}

function modelGroups(bundle: Bundle | null): { label: string; options: MenuOption[] }[] {
  return [
    { label: "Blend", options: [{ id: BLEND_ID, name: "Blended", miss: false }] },
    { label: "Global", options: MODELS.filter((model) => model.group === "global").map((model) => optionFor(bundle, model)) },
    { label: "Regional", options: MODELS.filter((model) => model.group === "regional").map((model) => optionFor(bundle, model)) },
  ];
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

export function ModelSelect({ modelId, bundle, onChange }: { modelId: string; bundle: Bundle | null; onChange: (id: string) => void }) {
  return (
    <label className="model-select">
      <span>Model</span>
      <select aria-label="Forecast model" value={modelId} onChange={(event) => onChange(event.target.value)}>
        {modelGroups(bundle).map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.miss ? `${option.name} — no coverage` : option.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

export function LocateButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <button type="button" className="locate" onClick={onClick} disabled={busy} aria-busy={busy}>
      {busy ? "Locating…" : "Use my location"}
    </button>
  );
}

export function EmptyState() {
  return <p className="empty">Search a ZIP, postal code, or city. Or use your location.</p>;
}

export function LoadingState({ place }: { place: Place }) {
  return (
    <section className="facts" aria-busy="true">
      <h1>{place.name}</h1>
      {placeWhere(place) && <p className="where">{placeWhere(place)}</p>}
      <p className="muted">Loading forecast.</p>
    </section>
  );
}

export function ErrorState({ place, message, onRetry }: { place: Place; message: string; onRetry: () => void }) {
  return (
    <section className="facts">
      <h1>{place.name}</h1>
      {placeWhere(place) && <p className="where">{placeWhere(place)}</p>}
      <p className="muted">{message}</p>
      <button type="button" className="text-button" onClick={onRetry}>
        Try again
      </button>
    </section>
  );
}

export function ForecastFacts({
  place,
  bundle,
  view,
  modelId,
  now,
  onUseBlend,
}: {
  place: Place;
  bundle: Bundle;
  view: View;
  modelId: string;
  now: Date;
  onUseBlend: () => void;
}) {
  const where = placeWhere(place);
  if (view.kind === "gap") {
    return (
      <section className="facts">
        <h1 data-testid="place-name">{place.name}</h1>
        {where && <p className="where">{where}</p>}
        <p data-testid="coverage">
          {view.modelName} doesn’t cover {place.name}.
        </p>
        {!view.blend && (
          <button type="button" className="text-button" onClick={onUseBlend}>
            Use blended
          </button>
        )}
      </section>
    );
  }

  const unit = bundle.units.temperature === "fahrenheit" ? "F" : "C";
  const start = Math.max(0, view.days.findIndex((day) => day.date === view.today));
  const days = view.days.slice(start, start + 5);
  const brief = winterBrief(bundle, modelId, now);

  return (
    <section className="facts">
      <h1 data-testid="place-name">{place.name}</h1>
      {where && <p className="where">{where}</p>}
      <p className="temp" data-testid="temperature">
        {view.current.temperature == null ? "—" : Math.round(view.current.temperature)}
        <span>°{unit}</span>
      </p>
      <p className="condition" data-testid="condition">
        {weatherText(view.current.weatherCode)}
      </p>
      <p className="source">{view.sourceLabel}</p>
      {(brief.detail || brief.closure) && (
        <div className="winter">
          {brief.detail && (
            <p className="snow" data-testid="snow">
              {brief.detail}
            </p>
          )}
          {brief.closure && (
            <>
              <p className="call" data-testid="closure">
                <strong>{brief.closure.call}</strong>
                <span>{brief.closure.percent}%</span>
              </p>
              <p className="estimate">
                For {brief.closure.day}. Estimate of a work or school closure, from snow, ice, wind, and temperature. Not an official closure.
              </p>
            </>
          )}
        </div>
      )}
      <ol className="days" aria-label="Next few days">
        {days.map((day) => {
          const empty = day.tempMax == null && day.tempMin == null;
          return (
            <li key={day.date}>
              <span>{day.date === view.today ? "Today" : formatWeekday(day.date)}</span>
              <WeatherIcon code={empty ? null : day.weatherCode} isDay size={18} />
              <strong>{formatTemp(day.tempMax)}</strong>
              <span className="low">{formatTemp(day.tempMin)}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
