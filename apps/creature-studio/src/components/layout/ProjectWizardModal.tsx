import { useEffect, useMemo, useState } from 'react';
import { Boxes, Bug, Check, Cpu, Sparkles, X } from 'lucide-react';
import {
  CREATURE_CATALOG,
  ITEM_CATEGORIES,
  MOD_TIER_META,
  PROTECTED_DEPLOY_MOD_IDS,
  STARTER_BLUEPRINTS,
} from '@shared/constants';
import { sanitizeModId } from '@shared/schema';
import type { CreatureModTier, FisobItemCategory } from '@shared/types';
import { useStudioStore } from '../../store/useStudioStore';

const TIER_ORDER: readonly CreatureModTier[] = [
  'cwt-variant',
  'fisobs-creature',
  'fisobs-item',
];

export function ProjectWizardModal() {
  const wizardOpen = useStudioStore((s) => s.wizardOpen);
  const setWizardOpen = useStudioStore((s) => s.setWizardOpen);
  const createProject = useStudioStore((s) => s.createProject);
  const mutateProject = useStudioStore((s) => s.mutateProject);
  const saveProject = useStudioStore((s) => s.saveProject);
  const env = useStudioStore((s) => s.env);

  const [tier, setTier] = useState<CreatureModTier>('cwt-variant');
  const [blueprintId, setBlueprintId] = useState<string>(STARTER_BLUEPRINTS[0].blueprintId);
  const [name, setName] = useState('Shadow Stalker');
  const [modId, setModId] = useState('studio.shadow_stalker');
  const [modIdEdited, setModIdEdited] = useState(false);
  const [author, setAuthor] = useState('Creature Studio');
  const [baseCreature, setBaseCreature] = useState('PinkLizard');
  const [itemCategory, setItemCategory] = useState<FisobItemCategory>('Weapon');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Sync default blueprint & base creature when tier changes
  const handleSelectTier = (nextTier: CreatureModTier) => {
    setTier(nextTier);
    const matchingBp = STARTER_BLUEPRINTS.find((bp) => bp.tier === nextTier);
    if (matchingBp) {
      setBlueprintId(matchingBp.blueprintId);
      if (nextTier === 'cwt-variant') {
        setBaseCreature(matchingBp.project.cwtVariant.baseCreatureType);
      } else if (nextTier === 'fisobs-creature') {
        setBaseCreature(matchingBp.project.fisobsCreature.ancestorTemplate);
      } else {
        setItemCategory(matchingBp.project.fisobsItem.itemCategory);
      }
    }
  };

  useEffect(() => {
    if (!wizardOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWizardOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [wizardOpen, setWizardOpen]);

  const sanitizedModId = useMemo(() => sanitizeModId(modId || `studio.${name}`), [modId, name]);
  const isProtectedId = (PROTECTED_DEPLOY_MOD_IDS as readonly string[]).includes(
    modId.trim().toLowerCase(),
  );

  const groupedCreatures = useMemo(() => {
    return {
      Vanilla: CREATURE_CATALOG.filter((c) => c.group === 'Vanilla'),
      Downpour: CREATURE_CATALOG.filter((c) => c.group === 'Downpour'),
      Watcher: CREATURE_CATALOG.filter((c) => c.group === 'Watcher'),
    };
  }, []);

  if (!wizardOpen) return null;

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    if (!modIdEdited) {
      setModId(sanitizeModId(`studio.${nextName}`));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || isProtectedId || submitting) return;

    setSubmitting(true);
    try {
      const created = await createProject({
        blueprintId,
        tier,
        name: name.trim(),
        modId: sanitizedModId,
        author: author.trim() || 'Creature Studio',
        description: description.trim() || undefined,
      });

      if (created) {
        const needsExtraSync =
          (tier === 'cwt-variant' && created.cwtVariant.baseCreatureType !== baseCreature) ||
          (tier === 'fisobs-creature' && created.fisobsCreature.ancestorTemplate !== baseCreature) ||
          (tier === 'fisobs-item' && created.fisobsItem.itemCategory !== itemCategory);

        if (needsExtraSync) {
          mutateProject((draft) => {
            if (tier === 'cwt-variant') {
              draft.cwtVariant.baseCreatureType = baseCreature;
            } else if (tier === 'fisobs-creature') {
              draft.fisobsCreature.ancestorTemplate = baseCreature;
              if (draft.fisobsCreature.preBakedPathingMode === 'Ancestral') {
                draft.fisobsCreature.preBakedPathingAncestor = baseCreature;
              }
            } else {
              draft.fisobsItem.itemCategory = itemCategory;
            }
            return draft;
          });
          await saveProject();
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const tierIcon = (t: CreatureModTier) => {
    if (t === 'cwt-variant') return <Cpu className="w-4 h-4 text-amber-300" />;
    if (t === 'fisobs-creature') return <Bug className="w-4 h-4 text-cyan-300" />;
    return <Boxes className="w-4 h-4 text-violet-300" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => setWizardOpen(false)}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] bg-[#1d2026] border border-[#343843] rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#181a20] border-b border-[#2e3138] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-300" />
            <h2 className="text-sm font-semibold text-zinc-100">New Rain World Creature / Item Mod</h2>
          </div>
          <button
            type="button"
            onClick={() => setWizardOpen(false)}
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* 1. 3-Card Mod Type Selector */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                1. Choose Architecture Tier
              </label>
              {env && !env.fisobsAvailable && tier !== 'cwt-variant' && (
                <span className="text-[11px] text-amber-300">
                  Fisobs.dll not detected in Rain World mods/ — Tier 1 requires zero dependencies
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {TIER_ORDER.map((t) => {
                const meta = MOD_TIER_META[t];
                const selected = tier === t;
                const borderColor =
                  t === 'cwt-variant'
                    ? 'border-amber-400/70 bg-amber-500/10'
                    : t === 'fisobs-creature'
                      ? 'border-cyan-400/70 bg-cyan-500/10'
                      : 'border-violet-400/70 bg-violet-500/10';

                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleSelectTier(t)}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
                      selected
                        ? borderColor
                        : 'border-[#2e3138] bg-[#16181d] hover:border-[#3e434f]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        {tierIcon(t)}
                        <span className="text-xs font-semibold text-zinc-100">{meta.shortLabel}</span>
                      </span>
                      {selected && <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" />}
                    </div>
                    <span className="text-[10px] font-mono text-zinc-400">{meta.badge}</span>
                    <p className="text-[11px] leading-snug text-zinc-400">{meta.description}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Starter Blueprint Picker */}
          <section className="space-y-2">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              2. Starter Blueprint (Pre-Sculpted Anatomy & Defaults)
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {STARTER_BLUEPRINTS.map((bp) => {
                const selected = blueprintId === bp.blueprintId;
                return (
                  <button
                    key={bp.blueprintId}
                    type="button"
                    onClick={() => {
                      setBlueprintId(bp.blueprintId);
                      setTier(bp.tier);
                      if (bp.tier === 'cwt-variant') {
                        setBaseCreature(bp.project.cwtVariant.baseCreatureType);
                      } else if (bp.tier === 'fisobs-creature') {
                        setBaseCreature(bp.project.fisobsCreature.ancestorTemplate);
                      } else {
                        setItemCategory(bp.project.fisobsItem.itemCategory);
                      }
                    }}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-cyan-400/60 bg-cyan-500/10'
                        : 'border-[#2c3038] bg-[#16181d] hover:border-[#3c414d]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-100">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: bp.project.anatomy.palette.accentColor }}
                        />
                        {bp.title}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-400">{bp.badge}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-zinc-400 leading-snug">{bp.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Mod Identity Inputs */}
          <section className="space-y-3">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              3. Mod Metadata & Template Binding
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Display Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="e.g. Gilded Stalker"
                  className="w-full h-8 px-2.5 rounded-md bg-[#13151a] border border-[#2f333d] focus:border-cyan-400/70 outline-none text-xs text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Remix Mod ID <span className="text-zinc-500 font-mono">(auto-sanitized)</span>
                </label>
                <input
                  type="text"
                  required
                  value={modId}
                  onChange={(e) => {
                    setModIdEdited(true);
                    setModId(e.target.value);
                  }}
                  placeholder="author.my_creature"
                  className={`w-full h-8 px-2.5 rounded-md bg-[#13151a] border outline-none text-xs font-mono text-zinc-100 ${
                    isProtectedId
                      ? 'border-rose-500/70 text-rose-200'
                      : 'border-[#2f333d] focus:border-cyan-400/70'
                  }`}
                />
                {isProtectedId ? (
                  <p className="mt-1 text-[10px] text-rose-400">
                    Protected vanilla/DLC/dependency mod ID cannot be overwritten.
                  </p>
                ) : (
                  <p className="mt-1 text-[10px] text-zinc-500 font-mono">
                    Deploy ID: {sanitizedModId}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Author</label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Your Name"
                  className="w-full h-8 px-2.5 rounded-md bg-[#13151a] border border-[#2f333d] focus:border-cyan-400/70 outline-none text-xs text-zinc-100"
                />
              </div>
              <div>
                {tier === 'fisobs-item' ? (
                  <>
                    <label className="block text-[11px] text-zinc-400 mb-1">Item Category</label>
                    <select
                      value={itemCategory}
                      onChange={(e) => setItemCategory(e.target.value as FisobItemCategory)}
                      className="w-full h-8 px-2 rounded-md bg-[#13151a] border border-[#2f333d] focus:border-cyan-400/70 outline-none text-xs text-zinc-100"
                    >
                      {ITEM_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </>
                ) : (
                  <>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      {tier === 'cwt-variant' ? 'Base Vanilla/DLC Creature' : 'Ancestor Template'}
                    </label>
                    <select
                      value={baseCreature}
                      onChange={(e) => setBaseCreature(e.target.value)}
                      className="w-full h-8 px-2 rounded-md bg-[#13151a] border border-[#2f333d] focus:border-cyan-400/70 outline-none text-xs text-zinc-100"
                    >
                      <optgroup label="Vanilla">
                        {groupedCreatures.Vanilla.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label} ({c.id})
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Downpour (MSC / DLC)">
                        {groupedCreatures.Downpour.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label} ({c.id})
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Watcher v1.11.8">
                        {groupedCreatures.Watcher.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label} ({c.id})
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </>
                )}
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Description <span className="text-zinc-500">(optional, used in modinfo.json)</span>
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Leave blank to inherit starter blueprint description..."
                className="w-full px-2.5 py-1.5 rounded-md bg-[#13151a] border border-[#2f333d] focus:border-cyan-400/70 outline-none text-xs text-zinc-100 resize-none"
              />
            </div>
          </section>

          {/* Footer actions */}
          <div className="pt-2 border-t border-[#2e3138] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setWizardOpen(false)}
              className="h-8 px-3 rounded-md bg-[#252830] hover:bg-[#2f333e] border border-[#363a45] text-xs text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim() || isProtectedId || submitting}
              className="h-8 px-4 rounded-md bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-100 text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {submitting ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
