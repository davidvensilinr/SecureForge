import { Router, type IRouter } from "express";
import healthRouter from "./health";
import conversationsRouter from "./conversations";
import scanRouter from "./scan";
import exploitRouter from "./exploit";

const router: IRouter = Router();

router.use(healthRouter);
router.use(conversationsRouter);
router.use(scanRouter);
router.use(exploitRouter);

export default router;
