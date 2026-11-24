import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import type { ModuleConfig } from '../modules/types';

import CreateDialog from './dialogs/CreateDialog';
import DisposeDialog from './dialogs/DisposeDialog';
import ProcessDialog from './dialogs/ProcessDialog';
import DecideDialog from './dialogs/DecideDialog';
import BatchDialog from './dialogs/BatchDialog';
import SeparateDialog from './dialogs/SeparateDialog';
import AssignDialog from './dialogs/AssignDialog';
import RecordDialog from './dialogs/RecordDialog';
import RunSetupDialog from './dialogs/RunSetupDialog';
import AboutDialog from './dialogs/AboutDialog';

export default function DialogManager() {
  const store = useModelStore();
  const ui = useUIStore();

  const { openDialog, openDialogNodeId } = ui;

  const node = openDialogNodeId ? store.model.nodes.find(n => n.id === openDialogNodeId) : null;
  const config = node?.config;

  const handleSave = (newConfig: ModuleConfig) => {
    if (openDialogNodeId) {
      store.updateNodeConfig(openDialogNodeId, newConfig);
    }
  };

  const resourceNames = store.model.dataModules.resources.map(r => r.name);
  const entityNames = store.model.dataModules.entities.map(e => e.name);

  if (!openDialog) return null;

  if (openDialog === 'RunSetup') {
    return (
      <RunSetupDialog
        runSetup={store.model.runSetup}
        metadata={store.model.metadata}
        onSave={(rs, meta) => { store.updateRunSetup(rs); store.updateMetadata(meta); }}
        onClose={ui.closeDialog}
      />
    );
  }

  if (openDialog === 'About') {
    return <AboutDialog onClose={ui.closeDialog} />;
  }

  if (!config || !node) return null;

  switch (openDialog) {
    case 'Create':
      return (
        <CreateDialog
          config={config as Parameters<typeof CreateDialog>[0]['config']}
          onSave={handleSave}
          onClose={ui.closeDialog}
        />
      );
    case 'Dispose':
      return (
        <DisposeDialog
          config={config as Parameters<typeof DisposeDialog>[0]['config']}
          onSave={handleSave}
          onClose={ui.closeDialog}
        />
      );
    case 'Process':
      return (
        <ProcessDialog
          config={config as Parameters<typeof ProcessDialog>[0]['config']}
          onSave={handleSave}
          onClose={ui.closeDialog}
          resourceNames={resourceNames}
        />
      );
    case 'Decide':
      return (
        <DecideDialog
          config={config as Parameters<typeof DecideDialog>[0]['config']}
          onSave={handleSave}
          onClose={ui.closeDialog}
        />
      );
    case 'Batch':
      return (
        <BatchDialog
          config={config as Parameters<typeof BatchDialog>[0]['config']}
          onSave={handleSave}
          onClose={ui.closeDialog}
          entityNames={entityNames}
        />
      );
    case 'Separate':
      return (
        <SeparateDialog
          config={config as Parameters<typeof SeparateDialog>[0]['config']}
          onSave={handleSave}
          onClose={ui.closeDialog}
        />
      );
    case 'Assign':
      return (
        <AssignDialog
          config={config as Parameters<typeof AssignDialog>[0]['config']}
          onSave={handleSave}
          onClose={ui.closeDialog}
        />
      );
    case 'Record':
      return (
        <RecordDialog
          config={config as Parameters<typeof RecordDialog>[0]['config']}
          onSave={handleSave}
          onClose={ui.closeDialog}
        />
      );
    default:
      return null;
  }
}
