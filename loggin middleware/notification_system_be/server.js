const express = require('express');
const connectDB = require('./src/config/db');
const { port } = require('./src/config/env');

const app = express();

connectDB();
app.use(express.json());

app.use('/api/auth', require('./src/routes/login.routes'));
app.use('/api/notifications', require('./src/routes/notification.routes'));

app.get('/', (req, res) => {
    res.json({ message: 'Notification service is running' });
});

app.listen(port, () => {
    console.log(`Server running on port ${port}`);
});