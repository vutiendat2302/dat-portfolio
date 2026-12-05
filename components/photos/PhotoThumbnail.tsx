import Image from "next/image";

import type { PhotoPreview } from "@/data/types";

interface PhotoThumbnailProps {
  preview: PhotoPreview;
  alt: string;
  sizes: string;
  className: string;
  photoIndex?: number;
}

export function PhotoThumbnail({
  preview,
  alt,
  sizes,
  className,
  photoIndex,
}: PhotoThumbnailProps) {
  const srcSet = preview.variants.map(({ src, width }) => `${src} ${width}w`).join(", ");

  return (
    <picture>
      <source type="image/webp" srcSet={srcSet} sizes={`auto, ${sizes}`} />
      <Image
        src={preview.variants[0].src}
        alt={alt}
        fill
        loading="lazy"
        unoptimized
        className={className}
        data-photo-index={photoIndex}
      />
    </picture>
  );
}
