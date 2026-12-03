import type { Notice } from './Notices.tsx';

/** Shows a notice; answers its ID. */
export type Notify = (text: string, options?: Omit<Notice, 'id' | 'text'> & { seconds?: number }) => number;
