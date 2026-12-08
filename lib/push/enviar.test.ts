import { test } from "node:test";
import assert from "node:assert/strict";
import { endpointPermitido } from "./enviar";

test("push: solo servicios de notificaciones de navegadores, siempre por https", () => {
  assert.equal(endpointPermitido("https://fcm.googleapis.com/fcm/send/abc"), true);
  assert.equal(endpointPermitido("https://updates.push.services.mozilla.com/wpush/v2/abc"), true);
  assert.equal(endpointPermitido("https://web.push.apple.com/abc"), true);
  assert.equal(endpointPermitido("http://fcm.googleapis.com/x"), false);
  assert.equal(endpointPermitido("https://evil.com/fcm.googleapis.com"), false);
  assert.equal(endpointPermitido("https://fcm.googleapis.com.evil.com/x"), false);
  assert.equal(endpointPermitido("https://169.254.169.254/latest"), false);
  assert.equal(endpointPermitido("no es url"), false);
});
