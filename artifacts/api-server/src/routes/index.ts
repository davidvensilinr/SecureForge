import { Router, type IRouter } from "express";
import healthRouter from "./health";
import conversationsRouter from "./conversations";
import scanRouter from "./scan";

const router: IRouter = Router();

router.use(healthRouter);
router.use(conversationsRouter);
router.use(scanRouter);

export default router;
