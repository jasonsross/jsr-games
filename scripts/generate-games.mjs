#!/usr/bin/env node
/**
 * Scans top-level directories for games containing an index.html file
 * and writes games.json for the landing page.
 *
 * Optional per-game overrides: place a `game.json` inside the game folder with
 * any of: title, description, tagline, genre, tags, controls, cover, accent,
 * featured, order, status.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUTPUT_PATH = path.join(ROOT, "games.json");

const IGNORED_DIRS = new Set([
  ".git",
  ".github",
  "assets",
  "node_modules",
  "preview",
  "scripts",
]);

const COVER_CANDIDATES = [
  "cover.jpg",
  "cover.jpeg",
  "cover.png",
  "cover.webp",
  "thumbnail.jpg",
  "thumbnail.jpeg",
  "thumbnail.png",
  "thumbnail.webp",
  "preview.jpg",
  "preview.png",
  "preview.webp",
];

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&bull;/gi, "•")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function slugToTitle(slug) {
  return slug
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

function extractMeta(html, attrName, attrValue) {
  const re = new RegExp(
    `<meta[^>]*${attrName}=["']${attrValue}["'][^>]*content=["']([^"']*)["'][^>]*>`,
    "i"
  );
  const reverseRe = new RegExp(
    `<meta[^>]*content=["']([^"']*)["'][^>]*${attrName}=["']${attrValue}["'][^>]*>`,
    "i"
  );
  const match = html.match(re) || html.match(reverseRe);
  return match ? decodeHtmlEntities(match[1]) : null;
}

function extractHtmlMetadata(html) {
  const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : null;
  const description =
    extractMeta(html, "name", "description") ||
    extractMeta(html, "property", "og:description");
  const accent = extractMeta(html, "name", "theme-color");

  return { title, description, accent };
}

function findCoverImage(dirPath, slug) {
  for (const candidate of COVER_CANDIDATES) {
    if (fs.existsSync(path.join(dirPath, candidate))) {
      return `${slug}/${candidate}`;
    }
  }
  return null;
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return {};
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    console.warn(`Warning: failed to parse ${filePath}: ${err.message}`);
    return {};
  }
}

function discoverGames() {
  const entries = fs.readdirSync(ROOT, { withFileTypes: true });
  const games = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith(".") || IGNORED_DIRS.has(entry.name)) continue;

    const dirPath = path.join(ROOT, entry.name);
    const indexPath = path.join(dirPath, "index.html");
    if (!fs.existsSync(indexPath)) continue;

    const slug = entry.name;
    const html = fs.readFileSync(indexPath, "utf8");
    const htmlMeta = extractHtmlMetadata(html);
    const manifest = readJsonIfExists(path.join(dirPath, "game.json"));
    const detectedCover = findCoverImage(dirPath, slug);

    const cover = manifest.cover
      ? manifest.cover.startsWith("http") || manifest.cover.includes("/")
        ? manifest.cover
        : `${slug}/${manifest.cover}`
      : detectedCover;

    const game = {
      slug,
      title: manifest.title || htmlMeta.title || slugToTitle(slug),
      tagline: manifest.tagline || "",
      description:
        manifest.description ||
        htmlMeta.description ||
        "Play this browser game right in your desktop or mobile web browser.",
      genre: manifest.genre || "Arcade",
      controls: manifest.controls || "Desktop & Mobile",
      href: `${slug}/index.html`,
      cover: cover || null,
      accent: manifest.accent || htmlMeta.accent || "#1f3d2b",
      featured: Boolean(manifest.featured),
      order: typeof manifest.order === "number" ? manifest.order : 999,
    };

    if (Array.isArray(manifest.tags) && manifest.tags.length > 0) {
      game.tags = manifest.tags;
    }

    games.push(game);
  }

  games.sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    if (a.order !== b.order) return a.order - b.order;
    return a.title.localeCompare(b.title);
  });

  return games;
}

const games = discoverGames();
const payload = {
  games,
};

fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
console.log(`Generated ${OUTPUT_PATH} with ${games.length} game(s).`);
