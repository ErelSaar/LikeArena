import { useState } from 'react';
import DialogBase from './DialogBase';
import { EXAMPLES } from '../../help/examplesIndex';
import * as cmd from '../../commands';

/** File > Examples: models of the course booklet exercises (Arena's example models / SMARTs). */
export default function ExamplesDialog({ onClose }: { onClose: () => void }) {
  const [file, setFile] = useState(EXAMPLES[0]?.file ?? '');
  const open = (f: string) => { onClose(); cmd.openExample(f); };

  return (
    <DialogBase title="Examples" onClose={onClose} onOk={() => open(file)} width={620} helpTopic="index">
      <div style={{ fontSize: 11, marginBottom: 6 }}>
        Models of the course booklet exercises, with the booklet's data. Open one, run it (F5) and compare the
        report with the questions of the exercise. The example opens as a new, unsaved model.
      </div>
      <div role="listbox" aria-label="Example models"
        style={{ border: '1px solid #999', background: 'white', maxHeight: 330, overflowY: 'auto' }}>
        {EXAMPLES.map(e => (
          <div key={e.file} role="option" aria-selected={e.file === file} tabIndex={0}
            onClick={() => setFile(e.file)} onDoubleClick={() => open(e.file)}
            onKeyDown={k => { if (k.key === ' ') { k.preventDefault(); setFile(e.file); } }}
            style={{ padding: '4px 8px', cursor: 'pointer', borderBottom: '1px solid #eee',
              background: e.file === file ? '#000080' : undefined, color: e.file === file ? 'white' : undefined }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
              <b>{e.title}</b>
              <span dir="rtl" lang="he">{e.booklet}</span>
            </div>
            <div style={{ fontSize: 10, opacity: 0.85 }}>{e.topics.join(' · ')}</div>
          </div>
        ))}
      </div>
    </DialogBase>
  );
}
