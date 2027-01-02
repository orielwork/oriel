import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { rememberToken } from "@/lib/token";
import { server, stepFixture, taskFixture } from "@/test/server";
import { saveTask, trashLandedCopy } from "./save-task";

const ID = "0193c0de-0000-7000-8000-0000000000aa";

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
    await trashLandedCopy(ID);
    expect(calls.map(({ method }) => method)).toEqual(["DELETE"]);

    calls = [];
    landed({ status: "open" });
    await trashLandedCopy(ID);
    expect(calls).toEqual([]);
  });
});
