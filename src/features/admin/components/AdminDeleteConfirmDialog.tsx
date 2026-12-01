import { AlertDialog } from '@/components/ui/AlertDialog';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { TEST_IDS } from '@/shared/testids';

interface AdminDeleteConfirmDialogProps {
  pendingDeleteId: string | null;
  isDeleting: boolean;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}

export function AdminDeleteConfirmDialog({
  pendingDeleteId,
  isDeleting,
  onDelete,
  onClose,
}: AdminDeleteConfirmDialogProps) {
  async function confirmDelete() {
    if (pendingDeleteId === null || isDeleting) return;

    try {
      await onDelete(pendingDeleteId);
    } catch {
      // The controller reports the mutation error.
    } finally {
      onClose();
    }
  }

  return (
    <AlertDialog
      open={pendingDeleteId !== null}
      title={VI_MESSAGES.admin.deleteConfirmTitle}
      description={VI_MESSAGES.admin.deleteConfirmBody}
      confirmLabel={VI_MESSAGES.common.delete}
      isConfirming={isDeleting}
      dismissible={!isDeleting}
      confirmTestId={TEST_IDS.admin.deleteConfirm}
      cancelTestId={TEST_IDS.admin.deleteCancel}
      onConfirm={confirmDelete}
      onCancel={onClose}
    />
  );
}
