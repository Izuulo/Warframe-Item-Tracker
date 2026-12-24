//! The Wallpaper theme's colors. A theming tool on Linux (matugen, Noctalia) writes them to
//! `wfit/wallpaper.json` in the user's config folder; this reads that file, and watches its folder
//! so the theme follows a new wallpaper while the app runs. The frontend turns them into a theme
//! (`src/lib/wallpaper.ts`).

use serde::{Deserialize, Serialize};
use std::ffi::OsStr;
use std::path::{Path, PathBuf};

/// The roles of one scheme that the theme uses, each `#rrggbb`. Others in the file are ignored.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Palette {
    pub surface: String,
    pub surface_container: String,
    pub surface_container_high: String,
    pub on_surface: String,
    pub on_surface_variant: String,
    pub outline: String,
    pub primary: String,
}

impl Palette {
    fn colors_mut(&mut self) -> [&mut String; 7] {
        [
            &mut self.surface,
            &mut self.surface_container,
            &mut self.surface_container_high,
            &mut self.on_surface,
            &mut self.on_surface_variant,
            &mut self.outline,
            &mut self.primary,
        ]
    }
}

/// Both schemes, as the frontend receives them. A tool that follows the desktop's own light or
/// dark mode writes the same colors into both.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct WallpaperColors {
    pub dark: Palette,
    pub light: Palette,
}

/// The only file version this reads.
const VERSION: u64 = 1;
const FILE_NAME: &str = "wallpaper.json";
/// Told to the frontend with the new colors, or `null` once the file is gone or unusable.
#[cfg(target_os = "linux")]
const EVENT: &str = "wallpaper-colors";

/// The color file: `$WFIT_WALLPAPER_COLORS` if set (for trying colors out), else
/// `wfit/wallpaper.json` in `$XDG_CONFIG_HOME`, which defaults to `$HOME/.config`.
fn path_from(
    over: Option<&OsStr>,
    xdg_config_home: Option<&OsStr>,
    home: Option<&OsStr>,
) -> Option<PathBuf> {
    if let Some(path) = over {
        return Some(path.into());
    }
    let absolute = |v: Option<&OsStr>| v.map(PathBuf::from).filter(|p| p.is_absolute());
    let config =
        absolute(xdg_config_home).or_else(|| absolute(home).map(|home| home.join(".config")))?;
    Some(config.join("wfit").join(FILE_NAME))
}

fn colors_path() -> Option<PathBuf> {
    let var = std::env::var_os;
    path_from(
        var("WFIT_WALLPAPER_COLORS").as_deref(),
        var("XDG_CONFIG_HOME").as_deref(),
        var("HOME").as_deref(),
    )
}

/// The colors in force, or `None` where nothing writes them (and always off Linux).
pub fn current() -> Option<WallpaperColors> {
    if cfg!(target_os = "linux") {
        read_from(&colors_path()?)
    } else {
        None
    }
}

fn read_from(path: &Path) -> Option<WallpaperColors> {
    // No file is the normal case for most people, so only a file that can't be used is logged.
    let text = std::fs::read_to_string(path).ok()?;
    parse(&text)
        .map_err(|e| tracing::warn!(path = %path.display(), "wallpaper colors not used: {e}"))
        .ok()
}

fn parse(text: &str) -> Result<WallpaperColors, String> {
    #[derive(Deserialize)]
    struct File {
        version: u64,
        dark: Palette,
        light: Option<Palette>,
    }
    let file: File = serde_json::from_str(text).map_err(|e| e.to_string())?;
    if file.version != VERSION {
        return Err(format!("version {} is not {VERSION}", file.version));
    }
    let mut colors = WallpaperColors {
        light: file.light.unwrap_or_else(|| file.dark.clone()),
        dark: file.dark,
    };
    for palette in [&mut colors.dark, &mut colors.light] {
        for color in palette.colors_mut() {
            if !is_hex_color(color) {
                return Err(format!("{color:?} is not #rrggbb"));
            }
            color.make_ascii_lowercase();
        }
    }
    Ok(colors)
}

