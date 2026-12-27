// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadFaces, miniKey, setFace } from '../faces';
import { pictureOf } from '../mapArt';
import { packMini, readMini } from '../miniModel';
import { resetForTests, webStorageAdapter } from '../persist';
import { MiniFile } from './MiniFile';

const openMini = vi.hoisted(() => vi.fn());
// There is no WebGL here to open or draw one with. `miniFile.test.ts` opens real ones.
vi.mock('../miniFile', () => ({
  importMini: openMini, drawSourceModel: async () => null, drawMini: () => 'data:image/jpeg;base64,LOOK',
}));

const post = (colours: number[]) =>
  packMini({ at: new Float32Array([0, 0, 0, 1, 0, 0, 0, 4, 2]), index: new Uint16Array([0, 1, 2]), rgb: new Uint8Array(colours) });
const plain = post([9, 9, 9, 9, 9, 9, 9, 9, 9]);
const painted = post([9, 9, 9, 9, 9, 9, 200, 9, 9]);
const kept = (id = miniKey('goblin')) => pictureOf(loadFaces()[id]);
const choose = (name: string) =>
  fireEvent.change(screen.getByLabelText('Choose a mini for Goblin'), {
    target: { files: [Object.assign(new File(['x'], name), { arrayBuffer: async () => new ArrayBuffer(1) })] },
  });

beforeEach(() => {
  localStorage.clear();
  resetForTests(webStorageAdapter(localStorage));
  openMini.mockReset();
});

describe('choosing a miniature (§274)', () => {
  it('keeps what the file came to, and shows it', async () => {
    openMini.mockResolvedValue({ compact: painted });
    const { container } = render(<MiniFile id="goblin" name="Goblin" every />);
    expect(screen.queryByRole('button', { name: 'Turn' })).toBeNull();
    choose('goblin.glb');
    await screen.findByRole('button', { name: 'Replace mini' });
    expect(openMini).toHaveBeenCalledWith('goblin.glb', expect.any(ArrayBuffer));
    expect(kept()).toBe(painted);
    await waitFor(() => expect(container.querySelector('img')?.src).toContain('LOOK'));
    // It has colours of its own, so none is asked for.
    expect(screen.queryByLabelText(/Colour of/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Use as picture' }));
    expect(kept('goblin')).toContain('LOOK');
    fireEvent.click(screen.getByRole('button', { name: 'Remove mini' }));
    expect(Object.keys(loadFaces())).toEqual(['goblin']);
  });

  it('says what was wrong with a file, and keeps the one it had', async () => {
    setFace(miniKey('goblin'), plain);
    openMini.mockRejectedValue(new Error('There is no shape in that file.'));
    const { container } = render(<MiniFile id="goblin" name="Goblin" every />);
    await waitFor(() => expect(container.querySelector('img')).not.toBeNull());
    choose('empty.stl');
    expect((await screen.findByRole('alert')).textContent).toBe('There is no shape in that file.');
    expect(kept()).toBe(plain);
  });

  it('turns it, tips it, and paints one that came bare', () => {
    setFace(miniKey('goblin'), plain);
    render(<MiniFile id="goblin" name="Goblin" />);
    const top = () => [...readMini(kept()!)!.at.subarray(6)];
    const before = top();
    fireEvent.click(screen.getByRole('button', { name: 'Turn' }));
    const turned = top();
    expect(turned).not.toEqual(before);
    fireEvent.click(screen.getByRole('button', { name: 'Tip' }));
    expect(top()).not.toEqual(turned);
    const colour = screen.getByLabelText<HTMLInputElement>("Colour of Goblin's mini");
    expect(colour.value).toBe('#090909');
    // Every shade passed over on the way is not a choice.
    fireEvent.input(colour, { target: { value: '#112233' } });
    expect(readMini(kept()!)!.rgb[0]).toBe(9);
    colour.dispatchEvent(new Event('change', { bubbles: true }));
    expect([...readMini(kept()!)!.rgb.subarray(0, 3)]).toEqual([0x11, 0x22, 0x33]);
    // One character's face is chosen on their own sheet.
    expect(screen.queryByRole('button', { name: 'Use as picture' })).toBeNull();
  });
});
