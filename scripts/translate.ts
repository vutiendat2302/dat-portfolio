import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import matter from "gray-matter";
import { getPublishedAlbumMedia } from "@/lib/albumMedia";
// Automatically load environment variables from .env.local or .env if present
for (const envFile of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(envFile);
  } catch {
    // File not found or not readable, skip silently
  }
}

const apiKey =
  process.env.GEMINI_API_KEY ||
  process.env.GOOGLE_AI_API_KEY ||
  process.env.GOOGLE_API_KEY;

if (!apiKey) {
  console.error("\n❌ Error: GEMINI_API_KEY (hoặc GOOGLE_API_KEY) chưa được thiết lập.");
  console.error("Vui lòng lấy API key tại Google AI Studio (https://aistudio.google.com/) và thêm vào file .env.local hoặc .env:\n");
  console.error('  GEMINI_API_KEY="your_gemini_api_key"\n');
  process.exit(1);
}

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const TARGETS: Record<string, { label: string; markdownPrompt: string; jsonPrompt: string }> = {
  en: {
    label: "English",
    markdownPrompt:
      "Translate this Markdown document from Vietnamese to fluent, natural technical English. " +
      "Keep unchanged: brand names, technology names (Next.js, React, TypeScript, TailwindCSS, GitHub, Markdown, API, etc.), " +
      "all code blocks, inline code snippets, URLs, file paths, and HTML tags. " +
      "Preserve the exact YAML frontmatter structure. Output ONLY the translated Markdown document without explanations.",
    jsonPrompt:
      "Translate all Vietnamese human-readable text values in this JSON payload to fluent, natural technical English. " +
      "Keep JSON keys, URLs, code, brand names, and technology names unchanged. Return ONLY valid JSON.",
  },
  "zh-TW": {
    label: "Traditional Chinese (Taiwan / zh-TW)",
    markdownPrompt:
      "Translate this Markdown document from Vietnamese to Traditional Chinese as used in Taiwan (zh-TW). " +
      "Strictly use Taiwan technical and IT vocabulary: 程式 (not 软件/程序), 伺服器 (not 服务器), 軟體 (not 软件), 專案 (not 项目), 佈署 (not 部署), 支援 (not 支持), 預設 (not 默认). " +
      "Never use Simplified Chinese (zh-CN) or mainland terminology. " +
      "Keep unchanged: brand names, technology names (Next.js, React, TypeScript, TailwindCSS, GitHub, Markdown, API, etc.), " +
      "all code blocks, inline code snippets, URLs, file paths, and HTML tags. " +
      "Preserve the exact YAML frontmatter structure. Output ONLY the translated Markdown document without explanations.",
    jsonPrompt:
      "Translate all Vietnamese human-readable text values in this JSON payload to Traditional Chinese as used in Taiwan (zh-TW). " +
      "Strictly use Taiwan technical and IT vocabulary: 程式, 伺服器, 軟體, 專案, 佈署, 支援, 預設. Never use Simplified Chinese (zh-CN) or mainland terminology. " +
      "Keep JSON keys, URLs, code, brand names, and technology names unchanged. Return ONLY valid JSON.",
  },
};

const POSTS_SRC_DIR = path.join(process.cwd(), "content", "posts", "vi");
const DATA_SRC_DIR = path.join(process.cwd(), "data", "source");
const DATA_OUT_DIR = path.join(process.cwd(), "data", "translations");
const DATA_HASHES_FILE = path.join(DATA_OUT_DIR, ".hashes.json");

interface SourceProfile {
  name: string | Record<string, string>;
  initials: string;
  role: string;
  introduction: string;
  about: string[];
  location?: string;
  email?: string;
  phone?: string;
  socialLinks?: Array<{ label: string; href: string }>;
}

interface TranslatedProfileFields {
  role?: string;
  introduction?: string;
  about?: string[];
}

interface SourceProject {
  slug: string;
  title: string;
  summary: string;
  description: string[];
  technologies: string[];
  status: string;
  featured?: boolean;
  image?: string;
  imageAlt?: string;
  repositoryUrl?: string;
  liveUrl?: string;
  period?: string;
}

interface TranslatedProjectItem {
  title?: string;
  summary?: string;
  description?: string[];
  status?: string;
  imageAlt?: string;
}

interface SourceSkillGroup {
  category: string;
  skills: string[];
}

interface TranslatedSkillCategory {
  category?: string;
}

interface SourceTimelineItem {
  title: string;
  organization: string;
  period: string;
  description?: string;
}

interface TranslatedTimelineItem {
  title?: string;
  organization?: string;
  description?: string;
}

interface SourceAchievement {
  id: string;
  title: string;
  issuer: string;
  year?: string;
  category: string;
  file: string;
  fileType: "image" | "pdf";
}

interface SourceAbout {
  principles: string[];
  focusAreas: Array<{ name: string; emoji?: string }>;
  achievements?: SourceAchievement[];
}

interface TranslatedAboutPayload {
  principles?: string[];
  focusAreas?: Array<{ name?: string }>;
  achievements?: Array<{
    title?: string;
    issuer?: string;
    category?: string;
  }>;
}

