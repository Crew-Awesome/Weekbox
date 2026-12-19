use std::time::Duration;
use reqwest::Client;

pub fn build_http_client() -> Result<Client, String> {
    Client::builder()
        .user_agent("WeekBox/3.0.0")
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|err| err.to_string())
}
