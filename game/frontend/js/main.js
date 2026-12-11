import { TILE_SIZE, MAP_HEIGHT, BUILD_RANGE, ITEM_LASER, ITEMS } from './config.js';
import { drawWorld, drawUI, drawMobs, drawLasers, drawNightOverlay, drawPlayer, drawDamageTexts, drawDeathScreen, drawFlightAnimation, drawFallingUfos } from './render.js'; 
import { getTile, setTile, initWorldData, updateChunk, setDimension, currentDimension, dimensions } from './world.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
function resizeCanvas() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

const loginOverlay = document.getElementById('loginOverlay');
const nickInput = document.getElementById('nickInput');
const serverInput = document.getElementById('serverInput');
const playBtn = document.getElementById('playBtn');
const chatInput = document.getElementById('chat-input');
const chatMessages = document.getElementById('chat-messages');
const questTracker = document.getElementById('questTracker');
const questTrackerAct = document.getElementById('questTrackerAct');
const questTrackerTitle = document.getElementById('questTrackerTitle');
const questTrackerDesc = document.getElementById('questTrackerDesc');
const questTrackerProgress = document.getElementById('questTrackerProgress');

let isChatting = false;
let socket;
let playerNick = "Gracz";
let selectedClass = "soldier";
let isGameInitialized = false;

const camera = { x: 0, y: 0 };
const keys = { left: false, right: false, jump: false };
let localPlayers = {};
let localMobs = {};
let targetPlayers = {};
let targetMobs = {};

let lasers = [];
let damageTexts = [];
let fallingUfos = [];
let gameTime = 0; 
let dayDuration = 3600; 
let isWormholeActive = false;
let isBloodMoon = false;
let lastKeysJSON = ""; 

const hotbarIds = [999, 1, 3, 5, 10, 11, 16, 17, 18, 9];
let inventory = {};
let recipes = [];
let isCraftingOpen = false;

let selectedSlot = 0;
let mouseGridX = 0, mouseGridY = 0, screenMouseX = 0, screenMouseY = 0; 
let canBuildHere = false;
let canMineHere = false;

document.querySelectorAll('.classBtn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        document.querySelectorAll('.classBtn').forEach(b => {
            b.classList.remove('selected');
            b.style.borderColor = '#555';
            b.style.background = '#333';
        });
        e.target.classList.add('selected');
        e.target.style.borderColor = '#32CD32';
        e.target.style.background = '#444';
        selectedClass = e.target.dataset.class;
    });
});

playBtn.addEventListener('click', initGame);
nickInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') initGame(); });
serverInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') initGame(); });

