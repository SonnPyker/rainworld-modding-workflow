/**
 * Shared C# sanitization, Rain World v1.11.8 enum resolution, and project file
 * generators (`modinfo.json`, `<Namespace>.csproj`, `world_XX_spawner_snippet.txt`).
 */

import {
  CREATURE_CATALOG_BY_ID,
  FISOBS_MOD_ID,
  PROTECTED_DEPLOY_MOD_IDS,
  SFX_EVENT_SLOTS,
  SFX_SLOT_META,
  VANILLA_SOUND_IDS,
} from '../../shared/constants.js';
import { normalizeRequirementsForTier } from '../../shared/schema.js';
import type {
  CodegenWarning,
  CreatureProject,
  CustomTypedField,
  GeneratedFile,
} from '../../shared/types.js';

export interface CodegenOptions {
  /** Override Rain World installation directory for `.csproj` `<RainWorldDir>`. */
  rainWorldDir?: string;
  /** Override explicit path to `Fisobs.dll` for Tiers 2 & 3 `.csproj`. */
  fisobsDllPath?: string;
  /** Custom ISO timestamp override (useful for deterministic snapshot testing). */
  generatedAt?: string;
}

export const DEFAULT_RAIN_WORLD_DIR = 'd:\\Game\\Rain-World-AnkerGames\\Rain World';

const CSHARP_RESERVED_KEYWORDS = new Set<string>([
  'abstract', 'as', 'base', 'bool', 'break', 'byte', 'case', 'catch', 'char',
  'checked', 'class', 'const', 'continue', 'decimal', 'default', 'delegate',
  'do', 'double', 'else', 'enum', 'event', 'explicit', 'extern', 'false',
  'finally', 'fixed', 'float', 'for', 'foreach', 'goto', 'if', 'implicit',
  'in', 'int', 'interface', 'internal', 'is', 'lock', 'long', 'namespace',
  'new', 'null', 'object', 'operator', 'out', 'override', 'params', 'private',
  'protected', 'public', 'readonly', 'ref', 'return', 'sbyte', 'sealed',
  'short', 'sizeof', 'stackalloc', 'static', 'string', 'struct', 'switch',
  'this', 'throw', 'true', 'try', 'typeof', 'uint', 'ulong', 'unchecked',
  'unsafe', 'ushort', 'using', 'virtual', 'void', 'volatile', 'while',
]);

/** Verified vanilla MultiplayerUnlocks.SandboxUnlockID static fields in Rain World v1.11.8. */
export const VANILLA_SANDBOX_UNLOCK_IDS = new Set<string>([
  'BigCentipede', 'BigEel', 'BigNeedleWorm', 'BigSpider', 'BlackLizard',
  'BlueLizard', 'BrotherLongLegs', 'BubbleGrass', 'Centiwing', 'CicadaA',
  'CicadaB', 'CyanLizard', 'DaddyLongLegs', 'DangleFruit', 'Deer', 'DropBug',
  'EggBug', 'FirecrackerPlant', 'FireSpear', 'FlareBomb', 'Fly', 'FlyLure',
  'GreenLizard', 'Hazer', 'JellyFish', 'JetFish', 'KingVulture', 'Lantern',
  'LanternMouse', 'Leech', 'MediumCentipede', 'MirosBird', 'Mushroom',
  'PinkLizard', 'PoleMimic', 'PuffBall', 'RedCentipede', 'RedLizard', 'Rock',
  'Salamander', 'Scavenger', 'ScavengerBomb', 'SeaLeech', 'SeedCob',
  'SlimeMold', 'Slugcat', 'SmallCentipede', 'SmallNeedleWorm', 'Snail',
  'Spear', 'Spider', 'SpitterSpider', 'SporePlant', 'TentaclePlant',
  'TubeWorm', 'Vulture', 'VultureGrub', 'WaterNut', 'WhiteLizard',
  'YellowLizard',
]);

