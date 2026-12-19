export type Transition<State> =
  { readonly allowed: true; readonly state: State } | { readonly allowed: false };

export type TransitionTable<State extends string, Action extends string> = Readonly<
  Record<State, Readonly<Partial<Record<Action, State>>>>
>;

export const REJECTED: Transition<never> = { allowed: false };

export function transition<State extends string, Action extends string>(
  table: TransitionTable<State, Action>,
  from: State,
  action: Action,
): Transition<State> {
  const state = table[from][action];
  return state === undefined ? REJECTED : { allowed: true, state };
}
