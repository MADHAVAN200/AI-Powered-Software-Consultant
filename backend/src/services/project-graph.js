import { all } from "../config/db.js";
import { writableModules } from "../config/module-tables.js";

// Only these business fields can enter the graph. IDs are used for joins, never as evidence.
const sources = [
  ["project", "projects", "project", "name description tech_stack repo_url"],
  [
    "project",
    "project_overview",
    "project overview",
    "client_name business_domain expected_outcome timeline problem_statement",
  ],
  [
    "requirements",
    "requirements",
    "requirement",
    "title code description module category priority status business_rule validation",
  ],
  [
    "requirements",
    "user_stories",
    "user story",
    "i_want code as_role so_that status requirement_id",
  ],
  [
    "documentation",
    "documents",
    "document",
    "title doc_type category status responsible audience summary content_md related_requirement_id linked_artifact_id",
  ],
  ["artifacts", "artifacts", "artifact", "title kind content_md"],
  [
    "architecture",
    "architecture_services",
    "service",
    "name purpose responsible type runtime status related_requirement_id",
  ],
  [
    "database",
    "database_tables",
    "database table",
    "table_name schema_name description responsible data_classification retention_policy related_requirement_id",
  ],
  [
    "api",
    "api_endpoints",
    "API endpoint",
    "path method summary version responsible access_policy status related_requirement_id",
  ],
  [
    "repository",
    "repo_metadata",
    "repository",
    "repo_url purpose responsible default_branch visibility related_requirement_id",
  ],
  ["repository", "repo_pull_requests", "pull request", "title pr_number branch status"],
  ["uiux", "ui_screens", "screen", "name route purpose audience status related_requirement_id"],
  [
    "tests",
    "test_cases",
    "test case",
    "title code module category preconditions procedure_text expected_result actual_result tester env priority status req_code related_requirement_id",
  ],
  [
    "risks",
    "project_risks",
    "risk",
    "title code category owner description likelihood impact mitigation contingency review_date status related_requirement_id",
  ],
  [
    "knowledge",
    "knowledge_articles",
    "knowledge article",
    "title code category owner audience content_md related_requirement_id",
  ],
  ["team", "team_members", "team member", "name role department responsibilities capacity_pct"],
];

const normalize = (value) =>
  String(value ?? "")
    .trim()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .toLowerCase();
const words = (value) => normalize(value).match(/[\p{L}\p{N}]+(?:[-_][\p{L}\p{N}]+)*/gu) ?? [];
const ignored = new Set(
  "is in to at of on do be it by as or an me my we was will would could should which what who does where when why how for can are show tell list this the that about from and has have all our with linked related any please give its their there saved".split(
    " ",
  ),
);
const terms = (question) =>
  [...new Set(words(question).filter((w) => w.length > 1 && !ignored.has(w)))].slice(0, 24);

function uniqueIndex(nodes, field) {
  const map = new Map();
  for (const node of nodes) {
    const key = normalize(node.facts[field]);
    if (key) map.set(key, map.has(key) ? null : node);
  }
  return map;
}

function safeRepo(value) {
  try {
    const url = new URL(value);
    if (["http:", "https:"].includes(url.protocol)) return url.host + url.pathname;
  } catch {
    /* skip legacy credentials or non-URL strings */
  }
  return "";
}

function rank(node, query) {
  const title = new Set(words(node.title));
  const kind = new Set(words(node.kind + " " + node.module));
  if (node.module === "documentation") kind.add("docs");
  if (node.module === "uiux") {
    kind.add("ui");
    kind.add("ux");
  }
  if (node.module === "repository") kind.add("repo");
  const attributes = new Set(words(Object.keys(node.facts).map(label).join(" ")));
  const body = normalize(Object.values(node.facts).join(" "));
  node.score = query.reduce(
    (score, term) =>
      score +
      (normalize(node.facts.code) === term
        ? 100
        : title.has(term)
          ? 10
          : kind.has(term) || kind.has(term.replace(/s$/, ""))
            ? 3
            : attributes.has(term) || body.includes(term)
              ? 1
              : 0),
    0,
  );
}

// Page by rowid so long documents only stay in memory while scoring a batch.
async function* projectRows(table, fields, projectId) {
  const scope = table === "projects" ? "id" : "project_id";
  let cursor;
  while (true) {
    const rows = await all(
      `SELECT rowid AS cursor,id,${fields.join(",")} FROM ${table} WHERE ${scope}=? ${cursor == null ? "" : "AND rowid<?"} ORDER BY rowid DESC LIMIT 64`,
      cursor == null ? [projectId] : [projectId, cursor],
    );
    yield* rows;
    if (rows.length < 64) return;
    cursor = rows.at(-1).cursor;
  }
}

