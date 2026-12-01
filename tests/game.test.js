import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { DAY_DURATION, NIGHT_DURATION, CYCLE_DURATION, getCycleInfo } from '../shared/constants.js';
import { ABANDONED_HOUSES, getTerrainHeight, getHouseWallColliders, generateLootSpawns } from '../shared/worldGen.js';
import { createGameServer } from '../server/index.js';

function waitForMsg(ws, predicate, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timeout waiting for WS message')), timeoutMs);
    const onMsg = (raw) => {
      const msg = JSON.parse(raw.toString());
      if (predicate(msg)) {
        clearTimeout(timer);
        ws.off('message', onMsg);
        resolve(msg);
      }
    };
    ws.on('message', onMsg);
  });
}

async function runTests() {
  // 1. Verify Day (10m) / Night (5m) cycle math
  assert.equal(DAY_DURATION, 600, 'Day must be 600s (10 minutes)');
  assert.equal(NIGHT_DURATION, 300, 'Night must be 300s (5 minutes)');
  assert.equal(CYCLE_DURATION, 900, 'Total cycle must be 900s (15 minutes)');

  const cDay = getCycleInfo(120);
  assert.equal(cDay.dayNumber, 1);
  assert.equal(cDay.isNight, false);
  assert.equal(cDay.remaining, 480);

  const cNight = getCycleInfo(650);
  assert.equal(cNight.dayNumber, 1);
  assert.equal(cNight.isNight, true);
  assert.equal(cNight.remaining, 250);

  const cDay2 = getCycleInfo(905);
  assert.equal(cDay2.dayNumber, 2);
  assert.equal(cDay2.isNight, false);

  // 2. Verify uneven terrain & 8 abandoned houses with doorway colliders
  assert.equal(ABANDONED_HOUSES.length, 8);
  const heights = [];
  for (let x = -120; x <= 120; x += 20) heights.push(getTerrainHeight(x, x * 0.5));
  const spread = Math.max(...heights) - Math.min(...heights);
  assert.ok(spread > 3.0, `Expected uneven hilly terrain spread > 3m, got ${spread.toFixed(2)}m`);

  const colliders = getHouseWallColliders();
  assert.ok(colliders.length >= 40, 'Expected segmented house wall colliders');
  assert.ok(generateLootSpawns().length >= 25, 'Expected loot spawns across abandoned houses');

  // 3. Verify real Multiplayer Server (2 clients + building sync + /time night + zombie combat)
  const { server } = createGameServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  const wsA = new WebSocket(wsUrl);
  const wsB = new WebSocket(wsUrl);
  await Promise.all([
    new Promise((r) => wsA.once('open', r)),
    new Promise((r) => wsB.once('open', r))
  ]);

  const welcomeA = waitForMsg(wsA, (m) => m.type === 'welcome');
  wsA.send(JSON.stringify({ type: 'join', name: 'Survivor_A', roomId: 'testroom' }));
  const wA = await welcomeA;
  assert.ok(wA.id && wA.loots.length > 0);

  const joinedNotice = waitForMsg(wsA, (m) => m.type === 'playerJoined');
  const welcomeB = waitForMsg(wsB, (m) => m.type === 'welcome');
  wsB.send(JSON.stringify({ type: 'join', name: 'Survivor_B', roomId: 'testroom' }));
  const [jMsg, wB] = await Promise.all([joinedNotice, welcomeB]);
  assert.equal(jMsg.player.n, 'Survivor_B');
  assert.equal(wB.players.length, 2);

  // Building sync A -> B
  const buildForB = waitForMsg(wsB, (m) => m.type === 'buildAdded');
  wsA.send(JSON.stringify({ type: 'placeBuild', pieceType: 'campfire', x: 2, y: getTerrainHeight(2, 2), z: 2, rotY: 0 }));
  const bMsg = await buildForB;
  assert.equal(bMsg.building.type, 'campfire');

  // Switch to night & trigger horde, then verify authoritative zombie damage
  wsA.send(JSON.stringify({ type: 'chat', text: '/time night' }));
  wsA.send(JSON.stringify({ type: 'chat', text: '/horde' }));
  const snapWithZombies = await waitForMsg(wsA, (m) => m.type === 'snapshot' && m.z.length >= 1 && getCycleInfo(m.t).isNight);
  assert.ok(snapWithZombies.z.length >= 1, 'Expected night horde zombies spawned');

  const targetZ = snapWithZombies.z[0];
  const hitConfirm = waitForMsg(wsB, (m) => m.type === 'zombieHit' && m.id === targetZ.id);
  wsA.send(JSON.stringify({
    type: 'shoot',
    weapon: 'ak47',
    origin: [0, 1.5, 0],
    hitPoint: [targetZ.x, targetZ.y + 1.5, targetZ.z],
    hits: [{ zombieId: targetZ.id, headshot: true }]
  }));
  const hMsg = await hitConfirm;
  assert.equal(hMsg.headshot, true);
  assert.ok(hMsg.hp < targetZ.mhp, 'Expected zombie HP reduced on headshot');

  wsA.close();
  wsB.close();
  await new Promise((r) => server.close(r));
  console.log('ALL TESTS PASSED: Day/Night 10m/5m, Terrain & Houses, 2-Player Multiplayer, Building Sync, Zombie Combat.');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
