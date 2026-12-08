/**
 * Rain World Creature Studio — C# & Mod Project Code Generation Engine.
 *
 * Orchestrates all 3 Rain World v1.11.8 (Watcher DLC) + Fisobs v5.1.1 tiers:
 *  - Tier 1 (`cwt-variant`)     -> Zero-dependency ConditionalWeakTable creature variant
 *  - Tier 2 (`fisobs-creature`) -> Fisobs v5.1.1 Critob custom creature + AI + GraphicsModule
 *  - Tier 3 (`fisobs-item`)     -> Fisobs v5.1.1 Fisob carryable item / weapon + EntitySaveData
 */

import type {
  CodegenWarning,
  CreatureProject,
  GeneratedFile,
  GenerateResponse,
} from '../../shared/types.js';
import { generateCritobFiles } from './critobGenerator.js';
import { generateCwtVariantFiles } from './cwtGenerator.js';
import { generateFisobItemFiles } from './fisobItemGenerator.js';
import {
  type CodegenOptions,
  DEFAULT_RAIN_WORLD_DIR,
  escapeCSharpString,
  escapeXml,
  generateCsproj,
  generateModInfoJson,
  generateSoundsTxt,
  generateWorldSpawnerSnippet,
  hexToUnityColor,
  resolveCreatureTypeRef,
  resolveSandboxUnlockRef,
  toSafeCSharpIdentifier,
  toSafeModId,
  toSafeNamespace,
} from './projectFiles.js';

export type { CodegenOptions };
export {
  DEFAULT_RAIN_WORLD_DIR,
  escapeCSharpString,
  escapeXml,
  generateCritobFiles,
  generateCsproj,
  generateCwtVariantFiles,
  generateFisobItemFiles,
  generateModInfoJson,
  generateSoundsTxt,
  generateWorldSpawnerSnippet,
  hexToUnityColor,
  resolveCreatureTypeRef,
  resolveSandboxUnlockRef,
  toSafeCSharpIdentifier,
  toSafeModId,
  toSafeNamespace,
};

/**
 * Generates the complete C# source files, `.csproj`, `mod/modinfo.json`, and
 * `world_XX_spawner_snippet.txt` for any Rain World Creature Studio project.
 */
export function generateModProject(
  project: CreatureProject,
  options: CodegenOptions = {},
): GenerateResponse {
  const warnings: CodegenWarning[] = [];
  const namespaceName = toSafeNamespace(
    project.namespace,
    'CustomCreatureMod',
    warnings,
  );

  const csprojFile = generateCsproj(project, namespaceName, options, warnings);
  const modInfoFile = generateModInfoJson(project, warnings);
  const spawnerFile = generateWorldSpawnerSnippet(project, warnings);
  const soundsTxtContent = generateSoundsTxt(project);
  const soundsTxtFile: GeneratedFile | null = soundsTxtContent
    ? {
        path: 'mod/modify/soundeffects/sounds.txt',
        language: 'text',
        content: soundsTxtContent,
        warnings: [],
      }
    : null;

  let sourceFiles: GeneratedFile[];
  switch (project.tier) {
    case 'cwt-variant':
      sourceFiles = generateCwtVariantFiles(project, namespaceName, warnings);
      break;
    case 'fisobs-creature':
      sourceFiles = generateCritobFiles(project, namespaceName, warnings);
      break;
    case 'fisobs-item':
      sourceFiles = generateFisobItemFiles(project, namespaceName, warnings);
      break;
    default: {
      const exhaustive: never = project.tier;
      throw new Error(`Unsupported creature mod tier: ${String(exhaustive)}`);
    }
  }

  const files: GeneratedFile[] = [
    csprojFile,
    modInfoFile,
    ...(soundsTxtFile ? [soundsTxtFile] : []),
    ...sourceFiles,
    spawnerFile,
  ];

  return {
    projectId: project.id,
    tier: project.tier,
    namespace: namespaceName,
    files,
    warnings,
    spawnerSnippet: spawnerFile.content,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
  };
}
