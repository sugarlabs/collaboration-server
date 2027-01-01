import express from "express";
import cors from "cors";
import * as http from "http";
import { Server } from "socket.io";
import dotenv from "dotenv";
import morgan from "morgan";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8080;

// Log the middleware
app.use(morgan("combined"));

app.use(
  cors({
    origin: process.env.ALLOWED_ORIGINS
      ? process.env.ALLOWED_ORIGINS.split(",")
      : "*",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type"],
  })
);

// Simple test endpoint
app.get("/test", (req, res) => {
  res.json({ ok: true });
});

// Every change carries the whole project, pictures included, so allow more than
// Socket.IO's default of 1 MB. A larger message closes the sender's connection.
const MAX_MESSAGE_BYTES = Number(process.env.MAX_MESSAGE_BYTES) || 10e6;

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST"] },
  maxHttpBufferSize: MAX_MESSAGE_BYTES,
});
const rooms = new Map();
// The project of each room, kept as block id -> block. Two users who change
// different blocks at the same time then both keep their work.
const projectBlocks = new Map();
// Keep the project for a while after the last user leaves, because reloading the
// page also leaves the room.
const KEEP_PROJECT_MS = Number(process.env.KEEP_PROJECT_MS) || 5 * 60 * 1000;
const forgetTimers = new Map();

const handleJoinRoom = (socket, { room_id, name }) => {
  // Music Blocks supplies a single room ID from the collaboration URL.
  // Reject invalid IDs before modifying either room membership or cursor state.
  if (typeof room_id !== "string" || room_id.trim() === "") {
    console.warn(`Ignored joinRoom with invalid room ID from ${socket.id}`);
    return;
  }

  socket.join(room_id);

  if (!rooms.has(room_id)) {
    rooms.set(room_id, new Map());
  }

  const room = rooms.get(room_id);
  room.set(socket.id, name);
  clearTimeout(forgetTimers.get(room_id));
  forgetTimers.delete(room_id);

  socket.emit(
    "add-existing-names",
    Array.from(room).map(([id, name]) => ({ id, name }))
  );

  socket.to(room_id).emit("add-new-name", { id: socket.id, name });

  socket.emit(
    "existing-cursor",
    Array.from(room.keys()).map((id) => ({ id }))
  );

  socket.to(room_id).emit("new-cursor", { id: socket.id });

  socket.emit("project-state", {
    blocks: Object.fromEntries(projectBlocks.get(room_id) ?? []),
    users: room.size,
  });

  console.log(`User ${socket.id} joined room ${room_id}`);
};

const leaveRoom = (socket, room_id) => {
  const room = rooms.get(room_id);
  if (!room?.delete(socket.id)) return;

  socket.leave(room_id);
  io.to(room_id).emit("remove-cursor", socket.id);
  if (room.size === 0) {
    rooms.delete(room_id);
    if (projectBlocks.has(room_id)) {
      const forget = () => {
        projectBlocks.delete(room_id);
        forgetTimers.delete(room_id);
      };
      forgetTimers.set(room_id, setTimeout(forget, KEEP_PROJECT_MS));
    }
    console.log(`Room ${room_id} has been removed`);
  }
};

const handleExit = (socket, room_id) => {
  const room = rooms.get(room_id);
  if (!room) return;

  socket.emit("exit-collaboration", Array.from(room.keys()));
  leaveRoom(socket, room_id);
  console.log(`User ${socket.id} exited the collaboration`);
};

// Save the blocks a user changed or removed and pass them on. Every user gets the
// changes in the order they are saved here, so all of them end with the same project.
const handleProjectChange = (socket, { room_id, set = {}, remove = [] }, saved) => {
  if (!rooms.get(room_id)?.has(socket.id)) return;
  if (typeof set !== "object" || set === null || Array.isArray(set)) return;
  if (!Array.isArray(remove)) return;

  if (!projectBlocks.has(room_id)) {
    projectBlocks.set(room_id, new Map());
  }

  const blocks = projectBlocks.get(room_id);
  remove.forEach((id) => blocks.delete(id));
  Object.entries(set).forEach(([id, block]) => blocks.set(id, block));

  socket.to(room_id).emit("project-change", { set, remove });
  // Tells the sender where its change falls among the changes of other users.
  if (typeof saved === "function") saved();
};

const handleDisconnect = (socket) => {
  rooms.forEach((room, room_id) => leaveRoom(socket, room_id));
  console.log(`User disconnected: ${socket.id}`);
};

// Register a handler that ignores events without an object payload. An error
// thrown in a socket handler is uncaught, so it would stop the server for everyone.
const onEvent = (socket, event, handler) => {
  socket.on(event, (data, reply) => {
    if (typeof data !== "object" || data === null) {
      console.warn(`Ignored malformed "${event}" event from ${socket.id}`);
      return;
    }
    handler(data, reply);
  });
};

io.on("connection", (socket) => {
  console.log(`[connection] connected with user: ${socket.id}`);

  onEvent(socket, "joinRoom", (data) => handleJoinRoom(socket, data));

  onEvent(socket, "mouse-move", (data) => {
    const { room_id, x, y, scrollx, scrolly } = data;
    socket
      .to(room_id)
      .emit("mouse-move", { socket_id: socket.id, x, y, scrollx, scrolly });
  });

  onEvent(socket, "new-block-added", (data) => {
    const { room_id, update } = data;
    socket.to(room_id).emit("new-block-added", update);
    console.log(`User ${socket.id} sent the changes in room ${room_id}`);
  });

  onEvent(socket, "new-block-deleted", (data) => {
    const { room_id, update } = data;
    socket.to(room_id).emit("new-block-deleted", update);
    console.log(`User ${socket.id} deleted the block in room ${room_id}`);
  });

  onEvent(socket, "block-moved/connected/disconnected", (data) => {
    const { room_id, update } = data;
    socket.to(room_id).emit("block-moved/connected/disconnected", update);
    console.log(`User ${socket.id} changed the block in room ${room_id}`);
  });

  onEvent(socket, "block-value-updated", (data) => {
    const { room_id, update } = data;
    socket.to(room_id).emit("block-value-updated", update);
    console.log(
      `User ${socket.id} changed the value of a block in room ${room_id}`
    );
  });

  onEvent(socket, "project-change", (data, saved) =>
    handleProjectChange(socket, data, saved)
  );

  // Music Blocks sends { room_id } from the toolbar, but only the room id from
  // the Planet page, so accept both.
  socket.on("exit-collaboration", (data) =>
    handleExit(socket, data?.room_id ?? data)
  );

  socket.on("disconnect", () => handleDisconnect(socket));
});

server.listen(PORT, () => {
  console.log(`Server's up and running on port ${PORT} `);
});
