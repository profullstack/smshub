import { describe, it, expect } from "vitest";
import { createSimGateway, digestAuthorization, simGatewayConfig, type Wire, type WireResponse } from "../sim-gateway";

const ENV = {
  SIM_GATEWAY_URL: "https://gw.test:18443",
  SIM_GATEWAY_USERNAME: "admin",
  SIM_GATEWAY_PASSWORD: "pw",
  SIM_GATEWAY_PORTS: "1,2",
  SIM_GATEWAY_USER_IDS: "u1, u2",
};
const CHALLENGE = 'Digest realm="gw", nonce="abc123", qop="auth", algorithm=MD5';
const json = (data: unknown): WireResponse => ({ status: 200, headers: {}, body: JSON.stringify(data) });

interface Seen {
  method: string;
  path: string;
  body?: Record<string, unknown>;
  authorization?: string;
}

/** A gateway that challenges every first request, then answers from `routes`. */
function fake(routes: (path: string, body: Record<string, unknown> | undefined, seen: Seen[]) => WireResponse) {
  const seen: Seen[] = [];
  const wire: Wire = async (url, method, body, authorization) => {
    if (!authorization) return { status: 401, headers: { "www-authenticate": CHALLENGE }, body: "" };
    const parsed = body ? (JSON.parse(body) as Record<string, unknown>) : undefined;
    const path = `${url.pathname}${url.search}`;
    seen.push({ method, path, body: parsed, authorization });
    return routes(path, parsed, seen);
  };
  let id = 100;
  return { seen, gateway: createSimGateway({ env: ENV, wire, sleep: async () => {}, nextId: () => ++id }) };
}

const PORTS = {
  error_code: 200,
  info: [
    { port: 1, reg: "REGISTER_OK", number: "16692324385" },
    { port: 2, reg: "REGISTER_OK", number: "16692339973" },
  ],
};

describe("simGatewayConfig", () => {
  it("is off until the URL and credentials are set", () => {
    expect(simGatewayConfig({})).toBeNull();
    expect(simGatewayConfig({ ...ENV, SIM_GATEWAY_PASSWORD: "" })).toBeNull();
    expect(simGatewayConfig({ ...ENV, SIM_GATEWAY_URL: "ftp://x" })).toBeNull();
    expect(simGatewayConfig(ENV)).toMatchObject({ ports: [1, 2], userIds: ["u1", "u2"], insecure: false });
  });

  it("only serves the accounts it names", () => {
    const { gateway } = fake(() => json({}));
    expect(gateway.enabledFor("u1")).toBe(true);
    expect(gateway.enabledFor("stranger")).toBe(false);
    expect(createSimGateway({ env: {} }).enabledFor("u1")).toBe(false);
  });
});

describe("digestAuthorization", () => {
  it("answers an RFC 2617 qop=auth challenge", () => {
    // The worked example from RFC 2617 section 3.5.
    const header = digestAuthorization(
      'Digest realm="testrealm@host.com", qop="auth,auth-int", nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093", opaque="5ccc069c403ebaf9f0171e9517f40e41"',
      "Mufasa",
      "Circle Of Life",
      "GET",
      "/dir/index.html",
      "0a4f113b"
    );
    expect(header).toContain('response="6629fae49393a05397450978507c4ef1"');
    expect(header).toContain('opaque="5ccc069c403ebaf9f0171e9517f40e41"');
  });
});

