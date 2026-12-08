/**
 * Exports generated C# mod source files + uploaded PNG sprite assets
 * into `apps/creature-studio/workspace-mods/<sanitizedModId>/`.
 *
 * Honors `project.customSourceLock`: when locked and bespoke `.csproj` + `src/*.cs`
 * exist on disk, skips overwriting source files (`skippedOverwrite: true`) and only
 * syncs sprite PNGs non-destructively. Also reads bespoke files back from disk for
 * live `CodePreviewPanel` inspection.
 */

import fs from 'node:fs';
import path from 'node:path';
import { sanitizeModId } from '../../shared/schema.js';
import type {
  CreatureProject,
  ExportSourceResponse,
  GenerateResponse,
  GeneratedFile,
} from '../../shared/types.js';
import {
  renderCritobAttackResistBlock,
  renderCritobCombatBlock,
  renderCritobRelationshipsBlock,
  renderCritobTemplateStatsBlock,
} from '../codegen/critobGenerator.js';
import { type CodegenFn, invokeCodegen } from './codegenBridge.js';
import type { StudioPaths } from './env.js';
import type { ProjectStore } from './projectStore.js';
import {
  assertPathInsideRoot,
  assertSafeRelativeFilePath,
  decodePngDataUrl,
} from './security.js';
import { resolveProjectSfxDir, syncProjectSfxToModDir } from './sfxManager.js';

export function resolveModSourceDir(project: CreatureProject, paths: StudioPaths): string {
  const safeFolder = sanitizeModId(project.modId, project.id);
  const targetDir = path.join(paths.workspaceModsDir, safeFolder);
  return assertPathInsideRoot(targetDir, paths.workspaceModsDir, 'workspace mod directory');
}

function collectFilesRecursive(dir: string, rootDir: string, out: string[]): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(full, rootDir, out);
    } else if (entry.isFile()) {
      out.push(path.relative(rootDir, full).replace(/\\/g, '/'));
    }
  }
}

/**
 * Returns true if `sourceDir` already contains a bespoke `.csproj` AND at least one `src/**\/*.cs` file.
 */
export function hasExistingCustomSource(sourceDir: string): boolean {
  if (!fs.existsSync(sourceDir)) return false;
  const hasCsproj = fs
    .readdirSync(sourceDir)
    .some((name) => name.toLowerCase().endsWith('.csproj'));
  if (!hasCsproj) return false;

  const srcDir = path.join(sourceDir, 'src');
  if (!fs.existsSync(srcDir)) return false;
  const srcFiles: string[] = [];
  collectFilesRecursive(srcDir, srcDir, srcFiles);
  return srcFiles.some((f) => f.toLowerCase().endsWith('.cs'));
}

/**
 * Reads real hand-crafted mod source files (`*.csproj`, `mod/modinfo.json`, `src/**\/*.cs`,
 * `world_XX_spawner_snippet.txt`) from `workspace-mods/<sanitizedModId>/` for live preview
 * when `project.customSourceLock === true`.
 */