const REQUIREMENT_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  fisobs: 'Fisobs',
  moreslugcats: 'More Slugcats Expansion',
  watcher: 'The Watcher',
  rwremix: 'Rain World Remix',
  jollycoop: 'Jolly Co-op',
  expedition: 'Expedition',
  slugbase: 'SlugBase',
  pom: 'POM',
};

export function toSafeCSharpIdentifier(
  raw: string | undefined | null,
  fallback: string,
  warnings: CodegenWarning[],
  fieldLabel: string,
): string {
  const trimmed = (raw ?? '').trim();
  const normalized = trimmed
    .replace(/[^A-Za-z0-9_]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((part, idx) =>
      idx === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1),
    )
    .join('');

  let candidate = normalized;
  if (!candidate) {
    candidate = fallback;
    warnings.push({
      severity: 'warning',
      code: 'SANITIZED_IDENTIFIER',
      message: `${fieldLabel} was empty or invalid ("${trimmed}"); defaulted to "${candidate}".`,
    });
    return candidate;
  }

  if (/^[0-9]/.test(candidate)) {
    candidate = `Rw${candidate}`;
  }

  if (CSHARP_RESERVED_KEYWORDS.has(candidate.toLowerCase())) {
    candidate = `Custom${candidate.charAt(0).toUpperCase()}${candidate.slice(1)}`;
  }

  if (candidate !== trimmed) {
    warnings.push({
      severity: 'warning',
      code: 'SANITIZED_IDENTIFIER',
      message: `${fieldLabel} ("${trimmed}") was sanitized to valid C# identifier "${candidate}".`,
    });
  }

  return candidate;
}

export function toSafeNamespace(
  raw: string | undefined | null,
  fallback: string,
  warnings: CodegenWarning[],
): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    warnings.push({
      severity: 'warning',
      code: 'SANITIZED_NAMESPACE',
      message: `Namespace was empty; defaulted to "${fallback}".`,
    });
    return fallback;
  }

  const parts = trimmed
    .split('.')
    .map((seg) => seg.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    warnings.push({
      severity: 'warning',
      code: 'SANITIZED_NAMESPACE',
      message: `Namespace "${trimmed}" was invalid; defaulted to "${fallback}".`,
    });
    return fallback;
  }

  const sanitizedParts = parts.map((seg, i) => {
    const cleaned = seg.replace(/[^A-Za-z0-9_]+/g, '');
    let id = cleaned || (i === 0 ? fallback : 'Module');
    if (/^[0-9]/.test(id)) id = `Rw${id}`;
    if (CSHARP_RESERVED_KEYWORDS.has(id.toLowerCase())) {
      id = `Rw${id.charAt(0).toUpperCase()}${id.slice(1)}`;
    }
    return id;
  });

  const result = sanitizedParts.join('.');
  if (result !== trimmed) {
    warnings.push({
      severity: 'warning',
      code: 'SANITIZED_NAMESPACE',
      message: `Namespace "${trimmed}" was sanitized to "${result}".`,
    });
  }
  return result;
}

export function toSafeModId(
  raw: string | undefined | null,
  fallback: string,
  warnings: CodegenWarning[],
): string {
  const trimmed = (raw ?? '').trim().toLowerCase();
  let cleaned = trimmed
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '');

  if (cleaned.length < 2) {
    cleaned = fallback;
  }

  if ((PROTECTED_DEPLOY_MOD_IDS as readonly string[]).includes(cleaned)) {
    const renamed = `studio.${cleaned}_custom`;
    warnings.push({
      severity: 'warning',
      code: 'PROTECTED_MOD_ID',
      message: `Mod ID "${cleaned}" is a protected vanilla/dependency mod ID; emitted "${renamed}" instead.`,
      file: 'mod/modinfo.json',
    });
    return renamed;
  }

  if (cleaned !== (raw ?? '').trim()) {
    warnings.push({
      severity: 'warning',
      code: 'SANITIZED_MOD_ID',
      message: `Mod ID "${raw ?? ''}" was normalized to "${cleaned}".`,
      file: 'mod/modinfo.json',
    });
  }
  return cleaned;
}

