import { useEffect, useState } from 'react';
import { dmKey, keepClient, keepRoom, lastKept, supportsKeep } from '../keep';
import type { KeptTable } from '../keep';
import { lastRelayUrl } from '../sync';
import type { RelayConfig } from '../sync';

export interface KeepTableActions {
  snapshot(): KeptTable;
  restore(relay: RelayConfig, key: string, table: KeptTable, savedAt: number | null, trouble?: string): void;
}

export function KeepTable({ relay, url, actions }: {
  relay: RelayConfig | null;
  url: string;
  actions: KeepTableActions;
}) {
  const [enabled, setEnabled] = useState(false);
  const [stamp, setStamp] = useState<number | null>(null);
  const [shown, setShown] = useState(false);
  const [pickingUp, setPickingUp] = useState(false);
  const [pickupUrl, setPickupUrl] = useState('');
  const [room, setRoom] = useState('');
  const [key, setKey] = useState('');
  const [pending, setPending] = useState<{ relay: RelayConfig; key: string; table: KeptTable; savedAt: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!relay) return;
    let current = true;
    void supportsKeep(relay.url).then((supported) => {
      if (!current || !supported) return;
      setEnabled(true);
      setStamp(lastKept(relay));
    });
    return () => { current = false; };
  }, [relay]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The relay could not be reached.');
    } finally {
      setBusy(false);
    }
  }

  const hidePickup = () => {
    setPickingUp(false);
    setPending(null);
    setKey('');
    setMessage('');
  };

  return (
    <div className="zone-row">
      {relay && enabled && (
        <>
          <button className="btn btn-sm" disabled={busy} onClick={() => void run(async () => {
            const client = keepClient(relay);
            const table = actions.snapshot();
            setStamp(await client.putTable(table));
            const left = await client.putPictures(table);
            if (left) setMessage(`Kept, but the relay did not take ${left} map picture${left > 1 ? 's' : ''}.`);
          })}>Keep this table on the server</button>
          {stamp && <p className="hint">Last kept {new Date(stamp).toLocaleString()}</p>}
          <button className="btn btn-sm" aria-expanded={shown} onClick={() => {
            if (!shown) dmKey(relay, true);
            setShown(!shown);
          }}>
            {shown ? 'Hide DM key' : 'Show DM key'}
          </button>
          {shown && (
            <div>
              <p className="hint">Keep this key private. It gives access to your saved table.</p>
              <input className="detail" aria-label="This room’s DM key" readOnly
                value={dmKey(relay) ?? ''} onFocus={(event) => event.currentTarget.select()} />
              <button className="btn btn-sm" disabled={busy} onClick={() => void run(async () => {
                await navigator.clipboard.writeText(dmKey(relay, true)!);
                setMessage('DM key copied.');
              })}>Copy DM key</button>
            </div>
          )}
        </>
      )}
      {!pickingUp && (
        <button className="btn btn-sm" disabled={busy} onClick={() => {
          setPickupUrl(relay?.url ?? (url.trim() || lastRelayUrl()));
          setPickingUp(true);
          setMessage('');
        }}>Pick up a kept table</button>
      )}
      {pickingUp && !pending && (
        <div>
          <label>Saved table relay URL <input className="detail"
            value={pickupUrl} onChange={(event) => setPickupUrl(event.target.value)} /></label>
          <label>Kept room code <input className="detail"
            value={room} onChange={(event) => setRoom(event.target.value)} /></label>
          <label>DM key <input className="detail" type="password" autoComplete="off"
            value={key} onChange={(event) => setKey(event.target.value)} /></label>
          <button className="btn btn-sm" disabled={busy || !keepRoom(room) || !pickupUrl.trim() || !key.trim()}
            onClick={() => void run(async () => {
              const target = { url: pickupUrl.trim(), room: keepRoom(room)! };
              if (!await supportsKeep(target.url)) throw new Error('This relay does not support keeping or could not be reached.');
              const secret = key.trim();
              const copy = await keepClient(target).getTable(secret);
              setPending({ relay: target, key: secret, ...copy });
            })}>Find kept table</button>
          <button className="btn btn-sm" disabled={busy} onClick={hidePickup}>Cancel</button>
        </div>
      )}
      {pending && (
        <div>
          <p role="alert">Picking up room {pending.relay.room} replaces the table, character roster and custom bestiary on this device.
            {pending.table.shelf && ' Its campaigns, saved dungeons and saved fights are added to yours, and its house rules are used.'}</p>
          <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void run(async () => {
            // First, so the map opens with its picture already here.
            const lacking = await keepClient(pending.relay).getPictures(pending.key, pending.table);
            hidePickup();
            actions.restore(pending.relay, pending.key, pending.table, pending.savedAt,
              lacking ? `${lacking} map picture${lacking > 1 ? 's' : ''} did not come down from the relay.` : undefined);
          })}>Replace this device’s table</button>
          <button className="btn btn-sm" disabled={busy} onClick={hidePickup}>Cancel</button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
