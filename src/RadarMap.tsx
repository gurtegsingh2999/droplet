import { useEffect, useRef, useState } from "react";
import { isAbort } from "./lib/http";
import { basemapTiles, loadRadarIndex, radarImageUrl, type RadarFrame } from "./lib/radar";

type Props = {
  latitude: number;
  longitude: number;
  placeName: string;
};

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

export function RadarMap({ latitude, longitude, placeName }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [viewSize, setViewSize] = useState(0);
  const [host, setHost] = useState("https://tilecache.rainviewer.com");
  const [frames, setFrames] = useState<RadarFrame[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [status, setStatus] = useState("Loading radar");
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => setViewSize(Math.max(1, Math.min(stage.clientWidth, stage.clientHeight)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    const pull = () => {
      loadRadarIndex(ctrl.signal).then(
        (next) => {
          if (ctrl.signal.aborted) return;
          setHost(next.host);
          setFrames(next.frames);
          setIndex(0);
          setImageFailed(false);
          setStatus(next.frames.length ? "" : "No radar frames right now.");
        },
        (error: unknown) => {
          if (isAbort(error) || ctrl.signal.aborted) return;
          setStatus(error instanceof Error ? error.message : "Radar didn't load.");
        },
      );
    };
    pull();
    const timer = window.setInterval(pull, 5 * 60 * 1000);
    return () => {
      ctrl.abort();
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    setImageFailed(false);
  }, [latitude, longitude, index, host]);

  useEffect(() => {
    if (reduced || !playing || frames.length < 2) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % frames.length);
    }, 800);
    return () => window.clearInterval(timer);
  }, [frames.length, playing, reduced]);

  const frame = frames[reduced ? frames.length - 1 : index];
  const tiles = viewSize > 0 ? basemapTiles(latitude, longitude, viewSize) : [];
  const src = frame ? radarImageUrl(host, frame, latitude, longitude) : "";
  const when = frame
    ? new Date(frame.time * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : "";
  const caption = imageFailed ? "Radar image unavailable" : status || (when ? `Live radar · ${when}` : "Loading radar");

  return (
    <figure className="radar">
      <div ref={stageRef} className="radar-stage">
        <div className="radar-map" role="img" aria-label={`Live weather radar centered on ${placeName}`}>
          {tiles.map((tile) => (
            <img
              key={tile.key}
              className="radar-base"
              alt=""
              src={tile.url}
              draggable={false}
              decoding="async"
              style={{ left: tile.left, top: tile.top, width: tile.size, height: tile.size }}
            />
          ))}
          {src && (
            <img
              key={`${src}`}
              className="radar-overlay"
              alt=""
              src={src}
              draggable={false}
              decoding="async"
              onLoad={() => setImageFailed(false)}
              onError={() => setImageFailed(true)}
            />
          )}
          <span className="radar-pin" aria-hidden="true" />
        </div>
        <div className="radar-bar">
          <span>{caption}</span>
          {frames.length > 1 && !reduced && (
            <button type="button" onClick={() => setPlaying((value) => !value)}>
              {playing ? "Pause" : "Play"}
            </button>
          )}
        </div>
      </div>
      <figcaption>
        Centered on {placeName}.{" "}
        <a href="https://www.rainviewer.com/">RainViewer</a>
        {" · "}
        <a href="https://www.esri.com/en-us/legal/terms/data-attributions">Esri</a>
      </figcaption>
    </figure>
  );
}
