// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readSlab } from '../slabText';
import { slabText } from '../slabWrite';
import { DungeonsTab } from './DungeonsTab';
import { squaresIn } from '../test/squares';

/**
 * The dungeon workshop.
 *
 * The brushes moved here from the battle screen, and so did their tests: a
 * paint lands in the draft, the same stroke erases, Raise stacks. What is
 * new is the drawer - save under a name, reload, and the map is still
 * there, which is the whole point of building it away from the fight.
 */

const mapSvg = () => document.querySelector('.dmap') as SVGSVGElement;

/** jsdom gives every element a zero box, so hand the map one. */
const giveMapABox = () => {
  mapSvg().getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 480, height: 360, right: 480, bottom: 360, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
};

beforeEach(() => localStorage.clear());

describe('the brushes', () => {
  it('paints a pillar into the draft', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: 'Pillar' }));
    giveMapABox();
    // 480px over 48 squares is 10px a square: this lands on square 5,4.
    fireEvent.pointerDown(mapSvg(), { clientX: 55, clientY: 45 });
    expect(document.querySelector('.dmap-t-pillar')).toBeTruthy();
  });

  it('erases by painting the same thing again, and Clear all retires with it', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: 'Pillar' }));
    giveMapABox();
    fireEvent.pointerDown(mapSvg(), { clientX: 55, clientY: 45 });
    fireEvent.pointerUp(mapSvg());
    expect(screen.getByRole('button', { name: /clear all/i })).toBeInTheDocument();
    fireEvent.pointerDown(mapSvg(), { clientX: 55, clientY: 45 });
    expect(document.querySelector('.dmap-t-pillar')).toBeNull();
    // Nothing painted: the button has nothing to clear and says so by leaving.
    expect(screen.queryByRole('button', { name: /clear all/i })).not.toBeInTheDocument();
  });

  it('raises a square twice and writes the level on the map', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: /raise/i }));
    giveMapABox();
    fireEvent.pointerDown(mapSvg(), { clientX: 105, clientY: 105 });
    fireEvent.pointerUp(mapSvg());
    fireEvent.pointerDown(mapSvg(), { clientX: 105, clientY: 105 });
    expect(screen.getByText('+2')).toBeInTheDocument();
  });
});

/**
 * §81. The furniture tools. Each one is a click on a square that changes the
 * architecture rather than the paint, so each is checked by what it leaves on
 * the drawing - which is also what the battle screen will read.
 */
describe('the furniture tools', () => {
  /** Room 1 of the default map holds square 5,4 - where the brush tests paint. */
  const clickSquare = (x: number, y: number) => {
    giveMapABox();
    fireEvent.pointerDown(mapSvg(), { clientX: x * 10 + 5, clientY: y * 10 + 5 });
    fireEvent.pointerUp(mapSvg());
  };

  it('cycles a door through barred and away again', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    // A room of our own, so the square is certainly inside one.
    await user.click(screen.getByRole('button', { name: 'Room' }));
    giveMapABox();
    fireEvent.pointerDown(mapSvg(), { clientX: 25, clientY: 25 });
    fireEvent.pointerMove(mapSvg(), { clientX: 65, clientY: 65 });
    fireEvent.pointerUp(mapSvg());

    /* The default map is generated and already carries doors of its own, so
       this counts the change rather than the total. No generated door is
       locked, which makes the bar a clean zero to start from. */
    const doors = () => document.querySelectorAll('.dmap-door').length;
    const bars = () => document.querySelectorAll('.dmap-bar').length;

    await user.click(screen.getByRole('button', { name: 'Door' }));
    const before = doors();
    expect(bars()).toBe(0);

    clickSquare(3, 3);
    expect(doors()).toBe(before + 1);
    expect(bars()).toBe(0);

    clickSquare(3, 3);
    expect(doors()).toBe(before + 1);
    expect(bars()).toBe(1);

    clickSquare(3, 3);
    expect(doors()).toBe(before);
    expect(bars()).toBe(0);
  });

  it('hides a room, and says so on the editor’s own map', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: 'Hidden' }));
    clickSquare(5, 4);
    // The editor draws it dashed, because this is where it is authored. The
    // battle screen is handed a dungeon without it at all - see the engine.
    expect(document.querySelector('.dmap-room.is-hidden')).toBeTruthy();
    clickSquare(5, 4);
    expect(document.querySelector('.dmap-room.is-hidden')).toBeNull();
  });

  it('arms a trap with the DM’s own words, anywhere on the grid', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: 'Trap' }));
    await user.type(screen.getByLabelText(/what it does/i), 'scything blade, DC 15 Dex');
    clickSquare(5, 4);

    const trap = document.querySelector('.dmap-trap');
    expect(trap).toBeTruthy();
    expect(trap?.querySelector('title')?.textContent).toMatch(/scything blade/);

    // Armed, not sprung - the editor shows both states differently.
    expect(document.querySelector('.dmap-trap.is-sprung')).toBeNull();
    clickSquare(5, 4);
    expect(document.querySelector('.dmap-trap')).toBeNull();
  });

  it('carries all three into the drawer and back', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: 'Hidden' }));
    clickSquare(5, 4);
    await user.click(screen.getByRole('button', { name: 'Trap' }));
    clickSquare(6, 4);

    await user.type(screen.getByLabelText(/name this dungeon/i), 'the sunken abbey');
    await user.click(screen.getByRole('button', { name: /save this map/i }));
    unmount();

    render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: /^the sunken abbey/i }));
    await user.click(screen.getByRole('button', { name: 'Edit original' }));
    expect(document.querySelector('.dmap-room.is-hidden')).toBeTruthy();
    expect(document.querySelector('.dmap-trap')).toBeTruthy();
  });
});

