# Stage 1

## Core actions

- Fetch notifications for the logged-in user
- Count unread notifications
- Mark one or many notifications as read
- Delete a notification
- Receive notifications in real time
- Create notifications internally from platform events

## REST API endpoints

### 1. Get notifications

**GET** `/api/notifications`

Headers:

- `Authorization: Bearer <token>`
- `Accept: application/json`

Query parameters:

- `limit` (optional, default=20)
- `offset` (optional, default=0)
- `unread` (optional, `true|false`)
- `sort` (optional, `createdAt:desc`)

Response:

```json
{
  "data": [
    {
      "id": "notif_123",
      "userId": "user_456",
      "type": "transaction",
      "title": "Payment received",
      "message": "Your payment of $45.00 has been received.",
      "category": "transactions",
      "link": "/wallet/transactions/789",
      "metadata": { "amount": 45.0, "currency": "USD" },
      "isRead": false,
      "createdAt": "2026-05-05T12:00:00Z",
      "readAt": null
    }
  ],
  "pagination": {
    "limit": 20,
    "offset": 0,
    "total": 42
  }
}
```

### 2. Get unread count

**GET** `/api/notifications/unread/count`

Headers:

- `Authorization: Bearer <token>`
- `Accept: application/json`

Response:

```json
{
  "userId": "user_456",
  "unreadCount": 7
}
```

### 3. Mark a notification as read

**PATCH** `/api/notifications/:id/read`

Headers:

- `Authorization: Bearer <token>`
- `Content-Type: application/json`

Response:

```json
{
  "id": "notif_123",
  "isRead": true,
  "readAt": "2026-05-05T12:05:00Z"
}
```

### 4. Mark multiple notifications as read

**PATCH** `/api/notifications/read`

Headers:

- `Authorization: Bearer <token>`
- `Content-Type: application/json`

Request:

```json
{
  "ids": ["notif_123", "notif_124", "notif_125"]
}
```

Response:

```json
{
  "updatedCount": 3
}
```

### 5. Delete a notification

**DELETE** `/api/notifications/:id`

Headers:

- `Authorization: Bearer <token>`

Response:

```json
{
  "id": "notif_123",
  "deleted": true
}
```

### 6. Create notification (internal use)

**POST** `/api/notifications`

Headers:

- `Authorization: Bearer <token>`
- `Content-Type: application/json`

Request:

```json
{
  "userId": "user_456",
  "type": "security",
  "title": "New login detected",
  "message": "A new login was detected from a new device.",
  "category": "security",
  "link": "/account/security",
  "metadata": { "ip": "203.0.113.20", "device": "Chrome on macOS" }
}
```

Response:

```json
{
  "id": "notif_789",
  "createdAt": "2026-05-05T12:10:00Z"
}
```

## Notification JSON schema

```json
{
  "id": "string",
  "userId": "string",
  "type": "string",
  "title": "string",
  "message": "string",
  "category": "string",
  "link": "string | null",
  "metadata": "object | null",
  "isRead": "boolean",
  "createdAt": "string (ISO 8601)",
  "readAt": "string (ISO 8601) | null"
}
```

## Real-time notification mechanism

Preferred mechanism:

- Use WebSocket or Server-Sent Events (SSE) for live notifications.
- Open connection after user login to `wss://<host>/ws/notifications` or `GET /api/notifications/stream`.
- Authenticate the connection using the same bearer token used for REST APIs.

Real-time behavior:

- Server pushes `notification.created` events when a new notification arrives.
- Server pushes `notification.updated` events when a notification is read or deleted.
- Client updates local notification list immediately.

Fallback:

- If real-time transport is unavailable, use polling with `GET /api/notifications?unread=true&limit=10` every 20-30 seconds.

Example WebSocket payload:

```json
{
  "event": "notification.created",
  "data": {
    "id": "notif_101",
    "userId": "user_456",
    "title": "Offer available",
    "message": "A new offer is available for your account.",
    "isRead": false,
    "createdAt": "2026-05-05T12:15:00Z"
  }
}
```

