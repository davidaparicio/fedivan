import express, { type ErrorRequestHandler } from "express";
import type { ApiError } from "fedivan-shared";
import { config } from "./config.js";
import { HttpError, UpstreamError } from "./http.js";
import { authRouter } from "./routes/auth.js";
import { timelineRouter } from "./routes/timeline.js";

const app = express();
app.disable("x-powered-by");

// No CORS headers on purpose: the frontend reaches the API through Vite's
// proxy, and other sites must not be able to call it from the browser.
app.use(express.json());
app.use("/api/auth", authRouter);
app.use("/api/timeline", timelineRouter);

const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  let status = 500;
  let message = "Unexpected error, see the server log";
  if (error instanceof HttpError) {
    ({ status, message } = error);
  } else if (error instanceof UpstreamError) {
    status = 502;
    message = error.message;
  } else if (error?.type === "entity.parse.failed") {
    status = 400;
    message = "Invalid JSON";
  } else {
    console.error(error);
  }
  res.status(status).json({ error: message } satisfies ApiError);
};
app.use(handleError);

app.listen(config.port, config.host, (error) => {
  if (error) throw error;
  console.log(`Fedivan API listening on http://${config.host}:${config.port}`);
});
