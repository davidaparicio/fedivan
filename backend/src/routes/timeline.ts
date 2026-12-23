import { Router } from "express";
import { getStatuses, getTimeline } from "../timeline.js";

export const timelineRouter = Router();

timelineRouter.get("/timeline", async (_req, res) => {
  res.json(await getTimeline());
});

timelineRouter.get("/status", (_req, res) => {
  res.json(getStatuses());
});
