import { afterEach, expect, it, vi } from "vitest";
import { emailSender } from "@/lib/notify/email";
import { testMessage } from "@/lib/notify/templates";

afterEach(() => { vi.unstubAllGlobals(); });
const config = { ...process.env, EMAIL_PROVIDER:"brevo", BREVO_API_KEY:"fake", BREVO_SENDER_EMAIL:"sender@example.test" };
const ctx = { email:"reader@example.test", userId:"u", reminderId:"r", message:testMessage("email","https://example.test"), idempotencyKey:"reminder-r" };

it("uses a stable UUID and one recipient for Brevo retries", async () => {
  const post = vi.fn().mockResolvedValueOnce(new Response("{}", {status:429}))
    .mockResolvedValueOnce(Response.json({messageIds:["accepted"]}));
  vi.stubGlobal("fetch", post);
  const send = emailSender(config);
  expect(await send(ctx)).toMatchObject({ok:false,transient:true});
  expect(await send(ctx)).toEqual({ok:true,providerMessageId:"accepted"});
  const bodies = post.mock.calls.map(call => JSON.parse(call[1].body));
  expect(bodies[0]).toEqual(bodies[1]);
  expect(bodies[0].headers.idempotencyKey).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  expect(bodies[0].messageVersions).toEqual([{to:[{email:ctx.email}]}]);
});

it("does not expose the Resend owner address on a test-domain rejection", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({message:"You can only send testing emails to owner@example.test"}, {status:403})));
  const result = await emailSender({...process.env, EMAIL_PROVIDER:"resend",RESEND_API_KEY:"fake",EMAIL_FROM:"sender@example.test"})(ctx);
  expect(result).toMatchObject({ok:false,transient:false});
  expect(JSON.stringify(result)).not.toContain("owner@example.test");
});
