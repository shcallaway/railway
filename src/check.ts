#!/usr/bin/env bun
// Compares a repo's Railway config to the standard in standard.ts and exits 1 with a
// readable list of differences. Usage: bun check.ts [--root <dir>]
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

import {
  BUILDER,
  CONFIG_FILES,
  EXCEPTIONS_FILE,
  HEALTHCHECK_PATH,
  RESTART_POLICIES,
  RULES,
  type RuleId,
} from "./standard.ts";

type Json = Record<string, unknown>;
interface Finding {
  rule: RuleId;
  file: string;
  expected: string;
  found: string;
}
interface Exception {
  rule: string;
  path: string;
  reason: string;
}

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".worktrees",
  "dist",
  "build",
  "vendor",
  "coverage",
]);
const MAX_DEPTH = 4;

function walk(root: string, dir: string, depth: number, out: string[]): void {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name) || name.startsWith(".railway-standard")) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (depth < MAX_DEPTH) walk(root, full, depth + 1, out);
    } else out.push(relative(root, full));
  }
}

function asObject(value: unknown): Json {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function show(value: unknown): string {
  return value === undefined ? "(not set)" : JSON.stringify(value);
}

function parseConfig(root: string, file: string): Json {
  const text = readFileSync(join(root, file), "utf8");
  return asObject(
    file.endsWith(".toml") ? Bun.TOML.parse(text) : JSON.parse(text),
  );
}

function checkConfig(root: string, file: string, findings: Finding[]): void {
  const config = parseConfig(root, file);
  const build = asObject(config.build);
  const deploy = asObject(config.deploy);

  const builder = str(build.builder);
  if (builder?.toUpperCase() !== BUILDER) {
    findings.push({
      rule: "builder",
      file,
      expected: `build.builder = "${BUILDER}"`,
      found: `build.builder = ${show(build.builder)}`,
    });
  }

  const dockerfile = str(build.dockerfilePath) ?? "Dockerfile";
  if (
    builder?.toUpperCase() === BUILDER &&
    !existsSync(join(root, dirname(file), dockerfile))
  ) {
    findings.push({
      rule: "dockerfile-exists",
      file,
      expected: `a Dockerfile at ${join(dirname(file), dockerfile)}`,
      found: "no such file",
    });
  }

  if (deploy.healthcheckPath !== HEALTHCHECK_PATH) {
    findings.push({
      rule: "healthcheck-path",
      file,
      expected: `deploy.healthcheckPath = "${HEALTHCHECK_PATH}"`,
      found: `deploy.healthcheckPath = ${show(deploy.healthcheckPath)}`,
    });
  }

  const restart = str(deploy.restartPolicyType)
    ?.toUpperCase()
    .replace(/-/g, "_");
  if (
    restart === undefined ||
    !(RESTART_POLICIES as readonly string[]).includes(restart)
  ) {
    findings.push({
      rule: "restart-policy",
      file,
      expected: `deploy.restartPolicyType = one of ${RESTART_POLICIES.join(" | ")}`,
      found: `deploy.restartPolicyType = ${show(deploy.restartPolicyType)}`,
    });
  }
}

function checkDockerfile(
  root: string,
  file: string,
  findings: Finding[],
): void {
  const stages = new Set<string>();
  const lines = readFileSync(join(root, file), "utf8").split("\n");
  lines.forEach((raw, index) => {
    const match = /^\s*FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?/i.exec(raw);
    if (match === null) return;
    const image = match[1] ?? "";
    const stage = match[2];
    const skip =
      image.toLowerCase() === "scratch" ||
      image.includes("$") ||
      stages.has(image);
    if (stage !== undefined) stages.add(stage);
    if (skip || image.includes("@sha256:")) return;
    findings.push({
      rule: "dockerfile-pinned",
      file: `${file}:${index + 1}`,
      expected: "image pinned as <tag>@sha256:<digest>",
      found: `FROM ${image}`,
    });
  });
}

function loadExceptions(root: string): Exception[] {
  const file = join(root, EXCEPTIONS_FILE);
  if (!existsSync(file)) return [];
  const list = asObject(JSON.parse(readFileSync(file, "utf8"))).exceptions;
  if (!Array.isArray(list))
    throw new TypeError(`${EXCEPTIONS_FILE}: "exceptions" must be an array`);
  return list.map((entry, i) => {
    const e = asObject(entry);
    const rule = str(e.rule);
    const entryPath = str(e.path);
    const reason = str(e.reason)?.trim();
    if (rule === undefined || !(rule in RULES))
      throw new Error(
        `${EXCEPTIONS_FILE}: exceptions[${i}].rule must be one of ${Object.keys(RULES).join(", ")}`,
      );
    if (entryPath === undefined)
      throw new Error(
        `${EXCEPTIONS_FILE}: exceptions[${i}].path is required ("*" matches every file)`,
      );
    if (reason === undefined || reason === "")
      throw new Error(
        `${EXCEPTIONS_FILE}: exceptions[${i}].reason is required`,
      );
    return { rule, path: entryPath, reason };
  });
}

function isExcepted(
  finding: Finding,
  exceptions: Exception[],
): Exception | undefined {
  const file = finding.file.replace(/:\d+$/, "");
  return exceptions.find(
    (e) => e.rule === finding.rule && (e.path === "*" || e.path === file),
  );
}

function main(): number {
  const rootArg = process.argv.indexOf("--root");
  const root = resolve(
    rootArg === -1 ? "." : (process.argv[rootArg + 1] ?? "."),
  );
  const files: string[] = [];
  walk(root, root, 0, files);

  const configs = files.filter((f) =>
    (CONFIG_FILES as readonly string[]).includes(basename(f)),
  );
  const dockerfiles = files.filter((f) =>
    /^Dockerfile(\..+)?$/.test(basename(f)),
  );
  const findings: Finding[] = [];

  if (configs.length === 0) {
    findings.push({
      rule: "config-present",
      file: "(repo)",
      expected: "a railway.json or railway.toml",
      found: "none found",
    });
  }
  for (const file of configs) checkConfig(root, file, findings);
  for (const file of dockerfiles) checkDockerfile(root, file, findings);

  const exceptions = loadExceptions(root);
  const failures: Finding[] = [];
  const excepted: Array<{ finding: Finding; exception: Exception }> = [];
  for (const finding of findings) {
    const exception = isExcepted(finding, exceptions);
    if (exception) excepted.push({ finding, exception });
    else failures.push(finding);
  }

  console.log(
    `Railway standard check: ${configs.length} config file(s), ${dockerfiles.length} Dockerfile(s) in ${root}`,
  );
  for (const { finding, exception } of excepted) {
    console.log(
      `  excepted  [${finding.rule}] ${finding.file}: ${exception.reason}`,
    );
  }
  if (failures.length === 0) {
    console.log("PASS: matches the standard.");
    return 0;
  }
  console.log(`\nFAIL: ${failures.length} difference(s) from the standard:\n`);
  for (const f of failures) {
    console.log(`  ${f.file}  [${f.rule}]`);
    console.log(`    - expected: ${f.expected}`);
    console.log(`    + found:    ${f.found}`);
  }
  console.log(
    `\nFix the file, or record a deliberate deviation in ${EXCEPTIONS_FILE} ` +
      `({"exceptions":[{"rule":"<id>","path":"<file or *>","reason":"<why>"}]}). Rules:`,
  );
  for (const [id, text] of Object.entries(RULES))
    console.log(`  ${id}: ${text}`);
  return 1;
}

process.exit(main());
