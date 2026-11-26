# Local Meeting

A lightweight, self-hosted WebRTC video calling, screen sharing, and peer-to-peer chat web application built with Node.js, Express, and WebSockets (`ws`).

## Features

- **Peer-to-Peer Video & Audio**: Direct browser-to-browser streaming using WebRTC (`RTCPeerConnection`).
- **Room-Based Signaling**: Join or create rooms by entering any Room ID (defaults to `general`).
- **Screen Sharing**: Share your screen mid-call using `getDisplayMedia` with seamless track replacement, automatically reverting to your camera when sharing stops.
- **P2P Text Chat**: Real-time messaging over a WebRTC `RTCDataChannel`—chat messages travel directly between peers without passing through the server.
- **Media Controls**: Toggle microphone mute, enable/disable camera, share screen, and leave the room.
- **Zero-Build Frontend**: Pure HTML, CSS, and vanilla JavaScript served directly by Express.

## Tech Stack

- **Backend**: Node.js (CommonJS), [Express](https://expressjs.com/) (`^5.3.0`), [ws](https://github.com/websockets/ws) (`^8.23.0`)
- **Frontend**: Vanilla HTML5, CSS3, JavaScript (WebRTC API, WebSocket API)

## Project Structure

```text
local_meeting/
├── public/
│   ├── index.html   # Meeting UI (video grid, controls bar, P2P chat panel)
│   └── app.js       # WebRTC connection, signaling client, media & chat logic
├── server.js        # Express static server & WebSocket signaling server
├── package.json     # Project metadata and dependencies
└── README.md
```

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18+ recommended)

### Installation

```bash
npm install
```

### Running the Server

```bash
node server.js
```

By default, the server runs on port `3000`. You can override it with the `PORT` environment variable:

```bash
PORT=8080 node server.js
```

### Usage

1. Open `http://localhost:3000` in your browser.
2. Enter a **Room ID** (or keep the default `general`) and click **Join Room**.
3. Allow camera and microphone permissions when prompted.
4. Open the same URL in a second browser tab/window (or another device on your network), enter the same **Room ID**, and click **Join Room** to connect.

## How It Works

1. **Signaling (`server.js`)**: Clients connect via WebSocket (`ws://` or `wss://`) and send a `join` message with a room ID. The server tracks connected clients per room and relays WebRTC signaling payloads (`sdp` offers/answers and `ice` candidates) between peers.
2. **WebRTC Negotiation (`public/app.js`)**: When a second peer joins a room, the existing peer creates an `RTCPeerConnection` and a `chat` `RTCDataChannel`, then sends an SDP offer. The joining peer responds with an SDP answer, and both exchange ICE candidates (using Google's public STUN servers) to establish a direct P2P connection.

## Notes & Limitations

- **HTTPS for LAN Access**: Browsers restrict `getUserMedia` and `getDisplayMedia` to secure contexts (`http://localhost` or `https://`). To connect from another device over a local network IP, serve the app behind HTTPS.
- **1-to-1 Client UI**: Although `server.js` caps rooms at 6 clients, `public/app.js` currently manages a single `RTCPeerConnection` designed for 1-on-1 calls.
- **STUN Only**: The app uses public STUN servers (`stun.l.google.com:19302` and `stun1.l.google.com:19302`) with no TURN relay configured, so connections across strict NATs or restrictive firewalls may not succeed.