fn is_hex_color(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s.bytes().skip(1).all(|b| b.is_ascii_hexdigit())
}

/// Whether a change to these paths can change the colors: the file, or its folder going away.
#[cfg(any(target_os = "linux", test))]
fn concerns_colors(paths: &[PathBuf], file: &Path) -> bool {
    paths
        .iter()
        .any(|p| p == file || Some(p.as_path()) == file.parent())
}

/// Calls `on_change` whenever the colors in `file` change, for as long as the app runs. The folder
/// is watched (and made if missing), because theming tools replace the file, which ends a watch on
/// the file itself.
#[cfg(target_os = "linux")]
fn watch(
    file: PathBuf,
    on_change: impl Fn(Option<WallpaperColors>) + Send + 'static,
) -> ::notify::Result<()> {
    use ::notify::{Event, RecursiveMode, Watcher};
    use std::time::Duration;

    let Some(folder) = file.parent().map(Path::to_path_buf) else {
        return Ok(());
    };
    let (tx, rx) = std::sync::mpsc::channel();
    let watched = file.clone();
    let mut watcher = ::notify::recommended_watcher(move |event: ::notify::Result<Event>| {
        if event.is_ok_and(|e| concerns_colors(&e.paths, &watched)) {
            let _ = tx.send(());
        }
    })?;
    std::fs::create_dir_all(&folder)?;
    watcher.watch(&folder, RecursiveMode::NonRecursive)?;
    let mut last = read_from(&file);
    std::thread::Builder::new()
        .name("wallpaper-colors".into())
        .spawn(move || {
            while rx.recv().is_ok() {
                // Files are written in bursts: wait for 200 ms of quiet.
                while rx.recv_timeout(Duration::from_millis(200)).is_ok() {}
                if !folder.exists() {
                    // Its watch went with it.
                    let _ = watcher.unwatch(&folder);
                    let again = std::fs::create_dir_all(&folder)
                        .map_err(::notify::Error::from)
                        .and_then(|()| watcher.watch(&folder, RecursiveMode::NonRecursive));
                    if let Err(e) = again {
                        tracing::warn!("stopped following the wallpaper colors: {e}");
                    }
                }
                let now = read_from(&file);
                if now != last {
                    on_change(now.clone());
                    last = now;
                }
            }
        })?;
    Ok(())
}

/// Follows the color file and tells the frontend about every change. Linux only.
#[cfg(target_os = "linux")]
pub fn follow(app: tauri::AppHandle) {
    use tauri::Emitter;

    let Some(file) = colors_path() else { return };
    let started = watch(file, move |colors| {
        let _ = app.emit(EVENT, colors);
    });
    if let Err(e) = started {
        tracing::warn!("can't follow the wallpaper colors: {e}");
    }
}

#[cfg(not(target_os = "linux"))]
pub fn follow(_app: tauri::AppHandle) {}

#[cfg(test)]
mod tests {
    use super::*;

    fn scheme(surface: &str) -> serde_json::Value {
        serde_json::json!({
            "surface": surface, "surface_container": "#111111", "surface_container_high": "#222222",
            "on_surface": "#eeeeee", "on_surface_variant": "#cccccc", "outline": "#888888",
            "primary": "#6750a4", "error": "#b3261e"
        })
    }

    fn good() -> serde_json::Value {
        serde_json::json!({ "version": 1, "dark": scheme("#0a0a0a"), "light": scheme("#fafafa") })
    }

    /// Writes `text` as the colors file of a fresh folder and reads it back.
    fn read(text: &str) -> Option<WallpaperColors> {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(FILE_NAME);
        std::fs::write(&path, text).unwrap();
        read_from(&path)
    }

    #[test]
    fn reads_both_schemes() {
        let c = read(&good().to_string()).expect("reads");
        assert_eq!(c.dark.surface, "#0a0a0a");
        assert_eq!(c.light.surface, "#fafafa");
        assert_eq!(c.light.primary, "#6750a4");
    }

