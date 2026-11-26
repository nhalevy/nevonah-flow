import type { Project } from "./types";

/** A bucket's folders in display order: each top folder followed by its sub-folders. */
export function orderedFolders(projects: Project[], domainId: string): { folder: Project; depth: 0 | 1 }[] {
  const live = projects.filter((p) => p.domain_id === domainId && !p.archived_at);
  const out: { folder: Project; depth: 0 | 1 }[] = [];
  for (const top of live.filter((p) => !p.parent_id)) {
    out.push({ folder: top, depth: 0 });
    for (const child of live.filter((p) => p.parent_id === top.id)) out.push({ folder: child, depth: 1 });
  }
  return out;
}

/** Option text for a folder <select>: sub-folders are indented with an arrow. */
export function folderOptionLabel(folder: Project, depth: 0 | 1) {
  return depth ? `   ↳ ${folder.emoji} ${folder.name}` : `${folder.emoji} ${folder.name}`;
}
