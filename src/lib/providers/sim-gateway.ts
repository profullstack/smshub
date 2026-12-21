/**
 * The house SIM gateway: a Dinstar UC2000 GSM box holding our own SIM cards.
 * It texts from real mobile numbers, so nothing here touches Telnyx.
 *
 * It is not a provider customers can pick. The SIMs are ordinary mobile lines,
 * so only the accounts named in SIM_GATEWAY_USER_IDS may send through them,
 * and only as alerts (src/lib/alerts/service.ts).
 *
 *   SIM_GATEWAY_URL           https://<forward>:18443 (the box is on a private LAN)
 *   SIM_GATEWAY_USERNAME      digest auth user
 *   SIM_GATEWAY_PASSWORD      digest auth password
 *   SIM_GATEWAY_PORTS         ports to send from, in order of preference ("1,2")
 *   SIM_GATEWAY_USER_IDS      smshub user ids allowed to use it, comma-separated
 *   SIM_GATEWAY_TLS_INSECURE  "true" to accept the box's self-signed certificate
 */

import { createHash, randomBytes } from "node:crypto";
import http from "node:http";
import https from "node:https";

export interface WireResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

export type Wire = (url: URL, method: "GET" | "POST", body?: string, authorization?: string) => Promise<WireResponse>;

export interface SimSendResult {
  success: boolean;
  /** The SIM's own number when the gateway knows it, else "port N". */
  from?: string;
  messageId?: string;
  error?: string;
}

/** What the alert service needs from the gateway; faked in tests. */
export interface SimGateway {
  enabledFor(userId: string): boolean;
  send(to: string, body: string): Promise<SimSendResult>;
  /** Whether this phone's latest keyword reply to a SIM was STOP. */
  optedOut(to: string): Promise<boolean>;
}

interface Config {
  url: URL;
  username: string;
  password: string;
  ports: number[];
  userIds: string[];
  insecure: boolean;
}

interface PortInfo {
  port: number;
  reg?: string;
  number?: string;
}

interface Envelope {
  error_code?: number;
  info?: PortInfo[];
  task_id?: number;
  result?: Array<{ status?: string; port?: number; user_id?: number }>;
  sms?: Array<{ incoming_sms_id?: number; number?: string; text?: string }>;
}

const REQUEST_TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 1_000_000;
const RESULT_POLLS = 4;
const RESULT_POLL_MS = 1_500;

const STOP = /^\s*(stop|stopall|unsubscribe|cancel|end|quit)\s*[.!]?\s*$/i;
const START = /^\s*(start|unstop|yes)\s*[.!]?\s*$/i;

