/** Turns flat workspace paths into a folder tree for the code sidebar. */
import { baseNameOf, parentOf } from './codeFiles';
import type { CodeFileInfo } from '../types/book';

export type CodeTreeNode =
  | { kind: 'folder'; path: string; name: string; depth: number; children: CodeTreeNode[] }
  | { kind: 'file'; path: string; name: string; depth: number; info: CodeFileInfo };

export function buildCodeTree(files: CodeFileInfo[], folders: string[]): CodeTreeNode[] {
  const root: CodeTreeNode[] = [];
  const folderMap = new Map<string, Extract<CodeTreeNode, { kind: 'folder' }>>();

  const ensureFolder = (path: string, depth: number): Extract<CodeTreeNode, { kind: 'folder' }> => {
    const existing = folderMap.get(path);
    if (existing) return existing;
    const node: Extract<CodeTreeNode, { kind: 'folder' }> = {
      kind: 'folder',
      path,
      name: baseNameOf(path),
      depth,
      children: []
    };
    folderMap.set(path, node);
    const parent = parentOf(path);
    if (parent) {
      ensureFolder(parent, depth - 1).children.push(node);
    } else {
      root.push(node);
    }
    return node;
  };

  for (const folder of folders) {
    if (!folder) continue;
    ensureFolder(folder, folder.split('/').length - 1);
  }

  const sortedFiles = [...files].sort((a, b) => a.name.localeCompare(b.name));
  for (const info of sortedFiles) {
    const parent = parentOf(info.name);
    const depth = parent ? parent.split('/').length : 0;
    const node: CodeTreeNode = { kind: 'file', path: info.name, name: baseNameOf(info.name), depth, info };
    if (parent) {
      ensureFolder(parent, depth - 1).children.push(node);
    } else {
      root.push(node);
    }
  }

  const sortNodes = (nodes: CodeTreeNode[]): void => {
    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.kind === 'folder') sortNodes(node.children);
    }
  };
  sortNodes(root);
  return root;
}
