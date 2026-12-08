import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2, AlertTriangle, ChevronDown } from 'lucide-react';
import { CREATURE_CATALOG, CREATURE_CATALOG_BY_ID } from '@shared/constants';
import type { CustomPropertyType, CustomTypedField } from '@shared/types';

export interface SectionCardProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function SectionCard({
  title,
  subtitle,
  icon,
  badge,
  actions,
  children,
  className = '',
}: SectionCardProps) {
  return (
    <section
      className={`rounded-lg border border-[#2e3138] bg-[#1f2126] shadow-sm ${className}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2e3138] px-4 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {icon && <span className="text-cyan-400 shrink-0">{icon}</span>}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-[13px] font-semibold tracking-tight text-zinc-100 truncate">
                {title}
              </h3>
              {badge}
            </div>
            {subtitle && (
              <p className="text-[11px] text-zinc-400 leading-snug mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

export interface SliderFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  hint?: string;
  accent?: 'cyan' | 'amber' | 'emerald' | 'violet';
  displayValue?: string;
  onChange: (value: number) => void;
}

export function SliderField({
  label,
  value,
  min,
  max,
  step = 0.05,
  unit,
  hint,
  accent = 'cyan',
  displayValue,
  onChange,
}: SliderFieldProps) {
  const accentClass = accent === 'cyan' ? '' : accent;
  const clamped = Number.isFinite(value) ? value : min;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[12px] font-medium text-zinc-300 truncate" title={hint}>
          {label}
        </label>
        <div className="flex items-center gap-1 shrink-0">
          {displayValue ? (
            <span className="text-[11px] font-mono tabular-nums text-zinc-400 mr-1">
              {displayValue}
            </span>
          ) : null}
          <input
            type="number"
            value={Number.isFinite(clamped) ? clamped : 0}
            min={min}
            max={max}
            step={step}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (!Number.isNaN(parsed)) {
                onChange(Math.min(max, Math.max(min, parsed)));
              }
            }}
            className="w-18 rounded border border-[#2e3138] bg-[#18191c] px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
          />
          {unit && <span className="text-[11px] text-zinc-500">{unit}</span>}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, clamped))}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className={`studio-slider w-full ${accentClass}`}
      />
      {hint && <p className="text-[11px] text-zinc-500 leading-tight">{hint}</p>}
    </div>
  );
}

export interface ToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  badge?: React.ReactNode;
  accent?: 'cyan' | 'amber' | 'emerald' | 'violet';
  disabled?: boolean;
}

export function ToggleRow({
  label,
  description,
  checked,
  onChange,
  badge,
  accent = 'cyan',
  disabled = false,
}: ToggleRowProps) {
  const onBg =
    accent === 'amber'
      ? 'bg-amber-500'
      : accent === 'emerald'
        ? 'bg-emerald-500'
        : accent === 'violet'
          ? 'bg-violet-500'
          : 'bg-cyan-500';

  return (
    <label
      className={`flex items-start justify-between gap-3 rounded-md border border-[#2e3138] bg-[#18191c]/70 px-3 py-2 transition-colors ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:border-zinc-600'
      }`}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-[12px] font-medium text-zinc-200">{label}</span>
          {badge}
        </div>
        {description && (
          <p className="text-[11px] text-zinc-400 leading-snug mt-0.5">{description}</p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={(e) => {
          e.preventDefault();
          if (!disabled) onChange(!checked);
        }}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-cyan-500/40 ${
          checked ? onBg : 'bg-zinc-700'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-4.5' : 'translate-x-0.5'
          }`}
        />
      </button>
    </label>
  );
}

export interface CreatureSelectProps {
  value: string;
  onChange: (creatureId: string) => void;
  allowNone?: boolean;
  placeholder?: string;
  compact?: boolean;
  className?: string;
}