export function readCustomSourceFromDisk(
  project: CreatureProject,
  paths: StudioPaths,
): GenerateResponse | null {
  const sourceDir = resolveModSourceDir(project, paths);
  if (!hasExistingCustomSource(sourceDir)) {
    return null;
  }

  const files: GeneratedFile[] = [];

  // 1. Root *.csproj
  const csprojNames = fs
    .readdirSync(sourceDir)
    .filter((name) => name.toLowerCase().endsWith('.csproj'))
    .sort();
  for (const csproj of csprojNames) {
    const full = assertPathInsideRoot(path.join(sourceDir, csproj), sourceDir, csproj);
    files.push({
      path: csproj,
      language: 'xml',
      content: fs.readFileSync(full, 'utf8'),
      warnings: [],
    });
  }

  // 2. mod/modinfo.json (or root modinfo.json)
  const modInfoCandidates = ['mod/modinfo.json', 'modinfo.json'];
  for (const rel of modInfoCandidates) {
    const full = assertSafeRelativeFilePath(rel, sourceDir);
    if (fs.existsSync(full)) {
      files.push({
        path: rel,
        language: 'json',
        content: fs.readFileSync(full, 'utf8'),
        warnings: [],
      });
      break;
    }
  }

  // 3. All src/**/*.cs (Plugin.cs sorted first)
  const srcRelFiles: string[] = [];
  collectFilesRecursive(path.join(sourceDir, 'src'), sourceDir, srcRelFiles);
  const csFiles = srcRelFiles
    .filter((rel) => rel.toLowerCase().endsWith('.cs'))
    .sort((a, b) => {
      const aPlugin = a.toLowerCase().endsWith('/plugin.cs') ? 0 : 1;
      const bPlugin = b.toLowerCase().endsWith('/plugin.cs') ? 0 : 1;
      if (aPlugin !== bPlugin) return aPlugin - bPlugin;
      return a.localeCompare(b);
    });

  for (const rel of csFiles) {
    const full = assertSafeRelativeFilePath(rel, sourceDir);
    files.push({
      path: rel,
      language: 'csharp',
      content: fs.readFileSync(full, 'utf8'),
      warnings: [],
    });
  }

  // 4. Optional mod/modify/soundeffects/sounds.txt
  const soundsTxtPath = assertSafeRelativeFilePath('mod/modify/soundeffects/sounds.txt', sourceDir);
  if (fs.existsSync(soundsTxtPath)) {
    files.push({
      path: 'mod/modify/soundeffects/sounds.txt',
      language: 'text',
      content: fs.readFileSync(soundsTxtPath, 'utf8'),
      warnings: [],
    });
  }

  // 5. Optional spawner snippet
  let spawnerSnippet = '';
  const snippetPath = assertSafeRelativeFilePath('world_XX_spawner_snippet.txt', sourceDir);
  if (fs.existsSync(snippetPath)) {
    spawnerSnippet = fs.readFileSync(snippetPath, 'utf8');
    files.push({
      path: 'world_XX_spawner_snippet.txt',
      language: 'text',
      content: spawnerSnippet,
      warnings: [],
    });
  }

  // Extract RootNamespace from .csproj if present
  const csprojContent = files.find((f) => f.language === 'xml')?.content ?? '';
  const nsMatch = /<RootNamespace>([^<]+)<\/RootNamespace>/i.exec(csprojContent);
  const namespace = nsMatch?.[1]?.trim() || project.namespace;

  return {
    projectId: project.id,
    tier: project.tier,
    namespace,
    files,
    warnings: [],
    spawnerSnippet,
    generatedAt: new Date().toISOString(),
    sourceMode: 'custom-locked',
  };
}

function getIconEntityKey(project: CreatureProject): string {
  if (project.tier === 'fisobs-creature') {
    return project.fisobsCreature.critobId || project.name;
  }
  if (project.tier === 'fisobs-item') {
    return project.fisobsItem.fisobId || project.name;
  }
  return project.cwtVariant.variantName || project.name;
}

