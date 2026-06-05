import { Router, type IRouter } from "express";
import healthRouter from "./health";
import conversationsRouter from "./conversations";
import scanRouter from "./scan";
import exploitRouter from "./exploit";
import repoRouter from "./repo";

const router: IRouter = Router();

router.use(healthRouter);
router.use(conversationsRouter);
router.use(scanRouter);
router.use(exploitRouter);
router.use(repoRouter);

export default router;
