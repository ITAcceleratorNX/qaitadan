import { useId } from 'react';

export function DocumentPicker({
  file,
  signed = false,
  onChange,
}: {
  file?: File;
  signed?: boolean;
  onChange: (file: File | undefined) => void;
}) {
  const id = useId();
  const label = signed
    ? 'Подписанный PDF, до 5 МБ'
    : 'Файл PDF или DOCX, до 5 МБ';
  return (
    <label className="document-picker">
      <span className="field-label">{label}</span>
      <span className="document-picker-row">
        <input
          type="file"
          aria-label={label}
          aria-describedby={id}
          accept={signed ? '.pdf' : '.pdf,.docx'}
          onChange={(event) => {
            const chosen = event.currentTarget.files?.[0];
            if (chosen) onChange(chosen);
            event.currentTarget.value = '';
          }}
        />
        <span className="document-picker-button">Выбрать файл</span>
        <span className="document-picker-name" id={id} aria-live="polite">
          {file?.name ?? 'Файл не выбран'}
        </span>
      </span>
    </label>
  );
}
