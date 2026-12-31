import type { LogFields, Logger } from "@oriel/core";

// Workers Logs indexes the fields of an object, so each line is one object and not a string.
export function consoleLogger(bound: LogFields = {}): Logger {
  const at =
    (level: "debug" | "info" | "warn" | "error") =>
    (fields: LogFields, message?: string): void => {
      const { err, ...rest } = fields;
      console[level]({
        level,
        ...bound,
        ...rest,
        ...(err === undefined ? {} : { err: describe(err) }),
        ...(message === undefined ? {} : { msg: message }),
      });
    };
  return {
    debug: at("debug"),
    info: at("info"),
    warn: at("warn"),
    error: at("error"),
    child: (fields) => consoleLogger({ ...bound, ...fields }),
  };
}

// An error's own fields are not enumerable, so logging one as it is shows an empty object.
function describe(error: unknown): unknown {
  if (!(error instanceof Error)) {
    return error;
  }
  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
    ...(error.cause === undefined ? {} : { cause: describe(error.cause) }),
  };
}
