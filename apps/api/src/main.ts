import { createApp } from "./app.js";
import { MysqlPublicRepository } from "./repository.js";
async function main() {
  const repository = new MysqlPublicRepository();
  const app = await createApp(repository);
  await app.listen(
    Number(process.env.PORT || 3001),
    process.env.HOST || "127.0.0.1",
  );
}
void main().catch(() => {
  console.error("Unable to start public API. Check configuration.");
  process.exitCode = 1;
});
