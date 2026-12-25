import test from "node:test";
import assert from "node:assert/strict";
import {
  Identity,
  email,
  password,
  equal,
  safeUser,
} from "../../apps/api/dist/domain/identity.js";
import { Database } from "../../apps/api/dist/domain/database.js";

test("AUTH-01 enforces password policy and strips sensitive fields", () => {
  assert.throws(() => password("short"));
  assert.throws(() => password("abc123"));
  assert.throws(() => password("12345678!"));
  assert.throws(() => password("Abcdefgh"));
  assert.equal(password("Abcdefg!"), "Abcdefg!");
  assert.equal(password("Àbcdefg!"), "Àbcdefg!");
  assert.equal(password("A".repeat(29) + "!"), "A".repeat(29) + "!");
  assert.throws(() => password("A".repeat(30) + "!"));
  assert.throws(() => password("A" + "密".repeat(24) + "!"));
  assert.equal(email(" Person@Example.test "), "person@example.test");
  assert.throws(() => email("not an email"));
  const cleaned = safeUser({
    id: "u",
    username: "name",
    role: "CANDIDATE",
    isVerified: false,
    email: "private",
    passwordHash: "secret",
    phone: "private",
  });
  assert.equal(cleaned.id, "u");
  assert.equal(cleaned.username, "name");
  assert.equal(cleaned.role, "CANDIDATE");
  assert.equal(cleaned.isVerified, false);
  assert.equal(cleaned.isRootAdmin, false);
  assert.equal("email" in cleaned, false);
  assert.equal("passwordHash" in cleaned, false);
  assert.equal("phone" in cleaned, false);
});
test("AUTH-02 signed double-submit tokens reject Unicode and tampering safely", () => {
  assert.equal(equal("é", "a"), false);
  const identity = new Identity({}, "x".repeat(32));
  const token = identity.csrf();
  identity.checkCsrf(token, token);
  assert.throws(() => identity.checkCsrf(token, token + "a"));
  assert.throws(() => identity.checkCsrf("a.é", "a.é"));
  assert.throws(() => new Identity({}, "weak"));
});
test("DATA-01 schema repository rejects unknown identifiers before querying", async () => {
  const db = new Database();
  assert.throws(() => db.fields("users; DROP TABLE users"));
  await assert.rejects(db.write("users", { injected: true }));
  await assert.rejects(db.write("users", { isVerified: "false" }));
  await assert.rejects(db.delete("users", {}));
  assert.deepEqual(
    db.map("user_profiles", {
      user_id: "u",
      languages: '["vi"]',
      profile_completeness: 20,
    }),
    { userId: "u", languages: ["vi"], profileCompleteness: 20 },
  );
});
