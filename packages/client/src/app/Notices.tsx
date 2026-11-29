/**
 * Short messages for the viewer, such as a world opened elsewhere or a world moved to the trash, each with an
 * optional action, such as Undo. They stay until dismissed or until their time is up.
 */
import { useCallback, useState } from 'react';

export interface Notice {
  id: number;
  text: string;
  kind?: 'info' | 'error';
  action?: { label: string; run: () => void };
}

let counter = 0;

export function useNotices() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const dismiss = useCallback((id: number) => setNotices((now) => now.filter((notice) => notice.id !== id)), []);
  const notify = useCallback(
    (text: string, options: Omit<Notice, 'id' | 'text'> & { seconds?: number } = {}) => {
      const id = ++counter;
      const { seconds = 8, ...rest } = options;
      setNotices((now) => [...now, { id, text, ...rest }]);
      setTimeout(() => dismiss(id), seconds * 1000);
      return id;
    },
    [dismiss],
  );
  return { notices, notify, dismiss };
}

export function Notices({ notices, dismiss }: { notices: Notice[]; dismiss: (id: number) => void }) {
  if (notices.length === 0) return null;
  return (
    <ul className="notices" aria-live="polite">
      {notices.map((notice) => (
        <li key={notice.id} className={`notice ${notice.kind ?? 'info'}`}>
          <span>{notice.text}</span>
          {notice.action && (
            <button
              type="button"
              onClick={() => {
                notice.action!.run();
                dismiss(notice.id);
              }}
            >
              {notice.action.label}
            </button>
          )}
          <button type="button" className="dismiss" aria-label="Dismiss" onClick={() => dismiss(notice.id)}>
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}
