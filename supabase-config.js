// 云端（Supabase）连接配置。
//
// 注意：这是一个纯静态前端，任何写在这里的值都会公开给所有访问者。
// 因此这里只允许放 anon（公开）key，绝不能放 service_role key 或任何私密凭证。
// 访问控制必须在 Supabase 侧通过 Row Level Security 策略实现，见 SECURITY.md。
window.TIMESHIFTER_SUPABASE = {
  url: "https://jtnxxcjsmxlpzptybral.supabase.co",
  anonKey:
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp0bnh4Y2pzbXhscHpwdHlicmFsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzUzNzM3ODUsImV4cCI6MjA5MDk0OTc4NX0.Aj0w5aJx9G-NDP7nVhIWwWdnF3toBC-LN17AsnzhZHM",
};
