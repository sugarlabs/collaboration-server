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

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST"] },
});
const rooms = new Map();
// The latest project of each room, sent to users who join later
const projects = new Map();

// Each of these events carries the whole project after the change
const PROJECT_EVENTS = [
  "new-block-added",
  "new-block-deleted",
  "block-moved/connected/disconnected",
  "block-value-updated",
];

const handleJoinRoom = (socket, { room_id, name }) => {
  socket.join(room_id);

  if (!rooms.has(room_id)) {
    rooms.set(room_id, new Map());
  }

  const room = rooms.get(room_id);
  room.set(socket.id, name);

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

  // Clients render the project from any project event, so no new event is needed
  if (projects.has(room_id)) {
    socket.emit("new-block-added", projects.get(room_id));
  }

  console.log(`User ${socket.id} joined room ${room_id}`);
};

const handleDisconnect = (socket) => {
  rooms.forEach((room, room_id) => {
    if (room.has(socket.id)) {
      room.delete(socket.id);
      io.to(room_id).emit("remove-cursor", socket.id);
      if (room.size === 0) {
        rooms.delete(room_id);
        projects.delete(room_id);
        console.log(`Room ${room_id} has been removed`);
      }
    }
  });
  console.log(`User disconnected: ${socket.id}`);
};

// Register a handler that ignores events without an object payload. An error
// thrown in a socket handler is uncaught, so it would stop the server for everyone.
const onEvent = (socket, event, handler) => {
  socket.on(event, (data) => {
    if (typeof data !== "object" || data === null) {
      console.warn(`Ignored malformed "${event}" event from ${socket.id}`);
      return;
    }
    handler(data);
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

  PROJECT_EVENTS.forEach((event) => {
    onEvent(socket, event, ({ room_id, update }) => {
      // Only users in a room can change its project. Passing on a change that is not
      // kept would give the users in the room a different project than late joiners.
      if (!rooms.get(room_id)?.has(socket.id)) return;
      projects.set(room_id, update);
      socket.to(room_id).emit(event, update);
      console.log(`User ${socket.id} sent "${event}" in room ${room_id}`);
    });
  });

  onEvent(socket, "exit-collaboration", ({ room_id }) => {
    if (rooms.has(room_id)) {
      const room = rooms.get(room_id);
      const usersArray = Array.from(room).map(([id, name]) => id);
      socket.emit("exit-collaboration", usersArray);
      console.log(`User ${socket.id} exited the collaboration`);
    }
  });

  socket.on("disconnect", () => handleDisconnect(socket));
});

server.listen(PORT, () => {
  console.log(`Server's up and running on port ${PORT} `);
});
