import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import exifr from "exifr";
import sharp from "sharp";
import { formatMediaCount, getAlbumMediaCount, getPublishedAlbumMedia, isLocalAlbumImage, localVideoExtensions } from "@/lib/albumMedia";

interface PhotoExif {
  camera?: string;
  lens?: string;
  aperture?: string;
  shutterSpeed?: string;
  iso?: string | number;
  focalLength?: string;
}

interface PhotoExtra {
  software?: string;
  dimensions?: string;
}

interface SourcePhotoItem {
  id: string;
  src?: string;
  youtubeUrl?: string;
  videoFile?: string;
  title: string;
  date: string;
  location: string;
  story?: string;
  exif?: PhotoExif;
  extra?: PhotoExtra;
  tags?: string[];
  aspectRatio?: "square" | "portrait" | "landscape";
  width?: number;
  height?: number;
}

interface SourcePhotoCredits {
  title?: string;
  photographer?: {
    name: string;
    role: string;
    note?: string;
  };
  model?: {
    name: string;
    role: string;
    note?: string;
  };
}

interface SourcePhotoAlbum {
  id: string;
  slug: string;
  title: string;
  description?: string;
  story?: string;
  credits?: SourcePhotoCredits;
  published?: boolean;
  category: "me" | "everyone";
  year: string;
  date?: string;
  location?: string;
  camera?: string;
  lens?: string;
  stats?: string;
  coverImage: string;
  photos: SourcePhotoItem[];
}

const PUBLIC_PHOTOS_DIR = path.join(process.cwd(), "public", "photos");
const SOURCE_PHOTOS_JSON = path.join(process.cwd(), "data", "source", "photos.json");

function photoFolder(src: string): string | undefined {
  return /^\/photos\/((?:me|everyone)\/[^/]+)\//.exec(src)?.[1];
}

function toSlug(name: string): string {
  return name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function uniqueId(base: string, used: ReadonlySet<string>): string {
  let id = base;
  for (let suffix = 2; used.has(id); suffix++) id = `${base}-${suffix}`;
  return id;
}

function fillAlbumDates(album: SourcePhotoAlbum, photos: SourcePhotoItem[]): void {
  if (album.year && album.date) return;

  const dates = photos.flatMap(({ date }) => {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date);
    return match ? [{ date, year: match[3], order: `${match[3]}${match[2]}${match[1]}` }] : [];
  }).sort((a, b) => a.order.localeCompare(b.order));
  const first = dates[0];
  if (!first) return;

  const last = dates[dates.length - 1];
  if (!album.year) album.year = first.year;
  if (!album.date) album.date = first.date === last.date ? first.date : `${first.date} - ${last.date}`;
}

/**
 * Formats a JavaScript Date into DD/MM/YYYY.
 */
function formatDate(d: Date | string): string {
  try {
    const date = typeof d === "string" ? new Date(d) : d;
    if (isNaN(date.getTime())) return "";
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  } catch {
    return "";
  }
}

/**
 * Formats shutter speed exposure time into a photography standard (e.g. 1/80s or 2s).
 */
function formatShutterSpeed(seconds: number): string {
  if (!seconds || seconds <= 0) return "";
  if (seconds < 1) {
    const denom = Math.round(1 / seconds);
    return `1/${denom}s`;
  }
  return `${seconds}s`;
}

/**
 * Clean up lens model strings (e.g. "18-50mm F2.8 DC DN | Contemporary 021" -> "Sigma 18-50mm F2.8 DC DN").
 */
function cleanLensModel(rawLens?: string): string {
  if (!rawLens) return "";
  let clean = rawLens.trim();
  // Strip trailing lens version suffix if present
  clean = clean.replace(/\s*\|\s*Contemporary\s*\d*$/i, "").trim();
  if (!clean.toLowerCase().includes("sigma") && /18-50mm/i.test(clean)) {
    clean = `Sigma ${clean}`;
  }
  return clean;
}

/**
 * Formats camera name cleanly.
 */
function cleanCamera(make?: string, model?: string): string {
  if (!model && !make) return "";
  if (!make) return model || "";
  if (!model) return make;
  const mUpper = make.toUpperCase();
  const modUpper = model.toUpperCase();
  if (modUpper.startsWith(mUpper)) {
    return model;
  }
  // Title-case make if all uppercase
  const makeFormatted = make.charAt(0).toUpperCase() + make.slice(1).toLowerCase();
  return `${makeFormatted} ${model}`;
}

/**
 * Find local album media, deduplicating symlink targets.
 */
