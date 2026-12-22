use std::fs::File;
use std::io::Read;
use std::path::Path;
use std::process::Command;

#[cfg(desktop)]
pub(crate) fn application_data_dir() -> Option<std::path::PathBuf> {
    #[cfg(not(windows))]
    let home = || std::env::var_os("HOME").map(std::path::PathBuf::from);
    #[cfg(windows)]
    {
        return std::env::var_os("APPDATA")
            .map(std::path::PathBuf::from)
            .filter(|path| path.is_absolute())
            .map(|path| path.join("com.crewawesome.weekbox"));
    }
    #[cfg(target_os = "macos")]
    {
        return home().map(|path| path.join("Library/Application Support/com.crewawesome.weekbox"));
    }
    #[cfg(target_os = "linux")]
    {
        return std::env::var_os("XDG_DATA_HOME")
            .map(std::path::PathBuf::from)
            .filter(|path| path.is_absolute())
            .or_else(|| home().map(|path| path.join(".local/share")))
            .map(|path| path.join("com.crewawesome.weekbox"));
    }
    #[allow(unreachable_code)]
    None
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum ExecutableFormat {
    Windows,
    Linux,
    Mac,
    Script,
    Other,
}

fn executable_format(path: &Path) -> ExecutableFormat {
    let Some(bytes) = read_header(path) else {
        return ExecutableFormat::Other;
    };
    if bytes.starts_with(b"MZ") {
        return ExecutableFormat::Windows;
    }
    if bytes.starts_with(b"\x7fELF") {
        return ExecutableFormat::Linux;
    }
    if bytes.starts_with(b"#!") {
        return ExecutableFormat::Script;
    }
    if bytes.len() >= 4
        && matches!(
            &bytes[..4],
            [0xfe, 0xed, 0xfa, 0xce]
                | [0xce, 0xfa, 0xed, 0xfe]
                | [0xfe, 0xed, 0xfa, 0xcf]
                | [0xcf, 0xfa, 0xed, 0xfe]
                | [0xca, 0xfe, 0xba, 0xbe]
                | [0xbe, 0xba, 0xfe, 0xca]
        )
    {
        return ExecutableFormat::Mac;
    }
    ExecutableFormat::Other
}

pub(crate) fn is_supported_executable(path: &Path) -> bool {
    match executable_format(path) {
        ExecutableFormat::Windows => cfg!(windows) && pe_architecture_supported(path),
        ExecutableFormat::Linux => cfg!(target_os = "linux") && elf_architecture_supported(path),
        ExecutableFormat::Mac => cfg!(target_os = "macos") && mach_executable_supported(path),
        ExecutableFormat::Script => cfg!(unix),
        ExecutableFormat::Other => false,
    }
}

fn pe_architecture_supported(path: &Path) -> bool {
    let Some(bytes) = read_header(path) else {
        return false;
    };
    let Some(offset) = bytes
        .get(0x3c..0x40)
        .map(|v| u32::from_le_bytes([v[0], v[1], v[2], v[3]]) as usize)
    else {
        return false;
    };
    if bytes.get(offset..offset + 4) != Some(b"PE\0\0") {
        return false;
    }
    let Some(machine) = bytes
        .get(offset + 4..offset + 6)
        .map(|v| u16::from_le_bytes([v[0], v[1]]))
    else {
        return false;
    };
    let Some(characteristics) = bytes
        .get(offset + 22..offset + 24)
        .map(|v| u16::from_le_bytes([v[0], v[1]]))
    else {
        return false;
    };
    if characteristics & 0x2000 != 0 {
        return false;
    }
    match std::env::consts::ARCH {
        "x86_64" => matches!(machine, 0x8664 | 0x14c),
        "x86" => machine == 0x14c,
        "aarch64" => matches!(machine, 0xaa64 | 0x8664 | 0x14c),
        _ => false,
    }
}

fn elf_architecture_supported(path: &Path) -> bool {
    let Some(bytes) = read_header(path) else {
        return false;
    };
    let Some(machine) = bytes.get(18..20) else {
        return false;
    };
    let Some(file_type) = bytes.get(16..18) else {
        return false;
    };
    if u16::from_le_bytes([file_type[0], file_type[1]]) != 2
        && u16::from_be_bytes([file_type[0], file_type[1]]) != 2
        || path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| {
                let name = name.to_ascii_lowercase();
                name.contains(".so") || name.ends_with(".dll")
            })
    {
        return false;
    }
    let machine = if bytes.get(5) == Some(&2) {
        u16::from_be_bytes([machine[0], machine[1]])
    } else {
        u16::from_le_bytes([machine[0], machine[1]])
    };
    match std::env::consts::ARCH {
        "x86_64" => machine == 62,
        "aarch64" => machine == 183,
        "x86" => machine == 3,
        _ => false,
    }
}

