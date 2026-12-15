/** Turns an IPC rejection into a readable message, removing Electron's "Error invoking remote method" prefix. */
export function errorMessage(reason: unknown, fallback: string): string {
  const raw = reason instanceof Error ? reason.message : typeof reason === "string" ? reason : "";
  const cleaned = raw.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, "").trim();
  return cleaned || fallback;
}
