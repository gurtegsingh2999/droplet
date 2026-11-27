import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { buildView, todayIndex } from "./lib/blend";
import { errorMessage, isAbort } from "./lib/http";
import { placeLabel } from "./lib/format";
import { BLEND_ID } from "./lib/models";
import { isPostalQuery, placeFromGeolocation, preferExample, searchPlaces } from "./lib/places";
import { loadDesk, saveDesk } from "./lib/storage";
import type { Bundle, Place } from "./lib/types";
import { loadForecast, peekForecast } from "./lib/weather";
import { EmptyState, ErrorState, ForecastScreen, LoadingState, LocateButton, Mark, ModelMenu, SearchBar } from "./ui";

export function App() {
  const [boot] = useState(() => loadDesk() ?? { place: null as Place | null, modelId: BLEND_ID });
  const [place, setPlace] = useState<Place | null>(boot.place);
  const [modelId, setModelId] = useState(boot.modelId);
  const [query, setQuery] = useState(boot.place ? placeLabel(boot.place) : "");
  const committed = useRef(boot.place ? placeLabel(boot.place) : "");
  const placeRef = useRef(place);
  placeRef.current = place;

  const [suggestions, setSuggestions] = useState<Place[]>([]);
  const [alternates, setAlternates] = useState<Place[]>([]);
  const [suggestQuery, setSuggestQuery] = useState("");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [hi, setHi] = useState(0);
  const [modelOpen, setModelOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [phase, setPhase] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [selectedDay, setSelectedDay] = useState(0);
  const [now, setNow] = useState(() => new Date());

  const commitPlace = useCallback((next: Place) => {
    const label = placeLabel(next);
    committed.current = label;
    setQuery(label);
    setPlace(next);
    setSuggestOpen(false);
    setModelOpen(false);
    setNotice(null);
    setAlternates([]);
  }, []);

  useEffect(() => {
    saveDesk({ place, modelId });
  }, [place, modelId]);

  useEffect(() => {
    document.title = place ? `${place.name} · Isobar` : "Isobar";
  }, [place]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (query === committed.current) return;
    setAlternates([]);
    const q = query.trim();
    if (q.length < 2) {
      setSuggestions([]);
      setSuggestQuery("");
      setSearching(false);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      setSuggestOpen(true);
      searchPlaces(q, ctrl.signal).then(
        (found) => {
          if (ctrl.signal.aborted) return;
          setSuggestions(found);
          setSuggestQuery(q);
          setHi(0);
          setSearching(false);
          const top = found[0];
          const usZip = /^\d{5}(?:-\d{4})?$/.test(q) && top?.countryCode === "US";
          if (isPostalQuery(q) && top && (found.length === 1 || usZip)) {
            commitPlace(top);
            setAlternates(found.filter((place) => place.key !== top.key));
          }
        },
        (error: unknown) => {
          if (isAbort(error) || ctrl.signal.aborted) return;
          setSearching(false);
          setSuggestions([]);
          setNotice(errorMessage(error, "The place service didn't respond."));
        },
      );
    }, 280);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, commitPlace]);

  useEffect(() => {
    const current = placeRef.current;
    if (!current) {
      setBundle(null);
      setPhase("idle");
      return;
    }
    const cached = peekForecast(current);
    if (cached) {
      setBundle(cached);
      setSelectedDay(todayIndex(cached));
      setPhase("ready");
      setLoadError(null);
      if (cached.timezone && cached.timezone !== current.timezone) {
        setPlace((prev) => (prev && prev.key === current.key && prev.timezone !== cached.timezone ? { ...prev, timezone: cached.timezone } : prev));
      }
      return;
    }
    const ctrl = new AbortController();
    setPhase("loading");
    setBundle(null);
    setLoadError(null);
    loadForecast(current, ctrl.signal).then(
      (next) => {
        if (ctrl.signal.aborted) return;
        setBundle(next);
        setSelectedDay(todayIndex(next));
        setPhase("ready");
        if (next.timezone) {
          setPlace((prev) => (prev && prev.key === current.key && prev.timezone !== next.timezone ? { ...prev, timezone: next.timezone } : prev));
        }
      },
      (error: unknown) => {
        if (isAbort(error) || ctrl.signal.aborted) return;
        setPhase("error");
        setLoadError(errorMessage(error, "The forecast didn't load."));
      },
    );
    return () => ctrl.abort();
  }, [place?.key, attempt]);

  const view = useMemo(() => (bundle ? buildView(bundle, modelId, selectedDay, now) : null), [bundle, modelId, selectedDay, now]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (query === committed.current) {
      setSuggestOpen(false);
      return;
    }
    if (q.length < 2) {
      setNotice("Enter a ZIP, postal code, or city.");
      return;
    }
    if (suggestQuery === q && suggestions.length) {
      const pick = suggestions[Math.min(hi, suggestions.length - 1)];
      if (pick) commitPlace(pick);
      return;
    }
    setSearching(true);
    setNotice(null);
    try {
      const found = await searchPlaces(q, AbortSignal.timeout(12000));
      setSuggestions(found);
      setSuggestQuery(q);
      setHi(0);
      const pick = preferExample(q, found);
      if (pick && (found.length === 1 || isPostalQuery(q))) commitPlace(pick);
      else if (pick && found.length > 1) setSuggestOpen(true);
      else {
        setSuggestOpen(true);
        setNotice("No place matches that.");
      }
    } catch (error) {
      if (!isAbort(error)) setNotice(errorMessage(error, "The place service didn't respond."));
    } finally {
      setSearching(false);
    }
  }

  async function onExample(example: string) {
    setNotice(null);
    setQuery(example);
    try {
      const found = await searchPlaces(example, AbortSignal.timeout(12000));
      const pick = preferExample(example, found);
      if (pick) commitPlace(pick);
      else setNotice("No place matches that.");
    } catch (error) {
      if (!isAbort(error)) setNotice(errorMessage(error, "The place service didn't respond."));
    }
  }

  function onClear() {
    committed.current = "";
    setQuery("");
    setSuggestions([]);
    setSuggestQuery("");
    setSuggestOpen(false);
    setAlternates([]);
  }

  function forget() {
    onClear();
    setPlace(null);
    setBundle(null);
    setPhase("idle");
    setNotice(null);
    setLoadError(null);
  }

  async function locate() {
    if (!navigator.geolocation) {
      setNotice("This browser can't share a location.");
      return;
    }
    setLocating(true);
    setNotice(null);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
      });
      const next = await placeFromGeolocation(pos.coords.latitude, pos.coords.longitude, AbortSignal.timeout(12000));
      commitPlace(next);
    } catch (error) {
      setNotice(geoMessage(error));
    } finally {
      setLocating(false);
    }
  }

  const summary =
    place && view?.kind === "forecast"
      ? `${place.name}, ${view.sourceLabel}, ${view.current.temperature == null ? "temperature unavailable" : `${Math.round(view.current.temperature)} degrees`}`
      : place && view?.kind === "gap"
        ? `${view.modelName} doesn't cover ${place.name}`
        : "";

  return (
    <div className="wrap">
      <a className="skip" href="#forecast">
        Skip to forecast
      </a>
      <header>
        <div className="brand">
          <Mark />
          <div>
            <p className="brand-name">Isobar</p>
            <p className="brand-sub">Weather desk</p>
          </div>
        </div>
        <SearchBar
          query={query}
          suggestions={suggestions}
          open={suggestOpen}
          hi={hi}
          searching={searching}
          onQuery={(value) => {
            setQuery(value);
            setNotice(null);
          }}
          onSubmit={onSubmit}
          onPick={commitPlace}
          onHi={setHi}
          onOpen={() => {
            setSuggestOpen(true);
            setModelOpen(false);
          }}
          onClose={() => setSuggestOpen(false)}
          onClear={onClear}
        />
        <LocateButton busy={locating} onClick={() => void locate()} />
        <ModelMenu
          modelId={modelId}
          bundle={bundle}
          open={modelOpen}
          onOpenChange={(open) => {
            setModelOpen(open);
            if (open) setSuggestOpen(false);
          }}
          onChange={setModelId}
        />
      </header>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {alternates.length > 0 && (
        <p className="alts">
          Also matched
          {alternates.map((alt) => (
            <button key={alt.key} type="button" onClick={() => commitPlace(alt)}>
              {alt.name}, {alt.country}
            </button>
          ))}
        </p>
      )}
      <p className="sr-only" aria-live="polite">
        {summary}
      </p>
      <main id="forecast">
        {!place && <EmptyState onExample={(example) => void onExample(example)} />}
        {place && phase === "loading" && <LoadingState place={place} />}
        {place && phase === "error" && <ErrorState place={place} message={loadError ?? "The forecast didn't load."} onRetry={() => setAttempt((value) => value + 1)} />}
        {place && phase === "ready" && bundle && view && (
          <ForecastScreen place={place} bundle={bundle} view={view} now={now} onSelectDay={setSelectedDay} onUseBlend={() => setModelId(BLEND_ID)} />
        )}
      </main>
      <footer>
        <p>Forecasts from Open-Meteo. US ZIPs and postal codes from Zippopotam; cities from Open-Meteo geocoding. Saved in this browser only.</p>
        {place && (
          <button type="button" className="text-button" onClick={forget}>
            Forget this place
          </button>
        )}
      </footer>
    </div>
  );
}

function geoMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code: number }).code;
    if (code === 1) return "Location permission is blocked in this browser.";
    if (code === 3) return "The location request timed out.";
    if (code === 2) return "This device didn't share a location.";
  }
  return errorMessage(error, "Couldn't resolve that location.");
}
