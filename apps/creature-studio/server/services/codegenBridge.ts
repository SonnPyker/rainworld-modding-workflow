/**
 * Adapter bridging backend services to `server/codegen/index.js` (owned by @codegen).
 */

import type { CreatureProject, GenerateResponse } from '../../shared/types.js';
import type { StudioPaths } from './env.js';
import { inspectEnvironment } from './env.js';

export interface CodegenInvokeOptions {
  rainWorldDir?: string;
  fisobsDllPath?: string;
  generatedAt?: string;
}

export type CodegenFn = (
  project: CreatureProject,
  options?: CodegenInvokeOptions,
) => GenerateResponse | Promise<GenerateResponse>;

export async function invokeCodegen(
  project: CreatureProject,
  paths: StudioPaths,
  customGenerator?: CodegenFn,
): Promise<GenerateResponse> {
  const env = inspectEnvironment(paths);
  const options: CodegenInvokeOptions = {
    rainWorldDir: paths.gameDir,
    fisobsDllPath: env.fisobsDllPath ?? undefined,
  };

  if (customGenerator) {
    return await customGenerator(project, options);
  }

  // Resolve dynamically via string path so code compiles cleanly while server/codegen/index.ts
  // is authored in parallel; once codegen lands, we align with its exact named export.
  const specifier = '../codegen/index.js';
  const mod = (await import(specifier)) as Record<string, unknown>;
  const fn = (mod.generateModProject ??
    mod.generateProjectCode ??
    mod.generateProject ??
    mod.default) as CodegenFn | undefined;

  if (typeof fn !== 'function') {
    throw new Error(
      'Code generator module `server/codegen/index.js` does not export a recognized generate function.',
    );
  }

  return await fn(project, options);
}
