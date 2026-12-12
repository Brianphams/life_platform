import test from "node:test";
import assert from "node:assert/strict";
import { MediaController } from "../../apps/api/dist/domain/media-controller.js";

test("public profile image is readable without a session; unattached image stays private", async () => {
  const previous = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "test-only-auth-secret-that-is-long-enough-1234";
  const key = "00000000-0000-4000-8000-000000000001.png";
  const bytes = Buffer.from("image bytes");
  let publicProfile = true;
  const db = {
    record: async (table) =>
      table === "stored_files"
        ? { ownerId: "owner", mimeType: "image/png" }
        : null,
    one: async (query) =>
      query.includes("FROM user_profiles")
        ? publicProfile
          ? { user_id: "owner", profile_visibility: "PUBLIC" }
          : null
        : query.includes("FROM stored_file_contents")
          ? { content: bytes }
          : null,
    records: async () => [],
  };
  const controller = new MediaController(db);
  const headers = new Map();
  const response = { setHeader: (name, value) => headers.set(name, value) };
  const request = { headers: {}, cookies: {} };
  try {
    const image = await controller.image(request, key, response);
    const chunks = [];
    for await (const chunk of image.getStream()) chunks.push(chunk);
    assert.deepEqual(Buffer.concat(chunks), bytes);
    assert.equal(headers.get("Content-Type"), "image/png");
    publicProfile = false;
    await assert.rejects(
      controller.image(request, key, response),
      (error) => error.status === 404,
    );
  } finally {
    if (previous === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = previous;
  }
});
