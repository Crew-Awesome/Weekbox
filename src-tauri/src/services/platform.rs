use std::fs::File;
use std::io::{BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command};

#[cfg(unix)]
const WINE_COMMANDS: &[&str] = &[
    "wine",
    "wine64",
    "wine-stable",
    "wine-devel",
    "wine-staging",
    "wine64-stable",
    "wine64-devel",
];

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

#[cfg(desktop)]
pub(crate) fn capture_child_output(
    child: &mut Child,
    kind: &str,
    id: &str,
) -> Result<PathBuf, String> {
    use std::fs::{self, OpenOptions};
    use std::sync::atomic::AtomicUsize;
    use std::sync::{Arc, Mutex};

    let root = application_data_dir()
        .ok_or_else(|| "Could not locate the WeekBox application data folder.".to_string())?
        .join("launch-logs");
    fs::create_dir_all(&root)
        .map_err(|error| format!("Could not create the launch log folder: {error}"))?;
    let safe_id: String = id
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || matches!(character, '-' | '_') {
                character
            } else {
                '_'
            }
        })
        .collect();
    let path = root.join(format!("{kind}-{safe_id}.log"));
    let file = OpenOptions::new()
        .create(true)
        .truncate(true)
        .write(true)
        .open(&path)
        .map_err(|error| format!("Could not create the launch log: {error}"))?;
    let file = Arc::new(Mutex::new(file));
    let captured = Arc::new(AtomicUsize::new(0));

    spawn_output_capture(
        "stdout",
        child.stdout.take(),
        Arc::clone(&file),
        Arc::clone(&captured),
    );
    spawn_output_capture("stderr", child.stderr.take(), file, captured);
    Ok(path)
}

#[cfg(desktop)]
fn spawn_output_capture<R: Read + Send + 'static>(
    name: &'static str,
    stream: Option<R>,
    file: std::sync::Arc<std::sync::Mutex<std::fs::File>>,
    captured: std::sync::Arc<std::sync::atomic::AtomicUsize>,
) {
    use std::sync::atomic::Ordering;
    const MAX_OUTPUT_BYTES: usize = 1_048_576;
    if let Some(stream) = stream {
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stream);
            let mut buffer = [0; 8192];
            if let Ok(mut output) = file.lock() {
                let _ = writeln!(output, "\n[{name}]");
            }
            loop {
                let Ok(length) = reader.read(&mut buffer) else {
                    break;
                };
                if length == 0 {
                    break;
                }
                let previous = captured.fetch_add(length, Ordering::Relaxed);
                if previous >= MAX_OUTPUT_BYTES {
                    continue;
                }
                let keep = length.min(MAX_OUTPUT_BYTES - previous);
                if let Ok(mut output) = file.lock() {
                    let _ = output.write_all(&buffer[..keep]);
                }
            }
        });
    }
}

#[cfg(desktop)]
pub(crate) fn drain_child_output(child: &mut Child) {
    drain_stream(child.stdout.take());
    drain_stream(child.stderr.take());
}

#[cfg(desktop)]
fn drain_stream<R: Read + Send + 'static>(stream: Option<R>) {
    if let Some(stream) = stream {
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stream);
            let _ = std::io::copy(&mut reader, &mut std::io::sink());
        });
    }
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
                | [0xca, 0xfe, 0xba, 0xbf]
                | [0xbe, 0xba, 0xfe, 0xca]
                | [0xbf, 0xba, 0xfe, 0xca]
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
    let Ok(mut file) = File::open(path) else {
        return false;
    };
    let Ok(length) = file.metadata().map(|metadata| metadata.len()) else {
        return false;
    };
    let mut header = [0; 64];
    if file.read_exact(&mut header).is_err() || &header[..4] != b"\x7fELF" {
        return false;
    }
    let little_endian = match header[5] {
        1 => true,
        2 => false,
        _ => return false,
    };
    let read_u16 = |bytes: [u8; 2]| {
        if little_endian {
            u16::from_le_bytes(bytes)
        } else {
            u16::from_be_bytes(bytes)
        }
    };
    let read_u32 = |bytes: [u8; 4]| {
        if little_endian {
            u32::from_le_bytes(bytes)
        } else {
            u32::from_be_bytes(bytes)
        }
    };
    let read_u64 = |bytes: [u8; 8]| {
        if little_endian {
            u64::from_le_bytes(bytes)
        } else {
            u64::from_be_bytes(bytes)
        }
    };
    let file_type = read_u16([header[16], header[17]]);
    let machine = read_u16([header[18], header[19]]);
    let class = header[4];
    let (entry_point, program_offset, entry_size, entry_count) = match class {
        1 => (
            u64::from(read_u32([header[24], header[25], header[26], header[27]])),
            u64::from(read_u32([header[28], header[29], header[30], header[31]])),
            u64::from(read_u16([header[42], header[43]])),
            u64::from(read_u16([header[44], header[45]])),
        ),
        2 => (
            read_u64([
                header[24], header[25], header[26], header[27], header[28], header[29], header[30],
                header[31],
            ]),
            read_u64([
                header[32], header[33], header[34], header[35], header[36], header[37], header[38],
                header[39],
            ]),
            u64::from(read_u16([header[54], header[55]])),
            u64::from(read_u16([header[56], header[57]])),
        ),
        _ => return false,
    };
    if file_type != 2 && file_type != 3 {
        return false;
    }
    let architecture_matches = match std::env::consts::ARCH {
        "x86_64" => machine == 62,
        "aarch64" => machine == 183,
        "x86" => machine == 3,
        _ => false,
    };
    if !architecture_matches || file_type == 2 {
        return architecture_matches;
    }

    let expected_entry_size = match class {
        1 => 32,
        2 => 56,
        _ => return false,
    };
    if entry_size < expected_entry_size || entry_count > 4096 {
        return false;
    }
    let Some(program_table_end) =
        program_offset.checked_add(entry_size.saturating_mul(entry_count))
    else {
        return false;
    };
    if program_table_end > length {
        return false;
    }
    for index in 0..entry_count {
        let Some(offset) = program_offset.checked_add(index.saturating_mul(entry_size)) else {
            return false;
        };
        if file.seek(SeekFrom::Start(offset)).is_err() {
            return false;
        }
        let mut kind = [0; 4];
        if file.read_exact(&mut kind).is_err() {
            return false;
        }
        if read_u32(kind) == 3 {
            return true;
        }
    }
    entry_point != 0
}