function initGame() {
    if (isGameInitialized) return;
    isGameInitialized = true;

    const nickVal = nickInput.value.trim();
    if (nickVal) playerNick = nickVal.substring(0, 15);

    let serverUrl = serverInput.value.trim();
    if (!serverUrl) serverUrl = 'http://localhost:3000';

    loginOverlay.style.display = 'none';

    socket = io(serverUrl);

    socket.on('connect', () => socket.emit('setNick', { nick: playerNick, characterClass: selectedClass }));

    socket.on('initWorld', (data) => {
        initWorldData(data.chunks, data.worldChanges);
        dayDuration = data.dayDuration;
        if (data.recipes) recipes = data.recipes;
        updateCraftingUI();
    });

    socket.on('dimensionChange', (data) => {
        setDimension(data.dimension);
    });

    socket.on('initDimension', (data) => {
        if (dimensions[data.dimension]) {
            dimensions[data.dimension].chunks = data.chunks;
            dimensions[data.dimension].worldChanges = data.worldChanges;
        }
        if (data.recipes) recipes = data.recipes;
        updateCraftingUI();
    });

    socket.on('inventoryUpdate', (inv) => {
        inventory = inv;
        updateCraftingUI();
    });

    socket.on('newChunk', (data) => updateChunk(data.chunkX, data.data, data.dimension));

    socket.on('gameState', (data) => {
        targetPlayers = data.players;
        targetMobs = data.mobs;
        gameTime = data.time;
        isWormholeActive = data.wormhole;
        isBloodMoon = data.bloodMoon;
    });

    socket.on('blockUpdate', (data) => setTile(data.x, data.y, data.type, data.dimension));

    socket.on('playerShoot', (data) => {
        if (data.dimension === currentDimension) {
            lasers.push({ x1: data.x1, y1: data.y1, x2: data.x2, y2: data.y2, life: 10, color: data.color || '#FF0000' });
        }
    });

    socket.on('ufoCrash', (data) => {
        fallingUfos.push({
            startX: data.x + 1800,
            startY: data.y - 1500,
            targetX: data.x,
            targetY: data.y,
            currentX: data.x + 1800,
            currentY: data.y - 1500,
            timer: 360,
            maxTimer: 360
        });
    });

    socket.on('questUpdate', (q) => {
        if (!q || typeof q !== 'object') return;
        questTracker.style.display = 'block';
        if (q.done) {
            questTrackerAct.textContent = '';
            questTrackerTitle.textContent = 'Fabuła ukończona.';
            questTrackerDesc.textContent = '';
            questTrackerProgress.textContent = '';
            return;
        }
        questTrackerAct.textContent = Number.isFinite(q.act) ? ('Akt ' + q.act) : '';
        questTrackerTitle.textContent = typeof q.title === 'string' ? q.title : '';
        questTrackerDesc.textContent = typeof q.description === 'string' ? q.description : '';
        const progress = Number.isFinite(q.progress) ? q.progress : 0;
        const target = Number.isFinite(q.target) ? q.target : 0;
        questTrackerProgress.textContent = (target > 1) ? (progress + '/' + target) : '';
    });

    socket.on('damageText', (data) => {
        if (data.dimension === currentDimension) {
            damageTexts.push({ x: data.x, y: data.y, dmg: data.dmg, life: 60 });
        }
    });

    socket.on('chatMessage', (msgData) => {
        const div = document.createElement('div');
        if (msgData.id === 'SYSTEM') {
            if (msgData.nick === 'STORY') div.style.color = '#32CD32';
            else if (msgData.nick === 'PORTAL') div.style.color = '#FF00FF';
            else div.style.color = '#ffcc00'; 
        }
        const nickEl = document.createElement('b');
        nickEl.textContent = msgData.nick + ':';
        div.appendChild(nickEl);
        div.appendChild(document.createTextNode(' ' + msgData.text));
        chatMessages.appendChild(div);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    });

    loop();
}

function updateCraftingUI() {
    const list = document.getElementById('recipeList');
    if (!list) return;
    list.innerHTML = '';
    
    recipes.forEach(r => {
        const itemConfig = ITEMS[r.id];
        if (!itemConfig) return;
        const div = document.createElement('div');
        div.style.cssText = 'display: flex; justify-content: space-between; align-items: center; background: #111; padding: 10px; margin: 10px 0; border: 2px solid #444;';
        
        let reqText = r.req.map(reqItem => `${ITEMS[reqItem.id].name} x${reqItem.count}`).join(', ');
        
        let canCraft = true;
        r.req.forEach(reqItem => {
            if ((inventory[reqItem.id] || 0) < reqItem.count) canCraft = false;
        });
        if (r.id === 17 && selectedClass !== 'engineer') canCraft = false;
        
        div.innerHTML = `
            <div style="text-align: left;">
                <strong>${itemConfig.name} x${r.count}</strong><br>
                <span style="font-size:12px; color:#aaa;">Wymaga: ${reqText}</span>
            </div>
            <button style="background: ${canCraft ? '#32CD32' : '#555'}; color: ${canCraft ? 'white' : '#888'}; border: none; padding: 8px 15px; font-weight: bold; cursor: ${canCraft ? 'pointer' : 'not-allowed'};" ${canCraft ? '' : 'disabled'}>CRAFT</button>
        `;
        
        div.querySelector('button').addEventListener('click', () => {
            if(canCraft) socket.emit('craft', r.id);
        });
        list.appendChild(div);
    });
}

