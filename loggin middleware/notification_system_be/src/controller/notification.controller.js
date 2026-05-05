const mongoose = require("mongoose");
const Notification = require("../model/Notification");

exports.getNotifications = async (req, res) => {
  try {
    const userId = req.user.id;
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    const sortDirection = req.query.sort === "createdAt:asc" ? 1 : -1;
    const unreadFilter = req.query.unread;

    const filter = { userId };
    if (unreadFilter === "true") filter.isRead = false;
    if (unreadFilter === "false") filter.isRead = true;

    const [total, items] = await Promise.all([
      Notification.countDocuments(filter),
      Notification.find(filter)
        .sort({ createdAt: sortDirection })
        .skip(offset)
        .limit(limit)
        .lean(),
    ]);

    const data = items.map((item) => ({
      id: item._id.toString(),
      userId: item.userId.toString(),
      type: item.type,
      title: item.title,
      message: item.message,
      category: item.category,
      link: item.link,
      metadata: item.metadata,
      isRead: item.isRead,
      createdAt: item.createdAt,
      readAt: item.readAt,
    }));

    res.json({
      data,
      pagination: {
        limit,
        offset,
        total,
      },
    });
  } catch (err) {
    console.error("Get notifications error", err);
    res.status(500).json({ message: "Server error fetching notifications" });
  }
};

exports.getUnreadCount = async (req, res) => {
  try {
    const unreadCount = await Notification.countDocuments({
      userId: req.user.id,
      isRead: false,
    });

    res.json({
      userId: req.user.id,
      unreadCount,
    });
  } catch (err) {
    console.error("Unread count error", err);
    res.status(500).json({ message: "Server error fetching unread count" });
  }
};

exports.markNotificationRead = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await Notification.findOneAndUpdate(
      { _id: id, userId: req.user.id },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true },
    ).lean();

    if (!result) {
      return res.status(404).json({ message: "Notification not found" });
    }

    res.json({
      id: result._id.toString(),
      isRead: result.isRead,
      readAt: result.readAt,
    });
  } catch (err) {
    console.error("Mark notification read error", err);
    res.status(500).json({ message: "Server error marking notification read" });
  }
};

exports.markNotificationsRead = async (req, res) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "ids array is required" });
    }

    const objectIds = ids.map((id) => mongoose.Types.ObjectId(id));
    const result = await Notification.updateMany(
      { _id: { $in: objectIds }, userId: req.user.id },
      { $set: { isRead: true, readAt: new Date() } },
    );

    res.json({ updatedCount: result.modifiedCount });
  } catch (err) {
    console.error("Mark notifications read error", err);
    res
      .status(500)
      .json({ message: "Server error marking notifications read" });
  }
};

exports.deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await Notification.deleteOne({
      _id: id,
      userId: req.user.id,
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ message: "Notification not found" });
    }

    res.json({ id, deleted: true });
  } catch (err) {
    console.error("Delete notification error", err);
    res.status(500).json({ message: "Server error deleting notification" });
  }
};

exports.createNotification = async (req, res) => {
  try {
    const {
      userId: bodyUserId,
      type,
      title,
      message,
      category,
      link,
      metadata,
    } = req.body;

    const userId = bodyUserId || req.user.id;
    if (!userId || !type || !title || !message) {
      return res
        .status(400)
        .json({ message: "userId, type, title, and message are required" });
    }

    const notification = await Notification.create({
      userId,
      type,
      title,
      message,
      category: category || "general",
      link: link || null,
      metadata: metadata || null,
    });

    res.status(201).json({
      id: notification._id.toString(),
      createdAt: notification.createdAt,
    });
  } catch (err) {
    console.error("Create notification error", err);
    res.status(500).json({ message: "Server error creating notification" });
  }
};
