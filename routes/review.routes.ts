// The /reviews endpoints. Reading is public, writing requires an account.
// The "only the author" check is in the controller, which loads the review anyway.

import { Router } from "express";
import * as reviewCtrl from "../controllers/review.controller.ts";
import { isAuthenticated } from "../middleware/isAuthenticated.ts";

const router = Router();

router.get("/", reviewCtrl.getAllReviews);
router.get("/:id", reviewCtrl.getOneReview);

router.post("/", isAuthenticated, reviewCtrl.createReview);
router.put("/:id", isAuthenticated, reviewCtrl.modifyReview);
router.delete("/:id", isAuthenticated, reviewCtrl.deleteReview);

export default router;
