#!/usr/bin/env node
// Проверка агентов в .claude/agents: frontmatter, скиллы, allowlist оркестратора.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, basename } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const agentsDir = join(root, ".claude/agents");
const skillsDir = join(root, ".claude/skills");
const MODELS = new Set(["opus", "sonnet", "haiku", "fable", "inherit"]);
const errors = [];

function frontmatter(text, file) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) { errors.push(`${file}: нет frontmatter`); return {}; }
  const fm = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) fm[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return fm;
}

const list = (v) => (v ? v.replace(/^\[|\]$/g, "") : "")
  .split(/,(?![^(]*\))/).map((s) => s.trim()).filter(Boolean);

const files = existsSync(agentsDir) ? readdirSync(agentsDir).filter((f) => f.endsWith(".md")) : [];
if (files.length === 0) { console.error("no agents found"); process.exit(1); }

const agents = {};
for (const f of files) {
  const fm = frontmatter(readFileSync(join(agentsDir, f), "utf8"), f);
  const name = basename(f, ".md");
  agents[name] = fm;
  if (fm.name !== name) errors.push(`${f}: name "${fm.name}" не совпадает с именем файла`);
  if (!fm.description) errors.push(`${f}: пустой description`);
  if (!MODELS.has(fm.model)) errors.push(`${f}: недопустимая model "${fm.model}"`);
  for (const s of list(fm.skills)) {
    if (!existsSync(join(skillsDir, s, "SKILL.md"))) errors.push(`${f}: скилл "${s}" не найден`);
  }
}

const orch = agents.orchestrator;
if (!orch) errors.push("нет агента orchestrator");
else {
  if (orch.model !== "opus") errors.push("orchestrator: model должна быть opus");
  const call = list(orch.tools).find((t) => t.startsWith("Agent("));
  const allowed = new Set(call ? list(call.slice(6, -1)) : []);
  const expected = new Set([...Object.keys(agents).filter((n) => n !== "orchestrator"), "Explore"]);
  for (const n of expected) if (!allowed.has(n)) errors.push(`orchestrator: "${n}" нет в Agent(...)`);
  for (const n of allowed) if (!expected.has(n)) errors.push(`orchestrator: в Agent(...) лишний "${n}"`);
}

for (const [n, fm] of Object.entries(agents)) {
  if (n === "orchestrator") continue;
  if (fm.tools) {
    if (list(fm.tools).some((t) => t === "Agent" || t.startsWith("Agent("))) errors.push(`${n}: Agent запрещён субагентам`);
  } else if (!list(fm.disallowedTools).includes("Agent")) {
    errors.push(`${n}: без tools нужен disallowedTools: Agent`);
  }
}

if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log(`OK: ${files.length} agents`);