function hasLineOfSight(x1, y1, x2, y2) {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    // M5: cel w tym samym punkcie co gracz — brak dzielenia przez zero.
    if (dist === 0) return true;
    const steps = Math.ceil(dist / (TILE_SIZE / 2));
    
    for (let i = 0; i <= steps; i++) {
        const currentX = x1 + (x2 - x1) * (i / steps);
        const currentY = y1 + (y2 - y1) * (i / steps);
        const gridX = Math.floor(currentX / TILE_SIZE);
        const gridY = Math.floor(currentY / TILE_SIZE);
        
        if (gridX === Math.floor(x2 / TILE_SIZE) && gridY === Math.floor(y2 / TILE_SIZE)) continue;
        if (gridX === Math.floor(x1 / TILE_SIZE) && gridY === Math.floor(y1 / TILE_SIZE)) continue;
        
        const tile = getTile(gridX, gridY);
        if (tile !== 0 && tile !== 3 && tile !== 4 && tile !== 12 && tile !== 14 && tile !== 15 && tile !== 16 && tile !== 17 && tile !== 99) {
            return false;
        }
    }
    return true;
}

chatInput.addEventListener('focus', () => {
    isChatting = true;
    // M4: klawisz przytrzymany w momencie otwarcia czatu nie może „utknąć"
    // — czyścimy stan klawiszy od razu przy otwarciu (i przy zamknięciu, blur).
    keys.left = false; keys.right = false; keys.jump = false;
});
chatInput.addEventListener('blur', () => {
    isChatting = false;
    keys.left = false; keys.right = false; keys.jump = false;
});

chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        const msg = chatInput.value.trim();
        if (msg && socket) socket.emit('chatMessage', msg);
        chatInput.value = '';
        chatInput.blur();
        canvas.focus();
    }
});

window.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !isChatting && socket) { chatInput.focus(); e.preventDefault(); return; }
    if (isChatting || !socket) return; 
    
    if (e.code === 'KeyE') {
        isCraftingOpen = !isCraftingOpen;
        document.getElementById('craftingOverlay').style.display = isCraftingOpen ? 'flex' : 'none';
        return;
    }

    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = true;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = true;
    if (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'Space') keys.jump = true;
    
    let keyNum = parseInt(e.key);
    if (keyNum === 0) keyNum = 10;
    if (!isNaN(keyNum) && keyNum >= 1 && keyNum <= hotbarIds.length) selectedSlot = keyNum - 1;
});

window.addEventListener('keyup', e => {
    // M4: zwolnienie klawisza musi działać też w trakcie pisania na czacie
    // (wcześniej keyup był ignorowany, gdy isChatting — klawisz „utykał",
    // jeśli gracz puścił go w trakcie pisania). Nie ma tu wczesnego return.
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = false;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = false;
    if (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'Space') keys.jump = false;
});

canvas.addEventListener('mousemove', e => { screenMouseX = e.clientX; screenMouseY = e.clientY; });

canvas.addEventListener('mousedown', e => {
    if (isChatting || !socket || isCraftingOpen) return;

    const myPlayer = localPlayers[socket.id];
    if (!myPlayer) return;

    if (myPlayer.isDead) {
        const btnWidth = 200;
        const btnHeight = 50;
        const btnX = canvas.width / 2 - btnWidth / 2;
        const btnY = canvas.height / 2 + 20;

        if (screenMouseX >= btnX && screenMouseX <= btnX + btnWidth && screenMouseY >= btnY && screenMouseY <= btnY + btnHeight) {
            socket.emit('respawn');
        }
        return;
    }

    if (myPlayer.isFlying) return;

    const targetTileObj = getTile(mouseGridX, mouseGridY);
    if (e.button === 2 && (targetTileObj === 14 || targetTileObj === 15 || targetTileObj === 16)) {
        const dist = Math.sqrt(((mouseGridX*TILE_SIZE+16)-(myPlayer.x+10))**2 + ((mouseGridY*TILE_SIZE+16)-(myPlayer.y+20))**2);
        if (dist <= BUILD_RANGE * TILE_SIZE) {
            socket.emit('interact', { x: mouseGridX, y: mouseGridY });
            return;
        }
    }

    const targetItem = hotbarIds[selectedSlot];

    if (targetItem === ITEM_LASER) {
        if (e.button === 0 && (inventory[ITEM_LASER] > 0)) {
            const pCenterX = myPlayer.x + myPlayer.width / 2;
            const pCenterY = myPlayer.y + myPlayer.height / 2;
            const targetX = screenMouseX + camera.x;
            const targetY = screenMouseY + camera.y;
            
            if (hasLineOfSight(pCenterX, pCenterY, targetX, targetY)) {
                socket.emit('shoot', { x: targetX, y: targetY });
                lasers.push({
                    x1: pCenterX,
                    y1: pCenterY,
                    x2: targetX,
                    y2: targetY,
                    life: 10,
                    color: '#FF0000'
                });
            }
        }
        return;
    }

    const dist = Math.sqrt(((mouseGridX*TILE_SIZE+16)-(myPlayer.x+10))**2 + ((mouseGridY*TILE_SIZE+16)-(myPlayer.y+20))**2);
    if (dist > BUILD_RANGE * TILE_SIZE) return;

    const type = (e.button === 0) ? 0 : targetItem;

    if (e.button === 0 && !canMineHere) return; 
    if (e.button === 2) {
        if (!canBuildHere) return; 
        if ((inventory[targetItem] || 0) <= 0) return;
    }

    socket.emit('blockUpdate', { x: mouseGridX, y: mouseGridY, type: type });
});