export function CreatureSelect({
  value,
  onChange,
  allowNone = false,
  placeholder = 'Search creature...',
  compact = false,
  className = '',
}: CreatureSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'All' | 'Vanilla' | 'Downpour' | 'Watcher'>('All');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CREATURE_CATALOG.filter((entry) => {
      if (groupFilter !== 'All' && entry.group !== groupFilter) return false;
      if (!q) return true;
      return (
        entry.id.toLowerCase().includes(q) ||
        entry.label.toLowerCase().includes(q) ||
        entry.group.toLowerCase().includes(q)
      );
    });
  }, [query, groupFilter]);

  const currentMeta = CREATURE_CATALOG_BY_ID[value];
  const groupBadgeColor = (g: 'Vanilla' | 'Downpour' | 'Watcher') =>
    g === 'Watcher'
      ? 'bg-violet-500/20 text-violet-300 border-violet-500/30'
      : g === 'Downpour'
        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
        : 'bg-zinc-700/60 text-zinc-300 border-zinc-600/50';

  return (
    <div className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center justify-between gap-2 rounded-md border border-[#2e3138] bg-[#18191c] text-left text-zinc-100 hover:border-zinc-500 focus:border-cyan-500/70 focus:outline-none ${
          compact ? 'px-2 py-1 text-[12px]' : 'px-2.5 py-1.5 text-[12px]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate font-medium">
            {value === 'None' ? 'None (Standalone)' : currentMeta?.label ?? value}
          </span>
          {currentMeta && (
            <span
              className={`rounded border px-1.5 py-0 text-[10px] font-medium shrink-0 ${groupBadgeColor(
                currentMeta.group,
              )}`}
            >
              {currentMeta.group}
            </span>
          )}
        </div>
        <ChevronDown className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute left-0 right-0 top-full z-40 mt-1 min-w-[260px] rounded-lg border border-[#3a3e48] bg-[#1f2126] shadow-2xl">
            <div className="border-b border-[#2e3138] p-2 space-y-1.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={placeholder}
                  autoFocus
                  className="w-full rounded border border-[#2e3138] bg-[#18191c] py-1 pl-7 pr-2 text-[12px] text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-500/70 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1">
                {(['All', 'Vanilla', 'Downpour', 'Watcher'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGroupFilter(g)}
                    className={`rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      groupFilter === g
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                        : 'bg-[#18191c] text-zinc-400 border border-transparent hover:text-zinc-200'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto p-1">
              {allowNone && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('None');
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[12px] ${
                    value === 'None'
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'text-zinc-300 hover:bg-[#272a30]'
                  }`}
                >
                  <span>None (Standalone)</span>
                  <span className="text-[10px] text-zinc-500 font-mono">null</span>
                </button>
              )}
              {filtered.length === 0 ? (
                <div className="px-3 py-4 text-center text-[11px] text-zinc-500">
                  No creatures match &ldquo;{query}&rdquo;
                </div>
              ) : (
                filtered.map((entry) => {
                  const selected = entry.id === value;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        onChange(entry.id);
                        setOpen(false);
                        setQuery('');
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-[12px] ${
                        selected
                          ? 'bg-cyan-500/20 text-cyan-100'
                          : 'text-zinc-200 hover:bg-[#272a30]'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-medium">{entry.label}</span>
                        <span className="ml-1.5 font-mono text-[10px] text-zinc-500">
                          {entry.id}
                        </span>
                      </div>
                      <span
                        className={`rounded border px-1.5 py-0 text-[10px] shrink-0 ${groupBadgeColor(
                          entry.group,
                        )}`}
                      >
                        {entry.group}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export interface TypedFieldsTableProps {
  fields: CustomTypedField[];
  onChange: (next: CustomTypedField[]) => void;
  titleHint?: string;
  disallowAngleBracketWarning?: boolean;
}

export function TypedFieldsTable({
  fields,
  onChange,
  titleHint,
  disallowAngleBracketWarning = false,
}: TypedFieldsTableProps) {
  const [newKey, setNewKey] = useState('');
  const [newType, setNewType] = useState<CustomPropertyType>('float');
  const [newDefault, setNewDefault] = useState('1.0');

  const coerceDefault = (
    type: CustomPropertyType,
    raw: string,
  ): string | number | boolean => {
    if (type === 'bool') return raw.toLowerCase() === 'true' || raw === '1';
    if (type === 'int') {
      const n = parseInt(raw, 10);
      return Number.isNaN(n) ? 0 : n;
    }
    if (type === 'float') {
      const n = parseFloat(raw);
      return Number.isNaN(n) ? 0 : n;
    }
    return raw.replace(/</g, '');
  };

  const handleAdd = () => {
    const cleanKey = newKey
      .trim()
      .replace(/[^A-Za-z0-9_]/g, '')
      .replace(/^[0-9]+/, '');
    if (!cleanKey) return;
    if (fields.some((f) => f.key.toLowerCase() === cleanKey.toLowerCase())) return;
    onChange([
      ...fields,
      {
        key: cleanKey,
        type: newType,
        default: coerceDefault(newType, newDefault),
      },
    ]);
    setNewKey('');
    setNewDefault(
      newType === 'bool' ? 'false' : newType === 'string' ? 'default' : newType === 'int' ? '0' : '1.0',
    );
  };

  const updateField = (index: number, patch: Partial<CustomTypedField>) => {
    const next = fields.map((f, i) => (i === index ? { ...f, ...patch } : f));
    onChange(next);
  };

  return (
    <div className="space-y-2.5">
      {titleHint && <p className="text-[11px] text-zinc-400">{titleHint}</p>}
      {disallowAngleBracketWarning && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" />
          <span>
            Fisobs <code className="font-mono text-amber-100">EntitySaveData.CreateFrom</code>{' '}
            forbids <code className="font-mono text-amber-100">&lt;</code> inside custom item save
            strings. Studio auto-sanitizes string defaults.
          </span>
        </div>
      )}

      {fields.length > 0 ? (
        <div className="overflow-x-auto rounded-md border border-[#2e3138]">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-[#18191c] text-[11px] uppercase tracking-wider text-zinc-400">
              <tr>
                <th className="px-2.5 py-1.5 font-medium">C# Field Key</th>
                <th className="px-2.5 py-1.5 font-medium w-24">Type</th>
                <th className="px-2.5 py-1.5 font-medium">Default</th>
                <th className="px-2.5 py-1.5 font-medium">Notes</th>
                <th className="px-2 py-1.5 w-9" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2e3138]">
              {fields.map((field, idx) => (
                <tr key={`${field.key}-${idx}`} className="bg-[#1f2126] hover:bg-[#24272d]">
                  <td className="px-2 py-1.5">
                    <input
                      type="text"
                      value={field.key}
                      onChange={(e) => {
                        const clean = e.target.value.replace(/[^A-Za-z0-9_]/g, '');
                        if (clean) updateField(idx, { key: clean });
                      }}
                      className="w-full rounded border border-transparent bg-transparent px-1.5 py-0.5 font-mono text-[12px] text-cyan-200 focus:border-cyan-500/60 focus:bg-[#18191c] focus:outline-none"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <select
                      value={field.type}
                      onChange={(e) => {
                        const t = e.target.value as CustomPropertyType;
                        updateField(idx, {
                          type: t,
                          default: coerceDefault(t, String(field.default)),
                        });
                      }}
                      className="w-full rounded border border-[#2e3138] bg-[#18191c] px-1.5 py-0.5 font-mono text-[11px] text-amber-300 focus:border-cyan-500/60 focus:outline-none"
                    >
                      <option value="float">float</option>
                      <option value="int">int</option>
                      <option value="bool">bool</option>
                      <option value="string">string</option>
                    </select>
                  </td>
                  <td className="px-2 py-1.5">
                    {field.type === 'bool' ? (
                      <select
                        value={String(Boolean(field.default))}
                        onChange={(e) => updateField(idx, { default: e.target.value === 'true' })}
                        className="w-full rounded border border-[#2e3138] bg-[#18191c] px-1.5 py-0.5 font-mono text-[11px] text-zinc-100 focus:border-cyan-500/60 focus:outline-none"
                      >
                        <option value="true">true</option>
                        <option value="false">false</option>
                      </select>
                    ) : (
                      <input
                        type={field.type === 'string' ? 'text' : 'number'}
                        step={field.type === 'float' ? '0.1' : '1'}
                        value={String(field.default)}
                        onChange={(e) =>
                          updateField(idx, {
                            default: coerceDefault(field.type, e.target.value),
                          })
                        }
                        className="w-full rounded border border-[#2e3138] bg-[#18191c] px-1.5 py-0.5 font-mono text-[11px] text-zinc-100 focus:border-cyan-500/60 focus:outline-none"
                      />
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="text"
                      value={field.description ?? ''}
                      placeholder="Optional comment"
                      onChange={(e) => updateField(idx, { description: e.target.value })}
                      className="w-full rounded border border-transparent bg-transparent px-1.5 py-0.5 text-[11px] text-zinc-400 placeholder:text-zinc-600 focus:border-cyan-500/50 focus:bg-[#18191c] focus:text-zinc-200 focus:outline-none"
                    />
                  </td>
                  <td className="px-1.5 py-1.5 text-right">
                    <button
                      type="button"
                      title="Remove property"
                      onClick={() => onChange(fields.filter((_, i) => i !== idx))}
                      className="rounded p-1 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-md border border-dashed border-[#2e3138] px-3 py-3 text-center text-[11px] text-zinc-500">
          No custom fields defined yet. Add typed fields below.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 rounded-md border border-[#2e3138] bg-[#18191c] p-2">
        <input
          type="text"
          value={newKey}
          onChange={(e) => setNewKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder="FieldName (PascalCase / camelCase)"
          className="min-w-[150px] flex-1 rounded border border-[#2e3138] bg-[#1f2126] px-2 py-1 font-mono text-[12px] text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-500/70 focus:outline-none"
        />
        <select
          value={newType}
          onChange={(e) => {
            const t = e.target.value as CustomPropertyType;
            setNewType(t);
            setNewDefault(t === 'bool' ? 'false' : t === 'string' ? 'value' : t === 'int' ? '0' : '1.0');
          }}
          className="rounded border border-[#2e3138] bg-[#1f2126] px-2 py-1 font-mono text-[12px] text-amber-300 focus:border-cyan-500/70 focus:outline-none"
        >
          <option value="float">float</option>
          <option value="int">int</option>
          <option value="bool">bool</option>
          <option value="string">string</option>
        </select>
        {newType === 'bool' ? (
          <select
            value={newDefault}
            onChange={(e) => setNewDefault(e.target.value)}
            className="w-24 rounded border border-[#2e3138] bg-[#1f2126] px-2 py-1 font-mono text-[12px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
          >
            <option value="false">false</option>
            <option value="true">true</option>
          </select>
        ) : (
          <input
            type="text"
            value={newDefault}
            onChange={(e) => setNewDefault(e.target.value)}
            placeholder="Default"
            className="w-24 rounded border border-[#2e3138] bg-[#1f2126] px-2 py-1 font-mono text-[12px] text-zinc-100 focus:border-cyan-500/70 focus:outline-none"
          />
        )}
        <button
          type="button"
          onClick={handleAdd}
          disabled={!newKey.trim()}
          className="inline-flex items-center gap-1 rounded bg-cyan-500/20 px-2.5 py-1 text-[12px] font-medium text-cyan-200 border border-cyan-500/40 hover:bg-cyan-500/30 disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Field
        </button>
      </div>
    </div>
  );
}

export function EmptyProjectState({ message = 'Select or create a creature project to begin editing.' }: { message?: string }) {
  return (
    <div className="flex h-full items-center justify-center p-8 text-center">
      <div className="max-w-md rounded-lg border border-[#2e3138] bg-[#1f2126] p-6">
        <p className="text-[13px] font-medium text-zinc-200">No Active Project</p>
        <p className="mt-1 text-[12px] text-zinc-400">{message}</p>
      </div>
    </div>
  );
}
