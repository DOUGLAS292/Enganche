import { test } from "node:test";
import assert from "node:assert/strict";
import { soloRecibeSms } from "./soloSms";

// Números de ejemplo, no reales.
test("sin OTP_SOLO_SMS nadie queda solo con SMS", () => {
  delete process.env.OTP_SOLO_SMS;
  assert.equal(soloRecibeSms("+573001112233"), false);
});

test("reconoce el número con o sin +57 y con espacios", () => {
  process.env.OTP_SOLO_SMS = "300 111 2233, +57 310 000 0000";
  assert.equal(soloRecibeSms("+573001112233"), true);
  assert.equal(soloRecibeSms("+573100000000"), true);
  assert.equal(soloRecibeSms("+573009998877"), false);
  delete process.env.OTP_SOLO_SMS;
});

test("ignora entradas mal escritas", () => {
  process.env.OTP_SOLO_SMS = ",,123,abc";
  assert.equal(soloRecibeSms("+573001112233"), false);
  delete process.env.OTP_SOLO_SMS;
});