describe("send", () => {
  it("texts from the first registered SIM and confirms it left", async () => {
    const { seen, gateway } = fake((path) => {
      if (path.startsWith("/api/get_port_info")) return json(PORTS);
      if (path === "/api/send_sms") return json({ error_code: 202, task_id: 7, sms_in_queue: 1 });
      if (path === "/api/query_sms_result") return json({ error_code: 200, result: [{ port: 1, user_id: 101, status: "SENT_OK" }] });
      return { status: 404, headers: {}, body: "" };
    });
    const res = await gateway.send("+1 (408) 656-0000", "SMSHub alert: disk 91%");
    expect(res).toEqual({ success: true, from: "+16692324385", messageId: "sim:1:7" });
    const send = seen.find((s) => s.path === "/api/send_sms")!;
    expect(send.body).toEqual({ text: "SMSHub alert: disk 91%", port: [1], param: [{ number: "14086560000", user_id: 101 }] });
    expect(seen.find((s) => s.path === "/api/query_sms_result")!.body).toEqual({ user_id: [101] });
    expect(send.authorization).toMatch(/^Digest username="admin"/);
    // Commas in the query are encoded: the gateway fails digest auth on raw ones.
    expect(seen[0].path).toContain("info_type=reg%2Cnumber");
  });

  it("moves to the next SIM when one fails or is not registered", async () => {
    const { seen, gateway } = fake((path, body) => {
      if (path.startsWith("/api/get_port_info")) return json(PORTS);
      if (path === "/api/send_sms") return json({ error_code: 202, task_id: (body!.port as number[])[0] });
      if (path === "/api/query_sms_result") {
        const id = (body!.user_id as number[])[0];
        return json({ result: [{ user_id: id, status: id === 101 ? "SENT_FAILED" : "SENT_OK" }] });
      }
      return { status: 404, headers: {}, body: "" };
    });
    const res = await gateway.send("+14086560000", "hi");
    expect(res).toMatchObject({ success: true, from: "+16692339973", messageId: "sim:2:2" });
    expect(seen.filter((s) => s.path === "/api/send_sms")).toHaveLength(2);
  });

  it("ignores an older text's result while its own is still queued", async () => {
    const { gateway } = fake((path) => {
      if (path.startsWith("/api/get_port_info")) return json(PORTS);
      if (path === "/api/send_sms") return json({ error_code: 202, task_id: 4 });
      // The box's latest record belongs to an earlier text that failed.
      return json({ result: [{ user_id: 1, status: "SENT_FAILED" }] });
    });
    expect(await gateway.send("+14086560000", "hi")).toMatchObject({ success: true, from: "+16692324385", messageId: "sim:1:4" });
  });

  it("counts a text still queued after the polls as sent", async () => {
    const { gateway } = fake((path) => {
      if (path.startsWith("/api/get_port_info")) return json(PORTS);
      if (path === "/api/send_sms") return json({ error_code: 202, task_id: 3 });
      return json({ result: [] });
    });
    expect(await gateway.send("+14086560000", "hi")).toMatchObject({ success: true, messageId: "sim:1:3" });
  });

  it("fails cleanly with no registered SIM, a refusal, or a dead gateway", async () => {
    const none = fake(() => json({ error_code: 200, info: [{ port: 1, reg: "NO_SIM" }, { port: 2, reg: "SEARCHING_NETWORK" }] }));
    expect(await none.gateway.send("+14086560000", "hi")).toEqual({ success: false, error: "no SIM is registered on the gateway" });

    const refused = fake((path) => (path.startsWith("/api/get_port_info") ? json(PORTS) : json({ error_code: 500 })));
    expect((await refused.gateway.send("+14086560000", "hi")).error).toMatch(/refused/);

    const dead = createSimGateway({
      env: ENV,
      wire: async () => {
        throw new Error("connect ECONNREFUSED");
      },
    });
    expect(await dead.send("+14086560000", "hi")).toEqual({ success: false, error: "connect ECONNREFUSED" });
    expect(await createSimGateway({ env: {} }).send("+14086560000", "hi")).toMatchObject({ success: false });
  });

  it("answers a fresh challenge once when the box refuses a good answer", async () => {
    let refusals = 1;
    const wire: Wire = async (url, _method, _body, authorization) => {
      if (!authorization || refusals-- > 0) return { status: 401, headers: { "www-authenticate": CHALLENGE }, body: "" };
      if (url.pathname === "/api/get_port_info") return json(PORTS);
      if (url.pathname === "/api/send_sms") return json({ error_code: 202, task_id: 9 });
      return json({ result: [] });
    };
    const gateway = createSimGateway({ env: ENV, wire, sleep: async () => {} });
    expect(await gateway.send("+14086560000", "hi")).toMatchObject({ success: true, messageId: "sim:1:9" });
  });

  it("reports rejected credentials", async () => {
    const gateway = createSimGateway({ env: ENV, wire: async () => ({ status: 401, headers: { "www-authenticate": CHALLENGE }, body: "" }) });
    expect((await gateway.send("+14086560000", "hi")).error).toMatch(/credentials/);
  });
});

describe("optedOut", () => {
  const inbox = (sms: Array<{ incoming_sms_id: number; number: string; text: string }>) => fake(() => json({ error_code: 200, sms }));

  it("is true when the phone's latest keyword reply is STOP", async () => {
    const { gateway } = inbox([
      { incoming_sms_id: 1, number: "14086560000", text: "Hi" },
      { incoming_sms_id: 2, number: "+14086560000", text: "stop" },
      { incoming_sms_id: 3, number: "14086560000", text: "thanks" },
      { incoming_sms_id: 4, number: "14155550199", text: "START" },
    ]);
    expect(await gateway.optedOut("+14086560000")).toBe(true);
    expect(await gateway.optedOut("+14155550199")).toBe(false);
    expect(await gateway.optedOut("+12025550100")).toBe(false);
  });

  it("is false again after START", async () => {
    const { gateway } = inbox([
      { incoming_sms_id: 5, number: "14086560000", text: "STOP" },
      { incoming_sms_id: 9, number: "14086560000", text: "Start" },
    ]);
    expect(await gateway.optedOut("+14086560000")).toBe(false);
  });
});
