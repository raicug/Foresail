//! Windows alerts about chats. Clicking one brings the window up with that chat open.

use std::{collections::HashMap, fs, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager, State};
use windows::{
    Data::Xml::Dom::XmlDocument,
    Foundation::TypedEventHandler,
    UI::Notifications::{ToastNotification, ToastNotificationManager},
    Win32::Media::Audio::{PlaySoundW, SND_ASYNC, SND_FLAGS, SND_MEMORY, SND_NODEFAULT},
    core::{HSTRING, PCWSTR},
};
use winreg::{RegKey, enums::HKEY_CURRENT_USER};

/// The alerts that are out, by chat. Windows only reports a click while they're kept.
#[derive(Default)]
pub struct Alerts(Mutex<HashMap<String, ToastNotification>>);

/// Gives Windows the name and picture to show with them.
pub fn register(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let folder = app.path().app_local_data_dir()?;
    fs::create_dir_all(&folder)?;
    let icon = folder.join("alert.png");
    fs::write(&icon, include_bytes!("../icons/128x128.png"))?;
    let (key, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(format!(r"Software\Classes\AppUserModelId\{}", app.config().identifier))?;
    key.set_value("DisplayName", &"Foresail")?;
    key.set_value("IconUri", &icon.as_os_str())?;
    Ok(())
}

fn escape(text: &str) -> String {
    let mut out = String::new();
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            // Not allowed in XML at all.
            c if c.is_control() || matches!(c, '\u{fffe}' | '\u{ffff}') => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

/// Played from here and not by the page, which may not be running in full when the window is closed.
#[tauri::command(async)]
pub fn chime() -> Result<(), String> {
    play(SND_ASYNC)
}

fn play(how: SND_FLAGS) -> Result<(), String> {
    static BLIP: &[u8] = include_bytes!("../sounds/blip.wav");
    // With this flag it's the sound itself, and not its name.
    let sound = PCWSTR(BLIP.as_ptr().cast());
    unsafe { PlaySoundW(sound, None, SND_MEMORY | SND_NODEFAULT | how) }.ok().map_err(|e| e.message())
}

/// The app makes its own sound, so these are silent. One at a time for each chat. A newer one takes the place of the last.
#[tauri::command(async)]
pub fn notify(app: AppHandle, alerts: State<'_, Alerts>, chat: String, title: String, text: String) -> Result<(), String> {
    let send = || -> windows::core::Result<ToastNotification> {
        let xml = XmlDocument::new()?;
        xml.LoadXml(&HSTRING::from(format!(r#"<toast><visual><binding template="ToastGeneric"><text hint-maxLines="1">{}</text><text>{}</text></binding></visual><audio silent="true"/></toast>"#, escape(&title), escape(&text))))?;
        let toast = ToastNotification::CreateToastNotification(&xml)?;
        toast.SetTag(&HSTRING::from(&chat))?;
        let (at_click, id) = (app.clone(), chat.clone());
        toast.Activated(&TypedEventHandler::new(move |_, _| {
            // One with its own window comes to the front there.
            if !crate::own::is_open(&at_click, &id) {
                crate::tray::show(&at_click);
            }
            let _ = at_click.emit("open-chat", &id);
            Ok(())
        }))?;
        ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(&app.config().identifier))?.Show(&toast)?;
        Ok(toast)
    };
    let toast = send().map_err(|e| e.message())?;
    alerts.0.lock().unwrap().insert(chat, toast);
    Ok(())
}

/// Takes them all away, once they've been seen or can't be clicked any more.
pub fn clear(app: &AppHandle) {
    let gone = std::mem::take(&mut *app.state::<Alerts>().0.lock().unwrap());
    if !gone.is_empty() {
        let _ = ToastNotificationManager::History().and_then(|h| h.ClearWithId(&HSTRING::from(&app.config().identifier)));
    }
}

#[cfg(test)]
mod tests {
    /// Makes a sound, so only when asked to.
    #[test]
    #[ignore]
    fn plays_the_sound() {
        super::play(Default::default()).unwrap();
    }

    #[test]
    fn escapes_what_xml_cant_hold() {
        assert_eq!(super::escape("a<b> & \u{0}\"c\"\n"), "a&lt;b&gt; &amp;  \"c\" ");
    }
}
