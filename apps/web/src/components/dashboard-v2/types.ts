import type { UserPermissions } from '@proofscale/shared';
import type { ReactNode } from 'react';
import type { InAppToast } from '../../hooks/useNotifications';
export interface LayoutProps {
  children:ReactNode; activeTab?:string; onTabChange?:(tab:string)=>void;
  organizations?:Array<{id:string;name:string;slug:string;role:string}>; activeOrgId?:string|null; orgRole?:string|null;
  permissions?:UserPermissions; userEmail?:string; onSelectOrg?:(orgId:string)=>void; onLogout?:()=>void; onGoHome?:()=>void;
  toasts?:InAppToast[]; onDismissToast?:(id:string)=>void; onNavigate?:(path:string)=>void; canControlKillSwitch?:boolean;
}