export function escapeCSharpString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/\0/g, '\\0');
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function formatFloat(value: number, fallback = 0): string {
  const num = Number.isFinite(value) ? value : fallback;
  if (Object.is(num, -0) || num === 0) return '0f';
  const rounded = Math.round(num * 10000) / 10000;
  return `${rounded}f`;
}

export function formatInt(value: number, fallback = 0): string {
  const num = Number.isFinite(value) ? Math.round(value) : fallback;
  return String(num);
}

export function hexToUnityColor(hex: string | undefined | null, fallbackHex = '#ffffff'): string {
  const raw = (hex ?? '').trim();
  const valid = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(raw) ? raw : fallbackHex;
  const r = parseInt(valid.slice(1, 3), 16) / 255;
  const g = parseInt(valid.slice(3, 5), 16) / 255;
  const b = parseInt(valid.slice(5, 7), 16) / 255;
  if (valid.length === 9) {
    const a = parseInt(valid.slice(7, 9), 16) / 255;
    return `new Color(${formatFloat(r)}, ${formatFloat(g)}, ${formatFloat(b)}, ${formatFloat(a)})`;
  }
  return `new Color(${formatFloat(r)}, ${formatFloat(g)}, ${formatFloat(b)})`;
}

export interface CreatureTypeRef {
  expr: string;
  guard: 'ModManager.DLCShared' | 'ModManager.MSC' | 'ModManager.Watcher' | null;
  isKnown: boolean;
}

/**
 * Resolves a creature template type ID from Rain World's 92 verified v1.11.8
 * creatures into the exact C# expression + required DLC runtime guard.
 */
export function resolveCreatureTypeRef(
  typeId: string,
  warnings: CodegenWarning[],
  contextLabel: string,
  file?: string,
): CreatureTypeRef {
  const trimmed = typeId.trim();
  const entry = CREATURE_CATALOG_BY_ID[trimmed];

  if (entry) {
    switch (entry.enumSource) {
      case 'CreatureTemplate.Type':
        return { expr: `CreatureTemplate.Type.${entry.id}`, guard: null, isKnown: true };
      case 'DLCSharedEnums.CreatureTemplateType':
        return {
          expr: `DLCSharedEnums.CreatureTemplateType.${entry.id}`,
          guard: 'ModManager.DLCShared',
          isKnown: true,
        };
      case 'MoreSlugcatsEnums.CreatureTemplateType':
        return {
          expr: `MoreSlugcats.MoreSlugcatsEnums.CreatureTemplateType.${entry.id}`,
          guard: 'ModManager.MSC',
          isKnown: true,
        };
      case 'WatcherEnums.CreatureTemplateType':
        return {
          expr: `Watcher.WatcherEnums.CreatureTemplateType.${entry.id}`,
          guard: 'ModManager.Watcher',
          isKnown: true,
        };
    }
  }

  warnings.push({
    severity: 'info',
    code: 'UNCATALOGED_CREATURE_TYPE',
    message: `${contextLabel} references custom/uncataloged CreatureTemplate.Type "${trimmed}"; emitted safe non-registering lookup.`,
    file,
  });

  return {
    expr: `new CreatureTemplate.Type("${escapeCSharpString(trimmed || 'PinkLizard')}", register: false)`,
    guard: null,
    isKnown: false,
  };
}

export function resolveSandboxUnlockRef(unlockId: string | null | undefined): string {
  const trimmed = (unlockId ?? '').trim();
  if (!trimmed) return 'null';
  if (VANILLA_SANDBOX_UNLOCK_IDS.has(trimmed)) {
    return `MultiplayerUnlocks.SandboxUnlockID.${trimmed}`;
  }
  return `new MultiplayerUnlocks.SandboxUnlockID("${escapeCSharpString(trimmed)}", register: false)`;
}

