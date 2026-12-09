// Telegram database backup and restore bot for Ahead Academy.
require("dotenv").config();

const TelegramBot = require("node-telegram-bot-api");
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const token = process.env.TELEGRAM_BOT_TOKEN;
const adminIds = new Set(
  String(process.env.ADMIN_CHAT_ID || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
);
const databasePath = path.resolve(
  process.env.ATTENDANCE_DB_PATH || "/data/ahead_attendance.db"
);
const previousDatabasePath = `${databasePath}.pre-restore.db`;
const python = process.platform === "win32" ? "python" : "python3";
const sqliteBackupScript = "import sqlite3,sys; src=sqlite3.connect(sys.argv[1], timeout=60); dst=sqlite3.connect(sys.argv[2], timeout=60); src.backup(dst); dst.close(); src.close()";
const sqliteCheckScript = "import sqlite3,sys; c=sqlite3.connect(sys.argv[1], timeout=60); r=c.execute('PRAGMA integrity_check').fetchone(); print(r[0] if r else 'failed'); c.close()";

if (!token) {
  console.error("Set TELEGRAM_BOT_TOKEN in the bot service environment.");
  process.exit(1);
}

if (adminIds.size === 0) {
  console.error("Set ADMIN_CHAT_ID to the Telegram user ID(s) allowed to back up and restore the database.");
  process.exit(1);
}

const bot = new TelegramBot(token, { polling: true });

function isAdmin(message) {
  return (
    message.chat?.type === "private" &&
    String(message.from?.id || "") === String(message.chat?.id || "") &&
    adminIds.has(String(message.from?.id || ""))
  );
}

async function validateDatabase(filePath) {
  const handle = await fs.promises.open(filePath, "r");
  try {
    const header = Buffer.alloc(16);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    if (bytesRead !== 16 || header.toString("ascii") !== "SQLite format 3\0") {
      throw new Error("That file is not a valid SQLite database.");
    }
  } finally {
    await handle.close();
  }

  const check = spawnSync(python, ["-c", sqliteCheckScript, filePath], {
    encoding: "utf8",
    timeout: 120000,
  });
  if (check.error || check.status !== 0 || check.stdout.trim() !== "ok") {
    throw new Error("The database failed its integrity check and was not restored.");
  }
}

function copySqliteDatabase(sourcePath, targetPath) {
  const copy = spawnSync(python, ["-c", sqliteBackupScript, sourcePath, targetPath], {
    encoding: "utf8",
    timeout: 120000,
  });
  if (copy.error || copy.status !== 0) {
    throw new Error("SQLite could not safely copy the database.");
  }
}

async function keepOnlyLatestRestoreBackup() {
  const directory = path.dirname(databasePath);
  const oldPrefix = `${path.basename(databasePath)}.pre-restore-`;
  const entries = await fs.promises.readdir(directory, { withFileTypes: true });
  const oldBackups = entries
    .filter((entry) => entry.isFile() && entry.name.startsWith(oldPrefix) && /^\d+$/.test(entry.name.slice(oldPrefix.length)))
    .map((entry) => path.join(directory, entry.name));

  if (!fs.existsSync(previousDatabasePath) && oldBackups.length > 0) {
    const newestOldBackup = (await Promise.all(oldBackups.map(async (filePath) => ({
      filePath,
      modified: (await fs.promises.stat(filePath)).mtimeMs,
    })))).sort((a, b) => b.modified - a.modified)[0].filePath;
    const migrationPath = `${previousDatabasePath}.migrating`;
    await fs.promises.copyFile(newestOldBackup, migrationPath);
    await validateDatabase(migrationPath);
    await fs.promises.rename(migrationPath, previousDatabasePath);
  }

  if (fs.existsSync(previousDatabasePath)) {
    await validateDatabase(previousDatabasePath);
    await Promise.all(oldBackups.map((filePath) => fs.promises.unlink(filePath).catch(() => {})));
  }
}

async function sendDatabaseBackup(chatId) {
  if (!fs.existsSync(databasePath)) {
    throw new Error(`Database file not found at ${databasePath}`);
  }
  const snapshotPath = `${databasePath}.telegram-backup-${process.pid}-${Date.now()}.db`;
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  try {
    copySqliteDatabase(databasePath, snapshotPath);
    await validateDatabase(snapshotPath);
    await bot.sendDocument(chatId, fs.createReadStream(snapshotPath), {}, {
      filename: `ahead-academy-${date}.db`,
    });
  } finally {
    await fs.promises.unlink(snapshotPath).catch(() => {});
  }
}

bot.onText(/^\/(?:start|help)(?:@\w+)?$/, async (message) => {
  if (!isAdmin(message)) return;
  await bot.sendMessage(
    message.chat.id,
    "Ahead Academy database backup bot.\n\nSend /backup to download a backup. Send a valid .db file to restore the database."
  );
});

bot.onText(/^\/(?:backup|db|download_db)(?:@\w+)?$/, async (message) => {
  if (!isAdmin(message)) return;
  try {
    await bot.sendMessage(message.chat.id, "Preparing the database backup...");
    await sendDatabaseBackup(message.chat.id);
  } catch (error) {
    console.error("Database backup failed:", error);
    await bot.sendMessage(message.chat.id, `Backup failed: ${error.message}`);
  }
});

bot.on("document", async (message) => {
  if (!isAdmin(message) || !message.document?.file_name?.toLowerCase().endsWith(".db")) return;

  const tempPath = path.join(
    path.dirname(databasePath),
    `.restore-${process.pid}-${Date.now()}.db`
  );
  try {
    await bot.sendMessage(message.chat.id, "Checking the database file before restoring...");
    await fs.promises.mkdir(path.dirname(databasePath), { recursive: true });
    const fileUrl = await bot.getFileLink(message.document.file_id);
    const response = await fetch(fileUrl);
    if (!response.ok) throw new Error(`Telegram file download failed (${response.status}).`);
    const bytes = Buffer.from(await response.arrayBuffer());
    await fs.promises.writeFile(tempPath, bytes, { flag: "wx" });
    await validateDatabase(tempPath);

    if (fs.existsSync(databasePath)) {
      copySqliteDatabase(databasePath, previousDatabasePath);
    }
    copySqliteDatabase(tempPath, databasePath);
    await fs.promises.unlink(tempPath);
    await keepOnlyLatestRestoreBackup().catch((error) => {
      console.error("Restore succeeded, but older backup cleanup failed:", error);
    });
    await bot.sendMessage(
      message.chat.id,
      `Database restored successfully. The uploaded file passed SQLite integrity checks.${fs.existsSync(previousDatabasePath) ? ` The latest pre-restore copy is kept at ${previousDatabasePath}; older copies were removed.` : ""}`
    );
  } catch (error) {
    await fs.promises.unlink(tempPath).catch(() => {});
    console.error("Database restore failed:", error);
    await bot.sendMessage(message.chat.id, `Restore failed; the current database was not replaced. ${error.message}`);
  }
});

keepOnlyLatestRestoreBackup().catch((error) => {
  console.error("Could not consolidate older pre-restore backups:", error);
});

let lastScheduledBackupDate = "";
setInterval(async () => {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const today = `${values.year}-${values.month}-${values.day}`;
  if (values.hour !== "21" || values.minute !== "55" || lastScheduledBackupDate === today) return;
  lastScheduledBackupDate = today;

  for (const adminId of adminIds) {
    try {
      await sendDatabaseBackup(adminId);
    } catch (error) {
      console.error(`Scheduled backup failed for admin ${adminId}:`, error);
    }
  }
}, 30_000);

bot.on("polling_error", (error) => console.error("Telegram polling error:", error.message));
console.log(`Backup bot started. Database: ${databasePath}. Configured admins: ${adminIds.size}.`);
