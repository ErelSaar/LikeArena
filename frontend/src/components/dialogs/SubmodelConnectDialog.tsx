import { useState } from 'react';
import DialogBase from './DialogBase';
import { useModelStore } from '../../store/modelStore';
import { useUIStore } from '../../store/uiStore';
import { descendants, levelPath } from '../../modules/submodels';
import { entriesOf, exitsOf } from '../../modules/exits';
import type { ArenaModel, ArenaNode } from '../../modules/types';

// A connection drawn to or from a Submodel's shape: Arena connects through the
// submodel's entry / exit points; here the dialog asks which module inside is meant,
// and the connection is made to that module (it shows inside as a To / From marker).

interface Choice { node: string; handle: string; label: string }

function where(model: ArenaModel, n: ArenaNode): string {
  return levelPath(model, n.submodel ?? null).map(p => p.config.name).join(' › ');
}

function exitChoices(model: ArenaModel, sub: string): Choice[] {
  const used = new Set(model.edges.map(e => `${e.source}:${e.sourceHandle}`));
  const inside = descendants(model, sub);
  return model.nodes.filter(n => inside.has(n.id)).flatMap(n => {
    const exits = exitsOf(n);
    return exits.filter(x => !used.has(`${n.id}:${x.id}`)).map(x => ({
      node: n.id, handle: x.id,
      label: `${n.config.name}${exits.length > 1 ? ` — exit ${x.label}` : ''}  (${where(model, n)})`,
    }));
  });
}

function entryChoices(model: ArenaModel, sub: string): Choice[] {
  const inside = descendants(model, sub);
  return model.nodes.filter(n => inside.has(n.id)).flatMap(n => {
    const entries = entriesOf(n);
    return entries.map(x => ({
      node: n.id, handle: x.id,
      label: `${n.config.name}${entries.length > 1 ? ` — entry ${x.label}` : ''}  (${where(model, n)})`,
    }));
  });
}

export default function SubmodelConnectDialog() {
  const request = useUIStore(s => s.submodelConnect);
  if (!request) return null;
  return <ConnectDialog key={`${request.source}>${request.target}`} />;
}

function ConnectDialog() {
  const request = useUIStore(s => s.submodelConnect)!;
  const close = () => useUIStore.getState().setSubmodelConnect(null);
  const model = useModelStore(s => s.model);
  const byId = (id: string) => model.nodes.find(n => n.id === id);
  const src = byId(request.source), tgt = byId(request.target);
  const fromSub = src?.type === 'Submodel', toSub = tgt?.type === 'Submodel';
  const exits = fromSub ? exitChoices(model, src!.id) : [];
  const entries = toSub ? entryChoices(model, tgt!.id) : [];
  const [exitIx, setExitIx] = useState(0);
  const [entryIx, setEntryIx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  if (!src || !tgt) return null;

  const missing = (fromSub && !exits.length) ? `${src.config.name} has no module with a free exit point.`
    : (toSub && !entries.length) ? `${tgt.config.name} has no module with an entry point.` : null;

  const ok = () => {
    if (missing) { close(); return; }
    const from = fromSub ? exits[exitIx] : { node: src.id, handle: request.sourceHandle };
    const to = toSub ? entries[entryIx] : { node: tgt.id, handle: request.targetHandle };
    const problem = useModelStore.getState().addEdge({ source: from.node, sourceHandle: from.handle, target: to.node, targetHandle: to.handle });
    if (problem) { setError(problem); return; }
    const name = (id: string) => byId(id)?.config.name ?? '';
    useUIStore.getState().setStatusMessage(`Connected ${name(from.node)} to ${name(to.node)}.`);
    close();
  };

  return (
    <DialogBase title="Connect through a Submodel" onClose={close} onOk={ok} width={440} helpTopic="Submodel">
      <div style={{ fontSize: 11, display: 'grid', gap: 8 }}>
        {missing && <div role="alert" style={{ color: '#c00' }}>{missing}</div>}
        {fromSub && exits.length > 0 && (
          <label style={{ display: 'grid', gap: 2 }}>
            <span>From which module in <b>{src.config.name}</b>?</span>
            <select aria-label="From module" className="field-input" value={exitIx} onChange={e => setExitIx(Number(e.target.value))}>
              {exits.map((c, i) => <option key={`${c.node}:${c.handle}`} value={i}>{c.label}</option>)}
            </select>
          </label>
        )}
        {toSub && entries.length > 0 && (
          <label style={{ display: 'grid', gap: 2 }}>
            <span>To which module in <b>{tgt.config.name}</b>?</span>
            <select aria-label="To module" className="field-input" value={entryIx} onChange={e => setEntryIx(Number(e.target.value))}>
              {entries.map((c, i) => <option key={`${c.node}:${c.handle}`} value={i}>{c.label}</option>)}
            </select>
          </label>
        )}
        {error && <div role="alert" style={{ color: '#c00' }}>{error}</div>}
      </div>
    </DialogBase>
  );
}
