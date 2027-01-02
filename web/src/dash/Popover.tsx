import { useEffect, useRef, type ReactNode } from 'react';

type TriggerProps = { onClick: () => void; 'aria-expanded': boolean };

/**
 * A panel hanging off a top-bar button. Closes on an outside click and on Escape: a menu that
 * only closes by clicking its button again traps people.
 */
export function Popover({
  open,
  onOpenChange,
  trigger,
  panelClassName,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: (props: TriggerProps) => ReactNode;
  panelClassName?: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) onOpenChange(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      onOpenChange(false);
      root.current?.querySelector('button')?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onOpenChange]);

  return (
    <div className="d-pop" ref={root}>
      {trigger({ onClick: () => onOpenChange(!open), 'aria-expanded': open })}
      {open && (
        <div className={['d-drop', panelClassName].filter(Boolean).join(' ')}>{children}</div>
      )}
    </div>
  );
}
