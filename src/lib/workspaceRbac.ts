import { isSuperAdmin as checkIsSuperAdmin } from './constants';

export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'viewer';

export type WorkspacePermission =
  | 'view_workspace'
  | 'create_task'
  | 'edit_any_task'
  | 'delete_any_task'
  | 'manage_projects'
  | 'delete_project'
  | 'invite_members'
  | 'manage_roles'
  | 'manage_workspace_settings'
  | 'view_audit_logs';

const ROLE_HIERARCHY: Record<WorkspaceRole, number> = {
  viewer: 1,
  member: 2,
  admin: 3,
  owner: 4,
};

const PERMISSION_MAP: Record<WorkspacePermission, ReadonlyArray<WorkspaceRole>> = {
  view_workspace: ['owner', 'admin', 'member', 'viewer'],
  create_task: ['owner', 'admin', 'member'],
  edit_any_task: ['owner', 'admin', 'member'],
  delete_any_task: ['owner', 'admin'],
  manage_projects: ['owner', 'admin', 'member'],
  delete_project: ['owner', 'admin'],
  invite_members: ['owner', 'admin'],
  manage_roles: ['owner'],
  manage_workspace_settings: ['owner', 'admin'],
  view_audit_logs: ['owner', 'admin', 'member', 'viewer'],
};

export function normalizeWorkspaceRole(rawRole?: string | null): WorkspaceRole {
  const clean = (rawRole || '').trim().toLowerCase();
  if (clean === 'owner') return 'owner';
  if (clean === 'admin' || clean === 'administrator') return 'admin';
  if (clean === 'viewer' || clean === 'read_only' || clean === 'readonly') return 'viewer';
  return 'member';
}

export function resolveEffectiveRole(params: {
  role?: string | null;
  email?: string | null;
  memberRole?: string | null;
}): WorkspaceRole {
  if (checkIsSuperAdmin(params.email, params.role)) {
    return 'owner';
  }
  if (params.memberRole) {
    return normalizeWorkspaceRole(params.memberRole);
  }
  return normalizeWorkspaceRole(params.role);
}

export function hasWorkspacePermission(
  role: WorkspaceRole,
  permission: WorkspacePermission
): boolean {
  return PERMISSION_MAP[permission].includes(role);
}

export function hasAtLeastRole(role: WorkspaceRole, minimumRole: WorkspaceRole): boolean {
  return ROLE_HIERARCHY[role] >= ROLE_HIERARCHY[minimumRole];
}