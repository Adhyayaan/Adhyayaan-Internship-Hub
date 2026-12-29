import { createHash } from "node:crypto";
import { Agent, request as httpRequest, type IncomingHttpHeaders, type IncomingMessage, type Server } from "node:http";
import { Agent as HttpsAgent, request as httpsRequest } from "node:https";
import { connect, isIP, type Socket } from "node:net";
import { connect as tlsConnect } from "node:tls";
import type { Request, Response } from "express";
import type { ServiceName } from "../services/registry";
import { httpUrl } from "./discovery";
import { getLearnerForSessionToken } from "./identity/sessions";
import { clientTlsOptions, tlsMaterial } from "./internal-tls";
import { logger } from "./logger";
import { signUserAssertion, USER_ASSERTION_HEADER } from "./service-identity";
import { injectTrace } from "./tracing";

const SESSION_COOKIE = "adhyayaan_session";
const ASSERTION_HEADER = USER_ASSERTION_HEADER;
const plainAgent = new Agent({ keepAlive: true, maxSockets: 256 });
let tlsAgent: { generation: number; agent: HttpsAgent } | null = null;

/** Keep-alive agent for the forwarding hop: plain on loopback, mutual TLS when INTERNAL_TLS=on. */
function upstreamAgent(): { agent: Agent; request: typeof httpRequest } {
  const tls = tlsMaterial();
  if (!tls) return { agent: plainAgent, request: httpRequest };
  if (!tlsAgent || tlsAgent.generation !== tls.generation) {
    tlsAgent?.agent.destroy();
    tlsAgent = { generation: tls.generation, agent: new HttpsAgent({ keepAlive: true, maxSockets: 256, ...clientTlsOptions(tls) }) };
  }
  return { agent: tlsAgent.agent, request: httpsRequest as unknown as typeof httpRequest };
}
/** Hop-by-hop headers belong to one connection and are never forwarded. */
const HOP_BY_HOP = new Set(["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade", "proxy-connection"]);
/** No upstream answer for this long (an AI stream included) ends the request. */
const IDLE_TIMEOUT_MS = 5 * 60_000;

function forwardedHeaders(headers: IncomingHttpHeaders, remoteAddress: string | undefined, encrypted: boolean) {
  const out: Record<string, string | string[]> = {};
  for (const [name, value] of Object.entries(headers)) {
    // The cookie and the phone app's Bearer token are the session itself; services get only the signed assertion.
    if (value === undefined || HOP_BY_HOP.has(name) || name === "cookie" || name === "authorization" || name === ASSERTION_HEADER) continue;
    out[name] = value;
  }
  const chain = [headers["x-forwarded-for"]?.toString(), remoteAddress].filter(Boolean).join(", ");
  if (chain) out["x-forwarded-for"] = chain;
  out["x-forwarded-proto"] ??= encrypted ? "https" : "http";
  if (headers.host) out["x-forwarded-host"] ??= headers.host;
  return out;
}

/** Streams one /api request to its service and the answer back, with the signed learner assertion. */
export function proxyRequest(service: ServiceName, req: Request, res: Response) {
  const target = new URL(httpUrl(service));
  const headers = forwardedHeaders(req.headers, req.socket.remoteAddress, req.secure);
  headers[ASSERTION_HEADER] = signUserAssertion({ aud: service, learner: req.learner, sid: req.sessionDigest });
  // The http instrumentation has already set traceparent for this hop; keep it explicit for clarity.
  injectTrace(headers as Record<string, string>);
  const { agent, request } = upstreamAgent();

  const upstream = request({
    protocol: target.protocol, hostname: target.hostname, port: target.port, method: req.method,
    path: req.originalUrl, headers, agent, timeout: IDLE_TIMEOUT_MS,
    // Node takes TLS SNI and certificate checks from the forwarded Host header (the public name) unless told otherwise.
    ...(isIP(target.hostname) ? {} : { servername: target.hostname }),
  }, (answer) => {
    res.status(answer.statusCode ?? 502);
    for (const [name, value] of Object.entries(answer.headers)) {
      if (value !== undefined && !HOP_BY_HOP.has(name)) res.setHeader(name, value);
    }
    answer.pipe(res);
  });
  upstream.on("timeout", () => upstream.destroy(new Error(`${service} stopped answering`)));
  upstream.on("error", (error) => {
    req.log?.warn({ service, err: error.message }, "Service request failed");
    if (!res.headersSent) {
      res.setHeader("Cache-Control", "no-store");
      res.status(502).json({ error: "This part of Adhyayaan is not available right now. Please retry in a moment." });
    } else {
      res.destroy(error);
    }
  });
  // The browser went away: stop the service's work too.
  res.on("close", () => { if (!res.writableFinished) upstream.destroy(); });
  req.pipe(upstream);
}

function cookieValue(header: string | undefined, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      try { return decodeURIComponent(rest.join("=")); } catch { return null; }
    }
  }
  return null;
}

function refuse(socket: Socket, status: number, message: string) {
  socket.end(`HTTP/1.1 ${status} ${status === 503 ? "Service Unavailable" : "Not Found"}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${message}`);
}

/**
 * Relays /ws upgrades to Communication. The gateway checks the session cookie and passes only a
 * signed assertion; Communication still applies its own sign-in, role and origin rules.
 */
export function proxyWebSockets(server: Server) {
  server.on("upgrade", (request: IncomingMessage, socket: Socket, head: Buffer) => {
    void (async () => {
      let pathname = "";
      try { pathname = new URL(request.url ?? "/", "http://localhost").pathname; } catch { /* rejected below */ }
      if (pathname !== "/ws") { refuse(socket, 404, "Not found."); return; }

      const token = cookieValue(request.headers.cookie, SESSION_COOKIE);
      let learner = null;
      try {
        learner = token ? await getLearnerForSessionToken(token) : null;
      } catch (error) {
        logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Could not check a chat WebSocket session");
        refuse(socket, 503, "Chat is temporarily unavailable.");
        return;
      }
      const sid = learner && token ? createHash("sha256").update(token).digest("hex") : undefined;
      const assertion = signUserAssertion({ aud: "communication", learner, sid }, { ttlSeconds: 30 });

      const target = new URL(httpUrl("communication"));
      const tls = tlsMaterial();
      let connected = false;
      const onConnect = () => {
        connected = true;
        const lines = [`${request.method} ${request.url} HTTP/1.1`];
        for (let i = 0; i < request.rawHeaders.length; i += 2) {
          const name = request.rawHeaders[i]!.toLowerCase();
          if (name === "cookie" || name === ASSERTION_HEADER) continue;
          lines.push(`${request.rawHeaders[i]}: ${request.rawHeaders[i + 1]}`);
        }
        lines.push(`${ASSERTION_HEADER}: ${assertion}`);
        upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
        if (head.length) upstream.write(head);
        upstream.pipe(socket);
        socket.pipe(upstream);
      };
      const port = Number(target.port || (tls ? 443 : 80));
      const upstream: Socket = tls
        ? tlsConnect({ port, host: target.hostname, ...(isIP(target.hostname) ? {} : { servername: target.hostname }), ...clientTlsOptions(tls) }, onConnect)
        : connect(port, target.hostname, onConnect);
      upstream.on("error", (error) => {
        logger.warn({ err: error.message }, "Chat service connection failed");
        if (!connected && socket.writable) refuse(socket, 503, "Chat is temporarily unavailable.");
        else socket.destroy();
      });
      socket.on("error", () => upstream.destroy());
      socket.on("close", () => upstream.destroy());
      upstream.on("close", () => socket.destroy());
    })();
  });
}