describe('the generator inputs', () => {
  it('drives the map from seed, size and rooms', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    expect(mapSvg().getAttribute('aria-label')).toMatch(/from seed first light/i);

    await user.clear(screen.getByLabelText(/map seed/i));
    await user.type(screen.getByLabelText(/map seed/i), 'the sunken abbey');
    expect(mapSvg().getAttribute('aria-label')).toMatch(/from seed the sunken abbey/i);

    fireEvent.change(screen.getByLabelText(/how many rooms/i), { target: { value: '0' } });
    expect(screen.getByText(/blank grid/i)).toBeInTheDocument();
  });
});

describe('the drawer', () => {
  it('saves under a name, survives a remount, loads back and deletes', async () => {
    const user = userEvent.setup();
    const first = render(<DungeonsTab ruleset="2014" />);

    await user.clear(screen.getByLabelText(/map seed/i));
    await user.type(screen.getByLabelText(/map seed/i), 'the kennel');
    await user.click(screen.getByRole('button', { name: 'Pillar' }));
    giveMapABox();
    fireEvent.pointerDown(mapSvg(), { clientX: 55, clientY: 45 });
    await user.click(screen.getByRole('button', { name: 'Pillar' }));

    await user.type(screen.getByLabelText(/name this dungeon/i), 'the kennel, level B2');
    await user.click(screen.getByRole('button', { name: /save this map/i }));

    // The store took it, whole.
    const raw = JSON.parse(localStorage.getItem('dnd-forge:dungeons:v1')!);
    expect(raw.dungeons).toHaveLength(1);
    expect(raw.dungeons[0].map.mapSeed).toBe('the kennel');
    expect(raw.dungeons[0].map.terrain).toEqual({ '5,4': 'pillar' });

    // A fresh mount reads it back; Open restores the draft.
    first.unmount();
    render(<DungeonsTab ruleset="2014" />);
    expect(screen.getByText('the kennel, level B2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^the kennel/i }));
    await user.click(screen.getByRole('button', { name: 'Edit original' }));
    expect((screen.getByLabelText(/map seed/i) as HTMLInputElement).value).toBe('the kennel');
    expect(document.querySelector('.dmap-t-pillar')).toBeTruthy();

    // §76: delete asks first, and Keep declines.
    await user.click(screen.getByRole('button', { name: /delete the kennel/i }));
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.getByText('the kennel, level B2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /delete the kennel/i }));
    await user.click(screen.getByRole('button', { name: /really delete/i }));
    expect(screen.queryByText('the kennel, level B2')).not.toBeInTheDocument();
    expect(screen.getByText('Lantern Inn')).toBeInTheDocument();
  });

  it('carries "Use in a battle" on a saved row and hands over the id (§77)', async () => {
    localStorage.setItem(
      'dnd-forge:dungeons:v1',
      JSON.stringify({
        dungeons: [
          { id: 'd9', name: 'the vault', savedAt: 1, map: { mapSeed: 'x', mapSize: 'small', mapRooms: 2 } },
        ],
      }),
    );
    const user = userEvent.setup();
    const onBattle = vi.fn();
    render(<DungeonsTab ruleset="2014" onBattle={onBattle} />);

    await user.click(screen.getByRole('button', { name: 'Use map: the vault' }));
    expect(onBattle).toHaveBeenCalledWith('d9');
  });
});

/**
 * §84. The way back.
 *
 * The editor is the screen where coalescing earns its keep: `paintAt` fires
 * on pointer-down *and* on every pointer-move of a drag, so a stroke across
 * nine squares is nine writes and one mistake. `record`'s window keeps the
 * first of a burst, so one press undoes the stroke rather than a ninth of it.
 */
describe('undo', () => {
  it('has nothing to undo before anything is drawn', () => {
    render(<DungeonsTab ruleset="2014" />);
    expect(screen.getByRole('button', { name: /↶ Undo/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /↷ Redo/ })).toBeDisabled();
  });

  it('takes back a painted square and puts it back again', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: 'Pillar' }));
    giveMapABox();
    fireEvent.pointerDown(mapSvg(), { clientX: 55, clientY: 45 });
    fireEvent.pointerUp(mapSvg());
    expect(document.querySelector('.dmap-t-pillar')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(document.querySelector('.dmap-t-pillar')).toBeNull();

    await user.click(screen.getByRole('button', { name: /↷ Redo/ }));
    expect(document.querySelector('.dmap-t-pillar')).toBeTruthy();
  });

  it('undoes a whole stroke, not one square of it', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: 'Pillar' }));
    giveMapABox();
    // One drag: down, then three moves across neighbouring squares.
    fireEvent.pointerDown(mapSvg(), { clientX: 55, clientY: 45 });
    fireEvent.pointerMove(mapSvg(), { clientX: 65, clientY: 45, buttons: 1 });
    fireEvent.pointerMove(mapSvg(), { clientX: 75, clientY: 45, buttons: 1 });
    fireEvent.pointerMove(mapSvg(), { clientX: 85, clientY: 45, buttons: 1 });
    fireEvent.pointerUp(mapSvg());
    expect(squaresIn('[data-kind=pillar]')).toBeGreaterThan(1);

    await user.click(screen.getByRole('button', { name: /↶ Undo/ }));
    // The whole stroke, in one press - not three more waiting behind it.
    expect(document.querySelectorAll('.dmap-t-pillar')).toHaveLength(0);
    expect(screen.getByRole('button', { name: /↶ Undo/ })).toBeDisabled();
  });

  it('answers Ctrl+Z, because nobody drawing looks away to press a button', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: 'Pillar' }));
    giveMapABox();
    fireEvent.pointerDown(mapSvg(), { clientX: 55, clientY: 45 });
    fireEvent.pointerUp(mapSvg());

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(document.querySelector('.dmap-t-pillar')).toBeNull();
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(document.querySelector('.dmap-t-pillar')).toBeTruthy();
  });

  it('leaves Ctrl+Z alone while a text field has it', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: 'Pillar' }));
    giveMapABox();
    fireEvent.pointerDown(mapSvg(), { clientX: 55, clientY: 45 });
    fireEvent.pointerUp(mapSvg());

    // The name box's own text history is the browser's business, not the map's.
    const field = screen.getByLabelText(/name this dungeon/i);
    fireEvent.keyDown(field, { key: 'z', ctrlKey: true });
    expect(document.querySelector('.dmap-t-pillar')).toBeTruthy();
  });

  it('takes back Clear all, which is the one press worth the whole feature', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: 'Pillar' }));
    giveMapABox();
    fireEvent.pointerDown(mapSvg(), { clientX: 55, clientY: 45 });
    fireEvent.pointerUp(mapSvg());

    await user.click(screen.getByRole('button', { name: /clear all/i }));
    await user.click(screen.getByRole('button', { name: /really clear/i }));
    expect(document.querySelector('.dmap-t-pillar')).toBeNull();

    await user.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(document.querySelector('.dmap-t-pillar')).toBeTruthy();
  });
});

