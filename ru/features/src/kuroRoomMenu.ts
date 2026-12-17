// Русская сборка: кнопка «Комнатка» в меню.
import { emit, listen } from '@tauri-apps/api/event';

const btn = document.getElementById('btn-kuro-room');
if (btn) {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    void emit('kuro-room-toggle');
  });
  void listen<boolean>('kuro-room-state', (ev) => {
    btn.classList.toggle('active', ev.payload);
    btn.setAttribute('aria-pressed', String(ev.payload));
  });
  void emit('kuro-room-query');
}