canvas.addEventListener('contextmenu', e => e.preventDefault());

function updateMouseWorldPosition() {
    mouseGridX = Math.floor((screenMouseX + camera.x) / TILE_SIZE);
    mouseGridY = Math.floor((screenMouseY + camera.y) / TILE_SIZE);
    
    const targetTile = getTile(mouseGridX, mouseGridY);
    canMineHere = targetTile !== 0 && targetTile !== 12 && targetTile !== 19 && targetTile !== 99 && targetTile !== 14 && targetTile !== 15;

    const isReplaceable = (targetTile === 0 || targetTile === 4 || targetTile === 12 || targetTile === 19); 
    if (!isReplaceable) { canBuildHere = false; return; }

    function isSupport(t) { return t !== 0 && t !== 12 && t !== 4 && t !== 19; }
    const top = getTile(mouseGridX, mouseGridY - 1);
    const bottom = getTile(mouseGridX, mouseGridY + 1);
    const left = getTile(mouseGridX - 1, mouseGridY);
    const right = getTile(mouseGridX + 1, mouseGridY);

    canBuildHere = isSupport(top) || isSupport(bottom) || isSupport(left) || isSupport(right);

    const myPlayer = localPlayers[socket?.id];
    if (myPlayer) {
        const pCenterX = myPlayer.x + myPlayer.width / 2;
        const pCenterY = myPlayer.y + myPlayer.height / 2;
        const targetCenterX = mouseGridX * TILE_SIZE + TILE_SIZE / 2;
        const targetCenterY = mouseGridY * TILE_SIZE + TILE_SIZE / 2;
        
        if (!hasLineOfSight(pCenterX, pCenterY, targetCenterX, targetCenterY)) {
            canMineHere = false;
            canBuildHere = false;
        }
    }
}

