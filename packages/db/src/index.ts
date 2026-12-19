export { createDatabase, type Database } from "@db/client";
export { createRepository } from "@db/repository";
export * as schema from "@db/schema";
export {
  ensureWorkspace,
  MIGRATIONS_FOLDER,
  migrateDatabase,
  type NewWorkspace,
} from "@db/setup";
