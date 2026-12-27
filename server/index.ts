import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { mkdirSync } from "node:fs";
import { unlink } from "node:fs/promises";
import path from "node:path";
import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { AccessToken } from "livekit-server-sdk";
import multer from "multer";
import { WebSocketServer, type WebSocket } from "ws";
import { roomIdForCode, RoomStore, type Session } from "./rooms.js";
import { normalizeName, normalizeRoomCode, normalizeSharedLink } from "./validation.js";

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const dataDir = path.resolve(process.env.DATA_DIR ?? "./data");
const clientDist = path.resolve(process.env.CLIENT_DIST ?? "./dist/public");
const livekitUrl = process.env.LIVEKIT_PUBLIC_URL?.replace(/\/$/, "");
const livekitKey = process.env.LIVEKIT_API_KEY;
const livekitSecret = process.env.LIVEKIT_API_SECRET;
const voiceConfigured = Boolean(livekitUrl && livekitKey && livekitSecret);
const maxUploadMb = Math.min(100, Math.max(1, Number.parseInt(process.env.MAX_UPLOAD_MB ?? "30", 10)));
const allowedOrigins = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  ...(process.env.ALLOWED_ORIGINS ?? "").split(",").map((origin) => origin.trim()).filter(Boolean),
]);

mkdirSync(dataDir, { recursive: true });
const store = new RoomStore();
const app = express();

if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https://tile.openstreetmap.org"],
      mediaSrc: ["'self'", "blob:"],
      connectSrc: ["'self'", "ws:", "wss:", "https://party.intercom.gravbox.art", "https://bitchord.kushagrasingh.in", "https://api.open-meteo.com"],
      frameSrc: ["https://www.google.com"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
}));
app.use(express.json({ limit: "12kb" }));

const joinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Terlalu banyak percobaan masuk. Tunggu beberapa menit." },
});

const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 40,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Batas unggah tercapai. Coba lagi nanti." },
});

function bearerToken(header: string | undefined): string | null {
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice(7).trim() || null;
}

const authenticate: RequestHandler = (req, res, next) => {
  const token = bearerToken(req.headers.authorization);
  const session = token ? store.getSession(token) : null;
  if (!session) {
    res.status(401).json({ error: "Sesi berakhir. Masuk ke room lagi." });
    return;
  }
  req.session = session;
  next();
};

async function livekitGrant(session: Session) {
  if (!voiceConfigured) return null;
  const grant = new AccessToken(livekitKey, livekitSecret, {
    identity: session.id,
    name: session.name,
    ttl: "6h",
  });
  grant.addGrant({
    roomJoin: true,
    room: session.roomId,
    canPublish: true,
    canSubscribe: true,
  });
  return { url: livekitUrl!, token: await grant.toJwt() };
}

async function sessionPayload(token: string, session: Session) {
  return {
    token,
    participantId: session.id,
    name: session.name,
    roomId: session.roomId,
    livekit: await livekitGrant(session),
    state: store.publicState(session.roomId),
  };
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, voiceConfigured });
});

app.post("/api/join", joinLimiter, async (req, res, next) => {
  try {
    const name = normalizeName(req.body?.name);
    const roomCode = normalizeRoomCode(req.body?.roomCode);
    if (!name || !roomCode) {
      res.status(400).json({
        error: "Nama 1 sampai 24 karakter. Kode room 6 sampai 32 karakter berisi huruf, angka, atau tanda hubung.",
      });
      return;
    }
    const roomId = roomIdForCode(roomCode);
    const { token, session } = store.createSession(name, roomId);
    res.status(201).json(await sessionPayload(token, session));
  } catch (error) {
    next(error);
  }
});

app.get("/api/session", authenticate, async (req, res, next) => {
  try {
    res.json(await sessionPayload(bearerToken(req.headers.authorization)!, req.session!));
  } catch (error) {
    next(error);
  }
});

app.post("/api/leave", authenticate, (req, res) => {
  store.deleteSession(bearerToken(req.headers.authorization)!);
  res.json({ ok: true });
});