function loop() {
    if (!socket || !socket.id) {
        requestAnimationFrame(loop);
        return;
    }

    const currentKeysJSON = JSON.stringify(keys);
    if (currentKeysJSON !== lastKeysJSON) {
        socket.emit('input', keys);
        lastKeysJSON = currentKeysJSON;
    }

    for (let id in targetPlayers) {
        let tp = targetPlayers[id];
        if (!localPlayers[id]) {
            localPlayers[id] = { ...tp };
        } else if (localPlayers[id].dimension !== tp.dimension) {
            // M3: po zmianie wymiaru (lot/teleport) gracz staje od razu
            // w miejscu docelowym — bez dociągania interpolacją przez mapę.
            localPlayers[id] = { ...tp };
        } else {
            localPlayers[id].x += (tp.x - localPlayers[id].x) * 0.3;
            localPlayers[id].y += (tp.y - localPlayers[id].y) * 0.3;
            localPlayers[id].velX = tp.velX; 
            localPlayers[id].facingRight = tp.facingRight;
            localPlayers[id].nick = tp.nick;
            localPlayers[id].color = tp.color;
            localPlayers[id].width = tp.width;
            localPlayers[id].height = tp.height;
            localPlayers[id].hp = tp.hp;
            localPlayers[id].maxHp = tp.maxHp;
            localPlayers[id].air = tp.air;
            localPlayers[id].maxAir = tp.maxAir;
            localPlayers[id].isDead = tp.isDead;
            localPlayers[id].isFlying = tp.isFlying;
            localPlayers[id].flightTimer = tp.flightTimer;
            localPlayers[id].dimension = tp.dimension;
            localPlayers[id].characterClass = tp.characterClass;
        }
    }
    for (let id in localPlayers) if (!targetPlayers[id]) delete localPlayers[id];

    for (let id in targetMobs) {
        let tm = targetMobs[id];
        if (!localMobs[id]) {
            localMobs[id] = { ...tm };
        } else {
            localMobs[id].x += (tm.x - localMobs[id].x) * 0.3;
            localMobs[id].y += (tm.y - localMobs[id].y) * 0.3;
            localMobs[id].facingRight = tm.facingRight;
            localMobs[id].width = tm.width;
            localMobs[id].height = tm.height;
            localMobs[id].type = tm.type;
            localMobs[id].hp = tm.hp;
            localMobs[id].maxHp = tm.maxHp;
            localMobs[id].dimension = tm.dimension;
        }
    }
    for (let id in localMobs) if (!targetMobs[id]) delete localMobs[id];

    for (let i = damageTexts.length - 1; i >= 0; i--) {
        damageTexts[i].y -= 0.5; 
        if (--damageTexts[i].life <= 0) damageTexts.splice(i, 1);
    }

    for (let i = fallingUfos.length - 1; i >= 0; i--) {
        let ufo = fallingUfos[i];
        ufo.timer--;
        const p = 1 - (ufo.timer / ufo.maxTimer);
        ufo.currentX = ufo.startX + (ufo.targetX - ufo.startX) * p;
        ufo.currentY = ufo.startY + (ufo.targetY - ufo.startY) * p;
        if (ufo.timer <= 0) fallingUfos.splice(i, 1);
    }

    const myPlayer = localPlayers[socket.id];
    let pX, pY;

    if (myPlayer) {
        camera.x = Math.floor(myPlayer.x - canvas.width / 2);
        camera.y = Math.floor(myPlayer.y - canvas.height / 2);
        if (camera.y > (MAP_HEIGHT * TILE_SIZE) - canvas.height) camera.y = (MAP_HEIGHT * TILE_SIZE) - canvas.height;
        
        pX = myPlayer.x;
        pY = myPlayer.y;
    }

    updateMouseWorldPosition();

    drawWorld(ctx, camera, canvas.width, canvas.height, gameTime, dayDuration, isWormholeActive, myPlayer);

    if (currentDimension === 'earth') drawFallingUfos(ctx, fallingUfos, camera);

    let visibleMobs = {};
    for (let id in localMobs) {
        if (localMobs[id].dimension === currentDimension) visibleMobs[id] = localMobs[id];
    }
    drawMobs(ctx, visibleMobs, camera);

    for (let id in localPlayers) {
        if (localPlayers[id].dimension === currentDimension) {
            drawPlayer(ctx, localPlayers[id], camera);
        }
    }

    drawDamageTexts(ctx, damageTexts, camera);

    drawNightOverlay(ctx, canvas.width, canvas.height, gameTime, dayDuration, isBloodMoon);

    drawLasers(ctx, lasers, camera);
    for (let i = lasers.length - 1; i >= 0; i--) { 
        if (--lasers[i].life <= 0) lasers.splice(i, 1); 
    }

    if (hotbarIds[selectedSlot] !== ITEM_LASER) {
        if (canBuildHere) ctx.strokeStyle = ITEMS[hotbarIds[selectedSlot]]?.color || '#FFF';
        else if (canMineHere) ctx.strokeStyle = "white"; 
        else ctx.strokeStyle = "red"; 
        
        ctx.lineWidth = 3;
        ctx.strokeRect(mouseGridX * TILE_SIZE - camera.x, mouseGridY * TILE_SIZE - camera.y, TILE_SIZE, TILE_SIZE);
    }
    
    drawUI(ctx, canvas.width, hotbarIds, inventory, selectedSlot, pX, pY);

    if (myPlayer && myPlayer.isDead) drawDeathScreen(ctx, canvas.width, canvas.height);
    if (myPlayer && myPlayer.isFlying) drawFlightAnimation(ctx, canvas.width, canvas.height, myPlayer.flightTimer);

    requestAnimationFrame(loop);
}