# Stage 2

## Recommended persistent storage

Recommended DB: **MongoDB**.

Why MongoDB:

- Flexible semi-structured notification payloads support `metadata` without rigid schema changes.
- High write throughput suits frequent event-driven notification creation.
- Native support for time-based indexing and TTL policies for retention.
- Easy horizontal scaling with sharding as volume grows.

## DB schema

Collection: `notifications`

Document shape:

```json
{
  "_id": "ObjectId",
  "userId": "string",
  "type": "string",
  "title": "string",
  "message": "string",
  "category": "string",
  "link": "string | null",
  "metadata": { "key": "value" },
  "isRead": false,
  "createdAt": "Date",
  "readAt": null
}
```

Indexes:

- `{ userId: 1, createdAt: -1 }` for fast user feed retrieval
- `{ userId: 1, isRead: 1 }` for unread count queries
- `{ createdAt: 1 }` for retention/archival cleanup

# Stage 3

## Query accuracy and performance

The query below is logically correct for fetching unread notifications for a student in ascending creation order:

```sql
SELECT * FROM notifications
WHERE studentID = 1042 AND isRead = false
ORDER BY createdAt ASC;
```

Why it is slow:

- Without a supporting index, the database must scan a large portion of the `notifications` table.
- The filter uses both `studentID` and `isRead`, so the ideal index is a composite index on these columns.
- Sorting by `createdAt` adds overhead unless the index can also satisfy the order.

Recommended change:

- Create a composite index on `(studentID, isRead, createdAt)`.
- If the DB supports it, use a covering index that includes only the needed columns for the query.

Likely computation cost:

- Without index: roughly `O(N)` where `N` is the number of rows in `notifications` scanned.
- With the composite index: closer to `O(log N + M)` where `M` is the number of matching unread notifications for the student.

### Better index example

For MySQL:

```sql
CREATE INDEX idx_notifications_student_unread_created
ON notifications (studentID, isRead, createdAt);
```

For PostgreSQL:

```sql
CREATE INDEX idx_notifications_student_unread_created
ON notifications (studentID, isRead, createdAt);
```

This index allows the database to efficiently seek to `studentID = 1042`, filter `isRead = false`, and return rows already ordered by `createdAt`.

## Indexing every column: effective or not?

Adding indexes on every column is not good advice.

Why not:

- Every index increases write cost for inserts, updates, and deletes.
- More indexes use more disk space and memory.
- Many indexes are never used by queries, so they add overhead without benefit.
- For low-cardinality columns like `isRead`, a standalone index is often not selective enough to help.

What is effective:

- Index the columns used in common filters and order-by clauses.
- Prefer composite indexes aligned with query patterns.
- Avoid indexing columns only used in rare ad-hoc queries.

## Placement notification query

Find all students who received a placement notification in the last 7 days:

For MySQL:

```sql
SELECT DISTINCT studentID
FROM notifications
WHERE notificationType = 'Placement'
  AND createdAt >= NOW() - INTERVAL 7 DAY;
```

For PostgreSQL:

```sql
SELECT DISTINCT studentID
FROM notifications
WHERE notificationType = 'Placement'
  AND createdAt >= NOW() - INTERVAL '7 days';
```

Recommended supporting index:

```sql
CREATE INDEX idx_notifications_type_createdAt
ON notifications (notificationType, createdAt);
```

This index speeds the range scan for placement notifications in the recent time window.

# Stage 4

## Problem statement

Fetching notifications on every page load for every student overloads the database. Even if most calls return only a few rows, the high request volume and repeated SQL execution cause poor user experience.

## Suggested solutions

1. Separate badge count from notification list

- Use a lightweight endpoint like `/api/notifications/unread/count` to return only the unread count.
- Fetch the actual notification list only when the user opens the notifications panel.
- This reduces work on every page load and avoids repeated large queries.

