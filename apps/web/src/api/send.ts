const UNREACHABLE = "Could not reach the server. The list will refresh in a moment.";

// A rejected request answers nothing, so it cannot claim the server refused the change.
export async function send(
  call: Promise<{ error?: { detail?: string } | undefined }>,
  refused: string,
  unreachable: string = UNREACHABLE,
): Promise<void> {
  let answer: { error?: { detail?: string } | undefined };
  try {
    answer = await call;
  } catch {
    throw new Error(unreachable);
  }
  if (answer.error) {
    throw new Error(answer.error.detail ?? refused);
  }
}
