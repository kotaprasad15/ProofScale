import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from 'react-aria-components';

/**
 * Accessible modal dialog: focus is trapped, Escape closes, focus returns to the
 * trigger. Built on react-aria-components.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  actions,
  wide,
  role = 'dialog',
  dismissable = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
  role?: 'dialog' | 'alertdialog';
  dismissable?: boolean;
}) {
  return (
    <ModalOverlay
      className="dialog-overlay"
      isOpen={open}
      isDismissable={dismissable}
      onOpenChange={isOpen => {
        if (!isOpen) onClose();
      }}
    >
      <Modal className={`dialog${wide ? ' dialog--wide' : ''}`}>
        <AriaDialog className="dialog__inner" role={role}>
          <div className="dialog__head">
            <div>
              <Heading slot="title">{title}</Heading>
              {description && <p>{description}</p>}
            </div>
            <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
          {children}
          {actions && <div className="dialog__actions">{actions}</div>}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