async function scanMediaFiles(dir: string, seenRealPaths = new Set<string>()): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: string[] = [];

  // Sort entries so clean symlink names come before "Bản sao của..." or "Copy of..."
  entries.sort((a, b) => {
    const aIsCopy = a.name.startsWith("Bản sao") || a.name.startsWith("Copy");
    const bIsCopy = b.name.startsWith("Bản sao") || b.name.startsWith("Copy");
    if (aIsCopy && !bIsCopy) return 1;
    if (!aIsCopy && bIsCopy) return -1;
    return a.name.localeCompare(b.name);
  });

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      const subFiles = await scanMediaFiles(fullPath, seenRealPaths);
      files.push(...subFiles);
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      const ext = path.extname(entry.name).toLowerCase();
      if ([".jpg", ".jpeg", ".png", ".webp"].includes(ext) || localVideoExtensions.has(ext)) {
        try {
          const real = fsSync.realpathSync(fullPath);
          if (seenRealPaths.has(real)) {
            continue; // Skip duplicate file / symlink target
          }
          seenRealPaths.add(real);
        } catch {
          // Ignore
        }
        files.push(fullPath);
      }
    }
  }

  return files;
}

/**
 * Auto-generates a human-friendly title from a filename (e.g. "dat01530" -> "Ảnh 01530" or capitalized words).
 */
