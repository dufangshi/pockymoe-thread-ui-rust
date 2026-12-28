import { createContext, useContext } from 'react';

export interface AwaitingReader {
  /** The running turn waits for an answer (see RequestDock): it is not working. */
  waiting: boolean;
  /** The thread asks before it edits, and the dock shows the edit it asks about:
      an open one is not shown a second time in the transcript. */
  asksFirst: boolean;
  /** Timeline items the pending requests are about, by the harness's own ids. */
  items: readonly string[];
}
export const NOT_AWAITING: AwaitingReader = { waiting: false, asksFirst: false, items: [] };
export const AwaitingReaderContext = createContext(NOT_AWAITING);
export const useAwaitingReader = () => useContext(AwaitingReaderContext);
/** Whether a request is about this item; some items carry their turn's id in front. */
export const isAwaited = ({ items }: AwaitingReader, itemId: string) => items.some((id) => itemId === id || itemId.endsWith(`:${id}`));
