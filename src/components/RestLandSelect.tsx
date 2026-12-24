import { LANDS_2024, land2024Of, landName } from '../data/landSpells';
import type { Land2024 } from '../data/landSpells';

export function RestLandSelect({
  label = 'Circle land after long rest',
  value,
  onChange,
}: {
  label?: string;
  value: Land2024;
  onChange: (land: Land2024) => void;
}) {
  return (
    <label>
      {label}{' '}
      <select value={value} onChange={(event) => onChange(land2024Of(event.target.value))}>
        {LANDS_2024.map((land) => <option key={land} value={land}>{landName(land)}</option>)}
      </select>
    </label>
  );
}