fn mach_executable_supported(path: &Path) -> bool {
    let Ok(mut file) = File::open(path) else {
        return false;
    };
    let Ok(length) = file.metadata().map(|metadata| metadata.len()) else {
        return false;
    };
    let mut magic = [0; 4];
    if file.read_exact(&mut magic).is_err() {
        return false;
    }
    let fat = match magic {
        [0xca, 0xfe, 0xba, 0xbe] => Some((false, false)),
        [0xbe, 0xba, 0xfe, 0xca] => Some((true, false)),
        [0xca, 0xfe, 0xba, 0xbf] => Some((false, true)),
        [0xbf, 0xba, 0xfe, 0xca] => Some((true, true)),
        _ => None,
    };
    if let Some((little_endian, wide_offsets)) = fat {
        let read_u32 = |bytes: [u8; 4]| {
            if little_endian {
                u32::from_le_bytes(bytes)
            } else {
                u32::from_be_bytes(bytes)
            }
        };
        let read_u64 = |bytes: [u8; 8]| {
            if little_endian {
                u64::from_le_bytes(bytes)
            } else {
                u64::from_be_bytes(bytes)
            }
        };
        let mut count_bytes = [0; 4];
        if file.read_exact(&mut count_bytes).is_err() {
            return false;
        }
        let count = u64::from(read_u32(count_bytes));
        let entry_size = if wide_offsets { 32 } else { 20 };
        let table_end = 8u64.saturating_add(count.saturating_mul(entry_size));
        if count == 0 || count > 64 || table_end > length {
            return false;
        }
        let supported_cpus: &[u32] = match std::env::consts::ARCH {
            "x86_64" => &[0x01000007],
            "aarch64" => &[0x0100000c, 0x01000007],
            _ => return false,
        };
        let mut ranges = Vec::with_capacity(count as usize);
        for index in 0..count {
            let mut entry = [0; 32];
            if file.seek(SeekFrom::Start(8 + index * entry_size)).is_err() {
                return false;
            }
            if file.read_exact(&mut entry[..entry_size as usize]).is_err() {
                return false;
            }
            let cpu = read_u32([entry[0], entry[1], entry[2], entry[3]]);
            let (slice_offset, slice_size, alignment) = if wide_offsets {
                (
                    read_u64([
                        entry[8], entry[9], entry[10], entry[11], entry[12], entry[13], entry[14],
                        entry[15],
                    ]),
                    read_u64([
                        entry[16], entry[17], entry[18], entry[19], entry[20], entry[21],
                        entry[22], entry[23],
                    ]),
                    read_u32([entry[24], entry[25], entry[26], entry[27]]),
                )
            } else {
                (
                    u64::from(read_u32([entry[8], entry[9], entry[10], entry[11]])),
                    u64::from(read_u32([entry[12], entry[13], entry[14], entry[15]])),
                    read_u32([entry[16], entry[17], entry[18], entry[19]]),
                )
            };
            let Some(slice_end) = slice_offset.checked_add(slice_size) else {
                return false;
            };
            let Some(alignment_bytes) = 1u64.checked_shl(alignment) else {
                return false;
            };
            if alignment > 31
                || slice_offset < table_end
                || slice_end > length
                || slice_size < 28
                || slice_offset % alignment_bytes != 0
                || ranges
                    .iter()
                    .any(|(start, end)| slice_offset < *end && *start < slice_end)
            {
                return false;
            }
            ranges.push((slice_offset, slice_end));
            if supported_cpus.contains(&cpu)
                && mach_file_type_at(&mut file, slice_offset, slice_size, cpu) == Some(2)
            {
                return true;
            }
        }
        return false;
    }

    if file.seek(SeekFrom::Start(0)).is_err() {
        return false;
    }
    let supported_cpus: &[u32] = match std::env::consts::ARCH {
        "x86_64" => &[0x01000007],
        "aarch64" => &[0x0100000c, 0x01000007],
        _ => return false,
    };
    let thin_64 = matches!(magic, [0xfe, 0xed, 0xfa, 0xcf] | [0xcf, 0xfa, 0xed, 0xfe]);
    if length < if thin_64 { 32 } else { 28 } {
        return false;
    }
    supported_cpus.iter().any(|cpu| {
        file.seek(SeekFrom::Start(0)).is_ok() && mach_header_matches(&mut file, *cpu) == Some(2)
    })
}

