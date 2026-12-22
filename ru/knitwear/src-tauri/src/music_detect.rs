//! Tells the frontend whether any player (Spotify, browser, Yandex Music...) is playing right now,
//! using the same Windows media session list as the volume flyout. Reads play/pause state only.

use std::time::Duration;
use tauri::{AppHandle, Emitter};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSessionManager as SessionManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus,
};

fn any_session_playing(manager: &SessionManager) -> windows::core::Result<bool> {
    for session in manager.GetSessions()? {
        // A session may close between listing and reading: skip it, keep checking the others
        let status = session.GetPlaybackInfo().and_then(|info| info.PlaybackStatus());
        if status.is_ok_and(|s| s == PlaybackStatus::Playing) {
            return Ok(true);
        }
    }
    Ok(false)
}

pub fn start_music_watcher(app: AppHandle) {
    std::thread::spawn(move || {
        let mut manager: Option<SessionManager> = None;
        let mut last = false;
        loop {
            if manager.is_none() {
                manager = SessionManager::RequestAsync().and_then(|op| op.get()).ok();
            }
            let playing = match manager.as_ref().map(any_session_playing) {
                Some(Ok(playing)) => playing,
                _ => {
                    manager = None;
                    false
                }
            };
            // Repeated while playing so a window that opened later also learns about it
            if playing || last {
                let _ = app.emit("kuro-music-active", playing);
            }
            last = playing;
            std::thread::sleep(Duration::from_secs(if manager.is_some() { 2 } else { 30 }));
        }
    });
}