const allowedExtensions = new Set([".aac", ".flac", ".m4a", ".mp3", ".ogg", ".opus", ".wav"]);
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, callback) => {
      const directory = path.join(dataDir, req.session!.roomId);
      mkdirSync(directory, { recursive: true });
      callback(null, directory);
    },
    filename: (_req, file, callback) => {
      callback(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`);
    },
  }),
  limits: { files: 1, fileSize: maxUploadMb * 1024 * 1024, fields: 0 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    if (!file.mimetype.startsWith("audio/") || !allowedExtensions.has(extension)) {
      callback(new Error("File harus berupa audio MP3, M4A, AAC, OGG, OPUS, WAV, atau FLAC."));
      return;
    }
    callback(null, true);
  },
});

async function removeFile(filePath: string | undefined): Promise<void> {
  if (!filePath) return;
  await unlink(filePath).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") console.error("Gagal menghapus file lama:", error.message);
  });
}

app.post("/api/tracks", authenticate, uploadLimiter, upload.single("track"), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: "Pilih satu file audio." });
      return;
    }
    const name = path.basename(req.file.originalname).replace(/[\p{Cc}]/gu, "").slice(0, 120) || "Lagu";
    const previous = store.setTrack(req.session!.roomId, {
      id: path.parse(req.file.filename).name,
      name,
      mimeType: req.file.mimetype,
      size: req.file.size,
      storagePath: req.file.path,
    });
    await removeFile(previous?.storagePath);
    res.status(201).json({ state: store.publicState(req.session!.roomId) });
  } catch (error) {
    await removeFile(req.file?.path);
    next(error);
  }
});

app.get("/api/tracks/:id", authenticate, (req, res, next) => {
  const track = store.getOrCreate(req.session!.roomId).track;
  if (!track || track.id !== req.params.id) {
    res.status(404).json({ error: "Lagu tidak ditemukan di room ini." });
    return;
  }
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("Content-Type", track.mimeType);
  res.sendFile(track.storagePath, { dotfiles: "allow" }, (error) => {
    if (error && res.headersSent) next(error);
    else if (error) res.status(404).json({ error: "File lagu tidak ditemukan." });
  });
});

app.delete("/api/tracks", authenticate, async (req, res, next) => {
  try {
    const previous = store.clearTrack(req.session!.roomId);
    await removeFile(previous?.storagePath);
    res.json({ state: store.publicState(req.session!.roomId) });
  } catch (error) {
    next(error);
  }
});

app.put("/api/links", authenticate, (req, res) => {
  const kind = req.body?.kind;
  if (kind !== "bitchord" && kind !== "maps") {
    res.status(400).json({ error: "Jenis link tidak dikenal." });
    return;
  }
  const url = req.body?.url === null ? null : normalizeSharedLink(kind, req.body?.url);
  if (req.body?.url !== null && !url) {
    res.status(400).json({
      error: kind === "bitchord"
        ? "Gunakan link invite Bitchord HTTPS yang valid."
        : "Gunakan link Google Maps HTTPS yang valid.",
    });
    return;
  }
  store.setLink(req.session!.roomId, kind, url);
  res.json({ state: store.publicState(req.session!.roomId) });
});

app.use(express.static(clientDist, { index: false, maxAge: "1h" }));
app.get("/{*path}", (req, res, next) => {
  if (req.method !== "GET" || req.path.startsWith("/api/")) {
    next();
    return;
  }
  res.sendFile(path.join(clientDist, "index.html"), (error) => {
    if (error) next(error);
  });
});

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const message = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE"
    ? `Ukuran lagu maksimal ${maxUploadMb} MB.`
    : error instanceof Error && error.message.startsWith("File harus")
      ? error.message
      : "Terjadi kesalahan server. Coba lagi.";
  const status = error instanceof multer.MulterError || message.startsWith("File harus") ? 400 : 500;
  if (status === 500) console.error(error);
  res.status(status).json({ error: message });
};
app.use(errorHandler);

const server = createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 });

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const requestOrigins = [`http://${req.headers.host}`, `https://${req.headers.host}`];
  const originAllowed = !req.headers.origin
    || allowedOrigins.has(req.headers.origin)
    || requestOrigins.includes(req.headers.origin);
  const session = url.pathname === "/ws" ? store.getSession(url.searchParams.get("token") ?? "") : null;
  if (!session || !originAllowed) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (webSocket) => {
    wss.emit("connection", webSocket, req, session);
  });
});

wss.on("connection", (socket: WebSocket, _req: IncomingMessage, session: Session) => {
  store.connect(session, socket);
  socket.send(JSON.stringify({ type: "state", state: store.publicState(session.roomId), serverNow: Date.now() }));
  store.broadcastPresence(session.roomId);

  socket.on("message", (raw) => {
    try {
      const message = JSON.parse(raw.toString()) as {
        type?: unknown;
        action?: unknown;
        positionSeconds?: unknown;
        revision?: unknown;
      };
      if (message.type !== "playback" || !["play", "pause", "seek", "end"].includes(String(message.action))) {
        throw new Error("Perintah tidak dikenal.");
      }
      store.command(session, {
        action: message.action as "play" | "pause" | "seek" | "end",
        positionSeconds: message.positionSeconds,
        revision: message.revision,
      });
    } catch (error) {
      const message = error instanceof Error && error.message === "STALE_REVISION"
        ? "Ada perubahan baru. Posisi playback sudah disamakan lagi."
        : error instanceof Error ? error.message : "Perintah playback gagal.";
      store.sendError(session.roomId, session.id, message);
    }
  });

  socket.on("close", () => store.disconnect(session, socket));
});

const heartbeat = setInterval(() => {
  for (const socket of wss.clients) {
    if (socket.readyState === socket.OPEN) socket.ping();
  }
}, 30_000);

server.listen(port, "0.0.0.0", () => {
  console.log(`Intercom siap di http://localhost:${port}. Voice: ${voiceConfigured ? "aktif" : "belum dikonfigurasi"}.`);
});

function shutdown() {
  clearInterval(heartbeat);
  for (const socket of wss.clients) socket.close(1001, "Server berhenti");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5_000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
