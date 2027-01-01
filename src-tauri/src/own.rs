//! Chats in windows of their own. The main window opens them and draws what's in them, so they're
//! part of the app and can do what it can. That's why nothing else may ever get one.

use std::sync::Mutex;
use tauri::{
    AppHandle, Emitter, Manager, State, Url, WebviewUrl, WebviewWindowBuilder,
    webview::{NewWindowFeatures, NewWindowResponse},
};

const LABEL: &str = "chat-";

/// The chat whose window is about to be opened, and the address it has to ask for. Pages in the preview can open
/// windows too, but they can't know that address, so they don't get one of these.
#[derive(Default)]
pub struct Expected(Mutex<Option<(String, String)>>);

impl Expected {
    fn take(&self, url: &str) -> Option<String> {
        self.0.lock().unwrap().take_if(|(address, _)| address == url).map(|(_, id)| id)
    }
}

/// The chat a window belongs to.
pub fn chat_of(label: &str) -> Option<&str> {
    label.strip_prefix(LABEL)
}

pub fn is_open(app: &AppHandle, id: &str) -> bool {
    app.get_webview_window(&format!("{LABEL}{id}")).is_some()
}

pub fn close_all(app: &AppHandle) {
    for (label, window) in app.webview_windows() {
        if chat_of(&label).is_some() {
            let _ = window.destroy();
        }
    }
}

/// The main window. Made here and not from the settings alone, so it can be asked about new ones.
pub fn make_main(app: &AppHandle) -> tauri::Result<()> {
    let at = app.clone();
    let mut config = app.config().app.windows[0].clone();
    crate::comeback::look(app, &mut config);
    WebviewWindowBuilder::from_config(app, &config)?.on_new_window(move |url, features| answer(&at, &url, features)).build()?;
    crate::comeback::settle(app);
    Ok(())
}

fn answer(app: &AppHandle, url: &Url, features: NewWindowFeatures) -> NewWindowResponse<tauri::Wry> {
    let Some(id) = app.state::<Expected>().take(url.as_str()) else { return NewWindowResponse::Allow };
    let made = WebviewWindowBuilder::new(app, format!("{LABEL}{id}"), WebviewUrl::External(url.clone()))
        .window_features(features)
        .title("Foresail")
        .inner_size(760.0, 840.0)
        .min_inner_size(460.0, 480.0)
        .decorations(false)
        .shadow(true)
        .center()
        // Shown once there's something in it.
        .visible(false)
        .on_navigation(|url| url.scheme() == "about" && url.path() == "blank")
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build();
    match made {
        Ok(window) => NewWindowResponse::Create { window },
        Err(e) => {
            eprintln!("Couldn't open a window for a chat: {e}");
            NewWindowResponse::Deny
        }
    }
}

/// Without an id it's about the main window.
#[tauri::command(async)]
pub fn chat_window(app: AppHandle, expected: State<'_, Expected>, id: String, what: String, zoom: Option<f64>, title: Option<String>, address: Option<String>) -> Result<(), String> {
    if what == "expect" {
        *expected.0.lock().unwrap() = address.map(|a| (a, id));
        return Ok(());
    }
    if id.is_empty() {
        if what == "drag" {
            return app.get_webview_window("main").map_or(Ok(()), |w| drag(&w)).map_err(|e| e.to_string());
        }
        crate::tray::show(&app);
        return Ok(());
    }
    // It may have been closed just now.
    let Some(window) = app.get_webview_window(&format!("{LABEL}{id}")) else { return Ok(()) };
    if let Some(zoom) = zoom {
        let _ = window.set_zoom(zoom);
    }
    if let Some(title) = title {
        let _ = window.set_title(&title);
    }
    match what.as_str() {
        "show" | "focus" => window.show().and_then(|_| window.unminimize()).and_then(|_| window.set_focus()),
        "minimize" => window.minimize(),
        "maximize" => window.is_maximized().and_then(|big| if big { window.unmaximize() } else { window.maximize() }),
        "drag" => drag(&window),
        "above" => window.set_always_on_top(true),
        "level" => window.set_always_on_top(false),
        "close" => window.destroy(),
        _ => Ok(()),
    }
    .map_err(|e| e.to_string())
}

/// Moves a window along with the mouse. Tauri's own way remembers that it's moving one until Windows says it has
/// stopped, which Windows doesn't when the button was let go of before it began. From then on it never moved again.
#[cfg(windows)]
fn drag(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    use windows::Win32::{
        Foundation::{LPARAM, POINT, WPARAM},
        UI::{
            Input::KeyboardAndMouse::{GetAsyncKeyState, ReleaseCapture, VK_LBUTTON, VK_RBUTTON},
            WindowsAndMessaging::{GetCursorPos, GetSystemMetrics, HTCAPTION, PostMessageW, SM_SWAPBUTTON, WM_NCLBUTTONDOWN},
        },
    };
    let at = window.clone();
    // The mouse can only be let go of by the thread that holds it.
    window.run_on_main_thread(move || {
        let Ok(hwnd) = at.hwnd() else { return };
        unsafe {
            // This asks about the button itself, whichever one is set as the main one.
            let main = if GetSystemMetrics(SM_SWAPBUTTON) == 0 { VK_LBUTTON } else { VK_RBUTTON };
            if GetAsyncKeyState(main.0.into()) >= 0 {
                return;
            }
            let mut mouse = POINT::default();
            let _ = GetCursorPos(&mut mouse);
            let _ = ReleaseCapture();
            let _ = PostMessageW(Some(hwnd), WM_NCLBUTTONDOWN, WPARAM(HTCAPTION as usize), LPARAM(spot(mouse.x, mouse.y)));
        }
    })
}

#[cfg(not(windows))]
fn drag(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    window.start_dragging()
}

/// A place on the screen the way Windows passes it on, which can be left of or above the main one.
#[cfg(windows)]
fn spot(x: i32, y: i32) -> isize {
    ((y as u16 as u32) << 16 | x as u16 as u32) as i32 as isize
}

pub fn closed(app: &AppHandle, id: &str) {
    let _ = app.emit_to("main", "chat-window-closed", id);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn places_on_any_screen_are_passed_on() {
        let back = |l: isize| ((l & 0xffff) as i16, (l >> 16 & 0xffff) as i16);
        for (x, y) in [(0, 0), (700, 110), (-1900, 40), (300, -800)] {
            assert_eq!(back(spot(x.into(), y.into())), (x, y));
        }
    }

    #[test]
    fn only_the_address_it_gave_out_gets_a_window() {
        let expected = Expected(Mutex::new(Some(("about:blank#code".into(), "a".into()))));
        assert_eq!(expected.take("about:blank"), None);
        assert_eq!(expected.take("about:blank#other"), None);
        assert_eq!(expected.take("about:blank#code").as_deref(), Some("a"));
        assert_eq!(expected.take("about:blank#code"), None);
    }
}
