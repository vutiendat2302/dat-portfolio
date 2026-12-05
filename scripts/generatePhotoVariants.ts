import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

import albums from "@/data/translations/photos.json";
import type { PhotoPreview, PhotoVariant } from "@/data/types";
import { getPublishedAlbumMedia, isLocalAlbumImage } from "@/lib/albumMedia";

interface ManifestEntry extends PhotoPreview {
  fingerprint: string;
}

const publishedAlbums: ReadonlyArray<{
  slug: string;
  coverImage?: string;
  photos: { id: string; src?: string; youtubeUrl?: string }[];
}> = albums;

const manifestPath = "data/photoVariants.json";
const outputDirectory = "public/photo-variants";
const widths = [320, 480, 640, 960, 1280];
const blurSize = 24;
const webpOptions = { quality: 78, effort: 4 };
const recipe = JSON.stringify({ version: 1, widths, blurSize, webpOptions, sharp: sharp.versions.sharp });

function digest(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

async function readManifest(): Promise<Record<string, ManifestEntry>> {
  try {
    return JSON.parse(await readFile(manifestPath, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

async function matchesOutput(variant: PhotoVariant): Promise<boolean> {
  const filename = /^\/photo-variants\/([a-f0-9]{64})\.webp$/.exec(variant.src);
  if (!filename) return false;

  try {
    const bytes = await readFile(`public${variant.src}`);
    return digest(bytes) === filename[1];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

async function generatePreview(
  source: Buffer,
  fingerprint: string,
): Promise<ManifestEntry> {
  const { autoOrient } = await sharp(source).metadata();
  const { width, height } = autoOrient;
  const expectedWidths = [...new Set(widths.map((size) => Math.min(size, width)))];
  const variants: PhotoVariant[] = [];

  for (const size of expectedWidths) {
    const bytes = await sharp(source)
      .autoOrient()
      .resize({ width: size, withoutEnlargement: true })
      .webp(webpOptions)
      .toBuffer();
    const filename = `${digest(bytes)}.webp`;
    const output = path.join(outputDirectory, filename);
    const variant = { src: `/photo-variants/${filename}`, width: size };
    if (!(await matchesOutput(variant))) {
      const temporary = `${output}.${process.pid}.tmp`;
      await writeFile(temporary, bytes);
      await rename(temporary, output);
    }
    variants.push(variant);
  }

  const blur = await sharp(source)
    .autoOrient()
    .resize(blurSize, blurSize, { fit: "inside", withoutEnlargement: true })
    .webp(webpOptions)
    .toBuffer();

  return { fingerprint, width, height, blurDataURL: `data:image/webp;base64,${blur.toString("base64")}`, variants };
}

async function main(): Promise<void> {
  const checking = process.argv.includes("--check");
  const previous = await readManifest();
  const manifest: Record<string, ManifestEntry> = {};
  const sources = new Set(
    publishedAlbums
      .flatMap((album) => {
        const media = getPublishedAlbumMedia(album.photos, album.slug);
        return media.length ? [album.coverImage, ...media.map((photo) => photo.src)] : [];
      })
      .filter(isLocalAlbumImage),
  );
  const stale: string[] = [];

  if (!checking) await mkdir(outputDirectory, { recursive: true });

  for (const src of [...sources].sort()) {
    try {
      const input = path.resolve("public", `.${src}`);
      if (!input.startsWith(`${path.resolve("public")}${path.sep}`)) {
        throw new Error("Expected an image path within public/");
      }

      const source = await readFile(input);
      const fingerprint = digest(`${digest(source)}\n${recipe}`);
      const existing = previous[src];

      if (existing?.fingerprint === fingerprint && existing.variants.length > 0 &&
          (await Promise.all(existing.variants.map(matchesOutput))).every(Boolean)) {
        manifest[src] = existing;
      } else if (checking) {
        stale.push(src);
      } else {
        manifest[src] = await generatePreview(source, fingerprint);
      }
    } catch (error) {
      throw new Error(`Cannot process photo ${src}`, { cause: error });
    }
  }

  if (checking) {
    const removed = Object.keys(previous).filter((src) => !sources.has(src));
    if (stale.length || removed.length) {
      throw new Error(`Photo variants need regeneration:\n${[...stale, ...removed].join("\n")}\nRun npm run photos:variants.`);
    }
  } else if (JSON.stringify(manifest) !== JSON.stringify(previous) || sources.size === 0) {
    const temporary = `${manifestPath}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(manifest, null, 2)}\n`);
    await rename(temporary, manifestPath);
  }

  console.log(`${checking ? "Verified" : "Prepared"} WebP variants for ${sources.size} published photos.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
