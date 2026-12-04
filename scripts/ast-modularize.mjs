#!/usr/bin/env node
/**
 * Reusable AST modularizer for splitting oversized TypeScript files (>300L)
 * into <= 300-line cohesive modules while preserving 100% public API compatibility.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

function adjustRelPath(fromRaw, origFilePath, targetDir) {
  if (!fromRaw.startsWith(".")) return fromRaw;
  const abs = path.resolve(path.dirname(origFilePath), fromRaw);
  let rel = path.relative(targetDir, abs).replaceAll(path.sep, "/");
  if (!rel.startsWith(".")) rel = "./" + rel;
  return rel;
}

function adjustDynamicImports(txt, origFilePath, targetDir) {
  return txt.replace(
    /import\(\s*(["'])(\.[^"']+)\1\s*\)/g,
    (_, q, spec) => `import(${q}${adjustRelPath(spec, origFilePath, targetDir)}${q})`
  );
}

export function buildImports(imports, usedIds, origFilePath, targetDir, sf) {
  const lines = [];
  for (const imp of imports) {
    const from = adjustRelPath(imp.moduleSpecifier.text, origFilePath, targetDir);
    const isType = !!imp.importClause?.isTypeOnly;
    const defName = imp.importClause?.name?.text;
    const useDef = defName && usedIds.has(defName);
    const nb = imp.importClause?.namedBindings;
    if (nb && ts.isNamedImports(nb)) {
      const used = nb.elements.filter((el) => usedIds.has(el.name.text)).map((el) => el.getText(sf));
      if (useDef && used.length) lines.push(`import ${isType ? "type " : ""}${defName}, { ${used.join(", ")} } from "${from}";`);
      else if (useDef) lines.push(`import ${isType ? "type " : ""}${defName} from "${from}";`);
      else if (used.length) lines.push(`import ${isType ? "type " : ""}{ ${used.join(", ")} } from "${from}";`);
    } else if (nb && ts.isNamespaceImport(nb)) {
      if (usedIds.has(nb.name.text)) lines.push(`import ${isType ? "type " : ""}* as ${nb.name.text} from "${from}";`);
    } else if (useDef) {
      lines.push(`import ${isType ? "type " : ""}${defName} from "${from}";`);
    }
  }
  return lines.join("\n");
}

function getStmtNames(s) {
  const names = [];
  if ((ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isEnumDeclaration(s) || ts.isClassDeclaration(s) || ts.isFunctionDeclaration(s)) && s.name) {
    names.push(s.name.text);
  } else if (ts.isVariableStatement(s)) {
    for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) names.push(d.name.text);
  }
  return names;
}

export function splitTopLevelFile(filePath, outDir, baseName, { esmJs = false, maxLines = 225 } = {}) {
  const src = fs.readFileSync(filePath, "utf8");
  const sf = ts.createSourceFile(filePath, src, ts.ScriptTarget.Latest, true);
  const imports = sf.statements.filter((s) => ts.isImportDeclaration(s));
  const reexports = sf.statements.filter((s) => ts.isExportDeclaration(s) && !!s.moduleSpecifier);
  const decls = sf.statements.filter((s) => !ts.isImportDeclaration(s) && !ts.isExportDeclaration(s));
  const isTypeOnly = (s) => ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s);

  const chunks = [];
  let cur = [], curL = 0;
  for (const d of decls) {
    const dl = d.getText(sf).split("\n").length;
    if (cur.length > 0 && curL + dl > maxLines) { chunks.push(cur); cur = []; curL = 0; }
    cur.push(d); curL += dl;
  }
  if (cur.length) chunks.push(cur);
  if (chunks.length < 2) return false;

  const symToPart = new Map(), symIsType = new Map();
  chunks.forEach((ch, idx) => {
    for (const d of ch) for (const n of getStmtNames(d)) { symToPart.set(n, idx); symIsType.set(n, isTypeOnly(d)); }
  });

  fs.mkdirSync(outDir, { recursive: true });
  const extSuffix = esmJs ? ".js" : "";
  const partNames = [];
  chunks.forEach((ch, idx) => {
    const pName = `${baseName}-part-${idx + 1}`;
    partNames.push(pName);
    let body = ch.map((d) => {
      const t = d.getText(sf);
      return /^(?:interface|type|enum|const|let|class|function|async\s+function)\s/.test(t) ? "export " + t : t;
    }).join("\n\n") + "\n";
    body = adjustDynamicImports(body, filePath, outDir);

    const usedIds = new Set(body.match(/\b[A-Za-z_$][A-Za-z0-9_$]*\b/g) ?? []);
    const ownNames = new Set(ch.flatMap(getStmtNames));
    const header = [];
    const origImps = buildImports(imports, usedIds, filePath, outDir, sf);
    if (origImps) header.push(origImps);

    const crossVal = new Map(), crossType = new Map();
    for (const id of usedIds) {
      if (ownNames.has(id)) continue;
      const tIdx = symToPart.get(id);
      if (tIdx !== undefined && tIdx !== idx) {
        const m = symIsType.get(id) ? crossType : crossVal;
        if (!m.has(tIdx)) m.set(tIdx, []);
        m.get(tIdx).push(id);
      }
    }
    for (const [tIdx, syms] of crossVal.entries()) header.push(`import { ${syms.join(", ")} } from "./${baseName}-part-${tIdx + 1}${extSuffix}";`);
    for (const [tIdx, syms] of crossType.entries()) header.push(`import type { ${syms.join(", ")} } from "./${baseName}-part-${tIdx + 1}${extSuffix}";`);

    fs.writeFileSync(path.join(outDir, `${pName}.ts`), (header.length ? header.join("\n") + "\n\n" : "") + body);
  });

  const relOut = "./" + path.relative(path.dirname(filePath), outDir).replaceAll(path.sep, "/");
  const barrel = [
    ...reexports.map((r) => r.getText(sf)),
    ...partNames.map((p) => `export * from "${relOut}/${p}${extSuffix}";`),
    "",
  ].join("\n");
  fs.writeFileSync(filePath, barrel);
  return true;
}

export function splitClassFile(filePath, outDir, basePrefix, targetClassName, { maxLines = 230 } = {}) {
  const src = fs.readFileSync(filePath, "utf8");
  const sf = ts.createSourceFile(filePath, src, ts.ScriptTarget.Latest, true);
  const imports = sf.statements.filter((s) => ts.isImportDeclaration(s));
  const allOther = sf.statements.filter((s) => !ts.isImportDeclaration(s) && !(ts.isClassDeclaration(s) && s.name?.text === targetClassName));
  const classNameRe = new RegExp(`\\b${targetClassName}\\b`);
  const postClassStmts = allOther.filter((s) => classNameRe.test(s.getText(sf)));
  const otherStmts = allOther.filter((s) => !classNameRe.test(s.getText(sf)));
  const cls = sf.statements.find((s) => ts.isClassDeclaration(s) && s.name?.text === targetClassName);
  if (!cls) return false;

  const selfRe = new RegExp(`\\b${targetClassName}\\.`, "g");
  const members = cls.members.map((m, i) => {
    const txt = m.getText(sf).replace(/^private\b/, "protected").replace(/\bprivate\s+(readonly\s+)?/g, "protected $1").replace(selfRe, "this.");
    const name = m.name ? m.name.getText(sf) : `__ctor_${i}`;
    const isFieldOrCtor = ts.isPropertyDeclaration(m) || ts.isConstructorDeclaration(m);
    const calls = new Set([...txt.matchAll(/\bthis\.([A-Za-z_$][A-Za-z0-9_$]*)/g)].map((x) => x[1]));
    calls.delete(name);
    return { i, name, txt, isFieldOrCtor, calls };
  });
  const byName = new Map(members.map((m) => [m.name, m]));
  const ordered = [], visited = new Set(), visiting = new Set();
  const visit = (m) => {
    if (visited.has(m.i) || visiting.has(m.i)) return;
    visiting.add(m.i);
    for (const c of m.calls) { const t = byName.get(c); if (t) visit(t); }
    visiting.delete(m.i); visited.add(m.i); ordered.push(m);
  };
  for (const m of members.filter((x) => x.isFieldOrCtor)) visit(m);
  for (const m of members) visit(m);

  const chunks = [];
  let cur = [], curL = 0;
  for (const m of ordered) {
    const ml = m.txt.split("\n").length;
    if (cur.length > 0 && curL + ml > maxLines) { chunks.push(cur); cur = []; curL = 0; }
    cur.push(m.txt); curL += ml;
  }
  if (cur.length) chunks.push(cur);
  if (chunks.length < 2) return false;

  fs.mkdirSync(outDir, { recursive: true });
  const hasTop = otherStmts.length > 0;
  const topNames = [], topIsType = new Map();
  if (hasTop) {
    let body = otherStmts.map((s) => {
      for (const n of getStmtNames(s)) { topNames.push(n); topIsType.set(n, ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)); }
      const t = s.getText(sf);
      return /^(?:interface|type|enum|const|let|class|function|async\s+function)\s/.test(t) ? "export " + t : t;
    }).join("\n\n") + "\n";
    body = adjustDynamicImports(body, filePath, outDir);
    const usedIds = new Set(body.match(/\b[A-Za-z_$][A-Za-z0-9_$]*\b/g) ?? []);
    const header = buildImports(imports, usedIds, filePath, outDir, sf);
    fs.writeFileSync(path.join(outDir, `${basePrefix}-shared.ts`), (header ? header + "\n\n" : "") + body);
  }

  const heritage = cls.heritageClauses ? " " + cls.heritageClauses.map((h) => h.getText(sf)).join(" ") : "";
  for (let i = 0; i < chunks.length - 1; i++) {
    const layerName = `${targetClassName}Layer${i + 1}`;
    const ext = i === 0 ? heritage : ` extends ${targetClassName}Layer${i}`;
    let body = `export class ${layerName}${ext} {\n${chunks[i].map((m) => "  " + m).join("\n\n")}\n}\n`;
    body = adjustDynamicImports(body, filePath, outDir);
    const usedIds = new Set(body.match(/\b[A-Za-z_$][A-Za-z0-9_$]*\b/g) ?? []);
    const hLines = [];
    const origImps = buildImports(imports, usedIds, filePath, outDir, sf);
    if (origImps) hLines.push(origImps);
    if (i > 0) hLines.push(`import { ${targetClassName}Layer${i} } from "./${basePrefix}-layer-${i}";`);
    if (hasTop) {
      const vals = topNames.filter((n) => usedIds.has(n) && !topIsType.get(n));
      const typs = topNames.filter((n) => usedIds.has(n) && topIsType.get(n));
      if (vals.length) hLines.push(`import { ${vals.join(", ")} } from "./${basePrefix}-shared";`);
      if (typs.length) hLines.push(`import type { ${typs.join(", ")} } from "./${basePrefix}-shared";`);
    }
    fs.writeFileSync(path.join(outDir, `${basePrefix}-layer-${i + 1}.ts`), (hLines.length ? hLines.join("\n") + "\n\n" : "") + body);
  }

  const lastIdx = chunks.length - 1;
  const parentName = `${targetClassName}Layer${lastIdx}`;
  const relOut = "./" + path.relative(path.dirname(filePath), outDir).replaceAll(path.sep, "/");
  const postBody = postClassStmts.length ? "\n" + postClassStmts.map((s) => s.getText(sf)).join("\n\n") + "\n" : "";
  const finalBody = `export class ${targetClassName} extends ${parentName} {\n${chunks[lastIdx].map((m) => "  " + m).join("\n\n")}\n}\n${postBody}`;
  const usedIds = new Set(finalBody.match(/\b[A-Za-z_$][A-Za-z0-9_$]*\b/g) ?? []);
  const fLines = [];
  const origImps = buildImports(imports, usedIds, filePath, path.dirname(filePath), sf);
  if (origImps) fLines.push(origImps);
  fLines.push(`import { ${parentName} } from "${relOut}/${basePrefix}-layer-${lastIdx}";`);
  if (hasTop) {
    const vals = topNames.filter((n) => usedIds.has(n) && !topIsType.get(n));
    const typs = topNames.filter((n) => usedIds.has(n) && topIsType.get(n));
    if (vals.length) fLines.push(`import { ${vals.join(", ")} } from "${relOut}/${basePrefix}-shared";`);
    if (typs.length) fLines.push(`import type { ${typs.join(", ")} } from "${relOut}/${basePrefix}-shared";`);
    fLines.push(`export * from "${relOut}/${basePrefix}-shared";`);
  }
  fs.writeFileSync(filePath, fLines.join("\n") + "\n\n" + finalBody);
  return true;
}
