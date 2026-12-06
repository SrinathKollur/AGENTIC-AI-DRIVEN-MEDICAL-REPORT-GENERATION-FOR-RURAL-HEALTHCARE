import app from "./app.js";
import { env } from "./config/env.js";
import { connectDatabase } from "./config/db.js";

async function start() {
  const dbStatus = await connectDatabase();
  app.listen(env.port, () => {
    console.log(
      `[server] listening on http://localhost:${env.port} | DB: ${dbStatus.mode} | Gemini configured: ${Boolean(
        env.geminiApiKey && env.geminiModel
      )}`
    );
  });
}

start();
