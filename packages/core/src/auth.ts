export interface Authenticator {
  workspaceFor(token: string): Promise<string | null>;
}
