import { Database } from "./domain/database.js";
import { Worker, alertTaskId, crawlTaskId } from "./domain/worker.js";

async function main() {
  const db = new Database();
  const worker = new Worker(db);
  let stopping = false;
  process.on("SIGINT", () => {
    stopping = true;
  });
  process.on("SIGTERM", () => {
    stopping = true;
  });
  while (!stopping) {
    const id = alertTaskId();
    await db.run(
      "INSERT IGNORE INTO task_queue(id,kind,payload) VALUES(?,'ALERTS','{}')",
      [id],
    );
    const crawlId = crawlTaskId();
    const keywords = (
      process.env.CRAWL_KEYWORDS ||
      "software engineer,data analyst,product manager"
    )
      .split(",")
      .map((keyword) => keyword.trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 8);
    if (keywords.length) {
      await db.run(
        "INSERT IGNORE INTO task_queue(id,kind,payload) VALUES(?,'CRAWL',?)",
        [crawlId, JSON.stringify({ keywords })],
      );
    }
    if (!(await worker.once()))
      await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  await db.close();
}
void main().catch(() => {
  console.error("Unable to start the task worker. Check configuration.");
  process.exitCode = 1;
});
