import { describe, expect, it } from 'vitest';
import { makeSealer } from './whisper';
import { isTalk } from './tableTalk';

/** §181. */
describe('a sealed whisper', () => {
  const secret = { t: 'ask-chat', from: 'a', text: 'I pocket the ring 💍', whisper: true };

  it('opens for the one it was sealed to and nobody else', async () => {
    const [wren, dm, odo] = [makeSealer(), makeSealer(), makeSealer()];
    const sealed = await wren.seal((await dm.key())!, secret);
    expect(isTalk(sealed)).toBe(true);
    expect(JSON.stringify(sealed)).not.toContain('ring');
    expect(await dm.open(sealed)).toEqual(secret);
    expect(await odo.open(sealed)).toBeNull();
    // Nor by saying it was his all along.
    expect(await odo.open({ ...sealed, to: (await odo.key())! })).toBeNull();
  });

  it('does not open once somebody has touched it', async () => {
    const [wren, dm, odo] = [makeSealer(), makeSealer(), makeSealer()];
    const sealed = await wren.seal((await dm.key())!, secret);
    const box = (sealed.box[0] === 'A' ? 'B' : 'A') + sealed.box.slice(1);
    expect(await dm.open({ ...sealed, box })).toBeNull();
    expect(await dm.open({ ...sealed, key: (await odo.key())! })).toBeNull();
  });

  it('is never the same twice, and says little by its length', async () => {
    const [wren, dm] = [makeSealer(), makeSealer()];
    const to = (await dm.key())!;
    const [one, two, longer] = await Promise.all([
      wren.seal(to, secret),
      wren.seal(to, secret),
      wren.seal(to, { ...secret, text: 'x'.repeat(200) }),
    ]);
    expect(one.box).not.toBe(two.box);
    expect(longer.box).toHaveLength((await wren.seal(to, { ...secret, text: 'x' })).box.length);
  });

  it('fits the longest thing anybody can type', async () => {
    const [wren, dm] = [makeSealer(), makeSealer()];
    const sealed = await wren.seal((await dm.key())!, { ...secret, text: '語'.repeat(300) });
    expect(isTalk(sealed)).toBe(true);
  });

  it('is not to be had without crypto.subtle', async () => {
    // Passing undefined would only ask for the default.
    const bare = makeSealer(null as unknown as SubtleCrypto);
    expect(await bare.key()).toBeNull();
    await expect(bare.seal('x', secret)).rejects.toThrow();
  });

  it('refuses frames that are not one', async () => {
    const [wren, dm] = [makeSealer(), makeSealer()];
    const sealed = await wren.seal((await dm.key())!, secret);
    for (const bad of [
      { ...sealed, to: 'me' },
      { ...sealed, iv: 'AAAA' },
      { ...sealed, box: 'not base64!' },
      { ...sealed, box: 'A'.repeat(8001) },
      { t: 'key', from: null, key: 'short' },
      { t: 'key', key: sealed.key },
    ]) expect(isTalk(bad)).toBe(false);
  });
});
