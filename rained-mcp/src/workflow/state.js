import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getBridgeEvents } from '../bridge/client.js';
import { generateUatChecklist, VALID_MOD_TYPES } from './deploy_uat.js';

export const WORKFLOW_STAGES = [
  '0_spec',
  '1_mockup',
  '2_build',
  '3_preview',
  '4_coedit',
  '5_uat_deploy',
];

export const VALID_UAT_STATUSES = ['pending', 'pass', 'fail', 'blocked'];

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

export function getWorkflowPaths(projectDir) {
  const abs = path.resolve(projectDir);
  const isWorkflowDir = path.basename(abs) === '.workflow';
  const rootDir = isWorkflowDir ? path.dirname(abs) : abs;
  const workflowDir = isWorkflowDir ? abs : path.join(abs, '.workflow');
  return {
    projectDir: rootDir,
    workflowDir,
    statePath: path.join(workflowDir, 'state.json'),
    specPath: path.join(workflowDir, 'spec.json'),
    feedbackPath: path.join(workflowDir, 'feedback.json'),
    uatPath: path.join(workflowDir, 'uat.json'),
    snapshotsDir: path.join(workflowDir, 'snapshots'),
  };
}

function summarizePins(pins) {
  const list = Array.isArray(pins) ? pins : [];
  let open = 0;
  let resolved = 0;
  const byCategory = {};
  for (const p of list) {
    if (p.status === 'resolved') resolved++;
    else open++;
    const cat = p.category || 'general';
    byCategory[cat] = (byCategory[cat] || 0) + 1;
  }
  return { total: list.length, open, resolved, byCategory };
}

function summarizeUat(items) {
  const list = Array.isArray(items) ? items : [];
  let pass = 0;
  let fail = 0;
  let blocked = 0;
  let pending = 0;
  for (const item of list) {
    if (item.status === 'pass') pass++;
    else if (item.status === 'fail') fail++;
    else if (item.status === 'blocked') blocked++;
    else pending++;
  }
  const completionPct = list.length > 0 ? Math.round((pass / list.length) * 100) : 0;
  return { total: list.length, pass, fail, blocked, pending, completionPct };
}

