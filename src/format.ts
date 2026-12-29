export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** 225000 -> "3:45" */
export function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${pad2(seconds % 60)}`;
}
