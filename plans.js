const SUPABASE_URL = "https://jtnxxcjsmxlpzptybral.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp0bnh4Y2pzbXhscHpwdHlicmFsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzUzNzM3ODUsImV4cCI6MjA5MDk0OTc4NX0.Aj0w5aJx9G-NDP7nVhIWwWdnF3toBC-LN17AsnzhZHM";
const CLOUD_SYNC_KEY = "test-001";

const plansStatus = document.getElementById("plans-status");
const plansList = document.getElementById("plans-list");
const backHomeButton = document.getElementById("back-home");
const refreshPlansButton = document.getElementById("refresh-plans");

let supabaseClient = null;

bootstrapPlansPage();

function bootstrapPlansPage() {
  const missing = [
    ["plans-status", plansStatus],
    ["plans-list", plansList],
    ["back-home", backHomeButton],
    ["refresh-plans", refreshPlansButton],
  ].filter(([, element]) => !element).map(([id]) => id);

  if (missing.length > 0) {
    console.error(`页面缺少必需元素：${missing.join(", ")}`);
    return;
  }

  backHomeButton.addEventListener("click", () => {
    window.location.href = "index.html";
  });
  refreshPlansButton.addEventListener("click", () => {
    loadPlans();
  });

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    console.error("Supabase SDK 未加载，无法读取云端计划。");
    plansStatus.textContent = "云端脚本未加载，无法读取已保存的计划。";
    renderEmpty("无法加载", "云端脚本未加载，请检查网络后刷新页面。");
    return;
  }

  try {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  } catch (error) {
    console.error("Supabase 初始化失败", error);
    plansStatus.textContent = "云端连接失败：" + describeError(error);
    renderEmpty("连接失败", "无法连接到云端服务，请稍后重试。");
    return;
  }

  loadPlans();
}

function describeError(error) {
  if (error && typeof error === "object" && typeof error.message === "string" && error.message) {
    return error.message;
  }
  return String(error);
}

async function loadPlans() {
  if (!supabaseClient) {
    plansStatus.textContent = "Supabase 未初始化。";
    return;
  }

  plansStatus.textContent = "正在加载计划列表...";
  plansList.replaceChildren();
  refreshPlansButton.disabled = true;

  let data;
  try {
    const response = await supabaseClient
      .from("plans")
      .select("id, created_at, title, content, meta")
      .order("created_at", { ascending: false });

    if (response.error) {
      throw new Error(describeError(response.error));
    }
    data = response.data;
  } catch (error) {
    console.error("加载云端计划失败", error);
    plansStatus.textContent = `加载失败：${describeError(error)}`;
    renderEmpty("加载失败", "请检查网络连接后点“刷新列表”重试。");
    return;
  } finally {
    refreshPlansButton.disabled = false;
  }

  if (!data || data.length === 0) {
    plansStatus.textContent = "";
    renderEmpty("暂无已保存计划", "生成并保存第一份计划后，它将出现在这里。");
    return;
  }

  const cards = [];
  let failedCount = 0;
  data.forEach((item, index) => {
    try {
      cards.push(createPlanCard(item, index));
    } catch (error) {
      failedCount += 1;
      console.error(`计划记录渲染失败（id=${item && item.id}）`, error);
    }
  });

  plansStatus.replaceChildren();
  const badge = document.createElement("span");
  badge.className = "plan-count-badge";
  badge.textContent = `共 ${cards.length} 份计划`;
  plansStatus.append(badge);

  if (failedCount > 0) {
    const warning = document.createElement("span");
    warning.className = "warning";
    warning.textContent = ` 有 ${failedCount} 份计划因数据异常无法显示。`;
    plansStatus.append(warning);
  }

  if (cards.length === 0) {
    renderEmpty("无法显示计划", "云端记录格式异常，请检查数据后重试。");
    return;
  }

  plansList.replaceChildren(...cards);
}

function renderEmpty(title, description) {
  plansList.replaceChildren();
  const box = document.createElement("div");
  box.className = "plans-empty";
  box.innerHTML = `
    <div class="plans-empty-icon">✈</div>
    <p class="plans-empty-text"><strong>${title}</strong><br>${description}</p>
  `;
  plansList.append(box);
}

function createPlanCard(item, index) {
  const card = document.createElement("article");
  card.className = "plan-item";
  card.style.animationDelay = `${index * 60}ms`;

  const top = document.createElement("div");
  top.className = "plan-item-top";

  const header = document.createElement("div");
  header.className = "plan-item-header";

  const title = document.createElement("h3");
  title.className = "plan-item-title";
  title.textContent = item.title || "未命名计划";

  const date = document.createElement("span");
  date.className = "plan-item-date";
  date.textContent = formatDate(item.created_at);

  header.append(title, date);
  top.append(header);

  const meta = item.meta && typeof item.meta === "object" ? item.meta : {};

  if (meta.originTimezone || meta.destinationTimezone) {
    const route = document.createElement("div");
    route.className = "plan-item-route";
    const originCity = timezoneCityLabel(meta.originTimezone);
    const destCity = timezoneCityLabel(meta.destinationTimezone);
    route.innerHTML = `<span>${originCity}</span><span class="plan-item-route-arrow">→</span><span>${destCity}</span>`;
    top.append(route);
  }

  const pills = document.createElement("div");
  pills.className = "plan-item-grid";

  const directionPill = createPill("方向", formatDirection(meta.direction), getDirectionIcon(meta.direction));
  directionPill.classList.add("pill-direction");
  pills.append(
    directionPill,
    createPill("时差", formatHours(meta.absoluteDifference), "⏱"),
    createPill("准备", formatDays(meta.prepDays), "📅"),
    createPill("恢复", formatDays(meta.recoveryDays), "🔄")
  );

  const content = document.createElement("pre");
  content.className = "plan-item-content";
  content.textContent = simplifyContent(item.content || "");

  card.append(top, pills, content);
  return card;
}

function timezoneCityLabel(zone) {
  if (!zone) return "未知";
  const parts = zone.split("/");
  const city = parts[parts.length - 1] || zone;
  return city.replaceAll("_", " ");
}

function getDirectionIcon(direction) {
  if (direction === "east") return "🧭";
  if (direction === "west") return "🧭";
  return "—";
}

function formatDate(raw) {
  if (!raw) {
    return "";
  }
  const date = new Date(String(raw));
  if (Number.isNaN(date.getTime())) {
    return raw;
  }
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    return "今天 " + date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  if (diffDays === 1) {
    return "昨天 " + date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  if (diffDays < 7) {
    return `${diffDays} 天前`;
  }
  return date.toLocaleDateString("zh-CN", { month: "short", day: "numeric" });
}

function createPill(label, value, icon) {
  const node = document.createElement("div");
  node.className = "plan-pill";
  const k = document.createElement("span");
  k.textContent = label;
  const v = document.createElement("strong");
  v.textContent = icon ? `${icon} ${value}` : value;
  node.append(k, v);
  return node;
}

function formatDirection(direction) {
  if (direction === "east") return "东行";
  if (direction === "west") return "西行";
  if (direction === "none") return "无明显时差";
  return "-";
}

function formatHours(value) {
  if (typeof value !== "number") return "-";
  return `${value.toFixed(1)}h`;
}

function formatDays(value) {
  if (typeof value !== "number") return "-";
  return `${value} 天`;
}

function simplifyContent(raw) {
  const lines = String(raw).split("\n").filter(Boolean);
  return lines.join("\n");
}
