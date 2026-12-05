import type { AlbumMediaCount } from "@/data/types";
import type { Dictionary } from "@/i18n/types";
import { parseYouTubeUrl } from "@/lib/youtube";

export const localVideoExtensions = new Set([
  ".mp4", ".mov", ".webm", ".mkv", ".avi", ".m4v", ".mts", ".m2ts", ".wmv", ".mpg", ".mpeg", ".3gp",
]);

export function isLocalAlbumImage(src?: string): src is string {
  return Boolean(src && /^\/(?!\/)[^?#]+\.(?:jpe?g|png|webp)$/i.test(src) &&
    !src.split("/").some((part) => part === ".." || part.includes("\\")));
}

interface AlbumMediaSource {
  id: string;
  src?: string;
  youtubeUrl?: string;
  videoFile?: string;
}

export function getPublishedAlbumMedia<T extends AlbumMediaSource>(items: T[], slug: string): T[] {
  return items.filter(({ id, src, youtubeUrl, videoFile }) => {
    if (youtubeUrl !== undefined || videoFile) {
      if (!youtubeUrl?.trim()) return false;
      if (!parseYouTubeUrl(youtubeUrl)) {
        throw new Error(`Invalid YouTube URL for album "${slug}", item "${id}".`);
      }
      if (src && !isLocalAlbumImage(src)) {
        throw new Error(`Invalid local thumbnail for album "${slug}", item "${id}".`);
      }
      return true;
    }
    if (!isLocalAlbumImage(src)) {
      throw new Error(`Missing valid local image for album "${slug}", item "${id}".`);
    }
    return true;
  });
}

export function getAlbumMediaCount(items: readonly { youtubeUrl?: string }[]): AlbumMediaCount {
  const videos = items.filter(({ youtubeUrl }) => Boolean(youtubeUrl)).length;
  return { photos: items.length - videos, videos };
}

export function formatMediaCount(
  { photos, videos }: AlbumMediaCount,
  labels: Dictionary["photosPage"]["mediaCount"],
): string {
  return [
    photos ? `${photos} ${photos === 1 ? labels.photo : labels.photos}` : "",
    videos ? `${videos} ${videos === 1 ? labels.video : labels.videos}` : "",
  ].filter(Boolean).join(" · ");
}
