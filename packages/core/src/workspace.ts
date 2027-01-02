export const DEFAULT_WORKSPACE_NAME = "My Workspace";
export const DEFAULT_TIME_ZONE = "UTC";
export const DEFAULT_DAY_START_HOUR = 4;
export const DEFAULT_OLDER_AFTER_DAYS = 14;
export const DEFAULT_PAYLOAD_RETENTION_DAYS = 30;

export interface Workspace {
  id: string;
  name: string;
  timeZone: string;
  dayStartHour: number;
  olderAfterDays: number;
  purgeAfterDays: number | null;
  payloadRetentionDays: number;
  focusMinutes: number;
  focusCheckInMinutes: number;
  checkInGraceMinutes: number;
  abandonAfterMinutes: number;
  breakMinutes: number;
  longerBreaks: boolean;
  lastPurgedAt: number | null;
  createdAt: number;
  updatedAt: number;
}
