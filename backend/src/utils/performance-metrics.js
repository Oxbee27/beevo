import { AsyncLocalStorage } from "node:async_hooks";
import { performance } from "node:perf_hooks";

const requestMetrics = new AsyncLocalStorage();

const measuredRoutes = new Map([
  ["GET /dashboard/summary", "dashboard.summary"],
  ["GET /customers/directory", "customers.directory"],
  ["GET /enquiries", "enquiries.list"],
  ["GET /follow-ups", "followups.list"],
]);

const roundMs = (value) => Math.round(value * 100) / 100;

export function performanceMetricsMiddleware(req, res, next) {
  if (process.env.ENABLE_PERFORMANCE_METRICS !== "true") {
    return next();
  }

  const route = measuredRoutes.get(`${req.method} ${req.path}`);

  if (!route) {
    return next();
  }

  const context = {
    route,
    dbQueries: 0,
    dbTotalMs: 0,
    dbMaxMs: 0,
  };

  const startedAt = performance.now();

  res.once("finish", () => {
    console.info(
      "Beevo performance:",
      JSON.stringify({
        route,
        method: req.method,
        status: res.statusCode,
        durationMs: roundMs(performance.now() - startedAt),
        dbQueries: context.dbQueries,
        dbTotalMs: roundMs(context.dbTotalMs),
        dbMaxMs: roundMs(context.dbMaxMs),
        responseBytes: Number(res.getHeader("content-length")) || 0,
      })
    );
  });

  requestMetrics.run(context, next);
}

export async function trackDatabaseQuery(queryPromise) {
  const context = requestMetrics.getStore();

  if (
    process.env.ENABLE_PERFORMANCE_METRICS !== "true" ||
    !context
  ) {
    return queryPromise;
  }

  const startedAt = performance.now();

  try {
    return await queryPromise;
  } finally {
    const durationMs = performance.now() - startedAt;

    context.dbQueries += 1;
    context.dbTotalMs += durationMs;
    context.dbMaxMs = Math.max(context.dbMaxMs, durationMs);
  }
}
