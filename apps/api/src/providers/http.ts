export async function fetchJson(
  url: string,
  init: { headers?: Record<string, string>; signal: AbortSignal }
): Promise<unknown> {
  const response = await fetch(url, { headers: init.headers, signal: init.signal });
  if (!response.ok) {
    throw new Error(`Upstream responded with HTTP ${response.status}`);
  }
  return response.json();
}

export function fillUrlTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = values[key];
    return value === undefined ? '' : encodeURIComponent(String(value));
  });
}