export function formatCSharpFieldDefault(field: CustomTypedField): {
  csType: string;
  literal: string;
} {
  switch (field.type) {
    case 'float': {
      const n = typeof field.default === 'number' ? field.default : Number(field.default);
      return { csType: 'float', literal: formatFloat(n, 0) };
    }
    case 'int': {
      const n = typeof field.default === 'number' ? field.default : Number(field.default);
      return { csType: 'int', literal: formatInt(n, 0) };
    }
    case 'bool': {
      const b =
        typeof field.default === 'boolean'
          ? field.default
          : String(field.default).toLowerCase() === 'true';
      return { csType: 'bool', literal: b ? 'true' : 'false' };
    }
    case 'string': {
      const s = String(field.default ?? '');
      return { csType: 'string', literal: `"${escapeCSharpString(s)}"` };
    }
  }
}

export function sanitizeFieldList(
  fields: CustomTypedField[],
  warnings: CodegenWarning[],
  reservedNames: Set<string>,
  file: string,
): Array<{ field: CustomTypedField; propName: string }> {
  const seen = new Set<string>(Array.from(reservedNames, (s) => s.toLowerCase()));
  const result: Array<{ field: CustomTypedField; propName: string }> = [];

  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    let propName = toSafeCSharpIdentifier(
      f.key,
      `CustomField${i + 1}`,
      warnings,
      `Custom property #${i + 1}`,
    );
    // Ensure PascalCase for C# public properties
    propName = propName.charAt(0).toUpperCase() + propName.slice(1);

    let dedup = propName;
    let suffix = 2;
    while (seen.has(dedup.toLowerCase())) {
      dedup = `${propName}${suffix++}`;
    }
    if (dedup !== propName) {
      warnings.push({
        severity: 'warning',
        code: 'DUPLICATE_FIELD_NAME',
        message: `Custom field "${f.key}" collided with an existing member; renamed to "${dedup}".`,
        file,
      });
    }
    seen.add(dedup.toLowerCase());
    result.push({ field: f, propName: dedup });
  }

  return result;
}

/**
 * Generates `mod/modinfo.json` following Rain World v1.11.8 Remix schema.
 * Automatically adds `"fisobs"` requirement for Tiers 2 & 3 and omits it for Tier 1.
 */
export function generateModInfoJson(
  project: CreatureProject,
  warnings: CodegenWarning[],
): GeneratedFile {
  const fileWarnings: CodegenWarning[] = [];
  const modId = toSafeModId(project.modId, 'studio.custom_creature', fileWarnings);
  const requirements = normalizeRequirementsForTier(project.tier, project.requirements);
  const requirementsNames = requirements.map(
    (req) => REQUIREMENT_DISPLAY_NAMES[req.toLowerCase()] ?? req,
  );

  const version = (project.version ?? '').trim() || '1.0.0';
  const targetGameVersion = project.targetGameVersion.startsWith('v')
    ? project.targetGameVersion
    : `v${project.targetGameVersion}`;

  const defaultTags =
    project.tier === 'fisobs-item'
      ? ['Items', 'Base', 'Downpour', 'Watcher']
      : project.tier === 'fisobs-creature'
        ? ['Creatures', 'Base', 'Downpour', 'Watcher']
        : ['Code', 'Creatures', 'Base', 'Downpour', 'Watcher'];

  const tags =
    project.tags && project.tags.length > 0
      ? Array.from(new Set(project.tags.map((t) => t.trim()).filter(Boolean)))
      : defaultTags;

  const manifest = {
    id: modId,
    name: project.name.trim() || 'Custom Creature Mod',
    version,
    target_game_version: targetGameVersion,
    authors: project.author.trim() || 'Creature Studio',
    description: project.description.trim() || 'Generated by Rain World Creature Studio.',
    requirements,
    requirements_names: requirementsNames,
    tags,
    checksum_override_version: false,
  };

  warnings.push(...fileWarnings);

  return {
    path: 'mod/modinfo.json',
    language: 'json',
    content: `${JSON.stringify(manifest, null, 2)}\n`,
    warnings: fileWarnings,
  };
}

