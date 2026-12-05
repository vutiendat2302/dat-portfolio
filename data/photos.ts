import type { PhotoAlbum, PhotoAlbumCard, PhotoItem, PhotoPreview } from "@/data/types";
import manifest from "@/data/photoVariants.json";
import photosData from "@/data/translations/photos.json";
import { getAlbumMediaCount, getPublishedAlbumMedia, isLocalAlbumImage } from "@/lib/albumMedia";
import { getYouTubeThumbnailUrl, parseYouTubeUrl } from "@/lib/youtube";

type RawPhotoItem = Omit<PhotoItem, "preview" | "src"> & {
  src?: string;
};

type AlbumData = Omit<PhotoAlbum, "coverPreview" | "mediaCount" | "photos"> & {
  photos: RawPhotoItem[];
};

const previews: Record<string, PhotoPreview> = manifest;

function getLocalPreview(src: string): PhotoPreview {
  const preview = previews[src];
  if (!preview) throw new Error(`Missing photo variants for ${src}. Run npm run photos:variants.`);

  return {
    width: preview.width,
    height: preview.height,
    blurDataURL: preview.blurDataURL,
    variants: preview.variants,
  };
}

function getYouTubePreview(
  youtubeUrl: string,
  width?: number,
  height?: number,
  aspectRatio?: PhotoItem["aspectRatio"],
): { thumbnailSrc: string; preview: PhotoPreview } {
  const parsed = parseYouTubeUrl(youtubeUrl);
  if (!parsed) {
    throw new Error(`Invalid YouTube URL in photos data: ${youtubeUrl}`);
  }

  const thumbnailSrc = getYouTubeThumbnailUrl(parsed.id);
  const ratio = aspectRatio ?? (parsed.isShort ? "portrait" : "landscape");
  const [defaultWidth, defaultHeight] = ratio === "portrait" ? [720, 1280]
    : ratio === "square" ? [1080, 1080] : [1280, 720];
  const [resolvedWidth, resolvedHeight] = width && height && width > 0 && height > 0
    ? [width, height] : [defaultWidth, defaultHeight];

  return {
    thumbnailSrc,
    preview: {
      width: resolvedWidth,
      height: resolvedHeight,
      blurDataURL: "",
      variants: [{ src: thumbnailSrc, width: 480 }],
    },
  };
}

function resolvePhotoItem(photo: RawPhotoItem): PhotoItem {
  if (photo.youtubeUrl) {
    const { thumbnailSrc, preview } = getYouTubePreview(
      photo.youtubeUrl,
      photo.width,
      photo.height,
      photo.aspectRatio,
    );
    return {
      ...photo,
      src: photo.src || thumbnailSrc,
      preview: photo.src
        ? { ...getLocalPreview(photo.src), width: preview.width, height: preview.height }
        : preview,
    };
  }

  if (isLocalAlbumImage(photo.src)) {
    return { ...photo, src: photo.src, preview: getLocalPreview(photo.src) };
  }

  throw new Error(`Photo "${photo.id}" must provide either a local src or a valid youtubeUrl.`);
}

function resolveAlbumCover(
  coverImage: string,
  photos: PhotoItem[],
): { coverImage: string; coverPreview: PhotoPreview } {
  if (isLocalAlbumImage(coverImage)) {
    return { coverImage, coverPreview: getLocalPreview(coverImage) };
  }

  if (parseYouTubeUrl(coverImage)) {
    const { thumbnailSrc, preview } = getYouTubePreview(coverImage);
    return { coverImage: thumbnailSrc, coverPreview: preview };
  }

  if (coverImage) throw new Error(`Invalid album coverImage: ${coverImage}`);
  const first = photos.find((photo) => !photo.youtubeUrl) ?? photos[0];
  if (first) {
    return { coverImage: first.src, coverPreview: first.preview };
  }

  throw new Error(`Missing valid coverImage: ${coverImage}`);
}

export const photoAlbums: PhotoAlbum[] = (photosData as AlbumData[]).flatMap((album) => {
  const photos = getPublishedAlbumMedia(album.photos, album.slug).map(resolvePhotoItem);
  if (!photos.length) return [];
  const { coverImage, coverPreview } = resolveAlbumCover(album.coverImage, photos);

  return [{
    ...album,
    coverImage,
    coverPreview,
    mediaCount: getAlbumMediaCount(photos),
    photos,
  }];
});

export const photoAlbumCards: PhotoAlbumCard[] = photoAlbums.map((album) => ({
  id: album.id,
  slug: album.slug,
  title: album.title,
  description: album.description,
  category: album.category,
  year: album.year,
  date: album.date,
  coverPreview: album.coverPreview,
  mediaCount: album.mediaCount,
}));

export function getAlbumsByCategory(category: "me" | "everyone"): PhotoAlbum[] {
  return photoAlbums.filter((album) => album.category === category);
}

export function getAlbumBySlug(slug: string): PhotoAlbum | undefined {
  return photoAlbums.find((album) => album.slug === slug);
}
