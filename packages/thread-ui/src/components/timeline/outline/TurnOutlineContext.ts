import { createContext } from 'react';

/** The conversation's prompt list, for the turn arrows above the composer. */
export const TurnOutlineContext = createContext<{ open: () => void; expanded: boolean } | null>(null);
