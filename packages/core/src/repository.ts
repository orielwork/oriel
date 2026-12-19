import type { Workspace } from "@core/workspace";

export type WorkspaceChanges = Partial<
  Pick<
    Workspace,
    | "name"
    | "timeZone"
    | "dayStartHour"
    | "archiveAfterDays"
    | "purgeAfterDays"
    | "payloadRetentionDays"
  >
>;

export interface Repository {
  workspace(id: string): Promise<Workspace | null>;
  updateWorkspace(id: string, changes: WorkspaceChanges, at: number): Promise<Workspace | null>;
}