/**
 * §85. The camera on the keyboard.
 *
 * §77 left an honest comment saying full parity with the battle's camera was
 * a roadmap question. This is the answer, and it is *most of it*: WASD pans,
 * +/-/0 zoom and fit. Not Q and E - rotation belongs to a view with depth,
 * and this is one top-down drawing surface.
 */
describe('the camera keys', () => {
  const zoom = () => document.querySelector('.hud-zoom-n')?.textContent ?? '';

  it('zooms in and out, and fits the whole map again', () => {
    render(<DungeonsTab ruleset="2014" />);
    expect(zoom()).toBe('1.0×');
    fireEvent.keyDown(window, { key: '+' });
    expect(zoom()).not.toBe('1.0×');
    fireEvent.keyDown(window, { key: '0' });
    expect(zoom()).toBe('1.0×');
  });

  it('takes = and - as well, the keys those two actually live on', () => {
    render(<DungeonsTab ruleset="2014" />);
    fireEvent.keyDown(window, { key: '=' });
    const inned = zoom();
    expect(inned).not.toBe('1.0×');
    fireEvent.keyDown(window, { key: '-' });
    expect(zoom()).not.toBe(inned);
  });

  it('pans with WASD once there is somewhere to pan to', () => {
    render(<DungeonsTab ruleset="2014" />);
    // Fitted, the camera has nowhere to go - the clamp holds it centred,
    // which is right and is why this zooms in first.
    fireEvent.keyDown(window, { key: '+' });
    fireEvent.keyDown(window, { key: '+' });
    const before = (document.querySelector('.dmap') as SVGSVGElement).getAttribute('viewBox');
    fireEvent.keyDown(window, { key: 'd' });
    expect((document.querySelector('.dmap') as SVGSVGElement).getAttribute('viewBox')).not.toBe(before);
  });

  it('leaves the keys alone while a name is being typed', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    // A W in "the sword cellar" must not slide the map sideways.
    await user.type(screen.getByLabelText(/name this dungeon/i), 'wasd+');
    expect(zoom()).toBe('1.0×');
    expect(screen.getByLabelText(/name this dungeon/i)).toHaveValue('wasd+');
  });
});

