use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DebugCommandOutput {
    pub ok: bool,
    pub lines: Vec<String>,
}
