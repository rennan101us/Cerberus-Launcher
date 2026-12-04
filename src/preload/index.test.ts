import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const PRELOAD_INDEX = path.resolve("src/preload/index.ts");
const CONTRACT_PATH = path.resolve("src/preload/electron-api-contract.json");

function collectExposedKeys(entryPath: string): string[] {
  const src = fs.readFileSync(entryPath, "utf8");
  const sf = ts.createSourceFile(entryPath, src, ts.ScriptTarget.Latest, true);
  const imports = new Map<string, { mod: string; exported: string }>();

  for (const stmt of sf.statements) {
    if (
      ts.isImportDeclaration(stmt) &&
      ts.isStringLiteral(stmt.moduleSpecifier) &&
      stmt.importClause?.namedBindings &&
      ts.isNamedImports(stmt.importClause.namedBindings)
    ) {
      const mod = stmt.moduleSpecifier.text;
      for (const el of stmt.importClause.namedBindings.elements) {
        imports.set(el.name.text, {
          mod,
          exported: (el.propertyName ?? el.name).text,
        });
      }
    }
  }

  let bridgeObj: ts.ObjectLiteralExpression | null = null;
  const findBridge = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      node.expression.getText(sf) === "contextBridge.exposeInMainWorld" &&
      node.arguments.length >= 2 &&
      ts.isStringLiteral(node.arguments[0]) &&
      node.arguments[0].text === "electron" &&
      ts.isObjectLiteralExpression(node.arguments[1])
    ) {
      bridgeObj = node.arguments[1];
    }
    ts.forEachChild(node, findBridge);
  };
  findBridge(sf);
  assert.ok(bridgeObj, 'exposeInMainWorld("electron", { ... }) not found');

  const localObjects = new Map<string, ts.ObjectLiteralExpression>();
  for (const stmt of sf.statements) {
    if (ts.isVariableStatement(stmt)) {
      for (const d of stmt.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && d.initializer && ts.isObjectLiteralExpression(d.initializer)) {
          localObjects.set(d.name.text, d.initializer);
        }
      }
    }
  }

  const keys: string[] = [];
  for (const prop of (bridgeObj as ts.ObjectLiteralExpression).properties) {
    if (ts.isSpreadAssignment(prop) && ts.isIdentifier(prop.expression)) {
      const localObj = localObjects.get(prop.expression.text);
      if (localObj) {
        for (const p of localObj.properties) {
          if (p.name) keys.push(p.name.getText(sf).replace(/^["']|["']$/g, ""));
        }
        continue;
      }
      const info = imports.get(prop.expression.text);
      assert.ok(info && info.mod.startsWith("."), `Unresolved spread: ${prop.expression.text}`);
      const target = path.resolve(path.dirname(entryPath), `${info.mod}.ts`);
      const tSrc = fs.readFileSync(target, "utf8");
      const tSf = ts.createSourceFile(target, tSrc, ts.ScriptTarget.Latest, true);
      for (const s of tSf.statements) {
        if (!ts.isVariableStatement(s)) continue;
        for (const d of s.declarationList.declarations) {
          if (
            ts.isIdentifier(d.name) &&
            d.name.text === info.exported &&
            d.initializer &&
            ts.isObjectLiteralExpression(d.initializer)
          ) {
            for (const p of d.initializer.properties) {
              if (p.name) keys.push(p.name.getText(tSf).replace(/^["']|["']$/g, ""));
            }
          }
        }
      }
    } else if (prop.name) {
      keys.push(prop.name.getText(sf).replace(/^["']|["']$/g, ""));
    }
  }
  return keys;
}

describe("preload window.electron contract", () => {
  it("exposes all expected keys with zero duplicates", () => {
    const keys = collectExposedKeys(PRELOAD_INDEX);
    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const k of keys) {
      if (seen.has(k)) duplicates.push(k);
      seen.add(k);
    }
    assert.deepEqual(duplicates, [], `Duplicate keys found: ${duplicates.join(", ")}`);

    const expected: string[] = JSON.parse(fs.readFileSync(CONTRACT_PATH, "utf8"));
    const actual = [...seen].sort();
    assert.deepEqual(actual, expected);
  });
});
