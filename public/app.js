const localVideo = document.getElementById('localVideo');
const remoteVideo = document.getElementById('remoteVideo');
const remoteLabel = document.getElementById('remoteLabel');
const joinBtn = document.getElementById('joinBtn');
const leaveBtn = document.getElementById('leaveBtn');
const roomInput = document.getElementById('roomInput');
const statusBadge = document.getElementById('statusBadge');

const micToggleBtn = document.getElementById('micToggleBtn');
const camToggleBtn = document.getElementById('camToggleBtn');
const screenShareBtn = document.getElementById('screenShareBtn');

const chatInput = document.getElementById('chatInput');
const sendChatBtn = document.getElementById('sendChatBtn');
const chatMessages = document.getElementById('chatMessages');

let localStream = null;
let screenStream = null;
let peerConnection = null;
let socket = null;
let dataChannel = null;
let isScreenSharing = false;

// Public STUN servers
const rtcConfig = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

// Queue ICE candidates until remote description is set
let candidateQueue = [];

function setStatus(text, isConnected = false) {
  statusBadge.innerText = text;
  if (isConnected) {
    statusBadge.classList.add('connected');
  } else {
    statusBadge.classList.remove('connected');
  }
}

function appendChatMessage(msg, type = 'received') {
  const div = document.createElement('div');
  div.className = `chat-msg ${type}`;
  div.innerText = msg;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

async function startMedia() {
  if (!localStream) {
    try {
      localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localVideo.srcObject = localStream;
    } catch (err) {
      console.warn('Could not access camera/mic, falling back or running without preview:', err);
      appendChatMessage(`Media error: ${err.message}`, 'system');
    }
  }
}

function initSignaling(room) {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${protocol}//${window.location.host}`);

  socket.onopen = () => {
    setStatus(`Connecting to ${room}...`);
    socket.send(JSON.stringify({ type: 'join', room }));
  };

  socket.onmessage = async (event) => {
    try {
      const data = JSON.parse(event.data);

      if (data.type === 'joined') {
        setStatus(`Room: ${data.room} (${data.peersCount} peer${data.peersCount > 1 ? 's' : ''})`, true);
        joinBtn.disabled = true;
        roomInput.disabled = true;
        leaveBtn.disabled = false;
      } else if (data.type === 'peer-joined') {
        appendChatMessage('Peer joined the room. Negotiating connection...', 'system');
        // We are the existing peer, so we initiate the offer
        createPeerConnection();
        setupDataChannel(peerConnection.createDataChannel('chat'));

        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);
        socket.send(JSON.stringify({ type: 'sdp', sdp: peerConnection.localDescription }));
      } else if (data.type === 'sdp') {
        await handleSdpMessage(data.sdp);
      } else if (data.type === 'ice') {
        await handleIceCandidate(data.candidate);
      } else if (data.type === 'peer-left') {
        appendChatMessage('Peer disconnected.', 'system');
        handlePeerDisconnect();
      }
    } catch (err) {
      console.error('Signaling error:', err);
    }
  };

  socket.onclose = () => {
    setStatus('Disconnected');
    handlePeerDisconnect();
    joinBtn.disabled = false;
    roomInput.disabled = false;
    leaveBtn.disabled = true;
  };
}

function createPeerConnection() {
  if (peerConnection) return;

  peerConnection = new RTCPeerConnection(rtcConfig);

  // Send local media tracks to the peer
  if (localStream) {
    localStream.getTracks().forEach((track) => {
      peerConnection.addTrack(track, localStream);
    });
  }

  // Handle incoming remote media tracks
  peerConnection.ontrack = (event) => {
    if (remoteVideo.srcObject !== event.streams[0]) {
      remoteVideo.srcObject = event.streams[0];
      remoteLabel.innerText = 'Peer (Connected)';
      appendChatMessage('Remote video stream connected!', 'system');
    }
  };

  // Discover and send ICE candidates
  peerConnection.onicecandidate = (event) => {
    if (event.candidate && socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'ice', candidate: event.candidate }));
    }
  };

  // Listen for data channel created by remote peer
  peerConnection.ondatachannel = (event) => {
    setupDataChannel(event.channel);
  };

  peerConnection.onconnectionstatechange = () => {
    if (peerConnection.connectionState === 'connected') {
      setStatus('Call Active (P2P)', true);
    } else if (peerConnection.connectionState === 'disconnected' || peerConnection.connectionState === 'failed') {
      setStatus('Call Interrupted');
    }
  };
}

