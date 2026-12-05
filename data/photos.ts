import type { PhotoAlbum, PhotoAlbumCard, PhotoItem, PhotoPreview } from "@/data/types";
import manifest from "@/data/photoVariants.json";
import photosData from "@/data/translations/photos.json";

type AlbumData = Omit<PhotoAlbum, "coverPreview" | "photos"> & {
  photos: Omit<PhotoItem, "preview">[];
};

const previews: Record<string, PhotoPreview> = manifest;

function getPreview(src: string): PhotoPreview {
  const preview = previews[src];
  if (!preview) throw new Error(`Missing photo variants for ${src}. Run npm run photos:variants.`);

  return {
    width: preview.width,
    height: preview.height,
    blurDataURL: preview.blurDataURL,
    variants: preview.variants,
  };
}

export const photoAlbums: PhotoAlbum[] = (photosData as AlbumData[]).map((album) => ({
  ...album,
  coverPreview: getPreview(album.coverImage),
  photos: album.photos.map((photo) => ({ ...photo, preview: getPreview(photo.src) })),
}));

export const photoAlbumCards: PhotoAlbumCard[] = photoAlbums.map((album) => ({
  id: album.id,
  slug: album.slug,
  title: album.title,
  description: album.description,
  category: album.category,
  year: album.year,
  date: album.date,
  coverPreview: album.coverPreview,
  photoCount: album.photos.length,
}));

export function getAlbumsByCategory(category: "me" | "everyone"): PhotoAlbum[] {
  return photoAlbums.filter((album) => album.category === category);
}

export function getAlbumBySlug(slug: string): PhotoAlbum | undefined {
  return photoAlbums.find((album) => album.slug === slug);
}
