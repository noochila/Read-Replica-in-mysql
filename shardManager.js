import crypto from "crypto";
import shards from "./db.js";

// Convert any key → numeric hash
function hashKey(key) {
  const hash = crypto.createHash("md5").update(key).digest("hex");
  return parseInt(hash.substring(0, 8), 16);
}

// Get shard based on key
function getShard(key) {
  const hash = hashKey(key);
  const index = hash % shards.length;
  return shards[index];
}

export { getShard };