function titleFromFilename(filename: string): string {
  const base = path.parse(filename).name;
  // If filename looks like DAT01530
  if (/^dat\d+$/i.test(base)) {
    return `Khoảnh khắc ${base.toUpperCase()}`;
  }
  // Convert kebab or snake case to title case
  const words = base.replace(/[-_]/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Main auto-sync workflow.
 */
async function syncPhotos(): Promise<void> {
  console.log("\n📷 DAT Portfolio — Automated EXIF & Photo Sync Tool");
  console.log("===================================================\n");

  if (!fsSync.existsSync(PUBLIC_PHOTOS_DIR)) {
    console.error(`❌ Error: Thư mục ${PUBLIC_PHOTOS_DIR} không tồn tại.`);
    process.exit(1);
  }

  // 1. Scan all image files in public/photos/
  console.log(`🔍 Quét thư mục ảnh: public/photos/ ...`);
  const mediaFiles = await scanMediaFiles(PUBLIC_PHOTOS_DIR);
  console.log(`✓ Tìm thấy ${mediaFiles.length} tệp ảnh hoặc video.\n`);

  // 2. Load existing data/source/photos.json
  let albums: SourcePhotoAlbum[] = [];
  try {
    const raw = await fs.readFile(SOURCE_PHOTOS_JSON, "utf8");
    albums = JSON.parse(raw);
    if (!Array.isArray(albums)) throw new Error("Dữ liệu album phải là một mảng.");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new Error(`Không thể đọc ${SOURCE_PHOTOS_JSON}`, { cause: error });
    }
  }

  let totalUpdated = 0;
  let totalNew = 0;

  // Build a lookup map of existing photo records by web src
  const existingMedia = new Map<string, SourcePhotoItem>();
  const videoThumbnails = new Set<string>();
  const albumsByFolder = new Map<string, Set<SourcePhotoAlbum>>();
  const usedAlbumIds = new Set(albums.flatMap(({ id, slug }) => [id, slug]));
  const directAlbums = new Map<SourcePhotoAlbum["category"], SourcePhotoAlbum>();

  for (const album of albums) {
    for (const photo of album.photos) {
      const isVideo = photo.youtubeUrl !== undefined || Boolean(photo.videoFile);
      if (isVideo && isLocalAlbumImage(photo.src)) videoThumbnails.add(photo.src);
      const localFile = isVideo ? photo.videoFile : photo.src;
      if (!localFile) continue;
      existingMedia.set(localFile, photo);
      const folder = photoFolder(localFile);
      if (folder?.startsWith(`${album.category}/`)) {
        const owners = albumsByFolder.get(folder) ?? new Set<SourcePhotoAlbum>();
        owners.add(album);
        albumsByFolder.set(folder, owners);
      }
    }
  }

  for (const category of ["me", "everyone"] as const) {
    const matching = albums.filter((album) => album.category === category);
    const direct = matching.find((album) =>
      album.photos.some(({ src, videoFile }) =>
        path.posix.dirname(videoFile || src || "") === `/photos/${category}`,
      ),
    ) ?? matching[0];
    if (direct) directAlbums.set(category, direct);
  }

  for (const filePath of mediaFiles) {
    const relToPublic = path.relative(path.join(process.cwd(), "public"), filePath);
    const webSrc = `/${relToPublic.split(path.sep).join("/")}`;
    const isVideo = localVideoExtensions.has(path.extname(filePath).toLowerCase());
    const existing = existingMedia.get(webSrc);
    if (isVideo ? existing : !existing && videoThumbnails.has(webSrc)) continue;

    const dims = isVideo ? undefined
      : await sharp(filePath).metadata().then(({ autoOrient }) => autoOrient, () => undefined);
    const width = dims?.width;
    const height = dims?.height;

    let aspectRatio: SourcePhotoItem["aspectRatio"];
    if (width && height) {
      const ratio = width / height;
      if (ratio < 0.9) aspectRatio = "portrait";
      else if (ratio > 1.1) aspectRatio = "landscape";
      else aspectRatio = "square";
    }

    // EXIF
    let parsedExif: Record<string, unknown> | null = null;
    try {
      parsedExif = isVideo ? null : await exifr.parse(filePath, {
        tiff: true,
        exif: true,
      });
    } catch {
      parsedExif = null;
    }

    const exifObj: PhotoExif = {};
    if (parsedExif) {
      const camera = cleanCamera(parsedExif.Make as string, parsedExif.Model as string);
      if (camera) exifObj.camera = camera;

      const lens = cleanLensModel(parsedExif.LensModel as string);
      if (lens) exifObj.lens = lens;

      if (parsedExif.FNumber) {
        exifObj.aperture = `f/${parsedExif.FNumber}`;
      }
      if (parsedExif.ExposureTime) {
        exifObj.shutterSpeed = formatShutterSpeed(parsedExif.ExposureTime as number);
      }
      if (parsedExif.ISO) {
        exifObj.iso = String(parsedExif.ISO);
      }
      if (parsedExif.FocalLength) {
        exifObj.focalLength = `${parsedExif.FocalLength}mm`;
      }
    }

    const hasRealExif = Object.values(exifObj).some(Boolean);

    const extraObj: PhotoExtra = {};
    if (width && height) {
      extraObj.dimensions = `${width} × ${height}`;
    }
    if (parsedExif?.Software) {
      extraObj.software = String(parsedExif.Software);
    }

    const exifDate = parsedExif?.DateTimeOriginal
      ? formatDate(parsedExif.DateTimeOriginal as Date)
      : "";

    // 4. Update existing or insert new
    if (existing) {
      // Existing photo: update technical specs, preserve custom title & story & tags
      const photo = existing;
      if (width) photo.width = width;
      if (height) photo.height = height;
      if (aspectRatio) photo.aspectRatio = aspectRatio;

      if (hasRealExif) {
        photo.exif = exifObj;
      }
      if (Object.values(extraObj).some(Boolean)) {
        photo.extra = extraObj;
      }
      if (!photo.date && exifDate) {
        photo.date = exifDate;
      }
      totalUpdated++;
      console.log(`  ↻ Đã cập nhật thông số: ${webSrc} (${extraObj.dimensions || "N/A"}${hasRealExif ? ` · ${exifObj.camera || ""} ${exifObj.aperture || ""}` : ""})`);
    } else {
      // New photo found on disk
      const filename = path.basename(filePath);
      const category = webSrc.startsWith("/photos/everyone/") ? "everyone" : "me";
      const folder = photoFolder(webSrc);
      const folderName = folder?.split("/")[1];
      const folderSlug = folderName ? toSlug(folderName) : "";
      let targetAlbum = directAlbums.get(category);

      if (folder) {
        const owners = albumsByFolder.get(folder);
        const candidates = owners?.size ? [...owners] : albums.filter((album) =>
          album.category === category && (album.id === folderSlug || album.slug === folderSlug),
        );
        if (candidates.length > 1) {
          const slugs = candidates.map(({ slug }) => slug).join(", ");
          throw new Error(`Thư mục /photos/${folder}/ thuộc nhiều album: ${slugs}`);
        }
        targetAlbum = candidates[0];
      }

      if (!targetAlbum) {
        const defaultSlug = folder ? "album" : category === "me" ? "khoanh-khac-cua-minh" : "nhan-vat-phu";
        const id = uniqueId(folderSlug || defaultSlug, usedAlbumIds);
        targetAlbum = {
          id,
          slug: id,
          title: folderName ? titleFromFilename(`${folderName}.jpg`)
            : category === "me" ? "Khoảnh khắc của mình" : "Bộ ảnh mới",
          description: "",
          story: "",
          credits: {
            title: "",
            photographer: { name: "", role: "", note: "" },
            model: { name: "", role: "", note: "" },
          },
          category,
          year: "",
          date: "",
          location: "",
          coverImage: "",
          photos: [],
        };
        albums.push(targetAlbum);
        usedAlbumIds.add(id);
        if (!folder) directAlbums.set(category, targetAlbum);
      }
      if (folder) albumsByFolder.set(folder, new Set([targetAlbum]));

      const fileSlug = toSlug(path.parse(filename).name) || (isVideo ? "video" : "anh");
      const photoId = uniqueId(`${targetAlbum.id}-${fileSlug}`, new Set(targetAlbum.photos.map(({ id }) => id)));

      const newPhotoItem: SourcePhotoItem = {
        id: photoId,
        ...(isVideo ? { videoFile: webSrc, youtubeUrl: "", story: "", tags: [] } : { src: webSrc }),
        title: titleFromFilename(filename),
        date: exifDate,
        location: "",
        exif: hasRealExif ? exifObj : undefined,
        extra: Object.values(extraObj).some(Boolean) ? extraObj : undefined,
        aspectRatio,
        width,
        height,
      };

      targetAlbum.photos.push(newPhotoItem);
      existingMedia.set(webSrc, newPhotoItem);
      totalNew++;
      console.log(`  ✨ Thêm ${isVideo ? "mẫu video" : "ảnh"} vào [${targetAlbum.title}]: ${webSrc}`);
    }
  }

  // 5. Update album metadata (cameras, lenses, computed statistics)
  for (const album of albums) {
    const published = getPublishedAlbumMedia(album.photos, album.slug);
    if (published.length > 0) {
      if (!album.coverImage) {
        const firstLocal = published.find((p) => !p.youtubeUrl && isLocalAlbumImage(p.src));
        const firstYouTube = published.find((p) => p.youtubeUrl);
        album.coverImage = firstLocal?.src || firstYouTube?.src || firstYouTube?.youtubeUrl || "";
      }
      fillAlbumDates(album, published);

      // Infer camera and lens from photos if not already set
      if (!album.camera) {
        const foundCamera = published.find((p) => !p.youtubeUrl && p.exif?.camera)?.exif?.camera;
        if (foundCamera) album.camera = foundCamera;
      }
      if (!album.lens) {
        const foundLens = published.find((p) => !p.youtubeUrl && p.exif?.lens)?.exif?.lens;
        if (foundLens) album.lens = foundLens;
      }

      // Recompute stats
      let portraits = 0;
      let landscapes = 0;
      let squares = 0;
      let maxDim = 0;

      for (const p of published) {
        if (p.youtubeUrl) continue;
        if (p.width && p.width > maxDim) maxDim = p.width;
        if (p.height && p.height > maxDim) maxDim = p.height;
        if (p.aspectRatio === "portrait") portraits++;
        else if (p.aspectRatio === "landscape") landscapes++;
        else if (p.aspectRatio === "square") squares++;
      }

      const statParts: string[] = [];
      if (portraits > 0) statParts.push(`${portraits} ảnh dọc`);
      if (landscapes > 0) statParts.push(`${landscapes} ảnh ngang`);
      if (squares > 0) statParts.push(`${squares} ảnh vuông`);

      const resStr = maxDim > 0 ? `Tối đa ${maxDim}px` : "Chất lượng gốc";
      const breakdown = statParts.length ? ` (${statParts.join(", ")})` : "";
      const count = getAlbumMediaCount(published);
      const summary = formatMediaCount(count, { photo: "ảnh", photos: "ảnh", video: "video", videos: "video" });
      album.stats = count.photos ? `${summary}${breakdown} · ${resStr}` : summary;
    } else {
      delete album.stats;
    }
  }

  // 6. Write back to data/source/photos.json
  await fs.writeFile(SOURCE_PHOTOS_JSON, JSON.stringify(albums, null, 2) + "\n", "utf8");
  console.log(`\n💾 Đã lưu cấu trúc dữ liệu vào: data/source/photos.json`);
  console.log(`📊 Thống kê: Cập nhật thông số ${totalUpdated} ảnh, thêm mới ${totalNew} mục.`);

  console.log(`\n💡 Gợi ý tiếp theo: Hãy chạy lệnh dịch tự động để đồng bộ đa ngôn ngữ:`);
  console.log(`   npm run translate\n`);
}

syncPhotos().catch((err) => {
  console.error("❌ Lỗi khi quét và đồng bộ ảnh:", err);
  process.exit(1);
});
