import { createContext,useContext,useState,type Dispatch,type ReactNode,type SetStateAction } from 'react';
export interface IslandRun { id: string; status: string; percent?: number; score?: number | null; }
const Context = createContext<{ run: IslandRun | null; publish: Dispatch<SetStateAction<IslandRun | null>> }>({ run: null, publish: () => {} });
export function RunStatusProvider({ children }: { children: ReactNode }) {
  const [run, publish] = useState<IslandRun | null>(null);
  return <Context.Provider value={{ run, publish }}>{children}</Context.Provider>;
}
export const useRunStatus = () => useContext(Context);
