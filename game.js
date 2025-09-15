// Avatar class for efficient rendering
class Avatar {
  constructor(avatarData) {
    this.name = avatarData.name;
    this.frames = {};
    this.loadFrames(avatarData.frames);
  }

  loadFrames(frameData) {
    // Load north, south, east frames
    for (const direction in frameData) {
      this.frames[direction] = frameData[direction].map((base64Data) => {
        const img = new Image();
        img.src = base64Data;
        return img;
      });
    }

    // Create west frames by flipping east frames
    if (this.frames.east) {
      this.frames.west = this.frames.east; // We'll flip these during rendering
    }
  }

  getFrame(direction, animationFrame) {
    const frames = this.frames[direction];
    if (!frames || frames.length === 0) return null;
    return frames[animationFrame % frames.length];
  }
}

// Game client for Mini MMORPG
class GameClient {
  constructor() {
    this.canvas = document.getElementById("gameCanvas");
    this.ctx = this.canvas.getContext("2d");
    this.worldImage = null;

    // World dimensions from README (2048x2048)
    this.worldWidth = 2048;
    this.worldHeight = 2048;

    // Camera/viewport position (starts at upper left: 0,0)
    this.cameraX = 0;
    this.cameraY = 0;

    // Game state
    this.ws = null;
    this.playerId = null;
    this.players = {};
    this.avatars = {};
    this.connected = false;

    // Generic names for NPCs
    this.genericNames = [
      "Alex",
      "Jordan",
      "Casey",
      "Taylor",
      "Morgan",
      "Riley",
      "Avery",
      "Quinn",
      "Sage",
      "River",
      "Dakota",
      "Phoenix",
      "Skyler",
      "Rowan",
      "Cameron",
      "Blake",
      "Drew",
      "Emery",
      "Finley",
      "Harper",
    ];
    this.usedNameIndices = new Set();

    // Movement state
    this.keysPressed = new Set();
    this.currentDirection = null;
    this.movementInterval = null;
    this.movementSpeed = 85; // Send movement command every 85ms

    // UI elements
    this.playerCountElement = document.getElementById("playerCount");
    this.chatContainer = document.getElementById("chatContainer");
    this.chatInput = document.getElementById("chatInput");
    this.chatDisplay = document.getElementById("chatDisplay");
    this.chatMessages = document.getElementById("chatMessages");
    this.chatActive = false;
    this.chatFadeTimer = null;

    this.init();
  }

  init() {
    this.setupCanvas();
    this.loadWorldImage();
    this.connectToServer();
    this.setupKeyboardControls();
    this.setupChatSystem();

    // Initialize chat display as hidden
    this.chatDisplay.classList.add("hidden");

    // Handle window resize
    window.addEventListener("resize", () => this.setupCanvas());

    // Start game loop
    this.gameLoop();
  }

  setupKeyboardControls() {
    // Add keyboard event listeners
    document.addEventListener("keydown", (e) => this.handleKeyDown(e));
    document.addEventListener("keyup", (e) => this.handleKeyUp(e));
  }

