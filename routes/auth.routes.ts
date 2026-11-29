// The /auth endpoints. No /logout: the client simply deletes its token.

import { Router } from "express";
import * as authCtrl from "../controllers/auth.controller.ts";
import { isAuthenticated } from "../middleware/isAuthenticated.ts";

const router = Router();

router.post("/signup", authCtrl.signup);
router.post("/login", authCtrl.login);
router.get("/verify", isAuthenticated, authCtrl.verify);

export default router;