/**
 * Generates `<Namespace>.csproj` targeting `net48` / `LangVersion=latest` / `Nullable=enable`
 * wired to Rain World v1.11.8 BepInEx + Managed DLLs (and `Fisobs.dll` for Tiers 2 & 3).
 */
export function generateCsproj(
  project: CreatureProject,
  namespaceName: string,
  options: CodegenOptions,
  warnings: CodegenWarning[],
): GeneratedFile {
  const fileWarnings: CodegenWarning[] = [];
  const assemblyName = namespaceName.split('.').pop() || 'CustomCreatureMod';
  const requiresFisobs = project.tier === 'fisobs-creature' || project.tier === 'fisobs-item';
  const rainWorldDir = options.rainWorldDir?.trim() || DEFAULT_RAIN_WORLD_DIR;

  const fisobsPropertyLines: string[] = [];
  if (requiresFisobs) {
    if (options.fisobsDllPath?.trim()) {
      fisobsPropertyLines.push(
        `    <FisobsDll Condition="'$(FisobsDll)' == ''">${escapeXml(options.fisobsDllPath.trim())}</FisobsDll>`,
      );
    } else {
      fisobsPropertyLines.push(
        `    <!-- Auto-detect Fisobs v5.1.x Watcher layout (newest\\plugins\\Fisobs.dll) with fallback to legacy plugins\\Fisobs.dll -->`,
        `    <FisobsDll Condition="'$(FisobsDll)' == '' and Exists('$(RainWorldDir)\\RainWorld_Data\\StreamingAssets\\mods\\${FISOBS_MOD_ID}\\newest\\plugins\\Fisobs.dll')">$(RainWorldDir)\\RainWorld_Data\\StreamingAssets\\mods\\${FISOBS_MOD_ID}\\newest\\plugins\\Fisobs.dll</FisobsDll>`,
        `    <FisobsDll Condition="'$(FisobsDll)' == ''">$(RainWorldDir)\\RainWorld_Data\\StreamingAssets\\mods\\${FISOBS_MOD_ID}\\plugins\\Fisobs.dll</FisobsDll>`,
      );
    }
  }

  const fisobsReferenceXml = requiresFisobs
    ? `
    <Reference Include="Fisobs">
      <HintPath>$(FisobsDll)</HintPath>
      <Private>false</Private>
    </Reference>`
    : '';

  const content = `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>net48</TargetFramework>
    <LangVersion>latest</LangVersion>
    <Nullable>enable</Nullable>
    <AssemblyName>${escapeXml(assemblyName)}</AssemblyName>
    <RootNamespace>${escapeXml(namespaceName)}</RootNamespace>
    <AllowUnsafeBlocks>true</AllowUnsafeBlocks>
    <DebugType>portable</DebugType>

    <RainWorldDir Condition="'$(RainWorldDir)' == ''">${escapeXml(rainWorldDir)}</RainWorldDir>
    <ManagedDir>$(RainWorldDir)\\RainWorld_Data\\Managed</ManagedDir>
    <BepInExDir>$(RainWorldDir)\\BepInEx</BepInExDir>
${fisobsPropertyLines.length > 0 ? `${fisobsPropertyLines.join('\n')}\n` : ''}  </PropertyGroup>

  <ItemGroup>
    <PackageReference Include="Microsoft.NETFramework.ReferenceAssemblies" Version="1.0.3" PrivateAssets="all" />
  </ItemGroup>

  <ItemGroup>
    <Reference Include="BepInEx">
      <HintPath>$(BepInExDir)\\core\\BepInEx.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="Mono.Cecil">
      <HintPath>$(BepInExDir)\\core\\Mono.Cecil.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="MonoMod.RuntimeDetour">
      <HintPath>$(BepInExDir)\\core\\MonoMod.RuntimeDetour.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="MonoMod.Utils">
      <HintPath>$(BepInExDir)\\core\\MonoMod.Utils.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="PUBLIC-Assembly-CSharp">
      <HintPath>$(BepInExDir)\\utils\\PUBLIC-Assembly-CSharp.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="HOOKS-Assembly-CSharp">
      <HintPath>$(BepInExDir)\\plugins\\HOOKS-Assembly-CSharp.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="Assembly-CSharp-firstpass">
      <HintPath>$(ManagedDir)\\Assembly-CSharp-firstpass.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="UnityEngine">
      <HintPath>$(ManagedDir)\\UnityEngine.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="UnityEngine.CoreModule">
      <HintPath>$(ManagedDir)\\UnityEngine.CoreModule.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="UnityEngine.AudioModule">
      <HintPath>$(ManagedDir)\\UnityEngine.AudioModule.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="Unity.Mathematics">
      <HintPath>$(ManagedDir)\\Unity.Mathematics.dll</HintPath>
      <Private>false</Private>
    </Reference>${fisobsReferenceXml}
  </ItemGroup>

  <Target Name="CopyToModPlugins" AfterTargets="Build" Condition="'$(SkipModCopy)' != 'true'">
    <MakeDir Directories="$(ProjectDir)mod\\plugins" />
    <Copy SourceFiles="$(TargetPath)" DestinationFolder="$(ProjectDir)mod\\plugins" SkipUnchangedFiles="true" />
  </Target>
</Project>
`;

  warnings.push(...fileWarnings);

  return {
    path: `${assemblyName}.csproj`,
    language: 'xml',
    content,
    warnings: fileWarnings,
  };
}

