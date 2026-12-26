import { Panel } from './shared';
import type { Tool } from './TableTab';
import type { Combatant, EncounterState, Square } from '../encounter';
import { SURFACE_KINDS } from '../zones';
import { ZONE_PRESETS, ZONE_SHAPES, combatantsIn, removeZone } from '../zones';
import type { SurfaceKind, ZoneEffect, ZoneShape } from '../zones';

/** What the form holds. The battle screen keeps it, so shutting the drawer to click the map loses nothing. */
export interface ZoneForm {
  label: string;
  shape: ZoneShape;
  feet: number;
  rounds: string;
  /** Which shelf recipe is loaded; 'custom' is the blank slate. */
  preset: string;
  /** The save DC typed for a preset that saves; empty takes its default. */
  dc: string;
  /**
   * What the ground is made of, for a custom area. A preset brings its own;
   * this is how somebody drawing "Oil slick" gets it to catch fire like the
   * shelf's grease does. Empty means it reacts to nothing.
   */
  surface: SurfaceKind | '';
}

/**
 * Spells on the ground. Since §23.1 a zone carries what it DOES - the shelf
 * loads the SRD's standing hazards, and the placed zone bites for real:
 * entry damage, end-of-turn damage, real saves, walls of force nobody walks
 * through. The custom slate still places a drawn-only area for everything
 * richer than the model.
 *
 * §268: its own file, fetched when the Areas drawer opens.
 */