    #[test]
    fn upper_case_comes_back_lower_case() {
        let mut v = good();
        v["dark"]["surface"] = "#ABCDEF".into();
        assert_eq!(read(&v.to_string()).expect("reads").dark.surface, "#abcdef");
    }

    #[test]
    fn a_file_with_only_one_scheme_fills_both() {
        let v = serde_json::json!({ "version": 1, "dark": scheme("#0a0a0a") });
        let c = read(&v.to_string()).expect("reads");
        assert_eq!(c.light, c.dark);
    }

    #[test]
    fn unusable_files_are_none() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(read_from(&dir.path().join("missing.json")), None);
        assert_eq!(read("not json"), None);
        // Another version, or none, may mean anything.
        let mut v = good();
        v["version"] = 2.into();
        assert_eq!(read(&v.to_string()), None);
        v.as_object_mut().unwrap().remove("version");
        assert_eq!(read(&v.to_string()), None);
        let mut v = good();
        v["light"].as_object_mut().unwrap().remove("primary");
        assert_eq!(read(&v.to_string()), None);
    }

    /// The colors end up in CSS, so nothing but a plain color may pass.
    #[test]
    fn anything_but_a_hex_color_is_none() {
        for bad in [
            "", "red", "#12345", "#12345g", "123456", "#1234567", "#12é45",
        ] {
            let mut v = good();
            v["dark"]["primary"] = bad.into();
            assert_eq!(read(&v.to_string()), None, "{bad:?}");
        }
    }

    #[test]
    fn path_is_the_override_then_xdg_then_home() {
        let p = |o: Option<&str>, x: Option<&str>, h: Option<&str>| {
            path_from(o.map(OsStr::new), x.map(OsStr::new), h.map(OsStr::new))
        };
        let home = Some(PathBuf::from("/home/u/.config/wfit/wallpaper.json"));
        assert_eq!(
            p(Some("/t/c.json"), Some("/x"), Some("/home/u")),
            Some("/t/c.json".into())
        );
        assert_eq!(
            p(None, Some("/x"), Some("/home/u")),
            Some("/x/wfit/wallpaper.json".into())
        );
        assert_eq!(p(None, None, Some("/home/u")), home);
        // The XDG spec says to ignore a relative folder.
        assert_eq!(p(None, Some("rel"), Some("/home/u")), home);
        assert_eq!(p(None, None, None), None);
    }

    #[test]
    fn only_the_file_and_its_folder_matter() {
        let file = PathBuf::from("/c/wfit/wallpaper.json");
        assert!(concerns_colors(&[file.clone()], &file));
        assert!(concerns_colors(&["/c/wfit".into()], &file));
        assert!(!concerns_colors(&["/c/wfit/other.json".into()], &file));
        assert!(!concerns_colors(&["/c".into()], &file));
    }

    /// Theming tools replace the file; the watcher must see that, and a file that goes away.
    #[test]
    #[cfg(target_os = "linux")]
    fn watcher_reports_replaced_and_deleted_files() {
        use std::sync::mpsc;
        use std::time::Duration;

        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("made/by/us").join(FILE_NAME);
        let (tx, rx) = mpsc::channel();
        watch(file.clone(), move |c| {
            let _ = tx.send(c);
        })
        .unwrap();
        let next = || rx.recv_timeout(Duration::from_secs(5)).expect("a change");

        let tmp = file.with_extension("tmp");
        std::fs::write(&tmp, good().to_string()).unwrap();
        std::fs::rename(&tmp, &file).unwrap();
        assert_eq!(next().expect("colors").dark.surface, "#0a0a0a");

        std::fs::remove_dir_all(file.parent().unwrap()).unwrap();
        assert_eq!(next(), None);

        // The deleted folder is watched again once it is back.
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(&file, good().to_string()).unwrap();
        assert_eq!(next().expect("colors").light.surface, "#fafafa");
    }
}