/**
 * Generates a read-only `world_XX.txt` spawner & `modify/world/` patch snippet
 * appropriate for the selected project tier.
 */
export function generateWorldSpawnerSnippet(
  project: CreatureProject,
  warnings: CodegenWarning[],
): GeneratedFile {
  const fileWarnings: CodegenWarning[] = [];
  const lines: string[] = [];

  if (project.tier === 'cwt-variant') {
    const cwt = project.cwtVariant;
    const region = (cwt.targetRegion || 'SU').toUpperCase();
    const room = `${region}_A04`;
    const base = cwt.baseCreatureType.trim() || 'PinkLizard';
    const tag = cwt.spawnTag.trim() || cwt.variantName.trim() || 'CustomVariant';
    const pct = Math.round(cwt.spawnChance * 1000) / 10;

    lines.push(
      `// ============================================================================`,
      `// Rain World v1.11.8 world_XX.txt Spawner Snippet (Tier 1: CWT Variant)`,
      `// Mod: ${project.name} (${project.modId})`,
      `// Natural spawn roll: ${pct}% of ${base} in ${cwt.targetRegion ? `region ${region}` : 'ALL regions'}`,
      `// ============================================================================`,
      ``,
      `// 1. Direct CREATURES block entry (guaranteed variant via {${tag}:1} spawn tag):`,
      `CREATURES`,
      `${room} : 4-${base}-{${tag}:1}`,
      `${room} : 4-${base}-{${tag}:1}-2`,
      ``,
      `// 2. LINEAGE progression entry (evolves from base creature into variant):`,
      `LINEAGE : ${room} : 4 : ${base}-0.5, ${base}-{${tag}:1}-0`,
      `END CREATURES`,
      ``,
      `// 3. Non-destructive Remix merge patch (save as mod/modify/world/${region.toLowerCase()}/world_${region.toLowerCase()}.txt):`,
      `[FINDLINESTART]END CREATURES`,
      `[ADD]${room} : 4-${base}-{${tag}:1}`,
      ``,
      `// 4. DevConsole quick test command (if DevConsole mod is installed):`,
      `// spawn ${base} {${tag}:1}`,
    );
  } else if (project.tier === 'fisobs-creature') {
    const critob = project.fisobsCreature;
    const critobId = critob.critobId.trim() || 'CustomCreature';
    const ancestor = critob.ancestorTemplate.trim() || 'LanternMouse';
    const primaryAlias = critob.worldFileAliases[0]?.trim() || critobId;
    const customLine = critob.sandboxUnlock.worldSpawnerLine.trim();
    const regionMatch = customLine.match(/^([A-Za-z0-9]{2,4})_/);
    const region = (regionMatch ? regionMatch[1] : 'SU').toUpperCase();
    const room = `${region}_A04`;
    const spawnLine = customLine || `${room} : 4-${critobId}-2`;

    lines.push(
      `// ============================================================================`,
      `// Rain World v1.11.8 world_XX.txt Spawner Snippet (Tier 2: Fisobs Critob)`,
      `// Creature: ${critob.creatureDisplayName} (CreatureTemplate.Type = ${critobId})`,
      `// WorldFileAliases: ${critob.worldFileAliases.length > 0 ? critob.worldFileAliases.join(', ') : critobId.toLowerCase()}`,
      `// ============================================================================`,
      ``,
      `// 1. Standard CREATURES block spawn lines:`,
      `CREATURES`,
      `${spawnLine}`,
      `${room} : 3-${primaryAlias}`,
      ``,
      `// 2. LINEAGE progression entry (upgrades ${ancestor} into ${critobId}):`,
      `LINEAGE : ${room} : 4 : ${ancestor}-0.4, ${critobId}-0`,
      `END CREATURES`,
      ``,
      `// 3. Non-destructive Remix merge patch (save as mod/modify/world/${region.toLowerCase()}/world_${region.toLowerCase()}.txt):`,
      `[FINDLINESTART]END CREATURES`,
      `[ADD]${spawnLine}`,
      ``,
      `// 4. Sandbox & DevConsole:`,
      `// SandboxUnlockID: ${critob.sandboxUnlock.enabled ? critob.sandboxUnlock.unlockId : '(disabled)'} (KillScore: ${critob.sandboxUnlock.killScore})`,
      `// DevConsole command: spawn ${critobId}`,
    );
  } else {
    const item = project.fisobsItem;
    const fisobId = item.fisobId.trim() || 'CustomItem';
    const customLine = item.sandboxUnlock.worldSpawnerLine.trim();

    lines.push(
      `// ============================================================================`,
      `// Rain World v1.11.8 Spawn & Placement Snippet (Tier 3: Fisobs Item)`,
      `// Item: ${item.itemDisplayName} (AbstractObjectType = ${fisobId}, Category = ${item.itemCategory})`,
      `// ============================================================================`,
      ``,
      `// Note: world_XX.txt CREATURES blocks only spawn creatures, not carryable items.`,
      `// Use Arena Sandbox, DevConsole, or a Room.Loaded script to spawn "${fisobId}":`,
      ``,
      `// 1. Arena Sandbox:`,
      `//    Unlock ID: ${item.sandboxUnlock.enabled ? item.sandboxUnlock.unlockId : '(disabled)'}`,
      `//    Open Arena -> Sandbox Mode -> place "${item.itemDisplayName}" directly in any arena room.`,
      ``,
      `// 2. DevConsole command (if DevConsole mod is installed):`,
      `//    spawn ${fisobId}`,
      ``,
      `// 3. C# programmatic spawn snippet inside a Room.Loaded hook:`,
      `//    var pos = room.GetWorldCoordinate(room.MiddleOfTile(20, 15));`,
      `//    var abstr = new ${fisobId}Abstract(room.world, pos, room.game.GetNewID());`,
      `//    abstr.Spawn();`,
      ...(customLine ? [``, `// Custom user note:`, `// ${customLine}`] : []),
    );
  }

  warnings.push(...fileWarnings);

  return {
    path: 'world_XX_spawner_snippet.txt',
    language: 'text',
    content: `${lines.join('\n')}\n`,
    warnings: fileWarnings,
  };
}