interface SourcePrivacySection {
  title: string;
  paragraphs: string[];
}

interface SourcePrivacy {
  updatedAt: string;
  sections: SourcePrivacySection[];
}

interface TranslatedPrivacyPayload {
  updatedAt?: string;
  sections?: Array<{
    title?: string;
    paragraphs?: string[];
  }>;
}

interface SourceCvData {
  name: string;
  contact: {
    github: string;
    linkedin: string;
    email: string;
    phone: string;
  };
  profile: string[];
  education: {
    institution: string;
    location: string;
    period: string;
    degree: string;
    coursework: string;
  };
  experience: Array<{
    role: string;
    company: string;
    period: string;
    project: {
      name: string;
      githubUrl: string;
      technologies: string;
      highlights: string[];
    };
  }>;
  projects: Array<{
    name: string;
    githubUrl: string;
    technologies: string;
    highlights: string[];
  }>;
  skills: Array<{
    category: string;
    skills: string;
  }>;
  activities: string[];
}

interface TranslatedCvPayload {
  profile?: string[];
  education?: {
    institution?: string;
    location?: string;
    period?: string;
    degree?: string;
    coursework?: string;
  };
  experience?: Array<{
    role?: string;
    company?: string;
    period?: string;
    project?: {
      name?: string;
      highlights?: string[];
    };
  }>;
  projects?: Array<{
    name?: string;
    highlights?: string[];
  }>;
  skills?: Array<{
    category?: string;
  }>;
  activities?: string[];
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
  exif?: {
    camera?: string;
    lens?: string;
    aperture?: string;
    shutterSpeed?: string;
    iso?: string | number;
    focalLength?: string;
  };
  extra?: {
    software?: string;
    dimensions?: string;
  };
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

interface TranslatedPhotoItem {
  title?: string;
  location?: string;
  story?: string;
  tags?: string[];
}

interface TranslatedPersonCredit {
  role?: string;
  note?: string;
}

interface TranslatedPhotoCredits {
  title?: string;
  photographer?: TranslatedPersonCredit;
  model?: TranslatedPersonCredit;
}

interface TranslatedPhotoAlbum {
  title?: string;
  description?: string;
  story?: string;
  location?: string;
  stats?: string;
  credits?: TranslatedPhotoCredits;
  photos?: TranslatedPhotoItem[];
}

const hash = (content: string) =>
  crypto.createHash("sha1").update(content).digest("hex").slice(0, 8);

interface GenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
    finishReason?: string;
  }>;
  error?: {
    code: number;
    message: string;
    status: string;
  };
}

function cleanAiOutput(text: string): string {
  let cleaned = text.trim();
  const codeBlockMatch = cleaned.match(/^```(?:json|markdown|md)?\s*\n([\s\S]*?)\n```$/);
  if (codeBlockMatch) {
    return codeBlockMatch[1].trim();
  }
  if (cleaned.startsWith("```json") && cleaned.endsWith("```")) {
    cleaned = cleaned.slice(7, -3).trim();
  } else if (cleaned.startsWith("```markdown") && cleaned.endsWith("```")) {
    cleaned = cleaned.slice(11, -3).trim();
  } else if (cleaned.startsWith("```md") && cleaned.endsWith("```")) {
    cleaned = cleaned.slice(5, -3).trim();
  } else if (cleaned.startsWith("```") && cleaned.endsWith("```")) {
    cleaned = cleaned.slice(3, -3).trim();
  }
  return cleaned;
}

