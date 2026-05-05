const express = require("express");
const router = express.Router();
const auth = require("../middlewares/auth.middleware");
const {
  getNotifications,
  getUnreadCount,
  markNotificationRead,
  markNotificationsRead,
  deleteNotification,
  createNotification,
} = require("../controller/notification.controller");

router.use(auth);

router.get("/", getNotifications);
router.get("/unread/count", getUnreadCount);
router.patch("/:id/read", markNotificationRead);
router.patch("/read", markNotificationsRead);
router.delete("/:id", deleteNotification);
router.post("/", createNotification);

module.exports = router;
