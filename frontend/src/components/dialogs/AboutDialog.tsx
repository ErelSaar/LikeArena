import DialogBase from './DialogBase';

interface Props { onClose: () => void; }

export default function AboutDialog({ onClose }: Props) {
  return (
    <DialogBase title="About LikeArena" onClose={onClose} onOk={onClose} width={400}>
      <div style={{ textAlign: 'center', padding: '10px 0' }}>
        <div style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 6 }}>LikeArena</div>
        <div style={{ fontSize: 11, marginBottom: 4 }}>Arena-Style Discrete-Event Simulation</div>
        <div style={{ fontSize: 11, color: '#666', marginBottom: 10 }}>Version 1.0.0</div>
        <div style={{ fontSize: 11, lineHeight: '160%', maxWidth: 300, margin: '0 auto', textAlign: 'left' }}>
          LikeArena is an open-source browser-based simulation environment inspired by
          Rockwell Automation Arena. It is designed to help Industrial Engineering students
          learn discrete-event simulation concepts using a familiar modeling workflow.
        </div>
        <div style={{ marginTop: 10, fontSize: 10, color: '#888' }}>
          Not affiliated with Rockwell Automation or Arena software.
        </div>
      </div>
    </DialogBase>
  );
}
