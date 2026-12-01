import { startGame } from './client/game.js';

startGame().catch((err) => {
  console.error('[DEADZONE] Fatal init error:', err);
  const sub = document.querySelector('.loader-sub');
  if (sub) sub.textContent = `Lỗi khởi tạo: ${err.message}`;
});