describe('§178: more than one floor', () => {
  const stairs = () => squaresIn('[data-kind=stairs]');

  it('adds one laid out and joined, draws on it, and takes it off again', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    expect(screen.queryByRole('group', { name: 'Floor' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Add a floor' }));
    expect(screen.getByRole('button', { name: 'Floor 2' })).toHaveAttribute('aria-pressed', 'true');
    expect(stairs()).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Pillar' }));
    giveMapABox();
    fireEvent.pointerDown(mapSvg(), { clientX: 55, clientY: 45 });
    fireEvent.pointerUp(mapSvg());
    expect(document.querySelector('.dmap-t-pillar')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Floor 1' }));
    expect(document.querySelector('.dmap-t-pillar')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Remove floor 2' }));
    await user.click(screen.getByRole('button', { name: 'Really remove' }));
    expect(screen.queryByRole('group', { name: 'Floor' })).toBeNull();
    expect(stairs()).toBe(0);
    // The pillar went with the floor it stood on.
    expect(screen.queryByRole('button', { name: /clear all/i })).not.toBeInTheDocument();
  });

  it('joins an empty floor with the stairs tool, and keeps both when saved', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: 'Add an empty floor' }));
    await user.click(screen.getByRole('button', { name: 'Floor stairs' }));
    giveMapABox();
    fireEvent.pointerDown(mapSvg(), { clientX: 55, clientY: 45 });
    fireEvent.pointerUp(mapSvg());
    await user.type(screen.getByLabelText(/name/i), 'Tower');
    await user.click(screen.getByRole('button', { name: /^save/i }));
    const { layout } = JSON.parse(localStorage.getItem('dnd-forge:dungeons:v1')!).dungeons[0].map;
    expect(layout).toMatchObject({ storeys: 2, flights: [{ x: 5, y: 4 }] });
  });
});

