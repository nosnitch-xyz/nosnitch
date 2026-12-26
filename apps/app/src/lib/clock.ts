/**
 * The time by our own server, in milliseconds since 1970. The clock of a device can be wrong, and
 * some decisions about money depend on the time.
 */
export async function serverTime(): Promise<number> {
  const response = await fetch("/", { method: "HEAD", cache: "no-store" });
  const time = Date.parse(response.headers.get("date") ?? "");
  if (Number.isNaN(time)) throw new Error("Our server sent no time");
  return time;
}
