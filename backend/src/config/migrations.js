import { all, get, run, exec, transaction } from "./db.js";
const fields = {
  documents: {
    category: "TEXT DEFAULT 'technical'",
    doc_type: "TEXT DEFAULT 'document'",
    summary: "TEXT",
    tags: "TEXT DEFAULT '[]'",
    metadata: "TEXT DEFAULT '{}'",
    created_by: "TEXT",
    reviewer_id: "TEXT",
    current_version: "INTEGER DEFAULT 1",
    ai_quality_score: "REAL",
    ai_grammar_score: "REAL",
    ai_completeness_score: "REAL",
    ai_technical_score: "REAL",
  },
  document_versions: { project_id: "TEXT", title: "TEXT", change_summary: "TEXT" },
  document_comments: { project_id: "TEXT", author_name: "TEXT", body: "TEXT" },
  document_approvals: {
    project_id: "TEXT",
    approver_name: "TEXT",
    notes: "TEXT",
    decided_at: "TEXT",
  },
  document_reviews: {
    project_id: "TEXT",
    overall_score: "REAL",
    grammar_score: "REAL",
    completeness_score: "REAL",
    technical_score: "REAL",
    readability_score: "REAL",
    missing_sections: "TEXT DEFAULT '[]'",
    suggestions: "TEXT DEFAULT '[]'",
    summary: "TEXT",
    created_at: "TEXT",
  },
  document_templates: {
    project_id: "TEXT",
    category: "TEXT DEFAULT 'technical'",
    doc_type: "TEXT DEFAULT 'document'",
    title: "TEXT",
  },
};
export async function migrateWorkflows() {
  await transaction(async () => {
    if (await get("SELECT version FROM schema_migrations WHERE version=2")) return;
    for (const [table, columns] of Object.entries(fields)) {
      const present = new Set((await all(`PRAGMA table_info(${table})`)).map((c) => c.name));
      for (const [column, type] of Object.entries(columns))
        if (!present.has(column)) await exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
    for (const child of [
      "document_versions",
      "document_comments",
      "document_reviews",
      "document_approvals",
    ]) {
      await run(
        `UPDATE ${child} SET project_id=(SELECT project_id FROM documents WHERE id=${child}.document_id) WHERE project_id IS NULL`,
      );
    }
    const relations = [
      ["document_versions", "document_id", "documents"],
      ["document_comments", "document_id", "documents"],
      ["document_reviews", "document_id", "documents"],
      ["document_approvals", "document_id", "documents"],
      ["requirement_versions", "requirement_id", "requirements"],
      ["requirement_comments", "requirement_id", "requirements"],
      ["requirement_attachments", "requirement_id", "requirements"],
      ["user_stories", "requirement_id", "requirements"],
      ["acceptance_criteria", "requirement_id", "requirements"],
      ["acceptance_criteria", "story_id", "user_stories"],
      ["database_columns", "table_id", "database_tables"],
    ];
    for (const [child, column, parent] of relations) {
      const columns = await all(`PRAGMA table_info(${child})`);
      if (!columns.some((c) => c.name === column)) continue;
      const hasProject = columns.some((c) => c.name === "project_id");
      for (const event of ["INSERT", "UPDATE"])
        await exec(`CREATE TRIGGER IF NOT EXISTS guard_${child}_${column}_${event} BEFORE ${event} ON ${child}
    WHEN NEW.${column} IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ${parent} WHERE id=NEW.${column}${hasProject ? " AND project_id=NEW.project_id" : ""})
    BEGIN SELECT RAISE(ABORT,'Parent record must belong to the same project'); END;`);
      await exec(
        `CREATE TRIGGER IF NOT EXISTS cascade_${parent}_${child}_${column} AFTER DELETE ON ${parent} BEGIN DELETE FROM ${child} WHERE ${column}=OLD.id; END;`,
      );
    }
    await run("INSERT INTO schema_migrations VALUES(2,?)", [new Date().toISOString()]);
  });
  await transaction(async () => {
    if (await get("SELECT version FROM schema_migrations WHERE version=3")) return;
    const tables = await all(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
    );
    for (const { name: table } of tables) {
      if (!/^[a-z_]+$/.test(table)) continue;
      const fields = new Set((await all(`PRAGMA table_info(${table})`)).map((c) => c.name));
      if (fields.has("project_id")) {
        for (const event of ["INSERT", "UPDATE"])
          await exec(`CREATE TRIGGER IF NOT EXISTS project_guard_${table}_${event} BEFORE ${event} ON ${table}
          WHEN NEW.project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM projects WHERE id=NEW.project_id)
          BEGIN SELECT RAISE(ABORT,'Project does not exist'); END;`);
        await exec(
          `CREATE TRIGGER IF NOT EXISTS project_immutable_${table} BEFORE UPDATE OF project_id ON ${table} WHEN OLD.project_id IS NOT NEW.project_id BEGIN SELECT RAISE(ABORT,'Record project cannot be changed'); END;`,
        );
        await exec(
          `CREATE TRIGGER IF NOT EXISTS project_cascade_${table} AFTER DELETE ON projects BEGIN DELETE FROM ${table} WHERE project_id=OLD.id; END;`,
        );
      }
      if (fields.has("code") && fields.has("project_id") && fields.has("id")) {
        for (const event of ["INSERT", "UPDATE"])
          await exec(`CREATE TRIGGER IF NOT EXISTS code_guard_${table}_${event} BEFORE ${event} ON ${table}
          WHEN NEW.code IS NOT NULL AND NEW.code!='' ${event === "UPDATE" ? "AND (NEW.code IS NOT OLD.code OR NEW.project_id IS NOT OLD.project_id)" : ""}
          AND EXISTS(SELECT 1 FROM ${table} WHERE project_id=NEW.project_id AND code=NEW.code AND id!=NEW.id)
          BEGIN SELECT RAISE(ABORT,'Record code already exists in this project'); END;`);
      }
    }
    await exec(`CREATE TRIGGER IF NOT EXISTS document_version_unique BEFORE INSERT ON document_versions
      WHEN EXISTS(SELECT 1 FROM document_versions WHERE document_id=NEW.document_id AND version=NEW.version)
      BEGIN SELECT RAISE(ABORT,'Document version already exists'); END;`);
    await exec(
      `CREATE TRIGGER IF NOT EXISTS document_sections_parent BEFORE INSERT ON document_sections WHEN NOT EXISTS(SELECT 1 FROM documents WHERE id=NEW.document_id) BEGIN SELECT RAISE(ABORT,'Document does not exist'); END;`,
    );
    await exec(
      `CREATE TRIGGER IF NOT EXISTS document_sections_delete AFTER DELETE ON documents BEGIN DELETE FROM document_sections WHERE document_id=OLD.id; END;`,
    );
    await exec(
      `CREATE TRIGGER IF NOT EXISTS database_indexes_delete AFTER DELETE ON database_tables BEGIN DELETE FROM database_indexes WHERE table_id=OLD.id; END;`,
    );
    await run("INSERT INTO schema_migrations VALUES(3,?)", [new Date().toISOString()]);
  });

  await transaction(async () => {
    if (await get("SELECT version FROM schema_migrations WHERE version=4")) return;
    const additions = {
      documents: ["responsible", "audience"],
      architecture_services: ["responsible", "purpose"],
      database_tables: ["responsible", "data_classification", "retention_policy"],
      api_endpoints: ["responsible", "access_policy"],
      repo_metadata: ["responsible", "purpose", "visibility"],
      ui_screens: ["audience", "purpose", "design_url"],
      project_risks: ["review_date"],
      team_members: ["department", "responsibilities"],
      test_cases: ["procedure_text", "actual_result"],
      knowledge_articles: ["audience"],
    };
    for (const [table, names] of Object.entries(additions)) {
      const linked = table !== "team_members";
      if (linked) names.push("related_requirement_id");
      const present = new Set((await all(`PRAGMA table_info(${table})`)).map((c) => c.name));
      for (const name of names)
        if (!present.has(name)) await exec(`ALTER TABLE ${table} ADD COLUMN ${name} TEXT`);
      if (!linked) continue;
      await exec(`CREATE INDEX IF NOT EXISTS idx_${table}_related ON ${table}(project_id, related_requirement_id);
        CREATE TRIGGER IF NOT EXISTS unlink_${table}_requirement AFTER DELETE ON requirements
        BEGIN UPDATE ${table} SET related_requirement_id=NULL WHERE project_id=OLD.project_id AND related_requirement_id=OLD.id; END;`);
      for (const event of ["INSERT", "UPDATE"])
        await exec(`CREATE TRIGGER IF NOT EXISTS check_${table}_requirement_${event}
        BEFORE ${event} ON ${table} WHEN NEW.related_requirement_id IS NOT NULL AND NOT EXISTS
        (SELECT 1 FROM requirements WHERE id=NEW.related_requirement_id AND project_id=NEW.project_id)
        BEGIN SELECT RAISE(ABORT,'Requirement is outside this project'); END;`);
    }
    await run("INSERT INTO schema_migrations VALUES(4,?)", [new Date().toISOString()]);
  });
}
