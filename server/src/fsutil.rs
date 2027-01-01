use std::fs::{self, File};
use std::io::{self, Write};

/// Replaces `path` with `data` via a temp file and rename, so a crash or a
/// full disk can't leave a truncated file. A file that can't be replaced
/// that way, such as a single bind-mounted file in Docker, is rewritten in
/// place instead.
pub fn write_atomic(path: &str, data: &[u8]) -> io::Result<()> {
    let tmp = format!("{path}.tmp");
    let replaced = File::create(&tmp)
        .and_then(|mut f| f.write_all(data).and_then(|()| f.sync_all()))
        .and_then(|()| fs::rename(&tmp, path));
    match replaced {
        Ok(()) => Ok(()),
        Err(err) => {
            let _ = fs::remove_file(&tmp);
            debug!("can't replace {path} ({err}), writing it in place");
            let mut f = File::create(path)?;
            f.write_all(data)?;
            f.sync_all()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_and_replaces() {
        let dir = std::env::temp_dir().join(format!("ssr-fsutil-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("a.json");
        let path = path.to_str().unwrap();
        write_atomic(path, b"one").unwrap();
        write_atomic(path, b"two").unwrap();
        assert_eq!(fs::read_to_string(path).unwrap(), "two");
        assert!(!dir.join("a.json.tmp").exists());
        fs::remove_dir_all(&dir).unwrap();
    }
}
