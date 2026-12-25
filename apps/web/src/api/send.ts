const UNREACHABLE = "Could not reach the server. The list will refresh in a moment.";

export interface Answer {
  error?: unknown;
  response: Response;
}

// An empty body answers with no error object at all, so the status decides whether the write
// happened and the body is only ever asked for the words to show.
function detailOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "detail" in error) {
    const { detail } = error as { detail?: unknown };
    return typeof detail === "string" ? detail : undefined;
  }
  return undefined;
}

// A rejected request answers nothing, so it cannot claim the server refused the change.
export async function send(
  call: Promise<Answer>,
  refused: string,
  unreachable: string = UNREACHABLE,
): Promise<void> {
  let answer: Answer;
  try {
    answer = await call;
  } catch {
    throw new Error(unreachable);
  }
  if (!answer.response.ok) {
    throw new Error(detailOf(answer.error) ?? refused);
  }
}