/** Flat set of all 44 binary-verified Rain World v1.11.8 vanilla SoundID static fields. */
export const VERIFIED_VANILLA_SOUND_IDS = new Set<string>(
  VANILLA_SOUND_IDS.flatMap((cat) => cat.sounds.map((s) => s.id)),
);

/** Sanitizes a custom SoundID name for Rain World sounds.txt and ExtEnum registration. */
export function sanitizeSoundIdName(raw: string | undefined | null, fallback: string): string {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `Sfx_${cleaned}` : cleaned;
}

/** Strips `.wav` / `.ogg` extension and any directory prefix for sounds.txt clip names. */
export function stripAudioClipExtension(fileName: string): string {
  return fileName
    .trim()
    .replace(/^.*[/\\]/, '')
    .replace(/\.(wav|ogg)$/i, '')
    .replace(/[^A-Za-z0-9_\-.]/g, '');
}

/** Resolves a vanilla SoundID expression that is guaranteed to compile against Rain World v1.11.8. */
export function resolveVanillaSoundIdExpr(
  rawId: string | undefined | null,
  fallbackId: string,
): string {
  const candidate = (rawId ?? '').trim();
  if (candidate && VERIFIED_VANILLA_SOUND_IDS.has(candidate)) {
    return `SoundID.${candidate}`;
  }
  if (VERIFIED_VANILLA_SOUND_IDS.has(fallbackId)) {
    return `SoundID.${fallbackId}`;
  }
  return 'SoundID.Lizard_Jaws_Bite_Do_Damage';
}

