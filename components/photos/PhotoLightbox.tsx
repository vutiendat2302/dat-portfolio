"use client";

import Image from "next/image";
import { useEffect, useState, useCallback, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import type { PhotoAlbum, PhotoItem } from "@/data/types";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/types";
import { getYouTubeEmbedUrl, getYouTubeWatchUrl, parseYouTubeUrl } from "@/lib/youtube";

const emptySubscribe = () => () => {};
function useIsClient() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

interface PhotoLightboxProps {
  photo: PhotoItem | null;
  album: PhotoAlbum | null;
  previewSrc: string;
  currentIndex: number;
  totalPhotos: number;
  locale: Locale;
  labels: Dictionary["photosPage"]["lightbox"];
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
}

export function PhotoLightbox({
  photo,
  album,
  previewSrc,
  currentIndex,
  totalPhotos,
  locale,
  labels,
  onClose,
  onPrev,
  onNext,
}: PhotoLightboxProps) {
  const isClient = useIsClient();
  const video = parseYouTubeUrl(photo?.youtubeUrl);
  const isVideo = Boolean(video);
  const [copied, setCopied] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [originalStatus, setOriginalStatus] = useState<"loading" | "loaded" | "failed">("loading");

  const stageRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const hasMovedRef = useRef(false);

  // Lock body & html scroll completely while fullscreen lightbox is open
  useEffect(() => {
    if (!photo) return;

    const originalBodyOverflow = document.body.style.overflow;
    const originalHtmlOverflow = document.documentElement.style.overflow;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowLeft") {
        onPrev();
      } else if (e.key === "ArrowRight") {
        onNext();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalBodyOverflow;
      document.documentElement.style.overflow = originalHtmlOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [photo, onClose, onPrev, onNext]);

  // Google Photos style Wheel Zoom
  useEffect(() => {
    const el = stageRef.current;
    if (!el || isVideo) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.25 : -0.25;
      setZoom((prev) => {
        const next = Math.min(Math.max(1, +(prev + delta).toFixed(2)), 4);
        if (next === 1) {
          setPan({ x: 0, y: 0 });
        }
        return next;
      });
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
    };
  }, [isClient, isVideo]);

  // Pan / Drag handling when zoomed in
  useEffect(() => {
    if (!isDragging) return;

    const onMouseMove = (e: MouseEvent) => {
      hasMovedRef.current = true;
      setPan({
        x: e.clientX - dragStartRef.current.x,
        y: e.clientY - dragStartRef.current.y,
      });
    };

    const onMouseUp = () => {
      setIsDragging(false);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [isDragging]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    hasMovedRef.current = false;
    if (zoom > 1) {
      setIsDragging(true);
      dragStartRef.current = {
        x: e.clientX - pan.x,
        y: e.clientY - pan.y,
      };
    }
  };

  const handleStageClick = () => {
    if (hasMovedRef.current) return;
    if (zoom === 1) {
      setZoom(2);
    } else {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  };

  const handleCopyLink = useCallback(async () => {
    if (!photo) return;
    try {
      const url = new URL(window.location.href);
      url.hash = `photo-${photo.id}`;
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }, [photo]);

  if (!photo || !album || !isClient) return null;

  const photoTitle = photo.title[locale];
  const photoLocation = photo.location[locale];
  const photoStory = photo.story?.[locale];
  const albumTitle = album.title[locale];
  const videoAspectRatio = photo.preview.width / photo.preview.height;

  const lightboxContent = (
    <div
      className="fixed inset-0 top-0 left-0 right-0 bottom-0 z-[99999] w-screen h-screen h-[100dvh] w-[100dvw] bg-black flex flex-col overflow-hidden select-none animate-in fade-in duration-150"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: "100vw",
        height: "100vh",
        zIndex: 99999,
        backgroundColor: "#000000",
      }}
      role="dialog"
      aria-modal="true"
      aria-label={photoTitle}
    >
      {/* 1. Fixed Top Bar (Always at y=0, height 56px, covering 100% width) */}
      <div className="flex h-14 w-full shrink-0 items-center justify-between border-b border-[#304B67] bg-[#081830] px-4 sm:px-6 z-30 text-[#F8FBFC]">
        <div className="truncate text-xs sm:text-sm text-[#B8CFDF]">
          <span className="font-medium text-[#F8FBFC]">{albumTitle}</span>
          <span className="mx-2">·</span>
          <span>
            {currentIndex + 1} / {totalPhotos}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {video ? (
            <a
              href={getYouTubeWatchUrl(video.id, video.isShort)}
              target="_blank"
              rel="noopener noreferrer"
              className="whitespace-nowrap rounded border border-[#304B67] bg-[#102641] px-2.5 py-1.5 text-xs font-medium text-[#F8FBFC] transition-colors duration-150 hover:border-[#96DCEC] hover:text-[#96DCEC] focus-visible:outline-2"
            >
              {labels.openYouTube}
            </a>
          ) : (
            <div className="flex items-center rounded border border-[#304B67] bg-[#102641] text-xs">
              <button
                type="button"
                disabled={zoom <= 1}
                onClick={() => {
                  setZoom((prev) => {
                    const next = Math.max(1, +(prev - 0.5).toFixed(2));
                    if (next === 1) setPan({ x: 0, y: 0 });
                    return next;
                  });
                }}
                className="px-2.5 py-1.5 text-[#B8CFDF] hover:bg-[#152E4D] hover:text-[#F8FBFC] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                aria-label={labels.zoomOut}
                title={labels.zoomOut}
              >
                −
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="px-2 py-1.5 font-medium text-[#F8FBFC] hover:bg-[#152E4D] transition-colors border-x border-[#304B67] cursor-pointer min-w-[52px] text-center"
                title="Reset zoom (100%)"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                disabled={zoom >= 4}
                onClick={() => {
                  setZoom((prev) => Math.min(4, +(prev + 0.5).toFixed(2)));
                }}
                className="px-2.5 py-1.5 text-[#B8CFDF] hover:bg-[#152E4D] hover:text-[#F8FBFC] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                aria-label={labels.zoomIn}
                title={labels.zoomIn}
              >
                +
              </button>
            </div>
          )}

          {/* Copy link button */}
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 rounded border border-[#304B67] bg-[#102641] px-2.5 py-1.5 text-xs font-medium text-[#B8CFDF] transition-colors duration-150 hover:border-[#96DCEC] hover:text-[#F8FBFC] focus-visible:outline-2 cursor-pointer"
            title={copied ? labels.copied : labels.copyLink}
          >
            <svg
              className="size-4 shrink-0 fill-none stroke-current"
              strokeWidth="1.75"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-3.636l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244"
              />
            </svg>
            <span className="hidden sm:inline">
              {copied ? labels.copied : labels.copyLink}
            </span>
          </button>

          {/* Close button with Arctic Blue primary hover */}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded border border-[#304B67] bg-[#102641] px-3 py-1.5 text-xs font-medium text-[#F8FBFC] transition-colors duration-150 hover:bg-[#96DCEC] hover:text-[#30485A] hover:border-[#96DCEC] focus-visible:outline-2 cursor-pointer"
            title={labels.close}
          >
            <svg
              className="size-4 shrink-0 fill-none stroke-current"
              strokeWidth="1.75"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
            <span>{labels.close}</span>
          </button>
        </div>
      </div>

      {/* 2. Fullscreen Stage Area (Left: Image Stage, Right: Info Panel) */}
      <div className={`relative flex w-full min-h-0 flex-1 flex-col lg:flex-row ${isVideo ? "overflow-y-auto lg:overflow-hidden" : "overflow-hidden"}`}>
        {/* Main Photo Stage (100% fullscreen height, perfectly centered, never shifts) */}
        <div
          ref={stageRef}
          onMouseDown={isVideo ? undefined : handleMouseDown}
          onClick={isVideo ? undefined : handleStageClick}
          onContextMenu={isVideo ? undefined : (e) => e.preventDefault()}
          onDragStart={isVideo ? undefined : (e) => e.preventDefault()}
          className={`relative flex h-full min-w-0 flex-1 items-center justify-center overflow-hidden bg-black select-none ${
            isVideo ? "min-h-[260px] lg:min-h-0"
              : zoom > 1
              ? isDragging
                ? "cursor-grabbing"
                : "cursor-grab"
              : "cursor-zoom-in"
          }`}
        >
          {/* Previous photo button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPrev();
            }}
            className={`absolute left-4 z-20 rounded border border-[#304B67] bg-[#081830]/85 p-3 text-[#F8FBFC] transition-colors duration-150 hover:bg-[#96DCEC] hover:text-[#30485A] hover:border-[#96DCEC] focus-visible:outline-2 cursor-pointer ${isVideo ? "bottom-1 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2" : "top-1/2 -translate-y-1/2"}`}
            aria-label={labels.prev}
          >
            <svg
              className="size-5 fill-none stroke-current"
              strokeWidth="2.5"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15.75 19.5L8.25 12l7.5-7.5"
              />
            </svg>
          </button>

          {/* Next photo button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNext();
            }}
            className={`absolute right-4 z-20 rounded border border-[#304B67] bg-[#081830]/85 p-3 text-[#F8FBFC] transition-colors duration-150 hover:bg-[#96DCEC] hover:text-[#30485A] hover:border-[#96DCEC] focus-visible:outline-2 cursor-pointer ${isVideo ? "bottom-1 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2" : "top-1/2 -translate-y-1/2"}`}
            aria-label={labels.next}
          >
            <svg
              className="size-5 fill-none stroke-current"
              strokeWidth="2.5"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M8.25 4.5l7.5 7.5-7.5 7.5"
              />
            </svg>
          </button>

          {video ? (
            <div className="grid size-full min-w-0 place-items-center [container-type:size] px-4 pt-2 pb-14 sm:px-16 sm:py-8">
              <iframe
                src={getYouTubeEmbedUrl(video.id)}
                title={photoTitle}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="min-h-[min(200px,100cqh)] min-w-[min(200px,100cqw)] border-0"
                style={{
                  width: `min(100cqw, calc(100cqh * ${videoAspectRatio}))`,
                  height: `min(100cqh, calc(100cqw / ${videoAspectRatio}))`,
                }}
              />
            </div>
          ) : (
            <div
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transition: isDragging ? "none" : "transform 0.15s ease-out",
              }}
              className="grid h-full w-full grid-cols-1 grid-rows-1 pointer-events-none select-none p-4 sm:p-8"
            >
              {originalStatus !== "loaded" ? (
                <Image
                  src={previewSrc}
                  alt=""
                  width={photo.preview.width}
                  height={photo.preview.height}
                  unoptimized
                  loading="eager"
                  draggable={false}
                  className="col-start-1 row-start-1 size-full min-h-0 object-contain"
                />
              ) : null}
              <Image
                src={photo.src}
                alt={photoTitle}
                width={photo.preview.width}
                height={photo.preview.height}
                unoptimized
                loading="eager"
                fetchPriority="high"
                draggable={false}
                onLoad={() => setOriginalStatus("loaded")}
                onError={() => setOriginalStatus("failed")}
                className={`col-start-1 row-start-1 size-full min-h-0 object-contain ${originalStatus === "loaded" ? "" : "opacity-0"}`}
              />
            </div>
          )}
          {originalStatus === "failed" ? (
            <p role="status" className="absolute bottom-4 z-10 rounded bg-black/80 px-3 py-2 text-sm text-white">
              {labels.loadError}
            </p>
          ) : null}
        </div>

        {/* Right Sidebar Info Panel (Midnight Navy Arctic Blue chrome) */}
        <div className="w-full lg:w-[360px] xl:w-[400px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#304B67] bg-[#081830] p-5 sm:p-6 overflow-y-auto flex flex-col gap-5 text-[#F8FBFC] z-20">
          {/* Header info */}
          <div>
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#F8FBFC]">
              {photoTitle}
            </h2>
            <div className="mt-1 text-xs text-[#B8CFDF]">
              <time>{photo.date}</time>
              {photoLocation ? <span> · {photoLocation}</span> : null}
            </div>
          </div>

          {/* Story / Description */}
          {photoStory ? (
            <p className="text-sm leading-relaxed text-[#B8CFDF]">
              {photoStory}
            </p>
          ) : null}

          {/* Camera / EXIF Specs */}
          {photo.exif && Object.values(photo.exif).some(Boolean) ? (
            <div className="border-t border-[#304B67] pt-4">
              <h3 className="text-xs font-semibold text-[#96DCEC] mb-3">
                {labels.specs}
              </h3>
              <dl className="grid grid-cols-[90px_1fr] sm:grid-cols-[100px_1fr] gap-x-2 gap-y-2 text-xs sm:text-sm">
                {photo.exif.camera ? (
                  <>
                    <dt className="text-[#85A4BB]">{labels.camera}</dt>
                    <dd className="text-[#F8FBFC]">{photo.exif.camera}</dd>
                  </>
                ) : null}
                {photo.exif.lens ? (
                  <>
                    <dt className="text-[#85A4BB]">{labels.lens}</dt>
                    <dd className="text-[#F8FBFC]">{photo.exif.lens}</dd>
                  </>
                ) : null}
                {photo.exif.aperture ? (
                  <>
                    <dt className="text-[#85A4BB]">{labels.aperture}</dt>
                    <dd className="text-[#F8FBFC]">{photo.exif.aperture}</dd>
                  </>
                ) : null}
                {photo.exif.shutterSpeed ? (
                  <>
                    <dt className="text-[#85A4BB]">{labels.shutter}</dt>
                    <dd className="text-[#F8FBFC]">{photo.exif.shutterSpeed}</dd>
                  </>
                ) : null}
                {photo.exif.iso ? (
                  <>
                    <dt className="text-[#85A4BB]">{labels.iso}</dt>
                    <dd className="text-[#F8FBFC]">{photo.exif.iso}</dd>
                  </>
                ) : null}
                {photo.exif.focalLength ? (
                  <>
                    <dt className="text-[#85A4BB]">{labels.focalLength}</dt>
                    <dd className="text-[#F8FBFC]">{photo.exif.focalLength}</dd>
                  </>
                ) : null}
              </dl>
            </div>
          ) : null}

          {/* Extra Info */}
          {photo.extra && Object.values(photo.extra).some(Boolean) ? (
            <div className="border-t border-[#304B67] pt-4">
              <h3 className="text-xs font-semibold text-[#96DCEC] mb-3">
                {labels.extra}
              </h3>
              <dl className="grid grid-cols-[90px_1fr] sm:grid-cols-[100px_1fr] gap-x-2 gap-y-2 text-xs sm:text-sm">
                {photo.extra.software ? (
                  <>
                    <dt className="text-[#85A4BB]">{labels.software}</dt>
                    <dd className="text-[#F8FBFC]">{photo.extra.software}</dd>
                  </>
                ) : null}
                {photo.extra.dimensions ? (
                  <>
                    <dt className="text-[#85A4BB]">{labels.dimensions}</dt>
                    <dd className="text-[#F8FBFC]">{photo.extra.dimensions}</dd>
                  </>
                ) : null}
              </dl>
            </div>
          ) : null}

          {/* Tags/labels omitted as requested */}
        </div>
      </div>
    </div>
  );

  return createPortal(lightboxContent, document.body);
}