function countSnapshots(snapshotsDir) {
  if (!fs.existsSync(snapshotsDir)) return 0;
  try {
    return fs
      .readdirSync(snapshotsDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.')).length;
  } catch {
    return 0;
  }
}

function computeNextAction(state, pinsSummary, uatSummary) {
  if (!state) {
    return 'Initialize workflow state (initWorkflow / rained_workflow_state init) to lock Stage 0 spec.';
  }
  const stage = state.currentStage;
  const gate = state.gates?.[stage];
  const isApproved = Boolean(gate?.approved);

  if (stage === '0_spec') {
    return isApproved
      ? 'Stage 0 spec approved — advance to 1_mockup and generate a fast mockup + playtest.'
      : 'Confirm mod type, biome/palette vibe, and pillars with the user, then approve Stage 0 gate and advance to 1_mockup.';
  }
  if (stage === '1_mockup') {
    return isApproved
      ? 'Mockup Gate #1 approved — advance to 2_build for full dressing / C# implementation.'
      : 'Run rained_room_playtest + rained_room_mockup (or workbench) and pause for User Approval Gate #1 before full build.';
  }
  if (stage === '2_build') {
    return isApproved
      ? 'Craft build complete — advance to 3_preview to Drizzle-render and run palette/visual critique.'
      : 'Complete L1/L2/L3 dressing, lightmap, and lint (0 errors) or dotnet build, then advance to 3_preview.';
  }
  if (stage === '3_preview') {
    return isApproved
      ? 'Preview critique passed — advance to 4_coedit for user review / workbench co-editing.'
      : 'Run Drizzle render + true-color palette preview, inspect visually, and fix taste issues before user handoff.';
  }
  if (stage === '4_coedit') {
    if (pinsSummary.open > 0) {
      return `Resolve ${pinsSummary.open} open feedback pin(s): create snapshot + run rained_room_diff first so user edits are preserved.`;
    }
    return isApproved
      ? 'Co-edit loop approved — advance to 5_uat_deploy to package, deploy, and run in-game UAT.'
      : 'Invite user to review in Web Workbench or Live Rained GUI, import any review pins, and approve when ready for 5_uat_deploy.';
  }
  if (stage === '5_uat_deploy') {
    if (uatSummary.fail > 0) {
      return `${uatSummary.fail} UAT check(s) failed — run rained_log_inspect and loop back to 4_coedit to fix issues.`;
    }
    if (uatSummary.pending > 0 || uatSummary.blocked > 0) {
      return `Complete remaining ${uatSummary.pending + uatSummary.blocked} in-game UAT checklist item(s) and verify Rain World logs.`;
    }
    return 'All UAT checks passed! Mod is ready for release.';
  }
  return 'Check workflow status and proceed to next stage.';
}

/**
 * Initializes <projectDir>/.workflow/ with state.json, spec.json, feedback.json, and tailored uat.json.
 */
export function initWorkflow(
  projectDir,
  {
    modId = '',
    modName = '',
    modType = 'arena',
    description = '',
    biome = '',
    palette = null,
    rooms = [],
    targetFiles = [],
    overwrite = false,
  } = {}
) {
  const normalizedType = String(modType || 'arena').toLowerCase();
  if (!VALID_MOD_TYPES.includes(normalizedType)) {
    throw new Error(`Invalid modType '${modType}'. Expected one of: ${VALID_MOD_TYPES.join(', ')}`);
  }

  const paths = getWorkflowPaths(projectDir);
  fs.mkdirSync(paths.workflowDir, { recursive: true });
  fs.mkdirSync(paths.snapshotsDir, { recursive: true });

  const now = new Date().toISOString();
  const resolvedId = String(modId || path.basename(paths.projectDir)).trim();
  const resolvedName = String(modName || resolvedId).trim();

  const gates = {};
  for (const st of WORKFLOW_STAGES) {
    gates[st] = { approved: false, approvedAt: null, notes: '' };
  }

  const existingState = !overwrite ? readJsonSafe(paths.statePath) : null;
  const state = existingState
    ? {
        ...existingState,
        modId: resolvedId,
        modName: resolvedName,
        modType: normalizedType,
        updatedAt: now,
      }
    : {
        schemaVersion: 1,
        modId: resolvedId,
        modName: resolvedName,
        modType: normalizedType,
        currentStage: '0_spec',
        createdAt: now,
        updatedAt: now,
        gates,
        artifacts: [],
        history: [{ at: now, stage: '0_spec', event: 'initialized', notes: '' }],
      };

  const spec = {
    schemaVersion: 1,
    modId: resolvedId,
    modName: resolvedName,
    modType: normalizedType,
    description: String(description || ''),
    biome: String(biome || ''),
    palette: palette ?? null,
    rooms: Array.isArray(rooms) ? rooms.map(String) : [],
    targetFiles: Array.isArray(targetFiles) ? targetFiles.map(String) : [],
    createdAt: existingState?.createdAt || now,
    updatedAt: now,
  };

  writeJsonAtomic(paths.statePath, state);
  writeJsonAtomic(paths.specPath, spec);

  let feedback = readJsonSafe(paths.feedbackPath);
  if (!feedback || overwrite) {
    feedback = { schemaVersion: 1, updatedAt: now, pins: [] };
    writeJsonAtomic(paths.feedbackPath, feedback);
  }

  let uat = readJsonSafe(paths.uatPath);
  if (!uat || overwrite || !Array.isArray(uat.items) || uat.items.length === 0) {
    const items = generateUatChecklist(normalizedType, {
      modId: resolvedId,
      modName: resolvedName,
      rooms: spec.rooms,
      palette: spec.palette,
    });
    uat = {
      schemaVersion: 1,
      modId: resolvedId,
      modType: normalizedType,
      updatedAt: now,
      items,
    };
    writeJsonAtomic(paths.uatPath, uat);
  }

  return {
    initialized: true,
    workflowDir: paths.workflowDir,
    paths,
    state,
    spec,
    feedback,
    uat,
  };
}

/**
 * Returns complete project workflow status, gate progress, pin counts, UAT progress, snapshot count, and next action.
 */
export function getWorkflowStatus(projectDir) {
  const paths = getWorkflowPaths(projectDir);
  const state = readJsonSafe(paths.statePath);
  const spec = readJsonSafe(paths.specPath);
  const feedback = readJsonSafe(paths.feedbackPath, { pins: [] });
  const uat = readJsonSafe(paths.uatPath, { items: [] });

  const pinsSummary = summarizePins(feedback?.pins);
  const uatSummary = summarizeUat(uat?.items);
  const snapshotsCount = countSnapshots(paths.snapshotsDir);

  if (!state) {
    return {
      initialized: false,
      projectDir: paths.projectDir,
      workflowDir: paths.workflowDir,
      currentStage: null,
      stages: WORKFLOW_STAGES,
      gates: null,
      pins: pinsSummary,
      uat: uatSummary,
      snapshotsCount,
      recommendedNextAction: computeNextAction(null, pinsSummary, uatSummary),
    };
  }

  const stageIndex = WORKFLOW_STAGES.indexOf(state.currentStage);
  const approvedCount = WORKFLOW_STAGES.filter((s) => state.gates?.[s]?.approved).length;

  return {
    initialized: true,
    projectDir: paths.projectDir,
    workflowDir: paths.workflowDir,
    modId: state.modId,
    modName: state.modName,
    modType: state.modType,
    currentStage: state.currentStage,
    stageIndex,
    stages: WORKFLOW_STAGES,
    gates: state.gates,
    gatesSummary: {
      approvedCount,
      totalStages: WORKFLOW_STAGES.length,
      currentGateApproved: Boolean(state.gates?.[state.currentStage]?.approved),
    },
    pins: pinsSummary,
    uat: uatSummary,
    snapshotsCount,
    artifacts: state.artifacts || [],
    state,
    spec,
    recommendedNextAction: computeNextAction(state, pinsSummary, uatSummary),
  };
}

/**
 * Safely updates workflow stage, approval gates, history log, and produced artifacts.
 */
export function advanceWorkflowStage(
  projectDir,
  { stage = null, gateApproved = null, gateStage = null, notes = '', artifacts = null } = {}
) {
  const paths = getWorkflowPaths(projectDir);
  const state = readJsonSafe(paths.statePath);
  if (!state) {
    throw new Error(`Workflow not initialized at '${paths.workflowDir}'. Call initWorkflow first.`);
  }

  const now = new Date().toISOString();
  const previousStage = state.currentStage;
  let targetStage = previousStage;

  if (stage !== null && stage !== undefined && String(stage).trim() !== '') {
    const rawStage = String(stage).trim();
    if (rawStage === 'next') {
      const idx = WORKFLOW_STAGES.indexOf(previousStage);
      targetStage = WORKFLOW_STAGES[Math.min(WORKFLOW_STAGES.length - 1, idx + 1)];
    } else {
      if (!WORKFLOW_STAGES.includes(rawStage)) {
        throw new Error(`Invalid stage '${rawStage}'. Valid stages: ${WORKFLOW_STAGES.join(', ')}`);
      }
      targetStage = rawStage;
    }
  }

  if (!state.gates || typeof state.gates !== 'object') {
    state.gates = {};
    for (const s of WORKFLOW_STAGES) {
      state.gates[s] = { approved: false, approvedAt: null, notes: '' };
    }
  }

  let gateUpdated = null;
  if (gateApproved !== null && gateApproved !== undefined) {
    const stageToGate = gateStage && WORKFLOW_STAGES.includes(gateStage) ? gateStage : previousStage;
    state.gates[stageToGate] = {
      approved: Boolean(gateApproved),
      approvedAt: gateApproved ? now : null,
      notes: notes ? String(notes) : (state.gates[stageToGate]?.notes || ''),
    };
    gateUpdated = { stage: stageToGate, approved: Boolean(gateApproved) };
  }

  state.currentStage = targetStage;
  state.updatedAt = now;

  if (Array.isArray(artifacts) && artifacts.length > 0) {
    if (!Array.isArray(state.artifacts)) state.artifacts = [];
    const seen = new Set(state.artifacts.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))));
    for (const art of artifacts) {
      const key = typeof art === 'string' ? art : JSON.stringify(art);
      if (!seen.has(key)) {
        state.artifacts.push(art);
        seen.add(key);
      }
    }
  }

  if (!Array.isArray(state.history)) state.history = [];
  state.history.push({
    at: now,
    from: previousStage,
    stage: targetStage,
    gateUpdated,
    notes: String(notes || ''),
  });

  writeJsonAtomic(paths.statePath, state);

  return {
    ok: true,
    previousStage,
    currentStage: targetStage,
    gateUpdated,
    state,
    status: getWorkflowStatus(projectDir),
  };
}

