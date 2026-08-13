#pragma once

// Copy this file to secrets.h, replace every placeholder, and never commit it.
const char* WIFI_SSID = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* SUPABASE_FUNCTION_URL = "https://yukdgdvremgwkcomvrsf.supabase.co/functions/v1/device-update";
const char* DEVICE_TOKEN = "YOUR_LONG_RANDOM_DEVICE_TOKEN";

// Paste the current root CA certificate that validates the Supabase project URL.
// Keep the PEM BEGIN/END lines. This certificate is public, but it is stored here
// so certificate rotation does not require changing the main sketch.
const char* SUPABASE_ROOT_CA = R"EOF(
-----BEGIN CERTIFICATE-----
YOUR_SUPABASE_ROOT_CA_CERTIFICATE
-----END CERTIFICATE-----
)EOF";