2. Cache unread counts

- Maintain an in-memory cache or Redis cache keyed by `studentID` for unread counts.
- Invalidate/update the cache on notification create/read events.
- This turns frequent count requests into cheap cache lookups.

3. Use real-time push for updates

- Push new notifications and unread count updates over WebSocket/SSE.
- The client updates the badge immediately instead of polling the server.
- Polling can be limited to a longer interval or used only as a fallback.

4. Add pagination and limit result size

- Never load the full notification history on page load.
- Use page size limits such as `limit=20` and `offset`/`cursor` for browsing.
- Keep initial loads efficient and avoid large payloads.

5. Precompute / denormalize for heavy reports

- If analytics or filtering by notification type are common, build a read-optimized view or precomputed summary table.
- For example, maintain a `student_notification_summary` table with counts per type and date buckets.

## Tradeoffs

- Cache consistency: caches can become stale if invalidation is incorrect. Use event-driven updates and short TTLs.
- Complexity: real-time delivery and caching add engineering overhead.
- Storage overhead: indexes and summary tables increase storage but improve read performance.
- Freshness vs load: pushing updates and caching favors low latency; batch updates reduce write pressure but may delay badge accuracy.

## Recommended pattern

- Keep a lightweight count endpoint for page load.
- Show only the most recent notifications on demand.
- Use a WebSocket/SSE channel for live notification updates.
- Cache frequently read metadata like unread counts in Redis.
- Index only the query-critical columns rather than every column.

## Scaling and volume challenges

Potential problems:

- Notification volume can grow quickly for active users.
- Query performance may degrade without proper indexes.
- Storage costs increase if old notifications are retained indefinitely.
- Real-time fan-out may create high connection and message load.

Solutions:

- Archive or delete notifications older than a retention window (e.g. 90 days).
- Use TTL indexes or background archival jobs to remove stale records.
- Partition or shard by `userId` for large user bases.
- Cache unread counts in Redis for frequent count queries.
- Use batched writes when creating notifications from bulk events.

## Sample MongoDB queries

Insert a notification:

```js
db.notifications.insertOne({
  userId: "user_456",
  type: "transaction",
  title: "Payment received",
  message: "Your payment of $45.00 has been received.",
  category: "transactions",
  link: "/wallet/transactions/789",
  metadata: { amount: 45.0, currency: "USD" },
  isRead: false,
  createdAt: new Date(),
  readAt: null,
});
```

Fetch notifications for a user:

```js
db.notifications.find({ userId: "user_456" }).sort({ createdAt: -1 }).limit(20);
```

Count unread notifications:

```js
db.notifications.countDocuments({ userId: "user_456", isRead: false });
```

Mark a notification as read:

````js
db.notifications.updateOne(
  { _id: ObjectId("..."), userId: "user_456" },
  { $set: { isRead: true, readAt: new Date() } },
);

# Stage 5

## Observed shortcomings in the proposed `notify_all` implementation

The pseudocode below is problematic for a bulk send to 50,000 students:

```text
function notify_all(student_ids: array, message: string):
  for student_id in student_ids:
    send_email(student_id, message)  # calls Email API
    save_to_db(student_id, message)  # DB insert
    push_to_app(student_id, message)  # implementation is based on whatever
                                   # real time notification mechanism you have chosen in Stage 1
````

Why this is bad:

- It is sequential: one student after another. At 50,000 recipients, it is extremely slow.
- It couples email send, database write, and push notification in one request path.
- A failure in `send_email` or `save_to_db` can abort the whole operation or leave partial state.
- It offers no retry/backoff strategy and no durable tracking of success/failure.
- It may overload services and exceed API rate limits.

## Proposed redesign for reliability and speed

### Key principles

- Decouple the user-facing request from the bulk work.
- Use a queue for durable task processing.
- Treat email send and notification creation as separate, resilient work units.
- Persist intent before calling external systems.
- Use batching and worker concurrency.

### Revised architecture

1. Receive the bulk notification request.
2. Validate and persist a bulk campaign record.
3. Enqueue per-student notification jobs into a work queue.
4. Process jobs asynchronously with retry/backoff.
5. Send email and save in DB independently, but coordinate via event publishing.
6. Push real-time app updates only after notification persistence succeeds.

## Revised pseudocode

```text
function notify_all(student_ids: array, message: string):
  campaign_id = create_campaign_record(message, student_ids.length)
  for student_id in student_ids.batch(500):
    enqueue_job({
      campaignId: campaign_id,
      studentIds: student_id,
      message: message,
    })
  return { campaignId: campaign_id, status: "queued" }