/**
 * Manages spatial feedback pins in <projectDir>/.workflow/feedback.json.
 * Matches workbench-ui schema: { id, x, y, layer, category, text, status, createdAt, author, resolutionNote }.
 * Supports importing `user_pin` events from Live Rained GUI bridge via action='import_bridge'.
 */
export function manageFeedbackPins(
  projectDir,
  {
    action = 'list',
    pin = null,
    pinId = null,
    status = null,
    resolutionNote = '',
    bridgeConfig = null,
    clearBridgeEvents = false,
  } = {}
) {
  const paths = getWorkflowPaths(projectDir);
  const now = new Date().toISOString();
  const data = readJsonSafe(paths.feedbackPath, { schemaVersion: 1, updatedAt: now, pins: [] });
  if (!Array.isArray(data.pins)) data.pins = [];

  const act = String(action || 'list').toLowerCase();

  if (act === 'list') {
    const filtered = status
      ? data.pins.filter((p) => p.status === status)
      : data.pins;
    const summary = summarizePins(data.pins);
    return {
      action: 'list',
      feedbackPath: paths.feedbackPath,
      count: filtered.length,
      openCount: summary.open,
      resolvedCount: summary.resolved,
      pins: filtered,
    };
  }

  if (act === 'add') {
    if (!pin || typeof pin !== 'object') {
      throw new Error('manageFeedbackPins(add) requires a pin object');
    }
    const id = pin.id ? String(pin.id) : `pin_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const entry = {
      id,
      x: Number.isFinite(Number(pin.x)) ? Math.round(Number(pin.x)) : 0,
      y: Number.isFinite(Number(pin.y)) ? Math.round(Number(pin.y)) : 0,
      layer: Math.max(1, Math.min(3, Math.floor(Number(pin.layer) || 1))),
      category: String(pin.category || 'general'),
      text: String(pin.text || ''),
      status: pin.status === 'resolved' ? 'resolved' : 'open',
      createdAt: pin.createdAt || now,
      author: String(pin.author || 'user'),
      resolutionNote: String(pin.resolutionNote || ''),
      ...(pin.filePath ? { filePath: String(pin.filePath) } : {}),
      ...(pin.sourceEventId ? { sourceEventId: String(pin.sourceEventId) } : {}),
    };
    data.pins.push(entry);
    data.updatedAt = now;
    writeJsonAtomic(paths.feedbackPath, data);
    return {
      action: 'add',
      feedbackPath: paths.feedbackPath,
      pin: entry,
      total: data.pins.length,
    };
  }

  if (act === 'resolve') {
    const targetId = String(pinId || pin?.id || '');
    if (!targetId) throw new Error('manageFeedbackPins(resolve) requires pinId');
    const found = data.pins.find((p) => p.id === targetId);
    if (!found) throw new Error(`Feedback pin '${targetId}' not found`);
    found.status = status === 'open' ? 'open' : 'resolved';
    if (resolutionNote !== undefined && resolutionNote !== null) {
      found.resolutionNote = String(resolutionNote);
    }
    if (found.status === 'resolved') {
      found.resolvedAt = now;
    } else {
      delete found.resolvedAt;
    }
    data.updatedAt = now;
    writeJsonAtomic(paths.feedbackPath, data);
    return {
      action: 'resolve',
      feedbackPath: paths.feedbackPath,
      pin: found,
    };
  }

  if (act === 'delete') {
    const targetId = String(pinId || pin?.id || '');
    if (!targetId) throw new Error('manageFeedbackPins(delete) requires pinId');
    const before = data.pins.length;
    data.pins = data.pins.filter((p) => p.id !== targetId);
    const deleted = data.pins.length < before;
    if (deleted) {
      data.updatedAt = now;
      writeJsonAtomic(paths.feedbackPath, data);
    }
    return {
      action: 'delete',
      feedbackPath: paths.feedbackPath,
      deleted,
      pinId: targetId,
      remaining: data.pins.length,
    };
  }

  if (act === 'import_bridge') {
    const evResult = getBridgeEvents(bridgeConfig || {}, {
      clear: Boolean(clearBridgeEvents),
      type: 'user_pin',
    });
    const existingEventIds = new Set(data.pins.map((p) => p.sourceEventId).filter(Boolean));
    const importedPins = [];
    let skippedDuplicates = 0;

    for (const ev of evResult.events) {
      const evId = ev.id ? String(ev.id) : `${ev.timestamp}_${ev.x}_${ev.y}_${ev.layer}`;
      if (existingEventIds.has(evId)) {
        skippedDuplicates++;
        continue;
      }
      const x = Number.isFinite(Number(ev.x)) ? Math.round(Number(ev.x)) : 0;
      const y = Number.isFinite(Number(ev.y)) ? Math.round(Number(ev.y)) : 0;
      const layer = Math.max(1, Math.min(3, Math.floor(Number(ev.layer) || 1)));
      const createdAt = Number.isFinite(Number(ev.timestamp))
        ? new Date(Number(ev.timestamp) * 1000).toISOString()
        : now;

      const entry = {
        id: `pin_bridge_${crypto.randomBytes(3).toString('hex')}`,
        x,
        y,
        layer,
        category: 'bridge_pin',
        text: ev.note || `Review pin dropped from live Rained GUI at (${x}, ${y}) L${layer}${ev.levelName ? ` (${ev.levelName})` : ''}`,
        status: 'open',
        createdAt,
        author: 'rained_gui',
        resolutionNote: '',
        sourceEventId: evId,
        ...(ev.filePath ? { filePath: String(ev.filePath) } : {}),
      };
      data.pins.push(entry);
      existingEventIds.add(evId);
      importedPins.push(entry);
    }

    if (importedPins.length > 0) {
      data.updatedAt = now;
      writeJsonAtomic(paths.feedbackPath, data);
    }

    return {
      action: 'import_bridge',
      feedbackPath: paths.feedbackPath,
      eventsDir: evResult.eventsDir,
      importedCount: importedPins.length,
      skippedDuplicates,
      importedPins,
      total: data.pins.length,
    };
  }

  throw new Error(`Unknown feedback pin action '${action}'. Expected: list, add, resolve, delete, import_bridge`);
}

/**
 * Manages the in-game UAT checklist in <projectDir>/.workflow/uat.json.
 */
export function manageUatChecklist(
  projectDir,
  { action = 'list', itemId = null, status = null, notes = undefined, modType = null, context = {} } = {}
) {
  const paths = getWorkflowPaths(projectDir);
  const now = new Date().toISOString();
  const state = readJsonSafe(paths.statePath);
  const spec = readJsonSafe(paths.specPath);
  const resolvedModType = modType || state?.modType || spec?.modType || 'arena';
  const resolvedModId = state?.modId || spec?.modId || path.basename(paths.projectDir);

  let uat = readJsonSafe(paths.uatPath);
  if (!uat || !Array.isArray(uat.items)) {
    uat = {
      schemaVersion: 1,
      modId: resolvedModId,
      modType: resolvedModType,
      updatedAt: now,
      items: generateUatChecklist(resolvedModType, {
        modId: resolvedModId,
        modName: state?.modName || spec?.modName,
        rooms: spec?.rooms,
        ...context,
      }),
    };
    writeJsonAtomic(paths.uatPath, uat);
  }

  const act = String(action || 'list').toLowerCase();

  if (act === 'list') {
    return {
      action: 'list',
      uatPath: paths.uatPath,
      modType: uat.modType,
      summary: summarizeUat(uat.items),
      items: uat.items,
    };
  }

  if (act === 'update') {
    if (!itemId) throw new Error('manageUatChecklist(update) requires itemId');
    const item = uat.items.find((i) => i.id === String(itemId));
    if (!item) throw new Error(`UAT item '${itemId}' not found`);

    if (status !== null && status !== undefined) {
      const s = String(status).toLowerCase();
      if (!VALID_UAT_STATUSES.includes(s)) {
        throw new Error(`Invalid UAT status '${status}'. Expected one of: ${VALID_UAT_STATUSES.join(', ')}`);
      }
      item.status = s;
    }
    if (notes !== undefined) {
      item.notes = String(notes);
    }
    item.updatedAt = now;
    uat.updatedAt = now;
    writeJsonAtomic(paths.uatPath, uat);

    return {
      action: 'update',
      uatPath: paths.uatPath,
      item,
      summary: summarizeUat(uat.items),
    };
  }

  if (act === 'reset') {
    if (modType || uat.items.length === 0) {
      uat.modType = resolvedModType;
      uat.items = generateUatChecklist(resolvedModType, {
        modId: resolvedModId,
        modName: state?.modName || spec?.modName,
        rooms: spec?.rooms,
        ...context,
      });
    } else {
      for (const item of uat.items) {
        item.status = 'pending';
        item.notes = '';
        delete item.updatedAt;
      }
    }
    uat.updatedAt = now;
    writeJsonAtomic(paths.uatPath, uat);
    return {
      action: 'reset',
      uatPath: paths.uatPath,
      modType: uat.modType,
      count: uat.items.length,
      summary: summarizeUat(uat.items),
      items: uat.items,
    };
  }

  throw new Error(`Unknown UAT action '${action}'. Expected: list, update, reset`);
}
