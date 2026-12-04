import assert from "node:assert";
import { test } from "node:test";
import { CerberusKeyBalancer } from "./key-balancer.js";

test("CerberusKeyBalancer: rotação round-robin de chaves do Google", () => {
  const balancer = new CerberusKeyBalancer(["key1", "key2", "key3"]);

  assert.strictEqual(balancer.getAvailableGoogleKey(), "key1");
  assert.strictEqual(balancer.getAvailableGoogleKey(), "key2");
  assert.strictEqual(balancer.getAvailableGoogleKey(), "key3");
  assert.strictEqual(balancer.getAvailableGoogleKey(), "key1");
});

test("CerberusKeyBalancer: aplica cooldown em caso de rate limit (429)", () => {
  const balancer = new CerberusKeyBalancer(["keyA", "keyB"]);

  assert.strictEqual(balancer.getAvailableGoogleKey(), "keyA");
  balancer.reportRateLimit("google", "keyA");

  // keyA está em cooldown; a próxima chamada deve retornar keyB
  assert.strictEqual(balancer.getAvailableGoogleKey(), "keyB");
});

test("CerberusKeyBalancer: rotação e cooldown de múltiplas chaves do Groq", () => {
  const balancer = new CerberusKeyBalancer([], ["gkey1", "gkey2"]);

  assert.strictEqual(balancer.getAvailableGroqKey(), "gkey1");
  assert.strictEqual(balancer.getAvailableGroqKey(), "gkey2");
  assert.strictEqual(balancer.getAvailableGroqKey(), "gkey1");

  balancer.reportRateLimit("groq", "gkey1");
  assert.strictEqual(balancer.getAvailableGroqKey(), "gkey2");
});

test("CerberusKeyBalancer: rotação e cooldown de múltiplas chaves do NVIDIA NIM", () => {
  const balancer = new CerberusKeyBalancer([], [], ["nv1", "nv2"]);

  assert.strictEqual(balancer.getAvailableNvidiaKey(), "nv1");
  assert.strictEqual(balancer.getAvailableNvidiaKey(), "nv2");
  assert.strictEqual(balancer.getAvailableNvidiaKey(), "nv1");

  balancer.reportRateLimit("nvidia", "nv1");
  assert.strictEqual(balancer.getAvailableNvidiaKey(), "nv2");
});
