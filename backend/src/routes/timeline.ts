import { Router } from "express";
import { getTimeline } from "../timeline.js";

export const timelineRouter = Router();

timelineRouter.get("/", async (_req, res) => {
  res.json(await getTimeline());
});
