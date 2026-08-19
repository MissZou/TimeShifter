# 安全说明

TimeShifter Web 是纯静态前端，没有自己的后端。所有云端能力都直接来自浏览器对 Supabase 的调用，
因此**所有访问控制都必须在 Supabase 侧配置**，前端代码里的任何值都是公开的。

## 前端约定

- `supabase-config.js` 只允许包含项目 URL 和 anon（公开）key。
  绝不要在仓库里放 `service_role` key、数据库连接串或任何私密凭证。
- 云端返回的数据（`plans` 表的 `title` / `content` / `meta`）一律当作不可信输入，
  只能通过 `textContent` / DOM API 渲染，不要用 `innerHTML` 拼接。
- 第三方脚本（supabase-js）必须锁定版本并带 Subresource Integrity（`integrity` + `crossorigin`）。
- 两个页面都带 CSP `<meta>`，新增外部域名时需要同步更新 `connect-src` / `script-src`。

## 仍需在 Supabase 侧完成的加固（当前未完成）

`plans` 表目前是匿名可读可写的：任何知道项目 URL 的人都能读取全部计划（含行程时间、时区等个人信息），
也能插入任意记录。仓库里无法修复这一点，需要在 Supabase 控制台执行：

1. 开启 Row Level Security：

   ```sql
   alter table public.plans enable row level security;
   ```

2. 为计划记录加上归属列，并按用户隔离（推荐做法，需要接入 Supabase Auth）：

   ```sql
   alter table public.plans add column if not exists user_id uuid default auth.uid();

   create policy "plans_select_own"
     on public.plans for select
     to authenticated
     using (user_id = auth.uid());

   create policy "plans_insert_own"
     on public.plans for insert
     to authenticated
     with check (user_id = auth.uid());
   ```

3. 撤销匿名角色的直接表权限：

   ```sql
   revoke all on public.plans from anon;
   ```

4. 在 Supabase 控制台限制允许的站点域名（Auth → URL Configuration），并对写入路径开启 rate limit。

在完成以上步骤之前，请不要把真实用户数据保存到云端。

## 报告漏洞

请通过仓库 issue 描述问题（不要附带真实凭证），或直接联系仓库维护者。
