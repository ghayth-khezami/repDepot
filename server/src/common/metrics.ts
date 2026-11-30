import * as http from "http";
import type { NextFunction, Request, Response } from "express";
import { collectDefaultMetrics, Counter, Histogram, Registry } from "prom-client";

/**
 * Prometheus metrics for the API (monitoring with Prometheus + Grafana).
 *
 *  - default Node.js metrics: CPU, memory, event-loop lag, GC… (prefix bebedepot_api_)
 *  - http_request_duration_seconds: response time per method / route / status
 *  - http_requests_total: number of requests per method / route / status
 *
 * Served on a SEPARATE port, only when METRICS_PORT is set (Kubernetes sets 9464), never through the
 * public API domain: only Prometheus inside the cluster reads it. Off by default (pm2 / VPS).
 */
export const registry = new Registry();
registry.setDefaultLabels({ app: "bebedepot-api" });
collectDefaultMetrics({ register: registry, prefix: "bebedepot_api_" });

const duration = new Histogram({
  name: "http_request_duration_seconds",
  help: "Durée des requêtes HTTP de l'API",
  labelNames: ["method", "route", "status"],
  buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
});

const total = new Counter({
  name: "http_requests_total",
  help: "Nombre de requêtes HTTP de l'API",
  labelNames: ["method", "route", "status"],
  registers: [registry],
});

/** Route pattern (« /products/:id »), never the real URL: keeps the number of series small. */
function routeOf(req: Request): string {
  const pattern = (req as Request & { route?: { path?: string } }).route?.path;
  if (pattern) return `${req.baseUrl ?? ""}${pattern}`;
  return "unmatched";
}

/** Express middleware: times every request. */
export function metricsMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.path === "/health") return next(); // probes every few seconds: not useful traffic
  const end = duration.startTimer();
  res.on("finish", () => {
    const labels = { method: req.method, route: routeOf(req), status: String(res.statusCode) };
    end(labels);
    total.inc(labels);
  });
  next();
}

/** Small HTTP server for Prometheus (GET /metrics). Off unless METRICS_PORT is set. */
export function startMetricsServer(port = Number(process.env.METRICS_PORT || 0)) {
  if (!port) return null;
  const server = http.createServer(async (req, res) => {
    if (req.url !== "/metrics") {
      res.writeHead(404).end();
      return;
    }
    try {
      res.writeHead(200, { "Content-Type": registry.contentType });
      res.end(await registry.metrics());
    } catch (e) {
      res.writeHead(500).end(String(e));
    }
  });
  server.listen(port, "0.0.0.0");
  return server;
}
