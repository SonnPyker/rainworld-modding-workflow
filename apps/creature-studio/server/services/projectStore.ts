/**
 * Persisted Creature Studio project store (JSON + PNG sprites + UAT checklist).
 * Projects live under `<dataDir>/projects/<id>/project.json`.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  API_ROUTES,
  STARTER_BLUEPRINTS,
  createDefaultUatChecklist,
} from '../../shared/constants.js';
import {
  creatureProjectSchema,
  instantiateProjectFromBlueprint,
  normalizeRequirementsForTier,
  sanitizeCSharpIdentifier,
  sanitizeModId,
  validateUatItems,
} from '../../shared/schema.js';
import type {
  CreateProjectInput,
  CreatureProject,
  ProjectSummary,
  SpriteUploadRequest,
  SpriteUploadResponse,
  UatChecklistItem,
  UatState,
} from '../../shared/types.js';
import {
  HttpError,
  assertPathInsideRoot,
  assertSafeProjectId,
  assertSafeSpriteFilename,
  decodePngDataUrl,
} from './security.js';

function parseCreatureProject(raw: unknown): CreatureProject {
  return creatureProjectSchema.parse(raw) as CreatureProject;
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function toProjectSummary(project: CreatureProject): ProjectSummary {
  return {
    id: project.id,
    modId: project.modId,
    name: project.name,
    author: project.author,
    version: project.version,
    tier: project.tier,
    updatedAt: project.updatedAt,
    bodyChunkCount: project.anatomy.bodyChunks.length,
    hasCustomIcon: Boolean(
      project.anatomy.sprites.sandboxIcon.fileName ||
        project.anatomy.sprites.sandboxIcon.dataUrl ||
        (project.anatomy.sprites.sandboxIcon.pixels?.some((p) => Boolean(p)) ?? false),
    ),
    accentColor: project.anatomy.palette.accentColor,
    customSourceLock: Boolean(project.customSourceLock),
  };
}

export class ProjectStore {
  readonly projectsRoot: string;

  constructor(dataDir: string, options: { seedStarters?: boolean } = {}) {
    this.projectsRoot = path.join(path.resolve(dataDir), 'projects');
    fs.mkdirSync(this.projectsRoot, { recursive: true });

    if (options.seedStarters !== false) {
      this.seedStarterBlueprintsIfEmpty();
    }
  }

  private getProjectDir(id: string): string {
    const safeId = assertSafeProjectId(id);
    const dir = path.join(this.projectsRoot, safeId);
    return assertPathInsideRoot(dir, this.projectsRoot, 'project directory');
  }

  private getProjectJsonPath(id: string): string {
    return path.join(this.getProjectDir(id), 'project.json');
  }

  private getUatJsonPath(id: string): string {
    return path.join(this.getProjectDir(id), 'uat.json');
  }

  private getSpritesDir(id: string): string {
    return path.join(this.getProjectDir(id), 'sprites');
  }

  private seedStarterBlueprintsIfEmpty(): void {
    const existing = fs
      .readdirSync(this.projectsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(this.projectsRoot, entry.name, 'project.json')));

    if (existing.length > 0) return;

    for (const bp of STARTER_BLUEPRINTS) {
      const project = instantiateProjectFromBlueprint(bp.blueprintId, {
        blueprintId: bp.blueprintId,
      });
      const validated = parseCreatureProject(project);
      writeJsonAtomic(this.getProjectJsonPath(validated.id), validated);
    }
  }

  private allocateUniqueId(baseSlug: string): string {
    const cleaned = baseSlug
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'creature-project';

    let candidate = cleaned;
    let counter = 2;
    while (fs.existsSync(path.join(this.projectsRoot, candidate, 'project.json'))) {
      candidate = `${cleaned}-${counter}`;
      counter++;
      if (counter > 999) {
        candidate = `${cleaned}-${crypto.randomBytes(3).toString('hex')}`;
        break;
      }
    }
    return candidate;
  }

  listProjects(): ProjectSummary[] {
    if (!fs.existsSync(this.projectsRoot)) return [];

    const entries = fs.readdirSync(this.projectsRoot, { withFileTypes: true });
    const summaries: ProjectSummary[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const projectPath = path.join(this.projectsRoot, entry.name, 'project.json');
      if (!fs.existsSync(projectPath)) continue;
      try {
        const raw = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
        const parsed = parseCreatureProject(raw);
        summaries.push(toProjectSummary(parsed));
      } catch {
        // Ignore corrupted directory entries rather than breaking project list
      }
    }

    return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getProject(id: string): CreatureProject {
    const projectPath = this.getProjectJsonPath(id);
    if (!fs.existsSync(projectPath)) {
      throw new HttpError(404, `Project "${id}" not found.`);
    }
    const raw = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
    return parseCreatureProject(raw);
  }

  createProject(input: CreateProjectInput): CreatureProject {
    const baseName = input.name?.trim() || input.blueprintId || 'custom-creature';
    const id = this.allocateUniqueId(baseName);
    const project = instantiateProjectFromBlueprint(id, input);
    const validated = parseCreatureProject(project);
    writeJsonAtomic(this.getProjectJsonPath(validated.id), validated);
    return validated;
  }

  updateProject(id: string, payload: unknown): CreatureProject {
    const existing = this.getProject(id);
    const candidate =
      payload && typeof payload === 'object'
        ? {
            ...(payload as Record<string, unknown>),
            id: existing.id,
            createdAt: existing.createdAt,
            updatedAt: new Date().toISOString(),
          }
        : payload;

    const validated = parseCreatureProject(candidate);
    validated.requirements = normalizeRequirementsForTier(
      validated.tier,
      validated.requirements,
    );

    writeJsonAtomic(this.getProjectJsonPath(existing.id), validated);
    return validated;
  }

  deleteProject(id: string): { deleted: true; id: string } {
    const projectDir = this.getProjectDir(id);
    if (!fs.existsSync(path.join(projectDir, 'project.json'))) {
      throw new HttpError(404, `Project "${id}" not found.`);
    }
    fs.rmSync(projectDir, { recursive: true, force: true });
    return { deleted: true, id };
  }

  duplicateProject(id: string): CreatureProject {
    const source = this.getProject(id);
    const newId = this.allocateUniqueId(`${source.id}-copy`);
    const now = new Date().toISOString();
    const copyName = `${source.name} Copy`;

    const duplicated: CreatureProject = {
      ...structuredClone(source),
      id: newId,
      name: copyName,
      modId: sanitizeModId(`${source.modId}_copy`),
      namespace: sanitizeCSharpIdentifier(copyName, 'CustomCreature') + 'Mod',
      createdAt: now,
      updatedAt: now,
    };

    const validated = parseCreatureProject(duplicated);
    writeJsonAtomic(this.getProjectJsonPath(validated.id), validated);

    // Copy any uploaded PNG sprites to the duplicated project
    const srcSpritesDir = this.getSpritesDir(source.id);
    if (fs.existsSync(srcSpritesDir)) {
      const dstSpritesDir = this.getSpritesDir(validated.id);
      fs.mkdirSync(dstSpritesDir, { recursive: true });
      for (const file of fs.readdirSync(srcSpritesDir)) {
        if (!file.toLowerCase().endsWith('.png')) continue;
        fs.copyFileSync(path.join(srcSpritesDir, file), path.join(dstSpritesDir, file));
      }
    }

    return validated;
  }

  saveSprite(id: string, req: SpriteUploadRequest): SpriteUploadResponse {
    const project = this.getProject(id);
    const { buffer, width, height } = decodePngDataUrl(req.dataUrl);

    const defaultName =
      req.target === 'sandboxIcon' ? 'sandbox-icon.png' : 'body-atlas.png';
    const fileName = assertSafeSpriteFilename(req.fileName ?? defaultName);

    const spritesDir = this.getSpritesDir(project.id);
    fs.mkdirSync(spritesDir, { recursive: true });
    const destPath = assertPathInsideRoot(
      path.join(spritesDir, fileName),
      spritesDir,
      fileName,
    );
    fs.writeFileSync(destPath, buffer);

    if (req.target === 'sandboxIcon') {
      project.anatomy.sprites.sandboxIcon = {
        ...project.anatomy.sprites.sandboxIcon,
        width: Math.max(8, Math.min(256, width)),
        height: Math.max(8, Math.min(256, height)),
        fileName,
        dataUrl: req.dataUrl,
      };
    } else {
      project.anatomy.sprites.bodyAtlas = {
        ...project.anatomy.sprites.bodyAtlas,
        enabled: true,
        width: Math.max(8, Math.min(1024, width)),
        height: Math.max(8, Math.min(1024, height)),
        fileName,
        dataUrl: req.dataUrl,
        elementName: req.elementName?.trim() || project.anatomy.sprites.bodyAtlas.elementName,
      };
    }

    project.updatedAt = new Date().toISOString();
    writeJsonAtomic(this.getProjectJsonPath(project.id), project);

    return {
      ok: true,
      target: req.target,
      fileName,
      url: API_ROUTES.PROJECT_SPRITE_FILE(project.id, fileName),
      width,
      height,
      byteSize: buffer.length,
    };
  }

  getSpriteFilePath(id: string, filename: string): string {
    this.getProject(id);
    const safeName = assertSafeSpriteFilename(filename);
    const spritesDir = this.getSpritesDir(id);
    const fullPath = assertPathInsideRoot(
      path.join(spritesDir, safeName),
      spritesDir,
      safeName,
    );
    if (!fs.existsSync(fullPath)) {
      throw new HttpError(404, `Sprite "${safeName}" not found for project "${id}".`);
    }
    return fullPath;
  }

  listProjectSprites(id: string): { fileName: string; fullPath: string }[] {
    const spritesDir = this.getSpritesDir(id);
    if (!fs.existsSync(spritesDir)) return [];
    return fs
      .readdirSync(spritesDir)
      .filter((name) => name.toLowerCase().endsWith('.png'))
      .map((fileName) => ({
        fileName,
        fullPath: assertPathInsideRoot(path.join(spritesDir, fileName), spritesDir, fileName),
      }));
  }

  getUat(id: string): UatState {
    const project = this.getProject(id);
    const uatPath = this.getUatJsonPath(project.id);
    if (fs.existsSync(uatPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(uatPath, 'utf8')) as {
          projectId?: string;
          updatedAt?: string;
          items?: unknown;
        };
        const items = validateUatItems(raw.items);
        return {
          projectId: project.id,
          updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : project.updatedAt,
          items,
        };
      } catch {
        // Fall through to default checklist if file is malformed
      }
    }

    const defaults = createDefaultUatChecklist(project.tier);
    const initial: UatState = {
      projectId: project.id,
      updatedAt: new Date().toISOString(),
      items: defaults,
    };
    writeJsonAtomic(uatPath, initial);
    return initial;
  }

  saveUat(id: string, items: UatChecklistItem[]): UatState {
    const project = this.getProject(id);
    const validated = validateUatItems(items);
    const state: UatState = {
      projectId: project.id,
      updatedAt: new Date().toISOString(),
      items: validated,
    };
    writeJsonAtomic(this.getUatJsonPath(project.id), state);
    return state;
  }
}