/**
 * Builds Rain World v1.11.8 Remix `mod/modify/soundeffects/sounds.txt` content for all
 * enabled `mode === 'custom'` slots on `project.sfx`.
 *
 * Exact binary-verified Rain World v1.11.8 syntax:
 *   `[ADD]<SoundID>/dopplerFac=<0..1> : <clip1>/vol=<v>/minPitch=<min>/maxPitch=<max>, ...`
 * Returns `null` when no custom SFX clips are configured.
 */
export function generateSoundsTxt(project: CreatureProject): string | null {
  const sfx = project.sfx;
  if (!sfx || !sfx.enabled) return null;

  const basePrefix = sanitizeSoundIdName(
    project.tier === 'fisobs-creature'
      ? project.fisobsCreature.critobId
      : project.tier === 'fisobs-item'
        ? project.fisobsItem.fisobId
        : project.cwtVariant.variantName,
    'CustomCreature',
  );

  const lines: string[] = [];
  for (const slot of SFX_EVENT_SLOTS) {
    const cfg = sfx.slots?.[slot];
    if (!cfg || cfg.mode !== 'custom') continue;

    const rawClips =
      cfg.customVariantFiles && cfg.customVariantFiles.length > 0
        ? cfg.customVariantFiles
        : cfg.customFileName
          ? [cfg.customFileName]
          : [];
    const clips = rawClips.map(stripAudioClipExtension).filter(Boolean);
    if (clips.length === 0) continue;

    const slotPascal = slot.charAt(0).toUpperCase() + slot.slice(1);
    const soundId = sanitizeSoundIdName(cfg.customSoundId, `${basePrefix}_${slotPascal}`);
    const meta = SFX_SLOT_META[slot];
    const vol = Math.max(0.01, Math.min(1.5, Number.isFinite(cfg.volume) ? cfg.volume : meta.defaultVolume));
    const pitch = Math.max(0.25, Math.min(2.5, Number.isFinite(cfg.pitch) ? cfg.pitch : meta.defaultPitch));
    const pitchVar = Math.max(0, Math.min(0.6, Number.isFinite(cfg.pitchVariation) ? cfg.pitchVariation : meta.defaultPitchVariation));
    const doppler = Math.max(0, Math.min(1, Number.isFinite(cfg.doppler) ? cfg.doppler : meta.defaultDoppler));

    const minPitch = Math.max(0.2, pitch - pitchVar).toFixed(2);
    const maxPitch = Math.min(3.0, pitch + pitchVar).toFixed(2);
    const volStr = vol.toFixed(2);
    const dopplerStr = doppler.toFixed(2);

    const rhs = clips
      .map((clip) => `${clip}/vol=${volStr}/minPitch=${minPitch}/maxPitch=${maxPitch}`)
      .join(', ');
    lines.push(`[ADD]${soundId}/dopplerFac=${dopplerStr} : ${rhs}`);
  }

  return lines.length > 0 ? `${lines.join('\n')}\n` : null;
}
