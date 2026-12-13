// users has three UTM columns. Keep the Short ID in the existing landing URL
// across sessions, without copying unrelated query parameters into the cookie.
export function firstTouchLanding(touch: { path?: unknown; content?: unknown }): string | undefined {
  if (typeof touch.path !== 'string' || !/^\/(?!\/)[^?#\\\s]*$/.test(touch.path)
    || typeof touch.content !== 'string' || !touch.content) return;
  const params = new URLSearchParams({ utm_content: touch.content.slice(0, 100) });
  return `${touch.path.slice(0, 200)}?${params}`.slice(0, 500);
}
