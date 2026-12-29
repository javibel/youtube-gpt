// A creator often pastes a video link instead of a topic. Without the video's title the
// model can only guess, so read it from YouTube's public oEmbed endpoint (no key, no quota).
const VIDEO_LINK = /^(?:https?:\/\/)?(?:(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])\S*$/;

export function videoIdFromTopic(topic: unknown): string | null {
  return typeof topic === 'string' ? topic.trim().match(VIDEO_LINK)?.[1] ?? null : null;
}

export async function readVideoTopic(topic: unknown): Promise<{ title: string; author: string } | null> {
  const id = videoIdFromTopic(topic);
  if (!id) return null;
  try {
    const url = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id);
    const response = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: 'error', cache: 'no-store' });
    if (!response.ok) return null;
    const { title, author_name: author } = await response.json();
    if (typeof title !== 'string' || !title.trim()) return null;
    return { title: title.trim().slice(0, 200), author: typeof author === 'string' ? author.trim().slice(0, 100) : '' };
  } catch {
    return null; // The generation can proceed; the prompt handles an unknown link.
  }
}
