"use client";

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
  const src = preview.variants[0].src;
  const image = (
    <Image
      src={src}
      alt={alt}
      fill
      loading="lazy"
      unoptimized
      className={className}
      data-photo-index={photoIndex}
      onError={(event) => event.currentTarget.classList.add("invisible")}
    />
  );
  if (!src.startsWith("/photo-variants/")) return image;

  const srcSet = preview.variants.map(({ src, width }) => `${src} ${width}w`).join(", ");
  return (
    <picture>
      <source type="image/webp" srcSet={srcSet} sizes={`auto, ${sizes}`} />
      {image}
    </picture>
  );
}
