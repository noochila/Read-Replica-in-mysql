# MySQL Read Replica Setup using Docker

A **MySQL Primary–Replica architecture** using Docker with **GTID-based replication** and a Node.js API that routes writes to the primary and reads to the replica.

---

## Prerequisites

- Docker + Docker Compose
- Node.js 18+

---

## Project Structure

```
project/
 ├── mysql-replica-setup.yml   # Docker Compose for primary + replica
 ├── app.js                    # Express API
 ├── db.js                     # Connection pools (primary + replica)
 ├── shardManager.js           # Shard routing logic
 └── README.md
```

---

## 1. Start the Containers

```bash
docker compose -f mysql-replica-setup.yml up -d
```

This starts:
| Container | Port | Role |
|---|---|---|
| `mysql-primary` | `3306` | Handles all writes |
| `mysql-replica` | `3307` | Handles all reads |

---

## 2. Configure the Primary

```bash
docker exec -it mysql-primary mysql -uroot -proot
```

```sql
CREATE DATABASE shard_0;

CREATE USER 'replica_user'@'%'
IDENTIFIED WITH mysql_native_password BY 'password';

GRANT REPLICATION SLAVE ON *.* TO 'replica_user'@'%';

FLUSH PRIVILEGES;
```

---

## 3. Configure the Replica

```bash
docker exec -it mysql-replica mysql -uroot -proot
```

```sql
STOP REPLICA;
RESET REPLICA ALL;

CHANGE MASTER TO
  MASTER_HOST='mysql-primary',
  MASTER_USER='replica_user',
  MASTER_PASSWORD='password',
  MASTER_AUTO_POSITION=1;

START REPLICA;
```

> `MASTER_HOST='mysql-primary'` works because both containers are on the same Docker network — Docker resolves the container name automatically.

---

## 4. Verify Replication

```sql
SHOW REPLICA STATUS\G
```

Look for:
```
Replica_IO_Running: Yes
Replica_SQL_Running: Yes
Seconds_Behind_Source: 0
```

---

## 5. Create the Table

On the **primary** (replica will get it automatically):

```bash
docker exec -it mysql-primary mysql -uroot -proot shard_0
```

```sql
CREATE TABLE users (
    id    CHAR(36)     PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    name  VARCHAR(255) NOT NULL
);
```

---

## 6. Start the API

```bash
npm install
node app.js
```

```
Server running on port 3000
```

---

## API Endpoints

### POST `/user` — Create a user
Writes to **primary (3306)**

```bash
curl -X POST http://localhost:3000/user \
  -H "Content-Type: application/json" \
  -d '{"name": "Manoj", "email": "manoj@example.com"}'
```

Response:
```json
{
  "message": "User created",
  "userId": "550e8400-e29b-41d4-a716-446655440000"
}
```

---

### GET `/user/:id` — Get user by ID
Reads from **replica (3307)**

```bash
curl http://localhost:3000/user/550e8400-e29b-41d4-a716-446655440000
```

Response:
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "name": "Manoj",
  "email": "manoj@example.com"
}
```

---

### GET `/users/count` — Count all users
Reads from **replica (3307)**

```bash
curl http://localhost:3000/users/count
```

Response:
```json
{ "totalUsers": 3 }
```

---

## Postman Setup

### Import collection

Open Postman → **Import** → **Raw text** → paste:

```json
{
  "info": {
    "name": "MySQL Shard Read Replica",
    "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  "item": [
    {
      "name": "Create User",
      "request": {
        "method": "POST",
        "url": "http://localhost:3000/user",
        "header": [{ "key": "Content-Type", "value": "application/json" }],
        "body": {
          "mode": "raw",
          "raw": "{\n  \"name\": \"Manoj\",\n  \"email\": \"manoj@example.com\"\n}"
        }
      }
    },
    {
      "name": "Get User by ID",
      "request": {
        "method": "GET",
        "url": "http://localhost:3000/user/{{userId}}"
      }
    },
    {
      "name": "Count All Users",
      "request": {
        "method": "GET",
        "url": "http://localhost:3000/users/count"
      }
    }
  ]
}
```

### Manual setup

#### Create User
| | |
|---|---|
| Method | `POST` |
| URL | `http://localhost:3000/user` |
| Headers | `Content-Type: application/json` |
| Body | `raw → JSON` → `{ "name": "Manoj", "email": "manoj@example.com" }` |

#### Get User by ID
| | |
|---|---|
| Method | `GET` |
| URL | `http://localhost:3000/user/<userId>` |

#### Count Users
| | |
|---|---|
| Method | `GET` |
| URL | `http://localhost:3000/users/count` |

---

## Test Replication Manually

Write on **primary**, read on **replica**:

```bash
# Insert directly on primary
docker exec -it mysql-primary mysql -uroot -proot shard_0 \
  -e "INSERT INTO users (id, name, email) VALUES (UUID(), 'Test', 'test@example.com');"

# Check replica received it
docker exec -it mysql-replica mysql -uroot -proot shard_0 \
  -e "SELECT * FROM users;"
```

---

## Docker Commands

```bash
# Start
docker compose -f mysql-replica-setup.yml up -d

# Check status
docker compose -f mysql-replica-setup.yml ps

# View logs
docker compose -f mysql-replica-setup.yml logs -f

# Stop (keep data)
docker compose -f mysql-replica-setup.yml down

# Stop + wipe all data
docker compose -f mysql-replica-setup.yml down -v
```

---

## Troubleshooting

**`Replica_IO_Running: No`**
- Credentials are wrong or containers can't reach each other
- Run `docker compose -f mysql-replica-setup.yml ps` to confirm both are up

**`Replica_SQL_Running: No`**
- Data mismatch between primary and replica
- Reset and reconfigure:
```sql
STOP REPLICA;
RESET REPLICA ALL;
-- then re-run CHANGE MASTER TO ...
```

**Data not syncing**
- Confirm both threads are `Yes` in `SHOW REPLICA STATUS\G`
- Check `Seconds_Behind_Source` — should be `0`

---

## Important Rules

| Do | Don't |
|---|---|
| Write only to **primary** | Write directly to replica |
| Read from **replica** | Manually insert into replica |
| Use GTID (`MASTER_AUTO_POSITION=1`) | Use manual binlog positions |

---

## How It Works

```
POST /user   →  db.write  →  mysql-primary (3306)
                                   │
                              GTID binlog replication
                                   ▼
GET /user    →  db.read   →  mysql-replica (3307)
```

- Primary logs every change to the **binary log**
- Replica's IO thread pulls those logs
- Replica's SQL thread applies them
- GTID ensures no transaction is applied twice — safe and automatic
