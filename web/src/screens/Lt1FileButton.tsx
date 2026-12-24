import { useRef, type ReactNode } from 'react';

/** A real button that opens the file picker, so it works from the keyboard too. */
export function FileButton({ label, name, accept, multiple, className, disabled, onFiles, children }: {
  label: string; name?: string; accept: string; multiple?: boolean; className: string; disabled?: boolean;
  onFiles: (files: File[]) => void; children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} disabled={disabled} aria-label={name} onClick={() => input.current?.click()}>{children ?? label}</button>
      <input ref={input} type="file" hidden accept={accept} multiple={multiple} data-pick={name ?? label}
        onChange={e => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) onFiles(files); }} />
    </>
  );
}
