// src/app/(app)/admin/edit/[id]/sections/CharlotteSection.tsx
'use client';

import type { EditUserFormData, InputChangeHandler } from './edit-user-form-helpers';

interface CharlotteSectionProps {
  projectId: string;
  formData: Pick<EditUserFormData, 'charlotteTenantId'>;
  handleInputChange: InputChangeHandler;
  isSubmitting: boolean;
}

// Zuordnung in beide Richtungen: hier die Bot-ID von Charlotte, im Charlotte-Bot die ID dieses Projekts.
export default function CharlotteSection({ projectId, formData, handleInputChange, isSubmitting }: CharlotteSectionProps) {
  return (
    <fieldset className="mt-8">
      <legend className="dp-section-title">Charlotte-Chatbot</legend>
      <div>
        <label className="dp-label" htmlFor="charlotteTenantId">Charlotte-Bot-ID</label>
        <input
          id="charlotteTenantId"
          type="text"
          name="charlotteTenantId"
          value={formData.charlotteTenantId}
          onChange={handleInputChange}
          placeholder="z. B. ag-consulting"
          className="dp-field mt-1"
          spellCheck={false}
          autoComplete="off"
          disabled={isSubmitting}
        />
        <p className="mt-1 text-xs text-muted">
          Steht im Charlotte-Dashboard beim Bot. Die Daten erscheinen erst, wenn dort unter „Einbindung → DataPeak-Dashboard“
          auch diese Projekt-ID eingetragen ist: <code className="select-all">{projectId}</code>. Leeren entfernt die Anbindung
          und löscht gespeicherte Fragen sofort.
        </p>
      </div>
    </fieldset>
  );
}