function setupDataChannel(channel) {
  dataChannel = channel;
  dataChannel.onopen = () => {
    chatInput.disabled = false;
    sendChatBtn.disabled = false;
    appendChatMessage('P2P Chat connected.', 'system');
  };
  dataChannel.onclose = () => {
    chatInput.disabled = true;
    sendChatBtn.disabled = true;
    appendChatMessage('P2P Chat closed.', 'system');
  };
  dataChannel.onmessage = (event) => {
    appendChatMessage(event.data, 'received');
  };
}

async function handleSdpMessage(sdp) {
  if (!peerConnection) {
    createPeerConnection();
  }

  await peerConnection.setRemoteDescription(new RTCSessionDescription(sdp));

  // Process any queued candidates
  while (candidateQueue.length > 0) {
    const candidate = candidateQueue.shift();
    await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
  }

  if (sdp.type === 'offer') {
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    socket.send(JSON.stringify({ type: 'sdp', sdp: peerConnection.localDescription }));
  }
}

async function handleIceCandidate(candidate) {
  if (peerConnection && peerConnection.remoteDescription) {
    try {
      await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (e) {
      console.error('Error adding ICE candidate:', e);
    }
  } else {
    candidateQueue.push(candidate);
  }
}

function handlePeerDisconnect() {
  if (remoteVideo.srcObject) {
    remoteVideo.srcObject.getTracks().forEach((track) => track.stop());
    remoteVideo.srcObject = null;
  }
  remoteLabel.innerText = 'Peer (Waiting...)';
  if (dataChannel) {
    dataChannel.close();
    dataChannel = null;
  }
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }
  candidateQueue = [];
  chatInput.disabled = true;
  sendChatBtn.disabled = true;
}

// UI Actions
joinBtn.onclick = async () => {
  const room = roomInput.value.trim() || 'default';
  await startMedia();
  initSignaling(room);
};

leaveBtn.onclick = () => {
  if (socket) {
    socket.close();
  }
};

micToggleBtn.onclick = () => {
  if (!localStream) return;
  const audioTrack = localStream.getAudioTracks()[0];
  if (audioTrack) {
    audioTrack.enabled = !audioTrack.enabled;
    micToggleBtn.innerText = audioTrack.enabled ? 'Mute Mic' : 'Unmute Mic';
    micToggleBtn.classList.toggle('btn-active', !audioTrack.enabled);
  }
};

camToggleBtn.onclick = () => {
  if (!localStream) return;
  const videoTrack = localStream.getVideoTracks()[0];
  if (videoTrack) {
    videoTrack.enabled = !videoTrack.enabled;
    camToggleBtn.innerText = videoTrack.enabled ? 'Stop Camera' : 'Start Camera';
    camToggleBtn.classList.toggle('btn-active', !videoTrack.enabled);
  }
};

screenShareBtn.onclick = async () => {
  if (!peerConnection) {
    alert('Please join a room first!');
    return;
  }

  if (!isScreenSharing) {
    try {
      screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = screenStream.getVideoTracks()[0];
      const sender = peerConnection.getSenders().find((s) => s.track && s.track.kind === 'video');

      if (sender) {
        sender.replaceTrack(screenTrack);
      }
      localVideo.srcObject = screenStream;
      isScreenSharing = true;
      screenShareBtn.innerText = 'Stop Sharing';
      screenShareBtn.classList.add('btn-active');

      screenTrack.onended = () => {
        stopScreenSharing();
      };
    } catch (err) {
      console.error('Screen sharing error:', err);
    }
  } else {
    stopScreenSharing();
  }
};

function stopScreenSharing() {
  if (!isScreenSharing) return;
  if (screenStream) {
    screenStream.getTracks().forEach((track) => track.stop());
    screenStream = null;
  }
  if (localStream) {
    const videoTrack = localStream.getVideoTracks()[0];
    const sender = peerConnection.getSenders().find((s) => s.track && s.track.kind === 'video');
    if (sender && videoTrack) {
      sender.replaceTrack(videoTrack);
    }
    localVideo.srcObject = localStream;
  }
  isScreenSharing = false;
  screenShareBtn.innerText = 'Share Screen';
  screenShareBtn.classList.remove('btn-active');
}

function sendChatMessage() {
  const text = chatInput.value.trim();
  if (!text || !dataChannel || dataChannel.readyState !== 'open') return;

  dataChannel.send(text);
  appendChatMessage(text, 'sent');
  chatInput.value = '';
}

sendChatBtn.onclick = sendChatMessage;
chatInput.onkeydown = (e) => {
  if (e.key === 'Enter') sendChatMessage();
};
