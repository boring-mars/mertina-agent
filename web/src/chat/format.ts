/** Small display formatters for the chat and the inspector. */

export function seconds(ms: number): string {
  return (Math.max(0, ms) / 1000).toFixed(1);
}

/** Pretty JSON for display, or the text unchanged when it is not JSON. */
export function prettyJson(value: unknown): string {
  if (typeof value === "string") {
    try {
      return JSON.stringify(JSON.parse(value) as unknown, null, 2);
    } catch {
      return value;
    }
  }
  return JSON.stringify(value, null, 2);
}

/** A one-line summary of tool arguments, such as `query: "Python 3.13"`. */
export function argumentSummary(value: unknown): string {
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      return value;
    }
  }
  if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
    return Object.entries(parsed)
      .map(([key, item]) => `${key}: ${JSON.stringify(item)}`)
      .join(", ");
  }
  return JSON.stringify(parsed);
}
