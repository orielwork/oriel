export const DEFAULT_TIME_ZONE = "UTC";
export const DEFAULT_DAY_START_HOUR = 4;
export const DEFAULT_ATTIC_AFTER_DAYS = 14;

export interface Workspace {
  id: string;
  name: string;
  timeZone: string;
  dayStartHour: number;
  atticAfterDays: number;
  createdAt: number;
  updatedAt: number;
}
