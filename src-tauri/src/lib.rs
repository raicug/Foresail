mod agents;
mod bridge;
mod checks;
mod extras;
mod comeback;
mod files;
mod fonts;
mod git;
mod import;
mod memory;
mod mend;
mod moved;
mod import_agy;
mod import_codex;
mod import_droid;
mod notify;
mod own;
mod page;
mod paths;
mod preview;
mod project;
mod providers;
mod relay;
mod search;
mod remote;
mod saved;
mod short;
mod ssh;
mod terminal;
mod themes;
mod tools;
mod tray;
mod undo;
mod updates;
mod versions;

use tauri::{Emitter, Manager, RunEvent, WindowEvent};

/// Whether ssh started this to ask something, and how to end if so.
pub use ssh::answer as answer_ssh;
/// Whether an agent started this for its tools, and how to end if so.
pub use bridge::serve as serve_tools;
pub use short::serve as shorten_tools;

/// Turns away anything that isn't the app's own window. Pages that agents look at must never get to start one.
fn only_ours(handle: impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static) -> impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static {
    move |call| {
        if call.message.webview_ref().label() == "main" {
            return handle(call);
        }
        call.resolver.reject("Not allowed.");
        true
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let context = tauri::generate_context!();
    if let Err(why) = moved::bring_along(&context.config().identifier) {
        return moved::explain(&why);
    }
    tauri::Builder::default()
        // Two at once would save over each other's chats. Has to come before everything else.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| tray::show(app)))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        // In every frame, because the page in the preview is one. It does nothing anywhere else.
        .plugin(tauri::plugin::Builder::<_, ()>::new("point").js_init_script_on_all_frames(include_str!("point.js")).build())
        .manage(agents::Agents::default())
        .manage(terminal::Terminals::default())
        .manage(bridge::Bridge::default())
        .manage(relay::Relay::default())
        .manage(updates::Updates::default())
        .manage(comeback::Comeback::default())
        .manage(notify::Alerts::default())
        .manage(undo::Snapshots::default())
        .manage(preview::Ways::default())
        .manage(tray::Stays::default())
        .manage(own::Expected::default())
        .setup(|app| {
            if let Err(e) = notify::register(app.handle()) {
                eprintln!("Couldn't set up alerts: {e}");
            }
            let to = app.handle().clone();
            app.state::<relay::Relay>().on_answer(move |a| drop(to.emit("service-answer", a)));
            own::make_main(app.handle())?;
            Ok(())
        })
        .invoke_handler(only_ours(tauri::generate_handler![
            saved::load_state,
            saved::save_state,
            agents::find_commands,
            agents::agent_start,
            agents::agent_write,
            agents::agent_finish,
            agents::agent_stop,
            bridge::bridge_answer,
            bridge::bridge_program,
            extras::claude_extras,
            extras::skill_read,
            comeback::arrived,
            comeback::came_back,
            files::save_upload,
            files::read_upload,
            files::remove_uploads,
            files::prune_uploads,
            fonts::fonts_installed,
            fonts::fonts_added,
            fonts::font_add,
            fonts::font_read,
            fonts::font_remove,
            themes::editor_themes,
            themes::editor_themes_read,
            paths::paths_here,
            paths::show_path,
            git::git_repo,
            git::git_changes,
            git::git_worktree,
            import::folder_exists,
            memory::memory,
            import::import_sessions,
            import::import_session,
            import::codex_helper,
            import::codex_filled,
            import::import_export_list,
            import::import_export_read,
            git::chat_folder,
            git::chat_folder_tidy,
            git::git_commit,
            git::git_ignore,
            notify::notify,
            notify::chime,
            providers::provider_efforts,
            providers::model_sizes,
            providers::provider_models,
            providers::provider_save,
            providers::provider_remove,
            remote::remote_load,
            remote::remote_save,
            ssh::ssh_check,
            ssh::ssh_run,
            ssh::ssh_stop,
            ssh::ssh_check_key,
            ssh::ssh_keys,
            ssh::ssh_use_key,
            ssh::ssh_answer,
            ssh::ssh_forget,
            ssh::ssh_recall,
            ssh::ssh_folders,
            ssh::ssh_hosts,
            ssh::ssh_upload,
            terminal::shell_command,
            terminal::terminal_open,
            terminal::terminal_write,
            terminal::terminal_resize,
            terminal::terminal_end,
            own::chat_window,
            page::page_ask,
            page::page_close,
            page::page_open,
            preview::preview_picture,
            preview::preview_ready,
            preview::preview_suggest,
            preview::preview_way,
            preview::preview_windows,
            project::copy_files,
            project::copy_suggest,
            project::list_files,
            project::list_folder,
            project::list_own,
            project::setup_suggest,
            tools::tool_adopt,
            tools::tool_secrets_remove,
            tools::tool_secrets_save,
            tray::quit,
            tray::tray_set,
            undo::files_changed,
            undo::lines_changed,
            checks::check_command,
            checks::check_suggest,
            undo::snapshot,
            undo::snapshots_tidy,
            undo::undo_apply,
            undo::undo_plan,
            updates::update_check,
            updates::update_download,
            updates::update_relaunch,
            versions::keep_version,
            versions::version_changes,
        ]))
        .build(context)
        .expect("error while building the app")
        .run(|app, event| match event {
            // An agent's page isn't one of the app's own windows.
            RunEvent::WindowEvent { label, .. } if page::is_page(&label) => {}
            // Nor is a chat's, which can close by itself.
            RunEvent::WindowEvent { label, event, .. } if own::chat_of(&label).is_some() => match event {
                WindowEvent::Destroyed => own::closed(app, own::chat_of(&label).unwrap()),
                WindowEvent::Focused(true) => notify::clear(app),
                _ => {}
            },
            RunEvent::WindowEvent { event: WindowEvent::CloseRequested { api, .. }, .. } if tray::stays(app) => {
                api.prevent_close();
                tray::hide(app);
            }
            RunEvent::WindowEvent { event: WindowEvent::Destroyed, .. } => {
                // Or they'd keep the app open with nothing to see.
                page::close_all(app);
                own::close_all(app);
                updates::leave_soon();
            }
            RunEvent::ExitRequested { .. } => updates::leave_soon(),
            RunEvent::WindowEvent { event: WindowEvent::Focused(true), .. } => notify::clear(app),
            RunEvent::Exit => {
                notify::clear(app);
                app.state::<agents::Agents>().stop_all();
                app.state::<terminal::Terminals>().end_all();
                app.state::<preview::Ways>().close_all();
                app.state::<updates::Updates>().install();
            }
            _ => {}
        });
}