```

Worker logic:

```text
function process_notification_batch(job):
  for student_id in job.studentIds:
    notification_id = save_notification_record(
      studentId=student_id,
      message=job.message,
      type="Placement",
      isRead=false,
      createdAt=now()
    )
    publish_event("notification.created", {
      notificationId: notification_id,
      studentId: student_id,
      type: "Placement",
    })
    enqueue_email_job({
      studentId: student_id,
      notificationId: notification_id,
      message: job.message,
    })
```

Email worker logic:

```text
function process_email_job(job):
  try:
    email_api.send(
      to=job.studentId,
      subject="Important placement update",
      body=job.message
    )
    mark_email_job_complete(job.id)
  except transient_error as e:
    retry_with_backoff(job)
  except permanent_error as e:
    mark_email_job_failed(job.id, reason=e.message)
```

Real-time push logic:

```text
on notification.created event:
  push_to_app_channel(studentId, {
    event: "notification.created",
    data: { id: notificationId, message: job.message, isRead: false }
  })
```

## Should email saving to DB happen together?

No, not in the same synchronous loop.

- The system should first persist the notification and job metadata reliably.
- Then it should asynchronously call the Email API.
- This avoids blocking the bulk request on email latency and external failures.
- It also ensures the notification is durable even if the email send is delayed or failed.

If atomicity is desired:

- Persist a notification record and an email job record in one local DB transaction.
- Do not call the external email API until the transaction succeeds.

## Why this design is reliable

- Durable queueing prevents lost work if the application crashes mid-send.
- Batching improves throughput and avoids 50,000 individual request spikes.
- Separate workers let email sending and DB writes scale independently.
- Retry and dead-letter handling avoid transient failures causing permanent data loss.
- Event-driven push keeps the app updated only after persistence succeeds.

## Additional robustness points

- Track progress with a campaign/audit record and per-student status.
- Use idempotent workers so retries do not create duplicate notifications or duplicate emails.
- Monitor failure rates and alert when a certain number of email jobs fail.
- Consider rate limiting or external API quotas for the Email API.
- Use bulk email provider API support if available rather than 50,000 one-off sends.

## Example bulk job flow

1. `POST /api/notifications/bulk` receives HR request.
2. System stores a campaign row with `campaignId`, `message`, `recipientCount`, `status: queued`.
3. The API enqueues a set of worker jobs in Redis/RabbitMQ/Kafka.
4. Workers process jobs in parallel and write notification rows.
5. Workers publish real-time events and enqueue email jobs.
6. Email workers retry failures and mark completion.
7. The UI can poll campaign status or receive webhook updates.

);

````

Mark multiple notifications as read:

```js
db.notifications.updateMany(
  { userId: "user_456", _id: { $in: [ObjectId("..."), ObjectId("...")] } },
  { $set: { isRead: true, readAt: new Date() } },
);
````

Archive old notifications:

```js
db.notifications.deleteMany({
  createdAt: { $lt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) },
});
```

## Alternative storage

If a relational store is required, PostgreSQL with a `notifications` table and a `JSONB metadata` column is also viable, but MongoDB is preferred for simpler schema flexibility and scale for event-driven notification data.
