use reqwest::{Client, ClientBuilder};
use std::time::Duration;

pub fn build_http_client() -> Result<Client, String> {
    http_client_builder().build().map_err(|err| err.to_string())
}

pub fn build_http_client_without_redirects() -> Result<Client, String> {
    build_http_client_without_redirects_with_timeout(Duration::from_secs(15))
}

pub fn build_http_client_without_redirects_with_timeout(
    timeout: Duration,
) -> Result<Client, String> {
    Client::builder()
        .user_agent("WeekBox/3.0.0")
        .timeout(timeout)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|err| err.to_string())
}

fn http_client_builder() -> ClientBuilder {
    Client::builder()
        .user_agent("WeekBox/3.0.0")
        .timeout(Duration::from_secs(15))
}
