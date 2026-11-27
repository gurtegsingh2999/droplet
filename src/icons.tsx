import type { ReactElement } from "react";
import { iconKind, type IconKind } from "./lib/wmo";

type Props = { code: number | null; isDay: boolean | null; size?: number };

export function WeatherIcon({ code, isDay, size = 28 }: Props) {
  const kind = iconKind(code, isDay);
  return (
    <svg className={`glyph glyph-${kind}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {glyph(kind)}
    </svg>
  );
}

function glyph(kind: IconKind): ReactElement {
  switch (kind) {
    case "clear":
      return (
        <>
          <circle cx="12" cy="12" r="4" fill="currentColor" />
          <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5 5l1.6 1.6M17.4 17.4 19 19M19 5l-1.6 1.6M6.6 17.4 5 19" />
          </g>
        </>
      );
    case "clear-night":
      return <path fill="currentColor" d="M14.5 3.2a7.8 7.8 0 1 0 6.2 12.4A6.4 6.4 0 0 1 14.5 3.2z" />;
    case "partly":
      return (
        <>
          <circle cx="8" cy="8" r="3" fill="currentColor" />
          <Cloud />
        </>
      );
    case "partly-night":
      return (
        <>
          <path fill="currentColor" d="M8.2 3.4a5 5 0 1 0 4.2 7.6A4.2 4.2 0 0 1 8.2 3.4z" />
          <Cloud />
        </>
      );
    case "cloud":
      return <Cloud />;
    case "fog":
      return (
        <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M4 9h16M3 12h18M5 15h14M7 18h10" />
        </g>
      );
    case "drizzle":
      return (
        <>
          <Cloud />
          <Drops count={2} />
        </>
      );
    case "rain":
      return (
        <>
          <Cloud />
          <Drops count={3} />
        </>
      );
    case "showers":
      return (
        <>
          <circle cx="17.5" cy="6" r="2" fill="currentColor" />
          <Cloud />
          <Drops count={3} />
        </>
      );
    case "snow":
    case "snow-showers":
      return (
        <>
          <Cloud />
          <g fill="currentColor">
            <circle cx="8" cy="19" r="1.1" />
            <circle cx="12" cy="20.2" r="1.1" />
            <circle cx="16" cy="19" r="1.1" />
          </g>
        </>
      );
    case "thunder":
      return (
        <>
          <Cloud />
          <path fill="currentColor" d="M11 15.2h2.4L11.2 22h2.3l2.4-4.6H13.4l1.4-2.2z" />
        </>
      );
    default:
      return <circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2 2" />;
  }
}

function Cloud() {
  return <path fill="currentColor" d="M8 17.2h8.2a3.1 3.1 0 0 0 .3-6.2 4.3 4.3 0 0 0-8.3-1.3A2.9 2.9 0 0 0 8 17.2z" />;
}

function Drops({ count }: { count: number }) {
  const xs = count === 2 ? [9, 14] : [8, 12, 16];
  return (
    <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      {xs.map((x) => (
        <path key={x} d={`M${x} 17.6v3.2`} />
      ))}
    </g>
  );
}
