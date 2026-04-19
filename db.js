import mysql from "mysql2/promise";

// Create pools for each shard
const shards = [{
    write: mysql.createPool({
        host: "127.0.0.1",
        user: "root",
        password: "root",
        port: 3306,
        database: "shard_0",
        connectionLimit: 5,
    }),
    read: mysql.createPool({
        host: "127.0.0.1",
        user: "root",
        password: "root",
        database: "shard_0",
        port: 3307,
        connectionLimit: 5,
    })
}];

export default shards;