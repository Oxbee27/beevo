import { AsyncLocalStorage } from "node:async_hooks";
import { performance } from "node:perf_hooks";

import pool from "../config/database.js";

const requestMetrics = new AsyncLocalStorage();

const measuredRoutes = new Map([
  ["GET /dashboard/summary", "dashboard.summary"],
  ["GET /customers/directory", "customers.directory"],
  ["GET /enquiries", "enquiries.list"],
  ["GET /follow-ups", "followups.list"],
]);

const roundMs = (value) => Math.round(value * 100) / 100;

function getPoolSnapshot(databasePool) {
  return {
    total: databasePool.totalCount,
    idle: databasePool.idleCount,
    waiting: databasePool.waitingCount,
    max: databasePool.options.max,
  };
}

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
    dbAcquireTotalMs: 0,
    dbAcquireMaxMs: 0,
    dbExecutionTotalMs: 0,
    dbExecutionMaxMs: 0,
    dbAcquisitions: [],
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
        dbAcquireTotalMs: roundMs(context.dbAcquireTotalMs),
        dbAcquireMaxMs: roundMs(context.dbAcquireMaxMs),
        dbExecutionTotalMs: roundMs(context.dbExecutionTotalMs),
        dbExecutionMaxMs: roundMs(context.dbExecutionMaxMs),
        pool: getPoolSnapshot(pool),
        dbAcquisitions: context.dbAcquisitions,
        responseBytes: Number(res.getHeader("content-length")) || 0,
      })
    );
  });

  requestMetrics.run(context, next);
}

export async function trackDatabaseQuery(databasePool, sql, values = []) {
  const context = requestMetrics.getStore();

  if (
    process.env.ENABLE_PERFORMANCE_METRICS !== "true" ||
    !context
  ) {
    return databasePool.query(sql, values);
  }

  let client;
  const acquireStartedAt = performance.now();
  const acquisition = {
    before: getPoolSnapshot(databasePool),
  };

  context.dbAcquisitions.push(acquisition);

  try {
    client = await databasePool.connect();

    const acquireMs = performance.now() - acquireStartedAt;
    acquisition.durationMs = roundMs(acquireMs);
    acquisition.after = getPoolSnapshot(databasePool);
    context.dbAcquireTotalMs += acquireMs;
    context.dbAcquireMaxMs = Math.max(context.dbAcquireMaxMs, acquireMs);

    const executionStartedAt = performance.now();

    try {
      return await client.query(sql, values);
    } finally {
      const executionMs = performance.now() - executionStartedAt;
      context.dbQueries += 1;
      context.dbTotalMs += acquireMs + executionMs;
      context.dbMaxMs = Math.max(context.dbMaxMs, acquireMs + executionMs);
      context.dbExecutionTotalMs += executionMs;
      context.dbExecutionMaxMs = Math.max(
        context.dbExecutionMaxMs,
        executionMs
      );
    }
  } catch (error) {
    if (!client) {
      const acquireMs = performance.now() - acquireStartedAt;
      acquisition.durationMs = roundMs(acquireMs);
      acquisition.failed = true;
      acquisition.after = getPoolSnapshot(databasePool);
      context.dbQueries += 1;
      context.dbTotalMs += acquireMs;
      context.dbMaxMs = Math.max(context.dbMaxMs, acquireMs);
      context.dbAcquireTotalMs += acquireMs;
      context.dbAcquireMaxMs = Math.max(
        context.dbAcquireMaxMs,
        acquireMs
      );
    }

    throw error;
  } finally {
    client?.release();
  }
}