describe('a map from another tool (§219)', () => {
  const dd2vtt = (body: unknown) => {
    const file = new File([JSON.stringify(body)], 'crypt.dd2vtt');
    // jsdom has no File.text.
    file.text = async () => JSON.stringify(body);
    return file;
  };
  const choose = (file: File) => fireEvent.change(screen.getByLabelText('Choose a map picture'), { target: { files: [file] } });
  const crypt = {
    resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 20, y: 15 } },
    line_of_sight: [[{ x: 5, y: 0 }, { x: 5, y: 10 }]],
    portals: [{ bounds: [{ x: 5, y: 3 }, { x: 5, y: 4 }], closed: true }],
    lights: [{ position: { x: 2.5, y: 2.5 }, range: 4 }],
  };

  it('lays its walls, doors and lights, and one undo takes them all back', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    choose(dd2vtt(crypt));
    expect(await screen.findByText(/Brought in 45 feet of wall, 1 door and 1 light\./)).toBeInTheDocument();
    expect(document.querySelectorAll('.dmap-edge').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.dmap-gate')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /remove lights/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(document.querySelector('.dmap-gate, .dmap-edge')).toBeNull();
    expect(screen.queryByRole('button', { name: /remove lights/i })).toBeNull();
  });

  it('says so when it cannot be read, and changes nothing', async () => {
    render(<DungeonsTab ruleset="2014" />);
    choose(dd2vtt({ hello: 1 }));
    expect(await screen.findByText(/not a Universal VTT map/)).toBeInTheDocument();
    expect(document.querySelector('.dmap-edge')).toBeNull();
  });

  it('draws a thin wall with one drag, and a door with the same again', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    await user.click(screen.getByRole('button', { name: 'Thin wall' }));
    giveMapABox();
    const drag = () => {
      fireEvent.pointerDown(mapSvg(), { clientX: 45, clientY: 45 });
      fireEvent.pointerMove(mapSvg(), { clientX: 55, clientY: 45 });
      fireEvent.pointerUp(mapSvg(), { clientX: 55, clientY: 45 });
    };
    drag();
    expect(document.querySelectorAll('.dmap-edge')).toHaveLength(1);
    drag();
    expect(document.querySelector('.dmap-edge')).toBeNull();
    expect(document.querySelectorAll('.dmap-gate')).toHaveLength(1);
  });
});

