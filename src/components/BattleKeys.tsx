import { ShortcutsHelp } from './ShortcutsHelp';

export function BattleKeys({ multipleFloors, ...controls }: {
  multipleFloors: boolean;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  return (
    <ShortcutsHelp
      {...controls}
      shortcuts={[
        { keys: 'Space or N', does: 'End the turn' },
        { keys: 'Arrow keys', does: 'Move the board cursor' },
        ...(multipleFloors ? [{ keys: 'PgUp / PgDn', does: 'Change floors' }] : []),
        { keys: 'Enter', does: 'Act on the cursor' },
        { keys: 'Esc', does: 'Cancel a move, an aim, the cursor, or a drawer' },
        { keys: 'Hold H', does: 'Fade the HUD to see the whole board' },
        { keys: 'Double-click a token', does: 'Open its sheet or stat block' },
        { keys: 'Alt+click', does: 'Point at a square for everybody' },
        { keys: 'Ctrl+Z while drawing', does: 'Rub out your last line' },
        { keys: 'W A S D', does: 'Pan the camera' },
        { keys: '+ / −', does: 'Zoom in and out' },
        { keys: '0', does: 'Fit the whole map' },
        { keys: 'F', does: 'Close in on the fight' },
        { keys: 'Q / E', does: 'Turn the 3D board' },
        { keys: '?', does: 'Open this list' },
      ]}
    />
  );
}
