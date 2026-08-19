const SUPABASE_URL = "https://jtnxxcjsmxlpzptybral.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp0bnh4Y2pzbXhscHpwdHlicmFsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzUzNzM3ODUsImV4cCI6MjA5MDk0OTc4NX0.Aj0w5aJx9G-NDP7nVhIWwWdnF3toBC-LN17AsnzhZHM";

function createSupabaseClient() {
  return window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

function timezoneCityLabel(zone, fallback = "UTC") {
  if (!zone) {
    return fallback;
  }
  const parts = zone.split("/");
  const city = parts[parts.length - 1] || zone;
  return city.replaceAll("_", " ");
}

function createElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function renderTextList(list, texts) {
  list.replaceChildren(...texts.map((text) => createElement("li", null, text)));
}
