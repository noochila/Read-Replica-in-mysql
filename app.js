import express from "express";
import { v4 as uuidv4 } from "uuid";
import { getShard } from "./shardManager.js";
import shards from "./db.js";

const app = express();
app.use(express.json());

/**
 * Create User
 * No ID from client → generate here
 */
app.post("/user", async (req, res) => {
  try {
    const { name, email } = req.body;

    // Step 1: Generate unique ID
    const userId = uuidv4();

    // Step 2: Pick shard using ID
    const db = getShard(userId);

    // Step 3: Insert
    await db.write.query(
      "INSERT INTO users (id, name, email) VALUES (?, ?, ?)",
      [userId, name, email]
    );

    res.json({
      message: "User created",
      userId,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send("Error creating user");
  }
});

/**
 * Get User by ID
 */
app.get("/user/:id", async (req, res) => {
  try {
    const userId = req.params.id;

    // Find correct shard
    const db = getShard(userId);

    const [rows] = await db.read.query(
      "SELECT * FROM users WHERE id = ?",
      [userId]
    );

    if (rows.length === 0) {
      return res.status(404).send("User not found");
    }

    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Error fetching user");
  }
});

/**
 * Count users across ALL shards
 */
app.get("/users/count", async (req, res) => {
  try {
    let total = 0;

    for (let db of shards) {
      const [rows] = await db.read.query("SELECT COUNT(*) as count FROM users");
      total += rows[0].count;
    }

    res.json({ totalUsers: total });
  } catch (err) {
    console.error(err);
    res.status(500).send("Error counting users");
  }
});

app.listen(3000, () => {
  console.log("Server running on port 3000");
});