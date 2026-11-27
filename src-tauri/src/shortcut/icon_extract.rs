use super::{path_text, wide, ComApartment};
use crate::storage::config::write_bytes;
use base64::{engine::general_purpose::STANDARD, Engine};
use image::{codecs::webp::WebPEncoder, ExtendedColorType};
use sha2::{Digest, Sha256};
use std::{
    ffi::OsStr,
    fs,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};
use windows::{
    core::PCWSTR,
    Win32::{
        Foundation::SIZE,
        Graphics::Gdi::{
            DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO,
            BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBITMAP, HGDIOBJ,
        },
        UI::Shell::{IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_ICONONLY},
    },
};

const ICON_SIZE: i32 = 64;
const ICON_LIMIT: usize = 100_000;
const PREFIX: &str = "data:image/webp;base64,";

fn icon_path(root: &Path, key: &str) -> Option<PathBuf> {
    (key.len() == 64 && key.bytes().all(|byte| byte.is_ascii_hexdigit()))
        .then(|| root.join("icons").join(format!("{key}.webp")))
}

fn webp_header(bytes: &[u8]) -> bool {
    bytes.len() >= 12
        && bytes.len() <= ICON_LIMIT
        && &bytes[..4] == b"RIFF"
        && &bytes[8..12] == b"WEBP"
}

pub fn read(root: &Path, key: &str) -> Option<String> {
    let icon = icon_path(root, key)?;
    if icon.metadata().ok()?.len() > ICON_LIMIT as u64 {
        return None;
    }
    let bytes = fs::read(icon).ok()?;
    webp_header(&bytes).then(|| format!("{PREFIX}{}", STANDARD.encode(bytes)))
}

pub fn restore(root: &Path, key: &str, url: &str) -> Result<(), String> {
    let path = icon_path(root, key).ok_or("备份图标键无效")?;
    let encoded = url
        .strip_prefix(PREFIX)
        .filter(|value| value.len() <= ICON_LIMIT * 2)
        .ok_or("备份图标编码无效")?;
    let bytes = STANDARD.decode(encoded).map_err(|_| "备份图标编码无效")?;
    if !webp_header(&bytes) {
        return Err("备份图标不是有效的 WebP".into());
    }
    let mut reader = image::ImageReader::with_format(
        std::io::Cursor::new(bytes.as_slice()),
        image::ImageFormat::WebP,
    );
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(128);
    limits.max_image_height = Some(128);
    reader.limits(limits);
    reader.decode().map_err(|_| "备份图标像素无效")?;
    fs::create_dir_all(path.parent().ok_or("图标目录无效")?).map_err(|e| e.to_string())?;
    if !path.exists() {
        write_bytes(&path, &bytes)?;
    }
    Ok(())
}

pub fn cache(root: &Path, target: &Path) -> Option<String> {
    let mut hash = Sha256::new();
    hash.update(target.as_os_str().as_encoded_bytes());
    if let Ok(time) = target.metadata().and_then(|m| m.modified()) {
        if let Ok(time) = time.duration_since(UNIX_EPOCH) {
            hash.update(time.as_nanos().to_le_bytes());
        }
    }
    let key = format!("{:x}", hash.finalize());
    let path = icon_path(root, &key)?;
    if path.exists() {
        return Some(key);
    }
    let icon = extract(target)?;
    fs::create_dir_all(path.parent()?).ok()?;
    write_bytes(&path, &icon).ok()?;
    Some(key)
}

struct Bitmap(HBITMAP);
impl Drop for Bitmap {
    fn drop(&mut self) {
        unsafe {
            let _ = DeleteObject(HGDIOBJ(self.0 .0));
        }
    }
}

fn extract(path: &Path) -> Option<Vec<u8>> {
    let _com = ComApartment::enter().ok()?;
    let path = wide(OsStr::new(&path_text(path).ok()?));
    let (width, height, mut pixels) = unsafe {
        let item: IShellItemImageFactory =
            SHCreateItemFromParsingName(PCWSTR(path.as_ptr()), None).ok()?;
        let bitmap = Bitmap(
            item.GetImage(
                SIZE {
                    cx: ICON_SIZE,
                    cy: ICON_SIZE,
                },
                SIIGBF_ICONONLY,
            )
            .ok()?,
        );
        let mut dimensions = BITMAP::default();
        if GetObjectW(
            HGDIOBJ(bitmap.0 .0),
            size_of::<BITMAP>() as i32,
            Some(std::ptr::from_mut(&mut dimensions).cast()),
        ) == 0
        {
            return None;
        }
        let (width, height) = (dimensions.bmWidth, dimensions.bmHeight.abs());
        if !(1..=128).contains(&width) || !(1..=128).contains(&height) {
            return None;
        }
        let mut info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut pixels = vec![0u8; (width * height * 4) as usize];
        let screen = GetDC(None);
        let lines = GetDIBits(
            screen,
            bitmap.0,
            0,
            height as u32,
            Some(pixels.as_mut_ptr().cast()),
            &mut info,
            DIB_RGB_COLORS,
        );
        ReleaseDC(None, screen);
        if lines != height {
            return None;
        }
        (width as u32, height as u32, pixels)
    };
    let has_alpha = pixels.chunks_exact(4).any(|pixel| pixel[3] != 0);
    for pixel in pixels.chunks_exact_mut(4) {
        pixel.swap(0, 2);
        if !has_alpha {
            pixel[3] = 255;
        }
    }
    let mut encoded = Vec::new();
    WebPEncoder::new_lossless(&mut encoded)
        .encode(&pixels, width, height, ExtendedColorType::Rgba8)
        .ok()?;
    Some(encoded)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_a_webp_from_a_canonical_windows_path() {
        let executable = std::env::current_exe().unwrap().canonicalize().unwrap();
        let icon = extract(&executable).expect("Windows Shell returns an executable icon");
        assert!(webp_header(&icon));
    }
}