function copyOrDecodeSprite(
  project: CreatureProject,
  store: ProjectStore,
  fileName: string | undefined,
  dataUrl: string | undefined,
): Buffer | null {
  if (fileName) {
    try {
      const spritePath = store.getSpriteFilePath(project.id, fileName);
      if (fs.existsSync(spritePath)) {
        return fs.readFileSync(spritePath);
      }
    } catch {
      // Fallback to dataUrl if file was not persisted on disk
    }
  }
  if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
    try {
      return decodePngDataUrl(dataUrl).buffer;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Non-destructively copies project sprites into `sourceDir` (`sprites/`, `mod/sprites/`,
 * `mod/icon_<EntityId>.png`, `mod/thumbnail.png`, and `mod/atlases/`).
 * Never deletes existing custom PNGs in `mod/atlases/`.
 */
export function syncProjectSpritesToSourceDir(
  project: CreatureProject,
  store: ProjectStore,
  sourceDir: string,
  options: { preserveExisting?: boolean } = {},
): string[] {
  const written: string[] = [];
  const preserve = Boolean(options.preserveExisting);

  const storedSprites = store.listProjectSprites(project.id);
  for (const sprite of storedSprites) {
    const relRoot = `sprites/${sprite.fileName}`;
    const destRoot = assertSafeRelativeFilePath(relRoot, sourceDir);
    if (!preserve || !fs.existsSync(destRoot)) {
      fs.mkdirSync(path.dirname(destRoot), { recursive: true });
      fs.copyFileSync(sprite.fullPath, destRoot);
      written.push(relRoot);
    }

    const relMod = `mod/sprites/${sprite.fileName}`;
    const destMod = assertSafeRelativeFilePath(relMod, sourceDir);
    if (!preserve || !fs.existsSync(destMod)) {
      fs.mkdirSync(path.dirname(destMod), { recursive: true });
      fs.copyFileSync(sprite.fullPath, destMod);
      written.push(relMod);
    }

    // If non-icon PNG isn't yet in mod/atlases/, copy it non-destructively (supports multi-part modular PNGs!)
    if (!sprite.fileName.toLowerCase().startsWith('icon_')) {
      const relAtlas = `mod/atlases/${sprite.fileName}`;
      const destAtlas = assertSafeRelativeFilePath(relAtlas, sourceDir);
      if (!fs.existsSync(destAtlas)) {
        fs.mkdirSync(path.dirname(destAtlas), { recursive: true });
        fs.copyFileSync(sprite.fullPath, destAtlas);
        written.push(relAtlas);
      }
    }
  }

  // Place Sandbox Icon PNG at Fisobs-expected `mod/icon_<EntityId>.png` & `mod/thumbnail.png`
  const sandboxIconBuf = copyOrDecodeSprite(
    project,
    store,
    project.anatomy.sprites.sandboxIcon.fileName,
    project.anatomy.sprites.sandboxIcon.dataUrl,
  );
  if (sandboxIconBuf) {
    const iconKey = getIconEntityKey(project).replace(/[^A-Za-z0-9_]/g, '');
    if (iconKey) {
      const iconRel = `mod/icon_${iconKey}.png`;
      const iconDest = assertSafeRelativeFilePath(iconRel, sourceDir);
      if (!preserve || !fs.existsSync(iconDest)) {
        fs.mkdirSync(path.dirname(iconDest), { recursive: true });
        fs.writeFileSync(iconDest, sandboxIconBuf);
        written.push(iconRel);
      }
    }

    const thumbRel = 'mod/thumbnail.png';
    const thumbDest = assertSafeRelativeFilePath(thumbRel, sourceDir);
    if (!preserve || !fs.existsSync(thumbDest)) {
      fs.mkdirSync(path.dirname(thumbDest), { recursive: true });
      fs.writeFileSync(thumbDest, sandboxIconBuf);
      written.push(thumbRel);
    }
  }

  // Place Body Atlas / single-PNG sprite at configured Futile atlas path
  const bodyAtlasBuf = copyOrDecodeSprite(
    project,
    store,
    project.anatomy.sprites.bodyAtlas.fileName,
    project.anatomy.sprites.bodyAtlas.dataUrl,
  );
  if (bodyAtlasBuf) {
    const rawAtlas =
      project.tier === 'cwt-variant' && project.cwtVariant.singlePngSprite.enabled
        ? project.cwtVariant.singlePngSprite.atlasPath
        : project.anatomy.sprites.bodyAtlas.elementName;

    const cleanAtlas = rawAtlas
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .replace(/\.png$/i, '');

    if (cleanAtlas && !cleanAtlas.includes('..')) {
      const atlasRel = cleanAtlas.includes('/')
        ? `mod/${cleanAtlas}.png`
        : `mod/atlases/${cleanAtlas}.png`;
      const atlasDest = assertSafeRelativeFilePath(atlasRel, sourceDir);
      if (!preserve || !fs.existsSync(atlasDest)) {
        fs.mkdirSync(path.dirname(atlasDest), { recursive: true });
        fs.writeFileSync(atlasDest, bodyAtlasBuf);
        written.push(atlasRel);
      }
    }
  }

  return written;
}

const RELATIONSHIPS_MARKER_RE =
  /[ \t]*\/\/\s*<STUDIO:RELATIONSHIPS>[\s\S]*?\/\/\s*<\/STUDIO:RELATIONSHIPS>/;
const COMBAT_MARKER_RE =
  /[ \t]*\/\/\s*<STUDIO:COMBAT>[\s\S]*?\/\/\s*<\/STUDIO:COMBAT>/;
const ATTACK_RESIST_MARKER_RE =
  /[ \t]*\/\/\s*<STUDIO:ATTACK_RESIST>[\s\S]*?\/\/\s*<\/STUDIO:ATTACK_RESIST>/;
const TEMPLATE_STATS_MARKER_RE =
  /[ \t]*\/\/\s*<STUDIO:TEMPLATE_STATS>[\s\S]*?\/\/\s*<\/STUDIO:TEMPLATE_STATS>/;

/**
 * Even when `customSourceLock` protects bespoke movement/graphics/AI C# files,
 * any `src/*.cs` file that opts in via `// <STUDIO:RELATIONSHIPS>`, `// <STUDIO:COMBAT>`,
 * `// <STUDIO:ATTACK_RESIST>`, or `// <STUDIO:TEMPLATE_STATS>` markers gets ONLY those
 * pure-data blocks synced cleanly from `project.json` on Build / Update Mod!
 */
export function syncLockedRelationshipsToSourceDir(
  project: CreatureProject,
  sourceDir: string,
): string[] {
  if (project.tier !== 'fisobs-creature') return [];
  const srcDir = path.join(sourceDir, 'src');
  if (!fs.existsSync(srcDir)) return [];

  const updated: string[] = [];
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.cs')) continue;
    const fullPath = path.join(srcDir, entry.name);
    const current = fs.readFileSync(fullPath, 'utf8');
    let nextContent = current;

    if (RELATIONSHIPS_MARKER_RE.test(nextContent)) {
      const classMatch = nextContent.match(/\bclass\s+(\w+)Critob\b/);
      const className = classMatch?.[1] || project.fisobsCreature.critobId || project.name;
      nextContent = nextContent.replace(
        RELATIONSHIPS_MARKER_RE,
        renderCritobRelationshipsBlock(project, className),
      );
    }
    if (ATTACK_RESIST_MARKER_RE.test(nextContent)) {
      nextContent = nextContent.replace(
        ATTACK_RESIST_MARKER_RE,
        renderCritobAttackResistBlock(project),
      );
    }
    if (TEMPLATE_STATS_MARKER_RE.test(nextContent)) {
      nextContent = nextContent.replace(
        TEMPLATE_STATS_MARKER_RE,
        renderCritobTemplateStatsBlock(project),
      );
    }
    if (COMBAT_MARKER_RE.test(nextContent)) {
      nextContent = nextContent.replace(COMBAT_MARKER_RE, renderCritobCombatBlock(project));
    }

    if (nextContent !== current) {
      fs.writeFileSync(fullPath, nextContent, 'utf8');
      updated.push(`src/${entry.name}`);
    }
  }
  return updated;
}

export async function exportProjectSource(
  project: CreatureProject,
  paths: StudioPaths,
  store: ProjectStore,
  options: {
    codegen?: CodegenFn;
    preGenerated?: GenerateResponse;
    forceOverwrite?: boolean;
  } = {},
): Promise<ExportSourceResponse & { generated: GenerateResponse }> {
  const sourceDir = resolveModSourceDir(project, paths);

  // Honor Custom C# Source Lock: never overwrite existing bespoke *.csproj / src/** / mod/modinfo.json!
  if (
    project.customSourceLock === true &&
    !options.forceOverwrite &&
    hasExistingCustomSource(sourceDir)
  ) {
    const syncedSprites = syncProjectSpritesToSourceDir(project, store, sourceDir, {
      preserveExisting: true,
    });
    const syncedRels = syncLockedRelationshipsToSourceDir(project, sourceDir);
    const syncedSfx = syncProjectSfxToModDir(
      project,
      resolveProjectSfxDir(project.id, paths),
      path.join(sourceDir, 'mod'),
    );
    const bespoke = readCustomSourceFromDisk(project, paths);
    const existingPaths = (bespoke?.files ?? []).map((f) => f.path);

    return {
      ok: true,
      projectId: project.id,
      sourceDir,
      filesWritten: Array.from(
        new Set([...existingPaths, ...syncedSprites, ...syncedRels, ...syncedSfx]),
      ),
      warnings: [],
      sourceMode: 'custom-locked',
      skippedOverwrite: true,
      generated: bespoke ?? {
        projectId: project.id,
        tier: project.tier,
        namespace: project.namespace,
        files: [],
        warnings: [],
        spawnerSnippet: '',
        generatedAt: new Date().toISOString(),
        sourceMode: 'custom-locked',
      },
    };
  }

  const generated =
    options.preGenerated ?? (await invokeCodegen(project, paths, options.codegen));

  fs.mkdirSync(sourceDir, { recursive: true });

  // Remove stale C# sources and renamed .csproj files before writing fresh output
  // so switching tiers or renaming classes never leaves orphaned files that break dotnet build.
  const srcDir = assertPathInsideRoot(path.join(sourceDir, 'src'), sourceDir, 'src');
  if (fs.existsSync(srcDir)) {
    fs.rmSync(srcDir, { recursive: true, force: true });
  }
  for (const entry of fs.readdirSync(sourceDir)) {
    if (entry.toLowerCase().endsWith('.csproj')) {
      const oldCsproj = assertPathInsideRoot(path.join(sourceDir, entry), sourceDir, entry);
      fs.rmSync(oldCsproj, { force: true });
    }
  }

  const filesWritten: string[] = [];

  // Write every generated C# / csproj / modinfo.json / snippet file safely
  for (const file of generated.files) {
    const destPath = assertSafeRelativeFilePath(file.path, sourceDir);
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, file.content, 'utf8');
    filesWritten.push(file.path.replace(/\\/g, '/'));
  }

  const spriteFiles = syncProjectSpritesToSourceDir(project, store, sourceDir, {
    preserveExisting: false,
  });
  filesWritten.push(...spriteFiles);

  const sfxFiles = syncProjectSfxToModDir(
    project,
    resolveProjectSfxDir(project.id, paths),
    path.join(sourceDir, 'mod'),
  );
  filesWritten.push(...sfxFiles);

  return {
    ok: true,
    projectId: project.id,
    sourceDir,
    filesWritten: Array.from(new Set(filesWritten)),
    warnings: generated.warnings,
    sourceMode: 'generated',
    skippedOverwrite: false,
    generated: { ...generated, sourceMode: 'generated' },
  };
}
