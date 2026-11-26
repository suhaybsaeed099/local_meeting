const http = require('http');
const path = require('path');
const express = require('express');
const { WebSocketServer } = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// Serve static frontend files
app.use(express.static(path.join(__dirname, 'public')));

// Store rooms: roomId -> Set of ws clients
const rooms = new Map();

wss.on('connection', (ws) => {
  let currentRoom = null;

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message.toString());

      if (data.type === 'join') {
        currentRoom = data.room || 'default';
        if (!rooms.has(currentRoom)) {
          rooms.set(currentRoom, new Set());
        }
        const roomClients = rooms.get(currentRoom);

        // Check room capacity (Mesh P2P is practical up to 4-6 users)
        if (roomClients.size >= 6) {
          ws.send(JSON.stringify({ type: 'full', room: currentRoom }));
          return;
        }

        roomClients.add(ws);

        // Notify other peers in this room that a new peer joined
        roomClients.forEach((client) => {
          if (client !== ws && client.readyState === 1) {
            client.send(JSON.stringify({ type: 'peer-joined' }));
          }
        });

        ws.send(JSON.stringify({
          type: 'joined',
          room: currentRoom,
          peersCount: roomClients.size
        }));
        return;
      }

      // Forward signaling messages (sdp offer, sdp answer, ice candidates) to other peers in the room
      if (currentRoom && rooms.has(currentRoom)) {
        rooms.get(currentRoom).forEach((client) => {
          if (client !== ws && client.readyState === 1) {
            client.send(JSON.stringify(data));
          }
        });
      }
    } catch (err) {
      console.error('Error handling WebSocket message:', err);
    }
  });

  ws.on('close', () => {
    if (currentRoom && rooms.has(currentRoom)) {
      const roomClients = rooms.get(currentRoom);
      roomClients.delete(ws);
      if (roomClients.size === 0) {
        rooms.delete(currentRoom);
      } else {
        roomClients.forEach((client) => {
          if (client.readyState === 1) {
            client.send(JSON.stringify({ type: 'peer-left' }));
          }
        });
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`WebRTC Meeting Server running at http://localhost:${PORT}`);
});
