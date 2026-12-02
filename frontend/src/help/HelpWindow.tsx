import { useUIStore } from '../store/uiStore';
import DialogBase from '../components/dialogs/DialogBase';
import { HELP_TOPICS, helpTopic } from './helpTopics';
import { exampleTitle } from './examplesIndex';
import * as cmd from '../commands';

const GROUPS = ['General', 'Basic Process', 'Advanced Transfer', 'Advanced Process', 'Animate and Draw'] as const;

/** Help (F1): topics on the left, the chosen topic on the right. */
export default function HelpWindow() {
  const topicId = useUIStore(s => s.helpTopic);
  const openHelp = useUIStore(s => s.openHelp);
  const closeHelp = useUIStore(s => s.closeHelp);
  if (!topicId) return null;
  const topic = helpTopic(topicId);

  return (
    <DialogBase title={`Help — ${topic.title}`} onClose={closeHelp} onOk={closeHelp} width={760} helpTopic={null} closeOnly>
      <div style={{ display: 'flex', gap: 8, height: 420 }}>
        <nav aria-label="Help topics" style={{ width: 190, overflowY: 'auto', border: '1px solid #999', background: 'white', fontSize: 11 }}>
          {GROUPS.map(g => (
            <div key={g}>
              <div style={{ fontWeight: 'bold', padding: '4px 6px 2px', color: '#333' }}>{g}</div>
              {HELP_TOPICS.filter(t => t.group === g).map(t => (
                <button key={t.id} type="button" onClick={() => openHelp(t.id)} aria-current={t.id === topic.id ? 'page' : undefined}
                  style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', cursor: 'pointer', fontSize: 11,
                    padding: '1px 14px', background: t.id === topic.id ? '#000080' : 'none', color: t.id === topic.id ? 'white' : '#000' }}>
                  {t.title}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <article aria-label={topic.title} style={{ flex: 1, overflowY: 'auto', border: '1px solid #999', background: 'white', padding: '6px 12px', fontSize: 12, lineHeight: 1.45 }}>
          <h2 style={{ fontSize: 15, margin: '2px 0 6px' }}>{topic.title}</h2>
          {topic.text.map((p, i) => <p key={i} style={{ margin: '0 0 8px' }}>{p}</p>)}
          {topic.fields && (
            <table style={{ borderCollapse: 'collapse', width: '100%', margin: '4px 0 8px' }}>
              <tbody>
                {topic.fields.map(([f, d]) => (
                  <tr key={f}>
                    <th style={{ textAlign: 'left', verticalAlign: 'top', padding: '3px 8px 3px 0', whiteSpace: 'nowrap', borderTop: '1px solid #e2e2e2' }}>{f}</th>
                    <td style={{ padding: '3px 0', borderTop: '1px solid #e2e2e2' }}>{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {topic.examples && (
            <p style={{ margin: '6px 0 0' }}>
              <b>Example{topic.examples.length > 1 ? 's' : ''}: </b>
              {topic.examples.map((f, i) => (
                <span key={f}>{i > 0 && ', '}
                  <button type="button" className="report-link" style={{ fontSize: 12 }}
                    onClick={() => { closeHelp(); cmd.openExample(f); }}>{exampleTitle(f)}</button>
                </span>
              ))}
            </p>
          )}
        </article>
      </div>
    </DialogBase>
  );
}
