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
import SchemaDialog from './dialogs/SchemaDialog';
import NamedViewsDialog from './dialogs/NamedViewsDialog';
import FindDialog from './dialogs/FindDialog';
import InputAnalyzerDialog from './dialogs/InputAnalyzerDialog';
import ProcessAnalyzerDialog from './dialogs/ProcessAnalyzerDialog';
import ExamplesDialog from './dialogs/ExamplesDialog';
import { TRANSFER_SCHEMA } from '../modules/transferSchema';

export default function DialogManager() {
  const store = useModelStore();
  const ui = useUIStore();

  const { openDialog, openDialogNodeId } = ui;

  const node = openDialogNodeId ? store.model.nodes.find(n => n.id === openDialogNodeId) : null;
  const config = node?.config;

  /** Saves the dialog; returns false (dialog stays open) when the change is rejected. */
  const handleSave = (newConfig: ModuleConfig): boolean => {
    if (!openDialogNodeId) return false;
    const error = store.updateNodeConfig(openDialogNodeId, newConfig);
    if (error) {
      ui.showMessageBox({ title: 'Invalid Entry', message: error, buttons: ['OK'], icon: 'warning' });
      return false;
    }
    return true;
  };

  const resourceNames = store.model.dataModules.resources.map(r => r.name);
  const entityNames = store.model.dataModules.entities.map(e => e.name);

  if (!openDialog) return null;

  if (openDialog === 'RunSetup') {
    return (
      <RunSetupDialog
        runSetup={store.model.runSetup}
        metadata={store.model.metadata}
        onSave={(rs, meta) => store.updateRunSetupAndMetadata(rs, meta)}
        onClose={ui.closeDialog}
      />
    );
  }

  if (openDialog === 'Find') {
    return <FindDialog onClose={ui.closeDialog} />;
  }

  if (openDialog === 'ProcessAnalyzer') {
    return <ProcessAnalyzerDialog onClose={ui.closeDialog} />;
  }

  if (openDialog === 'InputAnalyzer') {
    return <InputAnalyzerDialog onClose={ui.closeDialog} />;
  }

  if (openDialog === 'Examples') {
    return <ExamplesDialog onClose={ui.closeDialog} />;
  }

  if (openDialog === 'NamedViews') {
    return <NamedViewsDialog onClose={ui.closeDialog} />;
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
      if (TRANSFER_SCHEMA[openDialog]) {
        return (
          <SchemaDialog key={node.id} type={openDialog} config={config} model={store.model}
            onSave={handleSave} onClose={ui.closeDialog} />
        );
      }
      return null;
  }
}