export function simGatewayConfig(env: Record<string, string | undefined> = process.env): Config | null {
  const { SIM_GATEWAY_URL: raw, SIM_GATEWAY_USERNAME: username, SIM_GATEWAY_PASSWORD: password } = env;
  if (!raw || !username || !password) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const ports = [...new Set((env.SIM_GATEWAY_PORTS || "1,2").split(",").map((p) => Number(p.trim())))].filter(
    (p) => Number.isInteger(p) && p >= 0 && p <= 31
  );
  if (!ports.length) return null;
  const userIds = (env.SIM_GATEWAY_USER_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return { url, username, password, ports, userIds, insecure: env.SIM_GATEWAY_TLS_INSECURE === "true" };
}

// ---- HTTP with digest auth -------------------------------------------------

const md5 = (value: string) => createHash("md5").update(value).digest("hex");
const quote = (value: string) => `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;

function digestFields(header: string): Record<string, string> {
  const fields: Record<string, string> = {};
  const expression = /([a-zA-Z0-9_-]+)\s*=\s*(?:"((?:\\.|[^"])*)"|([^,\s]+))/g;
  for (const match of header.replace(/^\s*Digest\s+/i, "").matchAll(expression)) {
    fields[match[1].toLowerCase()] = (match[2] ?? match[3] ?? "").replace(/\\(["\\])/g, "$1");
  }
  return fields;
}

export function digestAuthorization(
  challenge: string,
  username: string,
  password: string,
  method: string,
  uri: string,
  cnonce = randomBytes(16).toString("hex")
): string {
  const values = digestFields(challenge);
  if (!values.realm || !values.nonce) throw new Error("SIM gateway sent an invalid Digest challenge");
  const algorithm = (values.algorithm || "MD5").toUpperCase();
  if (algorithm !== "MD5" && algorithm !== "MD5-SESS") throw new Error("SIM gateway asked for an unsupported Digest algorithm");
  const qops = values.qop ? values.qop.split(",").map((q) => q.trim().toLowerCase()) : [];
  const qop = qops.includes("auth") ? "auth" : undefined;
  if (qops.length && !qop) throw new Error("SIM gateway asked for an unsupported Digest qop");

  const nc = "00000001";
  let ha1 = md5(`${username}:${values.realm}:${password}`);
  if (algorithm === "MD5-SESS") ha1 = md5(`${ha1}:${values.nonce}:${cnonce}`);
  const ha2 = md5(`${method}:${uri}`);
  const response = qop ? md5(`${ha1}:${values.nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : md5(`${ha1}:${values.nonce}:${ha2}`);
  const parts = [
    `username=${quote(username)}`,
    `realm=${quote(values.realm)}`,
    `nonce=${quote(values.nonce)}`,
    `uri=${quote(uri)}`,
    `response=${quote(response)}`,
    `algorithm=${algorithm}`,
  ];
  if (qop) parts.push(`qop=${qop}`, `nc=${nc}`, `cnonce=${quote(cnonce)}`);
  if (values.opaque) parts.push(`opaque=${quote(values.opaque)}`);
  return `Digest ${parts.join(", ")}`;
}

function nodeWire(insecure: boolean): Wire {
  return (url, method, body, authorization) =>
    new Promise((resolve, reject) => {
      const secure = url.protocol === "https:";
      const headers: Record<string, string | number> = { Accept: "application/json" };
      if (body) {
        headers["Content-Type"] = "application/json";
        headers["Content-Length"] = Buffer.byteLength(body);
      }
      if (authorization) headers.Authorization = authorization;
      const options = { method, headers, timeout: REQUEST_TIMEOUT_MS, ...(secure ? { rejectUnauthorized: !insecure } : {}) };
      const request = (secure ? https : http).request(url, options, (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_RESPONSE_BYTES) {
            request.destroy(new Error("SIM gateway response is too large"));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () =>
          resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks).toString("utf8") })
        );
      });
      request.on("timeout", () => request.destroy(new Error("SIM gateway did not answer in time")));
      request.on("error", reject);
      if (body) request.write(body);
      request.end();
    });
}

async function requestJson(cfg: Config, wire: Wire, method: "GET" | "POST", path: string, payload?: unknown): Promise<Envelope> {
  const url = new URL(path, cfg.url);
  const body = payload === undefined ? undefined : JSON.stringify(payload);
  let response = await wire(url, method, body);
  // The box now and then refuses a correct answer (a stale nonce): answer the
  // fresh challenge once more before calling the credentials wrong.
  for (let attempt = 0; attempt < 2 && response.status === 401; attempt++) {
    const header = response.headers["www-authenticate"];
    const digest = (Array.isArray(header) ? header : header ? [header] : []).find((v) => /^Digest\s/i.test(v));
    if (!digest) throw new Error("SIM gateway did not offer Digest auth");
    response = await wire(url, method, body, digestAuthorization(digest, cfg.username, cfg.password, method, `${url.pathname}${url.search}`));
  }
  if (response.status === 401 || response.status === 403) throw new Error("SIM gateway rejected the credentials");
  if (response.status < 200 || response.status >= 300) throw new Error(`SIM gateway returned HTTP ${response.status}`);
  try {
    return JSON.parse(response.body) as Envelope;
  } catch {
    throw new Error("SIM gateway returned invalid JSON");
  }
}

// ---- the gateway -----------------------------------------------------------

const digits = (phone: string) => phone.replace(/\D/g, "");
/** Same subscriber whatever the country-code formatting: compare the last 10 digits. */
const samePhone = (a: string, b: string) => digits(a).slice(-10) === digits(b).slice(-10) && digits(a).length >= 10;

export interface SimGatewayOptions {
  env?: Record<string, string | undefined>;
  wire?: Wire;
  sleep?: (ms: number) => Promise<void>;
  /** A fresh id for each text, so its result can be told from an older one. */
  nextId?: () => number;
}

