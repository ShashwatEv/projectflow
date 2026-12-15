import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  hasAtLeastRole,
  hasWorkspacePermission,
  resolveEffectiveRole,
  type WorkspacePermission,
  type WorkspaceRole,
} from '../../lib/workspaceRbac';

interface RoleGuardProps {
  children: ReactNode;
  permission?: WorkspacePermission;
  minRole?: WorkspaceRole;
  memberRole?: string | null;
  /** When true, renders `fallback` (or a lock badge) instead of returning null */
  showFallback?: boolean;
  fallback?: ReactNode;
}

export default function RoleGuard({
  children,
  permission,
  minRole,
  memberRole,
  showFallback = false,
  fallback,
}: RoleGuardProps) {
  const { user } = useAuth();

  const effectiveRole = resolveEffectiveRole({
    role: user?.role,
    email: user?.email,
    memberRole,
  });

  const allowedByPermission = permission
    ? hasWorkspacePermission(effectiveRole, permission)
    : true;
  const allowedByRole = minRole ? hasAtLeastRole(effectiveRole, minRole) : true;

  if (allowedByPermission && allowedByRole) {
    return <>{children}</>;
  }

  if (!showFallback) {
    return null;
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  return (
    <div className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-gray-100/80 px-3 py-1.5 text-[11px] font-medium text-gray-500 dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-400">
      <Lock size={12} />
      <span>Requires higher workspace role</span>
    </div>
  );
}