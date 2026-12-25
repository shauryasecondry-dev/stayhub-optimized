const router = require("express").Router();
const controller = require("../controllers/bookingController");
const { requireAuth } = require("../middleware/auth");
const { wrap } = require("../utils/http");

router.use(requireAuth);
router.get("/", wrap(controller.getMyBookings));
router.post("/", wrap(controller.createBooking));
router.patch("/:id/cancel", wrap(controller.cancelBooking));

module.exports = router;
