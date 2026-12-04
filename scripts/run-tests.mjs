#!/usr/bin/env node
import { spawn, execSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

const WATCHDOG_TIMEOUT_MS = parseInt(process.env.TEST_WATCHDOG_MS || "120000", 10); // 2 minutos padrão
const PER_TEST_TIMEOUT_MS = parseInt(process.env.TEST_TIMEOUT_MS || "10000", 10); // 10s por teste individual

const rawArgs = process.argv.slice(2);
let targetFiles = [];
let runAll = false;

for (const arg of rawArgs) {
  if (arg === "--all") {
    runAll = true;
  } else if (!arg.startsWith("--")) {
    targetFiles.push(arg);
  }
}

// Se nenhum arquivo específico foi fornecido e não foi pedido --all, tenta detectar arquivos de teste alterados
if (targetFiles.length === 0 && !runAll) {
  try {
    const gitStatus = execSync("git status --porcelain", { encoding: "utf8" });
    const changedTestFiles = gitStatus
      .split("\n")
      .map((line) => line.trim().replace(/^[MADRCU?!]+\s+/, ""))
      .filter((file) => file.endsWith(".test.ts") || file.endsWith(".test.cjs") || file.endsWith(".test.mjs"));

    if (changedTestFiles.length > 0) {
      targetFiles = changedTestFiles;
      console.log(`\n🔍 [Test Watchdog] Detectados testes modificados via git:`);
      for (const f of targetFiles) console.log(`   - ${f}`);
    }
  } catch {
    // Git indisponível ou erro, prossegue com padrão
  }
}

if (targetFiles.length === 0) {
  // Padrão do projeto
  targetFiles = ["src/**/*.test.ts", "src/**/*.test.cjs", "scripts/*.test.mjs"];
}

console.log(`\n⏱️  [Test Watchdog] Iniciando testes com timeout de ${PER_TEST_TIMEOUT_MS / 1000}s por teste e Watchdog global de ${WATCHDOG_TIMEOUT_MS / 1000}s.`);

const nodeArgs = [
  "--import",
  "./scripts/register-ts-node.mjs",
  "--test",
  `--test-timeout=${PER_TEST_TIMEOUT_MS}`,
  "--test-reporter=spec",
  ...targetFiles,
];

const child = spawn(process.execPath, nodeArgs, {
  stdio: "inherit",
  env: process.env,
});

let timedOut = false;
const timer = setTimeout(() => {
  timedOut = true;
  console.error(
    `\n❌ [TEST WATCHDOG] A suíte de testes excedeu o limite de tempo (${WATCHDOG_TIMEOUT_MS / 1000}s) ou ficou travada em loop!`
  );
  console.error(
    `⚠️  O processo foi cancelado para liberar o ambiente. Execute o teste específico do arquivo alterado cirurgicamente.`
  );

  child.kill("SIGTERM");
  setTimeout(() => {
    try {
      child.kill("SIGKILL");
    } catch {}
    process.exit(1);
  }, 2000).unref();
}, WATCHDOG_TIMEOUT_MS);

timer.unref();

child.on("exit", (code, signal) => {
  clearTimeout(timer);
  if (timedOut) {
    process.exit(1);
  }
  if (signal) {
    console.error(`\n⚠️  Testes interrompidos pelo sinal: ${signal}`);
    process.exit(1);
  }
  process.exit(code ?? 0);
});
