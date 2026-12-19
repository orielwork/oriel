import { addDays, daysBetween, isTimeZone, workspaceDay } from "@core/day";
import { describe, expect, it } from "vitest";

const at = (iso: string) => Date.parse(iso);

describe("workspaceDay", () => {
  const utc = { timeZone: "UTC", dayStartHour: 4 };
  const newYork = { timeZone: "America/New_York", dayStartHour: 4 };
  const kolkata = { timeZone: "Asia/Kolkata", dayStartHour: 4 };

  it("counts the hours before the day-start hour as the previous day", () => {
    expect(workspaceDay(at("2026-12-19T03:59:00Z"), utc)).toBe("2026-12-18");
    expect(workspaceDay(at("2026-12-19T04:00:00Z"), utc)).toBe("2026-12-19");
  });

  it("reads the day in the workspace's own time zone", () => {
    expect(workspaceDay(at("2026-12-18T20:00:00Z"), kolkata)).toBe("2026-12-18");
    expect(workspaceDay(at("2026-12-18T23:00:00Z"), kolkata)).toBe("2026-12-19");
  });

  it("starts the day at midnight when the day-start hour is zero", () => {
    expect(workspaceDay(at("2026-12-19T00:00:00Z"), { timeZone: "UTC", dayStartHour: 0 })).toBe(
      "2026-12-19",
    );
  });

  it("gives a daylight-saving day one date", () => {
    expect(workspaceDay(at("2026-03-08T06:30:00Z"), newYork)).toBe("2026-03-07");
    expect(workspaceDay(at("2026-03-08T08:30:00Z"), newYork)).toBe("2026-03-08");
    expect(workspaceDay(at("2026-11-01T05:30:00Z"), newYork)).toBe("2026-10-31");
  });
});

describe("addDays", () => {
  it("crosses a month", () => {
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("crosses a leap day", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("crosses a year", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("keeps a year below 100 as written", () => {
    expect(addDays("0099-12-31", 1)).toBe("0100-01-01");
  });
});

describe("daysBetween", () => {
  it("counts forwards and backwards", () => {
    expect(daysBetween("2026-12-18", "2026-12-19")).toBe(1);
    expect(daysBetween("2026-12-19", "2026-12-18")).toBe(-1);
    expect(daysBetween("2026-12-19", "2026-12-19")).toBe(0);
    expect(daysBetween("2026-12-05", "2026-12-19")).toBe(14);
  });

  it("keeps a year below 100 as written", () => {
    expect(daysBetween("0099-12-31", "0100-01-01")).toBe(1);
  });
});

describe("isTimeZone", () => {
  it("accepts an IANA zone and UTC", () => {
    expect(isTimeZone("Africa/Accra")).toBe(true);
    expect(isTimeZone("America/New_York")).toBe(true);
    expect(isTimeZone("UTC")).toBe(true);
  });

  it("refuses anything else", () => {
    expect(isTimeZone("Mars/Olympus_Mons")).toBe(false);
    expect(isTimeZone("")).toBe(false);
    expect(isTimeZone("+01:00")).toBe(false);
    expect(isTimeZone("-0400")).toBe(false);
  });
});
