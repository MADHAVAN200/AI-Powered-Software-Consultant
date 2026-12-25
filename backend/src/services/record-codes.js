import { all, get, run, transaction } from "../config/db.js";
const tables = {
  REQ: "requirements",
  US: "user_stories",
  TC: "test_cases",
  BUG: "test_defects",
  KB: "knowledge_articles",
  RSK: "project_risks",
};
export async function nextRecordCode(projectId, prefix) {
  const table = tables[prefix];
  if (!table) throw new Error("Unknown code namespace");
  return transaction(async () => {
    let max = 0;
    for (const row of await all(`SELECT code FROM ${table} WHERE project_id=?`, [projectId])) {
      const match = new RegExp(`^${prefix}-(\\d+)$`, "i").exec(row.code || "");
      if (match) max = Math.max(max, Number(match[1]));
    }
    await run(
      `INSERT INTO record_sequences VALUES(?,?,?) ON CONFLICT(project_id,namespace) DO UPDATE SET value=max(record_sequences.value,excluded.value-1)+1`,
      [projectId, prefix, max + 1],
    );
    // Existing sequences advance beyond all manual codes too. Gaps are intentional.
    const row = await get("SELECT value FROM record_sequences WHERE project_id=? AND namespace=?", [
      projectId,
      prefix,
    ]);
    return `${prefix}-${String(row.value).padStart(3, "0")}`;
  });
}