function excerpt(value, query) {
  if (typeof value !== "string" || value.length <= 800) return value;
  const text = value.toLowerCase();
  const hit = query.map((term) => text.indexOf(term)).find((i) => i >= 0) ?? 0;
  const start = Math.max(0, hit - 200);
  return (
    (start ? "..." : "") +
    value.slice(start, start + 800) +
    (start + 800 < value.length ? "..." : "")
  );
}

export async function projectGraph(projectId, role, question, previous = "") {
  const recordCode = /^(?:req|tc|rsk|kb|us)-\d+$/i;
  const query = terms(question);
  if (
    !query.some((term) => recordCode.test(term)) &&
    /\b(it|its|those|these|they|their|them|that)\b/i.test(question)
  )
    query.push(...terms(previous));
  const allowed = new Set(["project", ...(writableModules[role] ?? [])]);
  if (role !== "qa_engineer") allowed.add("documentation");
  if (["project_manager", "business_analyst"].includes(role)) allowed.add("requirements");
  if (role === "project_manager") allowed.add("artifacts");
  const nodes = [],
    byId = new Map(),
    edges = [];
  for (const [module, table, kind, columns] of sources) {
    // Editors who can choose a requirement in a form can look it up by title and code.
    const referenceOnly = table === "requirements" && !allowed.has(module) && role !== "client";
    if (!allowed.has(module) && !referenceOnly) continue;
    const fields = referenceOnly ? ["title", "code"] : columns.split(" ");
    for await (const row of projectRows(table, fields, projectId)) {
      const facts = {};
      for (const field of fields) {
        if (field.endsWith("_id")) continue;
        const value = field === "repo_url" ? safeRepo(row[field]) : row[field];
        if (value != null && value !== "" && value !== "[]") facts[field] = value;
      }
      const title = String(facts[fields[0]] ?? kind).slice(0, 160);
      const node = {
        table,
        module,
        kind,
        title,
        facts,
        links: [],
        requirement: row.related_requirement_id ?? row.requirement_id,
        artifact: row.linked_artifact_id,
      };
      rank(node, query);
      for (const field of Object.keys(facts)) facts[field] = excerpt(facts[field], query);
      nodes.push(node);
      byId.set(table + ":" + row.id, node);
    }
  }
  const people = uniqueIndex(
    nodes.filter((n) => n.table === "team_members"),
    "name",
  );
  const codes = uniqueIndex(
    nodes.filter((n) => n.table === "requirements"),
    "code",
  );
  function link(from, relation, to) {
    if (!from || !to || from === to) return;
    from.links.push(to);
    to.links.push(from);
    edges.push({ from, relation, to });
  }
  for (const node of nodes) {
    link(
      node,
      "relates to",
      node.requirement
        ? byId.get("requirements:" + node.requirement)
        : codes.get(normalize(node.facts.req_code)),
    );
    link(node, "uses", byId.get("artifacts:" + node.artifact));
    link(
      node,
      "assigned to",
      people.get(normalize(node.facts.responsible || node.facts.owner || node.facts.tester)),
    );
  }
  if (allowed.has("requirements")) {
    for (const row of await all(
      "SELECT requirement_id,depends_on_id FROM requirement_dependencies WHERE project_id=?",
      [projectId],
    ))
      link(
        byId.get("requirements:" + row.requirement_id),
        "depends on",
        byId.get("requirements:" + row.depends_on_id),
      );
  }

  const codesInQuery = query.filter((term) => recordCode.test(term));
  const byScore = (a, b) => b.score - a.score;
  const ranked = nodes
    .filter((n) =>
      codesInQuery.length ? codesInQuery.includes(normalize(n.facts.code)) : n.score > 0,
    )
    .sort(byScore);
  const selected = new Set(codesInQuery.length ? ranked : []);
  // A requirement code plus a named record type is a scoped link lookup.
  // Only count actual edges, never similar titles or words in the description.
  const requestedKinds = new Set();
  if (ranked.length === 1 && codesInQuery.length && ranked[0].table === "requirements") {
    for (const [module, , kind, fields] of sources) {
      if (!fields.includes("related_requirement_id")) continue;
      const names = words(kind + " " + module);
      if (query.some((term) => names.includes(term) || names.includes(term.replace(/s$/, ""))))
        requestedKinds.add(kind);
    }
  }
  const requestedLinks = [...requestedKinds].map((kind) => ({
    kind,
    matches: ranked[0].links.filter((node) => node.kind === kind),
  }));
  const linkMissing =
    requestedLinks.length > 0 && requestedLinks.every((link) => !link.matches.length);
  for (const { matches } of requestedLinks) if (matches.length) selected.add(matches[0]);
  // Keep the path to every match. In particular, an assigned person is two
  // edges from the requirement that led us to the document, test or risk.
  for (const node of ranked.slice(0, 3)) {
    selected.add(node);
    const neighbors = node.links
      .filter((n) => !requestedKinds.size || requestedKinds.has(n.kind))
      .sort(byScore);
    const paths = neighbors.map((via) => ({
      via,
      matches: via.links
        .filter(
          (to) =>
            to !== node &&
            to.score > 0 &&
            (via.table === "requirements" || to.table === "team_members"),
        )
        .sort(byScore),
    }));
    for (const { via, matches } of paths) {
      // The parent requirement supplies the context for an assigned record even
      // when only its owner or a sibling matched the question.
      if (!via.score && !matches.length && via.table !== "requirements") continue;
      selected.add(via);
      for (const to of matches.slice(0, 4)) selected.add(to);
    }
    // Include direct related records for open-ended questions. A targeted
    // question with a relevant path does not need every unrelated sibling.
    if (
      !paths.some((p) => p.via.score || p.matches.length) ||
      /\b(all|everything|overview)\b/i.test(question)
    )
      for (const neighbor of neighbors.slice(0, 11)) selected.add(neighbor);
  }
  for (const node of ranked.slice(0, 12)) selected.add(node);
  const records = [],
    refs = new Map();
  let budget = 18000;
  for (const node of selected) {
    if (records.length >= 12) break;
    const ref = "S" + (records.length + 1);
    // An anchor's own fields do not prove anything about a missing link.
    const facts = linkMissing ? { code: node.facts.code } : node.facts;
    const record = { ref, kind: node.kind, title: node.title, facts };
    const size = JSON.stringify(record).length;
    if (size > budget) continue;
    budget -= size;
    records.push(record);
    refs.set(node, ref);
  }
  const relationships = edges
    .filter((e) => refs.has(e.from) && refs.has(e.to))
    .slice(0, 40)
    .map((e) => ({ from: refs.get(e.from), relation: e.relation, to: refs.get(e.to) }));
  const linkedRecords = requestedLinks.map(({ kind, matches }) => ({
    kind,
    availableCount: matches.length,
    sources: matches.filter((node) => refs.has(node)).map((node) => refs.get(node)),
  }));
  return { records, relationships, linkedRecords };
}

