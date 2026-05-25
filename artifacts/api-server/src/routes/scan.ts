import { Router, type IRouter } from "express";
import { runScan } from "../lib/scanner";
import { logger } from "../lib/logger";

const router: IRouter = Router();

router.get("/scan", async (req, res): Promise<void> => {
  const targetUrl = req.query.url as string;
  if (!targetUrl) {
    res.status(400).json({ error: "URL is required" });
    return;
  }

  // Set up SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const emitLog = (msg: string) => {
    res.write(`data: ${JSON.stringify({ type: "log", content: msg })}\n\n`);
  };

  try {
    const results = await runScan(targetUrl, emitLog);
    res.write(`data: ${JSON.stringify({ type: "done", results })}\n\n`);
  } catch (error: any) {
    logger.error(error, "Scan failed");
    emitLog(`[SYSTEM ERROR] Scan aborted: ${error.message}`);
    res.write(`data: ${JSON.stringify({ type: "error", error: error.message })}\n\n`);
  } finally {
    res.end();
  }
});

export default router;
