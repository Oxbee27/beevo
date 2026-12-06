import "dotenv/config";
import pg from "pg";

const { Pool } = pg;

const sslCa = process.env.DB_SSL_CA_BASE64
  ? Buffer.from(process.env.DB_SSL_CA_BASE64, "base64").toString("utf8")
  : undefined;

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl:
    process.env.DB_SSL === "true"
      ? {
          ca: sslCa,
          rejectUnauthorized: true,
        }
      : false,
});

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error.message);
});

if (process.env.ENABLE_PERFORMANCE_METRICS === "true") {
  const logPoolLifecycle = (event, details = {}) => {
    console.info(
      "Beevo pool lifecycle:",
      JSON.stringify({
        event,
        timestamp: new Date().toISOString(),
        total: pool.totalCount,
        idle: pool.idleCount,
        waiting: pool.waitingCount,
        max: pool.options.max,
        ...details,
      })
    );
  };

  pool.on("connect", () => logPoolLifecycle("connect"));
  pool.on("acquire", () => logPoolLifecycle("acquire"));
  pool.on("release", (error, _client) =>
    logPoolLifecycle("release", { releaseError: Boolean(error) })
  );
  pool.on("remove", () => logPoolLifecycle("remove"));
}

export default pool;