describe('a TaleSpire slab (§222)', () => {
  const floor = '0000000000000000000000000000f100';
  const door = '0000000000000000000000000000d000';
  const slab = () =>
    slabText([
      ...Array.from({ length: 24 }, (_, i) => ({ id: floor, x: i % 6, y: 0, z: Math.floor(i / 6), turn: 0 })),
      { id: door, x: 2.75, y: 0.5, z: 1, turn: 6 },
    ]);
  const index = {
    Tiles: [{ Id: floor, Name: 'Stone Floor', ColliderBoundsBound: { m_Center: {}, m_Extent: { x: 0.5, y: 0.25, z: 0.5 } } }],
    Props: [{ Id: door, Name: 'Oak Door', ColliderBoundsBound: { m_Center: { x: 0, y: 1, z: 0 }, m_Extent: { x: 0.5, y: 1, z: 0.1 } } }],
  };

  it('is laid on the floor in one step, and undone in one', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    fireEvent.change(screen.getByLabelText('TaleSpire slab text'), { target: { value: await slab() } });
    await user.click(screen.getByRole('button', { name: 'Bring it in' }));
    expect(await screen.findByText(/Brought in 24 squares of ground\./)).toBeInTheDocument();
    expect(screen.getByLabelText('TaleSpire slab text')).toHaveValue('');
    await user.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(screen.getByRole('button', { name: /↶ Undo/ })).toBeDisabled();
  });

  it('brings doors once it has been shown an index.json', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    const file = new File(['x'], 'index.json');
    file.text = async () => JSON.stringify(index);
    fireEvent.change(screen.getByLabelText('Choose TaleSpire index files'), { target: { files: [file] } });
    expect(await screen.findByText(/^2 TaleSpire pieces known/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('TaleSpire slab text'), { target: { value: await slab() } });
    await user.click(screen.getByRole('button', { name: 'Bring it in' }));
    expect(await screen.findByText(/24 squares on 1 floor, with 1 door and 0 lights\./)).toBeInTheDocument();
    expect(document.querySelectorAll('.dmap-gate')).toHaveLength(1);
  });

  it('§272: copies the map as a slab, once it knows what there is to build with', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    render(<DungeonsTab ruleset="2014" />);
    const send = screen.getByRole('button', { name: 'Copy this map as a slab' });
    await user.click(send);
    expect(await screen.findByText(/^Choose TaleSpire's index.json first/)).toBeInTheDocument();
    const file = new File(['x'], 'index.json');
    file.text = async () => JSON.stringify(index);
    fireEvent.change(screen.getByLabelText('Choose TaleSpire index files'), { target: { files: [file] } });
    await screen.findByText(/^2 TaleSpire pieces known/);
    await user.click(send);
    expect(await screen.findByText(/^Made a slab of .* nothing that fits for .*walls.* The slab is copied\./)).toBeInTheDocument();
    const text = writeText.mock.calls[0][0];
    expect(text).toMatch(/^```H4sI[\w+/=]+```$/);
    expect((await readSlab(text))!.some((piece) => piece.id === floor)).toBe(true);
    // It is also there to select, for a browser that will not copy.
    expect(screen.getByLabelText('Text of the slab')).toHaveValue(text);
    writeText.mockRejectedValueOnce(new Error('no'));
    await user.click(screen.getByRole('button', { name: 'Copy the slab' }));
    expect(await screen.findByText(/^This browser would not copy it/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /↶ Undo/ })).toBeDisabled();
    // Another map, and the slab of the old one is put away.
    await user.click(screen.getByRole('button', { name: 'Another one' }));
    expect(screen.queryByLabelText('Text of the slab')).toBeNull();
  });

  it('§271: puts the parts of a bigger build side by side, or where they are told', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    const box = screen.getByLabelText('TaleSpire slab text');
    fireEvent.change(box, { target: { value: await slab() } });
    await user.click(screen.getByRole('button', { name: 'Add as one part of a bigger build' }));
    expect(await screen.findByText('Part 1, 6 by 4')).toBeInTheDocument();
    expect(box).toHaveValue('');
    // Two more at once, with a new line between them.
    fireEvent.change(box, { target: { value: `${await slab()}\n\n${await slab()}` } });
    await user.click(screen.getByRole('button', { name: 'Add as one part of a bigger build' }));
    expect(await screen.findByRole('img', { name: '3 parts, 18 by 4 squares in all' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Part 3, squares across'), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText('Part 3, squares down'), { target: { value: '4' } });
    expect(screen.getByRole('img', { name: '3 parts, 12 by 8 squares in all' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bring them in' }));
    expect(await screen.findByText(/Brought in 72 squares of ground.*wrong place, press Undo/)).toBeInTheDocument();
    // One step back for all of them, and the list is still there to be put right.
    await user.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(screen.getByRole('button', { name: /↶ Undo/ })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Take out part 3' }));
    await user.click(screen.getByRole('button', { name: 'Bring them in' }));
    expect(await screen.findByText(/Brought in 48 squares of ground/)).toBeInTheDocument();
  });

  it('§271: says which of several is not a slab, and adds none', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    const good = await slab();
    fireEvent.change(screen.getByLabelText('TaleSpire slab text'), { target: { value: `${good}\n${good.slice(0, 40)}` } });
    await user.click(screen.getByRole('button', { name: 'Bring it in' }));
    expect(await screen.findByText(/^Slab 2 of those is not a TaleSpire slab/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /↶ Undo/ })).toBeDisabled();
  });

  it('§223: says what a board link is', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    fireEvent.change(screen.getByLabelText('TaleSpire slab text'), { target: { value: 'talespire://published-board/abc' } });
    await user.click(screen.getByRole('button', { name: 'Bring it in' }));
    expect(await screen.findByText(/link to a board, and only TaleSpire can open one/)).toBeInTheDocument();
  });

  it('turns down other text and changes nothing', async () => {
    const user = userEvent.setup();
    render(<DungeonsTab ruleset="2014" />);
    fireEvent.change(screen.getByLabelText('TaleSpire slab text'), { target: { value: 'hello there' } });
    await user.click(screen.getByRole('button', { name: 'Bring it in' }));
    expect(await screen.findByText(/not a TaleSpire slab/)).toBeInTheDocument();
    expect(screen.getByLabelText('TaleSpire slab text')).toHaveValue('hello there');
    expect(screen.getByRole('button', { name: /↶ Undo/ })).toBeDisabled();
  });
});
