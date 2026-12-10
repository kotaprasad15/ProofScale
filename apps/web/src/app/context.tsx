import type { UserPermissions } from '@proofscale/shared';
import { createContext, useContext, type ReactNode } from 'react';

export interface WorkspaceValue {
  projectId: string;
  projectName: string;
  orgId: string | null;
  orgName: string;
  orgRole: string | null;
  permissions: Partial<UserPermissions>;
  userEmail: string;
  displayName: string | null;
  isPlatformAdmin: boolean;
  isDemo: boolean;
  organizations: Array<{ id: string; name: string }>;
  switchOrg: (orgId: string) => Promise<void>;
  logout: () => void;
  push: {
    permission: NotificationPermission;
    supported: boolean;
    subscribing: boolean;
    subscribe: () => Promise<{ success: boolean; error?: string }>;
  };
}

const Context = createContext<WorkspaceValue | null>(null);

export function WorkspaceProvider({ value, children }: { value: WorkspaceValue; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useWorkspace() {
  const value = useContext(Context);
  if (!value) throw new Error('useWorkspace needs WorkspaceProvider');
  return value;
}

/** Permission check that treats a missing flag as allowed, matching the previous UI. */
export function useCan() {
  const { permissions } = useWorkspace();
  return (key: keyof UserPermissions) => permissions[key] !== false;
}
