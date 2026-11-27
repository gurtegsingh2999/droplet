export function isObj(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.name === "TimeoutError") return "The request timed out.";
  if (error instanceof Error && error.message && error.message !== "Failed to fetch") return error.message;
  return fallback;
}