export function AreasPanel({
  encounter,
  setEncounter,
  nameOf,
  tool,
  putDownTools,
  setPlacing,
  setAimFrom,
  zoneForm,
  setZoneForm,
}: {
  encounter: EncounterState;
  setEncounter: (next: EncounterState) => void;
  nameOf: (c: Combatant) => string;
  tool: Tool | null;
  putDownTools: () => void;
  setPlacing: (
    next: { label: string; shape: ZoneShape; feet: number; rounds?: number; effect?: ZoneEffect } | null,
  ) => void;
  setAimFrom: (at: Square | null) => void;
  zoneForm: ZoneForm;
  setZoneForm: (next: ZoneForm) => void;
}) {
  return (
    <Panel
      title="Areas"
      subtitle="Spells on the ground. They bite for real — damage, saves, walls nobody walks through."
    >
      <div className="zone-kit">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <label className="field field-sm">
            <span>Spell</span>
            <select
              aria-label="Load a hazard from the shelf"
              value={zoneForm.preset}
              onChange={(e) => {
                const preset = ZONE_PRESETS.find((p) => p.id === e.target.value);
                if (!preset) return;
                setZoneForm({
                  ...zoneForm,
                  preset: preset.id,
                  label: preset.id === 'custom' ? '' : preset.label,
                  shape: preset.shape,
                  feet: preset.feet,
                  rounds: preset.rounds ? String(preset.rounds) : '',
                  dc: preset.effect?.save ? String(preset.effect.save.dc) : '',
                  surface: preset.effect?.surface ?? '',
                });
              }}
            >
              {ZONE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field field-sm" style={{ flex: '1 1 130px' }}>
            <span>Effect</span>
            <input
              type="text"
              placeholder="Wall of fire"
              value={zoneForm.label}
              onChange={(e) => setZoneForm({ ...zoneForm, label: e.target.value })}
            />
          </label>
          {/* What the ground is made of, which is what reacts. A preset
              fills this in; a custom area is whatever you say it is. */}
          <label className="field field-sm">
            <span>Made of</span>
            <select
              aria-label="What this area is made of"
              value={zoneForm.surface}
              onChange={(e) =>
                setZoneForm({ ...zoneForm, surface: e.target.value as SurfaceKind | '' })
              }
            >
              <option value="">Nothing that reacts</option>
              {SURFACE_KINDS.map((s) => (
                <option key={s.kind} value={s.kind}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field field-sm">
            <span>Shape</span>
            <select
              value={zoneForm.shape}
              onChange={(e) => {
                const shape = e.target.value as ZoneShape;
                const sizes = ZONE_SHAPES.find((s) => s.shape === shape)!.sizes;
                setZoneForm({
                  ...zoneForm,
                  shape,
                  feet: sizes.includes(zoneForm.feet) ? zoneForm.feet : sizes[1] ?? sizes[0],
                });
              }}
            >
              {ZONE_SHAPES.map((s) => (
                <option key={s.shape} value={s.shape}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field field-sm">
            <span>Size</span>
            <select
              aria-label="Size in feet"
              value={zoneForm.feet}
              onChange={(e) => setZoneForm({ ...zoneForm, feet: Number(e.target.value) })}
            >
              {ZONE_SHAPES.find((s) => s.shape === zoneForm.shape)!.sizes.map((feet) => (
                <option key={feet} value={feet}>
                  {feet} ft
                </option>
              ))}
            </select>
          </label>
          <label className="field field-sm">
            <span>Rounds</span>
            <input
              type="number"
              min={1}
              className="qty"
              placeholder="∞"
              aria-label="Rounds it lasts — empty means until removed"
              value={zoneForm.rounds}
              onChange={(e) => setZoneForm({ ...zoneForm, rounds: e.target.value })}
            />
          </label>
          {ZONE_PRESETS.find((p) => p.id === zoneForm.preset)?.effect?.save && (
            <label className="field field-sm">
              <span>Save DC</span>
              <input
                type="number"
                min={1}
                className="qty"
                aria-label="The save DC this casting uses"
                value={zoneForm.dc}
                onChange={(e) => setZoneForm({ ...zoneForm, dc: e.target.value })}
              />
            </label>
          )}
          <button
            type="button"
            className={`btn btn-sm ${tool?.kind === 'zone' ? 'btn-primary' : ''}`}
            style={{ alignSelf: 'center' }}
            onClick={() => {
              if (tool?.kind === 'zone') {
                setPlacing(null);
                setAimFrom(null);
                return;
              }
              // The shelf's recipe, with this casting's DC typed over it.
              const preset = ZONE_PRESETS.find((p) => p.id === zoneForm.preset);
              const base: ZoneEffect | undefined = preset?.effect
                ? {
                    ...preset.effect,
                    save: preset.effect.save
                      ? {
                          ...preset.effect.save,
                          dc: Math.max(1, Number(zoneForm.dc) || preset.effect.save.dc),
                        }
                      : undefined,
                  }
                : undefined;
              /*
                The chosen material wins over the preset's, so a DM can draw
                a plain area and declare it oil - and clearing it back to
                none means the area reacts to nothing, which is the right
                answer for a drawn-only marker.
              */
              const effect: ZoneEffect | undefined = zoneForm.surface
                ? { ...(base ?? {}), surface: zoneForm.surface }
                : base && base.surface
                  ? { ...base, surface: undefined }
                  : base;
              putDownTools();
              setPlacing({
                label: zoneForm.label,
                shape: zoneForm.shape,
                feet: zoneForm.feet,
                rounds: zoneForm.rounds ? Math.max(1, Number(zoneForm.rounds)) : undefined,
                effect,
              });
            }}
          >
            {tool?.kind === 'zone' ? 'Cancel placing' : 'Place on map'}
          </button>
        </div>
        {tool?.kind === 'zone' && (
          <p className="muted" style={{ margin: '0 0 8px' }}>
            {ZONE_SHAPES.find((s) => s.shape === tool.shape)?.aimed
              ? tool.from
                ? 'Now click the way it points.'
                : 'Click where it starts, then the way it points.'
              : 'Click the map to place it.'}
          </p>
        )}

        {(encounter.zones ?? []).map((zone) => {
          const inside = combatantsIn(zone, encounter.combatants);
          const effect = zone.effect;
          const does = effect
            ? [
                effect.damage
                  ? `${effect.damage.dice} ${effect.damage.type}${
                      effect.onEnter && effect.onEndTurn
                        ? ' on entry and turn end'
                        : effect.onEnter
                          ? ' on entry'
                          : effect.onEndTurn
                            ? ' at turn end'
                            : ''
                    }`
                  : '',
                effect.save
                  ? `${effect.save.ability.toUpperCase()} ${effect.save.dc}${effect.save.half ? ' half' : ''}`
                  : '',
                effect.blocks ? 'impassable' : '',
                effect.difficult ? 'difficult ground' : '',
              ]
                .filter(Boolean)
                .join(' · ')
            : '';
          return (
            <p key={zone.id} className="zone-row">
              <button
                className="btn btn-sm"
                aria-label={`Remove ${zone.label}`}
                onClick={() => setEncounter(removeZone(encounter, zone.id))}
              >
                Remove
              </button>{' '}
              <b>{zone.label}</b> — {zone.shape}, {zone.feet} ft
              {zone.rounds !== undefined
                ? `, ${zone.rounds} round${zone.rounds === 1 ? '' : 's'} left`
                : ''}
              {does && <span className="src"> · {does}</span>}
              {inside.length > 0 && (
                <span className="src"> · inside: {inside.map(nameOf).join(', ')}</span>
              )}
            </p>
          );
        })}
      </div>

    </Panel>
  );
}
