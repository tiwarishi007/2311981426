const dotenv = require("dotenv");

dotenv.config();

module.exports = {
  port: process.env.PORT || 3000,
  db: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET || "change-me-secret",
};
