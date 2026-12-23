//! The link the user just copied, so the app can offer to download it.
//!
//! Only a single http(s) link ever leaves this module: anything else on the
//! clipboard (text, passwords) is dropped here and never reaches the webview.

use std::sync::Mutex;

/// One connection for the app's lifetime: opening a new one for every check
/// would reconnect to the display server each time.
static CLIPBOARD: Mutex<Option<arboard::Clipboard>> = Mutex::new(None);

const MAX_LINK_LEN: usize = 2048;

fn as_link(text: &str) -> Option<String> {
    let t = text.trim();
    let is_link = t.len() <= MAX_LINK_LEN
        && (t.starts_with("https://") || t.starts_with("http://"))
        && !t.chars().any(char::is_whitespace);
    is_link.then(|| t.to_string())
}

fn read_link() -> Option<String> {
    let mut guard = CLIPBOARD.lock().ok()?;
    if guard.is_none() {
        *guard = arboard::Clipboard::new().ok();
    }
    match guard.as_mut()?.get_text() {
        Ok(text) => as_link(&text),
        // Empty, or holding a picture or files: not a link
        Err(arboard::Error::ContentNotAvailable) => None,
        Err(_) => {
            // Lost the display connection: reconnect on the next check
            *guard = None;
            None
        }
    }
}

#[tauri::command]
pub async fn clipboard_link() -> Option<String> {
    // Reading can wait on the app that owns the clipboard: keep it off the UI thread
    tauri::async_runtime::spawn_blocking(read_link).await.ok().flatten()
}

#[cfg(test)]
mod tests {
    use super::as_link;

    #[test]
    fn keeps_only_a_single_link() {
        assert_eq!(as_link(" https://youtu.be/abc123\n").as_deref(), Some("https://youtu.be/abc123"));
        assert_eq!(as_link("see https://youtu.be/abc123"), None);
        assert_eq!(as_link("https://a.com/1 https://a.com/2"), None);
        assert_eq!(as_link("my password"), None);
        assert_eq!(as_link(&format!("https://a.com/{}", "x".repeat(3000))), None);
    }
}