async function translateText(
  text: string,
  systemPrompt: string,
  isJson = false,
): Promise<string> {
  const modelName = MODEL.replace(/^models\//, "");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${apiKey}`;

  const body: Record<string, unknown> = {
    systemInstruction: {
      parts: [{ text: systemPrompt }],
    },
    contents: [
      {
        parts: [{ text }],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      ...(isJson ? { responseMimeType: "application/json" } : {}),
    },
  };

  const maxRetries = 5;
  let attempt = 0;

  while (attempt < maxRetries) {
    attempt++;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (res.status === 429 || res.status >= 500) {
      const waitMs = attempt * 3000;
      console.warn(`    ⚠️  Google AI API rate limit/status ${res.status}. Retrying in ${waitMs / 1000}s (attempt ${attempt}/${maxRetries})...`);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      continue;
    }

    if (!res.ok) {
      const errorText = await res.text();
      throw new Error(`Google AI Studio API error (${res.status}): ${errorText}`);
    }

    const data = (await res.json()) as GenerateContentResponse;
    if (data.error) {
      throw new Error(`Google AI Studio API error: ${data.error.message}`);
    }

    const candidate = data.candidates?.[0];
    const rawOutput = candidate?.content?.parts?.map((p) => p.text || "").join("") ?? "";

    if (!rawOutput) {
      throw new Error(`Google AI Studio returned empty response (finishReason: ${candidate?.finishReason})`);
    }

    return cleanAiOutput(rawOutput);
  }

  throw new Error(`Failed after ${maxRetries} attempts due to rate limit or server error.`);
}

async function translateJsonPayload<T>(payload: unknown, systemPrompt: string): Promise<T> {
  const inputJson = JSON.stringify(payload, null, 2);
  const translatedRaw = await translateText(inputJson, systemPrompt, true);
  return JSON.parse(translatedRaw) as T;
}

async function translateBlogPosts() {
  console.log(`\n📝 [1/2] Checking Blog Markdown posts...`);
  try {
    await fs.access(POSTS_SRC_DIR);
  } catch {
    console.log(`No blog source directory found at ${POSTS_SRC_DIR}`);
    return;
  }

  const files = (await fs.readdir(POSTS_SRC_DIR)).filter((file) => file.endsWith(".md"));
  if (files.length === 0) {
    console.log("No markdown files in content/posts/vi.");
    return;
  }

  for (const file of files) {
    const srcPath = path.join(POSTS_SRC_DIR, file);
    const raw = await fs.readFile(srcPath, "utf8");
    const sourceHash = hash(raw);
    const sourceParsed = matter(raw);

    for (const [locale, config] of Object.entries(TARGETS)) {
      const outDir = path.join(process.cwd(), "content", "posts", locale);
      const outPath = path.join(outDir, file);

      const existingRaw = await fs.readFile(outPath, "utf8").catch(() => null);
      if (existingRaw) {
        try {
          const existingParsed = matter(existingRaw);
          if (existingParsed.data.sourceHash === sourceHash) {
            console.log(`  ⏭️  [posts/${locale}] ${file} (unchanged)`);
            continue;
          }
        } catch {
          // Re-translate if invalid
        }
      }

      console.log(`  ⏳ Translating [posts/${locale}] ${file}...`);
      try {
        const translatedRaw = await translateText(raw, config.markdownPrompt);
        const translatedParsed = matter(translatedRaw);

        translatedParsed.data.locale = locale;
        translatedParsed.data.sourceHash = sourceHash;
        translatedParsed.data.autoTranslated = true;
        if (sourceParsed.data.translationKey) {
          translatedParsed.data.translationKey = sourceParsed.data.translationKey;
        }
        if (sourceParsed.data.published !== undefined) {
          translatedParsed.data.published = sourceParsed.data.published;
        }
        if (sourceParsed.data.date) {
          translatedParsed.data.date = sourceParsed.data.date;
        }
        if (sourceParsed.data.tags) {
          translatedParsed.data.tags = sourceParsed.data.tags;
        }
        if (sourceParsed.data.coverImage) {
          translatedParsed.data.coverImage = sourceParsed.data.coverImage;
        }

        await fs.mkdir(outDir, { recursive: true });
        const finalContent = matter.stringify(
          translatedParsed.content,
          translatedParsed.data,
        );
        await fs.writeFile(outPath, finalContent, "utf8");
        console.log(`  ✓ [posts/${locale}] ${file}`);
      } catch (error) {
        console.error(`  ❌ Failed to translate [posts/${locale}] ${file}:`, error);
      }
    }
  }
}

async function translateDataFiles() {
  console.log(`\n📦 [2/2] Checking Portfolio Data (data/source/)...`);
  try {
    await fs.access(DATA_SRC_DIR);
  } catch {
    console.log(`No data source directory found at ${DATA_SRC_DIR}`);
    return;
  }

  let hashes: Record<string, string> = {};
  try {
    const rawHashes = await fs.readFile(DATA_HASHES_FILE, "utf8");
    hashes = JSON.parse(rawHashes);
  } catch {
    hashes = {};
  }

  await fs.mkdir(DATA_OUT_DIR, { recursive: true });

  // 1. profile.json
  const profileSrcPath = path.join(DATA_SRC_DIR, "profile.json");
  const profileRaw = await fs.readFile(profileSrcPath, "utf8").catch(() => null);
  if (profileRaw) {
    const currentHash = hash(profileRaw);
    if (hashes["profile.json"] === currentHash) {
      console.log(`  ⏭️  [data] profile.json (unchanged)`);
    } else {
      console.log(`  ⏳ Translating [data] profile.json...`);
      try {
        const src = JSON.parse(profileRaw) as SourceProfile;
        const transPayload = {
          role: src.role,
          introduction: src.introduction,
          about: src.about,
        };

        const enTrans = await translateJsonPayload<TranslatedProfileFields>(
          transPayload,
          TARGETS.en.jsonPrompt,
        );
        const zhTrans = await translateJsonPayload<TranslatedProfileFields>(
          transPayload,
          TARGETS["zh-TW"].jsonPrompt,
        );

        const localizedName = typeof src.name === "object" && src.name !== null
          ? {
              vi: (src.name as Record<string, string>).vi || "Đạt",
              en: (src.name as Record<string, string>).en || "Felix Vu",
              "zh-TW": (src.name as Record<string, string>)["zh-TW"] || "五進達",
            }
          : {
              vi: src.name || "Đạt",
              en: "Felix Vu",
              "zh-TW": "五進達",
            };

        const translatedProfile = {
          name: localizedName,
          initials: src.initials,
          role: { vi: src.role, en: enTrans.role || src.role, "zh-TW": zhTrans.role || src.role },
          introduction: {
            vi: src.introduction,
            en: enTrans.introduction || src.introduction,
            "zh-TW": zhTrans.introduction || src.introduction,
          },
          about: (src.about || []).map((p: string, i: number) => ({
            vi: p,
            en: enTrans.about?.[i] || p,
            "zh-TW": zhTrans.about?.[i] || p,
          })),
          location: src.location,
          email: src.email,
          phone: src.phone,
          socialLinks: src.socialLinks || [],
        };

        await fs.writeFile(
          path.join(DATA_OUT_DIR, "profile.json"),
          JSON.stringify(translatedProfile, null, 2) + "\n",
          "utf8",
        );
        hashes["profile.json"] = currentHash;
        console.log(`  ✓ [data] profile.json`);
      } catch (err) {
        console.error(`  ❌ Failed to translate [data] profile.json:`, err);
      }
    }
  }

  // 2. projects.json
  const projectsSrcPath = path.join(DATA_SRC_DIR, "projects.json");
  const projectsRaw = await fs.readFile(projectsSrcPath, "utf8").catch(() => null);
  if (projectsRaw) {
    const currentHash = hash(projectsRaw);
    if (hashes["projects.json"] === currentHash) {
      console.log(`  ⏭️  [data] projects.json (unchanged)`);
    } else {
      console.log(`  ⏳ Translating [data] projects.json...`);
      try {
        const srcList = JSON.parse(projectsRaw) as SourceProject[];
        const transPayload = srcList.map((p: SourceProject) => ({
          title: p.title,
          summary: p.summary,
          description: p.description,
          status: p.status,
          imageAlt: p.imageAlt,
        }));

        const enList = await translateJsonPayload<TranslatedProjectItem[]>(
          transPayload,
          TARGETS.en.jsonPrompt,
        );
        const zhList = await translateJsonPayload<TranslatedProjectItem[]>(
          transPayload,
          TARGETS["zh-TW"].jsonPrompt,
        );

        const translatedProjects = srcList.map((p: SourceProject, i: number) => {
          const enP = enList[i] || {};
          const zhP = zhList[i] || {};
          return {
            slug: p.slug,
            title: { vi: p.title, en: enP.title || p.title, "zh-TW": zhP.title || p.title },
            summary: { vi: p.summary, en: enP.summary || p.summary, "zh-TW": zhP.summary || p.summary },
            description: (p.description || []).map((desc: string, dIdx: number) => ({
              vi: desc,
              en: enP.description?.[dIdx] || desc,
              "zh-TW": zhP.description?.[dIdx] || desc,
            })),
            technologies: p.technologies || [],
            status: { vi: p.status, en: enP.status || p.status, "zh-TW": zhP.status || p.status },
            featured: Boolean(p.featured),
            image: p.image,
            imageAlt: p.imageAlt
              ? { vi: p.imageAlt, en: enP.imageAlt || p.imageAlt, "zh-TW": zhP.imageAlt || p.imageAlt }
              : undefined,
            repositoryUrl: p.repositoryUrl,
            liveUrl: p.liveUrl,
            period: p.period,
          };
        });

        await fs.writeFile(
          path.join(DATA_OUT_DIR, "projects.json"),
          JSON.stringify(translatedProjects, null, 2) + "\n",
          "utf8",
        );
        hashes["projects.json"] = currentHash;
        console.log(`  ✓ [data] projects.json`);
      } catch (err) {
        console.error(`  ❌ Failed to translate [data] projects.json:`, err);
      }
    }
  }

  // 3. skills.json
  const skillsSrcPath = path.join(DATA_SRC_DIR, "skills.json");
  const skillsRaw = await fs.readFile(skillsSrcPath, "utf8").catch(() => null);
  if (skillsRaw) {
    const currentHash = hash(skillsRaw);
    if (hashes["skills.json"] === currentHash) {
      console.log(`  ⏭️  [data] skills.json (unchanged)`);
    } else {
      console.log(`  ⏳ Translating [data] skills.json...`);
      try {
        const srcList = JSON.parse(skillsRaw) as SourceSkillGroup[];
        if (srcList.length === 0) {
          await fs.writeFile(path.join(DATA_OUT_DIR, "skills.json"), "[]\n", "utf8");
        } else {
          const transPayload = srcList.map((s: SourceSkillGroup) => ({ category: s.category }));
          const enList = await translateJsonPayload<TranslatedSkillCategory[]>(
            transPayload,
            TARGETS.en.jsonPrompt,
          );
          const zhList = await translateJsonPayload<TranslatedSkillCategory[]>(
            transPayload,
            TARGETS["zh-TW"].jsonPrompt,
          );

          const translated = srcList.map((s: SourceSkillGroup, i: number) => ({
            category: {
              vi: s.category,
              en: enList[i]?.category || s.category,
              "zh-TW": zhList[i]?.category || s.category,
            },
            skills: s.skills || [],
          }));
          await fs.writeFile(
            path.join(DATA_OUT_DIR, "skills.json"),
            JSON.stringify(translated, null, 2) + "\n",
            "utf8",
          );
        }
        hashes["skills.json"] = currentHash;
        console.log(`  ✓ [data] skills.json`);
      } catch (err) {
        console.error(`  ❌ Failed to translate [data] skills.json:`, err);
      }
    }
  }

  // 4. experience.json & education.json
  for (const file of ["experience.json", "education.json"]) {
    const srcPath = path.join(DATA_SRC_DIR, file);
    const raw = await fs.readFile(srcPath, "utf8").catch(() => null);
    if (!raw) continue;

    const currentHash = hash(raw);
    if (hashes[file] === currentHash) {
      console.log(`  ⏭️  [data] ${file} (unchanged)`);
      continue;
    }

    console.log(`  ⏳ Translating [data] ${file}...`);
    try {
      const srcList = JSON.parse(raw) as SourceTimelineItem[];
      if (srcList.length === 0) {
        await fs.writeFile(path.join(DATA_OUT_DIR, file), "[]\n", "utf8");
      } else {
        const transPayload = srcList.map((item: SourceTimelineItem) => ({
          title: item.title,
          organization: item.organization,
          description: item.description,
        }));
        const enList = await translateJsonPayload<TranslatedTimelineItem[]>(
          transPayload,
          TARGETS.en.jsonPrompt,
        );
        const zhList = await translateJsonPayload<TranslatedTimelineItem[]>(
          transPayload,
          TARGETS["zh-TW"].jsonPrompt,
        );

        const translated = srcList.map((item: SourceTimelineItem, i: number) => {
          const enItem = enList[i] || {};
          const zhItem = zhList[i] || {};
          return {
            title: { vi: item.title, en: enItem.title || item.title, "zh-TW": zhItem.title || item.title },
            organization: {
              vi: item.organization,
              en: enItem.organization || item.organization,
              "zh-TW": zhItem.organization || item.organization,
            },
            period: item.period,
            description: item.description
              ? {
                  vi: item.description,
                  en: enItem.description || item.description,
                  "zh-TW": zhItem.description || item.description,
                }
              : undefined,
          };
        });
        await fs.writeFile(
          path.join(DATA_OUT_DIR, file),
          JSON.stringify(translated, null, 2) + "\n",
          "utf8",
        );
      }
      hashes[file] = currentHash;
      console.log(`  ✓ [data] ${file}`);
    } catch (err) {
      console.error(`  ❌ Failed to translate [data] ${file}:`, err);
    }
  }

  // 5. about.json
  const aboutSrcPath = path.join(DATA_SRC_DIR, "about.json");
  const aboutRaw = await fs.readFile(aboutSrcPath, "utf8").catch(() => null);
  if (aboutRaw) {
    const currentHash = hash(aboutRaw);
    if (hashes["about.json"] === currentHash) {
      console.log(`  ⏭️  [data] about.json (unchanged)`);
    } else {
      console.log(`  ⏳ Translating [data] about.json...`);
      try {
        const src = JSON.parse(aboutRaw) as SourceAbout;
        const transPayload: Record<string, unknown> = {
          principles: src.principles,
          focusAreas: src.focusAreas.map((f) => ({
            name: f.name,
          })),
        };
        if (src.achievements) {
          transPayload.achievements = src.achievements.map((a) => ({
            title: a.title,
            issuer: a.issuer,
            category: a.category,
          }));
        }

        const enTrans = await translateJsonPayload<TranslatedAboutPayload>(
          transPayload,
          TARGETS.en.jsonPrompt,
        );
        const zhTrans = await translateJsonPayload<TranslatedAboutPayload>(
          transPayload,
          TARGETS["zh-TW"].jsonPrompt,
        );

        const translated = {
          principles: src.principles.map((text, i) => ({
            vi: text,
            en: enTrans.principles?.[i] || text,
            "zh-TW": zhTrans.principles?.[i] || text,
          })),
          focusAreas: src.focusAreas.map((f, i) => ({
            name: {
              vi: f.name,
              en: enTrans.focusAreas?.[i]?.name || f.name,
              "zh-TW": zhTrans.focusAreas?.[i]?.name || f.name,
            },
            emoji: f.emoji,
          })),
          achievements: (src.achievements || []).map((a, i) => ({
            id: a.id,
            title: {
              vi: a.title,
              en: enTrans.achievements?.[i]?.title || a.title,
              "zh-TW": zhTrans.achievements?.[i]?.title || a.title,
            },
            issuer: {
              vi: a.issuer,
              en: enTrans.achievements?.[i]?.issuer || a.issuer,
              "zh-TW": zhTrans.achievements?.[i]?.issuer || a.issuer,
            },
            year: a.year,
            category: {
              vi: a.category,
              en: enTrans.achievements?.[i]?.category || a.category,
              "zh-TW": zhTrans.achievements?.[i]?.category || a.category,
            },
            file: a.file,
            fileType: a.fileType,
          })),
        };

        await fs.writeFile(
          path.join(DATA_OUT_DIR, "about.json"),
          JSON.stringify(translated, null, 2) + "\n",
          "utf8",
        );
        hashes["about.json"] = currentHash;
        console.log(`  ✓ [data] about.json`);
      } catch (err) {
        console.error(`  ❌ Failed to translate [data] about.json:`, err);
      }
    }
  }

  // 6. privacy.json
  const privacySrcPath = path.join(DATA_SRC_DIR, "privacy.json");
  const privacyRaw = await fs.readFile(privacySrcPath, "utf8").catch(() => null);
  if (privacyRaw) {
    const currentHash = hash(privacyRaw);
    if (hashes["privacy.json"] === currentHash) {
      console.log(`  ⏭️  [data] privacy.json (unchanged)`);
    } else {
      console.log(`  ⏳ Translating [data] privacy.json...`);
      try {
        const src = JSON.parse(privacyRaw) as SourcePrivacy;
        const transPayload = {
          updatedAt: src.updatedAt,
          sections: src.sections.map((s) => ({
            title: s.title,
            paragraphs: s.paragraphs,
          })),
        };

        const enTrans = await translateJsonPayload<TranslatedPrivacyPayload>(
          transPayload,
          TARGETS.en.jsonPrompt,
        );
        const zhTrans = await translateJsonPayload<TranslatedPrivacyPayload>(
          transPayload,
          TARGETS["zh-TW"].jsonPrompt,
        );

        const translated = {
          updatedAt: {
            vi: src.updatedAt,
            en: enTrans.updatedAt || src.updatedAt,
            "zh-TW": zhTrans.updatedAt || src.updatedAt,
          },
          sections: src.sections.map((s, idx) => {
            const enSec = enTrans.sections?.[idx];
            const zhSec = zhTrans.sections?.[idx];
            return {
              title: {
                vi: s.title,
                en: enSec?.title || s.title,
                "zh-TW": zhSec?.title || s.title,
              },
              paragraphs: s.paragraphs.map((p, pIdx) => ({
                vi: p,
                en: enSec?.paragraphs?.[pIdx] || p,
                "zh-TW": zhSec?.paragraphs?.[pIdx] || p,
              })),
            };
          }),
        };

        await fs.writeFile(
          path.join(DATA_OUT_DIR, "privacy.json"),
          JSON.stringify(translated, null, 2) + "\n",
          "utf8",
        );
        hashes["privacy.json"] = currentHash;
        console.log(`  ✓ [data] privacy.json`);
      } catch (err) {
        console.error(`  ❌ Failed to translate [data] privacy.json:`, err);
      }
    }
  }

  // 7. cv.json
  const cvSrcPath = path.join(DATA_SRC_DIR, "cv.json");
  const cvRaw = await fs.readFile(cvSrcPath, "utf8").catch(() => null);
  if (cvRaw) {
    const currentHash = hash(cvRaw);
    if (hashes["cv.json"] === currentHash) {
      console.log(`  ⏭️  [data] cv.json (unchanged)`);
    } else {
      console.log(`  ⏳ Translating [data] cv.json...`);
      try {
        const src = JSON.parse(cvRaw) as SourceCvData;
        const transPayload = {
          profile: src.profile,
          education: {
            institution: src.education.institution,
            location: src.education.location,
            period: src.education.period,
            degree: src.education.degree,
            coursework: src.education.coursework,
          },
          experience: src.experience.map((e) => ({
            role: e.role,
            company: e.company,
            period: e.period,
            project: {
              name: e.project.name,
              highlights: e.project.highlights,
            },
          })),
          projects: src.projects.map((p) => ({
            name: p.name,
            highlights: p.highlights,
          })),
          skills: src.skills.map((s) => ({
            category: s.category,
          })),
          activities: src.activities,
        };

        const enTrans = await translateJsonPayload<TranslatedCvPayload>(
          transPayload,
          TARGETS.en.jsonPrompt,
        );
        const zhTrans = await translateJsonPayload<TranslatedCvPayload>(
          transPayload,
          TARGETS["zh-TW"].jsonPrompt,
        );

        const translated = {
          name: {
            vi: src.name,
            en: "VU TIEN DAT",
            "zh-TW": "VU TIEN DAT",
          },
          contact: src.contact,
          profile: src.profile.map((p, i) => ({
            vi: p,
            en: enTrans.profile?.[i] || p,
            "zh-TW": zhTrans.profile?.[i] || p,
          })),
          education: {
            institution: {
              vi: src.education.institution,
              en: enTrans.education?.institution || src.education.institution,
              "zh-TW": zhTrans.education?.institution || src.education.institution,
            },
            location: {
              vi: src.education.location,
              en: enTrans.education?.location || src.education.location,
              "zh-TW": zhTrans.education?.location || src.education.location,
            },
            period: {
              vi: src.education.period,
              en: enTrans.education?.period || src.education.period,
              "zh-TW": zhTrans.education?.period || src.education.period,
            },
            degree: {
              vi: src.education.degree,
              en: enTrans.education?.degree || src.education.degree,
              "zh-TW": zhTrans.education?.degree || src.education.degree,
            },
            coursework: {
              vi: src.education.coursework,
              en: enTrans.education?.coursework || src.education.coursework,
              "zh-TW": zhTrans.education?.coursework || src.education.coursework,
            },
          },
          experience: src.experience.map((e, i) => {
            const enExp = enTrans.experience?.[i];
            const zhExp = zhTrans.experience?.[i];
            return {
              role: {
                vi: e.role,
                en: enExp?.role || e.role,
                "zh-TW": zhExp?.role || e.role,
              },
              company: {
                vi: e.company,
                en: enExp?.company || e.company,
                "zh-TW": zhExp?.company || e.company,
              },
              period: {
                vi: e.period,
                en: enExp?.period || e.period,
                "zh-TW": zhExp?.period || e.period,
              },
              project: {
                name: {
                  vi: e.project.name,
                  en: enExp?.project?.name || e.project.name,
                  "zh-TW": zhExp?.project?.name || e.project.name,
                },
                githubUrl: e.project.githubUrl,
                technologies: e.project.technologies,
                highlights: e.project.highlights.map((h, hIdx) => ({
                  vi: h,
                  en: enExp?.project?.highlights?.[hIdx] || h,
                  "zh-TW": zhExp?.project?.highlights?.[hIdx] || h,
                })),
              },
            };
          }),
          projects: src.projects.map((p, i) => {
            const enProj = enTrans.projects?.[i];
            const zhProj = zhTrans.projects?.[i];
            return {
              name: {
                vi: p.name,
                en: enProj?.name || p.name,
                "zh-TW": zhProj?.name || p.name,
              },
              githubUrl: p.githubUrl,
              technologies: p.technologies,
              highlights: p.highlights.map((h, hIdx) => ({
                vi: h,
                en: enProj?.highlights?.[hIdx] || h,
                "zh-TW": zhProj?.highlights?.[hIdx] || h,
              })),
            };
          }),
          skills: src.skills.map((s, i) => ({
            category: {
              vi: s.category,
              en: enTrans.skills?.[i]?.category || s.category,
              "zh-TW": zhTrans.skills?.[i]?.category || s.category,
            },
            skills: s.skills,
          })),
          activities: src.activities.map((a, i) => ({
            vi: a,
            en: enTrans.activities?.[i] || a,
            "zh-TW": zhTrans.activities?.[i] || a,
          })),
        };

        await fs.writeFile(
          path.join(DATA_OUT_DIR, "cv.json"),
          JSON.stringify(translated, null, 2) + "\n",
          "utf8",
        );
        hashes["cv.json"] = currentHash;
        console.log(`  ✓ [data] cv.json`);
      } catch (err) {
        console.error(`  ❌ Failed to translate [data] cv.json:`, err);
      }
    }
  }

  // 9. photos.json
  const photosSrcPath = path.join(DATA_SRC_DIR, "photos.json");
  const photosRaw = await fs.readFile(photosSrcPath, "utf8").catch(() => null);
  if (photosRaw) {
    const currentHash = hash(photosRaw);
    if (hashes["photos.json"] === currentHash) {
      console.log(`  ⏭️  [data] photos.json (unchanged)`);
    } else {
      console.log(`  ⏳ Translating [data] photos.json...`);
      try {
        const srcAlbums = (JSON.parse(photosRaw) as SourcePhotoAlbum[])
          .filter((album) => album.published !== false)
          .map((album) => {
            const photos = getPublishedAlbumMedia(album.photos, album.slug);
            const title = album.credits?.title?.trim() || undefined;
            const photographer = album.credits?.photographer?.name.trim()
              ? album.credits.photographer : undefined;
            const model = album.credits?.model?.name.trim() ? album.credits.model : undefined;
            const credits = title || photographer || model ? { title, photographer, model } : undefined;
            return { ...album, photos, credits };
          })
          .filter((album) => album.photos.length > 0);
        const transPayload = srcAlbums.map((album) => ({
          title: album.title,
          description: album.description,
          story: album.story,
          location: album.location,
          stats: album.stats,
          credits: album.credits
            ? {
                title: album.credits.title,
                photographer: album.credits.photographer
                  ? {
                      role: album.credits.photographer.role,
                      note: album.credits.photographer.note,
                    }
                  : undefined,
                model: album.credits.model
                  ? {
                      role: album.credits.model.role,
                      note: album.credits.model.note,
                    }
                  : undefined,
              }
            : undefined,
          photos: album.photos.map((p) => ({
            title: p.title,
            location: p.location,
            story: p.story,
            tags: p.tags,
          })),
        }));

        const enTrans = transPayload.length ? await translateJsonPayload<TranslatedPhotoAlbum[]>(
          transPayload,
          TARGETS.en.jsonPrompt,
        ) : [];
        const zhTrans = transPayload.length ? await translateJsonPayload<TranslatedPhotoAlbum[]>(
          transPayload,
          TARGETS["zh-TW"].jsonPrompt,
        ) : [];

        const translated = srcAlbums.map((album, aIdx) => {
          const enAlbum = enTrans?.[aIdx];
          const zhAlbum = zhTrans?.[aIdx];
          return {
            id: album.id,
            slug: album.slug,
            title: {
              vi: album.title,
              en: enAlbum?.title || album.title,
              "zh-TW": zhAlbum?.title || album.title,
            },
            description: {
              vi: album.description || "",
              en: enAlbum?.description || album.description || "",
              "zh-TW": zhAlbum?.description || album.description || "",
            },
            story: album.story
              ? {
                  vi: album.story,
                  en: enAlbum?.story || album.story,
                  "zh-TW": zhAlbum?.story || album.story,
                }
              : undefined,
            credits: album.credits
              ? {
                  title: album.credits.title
                    ? {
                        vi: album.credits.title,
                        en: enAlbum?.credits?.title || album.credits.title,
                        "zh-TW": zhAlbum?.credits?.title || album.credits.title,
                      }
                    : undefined,
                  photographer: album.credits.photographer
                    ? {
                        name: album.credits.photographer.name,
                        role: {
                          vi: album.credits.photographer.role,
                          en:
                            enAlbum?.credits?.photographer?.role ||
                            album.credits.photographer.role,
                          "zh-TW":
                            zhAlbum?.credits?.photographer?.role ||
                            album.credits.photographer.role,
                        },
                        note: album.credits.photographer.note
                          ? {
                              vi: album.credits.photographer.note,
                              en:
                                enAlbum?.credits?.photographer?.note ||
                                album.credits.photographer.note,
                              "zh-TW":
                                zhAlbum?.credits?.photographer?.note ||
                                album.credits.photographer.note,
                            }
                          : undefined,
                      }
                    : undefined,
                  model: album.credits.model
                    ? {
                        name: album.credits.model.name,
                        role: {
                          vi: album.credits.model.role,
                          en:
                            enAlbum?.credits?.model?.role ||
                            album.credits.model.role,
                          "zh-TW":
                            zhAlbum?.credits?.model?.role ||
                            album.credits.model.role,
                        },
                        note: album.credits.model.note
                          ? {
                              vi: album.credits.model.note,
                              en:
                                enAlbum?.credits?.model?.note ||
                                album.credits.model.note,
                              "zh-TW":
                                zhAlbum?.credits?.model?.note ||
                                album.credits.model.note,
                            }
                          : undefined,
                      }
                    : undefined,
                }
              : undefined,
            category: album.category,
            year: album.year,
            date: album.date
              ? {
                  vi: album.date,
                  en: album.date,
                  "zh-TW": album.date,
                }
              : undefined,
            location: {
              vi: album.location || "",
              en: enAlbum?.location || album.location || "",
              "zh-TW": zhAlbum?.location || album.location || "",
            },
            camera: album.camera || "",
            lens: album.lens || "",
            stats: album.stats
              ? {
                  vi: album.stats,
                  en: enAlbum?.stats || album.stats,
                  "zh-TW": zhAlbum?.stats || album.stats,
                }
              : undefined,
            coverImage: album.coverImage,
            photos: album.photos.map((p, pIdx) => {
              const enPhoto = enAlbum?.photos?.[pIdx];
              const zhPhoto = zhAlbum?.photos?.[pIdx];
              return {
                id: p.id,
                src: p.src || undefined,
                ...(p.youtubeUrl ? { youtubeUrl: p.youtubeUrl } : {}),
                title: {
                  vi: p.title,
                  en: enPhoto?.title || p.title,
                  "zh-TW": zhPhoto?.title || p.title,
                },
                date: p.date,
                location: {
                  vi: p.location,
                  en: enPhoto?.location || p.location,
                  "zh-TW": zhPhoto?.location || p.location,
                },
                story: {
                  vi: p.story || "",
                  en: enPhoto?.story || p.story || "",
                  "zh-TW": zhPhoto?.story || p.story || "",
                },
                exif: p.exif,
                extra: p.extra,
                tags: (p.tags || []).map((t, tIdx) => ({
                  vi: t,
                  en: enPhoto?.tags?.[tIdx] || t,
                  "zh-TW": zhPhoto?.tags?.[tIdx] || t,
                })),
                aspectRatio: p.aspectRatio,
                width: p.width,
                height: p.height,
              };
            }),
          };
        });

        await fs.writeFile(
          path.join(DATA_OUT_DIR, "photos.json"),
          JSON.stringify(translated, null, 2) + "\n",
          "utf8",
        );
        hashes["photos.json"] = currentHash;
        console.log(`  ✓ [data] photos.json`);
      } catch (err) {
        console.error(`  ❌ Failed to translate [data] photos.json:`, err);
      }
    }
  }

  await fs.writeFile(DATA_HASHES_FILE, JSON.stringify(hashes, null, 2) + "\n", "utf8");
}

async function main() {
  console.log(`\n🚀 Google AI Studio / Gemini Translation Assistant (${MODEL})`);
  await translateBlogPosts();
  await translateDataFiles();
  console.log(`\n🎉 Translation workflow finished successfully.\n`);
}

main().catch((err) => {
  console.error("Unexpected error:", err);
  process.exit(1);
});
