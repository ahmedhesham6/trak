import type { TreeNode } from "@trak/core";

export interface OutputOpts {
  json?: boolean;
  table?: boolean;
}

export function useJson(opts: OutputOpts): boolean {
  if (opts.json) return true;
  if (opts.table) return false;
  return !process.stdout.isTTY;
}

export function output(data: unknown, opts: OutputOpts): void {
  if (useJson(opts)) {
    console.log(JSON.stringify(data, null, 2));
  } else if (Array.isArray(data)) {
    if (data.length === 0) {
      console.log("(empty)");
    } else {
      console.table(data);
    }
  } else if (typeof data === "object" && data !== null) {
    for (const [key, value] of Object.entries(data)) {
      console.log(`${key}: ${value}`);
    }
  } else {
    console.log(data);
  }
}

export function outputTree(node: TreeNode, opts: OutputOpts, indent: string = ""): void {
  if (useJson(opts)) {
    console.log(JSON.stringify(node, null, 2));
    return;
  }
  console.log(`${indent}${node.name}/`);
  if (node.children) {
    for (const child of node.children) {
      if (child.children && child.children.length > 0) {
        outputTree(child, { ...opts, table: true }, indent + "  ");
      } else {
        console.log(`${indent}  ${child.name}`);
      }
    }
  }
}

export function outputError(message: string): void {
  console.log(`Error: ${message}`);
  process.exit(1);
}