fn mach_executable_supported(path: &Path) -> bool {
    let Some(bytes) = read_header(path) else {
        return false;
    };
    if bytes.starts_with(&[0xca, 0xfe, 0xba, 0xbe]) || bytes.starts_with(&[0xbe, 0xba, 0xfe, 0xca])
    {
        let little_endian = bytes.starts_with(&[0xbe, 0xba, 0xfe, 0xca]);
        let Some(count) = bytes.get(4..8) else {
            return false;
        };
        let count = if little_endian {
            u32::from_le_bytes([count[0], count[1], count[2], count[3]])
        } else {
            u32::from_be_bytes([count[0], count[1], count[2], count[3]])
        } as usize;
        return (0..count).any(|index| {
            let offset = 8 + index * 20;
            let Some(arch) = bytes.get(offset..offset + 16) else {
                return false;
            };
            let cpu = if little_endian {
                u32::from_le_bytes([arch[0], arch[1], arch[2], arch[3]])
            } else {
                u32::from_be_bytes([arch[0], arch[1], arch[2], arch[3]])
            };
            let supported_cpu = match std::env::consts::ARCH {
                "x86_64" => 0x01000007,
                "aarch64" => 0x0100000c,
                _ => return false,
            };
            if cpu != supported_cpu {
                return false;
            }
            let slice_offset = if little_endian {
                u32::from_le_bytes([arch[8], arch[9], arch[10], arch[11]])
            } else {
                u32::from_be_bytes([arch[8], arch[9], arch[10], arch[11]])
            } as usize;
            mach_file_type(&bytes, slice_offset) == Some(2)
        });
    }
    let Some(header) = bytes.get(0..16) else {
        return false;
    };
    let cpu = match header[..4] {
        [0xfe, 0xed, 0xfa, 0xce] | [0xfe, 0xed, 0xfa, 0xcf] => {
            u32::from_be_bytes([header[4], header[5], header[6], header[7]])
        }
        [0xce, 0xfa, 0xed, 0xfe] | [0xcf, 0xfa, 0xed, 0xfe] => {
            u32::from_le_bytes([header[4], header[5], header[6], header[7]])
        }
        _ => return false,
    };
    let supported_cpu = match std::env::consts::ARCH {
        "x86_64" => 0x01000007,
        "aarch64" => 0x0100000c,
        _ => return false,
    };
    cpu == supported_cpu && mach_file_type(&bytes, 0) == Some(2)
}

fn mach_file_type(bytes: &[u8], offset: usize) -> Option<u32> {
    let header = bytes.get(offset..offset + 16)?;
    let big_endian = matches!(
        &header[..4],
        [0xfe, 0xed, 0xfa, 0xce] | [0xfe, 0xed, 0xfa, 0xcf]
    );
    let file_type = &header[12..16];
    Some(if big_endian {
        u32::from_be_bytes([file_type[0], file_type[1], file_type[2], file_type[3]])
    } else {
        u32::from_le_bytes([file_type[0], file_type[1], file_type[2], file_type[3]])
    })
}

fn read_header(path: &Path) -> Option<Vec<u8>> {
    let mut file = File::open(path).ok()?;
    let mut bytes = vec![0; 4096];
    let length = file.read(&mut bytes).ok()?;
    bytes.truncate(length);
    Some(bytes)
}

pub(crate) fn prepare_executable(path: &Path) -> Result<Command, String> {
    let format = executable_format(path);
    #[cfg(unix)]
    if matches!(
        format,
        ExecutableFormat::Linux | ExecutableFormat::Mac | ExecutableFormat::Script
    ) {
        use std::os::unix::fs::PermissionsExt;
        let mut permissions = std::fs::metadata(path)
            .map_err(|error| format!("Could not inspect executable permissions: {error}"))?
            .permissions();
        if permissions.mode() & 0o111 == 0 {
            permissions.set_mode(permissions.mode() | 0o700);
            std::fs::set_permissions(path, permissions)
                .map_err(|error| format!("Could not make the executable runnable: {error}"))?;
        }
    }
    #[cfg(windows)]
    let _ = format;

    if format == ExecutableFormat::Windows && cfg!(unix) {
        if !wine_available() {
            return Err(
                "This Windows executable needs Wine, which was not found on this system.".into(),
            );
        }
        let mut command = Command::new("wine");
        command.arg(path);
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            command.process_group(0);
        }
        return Ok(command);
    }
    if !is_supported_executable(path) {
        return Err(
            "This executable was built for a different operating system or CPU architecture."
                .into(),
        );
    }
    #[allow(unused_mut)]
    let mut command = Command::new(path);
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    Ok(command)
}

pub(crate) fn terminate_process_tree(child: &mut std::process::Child) -> Result<(), String> {
    #[cfg(windows)]
    {
        let output = Command::new("taskkill")
            .args(["/PID", &child.id().to_string(), "/T", "/F"])
            .output()
            .map_err(|error| format!("Could not stop the process tree: {error}"))?;
        if !output.status.success() && child.try_wait().ok().flatten().is_none() {
            return Err("Windows could not stop the process tree.".into());
        }
    }
    #[cfg(unix)]
    {
        let group = format!("-{}", child.id());
        let output = Command::new("kill")
            .args(["-TERM", &group])
            .output()
            .map_err(|error| format!("Could not stop the process group: {error}"))?;
        if !output.status.success() && child.try_wait().ok().flatten().is_none() {
            return Err("The operating system could not stop the process group.".into());
        }
    }
    Ok(())
}

pub(crate) fn wine_available() -> bool {
    if !cfg!(unix) {
        return false;
    }
    static WINE_AVAILABLE: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *WINE_AVAILABLE.get_or_init(|| {
        Command::new("wine")
            .arg("--version")
            .output()
            .is_ok_and(|output| output.status.success())
    })
}

pub(crate) fn requires_wine(path: &Path) -> bool {
    cfg!(unix) && executable_format(path) == ExecutableFormat::Windows && wine_available()
}

pub(crate) fn working_directory(executable: &Path) -> Option<std::path::PathBuf> {
    if cfg!(target_os = "macos") {
        if let Some(bundle) = executable.ancestors().find(|path| {
            path.extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("app"))
        }) {
            let resources = bundle.join("Contents").join("Resources");
            return Some(if resources.is_dir() {
                resources
            } else {
                bundle.to_path_buf()
            });
        }
    }
    executable.parent().map(Path::to_path_buf)
}
