type FolderLike = {
  id: string;
  parentId: string | null;
  name: string;
};

/** Root-first breadcrumb for a folder, or [] for the library root. */
export function folderPath<T extends FolderLike>(
  folders: readonly T[],
  folderId: string | null,
): T[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const path: T[] = [];
  const seen = new Set<string>();
  let current = folderId ? byId.get(folderId) : undefined;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path;
}

/** Whether `candidate` sits anywhere below `ancestor`, including itself. */
export function isDescendant(
  folders: readonly FolderLike[],
  candidateId: string,
  ancestorId: string,
): boolean {
  return descendantIds(folders, ancestorId).has(candidateId);
}

export function descendantIds(
  folders: readonly FolderLike[],
  rootId: string,
): Set<string> {
  const children = new Map<string, string[]>();
  for (const folder of folders) {
    if (!folder.parentId) continue;
    const list = children.get(folder.parentId) ?? [];
    list.push(folder.id);
    children.set(folder.parentId, list);
  }
  const ids = new Set<string>([rootId]);
  const queue = [rootId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const child of children.get(current) ?? []) {
      if (!ids.has(child)) {
        ids.add(child);
        queue.push(child);
      }
    }
  }
  return ids;
}

/** A folder may never move into itself or one of its own descendants. */
export function wouldCreateFolderCycle(
  folders: readonly FolderLike[],
  folderId: string,
  targetParentId: string | null,
): boolean {
  if (targetParentId === null) return false;
  return (
    targetParentId === folderId ||
    isDescendant(folders, targetParentId, folderId)
  );
}
