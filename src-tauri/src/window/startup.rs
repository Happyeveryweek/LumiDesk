use windows::core::HRESULT;
use windows_registry::CURRENT_USER;

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const APP_NAME: &str = "LumiDesk";
const NOT_FOUND: HRESULT = HRESULT::from_win32(2);

pub fn is_enabled() -> Result<bool, String> {
    match CURRENT_USER
        .open(RUN)
        .and_then(|key| key.get_string(APP_NAME))
    {
        Ok(_) => Ok(true),
        Err(error) if error.code() == NOT_FOUND => Ok(false),
        Err(error) => Err(error.to_string()),
    }
}

pub fn set_enabled(enabled: bool) -> Result<(), String> {
    let key = CURRENT_USER.options().write().open(RUN);
    if enabled {
        let executable = std::env::current_exe().map_err(|e| e.to_string())?;
        let command = format!("\"{}\"", executable.display());
        return key
            .and_then(|key| key.set_string(APP_NAME, &command))
            .map_err(|e| e.to_string());
    }
    match key.and_then(|key| key.remove_value(APP_NAME)) {
        Ok(()) => Ok(()),
        Err(error) if error.code() == NOT_FOUND => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}
