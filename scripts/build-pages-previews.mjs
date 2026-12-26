#!/usr/bin/env node
/**
 * Builds isolated per-PR preview subfolders under <siteDir>/preview/pr-<N>/
 * for every currently open same-repo pull request, writes a preview directory
 * page at <siteDir>/preview/index.html, and posts/updates a single preview link
 * comment on each PR after deployment.
 *
 * Usage:
 *   node scripts/build-pages-previews.mjs build <siteDir> <manifestPath>
 *   node scripts/build-pages-previews.mjs comment <manifestPath>
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const REPO = process.env.REPO || process.env.GITHUB_REPOSITORY;
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "";
const PAGE_URL = (process.env.PAGE_URL || "https://jasonsross.github.io/jsr-games/").replace(/\/?$/, "/");
const MARKER = "<!-- jsr-pr-preview -->";

if (!REPO) {
  console.error("Missing REPO / GITHUB_REPOSITORY environment variable.");
  process.exit(1);
}

const [mode = "build", arg1, arg2] = process.argv.slice(2);

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function ghApi(apiPath, options = {}) {
  const res = await fetch(`https://api.github.com${apiPath}`, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`GitHub API ${options.method || "GET"} ${apiPath} -> ${res.status}: ${text}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

function rmDirSafe(targetPath) {
  fs.rmSync(targetPath, { recursive: true, force: true });
}

function renderPreviewIndexHtml(previews) {
  const cards =
    previews.length === 0
      ? `<div class="empty"><strong>No active PR previews</strong><span>Open a pull request to spin up an isolated preview at <code>/preview/pr-&lt;number&gt;/</code>.</span></div>`
      : previews
          .map((p) => {
            const gameLinks = (p.games || [])
              .map(
                (g) =>
                  `<a class="pill" href="./pr-${p.number}/${escapeHtml(g.href)}">Play ${escapeHtml(g.title)}</a>`
              )
              .join("");
            return `
        <article class="card">
          <div class="meta">PR #${p.number} &middot; <code>${escapeHtml(p.branch)}</code> &middot; <code>${escapeHtml(p.sha)}</code></div>
          <h2><a href="./pr-${p.number}/">${escapeHtml(p.title)}</a></h2>
          <div class="actions">
            <a class="primary" href="./pr-${p.number}/">Open Preview &rarr;</a>
            ${gameLinks}
            <a class="subtle" href="${escapeHtml(p.prUrl)}" target="_blank" rel="noopener noreferrer">View PR</a>
          </div>
        </article>`;
          })
          .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>JSR Games — PR Previews</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet" />
  <style>
    :root { --bg:#f5f2eb; --surface:#fff; --border:#e3ddd1; --ink:#161a17; --muted:#5a625b; --accent:#1b3c28; }
    * { box-sizing: border-box; }
    body { margin:0; background:var(--bg); color:var(--ink); font-family:"Inter",sans-serif; line-height:1.5; }
    .wrap { max-width:860px; margin:0 auto; padding:clamp(32px,6vw,64px) 24px; }
    header { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:28px; }
    header a { color:var(--accent); font-weight:600; text-decoration:none; font-size:0.92rem; }
    h1 { margin:0; font-family:"Bricolage Grotesque",sans-serif; font-size:clamp(2rem,4vw,2.75rem); letter-spacing:-0.03em; }
    p.lead { margin:6px 0 28px; color:var(--muted); }
    .list { display:grid; gap:16px; }
    .card, .empty { background:var(--surface); border:1px solid var(--border); border-radius:18px; padding:22px 24px; }
    .meta { font-size:0.8rem; color:var(--muted); margin-bottom:6px; }
    code { background:rgba(22,26,23,0.06); padding:1px 6px; border-radius:6px; font-size:0.85em; }
    h2 { margin:0 0 14px; font-family:"Bricolage Grotesque",sans-serif; font-size:1.3rem; letter-spacing:-0.02em; }
    h2 a { color:inherit; text-decoration:none; }
    h2 a:hover { color:var(--accent); }
    .actions { display:flex; flex-wrap:wrap; align-items:center; gap:10px; }
    .primary { background:var(--accent); color:#faf8f3; text-decoration:none; font-weight:600; font-size:0.88rem; padding:9px 16px; border-radius:999px; }
    .pill { border:1px solid var(--border); color:var(--ink); text-decoration:none; font-weight:500; font-size:0.86rem; padding:8px 14px; border-radius:999px; }
    .pill:hover { border-color:var(--accent); color:var(--accent); }
    .subtle { color:var(--muted); font-size:0.86rem; text-decoration:none; margin-left:4px; }
    .subtle:hover { color:var(--ink); text-decoration:underline; }
    .empty strong { display:block; margin-bottom:4px; font-family:"Bricolage Grotesque",sans-serif; font-size:1.1rem; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <a href="../">&larr; Back to JSR Games</a>
      <span>${previews.length} active</span>
    </header>
    <h1>PR Previews</h1>
    <p class="lead">Isolated preview builds for open pull requests. Merged or closed PRs are cleaned up automatically.</p>
    <div class="list">${cards}</div>
  </div>
</body>
</html>
`;
}

function buildPackagedGames(siteRoot, label) {
  const entries = fs.readdirSync(siteRoot, { withFileTypes: true });
  const skip = new Set([".git", ".github", "scripts", "assets", "node_modules", "preview"]);

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || skip.has(entry.name)) continue;
    const gameDir = path.join(siteRoot, entry.name);
    const pkgPath = path.join(gameDir, "package.json");
    if (!fs.existsSync(pkgPath)) continue;

    let pkg;
    try {
      pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    } catch (err) {
      console.warn(`Warning: failed to parse ${pkgPath}: ${err.message}`);
      continue;
    }
    if (!pkg.scripts || !pkg.scripts.build) continue;

    console.log(`[${label}] Installing & building game "${entry.name}"...`);
    const hasLock = fs.existsSync(path.join(gameDir, "package-lock.json"));
    execFileSync("npm", [hasLock ? "ci" : "install", "--no-audit", "--no-fund"], {
      cwd: gameDir,
      stdio: "inherit",
    });
    execFileSync("npm", ["run", "build"], {
      cwd: gameDir,
      stdio: "inherit",
    });

    const distDir = path.join(gameDir, "dist");
    if (!fs.existsSync(path.join(distDir, "index.html"))) {
      console.warn(`Warning: "${entry.name}" build did not produce dist/index.html; leaving folder as-is.`);
      rmDirSafe(path.join(gameDir, "node_modules"));
      continue;
    }

    // Stage dist/ plus metadata files (game.json & cover.*) so only static site output ships
    const stageDir = path.join(siteRoot, `.stage-${entry.name}-${Date.now()}`);
    fs.cpSync(distDir, stageDir, { recursive: true });

    const gameJsonPath = path.join(gameDir, "game.json");
    if (fs.existsSync(gameJsonPath) && !fs.existsSync(path.join(stageDir, "game.json"))) {
      fs.copyFileSync(gameJsonPath, path.join(stageDir, "game.json"));
    }
    for (const file of fs.readdirSync(gameDir)) {
      if (/^(cover|thumbnail|preview)\.(jpg|jpeg|png|webp)$/i.test(file)) {
        const destFile = path.join(stageDir, file);
        if (!fs.existsSync(destFile)) {
          fs.copyFileSync(path.join(gameDir, file), destFile);
        }
      }
    }

    rmDirSafe(gameDir);
    fs.renameSync(stageDir, gameDir);
    console.log(`[${label}] Promoted built static site for "${entry.name}".`);
  }
}

async function runBuild() {
  const siteDir = path.resolve(arg1 || "_site");
  const manifestPath = path.resolve(arg2 || "previews-manifest.json");
  const previewRoot = path.join(siteDir, "preview");
  rmDirSafe(previewRoot);

  // Also support compiled games on main if any are added later
  buildPackagedGames(siteDir, "main");
  const mainGenScript = path.join(siteDir, "scripts", "generate-games.mjs");
  if (fs.existsSync(mainGenScript)) {
    execFileSync("node", ["scripts/generate-games.mjs"], { cwd: siteDir, stdio: "inherit" });
  }

  console.log(`Fetching open PRs for ${REPO}...`);
  const pulls = await ghApi(`/repos/${REPO}/pulls?state=open&per_page=50`);
  const sameRepoPulls = (Array.isArray(pulls) ? pulls : []).filter(
    (pr) => pr.head?.repo?.full_name?.toLowerCase() === REPO.toLowerCase()
  );

  const authHeader = Buffer.from(`x-access-token:${TOKEN}`).toString("base64");
  const gitAuthArgs = TOKEN
    ? ["-c", `http.https://github.com/.extraheader=AUTHORIZATION: basic ${authHeader}`]
    : [];

  const built = [];
  fs.mkdirSync(previewRoot, { recursive: true });

  for (const pr of sameRepoPulls) {
    const destDir = path.join(previewRoot, `pr-${pr.number}`);
    const branch = pr.head.ref;
    const sha = (pr.head.sha || "").slice(0, 7);
    console.log(`Building preview for PR #${pr.number} (${branch} @ ${sha})...`);

    try {
      execFileSync(
        "git",
        [
          ...gitAuthArgs,
          "clone",
          "--depth=1",
          "--branch",
          branch,
          `https://github.com/${REPO}.git`,
          destDir,
        ],
        { stdio: "inherit" }
      );
    } catch (err) {
      console.warn(`Skipping PR #${pr.number} (${branch}): clone failed: ${err.message}`);
      rmDirSafe(destDir);
      continue;
    }

    try {
      buildPackagedGames(destDir, `PR #${pr.number}`);
    } catch (err) {
      console.warn(`Skipping PR #${pr.number} (${branch}): game build failed: ${err.message}`);
      rmDirSafe(destDir);
      continue;
    }

    const genScript = path.join(destDir, "scripts", "generate-games.mjs");
    if (fs.existsSync(genScript)) {
      execFileSync("node", ["scripts/generate-games.mjs"], { cwd: destDir, stdio: "inherit" });
    }

    let games = [];
    const gamesJsonPath = path.join(destDir, "games.json");
    if (fs.existsSync(gamesJsonPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(gamesJsonPath, "utf8"));
        if (Array.isArray(parsed.games)) {
          games = parsed.games.map((g) => ({ title: g.title || g.slug, href: g.href }));
        }
      } catch (err) {
        console.warn(`Warning: failed reading games.json for PR #${pr.number}: ${err.message}`);
      }
    }

    rmDirSafe(path.join(destDir, ".git"));
    rmDirSafe(path.join(destDir, ".github"));
    rmDirSafe(path.join(destDir, "scripts"));

    const entry = {
      number: pr.number,
      title: pr.title,
      branch,
      sha,
      prUrl: pr.html_url,
      url: `${PAGE_URL}preview/pr-${pr.number}/`,
      games,
    };
    fs.writeFileSync(path.join(destDir, "preview.json"), `${JSON.stringify(entry, null, 2)}\n`);
    built.push(entry);
  }

  if (built.length > 0) {
    fs.writeFileSync(path.join(previewRoot, "index.html"), renderPreviewIndexHtml(built));
  } else {
    rmDirSafe(previewRoot);
  }

  fs.writeFileSync(manifestPath, `${JSON.stringify({ previews: built }, null, 2)}\n`);
  console.log(`Built ${built.length} PR preview(s).`);
}

async function runComment() {
  const manifestPath = path.resolve(arg1 || "previews-manifest.json");
  if (!fs.existsSync(manifestPath)) {
    console.log("No previews manifest found; skipping PR comments.");
    return;
  }
  const { previews = [] } = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (previews.length === 0) {
    console.log("No active PR previews to comment on.");
    return;
  }

  for (const p of previews) {
    const gameLines = (p.games || [])
      .map((g) => `- **${g.title}:** ${p.url}${g.href}`)
      .join("\n");
    const body = [
      MARKER,
      `### Preview deployed for PR #${p.number}`,
      "",
      `- **Landing page:** ${p.url}`,
      ...(gameLines ? [gameLines] : []),
      `- **Branch:** \`${p.branch}\` (\`${p.sha}\`)`,
      `- **All PR previews:** ${PAGE_URL}preview/`,
      "",
      "_This isolated preview updates automatically on every push to this PR and is removed automatically when the PR is closed or merged._",
    ].join("\n");

    const comments = await ghApi(`/repos/${REPO}/issues/${p.number}/comments?per_page=100`);
    const existing = (Array.isArray(comments) ? comments : []).find(
      (c) => typeof c.body === "string" && c.body.includes(MARKER)
    );

    if (existing) {
      await ghApi(`/repos/${REPO}/issues/comments/${existing.id}`, {
        method: "PATCH",
        body: JSON.stringify({ body }),
      });
      console.log(`Updated preview comment on PR #${p.number}.`);
    } else {
      await ghApi(`/repos/${REPO}/issues/${p.number}/comments`, {
        method: "POST",
        body: JSON.stringify({ body }),
      });
      console.log(`Posted preview comment on PR #${p.number}.`);
    }
  }
}

if (mode === "build") {
  await runBuild();
} else if (mode === "comment") {
  await runComment();
} else {
  console.error(`Unknown mode: ${mode}`);
  process.exit(1);
}
