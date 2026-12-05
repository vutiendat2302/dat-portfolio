const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;

export interface ParsedYouTubeVideo {
  id: string;
  isShort: boolean;
}

export function parseYouTubeUrl(rawUrl?: string): ParsedYouTubeVideo | null {
  if (!rawUrl) return null;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return null;

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  let id: string | null = null;
  let isShort = false;

  if (host === "youtu.be") {
    id = parsed.pathname.split("/").filter(Boolean)[0] ?? null;
  } else if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com" ||
    host === "youtube-nocookie.com"
  ) {
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments[0] === "watch") {
      id = parsed.searchParams.get("v");
    } else if (segments[0] === "shorts" && segments[1]) {
      id = segments[1];
      isShort = true;
    } else if (segments[0] === "embed" && segments[1]) {
      id = segments[1];
    } else if (segments[0] === "live" && segments[1]) {
      id = segments[1];
    }
  }

  if (!id || !YOUTUBE_ID_PATTERN.test(id)) return null;
  return { id, isShort };
}

export function getYouTubeEmbedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`;
}

export function getYouTubeThumbnailUrl(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

export function getYouTubeWatchUrl(id: string, isShort = false): string {
  return isShort
    ? `https://www.youtube.com/shorts/${id}`
    : `https://www.youtube.com/watch?v=${id}`;
}
