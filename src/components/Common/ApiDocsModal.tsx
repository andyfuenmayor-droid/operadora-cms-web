import React from 'react';
import { ApiDocsTab } from '../Settings/ApiDocsTab';
import { Code2 } from 'lucide-react';
import { ModalDrawer } from './ModalDrawer';

interface ApiDocsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ApiDocsModal: React.FC<ApiDocsModalProps> = ({ isOpen, onClose }) => {
  return (
    <ModalDrawer
      isOpen={isOpen}
      onClose={onClose}
      title="Conexión de Apps Externas & API de Pagos"
      subtitle="Los pagos recibidos a través de esta API ingresan directamente a la Pizarra de Confirmaciones para su verificación."
      icon={<Code2 className="w-4 h-4" strokeWidth={1.75} />}
      size="xl"
    >
      <ApiDocsTab onClose={onClose} />
    </ModalDrawer>
  );
};
