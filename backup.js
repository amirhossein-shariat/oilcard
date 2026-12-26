const { DatabaseSync, backup } = require("node:sqlite");
const { mkdirSync } = require("node:fs");
async function main() {
  process.umask(0o077);
  const source = new DatabaseSync(process.env.DB_FILE || "data/app.sqlite", {
    readOnly: true,
  });
  const dir = process.env.BACKUP_DIR || "data/backups";
  mkdirSync(dir, { recursive: true });
  const file =
    dir +
    "/oilcard-" +
    new Date().toISOString().replaceAll(":", "-") +
    ".sqlite";
  try {
    await backup(source, file);
  } finally {
    source.close();
  }
  const copy = new DatabaseSync(file, { readOnly: true });
  try {
    if (
      copy.prepare("PRAGMA integrity_check").get().integrity_check !== "ok" ||
      copy.prepare("PRAGMA foreign_key_check").get()
    )
      throw Error("Invalid snapshot");
    console.log("Verified snapshot", file);
  } finally {
    copy.close();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
