import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { rememberToken } from "@/lib/token";
import { server, stepFixture, taskFixture } from "@/test/server";
import { saveTask, trashLandedCopy } from "./save-task";

const ID = "0193c0de-0000-7000-8000-0000000000aa";

/** What the reader is told, or null when nothing went wrong. */
function refusal(work: Promise<void>): Promise<string | null> {
  return work.then(
    () => null,
    (reason: Error) => reason.message,
  );
}

describe("saving a task that an earlier attempt may have saved already", () => {
  let calls: { method: string; path: string; body: unknown }[];

  beforeEach(() => {
    rememberToken("test-token");
    calls = [];
  });

  function landed(task: Parameters<typeof taskFixture>[0], steps = [stepFixture({ id: "s1" })]) {
    const existing = taskFixture({ id: ID, ...task });
    const note = async (request: Request) => {
      const text = await request.text();
      calls.push({
        method: request.method,
        path: new URL(request.url).pathname.replace(`/v1/tasks/${ID}`, ""),
        body: text === "" ? undefined : JSON.parse(text),
      });
    };
    server.use(
      http.post("*/v1/tasks", () => HttpResponse.json(existing, { status: 200 })),
      http.get(`*/v1/tasks/${ID}`, () => HttpResponse.json(existing)),
      http.get(`*/v1/tasks/${ID}/steps`, () => HttpResponse.json({ steps })),
      http.all(`*/v1/tasks/${ID}*`, async ({ request }) => {
        await note(request);
        return request.method === "DELETE"
          ? new HttpResponse(null, { status: 204 })
          : HttpResponse.json(existing);
      }),
      http.all(`*/v1/tasks/${ID}/*`, async ({ request }) => {
        await note(request);
        return HttpResponse.json(existing);
      }),
      http.patch(`*/v1/tasks/${ID}/steps/:step`, async ({ request }) => {
        await note(request);
        return HttpResponse.json(existing);
      }),
    );
  }

  it("changes nothing when it landed as it is written now", async () => {
    landed({ title: "Ring the dentist", next_action: "Find the number", status: "open" });

    await saveTask(
      { id: ID, title: "Ring the dentist", first_step: "Find the number", status: "open" },
      "Not saved.",
    );

    expect(calls).toEqual([]);
  });

  it("brings a draft that landed up to date and opens it", async () => {
    landed({ title: "Ring", next_action: "Find it", status: "draft" });

    await saveTask(
      {
        id: ID,
        title: "Ring the dentist",
        description: "About the crown",
        first_step: "Find the number",
        status: "open",
      },
      "Not saved.",
    );

    expect(calls).toEqual([
      {
        method: "PATCH",
        path: "",
        body: { title: "Ring the dentist", description: "About the crown" },
      },
      { method: "PATCH", path: "/steps/s1", body: { content: "Find the number" } },
      { method: "POST", path: "/promote", body: undefined },
    ]);
  });

  it("gives a draft that landed without a step the one it has now", async () => {
    landed({ title: "Ring", next_action: null, status: "draft" }, []);

    await saveTask({ id: ID, title: "Ring", first_step: "Find it", status: "open" }, "Not saved.");

    expect(calls.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "POST /steps",
      "POST /promote",
    ]);
  });

  it("trashes a landed draft that processing has made again, and leaves one in use", async () => {
    landed({ status: "draft" });
    await trashLandedCopy(ID, false);
    expect(calls.map(({ method }) => method)).toEqual(["DELETE"]);

    for (const status of ["open", "done", "dropped"] as const) {
      calls = [];
      landed({ status });
      await trashLandedCopy(ID, false);
      expect(calls).toEqual([]);
    }
  });

  it("trashes a landed copy that was sent as done", async () => {
    landed({ status: "done" });
    await trashLandedCopy(ID, true);
    expect(calls.map(({ method }) => method)).toEqual(["DELETE"]);
  });

  it("says when a landed copy could not be removed, and not when there was none", async () => {
    landed({ status: "draft" });
    server.use(http.delete(`*/v1/tasks/${ID}`, () => new HttpResponse(null, { status: 500 })));
    expect(await refusal(trashLandedCopy(ID, false))).toContain("not removed");

    server.use(http.get(`*/v1/tasks/${ID}`, () => HttpResponse.json({}, { status: 404 })));
    await expect(trashLandedCopy(ID, false)).resolves.toBeUndefined();
  });

  it("takes away a first step that has been cleared since", async () => {
    landed({ title: "Ring", next_action: "Find it", status: "draft" });

    await saveTask({ id: ID, title: "Ring", status: "draft" }, "Not saved.");

    expect(calls.map(({ method, path }) => `${method} ${path}`)).toEqual(["DELETE /steps/s1"]);
  });

  it("does not claim a draft was recorded as done, or the other way round", async () => {
    landed({ title: "Ring", next_action: null, status: "draft" });
    expect(
      await refusal(saveTask({ id: ID, title: "Ring", status: "done" }, "Not saved.")),
    ).toContain("not as done");

    landed({ title: "Ring", next_action: null, status: "done" });
    expect(
      await refusal(saveTask({ id: ID, title: "Ring", status: "draft" }, "Not saved.")),
    ).toContain("already recorded");
    expect(calls).toEqual([]);
  });
});
