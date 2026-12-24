export interface Step {
  id: string;
  workspaceId: string;
  taskId: string;
  content: string;
  rank: string;
  completedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export function nextAction(steps: Step[]): Step | null {
  return steps.find((step) => step.completedAt === null) ?? null;
}

export function hasIncompleteStep(steps: Pick<Step, "completedAt">[]): boolean {
  return steps.some((step) => step.completedAt === null);
}