export function createSimGateway(opts: SimGatewayOptions = {}): SimGateway {
  const config = () => simGatewayConfig(opts.env ?? process.env);
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const wireFor = (cfg: Config) => opts.wire ?? nodeWire(cfg.insecure);
  const nextId = opts.nextId ?? (() => 1 + Math.floor(Math.random() * 2_000_000_000));

  /** Registered ports, in the configured order. */
  async function registered(cfg: Config): Promise<PortInfo[]> {
    const query = new URLSearchParams({ port: cfg.ports.join(","), info_type: "reg,number" });
    const res = await requestJson(cfg, wireFor(cfg), "GET", `/api/get_port_info?${query}`);
    const info = res.info ?? [];
    return cfg.ports
      .map((p) => info.find((i) => i.port === p))
      .filter((i): i is PortInfo => Boolean(i) && i!.reg === "REGISTER_OK");
  }

  /**
   * SENT_OK / DELIVERED, FAILED, or still queued when the polls run out.
   * Asked by the text's own id: a query by task id answers with the box's
   * latest result whatever the id, which could be an older text's SENT_OK.
   */
  async function outcome(cfg: Config, userId: number): Promise<"sent" | "failed" | "queued"> {
    for (let i = 0; i < RESULT_POLLS; i++) {
      await sleep(RESULT_POLL_MS);
      let res: Envelope;
      try {
        res = await requestJson(cfg, wireFor(cfg), "POST", "/api/query_sms_result", { user_id: [userId] });
      } catch {
        continue;
      }
      const status = String((res.result ?? []).find((r) => r.user_id === userId)?.status ?? "").toUpperCase();
      if (status === "SENT_OK" || status === "DELIVERED") return "sent";
      if (status.includes("FAIL")) return "failed";
    }
    return "queued";
  }

  return {
    enabledFor(userId) {
      const cfg = config();
      return Boolean(cfg) && cfg!.userIds.includes(userId);
    },

    async send(to, body) {
      const cfg = config();
      if (!cfg) return { success: false, error: "SIM gateway is not configured" };
      const number = digits(to);
      if (number.length < 7) return { success: false, error: "SIM gateway needs a full phone number" };
      let ports: PortInfo[];
      try {
        ports = await registered(cfg);
      } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : "SIM gateway is unreachable" };
      }
      if (!ports.length) return { success: false, error: "no SIM is registered on the gateway" };

      let lastError = "SIM gateway did not take the text";
      for (const port of ports) {
        const from = port.number ? `+${digits(port.number)}` : `port ${port.port}`;
        const userId = nextId();
        try {
          // 202 means the gateway queued it; the result query says what the SIM did.
          const res = await requestJson(cfg, wireFor(cfg), "POST", "/api/send_sms", {
            text: body,
            port: [port.port],
            param: [{ number, user_id: userId }],
          });
          if (res.error_code !== 202 && res.error_code !== 200) {
            lastError = `SIM gateway refused the text (${res.error_code ?? "no code"})`;
            continue;
          }
          const state = await outcome(cfg, userId);
          if (state === "failed") {
            lastError = `the SIM on port ${port.port} could not send the text`;
            continue;
          }
          return { success: true, from, messageId: `sim:${port.port}:${res.task_id ?? "queued"}` };
        } catch (error) {
          lastError = error instanceof Error ? error.message : "SIM gateway is unreachable";
        }
      }
      return { success: false, error: lastError };
    },

    async optedOut(to) {
      const cfg = config();
      if (!cfg) return false;
      const query = new URLSearchParams({ flag: "all", port: cfg.ports.join(",") });
      const res = await requestJson(cfg, wireFor(cfg), "GET", `/api/query_incoming_sms?${query}`);
      // The box's clock is unreliable, so its own running id orders the replies.
      const keyword = (res.sms ?? [])
        .filter((m) => samePhone(String(m.number ?? ""), to) && (STOP.test(m.text ?? "") || START.test(m.text ?? "")))
        .sort((a, b) => (b.incoming_sms_id ?? 0) - (a.incoming_sms_id ?? 0))[0];
      return Boolean(keyword) && STOP.test(keyword.text ?? "");
    },
  };
}

/** The gateway configured by this process's environment. */
export const simGateway: SimGateway = createSimGateway();
