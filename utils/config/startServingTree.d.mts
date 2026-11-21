export const servingTreePath: string
export const readServingTree: (cwd: string) => Promise<{
  commit: string
  tree: string
  worktreeSha256: string
}>