  setupChatSystem() {
    // Chat input event listeners
    this.chatInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        this.sendChatMessage();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        this.closeChatInput();
      }
    });

    // Prevent chat input from losing focus
    this.chatInput.addEventListener("blur", (e) => {
      if (this.chatActive) {
        setTimeout(() => this.chatInput.focus(), 0);
      }
    });
  }

  updatePlayerCount() {
    const playerCount = Object.keys(this.players).length;
    this.playerCountElement.textContent = `Players: ${playerCount}`;
  }

  openChatInput() {
    this.chatActive = true;
    this.chatContainer.classList.remove("hidden");
    this.chatInput.placeholder = "Type your message...";
    this.chatInput.focus();
    this.chatInput.value = "";
    this.showChatDisplay();
    console.log("Chat input opened - chatActive:", this.chatActive);
  }

  closeChatInput() {
    this.chatActive = false;
    this.chatContainer.classList.add("hidden");
    this.chatInput.placeholder = "Press Enter to chat...";
    console.log("Chat input closed - chatActive:", this.chatActive);

    // Use setTimeout to ensure chatActive is processed before blur
    setTimeout(() => {
      this.chatInput.blur();
    }, 0);

    // Restart fade timer when closing chat
    this.startChatFadeTimer();
  }

  sendChatMessage() {
    const message = this.chatInput.value.trim();
    console.log(
      "sendChatMessage called, message:",
      message,
      "chatActive:",
      this.chatActive
    );

    if (message && this.connected && this.ws.readyState === WebSocket.OPEN) {
      // Send chat message to server
      this.sendMessage({
        action: "chat",
        message: message,
        username: "Bradley",
      });

      // Display own message immediately
      this.addChatMessage("Bradley", message, true);
      console.log("Sent chat message:", message);
    }

    // Clear the input before closing
    this.chatInput.value = "";
    this.closeChatInput();
  }

  addChatMessage(username, message, isOwnMessage = false) {
    const messageElement = document.createElement("div");
    messageElement.className = "chat-message";

    const usernameElement = document.createElement("span");
    usernameElement.className = isOwnMessage ? "username" : "username other";
    usernameElement.textContent = username + ": ";

    const textElement = document.createElement("span");
    textElement.className = "text";
    textElement.textContent = message;

    messageElement.appendChild(usernameElement);
    messageElement.appendChild(textElement);
    this.chatMessages.appendChild(messageElement);

    // Scroll to bottom
    this.chatMessages.scrollTop = this.chatMessages.scrollHeight;

    // Show chat display and start fade timer
    this.showChatDisplay();
    this.startChatFadeTimer();
  }

  showChatDisplay() {
    this.chatDisplay.classList.remove("hidden");

    // Clear existing fade timer
    if (this.chatFadeTimer) {
      clearTimeout(this.chatFadeTimer);
      this.chatFadeTimer = null;
    }
  }

  startChatFadeTimer() {
    // Clear existing timer
    if (this.chatFadeTimer) {
      clearTimeout(this.chatFadeTimer);
    }

    // Fade after 10 seconds
    this.chatFadeTimer = setTimeout(() => {
      if (!this.chatActive) {
        this.chatDisplay.classList.add("hidden");
        console.log("Chat display hidden after 10 seconds");
      }
    }, 10000);
    console.log("Chat fade timer started (10 seconds)");
  }

  connectToServer() {
    console.log("Connecting to game server...");
    this.ws = new WebSocket("wss://codepath-mmorg.onrender.com");

    this.ws.onopen = () => {
      console.log("Connected to server");
      this.connected = true;
      this.joinGame();
    };

    this.ws.onmessage = (event) => {
      this.handleMessage(JSON.parse(event.data));
    };

    this.ws.onclose = () => {
      console.log("Disconnected from server");
      this.connected = false;
    };

    this.ws.onerror = (error) => {
      console.error("WebSocket error:", error);
    };
  }

  joinGame() {
    const joinMessage = {
      action: "join_game",
      username: "Bradley",
      // No custom avatar - let server provide one
    };

    this.sendMessage(joinMessage);
  }

  sendMessage(message) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  handleMessage(message) {
    console.log("Received message:", message);

    switch (message.action) {
      case "join_game":
        if (message.success) {
          this.playerId = message.playerId;
          this.players = message.players;

          // Assign generic names to existing players (except Bradley)
          for (const playerId in this.players) {
            const player = this.players[playerId];
            if (player.username !== "Bradley") {
              this.assignGenericName(player);
            }
          }

          // Load all avatars
          for (const avatarName in message.avatars) {
            this.avatars[avatarName] = new Avatar(message.avatars[avatarName]);
          }

          console.log("Joined game as player:", this.playerId);
          this.updateCamera();
          this.updatePlayerCount();
        } else {
          console.error("Failed to join game:", message.error);
        }
        break;

      case "players_moved":
        // Update player positions
        for (const playerId in message.players) {
          if (this.players[playerId]) {
            Object.assign(this.players[playerId], message.players[playerId]);
          }
        }
        this.updateCamera();
        break;

      case "player_joined":
        this.players[message.player.id] = message.player;
        // Assign generic name if not Bradley
        if (message.player.username !== "Bradley") {
          this.assignGenericName(message.player);
        }
        if (message.avatar) {
          this.avatars[message.avatar.name] = new Avatar(message.avatar);
        }
        this.updatePlayerCount();
        break;

      case "player_left":
        delete this.players[message.playerId];
        this.updatePlayerCount();
        break;

      case "chat":
        // Handle incoming chat messages
        if (message.username && message.message) {
          // Use display name for NPCs, but show "Bradley" for our own messages
          const displayName =
            message.username === "Bradley"
              ? "Bradley"
              : (this.players[message.playerId] &&
                  this.players[message.playerId].displayName) ||
                message.username;

          // Don't display our own messages again (we already showed them when sending)
          if (message.username !== "Bradley") {
            this.addChatMessage(displayName, message.message, false);
          }
        }
        break;

      default:
        console.log("Unknown message type:", message.action);
    }
  }

  assignGenericName(player) {
    // Find an unused generic name
    let nameIndex;
    do {
      nameIndex = Math.floor(Math.random() * this.genericNames.length);
    } while (this.usedNameIndices.has(nameIndex));

    this.usedNameIndices.add(nameIndex);
    player.displayName = this.genericNames[nameIndex];
  }

  getDirectionFromKey(key) {
    const keyMap = {
      // Arrow keys
      ArrowUp: "up",
      ArrowDown: "down",
      ArrowLeft: "left",
      ArrowRight: "right",
      // WASD keys
      KeyW: "up",
      KeyS: "down",
      KeyA: "left",
      KeyD: "right",
    };
    return keyMap[key];
  }

  getCurrentMovement() {
    // Calculate current movement direction based on all pressed keys
    let horizontal = "";
    let vertical = "";

    // Check all pressed keys for movement
    for (const key of this.keysPressed) {
      const direction = this.getDirectionFromKey(key);
      if (direction === "left") horizontal = "left";
      if (direction === "right") horizontal = "right";
      if (direction === "up") vertical = "up";
      if (direction === "down") vertical = "down";
    }

    // Return combined direction or null if no movement
    if (horizontal && vertical) {
      return `${vertical}-${horizontal}`; // e.g., "up-left", "down-right"
    } else if (horizontal) {
      return horizontal;
    } else if (vertical) {
      return vertical;
    }
    return null;
  }

  startMovement() {
    // Don't start if already moving
    if (this.movementInterval) return;

    this.movementInterval = setInterval(() => {
      const direction = this.getCurrentMovement();
      if (
        direction &&
        this.connected &&
        this.ws.readyState === WebSocket.OPEN
      ) {
        // For diagonal movement, send individual directions
        if (direction.includes("-")) {
          const [vertical, horizontal] = direction.split("-");
          // Send both directions - server will handle diagonal movement
          this.sendMessage({
            action: "move",
            direction: vertical,
          });
          this.sendMessage({
            action: "move",
            direction: horizontal,
          });
        } else {
          this.sendMessage({
            action: "move",
            direction: direction,
          });
        }
      }
    }, this.movementSpeed);
  }

  stopMovement() {
    if (this.movementInterval) {
      clearInterval(this.movementInterval);
      this.movementInterval = null;

      if (this.connected && this.ws.readyState === WebSocket.OPEN) {
        this.sendMessage({
          action: "stop",
        });
        console.log("Stopped moving");
      }
    }
  }

  handleKeyDown(event) {
    // Handle Enter key for chat (only if chat is not already active)
    if (event.key === "Enter" && !this.chatActive) {
      event.preventDefault();
      this.openChatInput();
      return;
    }

    // Don't handle movement keys when chat is active
    if (this.chatActive) return;

    // Prevent browser scrolling and other default behaviors
    const direction = this.getDirectionFromKey(event.code);
    if (!direction) return;

    event.preventDefault();

    // Ignore key repeat events (when key is held down)
    if (this.keysPressed.has(event.code)) return;

    // Add key to pressed set
    this.keysPressed.add(event.code);

    // Start continuous movement if this is the first movement key
    if (this.keysPressed.size === 1) {
      this.startMovement();
      console.log("Started moving");
    } else {
      // Movement direction changed, update current movement
      console.log("Movement direction updated");
    }
  }

  handleKeyUp(event) {
    // Don't handle movement keys when chat is active
    if (this.chatActive) return;

    const direction = this.getDirectionFromKey(event.code);
    if (!direction) return;

    event.preventDefault();

    // Remove key from pressed set
    this.keysPressed.delete(event.code);

    // Check if any movement keys are still pressed
    const hasMovementKeys = Array.from(this.keysPressed).some(
      (key) => this.getDirectionFromKey(key) !== undefined
    );

    if (!hasMovementKeys) {
      // No movement keys pressed, stop movement
      this.stopMovement();
    } else {
      // Still have movement keys pressed, continue with new direction
      console.log("Movement direction updated");
    }
  }

  setupCanvas() {
    // Make canvas fill the entire browser window
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;

    // Update camera if we have a player
    this.updateCamera();
  }

  updateCamera() {
    if (!this.playerId || !this.players[this.playerId]) return;

    const player = this.players[this.playerId];

    // Center camera on player
    const centerX = player.x - this.canvas.width / 2;
    const centerY = player.y - this.canvas.height / 2;

    // Clamp camera to world boundaries
    this.cameraX = Math.max(
      0,
      Math.min(centerX, this.worldWidth - this.canvas.width)
    );
    this.cameraY = Math.max(
      0,
      Math.min(centerY, this.worldHeight - this.canvas.height)
    );
  }

  gameLoop() {
    this.draw();
    requestAnimationFrame(() => this.gameLoop());
  }

  loadWorldImage() {
    this.worldImage = new Image();
    this.worldImage.onload = () => {
      console.log(
        "World image loaded:",
        this.worldImage.width,
        "x",
        this.worldImage.height
      );
      this.draw();
    };
    this.worldImage.onerror = (error) => {
      console.error("Failed to load world image:", error);
    };
    this.worldImage.src = "world.jpg";
  }

  draw() {
    // Clear canvas
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    if (!this.worldImage) return;

    // Draw the world map at actual size (no scaling)
    // Draw from camera position (0,0 shows upper left of world)
    this.ctx.drawImage(
      this.worldImage,
      this.cameraX, // source x (which part of world image to show)
      this.cameraY, // source y
      this.canvas.width, // source width (how much to show)
      this.canvas.height, // source height
      0, // destination x (always 0 for full canvas)
      0, // destination y (always 0 for full canvas)
      this.canvas.width, // destination width (fill canvas)
      this.canvas.height // destination height (fill canvas)
    );

    // Draw all players
    this.drawPlayers();
  }

  drawPlayers() {
    for (const playerId in this.players) {
      const player = this.players[playerId];
      this.drawPlayer(player);
    }
  }

  drawPlayer(player) {
    // Convert world coordinates to screen coordinates
    const screenX = player.x - this.cameraX;
    const screenY = player.y - this.cameraY;

    // Only draw if player is visible on screen
    if (
      screenX < -200 ||
      screenX > this.canvas.width + 200 ||
      screenY < -200 ||
      screenY > this.canvas.height + 200
    ) {
      return;
    }

    // Get avatar
    const avatar = this.avatars[player.avatar];
    if (!avatar) return;

    // Get current frame
    const frame = avatar.getFrame(player.facing, player.animationFrame || 0);
    if (!frame) return;

    // Draw avatar at 2x size (100% increase)
    this.ctx.save();

    // Handle west direction (flip east frame)
    if (player.facing === "west") {
      this.ctx.scale(-2, 2); // 2x scale for west (flipped)
      this.ctx.drawImage(frame, (-screenX - frame.width * 2) / 2, screenY / 2);
    } else {
      this.ctx.scale(2, 2); // 2x scale for other directions
      this.ctx.drawImage(frame, screenX / 2, screenY / 2);
    }

    this.ctx.restore();

    // Draw username label (accounting for 2x sprite size)
    this.drawUsernameLabel(player, screenX, screenY, frame);
  }

  drawUsernameLabel(player, screenX, screenY, avatarFrame) {
    // Use displayName for NPCs, username for Bradley
    const username = player.displayName || player.username || "Unknown";
    const isBradley = player.username === "Bradley";

    // Set text style
    this.ctx.font = "14px Arial";
    this.ctx.textAlign = "center";
    this.ctx.textBaseline = "bottom";

    // Calculate label position (above avatar, accounting for 2x sprite size)
    const labelX = screenX + (avatarFrame ? avatarFrame.width : 40);
    const labelY = screenY - 10;

    // Draw text background
    const textWidth = this.ctx.measureText(username).width;
    const padding = 4;

    this.ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
    this.ctx.fillRect(
      labelX - textWidth / 2 - padding,
      labelY - 16 - padding,
      textWidth + padding * 2,
      16 + padding * 2
    );

    // Draw text - green for Bradley, white for others
    this.ctx.fillStyle = isBradley ? "#00ff00" : "white";
    this.ctx.fillText(username, labelX, labelY);
  }
}

// Initialize the game when page loads
window.addEventListener("load", () => {
  const game = new GameClient();
  window.game = game; // Make available globally for debugging
});