fn mach_file_type_at(file: &mut File, offset: u64, slice_size: u64, cpu: u32) -> Option<u32> {
    if slice_size < 4 {
        return None;
    }
    file.seek(SeekFrom::Start(offset)).ok()?;
    let mut magic = [0; 4];
    file.read_exact(&mut magic).ok()?;
    let is_64 = matches!(magic, [0xfe, 0xed, 0xfa, 0xcf] | [0xcf, 0xfa, 0xed, 0xfe]);
    if slice_size < if is_64 { 32 } else { 28 } {
        return None;
    }
    file.seek(SeekFrom::Start(offset)).ok()?;
    mach_header_matches(file, cpu)
}

fn mach_header_matches(file: &mut File, supported_cpu: u32) -> Option<u32> {
    let mut header = [0; 28];
    file.read_exact(&mut header).ok()?;
    let little_endian = match header[..4] {
        [0xfe, 0xed, 0xfa, 0xce] | [0xfe, 0xed, 0xfa, 0xcf] => false,
        [0xce, 0xfa, 0xed, 0xfe] | [0xcf, 0xfa, 0xed, 0xfe] => true,
        _ => return None,
    };
    let cpu = if little_endian {
        u32::from_le_bytes([header[4], header[5], header[6], header[7]])
    } else {
        u32::from_be_bytes([header[4], header[5], header[6], header[7]])
    };
    if cpu != supported_cpu {
        return None;
    }
    Some(if little_endian {
        u32::from_le_bytes([header[12], header[13], header[14], header[15]])
    } else {
        u32::from_be_bytes([header[12], header[13], header[14], header[15]])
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
        let wine = wine_command().ok_or_else(|| {
            "This Windows executable needs Wine, which was not found on this system.".to_string()
        })?;
        let mut command = Command::new(wine);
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
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
        loop {
            let exited = child
                .try_wait()
                .map_err(|error| format!("Could not inspect the process: {error}"))?
                .is_some();
            if exited {
                let group_alive = Command::new("kill")
                    .args(["-0", &group])
                    .status()
                    .is_ok_and(|status| status.success());
                if group_alive {
                    Command::new("kill")
                        .args(["-KILL", &group])
                        .status()
                        .map_err(|error| {
                            format!("Could not stop remaining child processes: {error}")
                        })?;
                }
                return Ok(());
            }
            if std::time::Instant::now() >= deadline {
                Command::new("kill")
                    .args(["-KILL", &group])
                    .status()
                    .map_err(|error| format!("Could not force-stop the process group: {error}"))?;
                let kill_deadline = std::time::Instant::now() + std::time::Duration::from_secs(1);
                while std::time::Instant::now() < kill_deadline {
                    if child
                        .try_wait()
                        .map_err(|error| format!("Could not inspect the process: {error}"))?
                        .is_some()
                    {
                        return Ok(());
                    }
                    std::thread::sleep(std::time::Duration::from_millis(25));
                }
                return Err("The process group did not exit after forced termination.".into());
            }
            std::thread::sleep(std::time::Duration::from_millis(25));
        }
    }
    Ok(())
}

#[cfg(unix)]
fn wine_command() -> Option<&'static str> {
    WINE_COMMANDS.iter().copied().find(|command| {
        Command::new(command)
            .arg("--version")
            .output()
            .is_ok_and(|output| output.status.success())
    })
}

#[cfg(not(unix))]
fn wine_command() -> Option<&'static str> {
    None
}

pub(crate) fn requires_wine(path: &Path) -> bool {
    cfg!(unix)
        && executable_format(path) == ExecutableFormat::Windows
        && pe_architecture_supported(path)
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