const plain = (text) =>
  String(text)
    .replace(/\s+/g, " ")
    .replace(/[\\`*_{}\[\]()<>!|~]/g, "\\$&");
const labels = {
  content_md: "content",
  responsible: "owner",
  validation: "acceptance criteria",
  capacity_pct: "availability (%)",
  env: "environment",
  procedure_text: "test steps",
  timeline: "target delivery date",
  req_code: "requirement",
  tech_stack: "technology",
  repo_url: "repository",
};
const label = (key) => labels[key] ?? key.replaceAll("_", " ");

export function localAnswer(graph, question) {
  const focus = [
    [/owner|owns?|responsible|assigned|maintainer|author|who/i, ["responsible", "owner", "tester"]],
    [/accept|approv|validation|criteria/i, ["validation", "business_rule"]],
    [/mitigat|reduce|prevent|contingency/i, ["mitigation", "contingency"]],
    [/when|review date|deadline|delivery date/i, ["review_date", "timeline"]],
    [/status|progress|stage/i, ["status"]],
    [/actual|result|expected|failed/i, ["actual_result", "expected_result"]],
    [/audience|readers/i, ["audience"]],
    [/retention|keep/i, ["retention_policy"]],
  ]
    .filter(([pattern]) => pattern.test(question))
    .flatMap(([, fields]) => fields);
  const answers = graph.linkedRecords
    .filter((link) => !link.availableCount)
    .map((link) => "No linked " + link.kind + " record is available for this requirement.");
  for (const { ref, title, facts } of graph.records.slice(0, 6)) {
    const matches = focus
      .filter((key) => facts[key] != null)
      .map((key) => label(key) + " — " + facts[key]);
    if (matches.length)
      answers.push(plain(title) + " (" + ref + ") · " + plain(matches.join(" · ").slice(0, 450)));
  }
  return (
    "**Local record lookup**\n\n" +
    (answers.length ? answers.join("  \n") + "\n\n" : "") +
    "**Matching records and saved links**\n" +
    sourceList(graph, true)
  );
}

export function sourceList(graph, local) {
  const lines = graph.records.slice(0, local ? 6 : 12).map(({ ref, kind, title, facts }) => {
    const detail = Object.entries(facts)
      .filter(([key, value]) => key !== "code" && value !== title)
      .map(([key, value]) => label(key) + " — " + value)
      .join(" · ");
    return (
      "- **" +
      ref +
      "** " +
      kind +
      " · " +
      plain(facts.code ? facts.code + " " + title : title) +
      (local && detail
        ? "  \n  " + plain(detail.slice(0, 650)) + (detail.length > 650 ? "…" : "")
        : "")
    );
  });
  const links = graph.relationships
    .filter((e) => !local || (+e.from.slice(1) <= 6 && +e.to.slice(1) <= 6))
    .map((e) => e.from + " " + e.relation + " " + e.to);
  if (links.length) lines.push("\n" + links.join(" · "));
  return lines.join("\n");
}
